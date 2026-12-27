# Global coffee economy

A static dashboard showing who grows, trades and drinks the world's coffee, and how prices have moved since 1960. It has no build step and no server, and it uses open data only.

## View it

Open `index.html` in a browser.

## Publish it on GitHub Pages

1. On GitHub, open Settings, then Pages. Under "Build and deployment", set Source to **GitHub Actions**.
2. Copy the contents of this folder, including the `.github` folder, into your cloned repository, so that `index.html` sits at the top level.
3. Commit and push to `main`:

   ```
   git add .
   git commit -m "Add global coffee economy dashboard"
   git push
   ```

The Actions tab shows the progress and, at the end, the address of the site.

## Automatic updates

`.github/workflows/update-and-deploy.yml` runs every Monday. It downloads the latest figures, checks them, commits any change and publishes the site. The headline, key findings, maps, charts and profiles follow the data.

- **To update at once:** open the Actions tab, choose "Update data and deploy", then "Run workflow".
- **If a source fails or looks wrong:** the site keeps the previous figures from that source, updates the others, and the run is marked as failed.
- **How often figures change:** prices are monthly. USDA revises its coffee figures mainly around June or July and in December. Trade flows are released about once a year.
- **Before editing the site yourself:** run `git pull`, since the workflow adds its own commits.
- **After long inactivity:** GitHub disables schedules in public repositories after 60 days without activity. They can be enabled again from the Actions tab.

The notes on price events are written by hand, in the `EVENTS` list in `app.js`. They do not update automatically.

To update on your own computer, run `python scripts/build_data.py` (Python 3.9 or later).

## Data

| Data | Source | Licence |
|---|---|---|
| Production, consumption, exports, imports | USDA Foreign Agricultural Service, [Production, Supply and Distribution database](https://apps.fas.usda.gov/psdonline/app/index.html) | [CC BY 4.0](https://catalog.data.gov/dataset/production-supply-and-distribution-database) |
| Prices | World Bank, [Commodity Price Data (The Pink Sheet)](https://www.worldbank.org/en/research/commodity-markets) | [CC BY 4.0](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections) |
| Trade flows | CEPII, [BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), based on Gaulier and Zignago (2010) | [Etalab Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf) |
| Map | [Natural Earth](https://www.naturalearthdata.com/), through `world-atlas` | Public domain |

The `data` folder holds the figures as CSV files. Changes made to the sources: country names are harmonised, trade flows are converted from tonnes to 60 kg bags, flows under 5 thousand bags are omitted, and world consumption and imports are shown only from 2002/03, the first year with figures for the main importing countries.

A licence chosen for this repository, such as MIT, covers the site code only. The data keep the licences above, which allow reuse with credit. D3 and topojson-client in `vendor/` keep their own open source licences.
