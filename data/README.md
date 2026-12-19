# Maintaining *The Access Lag Atlas* from a spreadsheet

Researchers can compile and verify product–country approval records in Google Sheets or Excel using [`atlas-template.csv`](./atlas-template.csv), then import the CSV straight into `src/_data/atlas.json`.

## 1. Spreadsheet columns

| Column | Required? | Format / allowed values |
| --- | --- | --- |
| `product_slug` | Yes | Stable lowercase hyphenated ID (e.g. `r21-matrix-m`). Never rename once published. |
| `product_name` | Yes | Canonical product name (e.g. `R21/Matrix-M malaria vaccine`). |
| `category` | Yes | `vaccine`, `diagnostic`, or `medicine`. |
| `disease_area` | Yes | Short disease area (e.g. `Malaria`, `Tuberculosis`, `HIV`). |
| `first_approval_date` | Yes | `YYYY-MM-DD` (earliest regulatory approval anywhere in the world). |
| `first_approval_authority` | Yes | Regulatory body granting first approval (e.g. `Ghana FDA`, `US FDA`, `EMA`, `WHO EUL`). |
| `who_pq_date` | No | `YYYY-MM-DD` or blank. |
| `country_iso3` | Yes | 3-letter ISO 3166-1 alpha-3 code for one of the 54 African states (e.g. `NGA`, `GHA`, `KEN`). |
| `country_name` | Auto-filled | Leave blank to auto-fill canonical name from `country_iso3`. |
| `subregion` | Auto-filled | Leave blank to auto-fill canonical subregion (`North Africa`, `West Africa`, `Central Africa`, `East Africa`, `Southern Africa`). |
| `country_status` | Yes | `approved`, `introduced`, `pending`, `not_approved`, or `no_public_record`. |
| `country_approval_date` | No | `YYYY-MM-DD` or blank. |
| `country_introduction_date` | No | `YYYY-MM-DD` or blank. |
| `approval_lag_days` | Auto-computed | Leave blank to compute automatically from `first_approval_date` → `country_approval_date`. |
| `introduction_lag_days` | Auto-computed | Leave blank to compute automatically from `first_approval_date` → `country_introduction_date`. |
| `source_url` | Recommended | Primary `https://...` URL supporting the record (regulatory register, MoH, WHO, Gavi). |
| `evidence_grade` | Yes | `verified_regulatory`, `official_ministry_or_who`, `secondary_report`, or `unverified`. |
| `notes` | No | Short caveat or context for this product–country row. |

> **Date tip for Excel / Google Sheets:** Format all date columns as plain `YYYY-MM-DD` before exporting **CSV (UTF-8)**. The importer refuses ambiguous `DD/MM/YYYY` or `MM/DD/YYYY` strings so dates are never misread.

## 2. Validate and import

Export your sheet as CSV (UTF-8), then run a dry run first:

```sh
npm run atlas:import -- path/to/atlas-v1.csv --dry-run
```

If the dry run reports zero errors, import into `src/_data/atlas.json` (keeping `published: false` until you are ready to launch):

```sh
npm run atlas:import -- path/to/atlas-v1.csv --updated today
npm run atlas:validate && npm test && npm run build
```

To add or update a subset of rows without replacing existing records, pass `--merge`:

```sh
npm run atlas:import -- path/to/new-product.csv --merge --updated today
```

## 3. Preview locally, then publish v1.0

Preview `/atlas/`, `/atlas/methodology/`, `/atlas/products/<slug>/`, and `/atlas/countries/<iso3>/` locally:

```sh
npm start
```

When ready to publish a verified release (with a Zenodo DOI if minted):

```sh
npm run atlas:import -- path/to/atlas-v1.csv --version 1.0.0 --updated today --doi 10.5281/zenodo.XXXXXXX --publish
npm run atlas:validate && npm test && npm run build
```

Then update *The Access Lag Atlas* in `src/_data/products.js` from `soon: true` to `url: "/atlas/"` and push to `main`.
