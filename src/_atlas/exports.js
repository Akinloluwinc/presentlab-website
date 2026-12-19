// Machine-readable distribution generators for The Access Lag Atlas:
//   - /atlas/data/access-lag.csv        (RFC 4180 UTF-8 tidy table)
//   - /atlas/data/access-lag.json       (versioned JSON bundle)
//   - /atlas/data/datapackage.json      (Frictionless Tabular Data Package)
import { CATEGORIES, COUNTRY_STATUSES, EVIDENCE_GRADES, SUBREGIONS } from "./schema.js";
import { atlasEnvelope, normaliseRecord } from "./engine.js";

export const CSV_COLUMNS = Object.freeze([
  "product_slug",
  "product_name",
  "category",
  "disease_area",
  "first_approval_date",
  "first_approval_authority",
  "who_pq_date",
  "country_iso3",
  "country_name",
  "subregion",
  "country_status",
  "country_approval_date",
  "country_introduction_date",
  "approval_lag_days",
  "introduction_lag_days",
  "source_url",
  "evidence_grade",
  "notes",
]);

function csvCell(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCsv(atlasData) {
  const records = (atlasData?.records || []).map(normaliseRecord);
  const lines = [
    CSV_COLUMNS.join(","),
    ...records.map((r) => CSV_COLUMNS.map((col) => csvCell(r[col])).join(",")),
  ];
  return `${lines.join("\n")}\n`;
}

export function toPublicJson(atlasData) {
  const records = (atlasData?.records || []).map(normaliseRecord);
  const meta = atlasEnvelope(atlasData || {});
  const payload = {
    dataset: meta.dataset,
    version: meta.version,
    published: meta.published,
    updated: meta.updated,
    license: meta.license,
    license_url: meta.license_url,
    ...(meta.doi ? { doi: meta.doi } : {}),
    citation: meta.citation,
    methodology_url: meta.methodology_url,
    canonical_url: meta.canonical_url,
    spatial_coverage: atlasData?.spatial_coverage || "Africa",
    ...(atlasData?.temporal_coverage ? { temporal_coverage: atlasData.temporal_coverage } : {}),
    record_count: records.length,
    records,
  };
  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function toDataPackage(atlasData, siteUrl = "https://presentlab.org") {
  const base = String(siteUrl).replace(/\/+$/, "");
  const meta = atlasEnvelope(atlasData || {});
  const pkg = {
    profile: "tabular-data-package",
    name: "present-lab-access-lag-atlas",
    title: meta.dataset,
    description:
      atlasData?.subtitle ||
      "How long each vaccine, test and medicine takes to reach each African country after first approval.",
    version: meta.version,
    homepage: `${base}/atlas/`,
    ...(meta.doi ? { id: `https://doi.org/${meta.doi}` } : {}),
    licenses: [
      {
        name: meta.license,
        path: meta.license_url,
        title: "Creative Commons Attribution 4.0 International",
      },
    ],
    contributors: [
      {
        title: "Present Lab",
        path: `${base}/`,
        role: "publisher",
      },
    ],
    resources: [
      {
        profile: "tabular-data-resource",
        name: "access-lag",
        path: `${base}/atlas/data/access-lag.csv`,
        format: "csv",
        mediatype: "text/csv",
        encoding: "utf-8",
        schema: {
          primaryKey: ["product_slug", "country_iso3"],
          missingValues: [""],
          fields: [
            { name: "product_slug", type: "string", description: "Stable lowercase hyphenated product identifier", constraints: { required: true } },
            { name: "product_name", type: "string", description: "Canonical health product name", constraints: { required: true } },
            { name: "category", type: "string", description: "Health product class", constraints: { required: true, enum: [...CATEGORIES] } },
            { name: "disease_area", type: "string", description: "Primary disease or clinical area", constraints: { required: true } },
            { name: "first_approval_date", type: "date", format: "%Y-%m-%d", description: "Earliest global regulatory approval date", constraints: { required: true } },
            { name: "first_approval_authority", type: "string", description: "Regulatory authority granting first global approval", constraints: { required: true } },
            { name: "who_pq_date", type: "date", format: "%Y-%m-%d", description: "WHO prequalification or EUL date, if applicable" },
            { name: "country_iso3", type: "string", description: "ISO 3166-1 alpha-3 African country code", constraints: { required: true, pattern: "^[A-Z]{3}$" } },
            { name: "country_name", type: "string", description: "Canonical English country name", constraints: { required: true } },
            { name: "subregion", type: "string", description: "African subregion", constraints: { required: true, enum: [...SUBREGIONS] } },
            { name: "country_status", type: "string", description: "Country regulatory or introduction status", constraints: { required: true, enum: [...COUNTRY_STATUSES] } },
            { name: "country_approval_date", type: "date", format: "%Y-%m-%d", description: "National regulatory approval date, if verified" },
            { name: "country_introduction_date", type: "date", format: "%Y-%m-%d", description: "National programmatic introduction date, if verified" },
            { name: "approval_lag_days", type: "integer", description: "Calendar days from first_approval_date to country_approval_date", constraints: { minimum: 0 } },
            { name: "introduction_lag_days", type: "integer", description: "Calendar days from first_approval_date to country_introduction_date", constraints: { minimum: 0 } },
            { name: "source_url", type: "string", format: "uri", description: "Primary source URL supporting this record" },
            { name: "evidence_grade", type: "string", description: "Strength of documentary evidence", constraints: { required: true, enum: [...EVIDENCE_GRADES] } },
            { name: "notes", type: "string", description: "Contextual notes or caveats for this product-country record" },
          ],
        },
      },
      {
        name: "access-lag-json",
        path: `${base}/atlas/data/access-lag.json`,
        format: "json",
        mediatype: "application/json",
        encoding: "utf-8",
      },
    ],
  };
  return `${JSON.stringify(pkg, null, 2)}\n`;
}
