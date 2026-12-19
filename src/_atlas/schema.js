// Schema constants, African country reference table, and validator for The Access Lag Atlas.
// Shared across Eleventy build checks, scripts/validate-atlas.mjs, and unit tests.

export const CATEGORIES = Object.freeze(["vaccine", "diagnostic", "medicine"]);

export const COUNTRY_STATUSES = Object.freeze([
  "approved",
  "introduced",
  "pending",
  "not_approved",
  "no_public_record",
]);

export const EVIDENCE_GRADES = Object.freeze([
  "verified_regulatory",
  "official_ministry_or_who",
  "secondary_report",
  "unverified",
]);

export const SUBREGIONS = Object.freeze([
  "North Africa",
  "West Africa",
  "Central Africa",
  "East Africa",
  "Southern Africa",
]);

// All 54 sovereign African states (ISO 3166-1 alpha-3, canonical name, subregion).
export const AFRICAN_COUNTRIES = Object.freeze({
  DZA: { name: "Algeria", subregion: "North Africa" },
  AGO: { name: "Angola", subregion: "Southern Africa" },
  BEN: { name: "Benin", subregion: "West Africa" },
  BWA: { name: "Botswana", subregion: "Southern Africa" },
  BFA: { name: "Burkina Faso", subregion: "West Africa" },
  BDI: { name: "Burundi", subregion: "East Africa" },
  CPV: { name: "Cabo Verde", subregion: "West Africa" },
  CMR: { name: "Cameroon", subregion: "Central Africa" },
  CAF: { name: "Central African Republic", subregion: "Central Africa" },
  TCD: { name: "Chad", subregion: "Central Africa" },
  COM: { name: "Comoros", subregion: "East Africa" },
  COG: { name: "Republic of the Congo", subregion: "Central Africa" },
  COD: { name: "Democratic Republic of the Congo", subregion: "Central Africa" },
  CIV: { name: "Côte d’Ivoire", subregion: "West Africa" },
  DJI: { name: "Djibouti", subregion: "East Africa" },
  EGY: { name: "Egypt", subregion: "North Africa" },
  GNQ: { name: "Equatorial Guinea", subregion: "Central Africa" },
  ERI: { name: "Eritrea", subregion: "East Africa" },
  SWZ: { name: "Eswatini", subregion: "Southern Africa" },
  ETH: { name: "Ethiopia", subregion: "East Africa" },
  GAB: { name: "Gabon", subregion: "Central Africa" },
  GMB: { name: "The Gambia", subregion: "West Africa" },
  GHA: { name: "Ghana", subregion: "West Africa" },
  GIN: { name: "Guinea", subregion: "West Africa" },
  GNB: { name: "Guinea-Bissau", subregion: "West Africa" },
  KEN: { name: "Kenya", subregion: "East Africa" },
  LSO: { name: "Lesotho", subregion: "Southern Africa" },
  LBR: { name: "Liberia", subregion: "West Africa" },
  LBY: { name: "Libya", subregion: "North Africa" },
  MDG: { name: "Madagascar", subregion: "East Africa" },
  MWI: { name: "Malawi", subregion: "Southern Africa" },
  MLI: { name: "Mali", subregion: "West Africa" },
  MRT: { name: "Mauritania", subregion: "North Africa" },
  MUS: { name: "Mauritius", subregion: "East Africa" },
  MAR: { name: "Morocco", subregion: "North Africa" },
  MOZ: { name: "Mozambique", subregion: "Southern Africa" },
  NAM: { name: "Namibia", subregion: "Southern Africa" },
  NER: { name: "Niger", subregion: "West Africa" },
  NGA: { name: "Nigeria", subregion: "West Africa" },
  RWA: { name: "Rwanda", subregion: "East Africa" },
  STP: { name: "São Tomé and Príncipe", subregion: "Central Africa" },
  SEN: { name: "Senegal", subregion: "West Africa" },
  SYC: { name: "Seychelles", subregion: "East Africa" },
  SLE: { name: "Sierra Leone", subregion: "West Africa" },
  SOM: { name: "Somalia", subregion: "East Africa" },
  ZAF: { name: "South Africa", subregion: "Southern Africa" },
  SSD: { name: "South Sudan", subregion: "East Africa" },
  SDN: { name: "Sudan", subregion: "North Africa" },
  TZA: { name: "Tanzania", subregion: "East Africa" },
  TGO: { name: "Togo", subregion: "West Africa" },
  TUN: { name: "Tunisia", subregion: "North Africa" },
  UGA: { name: "Uganda", subregion: "East Africa" },
  ZMB: { name: "Zambia", subregion: "Southern Africa" },
  ZWE: { name: "Zimbabwe", subregion: "Southern Africa" },
});

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const HTTP_URL = /^https?:\/\/\S+$/i;
const DOI_RE = /^10\.\d{4,9}\/\S+$/;

export function isIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function diffDays(startIso, endIso) {
  if (!isIsoDate(startIso) || !isIsoDate(endIso)) return null;
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  return Math.round((end - start) / 86_400_000);
}

/**
 * Validates an Access Lag Atlas JSON object against the canonical schema.
 * Returns { ok: boolean, errors: string[], warnings: string[] }.
 */
export function validateAtlas(data) {
  const errors = [];
  const warnings = [];

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["Atlas root must be a JSON object."], warnings };
  }

  for (const field of ["dataset", "version", "license", "methodology_url"]) {
    if (typeof data[field] !== "string" || !data[field].trim()) {
      errors.push(`Missing required top-level string field "${field}".`);
    }
  }
  if (typeof data.published !== "boolean") {
    errors.push('Top-level "published" must be a boolean.');
  }
  if (data.updated !== null && data.updated !== "" && !isIsoDate(data.updated)) {
    errors.push('Top-level "updated" must be null or an ISO date (YYYY-MM-DD).');
  }
  if (data.doi && (typeof data.doi !== "string" || !DOI_RE.test(data.doi))) {
    errors.push('Top-level "doi" must match 10.xxxx/... when set.');
  }
  if (data.license_url && (typeof data.license_url !== "string" || !HTTP_URL.test(data.license_url))) {
    errors.push('Top-level "license_url" must be a valid http(s) URL.');
  }
  if (data.methodology_url && !HTTP_URL.test(data.methodology_url)) {
    errors.push('Top-level "methodology_url" must be a valid http(s) URL.');
  }
  if (!Array.isArray(data.records)) {
    errors.push('Top-level "records" must be an array.');
    return { ok: false, errors, warnings };
  }

  if (data.published) {
    if (!data.records.length) {
      errors.push('Cannot set "published": true while "records" is empty.');
    }
    if (!isIsoDate(data.updated)) {
      errors.push('Top-level "updated" (YYYY-MM-DD) is required when "published" is true.');
    }
    if (!data.citation || typeof data.citation !== "string") {
      errors.push('Top-level "citation" is required when "published" is true.');
    }
  }

  const seenPairs = new Set();
  const productMeta = new Map();

  data.records.forEach((rec, i) => {
    const at = `records[${i}]`;
    if (!rec || typeof rec !== "object" || Array.isArray(rec)) {
      errors.push(`${at} must be an object.`);
      return;
    }

    if (typeof rec.product_slug !== "string" || !SLUG.test(rec.product_slug)) {
      errors.push(`${at}.product_slug must be a lowercase hyphenated slug.`);
    }
    if (typeof rec.product_name !== "string" || !rec.product_name.trim()) {
      errors.push(`${at}.product_name is required.`);
    }
    if (!CATEGORIES.includes(rec.category)) {
      errors.push(`${at}.category must be one of: ${CATEGORIES.join(", ")}.`);
    }
    if (typeof rec.disease_area !== "string" || !rec.disease_area.trim()) {
      errors.push(`${at}.disease_area is required.`);
    }
    if (!isIsoDate(rec.first_approval_date)) {
      errors.push(`${at}.first_approval_date must be a valid YYYY-MM-DD date.`);
    }
    if (typeof rec.first_approval_authority !== "string" || !rec.first_approval_authority.trim()) {
      errors.push(`${at}.first_approval_authority is required.`);
    }
    if (rec.who_pq_date !== null && rec.who_pq_date !== undefined && rec.who_pq_date !== "" && !isIsoDate(rec.who_pq_date)) {
      errors.push(`${at}.who_pq_date must be null or a valid YYYY-MM-DD date.`);
    }

    const country = AFRICAN_COUNTRIES[rec.country_iso3];
    if (!country) {
      errors.push(`${at}.country_iso3 "${rec.country_iso3}" is not a recognised African ISO-3 code.`);
    } else {
      if (typeof rec.country_name !== "string" || !rec.country_name.trim()) {
        errors.push(`${at}.country_name is required.`);
      } else if (rec.country_name !== country.name) {
        warnings.push(`${at}.country_name "${rec.country_name}" differs from canonical "${country.name}".`);
      }
      if (!SUBREGIONS.includes(rec.subregion)) {
        errors.push(`${at}.subregion must be one of: ${SUBREGIONS.join(", ")}.`);
      } else if (rec.subregion !== country.subregion) {
        warnings.push(`${at}.subregion "${rec.subregion}" differs from canonical "${country.subregion}".`);
      }
    }

    if (!COUNTRY_STATUSES.includes(rec.country_status)) {
      errors.push(`${at}.country_status must be one of: ${COUNTRY_STATUSES.join(", ")}.`);
    }

    const hasApprovalDate = rec.country_approval_date !== null && rec.country_approval_date !== undefined && rec.country_approval_date !== "";
    if (hasApprovalDate && !isIsoDate(rec.country_approval_date)) {
      errors.push(`${at}.country_approval_date must be null or a valid YYYY-MM-DD date.`);
    }
    const hasIntroDate = rec.country_introduction_date !== null && rec.country_introduction_date !== undefined && rec.country_introduction_date !== "";
    if (hasIntroDate && !isIsoDate(rec.country_introduction_date)) {
      errors.push(`${at}.country_introduction_date must be null or a valid YYYY-MM-DD date.`);
    }

    if (rec.country_status === "approved" && !hasApprovalDate) {
      warnings.push(`${at} has status "approved" without country_approval_date.`);
    }
    if (rec.country_status === "introduced" && !hasIntroDate) {
      warnings.push(`${at} has status "introduced" without country_introduction_date.`);
    }

    if (rec.approval_lag_days !== null && rec.approval_lag_days !== undefined) {
      if (!Number.isInteger(rec.approval_lag_days) || rec.approval_lag_days < 0) {
        errors.push(`${at}.approval_lag_days must be a non-negative integer or null.`);
      } else if (hasApprovalDate && isIsoDate(rec.first_approval_date)) {
        const expected = diffDays(rec.first_approval_date, rec.country_approval_date);
        if (expected !== rec.approval_lag_days) {
          errors.push(`${at}.approval_lag_days (${rec.approval_lag_days}) does not match date difference (${expected}).`);
        }
      }
    } else if (hasApprovalDate && isIsoDate(rec.first_approval_date)) {
      const expected = diffDays(rec.first_approval_date, rec.country_approval_date);
      if (expected < 0) {
        errors.push(`${at}.country_approval_date (${rec.country_approval_date}) precedes first_approval_date (${rec.first_approval_date}).`);
      }
    }

    if (rec.introduction_lag_days !== null && rec.introduction_lag_days !== undefined) {
      if (!Number.isInteger(rec.introduction_lag_days) || rec.introduction_lag_days < 0) {
        errors.push(`${at}.introduction_lag_days must be a non-negative integer or null.`);
      } else if (hasIntroDate && isIsoDate(rec.first_approval_date)) {
        const expected = diffDays(rec.first_approval_date, rec.country_introduction_date);
        if (expected !== rec.introduction_lag_days) {
          errors.push(`${at}.introduction_lag_days (${rec.introduction_lag_days}) does not match date difference (${expected}).`);
        }
      }
    } else if (hasIntroDate && isIsoDate(rec.first_approval_date)) {
      const expected = diffDays(rec.first_approval_date, rec.country_introduction_date);
      if (expected < 0) {
        errors.push(`${at}.country_introduction_date (${rec.country_introduction_date}) precedes first_approval_date (${rec.first_approval_date}).`);
      }
    }

    if (!EVIDENCE_GRADES.includes(rec.evidence_grade)) {
      errors.push(`${at}.evidence_grade must be one of: ${EVIDENCE_GRADES.join(", ")}.`);
    }
    if (rec.source_url && (typeof rec.source_url !== "string" || !HTTP_URL.test(rec.source_url))) {
      errors.push(`${at}.source_url must be a valid http(s) URL when provided.`);
    }
    if (rec.country_status !== "no_public_record" && !rec.source_url) {
      warnings.push(`${at} has status "${rec.country_status}" without a source_url.`);
    }

    // Enforce uniqueness per (product_slug, country_iso3) and consistent product-level facts.
    if (rec.product_slug && rec.country_iso3) {
      const key = `${rec.product_slug}::${rec.country_iso3}`;
      if (seenPairs.has(key)) errors.push(`${at} duplicates product/country pair (${rec.product_slug}, ${rec.country_iso3}).`);
      seenPairs.add(key);

      const prev = productMeta.get(rec.product_slug);
      const curr = {
        product_name: rec.product_name,
        category: rec.category,
        disease_area: rec.disease_area,
        first_approval_date: rec.first_approval_date,
        first_approval_authority: rec.first_approval_authority,
      };
      if (!prev) {
        productMeta.set(rec.product_slug, curr);
      } else {
        for (const k of Object.keys(curr)) {
          if (prev[k] !== curr[k]) {
            errors.push(`${at}.${k} ("${curr[k]}") conflicts with earlier row for "${rec.product_slug}" ("${prev[k]}").`);
          }
        }
      }
    }
  });

  return { ok: errors.length === 0, errors, warnings };
}
