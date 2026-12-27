"""Download the latest open coffee data and rebuild data/data.js, the file the page reads.

Usage:  python scripts/build_data.py

Needs Python 3.9 or later and no other packages. GitHub Actions runs it every week.

Each source is handled separately. If one is unavailable or fails a check, its previous
figures are kept, the others are still updated, and the script ends with exit code 1.
"""
import csv
import io
import json
import re
import shutil
import sys
import tempfile
import time
import urllib.request
import zipfile
from pathlib import Path
from xml.etree import ElementTree

DATA = Path(__file__).resolve().parent.parent / "data"

USDA_URL = "https://apps.fas.usda.gov/psdonline/downloads/psd_coffee_csv.zip"
USDA_UNIT = "(1000 60 KG BAGS)"
MEASURES = {
    "Production": "production",
    "Domestic Consumption": "consumption",
    "Bean Exports": "exports",
    "Bean Imports": "imports",
}
# USDA covers importing countries only from 2002/03, so earlier world totals of
# consumption and imports would be misleading and are left out.
WORLD_TOTAL_FROM = {"production": 1960, "exports": 1960, "consumption": 2002, "imports": 2002}

WORLD_BANK_PAGE = "https://www.worldbank.org/en/research/commodity-markets"
WORLD_BANK_LINK = r"https://thedocs\.worldbank\.org/[^\"'\s]+/CMO-Historical-Data-Monthly\.xlsx"

CEPII_PAGE = "https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37"
CEPII_LINK = r"https?://www\.cepii\.fr/[^\"'\s]+/BACI_HS22_V(\d{6})\.zip"
GREEN_COFFEE = {b"090111", b"90111"}  # HS code: coffee, not roasted, not decaffeinated
SMALLEST_FLOW = 5  # thousand bags

# One spelling per country across the sources and the map.
NAMES = {
    "Korea, South": "South Korea",
    "Congo (Kinshasa)": "DR Congo",
    "Dem. Rep. Congo": "DR Congo",
    "Congo (Brazzaville)": "Congo",
    "Yemen (Sanaa)": "Yemen",
    "Cote d'Ivoire": "Côte d'Ivoire",
    "United States of America": "United States",
    "Central African Rep.": "Central African Republic",
    "Dominican Rep.": "Dominican Republic",
    "Eq. Guinea": "Equatorial Guinea",
    "Bosnia and Herz.": "Bosnia and Herzegovina",
    "Macedonia": "North Macedonia",
    "S. Sudan": "South Sudan",
    "W. Sahara": "Western Sahara",
    "Solomon Is.": "Solomon Islands",
    "Falkland Is.": "Falkland Islands",
    "N. Cyprus": "Northern Cyprus",
    "eSwatini": "Eswatini",
    "China, Hong Kong SAR": "Hong Kong",
    "China, Macao SAR": "Macao",
}
# Country codes that BACI writes differently from the map file.
BACI_CODES = {"842": "840", "699": "356", "251": "250", "757": "756", "579": "578", "490": "158"}


class DataError(Exception):
    """The downloaded data does not look the way this script expects."""


def check(condition, message):
    if not condition:
        raise DataError(message)


def open_url(url, attempts=3):
    request = urllib.request.Request(url, headers={"User-Agent": "coffee-dashboard"})
    for attempt in range(1, attempts + 1):
        try:
            return urllib.request.urlopen(request, timeout=60)
        except OSError:
            if attempt == attempts:
                raise
            time.sleep(10 * attempt)


def download(url):
    with open_url(url) as response:
        return response.read()


# Country history: USDA -------------------------------------------------------------


def read_country_data(archive):
    with zipfile.ZipFile(io.BytesIO(archive)) as z:
        text = z.read("psd_coffee.csv").decode("utf-8-sig")
    rows = [r for r in csv.DictReader(io.StringIO(text)) if r["Attribute_Description"] in MEASURES]
    check(rows, "none of the expected measures were found")
    first = min(int(r["Market_Year"]) for r in rows)
    newest = max(int(r["Market_Year"]) for r in rows)
    span = newest - first + 1

    measures = {name: {} for name in MEASURES.values()}
    seen = set()
    for r in rows:
        index = int(r["Market_Year"]) - first
        check(r["Unit_Description"] == USDA_UNIT, f"unexpected unit {r['Unit_Description']!r}")
        key = (r["Attribute_Description"], r["Country_Name"], index)
        check(key not in seen, f"duplicate row for {key}")
        seen.add(key)
        country = NAMES.get(r["Country_Name"], r["Country_Name"])
        series = measures[MEASURES[r["Attribute_Description"]]].setdefault(country, [0] * span)
        series[index] += round(float(r["Value"]))

    totals = {}
    for measure, countries in measures.items():
        start = WORLD_TOTAL_FROM[measure] - first
        sums = [sum(column) for column in zip(*countries.values())]
        for i in range(start, span):
            # Every published world total lies between about 40 and 200 million bags.
            check(30_000 < sums[i] < 400_000, f"implausible {measure} total {sums[i]} in {first + i}")
        totals[measure] = [None] * start + sums[start:]

    # Outside the years USDA covers for a country, mark the figures as missing, not zero.
    for country in {c for countries in measures.values() for c in countries}:
        all_series = [countries[country] for countries in measures.values() if country in countries]
        reported = [i for i in range(span) if any(s[i] for s in all_series)]
        for countries in measures.values():
            series = countries.get(country)
            if series is None:
                continue
            if not any(series):
                del countries[country]
            else:
                countries[country] = [
                    v if reported[0] <= i <= reported[-1] else None for i, v in enumerate(series)
                ]

    for measure in measures:
        measures[measure] = dict(sorted(measures[measure].items()))
        measures[measure]["Total"] = totals[measure]
    newest_rows = [r for r in rows if int(r["Market_Year"]) == newest]
    return {
        "years": [f"{y}/{(y + 1) % 100:02d}" for y in range(first, newest + 1)],
        "report": max(f"{r['Calendar_Year']}-{int(r['Month']):02d}" for r in newest_rows),
        "measures": measures,
    }


def update_countries(current):
    new = read_country_data(download(USDA_URL))
    if current:
        check(new["report"] >= current["report"], "the download is older than the current data")
        check(len(new["years"]) >= len(current["years"]), "the download covers fewer years")
    return new


# Prices: World Bank ------------------------------------------------------------------


def read_sheet(workbook, sheet_name):
    """Yield each row of an .xlsx sheet as {column letters: text}."""
    main = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
    link = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"
    with zipfile.ZipFile(io.BytesIO(workbook)) as z:
        sheets = ElementTree.fromstring(z.read("xl/workbook.xml")).iter(f"{main}sheet")
        ids = {s.get("name"): s.get(link) for s in sheets}
        check(sheet_name in ids, f"no sheet named {sheet_name!r}")
        relations = ElementTree.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        target = next(r.get("Target") for r in relations if r.get("Id") == ids[sheet_name])
        path = target.lstrip("/") if target.startswith("/") else f"xl/{target}"
        strings = [
            "".join(t.text or "" for t in item.iter(f"{main}t"))
            for item in ElementTree.fromstring(z.read("xl/sharedStrings.xml")).iter(f"{main}si")
        ]
        for row in ElementTree.fromstring(z.read(path)).iter(f"{main}row"):
            cells = {}
            for cell in row.iter(f"{main}c"):
                value = cell.find(f"{main}v")
                if value is not None and value.text:
                    text = strings[int(value.text)] if cell.get("t") == "s" else value.text
                    cells[re.match("[A-Z]+", cell.get("r"))[0]] = text.strip()
            yield cells


def read_prices(workbook):
    """Return monthly [YYYY-MM, arabica, robusta] rows in US dollars per kilogram."""
    rows = list(read_sheet(workbook, "Monthly Prices"))
    columns = []
    for name in ("Coffee, Arabica", "Coffee, Robusta"):
        found = [(i, col) for i, row in enumerate(rows[:15]) for col, text in row.items() if text.rstrip("* ") == name]
        check(len(found) == 1, f"expected one column named {name!r}, found {len(found)}")
        i, col = found[0]
        check(rows[i + 1].get(col) == "($/kg)", f"{name} is no longer given in $/kg")
        columns.append(col)
    out = []
    for row in rows:
        month = re.fullmatch(r"(\d{4})M(\d\d)", row.get("A", ""))
        if month:
            try:
                out.append([f"{month[1]}-{month[2]}", *(round(float(row[c]), 2) for c in columns)])
            except (KeyError, ValueError):
                continue  # a month without a published price
    check(len(out) > 780, f"only {len(out)} months found")
    check([r[0] for r in out] == sorted({r[0] for r in out}), "months are repeated or out of order")
    check(all(0.1 < p < 100 for r in out for p in r[1:]), "implausible value")
    return out


def update_prices(current):
    link = re.search(WORLD_BANK_LINK, download(WORLD_BANK_PAGE).decode("utf-8", "replace"))
    check(link, "the link to the monthly price file was not found")
    new = read_prices(download(link[0]))
    if current:
        check(new[-1][0] >= current[-1][0], "the download is older than the current data")
    return new


# Trade flows: CEPII ------------------------------------------------------------------


def read_trade(archive, version, map_names):
    """Return the newest year of bilateral green coffee trade, in thousand bags."""
    with zipfile.ZipFile(archive) as z:
        files = [n for n in z.namelist() if re.fullmatch(r"BACI_HS22_Y\d{4}_V\d{6}\.csv", n)]
        check(files, "no yearly files found")
        newest = max(files)
        codes = next(n for n in z.namelist() if n.startswith("country_codes"))
        names = {}
        for r in csv.DictReader(io.StringIO(z.read(codes).decode("utf-8-sig"))):
            name = r["country_name"]
            try:
                name = name.encode("latin-1").decode("utf-8")  # the file is encoded twice
            except UnicodeError:
                pass
            code = BACI_CODES.get(r["country_code"], r["country_code"]).zfill(3)
            names[r["country_code"]] = map_names.get(code) or NAMES.get(name, name)
        flows, sold, bought = {}, {}, {}
        with z.open(newest) as f:
            check(f.readline().strip() == b"t,i,j,k,v,q", "the columns have changed")
            for line in f:
                if b"90111" not in line:
                    continue
                _, seller, buyer, product, _, tonnes = (part.strip() for part in line.split(b","))
                if product not in GREEN_COFFEE or tonnes in (b"", b"NA"):
                    continue
                pair = names[seller.decode()], names[buyer.decode()]
                bags = float(tonnes) / 60  # tonnes to thousand 60 kg bags
                flows[pair] = flows.get(pair, 0) + bags
                sold[pair[0]] = sold.get(pair[0], 0) + bags
                bought[pair[1]] = bought.get(pair[1], 0) + bags
    total = sum(flows.values())
    check(60_000 < total < 400_000, f"implausible world trade of {total:.0f} thousand bags")
    ranked = sorted(flows.items(), key=lambda item: (-item[1], item[0]))
    return {
        "version": version,
        "year": int(newest[11:15]),
        "total": round(total),
        "sold": {c: round(v) for c, v in sorted(sold.items()) if v >= 1},
        "bought": {c: round(v) for c, v in sorted(bought.items()) if v >= 1},
        "flows": [[a, b, round(v)] for (a, b), v in ranked if v >= SMALLEST_FLOW],
    }


def update_trade(current, map_names):
    page = download(CEPII_PAGE).decode("utf-8", "replace")
    links = {m[1]: m[0] for m in re.finditer(CEPII_LINK, page)}
    check(links, "the link to the trade file was not found")
    version = max(links)
    if current and version <= current["version"]:
        return current  # released once a year and about 300 MB, so download only a new one
    with tempfile.TemporaryFile() as archive:
        with open_url(links[version]) as response:
            shutil.copyfileobj(response, archive, 1 << 20)
        archive.seek(0)
        return read_trade(archive, version, map_names)


# Output ---------------------------------------------------------------------------------


def read_current():
    """Return the data now on the site, or {} on a first run."""
    path = DATA / "data.js"
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8").partition("=")[2].rstrip().rstrip(";"))


def write_csv(name, header, rows):
    with open(DATA / name, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f, lineterminator="\n")
        writer.writerow(header)
        writer.writerows(rows)


def main():
    world = json.loads((DATA / "countries-110m.json").read_text(encoding="utf-8"))
    map_names = {}
    for shape in world["objects"]["countries"]["geometries"]:
        name = shape["properties"]["name"]
        shape["properties"]["name"] = NAMES.get(name, name)
        map_names[shape.get("id")] = shape["properties"]["name"]

    data = read_current()
    failures = []
    for key, source, update in (
        ("countries", "USDA", update_countries),
        ("prices", "World Bank", update_prices),
        ("trade", "CEPII", lambda current: update_trade(current, map_names)),
    ):
        try:
            data[key] = update(data.get(key))
            print(f"{source}: up to date")
        except Exception as error:  # keep the previous figures, whatever went wrong
            failures.append(source)
            print(f"::error::{source}: {type(error).__name__}: {error}")
    if not all(key in data for key in ("countries", "prices", "trade")):
        sys.exit("A first run needs every source.")

    data = {"countries": data["countries"], "prices": data["prices"], "trade": data["trade"], "world": world}
    payload = json.dumps(data, separators=(",", ":"), ensure_ascii=False)
    (DATA / "data.js").write_bytes(f"window.COFFEE={payload};\n".encode("utf-8"))

    # Readable copies, so that each update shows clearly what changed.
    countries, trade = data["countries"], data["trade"]
    write_csv("country_history.csv", ["measure", "country", *countries["years"]],
              ([m, c, *v] for m, group in countries["measures"].items() for c, v in group.items()))
    write_csv("prices.csv", ["month", "arabica_usd_per_kg", "robusta_usd_per_kg"], data["prices"])
    write_csv("trade_flows.csv", ["year", "exporter", "importer", "thousand_60kg_bags"],
              ([trade["year"], *flow] for flow in trade["flows"]))
    print(f"USDA release {countries['report']}, prices to {data['prices'][-1][0]}, trade in {trade['year']}")
    if failures:
        sys.exit(1)


if __name__ == "__main__":
    main()
