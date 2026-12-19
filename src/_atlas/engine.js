// Pure query, aggregation, and methodology engine for The Access Lag Atlas.
// Imported identically by Eleventy templates, /api/v1/atlas, /mcp, and tests.
import { AFRICAN_COUNTRIES, CATEGORIES, COUNTRY_STATUSES, EVIDENCE_GRADES, diffDays } from "./schema.js";

const DAYS_PER_MONTH = 30.4375;

const round1 = (n) => Math.round(n * 10) / 10;

export function daysToMonths(days) {
  return typeof days === "number" && Number.isFinite(days) ? round1(days / DAYS_PER_MONTH) : null;
}

function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sorted[base + 1] !== undefined) {
    return sorted[base] + rest * (sorted[base + 1] - sorted[base]);
  }
  return sorted[base];
}

export function computeLagStats(values) {
  const nums = (values || []).filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0).sort((a, b) => a - b);
  if (!nums.length) {
    return {
      count: 0,
      min_days: null,
      q1_days: null,
      median_days: null,
      q3_days: null,
      iqr_days: null,
      max_days: null,
      mean_days: null,
      median_months: null,
    };
  }
  const q1 = Math.round(quantile(nums, 0.25));
  const median = Math.round(quantile(nums, 0.5));
  const q3 = Math.round(quantile(nums, 0.75));
  const mean = Math.round(nums.reduce((sum, n) => sum + n, 0) / nums.length);
  return {
    count: nums.length,
    min_days: nums[0],
    q1_days: q1,
    median_days: median,
    q3_days: q3,
    iqr_days: q3 - q1,
    max_days: nums[nums.length - 1],
    mean_days: mean,
    median_months: daysToMonths(median),
  };
}

export function normaliseRecord(rec) {
  const country = AFRICAN_COUNTRIES[rec.country_iso3];
  const approvalLag =
    Number.isInteger(rec.approval_lag_days)
      ? rec.approval_lag_days
      : diffDays(rec.first_approval_date, rec.country_approval_date);
  const introLag =
    Number.isInteger(rec.introduction_lag_days)
      ? rec.introduction_lag_days
      : diffDays(rec.first_approval_date, rec.country_introduction_date);

  return {
    product_slug: rec.product_slug,
    product_name: rec.product_name,
    category: rec.category,
    disease_area: rec.disease_area,
    first_approval_date: rec.first_approval_date,
    first_approval_authority: rec.first_approval_authority,
    who_pq_date: rec.who_pq_date || null,
    country_iso3: rec.country_iso3,
    country_name: rec.country_name || country?.name || rec.country_iso3,
    subregion: rec.subregion || country?.subregion || "",
    country_status: rec.country_status,
    country_approval_date: rec.country_approval_date || null,
    country_introduction_date: rec.country_introduction_date || null,
    approval_lag_days: approvalLag !== null && approvalLag >= 0 ? approvalLag : null,
    introduction_lag_days: introLag !== null && introLag >= 0 ? introLag : null,
    source_url: rec.source_url || "",
    evidence_grade: rec.evidence_grade,
    notes: rec.notes || "",
  };
}

export function atlasEnvelope(atlasData) {
  return {
    dataset: atlasData.dataset || "The Access Lag Atlas",
    version: atlasData.version || "0.1.0-draft",
    published: Boolean(atlasData.published),
    updated: atlasData.updated || null,
    license: atlasData.license || "CC-BY-4.0",
    license_url: atlasData.license_url || "https://creativecommons.org/licenses/by/4.0/",
    doi: atlasData.doi || null,
    citation: atlasData.citation || "Present Lab. The Access Lag Atlas. https://presentlab.org/atlas/",
    methodology_url: atlasData.methodology_url || "https://presentlab.org/atlas/methodology/",
    contribute_url: "https://presentlab.org/atlas/contribute/",
    canonical_url: "https://presentlab.org/atlas/",
  };
}

function statusCounts(records) {
  const counts = Object.fromEntries(COUNTRY_STATUSES.map((s) => [s, 0]));
  for (const r of records) {
    if (counts[r.country_status] !== undefined) counts[r.country_status] += 1;
  }
  return counts;
}

/**
 * Builds precomputed continental, per-product, and per-country views from raw atlasData.
 */
export function deriveAtlasView(atlasData) {
  const records = (atlasData?.records || []).map(normaliseRecord);
  const byProduct = new Map();
  const byCountry = new Map();

  for (const r of records) {
    if (!byProduct.has(r.product_slug)) {
      byProduct.set(r.product_slug, {
        slug: r.product_slug,
        name: r.product_name,
        category: r.category,
        disease_area: r.disease_area,
        first_approval_date: r.first_approval_date,
        first_approval_authority: r.first_approval_authority,
        who_pq_date: r.who_pq_date,
        url: `/atlas/products/${r.product_slug}/`,
        records: [],
      });
    }
    byProduct.get(r.product_slug).records.push(r);

    if (!byCountry.has(r.country_iso3)) {
      byCountry.set(r.country_iso3, {
        iso3: r.country_iso3,
        slug: r.country_iso3.toLowerCase(),
        name: r.country_name,
        subregion: r.subregion,
        url: `/atlas/countries/${r.country_iso3.toLowerCase()}/`,
        records: [],
      });
    }
    byCountry.get(r.country_iso3).records.push(r);
  }

  const products = [...byProduct.values()]
    .map((p) => {
      p.records.sort((a, b) => a.country_name.localeCompare(b.country_name));
      return {
        ...p,
        record_count: p.records.length,
        statuses: statusCounts(p.records),
        approval_lag: computeLagStats(p.records.map((r) => r.approval_lag_days)),
        introduction_lag: computeLagStats(p.records.map((r) => r.introduction_lag_days)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const countries = [...byCountry.values()]
    .map((c) => {
      c.records.sort((a, b) => a.product_name.localeCompare(b.product_name));
      return {
        ...c,
        record_count: c.records.length,
        statuses: statusCounts(c.records),
        approval_lag: computeLagStats(c.records.map((r) => r.approval_lag_days)),
        introduction_lag: computeLagStats(c.records.map((r) => r.introduction_lag_days)),
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const byCategory = Object.fromEntries(
    CATEGORIES.map((cat) => {
      const catRecords = records.filter((r) => r.category === cat);
      return [
        cat,
        {
          product_count: products.filter((p) => p.category === cat).length,
          record_count: catRecords.length,
          approval_lag: computeLagStats(catRecords.map((r) => r.approval_lag_days)),
          introduction_lag: computeLagStats(catRecords.map((r) => r.introduction_lag_days)),
        },
      ];
    }),
  );

  return {
    meta: atlasEnvelope(atlasData || {}),
    records,
    products,
    countries,
    overview: {
      record_count: records.length,
      product_count: products.length,
      country_count: countries.length,
      statuses: statusCounts(records),
      approval_lag: computeLagStats(records.map((r) => r.approval_lag_days)),
      introduction_lag: computeLagStats(records.map((r) => r.introduction_lag_days)),
      by_category: byCategory,
    },
  };
}

function matchCountry(record, needle) {
  const q = String(needle || "").trim().toLowerCase();
  if (!q) return true;
  return record.country_iso3.toLowerCase() === q || record.country_name.toLowerCase().includes(q);
}

function matchProduct(record, needle) {
  const q = String(needle || "").trim().toLowerCase();
  if (!q) return true;
  return record.product_slug.toLowerCase() === q || record.product_name.toLowerCase().includes(q);
}

export function queryRecords(atlasData, filters = {}) {
  const { country, product, category, subregion, status, disease_area: diseaseArea } = filters;
  const limit = Math.max(1, Math.min(200, Number.isInteger(filters.limit) ? filters.limit : 25));
  const offset = Math.max(0, Number.isInteger(filters.offset) ? filters.offset : 0);

  const records = (atlasData?.records || []).map(normaliseRecord);
  const subNeedle = subregion ? String(subregion).trim().toLowerCase() : "";
  const diseaseNeedle = diseaseArea ? String(diseaseArea).trim().toLowerCase() : "";

  const matches = records.filter((r) => {
    if (country && !matchCountry(r, country)) return false;
    if (product && !matchProduct(r, product)) return false;
    if (category && r.category !== category) return false;
    if (status && r.country_status !== status) return false;
    if (subNeedle && !r.subregion.toLowerCase().includes(subNeedle)) return false;
    if (diseaseNeedle && !r.disease_area.toLowerCase().includes(diseaseNeedle)) return false;
    return true;
  });

  const page = matches.slice(offset, offset + limit);
  const hasGap = matches.length === 0 || page.some((r) => r.country_status === "no_public_record");
  return {
    ...atlasEnvelope(atlasData || {}),
    filters: {
      ...(country ? { country } : {}),
      ...(product ? { product } : {}),
      ...(category ? { category } : {}),
      ...(subregion ? { subregion } : {}),
      ...(status ? { status } : {}),
      ...(diseaseArea ? { disease_area: diseaseArea } : {}),
      limit,
      offset,
    },
    total_matches: matches.length,
    returned: page.length,
    records: page,
    ...(hasGap
      ? {
          contribution_hint:
            "Have a primary regulatory or Ministry of Health source filling this gap? Submit a candidate for human review at https://presentlab.org/atlas/contribute/ (POST /api/v1/atlas/submissions or MCP submit_access_lag_candidate).",
        }
      : {}),
  };
}

export function summarizeProduct(atlasData, productQuery) {
  const view = deriveAtlasView(atlasData);
  const q = String(productQuery || "").trim().toLowerCase();
  const found = view.products.find(
    (p) => p.slug.toLowerCase() === q || p.name.toLowerCase() === q || p.name.toLowerCase().includes(q),
  );
  if (!found) {
    return {
      ...view.meta,
      found: false,
      query: productQuery,
      available_products: view.products.map((p) => ({ slug: p.slug, name: p.name, category: p.category })),
    };
  }
  const withApproval = found.records.filter((r) => r.approval_lag_days !== null).sort((a, b) => a.approval_lag_days - b.approval_lag_days);
  return {
    ...view.meta,
    found: true,
    product: {
      slug: found.slug,
      name: found.name,
      category: found.category,
      disease_area: found.disease_area,
      first_approval_date: found.first_approval_date,
      first_approval_authority: found.first_approval_authority,
      who_pq_date: found.who_pq_date,
      canonical_url: `https://presentlab.org${found.url}`,
      record_count: found.record_count,
      statuses: found.statuses,
      approval_lag: found.approval_lag,
      introduction_lag: found.introduction_lag,
      fastest_approval: withApproval[0]
        ? { country_iso3: withApproval[0].country_iso3, country_name: withApproval[0].country_name, approval_lag_days: withApproval[0].approval_lag_days }
        : null,
      slowest_approval: withApproval.length
        ? {
            country_iso3: withApproval[withApproval.length - 1].country_iso3,
            country_name: withApproval[withApproval.length - 1].country_name,
            approval_lag_days: withApproval[withApproval.length - 1].approval_lag_days,
          }
        : null,
    },
  };
}

export function compareCountries(atlasData, { countries = [], category } = {}) {
  const view = deriveAtlasView(atlasData);
  const requested = (countries || []).map((c) => String(c || "").trim()).filter(Boolean).slice(0, 10);

  const comparisons = requested.map((query) => {
    const q = query.toLowerCase();
    const entry = view.countries.find(
      (c) => c.iso3.toLowerCase() === q || c.name.toLowerCase() === q || c.name.toLowerCase().includes(q),
    );
    if (!entry) {
      return { query, found: false };
    }
    const recs = category ? entry.records.filter((r) => r.category === category) : entry.records;
    const withApproval = recs.filter((r) => r.approval_lag_days !== null).sort((a, b) => a.approval_lag_days - b.approval_lag_days);
    return {
      query,
      found: true,
      country_iso3: entry.iso3,
      country_name: entry.name,
      subregion: entry.subregion,
      canonical_url: `https://presentlab.org${entry.url}`,
      record_count: recs.length,
      statuses: statusCounts(recs),
      approval_lag: computeLagStats(recs.map((r) => r.approval_lag_days)),
      introduction_lag: computeLagStats(recs.map((r) => r.introduction_lag_days)),
      fastest_product: withApproval[0]
        ? { product_slug: withApproval[0].product_slug, product_name: withApproval[0].product_name, approval_lag_days: withApproval[0].approval_lag_days }
        : null,
      slowest_product: withApproval.length
        ? {
            product_slug: withApproval[withApproval.length - 1].product_slug,
            product_name: withApproval[withApproval.length - 1].product_name,
            approval_lag_days: withApproval[withApproval.length - 1].approval_lag_days,
          }
        : null,
    };
  });

  return {
    ...view.meta,
    ...(category ? { category } : {}),
    comparisons,
  };
}

export function getMethodology(atlasData) {
  return {
    ...atlasEnvelope(atlasData || {}),
    title: "Methodology — The Access Lag Atlas",
    scope:
      "Measures the elapsed time in calendar days between a health product’s first regulatory approval anywhere in the world and its national regulatory approval and programmatic introduction in African countries.",
    metrics: [
      {
        name: "first_approval_date",
        unit: "ISO 8601 date (YYYY-MM-DD)",
        definition:
          "Earliest documented national or regional regulatory authorisation (or WHO Emergency Use Listing / prequalification where that preceded national approval) by the named first_approval_authority.",
      },
      {
        name: "approval_lag_days",
        unit: "calendar days",
        definition:
          "Elapsed days from first_approval_date to country_approval_date (national regulatory authority registration or emergency authorisation). Null when no national approval date is verified.",
      },
      {
        name: "introduction_lag_days",
        unit: "calendar days",
        definition:
          "Elapsed days from first_approval_date to country_introduction_date (first documented national rollout, delivery, or public-sector availability). Null when not yet introduced or unverified.",
      },
    ],
    statuses: [
      { code: "approved", meaning: "Authorised by the national regulatory authority, with verified approval date, not yet documented as programmatically introduced." },
      { code: "introduced", meaning: "Documented as introduced into national health services or public delivery (approval may precede or accompany introduction)." },
      { code: "pending", meaning: "Regulatory dossier or introduction process publicly documented as under review." },
      { code: "not_approved", meaning: "Confirmed not registered or not approved as of the dataset updated date." },
      { code: "no_public_record", meaning: "No publicly verifiable regulatory or introduction record was found; not to be conflated with confirmed non-approval." },
    ],
    evidence_grades: [
      { code: "verified_regulatory", meaning: "Primary national regulatory register, gazette, or official regulatory decision notice." },
      { code: "official_ministry_or_who", meaning: "Official Ministry of Health, Africa CDC, WHO, Gavi, or Unitaid publication or database." },
      { code: "secondary_report", meaning: "Peer-reviewed literature, manufacturer filing, or reputable multi-source reporting." },
      { code: "unverified", meaning: "Preliminary record awaiting primary verification (excluded from headline published releases)." },
    ],
    categories: CATEGORIES,
    valid_statuses: COUNTRY_STATUSES,
    valid_evidence_grades: EVIDENCE_GRADES,
    limitations: [
      "National regulatory registers vary widely in public availability; 'no_public_record' marks an evidence gap rather than proof of non-approval.",
      "Regulatory approval does not guarantee physical stock, affordability, or equitable subnational delivery; introduction_lag_days is tracked separately for that reason.",
      "Summary medians and interquartile ranges cover only countries with a verified date for that metric and should always be reported alongside country counts.",
    ],
  };
}
