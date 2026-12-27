"use strict";
{
  const { countries, prices, trade, world } = window.COFFEE;
  const { years, measures } = countries;
  const $ = (id) => document.getElementById(id);

  // Helpers ---------------------------------------------------------------------
  // Create an element. Text is always set as text, never parsed as markup.
  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };
  const swatch = (color) => {
    const node = el("i");
    node.style.background = color;
    return node;
  };
  const lineKey = ({ color, dash }) => {
    const node = el("i", { className: dash ? "line dash" : "line" });
    node.style.borderColor = color;
    return node;
  };
  const LABELS = { production: "Production", consumption: "Consumption", exports: "Bean exports", imports: "Bean imports" };
  // The fourth and fifth lines of a chart are dashed, so that no line relies on colour alone.
  const LINES = [["var(--c1)"], ["var(--c2)"], ["var(--c3)"], ["var(--c4)", "7 5"], ["var(--c5)", "7 5"]].map(([color, dash]) => ({ color, dash }));
  const STYLES = { production: LINES[0], consumption: LINES[1], exports: LINES[2], imports: LINES[3] };
  const MAP_TITLES = { production: "Who grows the world's coffee", consumption: "Who drinks the world's coffee", exports: "Who exports the world's coffee", imports: "Who imports the world's coffee" };
  const RANK_TITLES = { production: "Largest producers", consumption: "Largest consumers", exports: "Largest bean exporters", imports: "Largest bean importers" };
  const EU = "Austria Belgium Bulgaria Croatia Cyprus Czechia Denmark Estonia Finland France Germany Greece Hungary Ireland Italy Latvia Lithuania Luxembourg Malta Netherlands Poland Portugal Romania Slovakia Slovenia Spain Sweden".split(" ");
  const last = years.length - 1;
  const firstYear = parseInt(years[0], 10);
  const firstWith = (series) => series.findIndex((v) => v !== null);
  const million = (v, digits = 1) => (v / 1000).toFixed(digits);
  const percent = (v, digits = 1) => `${(v * 100).toFixed(digits)}%`;
  const monthName = (m) => new Date(+m.slice(0, 4), +m.slice(5) - 1).toLocaleDateString("en", { month: "long", year: "numeric" });
  const change = (now, before) => `${now >= before ? "up" : "down"} ${Math.abs((now / before - 1) * 100).toFixed(0)}%`;
  const yearLabel = (i) => years[i] + (i === last ? " (forecast)" : "");

  const tip = $("tip");
  const showTip = (x, y, ...content) => {
    // An open dialog covers everything outside it, so the tooltip moves inside.
    const host = $("profile").open ? $("profile") : document.body;
    if (tip.parentNode !== host) host.append(tip);
    tip.replaceChildren(...content);
    tip.owner = null;
    tip.hidden = false;
    const { width, height } = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(x + 14, innerWidth - width - 8))}px`;
    tip.style.top = `${Math.max(8, y - height - 14)}px`;
  };
  const hideTip = () => { tip.hidden = true; };
  addEventListener("scroll", hideTip, { passive: true });
  // A lifted finger also counts as leaving, so touch readings stay until the next tap or scroll.
  const leaves = (event) => event.pointerType !== "touch";
  document.addEventListener("pointerdown", (e) => { if (!e.target.closest?.(".chart, .term, svg")) hideTip(); });

  // Plain language explanations for the dotted terms.
  const TERMS = {
    bag: ["60 kg bag", "The usual unit of the coffee trade. One million bags equal 60,000 tonnes."],
    year: ["Marketing year", "A 12 month period built around the harvest, written as 2026/27. Its first month differs among countries, for example July in Brazil and October in Colombia."],
    green: ["Green coffee", "Beans that have been dried but not yet roasted."],
    arabica: ["Arabica", "Usually the milder and more expensive of the two main types of coffee."],
    robusta: ["Robusta", "Usually the stronger and cheaper of the two main types, often used in instant coffee."],
    stocks: ["Stocks", "Coffee held in storage and carried over from one year to the next."],
    nominal: ["Nominal terms", "Prices as they were at the time, without adjusting for inflation."],
  };
  for (const term of document.querySelectorAll(".term")) {
    const [name, text] = TERMS[term.dataset.term];
    term.setAttribute("aria-description", text);
    const explain = () => {
      const box = term.getBoundingClientRect();
      showTip(box.left - 14, box.top, el("div", {}, el("b", { textContent: name })), text);
      tip.owner = term;
    };
    term.addEventListener("pointerenter", explain);
    term.addEventListener("focus", explain);
    term.addEventListener("click", explain);
    term.addEventListener("pointerleave", (e) => { if (leaves(e)) hideTip(); });
    // Tapping a chart also takes focus from a term, so hide only the term's own explanation.
    term.addEventListener("blur", () => { if (tip.owner === term) hideTip(); });
  }
  addEventListener("keydown", (e) => { if (e.key === "Escape") hideTip(); });

  // Mark the section in view in the navigation menu.
  {
    const links = [...document.querySelectorAll("nav a")];
    const sections = links.map((a) => document.querySelector(a.getAttribute("href")));
    let current = null;
    const mark = () => {
      const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const i = atEnd ? links.length - 1 : Math.max(0, sections.findLastIndex((s) => s.getBoundingClientRect().top <= 120));
      if (i === current) return;
      current = i;
      links.forEach((a, k) => (k === i ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
      const bar = links[i].parentNode;
      bar.scrollTo({ left: links[i].offsetLeft - bar.offsetLeft - 40 });
    };
    addEventListener("scroll", mark, { passive: true });
    addEventListener("resize", mark);
    mark();
  }

  const radios = (box, name, options, current, onPick) => {
    options.forEach(([value, label], i) => {
      const input = el("input", { type: "radio", name, id: `${name}-${i}`, checked: value === current });
      input.addEventListener("change", () => onPick(value));
      box.append(el("label", {}, input, el("span", { textContent: label })));
    });
  };
  const fillTable = (table, head, rows) => {
    const line = (cells, tag) => el("tr", {}, ...cells.map((c, i) => el(i ? tag : "th", { textContent: c ?? "–", scope: tag === "th" ? "col" : i ? "" : "row" })));
    table.replaceChildren(el("thead", {}, line(head, "th")), el("tbody", {}, ...rows.map((r) => line(r, "td"))));
  };
  // Ranked bars. Each row is { name, value, text, rest, open }.
  const fillBars = (list, rows) => {
    const top = Math.max(...rows.map((r) => r.value));
    list.replaceChildren(...rows.map((r) => {
      const bar = el("i");
      bar.style.width = `${(r.value / top) * 100}%`;
      const label = r.open ? el("button", { type: "button", textContent: r.name }) : el("span", { textContent: r.name });
      if (r.open) label.addEventListener("click", r.open);
      const row = el("li", { className: r.rest ? "rest" : "" }, label, el("b", { textContent: r.text }), bar);
      row.dataset.name = r.name;
      return row;
    }));
  };

  // One line chart, used for history, supply and demand, prices and profiles.
  // options: { x: [decimal years], series: [{ name, color, dash, values }], format, title(i), ends: [names], marks: [{ x, n }] }
  const lineChart = (svgNode, keyNode, label) => {
    const svg = d3.select(svgNode).attr("tabindex", 0).attr("role", "img").attr("aria-label", `${label} Use the left and right arrow keys to read each point.`);
    let options = null, sx, sy, focus, index = 0;
    const draw = () => {
      const w = svgNode.clientWidth, h = svgNode.clientHeight;
      if (!options || !w) return;
      const { x, series, format, ends = [], marks = [] } = options;
      const m = { t: marks.length ? 88 : 14, r: !ends.length ? 14 : w < 480 ? 46 : 104, b: 28, l: 40 };
      sx = d3.scaleLinear([x[0], x.at(-1)], [m.l, w - m.r]);
      sy = d3.scaleLinear([0, d3.max(series, (s) => d3.max(s.values)) || 1], [h - m.b, m.t]).nice(5);
      svg.attr("viewBox", `0 0 ${w} ${h}`).selectAll("*").remove();
      for (const t of sy.ticks(5)) {
        svg.append("line").attr("class", "grid").attr("x1", m.l).attr("x2", w - m.r).attr("y1", sy(t)).attr("y2", sy(t));
        svg.append("text").attr("x", m.l - 8).attr("y", sy(t) + 4).attr("text-anchor", "end").text(t);
      }
      for (const t of sx.ticks(Math.max(3, Math.min(9, w / 100))).filter(Number.isInteger)) {
        svg.append("text").attr("x", sx(t)).attr("y", h - 6).attr("text-anchor", "middle").text(t);
      }
      const rows = [-99, -99, -99]; // the last number placed in each row, so that numbers never overlap
      marks.filter((k) => k.x >= x[0]).forEach((k) => {
        const free = Math.max(0, rows.findIndex((px) => sx(k.x) - px > 25));
        rows[free] = sx(k.x);
        const row = 64 - free * 25;
        const g = svg.append("g").attr("class", "mark");
        g.append("line").attr("x1", sx(k.x)).attr("x2", sx(k.x)).attr("y1", row).attr("y2", h - m.b).attr("stroke-opacity", 0.45);
        g.append("circle").attr("cx", sx(k.x)).attr("cy", row).attr("r", 11);
        g.append("text").attr("x", sx(k.x)).attr("y", row + 4.5).attr("text-anchor", "middle").text(k.n);
      });
      focus = svg.append("g").attr("display", "none");
      focus.append("line").attr("class", "cross").attr("y1", m.t).attr("y2", h - m.b);
      for (const s of series) {
        svg.append("path").style("stroke", s.color).attr("stroke-dasharray", s.dash ?? null)
          .attr("d", d3.line((_, i) => sx(x[i]), (v) => sy(v)).defined((v) => v !== null)(s.values));
        if (ends.includes(s.name)) {
          svg.append("circle").attr("class", "dot").attr("cx", sx(x.at(-1))).attr("cy", sy(s.values.at(-1))).attr("r", 5).style("fill", s.color);
          svg.append("text").attr("class", "end").attr("x", w - m.r + 10).attr("y", sy(s.values.at(-1)) + 4).text(w < 480 ? format(s.values.at(-1)) : `${s.name} ${format(s.values.at(-1))}`);
        }
        focus.append("circle").attr("class", "dot").attr("r", 5).style("fill", s.color);
      }
      focus.raise();
    };
    const read = (i) => {
      const { x, series, format, title } = options;
      index = Math.max(0, Math.min(x.length - 1, i));
      const px = sx(x[index]);
      focus.attr("display", null).select("line").attr("x1", px).attr("x2", px);
      focus.selectAll("circle").each(function (_, k) {
        const v = series[k].values[index];
        d3.select(this).attr("display", v === null ? "none" : null).attr("cx", px).attr("cy", sy(v ?? 0));
      });
      const box = svgNode.getBoundingClientRect();
      const top = d3.max(series, (s) => s.values[index]) ?? 0;
      showTip(box.left + px, box.top + sy(top), el("div", { textContent: title(index) }), ...series.map((s) =>
        el("div", {}, lineKey(s), el("b", { textContent: s.values[index] === null ? "no data" : format(s.values[index]) }), s.name)));
    };
    const leave = (e) => { if (leaves(e)) { focus?.attr("display", "none"); hideTip(); } };
    svg.on("pointermove pointerdown", (e) => read(d3.bisector((d) => d).center(options.x, sx.invert(d3.pointer(e)[0]))))
      .on("pointerleave blur", leave)
      .on("focus", () => { if (svgNode.matches(":focus-visible")) read(options.x.length - 1); })
      .on("keydown", (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (step) { e.preventDefault(); read(index + step); }
      });
    const resizeObserver = new ResizeObserver(draw);
    resizeObserver.observe(svgNode);
    return (next) => {
      options = next;
      keyNode.replaceChildren(...next.series.map((s) => el("span", {}, lineKey(s), s.name)));
      draw();
    };
  };
  const yearChart = (names, start, styleOf, valuesOf, nameOf = (n) => n) => ({
    x: d3.range(start, last + 1).map((i) => firstYear + i),
    series: names.map((n, k) => ({ name: nameOf(n), ...styleOf(n, k), values: valuesOf(n).slice(start).map((v) => (v === null ? null : v / 1000)) })),
    format: (v) => v.toFixed(1),
    title: (i) => yearLabel(start + i),
  });

  // Key findings --------------------------------------------------------------------
  const total = (m, i = last) => measures[m].Total[i];
  const latest = prices.at(-1);
  const yearAgo = prices.at(-13);
  const gap = total("production") - total("consumption");
  const ranked = (measure, i) => Object.keys(measures[measure]).filter((c) => c !== "Total" && measures[measure][c][i] > 0)
    .sort((a, b) => measures[measure][b][i] - measures[measure][a][i]);
  const shareOf = (measure, c, i = last) => (measures[measure][c]?.[i] ?? 0) / total(measure, i);
  const leaders = ranked("production", last).slice(0, 5);
  // Average share over the five years ending in year i, because single harvests swing widely.
  const averageShare = (c, i) => d3.mean(d3.range(i - 4, i + 1), (k) => shareOf("production", c, k));
  {
    const drift = latest[1] / yearAgo[1] - 1;
    const trend = Math.abs(drift) < 0.05 ? "arabica prices are little changed from a year ago" : `arabica is ${drift < 0 ? "cheaper" : "more expensive"} than a year ago`;
    $("headline").textContent = `Coffee supply is forecast to ${gap >= 0 ? "exceed" : "fall short of"} demand, and ${trend}`;
    const [a, b] = leaders;
    const buyer = ranked("imports", last)[0];
    const back = last - 30;
    $("findings").append(...[
      [`${gap >= 0 ? "+" : "−"}${million(Math.abs(gap))}M bags`, `The ${years[last]} crop is forecast at ${million(total("production"))} million bags against consumption of ${million(total("consumption"))} million.`, "See supply and demand", "#balance-section"],
      [percent(shareOf("production", a) + shareOf("production", b), 0), `of the world's coffee is forecast to come from ${a} and ${b}, compared with an average of ${percent(averageShare(a, back) + averageShare(b, back), 0)} in the five years to ${years[back]}.`, "See the producers", "#producers"],
      [percent(shareOf("imports", buyer), 0), `of all bean imports are forecast to go to ${buyer === "European Union" ? "the European Union" : buyer}, the largest buying market.`, "See the trade routes", "#trade"],
      [`$${latest[1].toFixed(2)} per kg`, `was the average arabica price in ${monthName(latest[0])}, ${change(latest[1], yearAgo[1])} on a year earlier.`, "See the prices", "#prices-section"],
    ].map(([figure, text, link, href]) => el("li", {}, el("b", { textContent: figure }), el("div", { textContent: text }), el("a", { href, textContent: link }))));
    $("report").textContent = `${monthName(countries.report)} release`;
    $("baci").textContent = trade.version;
  }

  // World map and ranking --------------------------------------------------------------
  // Fixed classes, in thousand bags, so that colours stay comparable across years and measures.
  const STEPS = [1000, 5000, 10000, 30000];
  const SHADES = ["#e7b97f", "#c98a5c", "#a75a38", "#762c0a", "#4f1904"];
  const EMPTY = "#e0d5c3";
  const shade = d3.scaleThreshold(STEPS, SHADES);
  const state = { measure: "production", year: last };

  const land = topojson.feature(world, world.objects.countries);
  land.features = land.features.filter((f) => f.properties.name !== "Antarctica");
  const path = d3.geoPath(d3.geoNaturalEarth1().fitSize([960, 440], land));
  // The market USDA reports for a place on the map in the chosen year.
  const market = (name) => {
    const list = measures[state.measure];
    if (list[name]?.[state.year]) return name;
    return EU.includes(name) && list["European Union"]?.[state.year] ? "European Union" : null;
  };
  // Crop the empty ocean at the sides, which matters most on phones.
  const [[left, top], [right, bottom]] = path.bounds({ type: "FeatureCollection", features: land.features.filter((f) => !["Fiji", "New Zealand"].includes(f.properties.name)) });
  const frame = [left, top, Math.max(right, path.bounds(land.features.find((f) => f.properties.name === "New Zealand"))[1][0]) - left, bottom - top].map(Math.round).join(" ");
  const shapes = d3.select("#map").attr("viewBox", frame).selectAll("path").data(land.features).join("path").attr("d", path);
  const highlight = (name) => {
    shapes.classed("on", (f) => name !== null && market(f.properties.name) === name).filter(".on").raise();
    for (const row of $("rank").children) row.classList.toggle("on", name !== null && row.dataset.name === name);
  };
  shapes
    .on("pointermove", (event, f) => {
      const { measure, year } = state;
      const name = market(f.properties.name);
      highlight(name);
      if (!name) {
        showTip(event.clientX, event.clientY, el("div", { textContent: f.properties.name }), `No ${LABELS[measure].toLowerCase()} reported`);
        return;
      }
      const v = measures[measure][name][year];
      showTip(event.clientX, event.clientY,
        el("div", {}, el("b", { textContent: `${million(v, 2)}M bags` }), name),
        el("div", { textContent: `${percent(v / total(measure, year))} of world ${LABELS[measure].toLowerCase()}` }));
    })
    .on("pointerleave", (e) => { highlight(null); if (leaves(e)) hideTip(); })
    .on("click", (_, f) => { hideTip(); openProfile(f.properties.name); });
  $("key").append(...["Under 1", "1 to 5", "5 to 10", "10 to 30", "30 or more"].map((label, i) => el("span", {}, swatch(SHADES[i]), label)),
    el("span", {}, swatch(EMPTY), "None reported"));

  const drawCountries = () => {
    const { measure } = state;
    const list = measures[measure];
    const start = firstWith(list.Total);
    state.year = Math.max(state.year, start);
    const { year } = state;
    Object.assign($("year"), { min: start, max: last, value: year });
    $("yearlabel").textContent = yearLabel(year);
    $("year").setAttribute("aria-valuetext", yearLabel(year));

    const names = ranked(measure, year);
    const top = names.slice(0, 8);
    const rest = total(measure, year) - d3.sum(top, (c) => list[c][year]);
    shapes.attr("fill", (f) => { const c = market(f.properties.name); return c ? shade(list[c][year]) : EMPTY; })
      .classed("has", (f) => hasProfile(f.properties.name));
    $("mapcap").textContent = `${LABELS[measure]} in ${yearLabel(year)}, in millions of 60 kg bags.`;
    $("maptitle").textContent = MAP_TITLES[measure];
    $("ranktitle").textContent = RANK_TITLES[measure];
    fillBars($("rank"), [
      ...top.map((c) => ({ name: c, value: list[c][year], text: percent(list[c][year] / total(measure, year)), open: () => openProfile(c) })),
      { name: "All others", value: rest, text: percent(rest / total(measure, year)), rest: true },
    ]);
    for (const row of $("rank").children) {
      const c = row.dataset.name;
      row.addEventListener("pointermove", (e) => { highlight(c); showTip(e.clientX, e.clientY, el("b", { textContent: `${million(list[c]?.[year] ?? rest, 2)}M bags` }), c); });
      row.addEventListener("pointerleave", () => { highlight(null); hideTip(); });
    }
    const shown = d3.range(Math.max(start, year - 4), year + 1);
    fillTable($("countries"), [`${LABELS[measure]}, million bags`, ...shown.map((i) => years[i])],
      [...names, "Total"].map((c) => [c, ...shown.map((i) => (list[c][i] === null ? null : million(list[c][i], 2)))]));
  };

  // Rise and fall of producers ------------------------------------------------------------
  const drawHistoryChart = lineChart($("history"), $("historykey"), "Line chart of the five largest coffee producers since 1960.");
  const drawHistory = (measure) => {
    const chart = yearChart(leaders, 0, (_, k) => LINES[k], (c) => measures[measure][c]);
    chart.ends = leaders.slice(0, 2);
    drawHistoryChart(chart);
    fillTable($("historytable"), [`${LABELS[measure]}, million bags`, ...leaders],
      d3.range(last, -1, -1).map((i) => [yearLabel(i), ...leaders.map((c) => (measures[measure][c][i] === null ? null : million(measures[measure][c][i], 2)))]));
  };
  {
    // The leading producer whose average share has grown the most since the first five years.
    const riser = d3.greatest(leaders, (c) => averageShare(c, last) - averageShare(c, 4));
    $("historytitle").textContent = `${riser} rose from ${percent(averageShare(riser, 4))} of world output in the early 1960s to ${percent(averageShare(riser, last), 0)} in the latest five years`;
  }

  // Supply and demand -------------------------------------------------------------------------
  {
    const start = firstWith(measures.consumption.Total);
    const chart = yearChart(["production", "consumption"], start, (m) => STYLES[m], (m) => measures[m].Total, (m) => LABELS[m]);
    lineChart($("balance"), $("balancekey"), "Line chart of world coffee production and consumption.")(chart);
    $("balancetitle").textContent = `The ${years[last]} crop is forecast to ${gap >= 0 ? "exceed" : "fall short of"} consumption by ${million(Math.abs(gap))} million bags`;
    fillTable($("balancetable"), ["Million bags", "Production", "Consumption", "Difference"], d3.range(last, start - 1, -1).map((i) => {
      const d = total("production", i) - total("consumption", i);
      return [yearLabel(i), million(total("production", i)), million(total("consumption", i)), `${d >= 0 ? "+" : "−"}${million(Math.abs(d))}`];
    }));
  }

  // Trade flows ----------------------------------------------------------------------------------
  const flowsOf = (country, side) => trade.flows.filter((f) => f[side] === country);
  const centres = new Map(land.features.map((f) => {
    // Use the largest part of each country, so that remote territories do not shift its centre.
    const parts = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates.map((c) => ({ type: "Polygon", coordinates: c })) : [f.geometry];
    return [f.properties.name, path.centroid(d3.greatest(parts, (p) => path.area(p)))];
  }));
  const flow = { country: "", side: 0 };
  const flowSvg = d3.select("#flowmap").attr("viewBox", frame);
  const flowLand = flowSvg.append("g").selectAll("path").data(land.features).join("path").attr("class", "land").attr("d", path);
  const arcs = flowSvg.append("g");
  const drawFlows = () => {
    const { country, side } = flow;
    const list = country ? flowsOf(country, side) : trade.flows;
    const shown = list.filter((f) => centres.has(f[0]) && centres.has(f[1])).slice(0, 40);
    const width = d3.scaleLinear([0, d3.max(shown, (f) => f[2]) || 1], [0.7, 12]);
    const curve = ([from, to]) => {
      const [x1, y1] = centres.get(from), [x2, y2] = centres.get(to);
      const lift = Math.hypot(x2 - x1, y2 - y1) * 0.25;
      return `M${x1},${y1}Q${(x1 + x2) / 2},${(y1 + y2) / 2 - lift} ${x2},${y2}`;
    };
    arcs.selectAll("*").remove();
    for (const f of shown) {
      arcs.append("path").attr("class", "hit").attr("d", curve(f))
        .on("pointermove", (e) => showTip(e.clientX, e.clientY, el("div", {}, el("b", { textContent: `${million(f[2], 2)}M bags` })), `${f[0]} to ${f[1]}`))
        .on("pointerleave", (e) => { if (leaves(e)) hideTip(); });
      arcs.append("path").attr("class", "arc").attr("d", curve(f)).attr("stroke-width", width(f[2]));
    }
    for (const to of new Set(shown.map((f) => f[1]))) arcs.append("circle").attr("cx", centres.get(to)[0]).attr("cy", centres.get(to)[1]).attr("r", 3.5);
    flowLand.classed("chosen", (f) => f.properties.name === country);
    $("directions").disabled = !country;

    const whole = country ? (side ? trade.bought : trade.sold)[country] ?? 0 : trade.total;
    $("flowtitle").textContent = country
      ? `${country} ${side ? "bought" : "sold"} ${million(whole)} million bags of green coffee in ${trade.year}`
      : `${trade.flows[0][0]} to ${trade.flows[0][1]} was the largest coffee route in ${trade.year}`;
    $("flowcap").textContent = shown.length
      ? `The ${shown.length === 1 ? "only flow" : `${shown.length} largest flows`} of green coffee in ${trade.year}${country ? (side ? ` into ${country}` : ` out of ${country}`) : ""}. Wider lines carry more coffee, and each line ends in a dot at the buyer.`
      : `No flows above ${trade.flows.at(-1)[2]} thousand bags were recorded in this direction.`;
    fillBars($("flowrank"), list.slice(0, 10).map((f) => ({
      name: country ? f[1 - side] : `${f[0]} to ${f[1]}`, value: f[2], text: `${million(f[2], 2)}M`,
    })));
  };
  const chooseTrader = (name) => {
    // Show the direction in which the country trades more.
    Object.assign(flow, { country: name, side: name && (trade.bought[name] ?? 0) > (trade.sold[name] ?? 0) ? 1 : 0 });
    $("trader").value = name;
    $(`direction-${flow.side}`).checked = true;
    drawFlows();
  };
  const traders = [...new Set(trade.flows.flatMap((f) => [f[0], f[1]]))].sort((a, b) => a.localeCompare(b));
  flowLand
    .on("pointermove", (e, f) => showTip(e.clientX, e.clientY, f.properties.name))
    .on("pointerleave", (e) => { if (leaves(e)) hideTip(); })
    .on("click", (_, f) => { if (traders.includes(f.properties.name)) chooseTrader(f.properties.name); });
  $("flowyear").textContent = trade.year;

  // Prices and events ----------------------------------------------------------------------------
  // Written by hand. Dates mark the event, and each note states only what its source reports.
  const EVENTS = [
    ["1975-07", "1975", "Severe frost in Brazil was followed by what one review calls the most dramatic price spike of the modern era.", "Daily Coffee News", "https://dailycoffeenews.com/2014/10/06/a-brief-history-of-coffee-price-volatility-in-the-modern-era-1963-2013"],
    ["1989-07", "1989", "The International Coffee Agreement came to an end, and price volatility increased markedly.", "Federal Reserve Bank of Boston", "https://www.bostonfed.org/publications/regional-review/2002/quarter-2/trouble-in-coffee-lands.aspx"],
    ["1994-07", "1994", "Climate shocks in Brazil contributed to one of the most volatile years since 1990.", "Daily Coffee News", "https://dailycoffeenews.com/2014/10/06/a-brief-history-of-coffee-price-volatility-in-the-modern-era-1963-2013"],
    ["2001-10", "2001", "Prices reached a historic low after a decade of rapid expansion in Vietnam.", "Federal Reserve Bank of Boston", "https://www.bostonfed.org/publications/regional-review/2002/quarter-2/trouble-in-coffee-lands.aspx"],
    ["2021-07", "2021", "Drought and then frost struck Brazilian plantations, while transport costs rose.", "AFP, through Phys.org", "https://phys.org/news/2021-07-coffee-froths-highs-brazil-frost.pdf"],
    ["2024-06", "2024", "Adverse weather reduced supplies from Vietnam, Indonesia and Brazil, and the average world price was 38.8% higher than in 2023.", "FAO", "https://www.fao.org/newsroom/detail/adverse-climatic-conditions-drive-coffee-prices-to-highest-level-in-years/en"],
    ["2025-11", "2025", "The United States removed the 40% additional tariff that it had placed on Brazilian coffee in July.", "Daily Coffee News", "https://dailycoffeenews.com/2025/11/21/trump-order-eliminates-all-tariffs-on-brazilian-coffee/"],
  ];
  const decimal = (m) => +m.slice(0, 4) + (+m.slice(5) - 0.5) / 12;
  const drawPriceChart = lineChart($("price"), $("pricekey"), "Line chart of monthly arabica and robusta prices in US dollars per kilogram, with numbered events.");
  const drawPrices = (months) => {
    const shown = prices.slice(-Math.min(months, prices.length));
    drawPriceChart({
      x: shown.map((p) => decimal(p[0])),
      series: [["Arabica", 1], ["Robusta", 2]].map(([name, i], k) => ({ name, ...LINES[k], values: shown.map((p) => p[i]) })),
      format: (v) => v.toFixed(2),
      title: (i) => monthName(shown[i][0]),
      ends: ["Arabica", "Robusta"],
      marks: EVENTS.map(([month], i) => ({ x: decimal(month), n: i + 1 })),
    });
  };
  {
    const peak = d3.greatest(prices, (p) => p[1]);
    const below = Math.round((1 - latest[1] / peak[1]) * 100);
    $("pricetitle").textContent = below > 0 ? `Arabica is ${below}% below its ${peak[0].slice(0, 4)} peak` : `Arabica is at its highest price since ${prices[0][0].slice(0, 4)}`;
    $("pricetext").textContent = `The highest monthly average since ${prices[0][0].slice(0, 4)}, in nominal terms, was $${peak[1].toFixed(2)} per kilogram. In ${monthName(latest[0])}, arabica averaged $${latest[1].toFixed(2)} and robusta $${latest[2].toFixed(2)}.`;
    $("events").append(...EVENTS.map(([, year, text, source, url]) =>
      el("li", {}, el("strong", { textContent: `${year}. ` }), `${text} `, el("a", { href: url, textContent: source }))));
    fillTable($("prices"), ["US dollars per kg, average of months available", "Arabica", "Robusta"],
      d3.rollups(prices, (v) => [d3.mean(v, (p) => p[1]).toFixed(2), d3.mean(v, (p) => p[2]).toFixed(2)], (p) => p[0].slice(0, 4))
        .reverse().map(([year, v]) => [year, ...v]));
  }

  // Country profiles --------------------------------------------------------------------------------
  const reports = (name) => Object.keys(LABELS).filter((m) => measures[m][name]);
  // EU members have no series of their own at USDA, so their profile shows the whole market.
  const seriesFor = (name) => (!reports(name).length && EU.includes(name) ? "European Union" : name);
  const hasProfile = (name) => reports(seriesFor(name)).length > 0;
  let drawProfileChart = null;
  const openProfile = (name) => {
    if (!hasProfile(name)) return;
    const source = seriesFor(name);
    const kinds = reports(source);
    const all = kinds.map((m) => measures[m][source]);
    const start = d3.min(all, firstWith);
    const end = d3.max(all, (s) => s.findLastIndex((v) => v !== null));
    $("profilename").textContent = name;
    const facts = kinds.filter((m) => measures[m][source][end] > 0 && total(m, end)).map((m) =>
      `${LABELS[m].toLowerCase()} of ${million(measures[m][source][end], 2)} million bags (${percent(shareOf(m, source, end))} of the world, rank ${ranked(m, end).indexOf(source) + 1})`);
    const list = new Intl.ListFormat("en").format(facts);
    $("profiletext").textContent = `${source === name ? "" : "USDA reports European Union members as one market, so these figures cover the whole Union. "}${facts.length ? `In ${yearLabel(end)}: ${list}.` : `USDA reports no activity in ${yearLabel(end)}.`}`;
    if (!$("profile").open) $("profile").showModal();
    $("profile").scrollTop = 0;
    drawProfileChart ??= lineChart($("profilechart"), $("profilekey"), "Line chart of production, consumption and trade, in millions of bags.");
    const chart = yearChart(kinds, start, (m) => STYLES[m], (m) => measures[m][source], (m) => LABELS[m]);
    drawProfileChart(chart);

    const partners = [["Main buyers", 0], ["Main suppliers", 1]].map(([title, side]) => {
      const flows = flowsOf(name, side).slice(0, 5);
      if (!flows.length) return null;
      const bars = el("ol", { className: "bars" });
      fillBars(bars, flows.map((f) => ({ name: f[1 - side], value: f[2], text: `${million(f[2], 2)}M` })));
      return el("section", {}, el("h3", { textContent: `${title}, ${trade.year}` }), bars);
    }).filter(Boolean);
    $("partners").replaceChildren(...partners);
  };
  $("close").addEventListener("click", () => $("profile").close());
  $("profile").addEventListener("click", (e) => { if (e.target === $("profile")) $("profile").close(); });
  $("profile").addEventListener("close", () => { hideTip(); $("open").value = ""; });

  // Controls -----------------------------------------------------------------------------------------
  radios($("measures"), "measure", Object.entries(LABELS), state.measure, (m) => { state.measure = m; drawCountries(); });
  $("year").addEventListener("input", (e) => { state.year = +e.target.value; drawCountries(); });
  const profiled = [...new Set([...Object.values(measures).flatMap((m) => Object.keys(m)), ...EU])].filter((c) => c !== "Total").sort((a, b) => a.localeCompare(b));
  $("open").append(el("option", { value: "", textContent: "Choose" }), ...profiled.map((c) => el("option", { value: c, textContent: c })));
  $("open").addEventListener("change", (e) => { if (e.target.value) openProfile(e.target.value); });
  radios($("histories"), "history", [["production", "Production"], ["exports", "Bean exports"]], "production", drawHistory);
  $("trader").append(el("option", { value: "", textContent: "World, largest flows" }), ...traders.map((c) => el("option", { value: c, textContent: c })));
  $("trader").addEventListener("change", (e) => chooseTrader(e.target.value));
  radios($("directions"), "direction", [[0, "Sells to"], [1, "Buys from"]], 0, (side) => { flow.side = side; drawFlows(); });
  radios($("ranges"), "range", [[Infinity, `Since ${prices[0][0].slice(0, 4)}`], [240, "20 years"], [60, "5 years"]], Infinity, drawPrices);

  drawCountries();
  drawHistory("production");
  drawFlows();
  drawPrices(Infinity);
}
