# Global coffee economy

### [Open the live dashboard](https://runyu2.github.io/coffee-economy/)

Who grows, trades and drinks the world's coffee, and how have prices moved since 1960? This interactive page runs in the browser on a computer or phone, with nothing to download or install.

[![The dashboard, with key findings about the world coffee economy](preview.png)](https://runyu2.github.io/coffee-economy/)

## What you can explore

- **[Map](https://runyu2.github.io/coffee-economy/#map-section):** production, consumption, exports and imports by country, with a year slider. Select a country to open its profile.
- **[Producers](https://runyu2.github.io/coffee-economy/#producers):** how the leading producers have risen and fallen since 1960.
- **[Supply and demand](https://runyu2.github.io/coffee-economy/#balance-section):** whether the world grows more coffee than it drinks.
- **[Trade](https://runyu2.github.io/coffee-economy/#trade):** who sells coffee to whom.
- **[Prices](https://runyu2.github.io/coffee-economy/#prices-section):** monthly arabica and robusta prices, with notes on major events.

The page checks its sources for new figures every Monday.

## Data

| Data | Source | Licence |
|---|---|---|
| Production, consumption, exports, imports | USDA Foreign Agricultural Service, [Production, Supply and Distribution database](https://apps.fas.usda.gov/psdonline/app/index.html) | [CC BY 4.0](https://catalog.data.gov/dataset/production-supply-and-distribution-database) |
| Prices | World Bank, [Commodity Price Data (The Pink Sheet)](https://www.worldbank.org/en/research/commodity-markets) | [CC BY 4.0](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections) |
| Trade flows | CEPII, [BACI](https://www.cepii.fr/CEPII/en/bdd_modele/bdd_modele_item.asp?id=37), based on Gaulier and Zignago (2010) | [Etalab Open Licence 2.0](https://www.etalab.gouv.fr/wp-content/uploads/2018/11/open-licence.pdf) |
| Map | [Natural Earth](https://www.naturalearthdata.com/), through `world-atlas` | Public domain |

The `data` folder holds the figures as CSV files. Changes made to the sources: country names are harmonised, trade flows are converted from tonnes to 60 kg bags, flows under 5 thousand bags are omitted, and world consumption and imports are shown only from 2002/03, the first year with figures for the main importing countries.

A licence chosen for this repository, such as MIT, covers the site code only. The data keep the licences above, which allow reuse with credit. D3 and topojson-client in `vendor/` keep their own open source licences.

## For maintainers

The site is static, with no build step and no server. In Settings, then Pages, the source must be **GitHub Actions**.

`.github/workflows/update-and-deploy.yml` runs every Monday and after every change to `main`. The Monday run downloads the latest figures, checks them, commits any change and publishes the site.

- **To update at once:** open the Actions tab, choose "Update data and deploy", then "Run workflow".
- **If a source fails or looks wrong:** the site keeps the previous figures from that source, updates the others, and the run is marked as failed.
- **How often figures change:** prices are monthly. USDA revises its coffee figures mainly around June or July and in December. Trade flows are released about once a year.
- **Before editing a local copy:** run `git pull`, since the workflow adds its own commits.
- **After long inactivity:** GitHub disables schedules in public repositories after 60 days without activity. They can be enabled again from the Actions tab.

The notes on price events, in the `EVENTS` list in `app.js`, and the picture `preview.png` are made by hand and do not update automatically.

To update the data on your own computer, run `python scripts/build_data.py` (Python 3.9 or later).
