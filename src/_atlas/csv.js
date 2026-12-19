// RFC 4180 CSV parser and spreadsheet importer for The Access Lag Atlas.
// Handles Google Sheets / Excel exports (UTF-8 BOM, CRLF, quoted commas/newlines),
// auto-fills canonical African country names/subregions and lag days when omitted,
// and validates the resulting dataset against src/_atlas/schema.js.
import { AFRICAN_COUNTRIES, diffDays, isIsoDate, validateAtlas } from "./schema.js";
import { CSV_COLUMNS } from "./exports.js";

export const REQUIRED_IMPORT_COLUMNS = Object.freeze([
  "product_slug",
  "product_name",
  "category",
  "disease_area",
  "first_approval_date",
  "first_approval_authority",
  "country_iso3",
  "country_status",
  "evidence_grade",
]);

const KNOWN_COLUMNS = new Set(CSV_COLUMNS);

/**
 * Parses RFC 4180 CSV text into an array of { rowNumber, cells } entries.
 * Strips UTF-8 BOM, supports CRLF/LF, quoted fields with embedded commas/newlines,
 * and escaped double-quotes (""). Skips completely blank rows while preserving
 * original 1-based spreadsheet row numbers for error messages.
 */
export function parseCsv(rawText) {
  const text = String(rawText ?? "").replace(/^\uFEFF/, "");
  const rows = [];
  let cells = [];
  let field = "";
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\r") {
          field += "\n";
          if (text[i + 1] === "\n") i += 1;
          lineNumber += 1;
        } else if (ch === "\n") {
          field += "\n";
          lineNumber += 1;
        } else {
          field += ch;
        }
      }
      continue;
    }

    if (ch === '"' && field === "") {
      inQuotes = true;
      continue;
    }

    if (ch === ",") {
      cells.push(field);
      field = "";
      continue;
    }

    if (ch === "\r" || ch === "\n") {
      cells.push(field);
      field = "";
      if (cells.some((c) => c.trim() !== "")) {
        rows.push({ rowNumber: rowStartLine, cells });
      }
      cells = [];
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      lineNumber += 1;
      rowStartLine = lineNumber;
      continue;
    }

    field += ch;
  }

  if (inQuotes) {
    throw new Error(`Unterminated quoted field starting on CSV line ${rowStartLine}.`);
  }

  if (field !== "" || cells.length > 0) {
    cells.push(field);
    if (cells.some((c) => c.trim() !== "")) {
      rows.push({ rowNumber: rowStartLine, cells });
    }
  }

  return rows;
}

export function blankCsvTemplate() {
  return `${CSV_COLUMNS.join(",")}\n`;
}

function parseOptionalInt(raw, fieldName, rowNumber, errors) {
  if (raw === "") return null;
  if (!/^-?\d+$/.test(raw)) {
    errors.push(`CSV row ${rowNumber}: "${fieldName}" must be an integer or blank (got "${raw}").`);
    return null;
  }
  return Number.parseInt(raw, 10);
}

function computeTemporalCoverage(records) {
  const years = [];
  for (const r of records) {
    for (const d of [r.first_approval_date, r.who_pq_date, r.country_approval_date, r.country_introduction_date]) {
      if (isIsoDate(d)) years.push(Number.parseInt(d.slice(0, 4), 10));
    }
  }
  if (!years.length) return "";
  const min = Math.min(...years);
  const max = Math.max(...years);
  return min === max ? String(min) : `${min}/${max}`;
}

/**
 * Converts a CSV string into a validated Access Lag Atlas dataset object.
 * Never flips `published` to true unless `options.publish === true`.
 */
export function importAtlasCsv(csvText, existingAtlas = {}, options = {}) {
  const {
    merge = false,
    updated,
    version,
    doi,
    publish,
    citation,
    temporalCoverage,
  } = options;

  const errors = [];
  const warnings = [];

  let parsedRows;
  try {
    parsedRows = parseCsv(csvText);
  } catch (err) {
    return {
      ok: false,
      atlas: null,
      errors: [err.message],
      warnings: [],
      stats: null,
    };
  }

  if (!parsedRows.length) {
    return {
      ok: false,
      atlas: null,
      errors: ["CSV file is empty: expected a header row."],
      warnings: [],
      stats: null,
    };
  }

  const headerRow = parsedRows[0];
  const headers = headerRow.cells.map((h) => h.trim().toLowerCase());
  const headerIndex = new Map();
  headers.forEach((name, idx) => {
    if (!name) return;
    if (headerIndex.has(name)) {
      errors.push(`CSV header duplicates column "${name}".`);
    } else {
      headerIndex.set(name, idx);
    }
  });

  for (const reqCol of REQUIRED_IMPORT_COLUMNS) {
    if (!headerIndex.has(reqCol)) {
      errors.push(`CSV header is missing required column "${reqCol}".`);
    }
  }
  for (const name of headers) {
    if (name && !KNOWN_COLUMNS.has(name)) {
      warnings.push(`Ignoring unrecognised CSV column "${name}".`);
    }
  }

  if (errors.length) {
    return { ok: false, atlas: null, errors, warnings, stats: null };
  }

  const cellOf = (cells, col) => {
    const idx = headerIndex.get(col);
    if (idx === undefined || idx >= cells.length) return "";
    return String(cells[idx] ?? "").trim();
  };

  let autoFilledCountries = 0;
  let autoComputedLags = 0;
  const importedRecords = [];

  for (const { rowNumber, cells } of parsedRows.slice(1)) {
    if (cells.length > headers.length) {
      warnings.push(`CSV row ${rowNumber}: has ${cells.length} columns (header has ${headers.length}); extra trailing cells ignored.`);
    }

    const productSlug = cellOf(cells, "product_slug").toLowerCase();
    const productName = cellOf(cells, "product_name");
    const category = cellOf(cells, "category").toLowerCase();
    const diseaseArea = cellOf(cells, "disease_area");
    const firstApprovalDate = cellOf(cells, "first_approval_date");
    const firstApprovalAuthority = cellOf(cells, "first_approval_authority");
    const whoPqDate = cellOf(cells, "who_pq_date") || null;
    const countryIso3 = cellOf(cells, "country_iso3").toUpperCase();
    const rawCountryName = cellOf(cells, "country_name");
    const rawSubregion = cellOf(cells, "subregion");
    const countryStatus = cellOf(cells, "country_status").toLowerCase();
    const countryApprovalDate = cellOf(cells, "country_approval_date") || null;
    const countryIntroDate = cellOf(cells, "country_introduction_date") || null;
    const rawApprovalLag = cellOf(cells, "approval_lag_days");
    const rawIntroLag = cellOf(cells, "introduction_lag_days");
    const sourceUrl = cellOf(cells, "source_url");
    const evidenceGrade = cellOf(cells, "evidence_grade").toLowerCase();
    const notes = cellOf(cells, "notes");

    // Catch common spreadsheet date-format mistakes early with actionable row messages.
    for (const [label, value] of [
      ["first_approval_date", firstApprovalDate],
      ["who_pq_date", whoPqDate],
      ["country_approval_date", countryApprovalDate],
      ["country_introduction_date", countryIntroDate],
    ]) {
      if (value && !isIsoDate(value)) {
        errors.push(`CSV row ${rowNumber}: "${label}" must use YYYY-MM-DD format (got "${value}"). Format date columns as YYYY-MM-DD in Sheets/Excel.`);
      }
    }

    const countryRef = AFRICAN_COUNTRIES[countryIso3];
    let countryName = rawCountryName;
    let subregion = rawSubregion;
    if (countryRef) {
      if (!countryName) {
        countryName = countryRef.name;
        autoFilledCountries += 1;
      }
      if (!subregion) {
        subregion = countryRef.subregion;
      }
    }

    let approvalLag = parseOptionalInt(rawApprovalLag, "approval_lag_days", rowNumber, errors);
    if (rawApprovalLag === "" && countryApprovalDate && isIsoDate(firstApprovalDate) && isIsoDate(countryApprovalDate)) {
      const computed = diffDays(firstApprovalDate, countryApprovalDate);
      if (computed !== null && computed < 0) {
        errors.push(`CSV row ${rowNumber}: "country_approval_date" (${countryApprovalDate}) precedes "first_approval_date" (${firstApprovalDate}).`);
      } else if (computed !== null) {
        approvalLag = computed;
        autoComputedLags += 1;
      }
    }

    let introLag = parseOptionalInt(rawIntroLag, "introduction_lag_days", rowNumber, errors);
    if (rawIntroLag === "" && countryIntroDate && isIsoDate(firstApprovalDate) && isIsoDate(countryIntroDate)) {
      const computed = diffDays(firstApprovalDate, countryIntroDate);
      if (computed !== null && computed < 0) {
        errors.push(`CSV row ${rowNumber}: "country_introduction_date" (${countryIntroDate}) precedes "first_approval_date" (${firstApprovalDate}).`);
      } else if (computed !== null) {
        introLag = computed;
        autoComputedLags += 1;
      }
    }

    importedRecords.push({
      product_slug: productSlug,
      product_name: productName,
      category,
      disease_area: diseaseArea,
      first_approval_date: firstApprovalDate,
      first_approval_authority: firstApprovalAuthority,
      who_pq_date: whoPqDate,
      country_iso3: countryIso3,
      country_name: countryName,
      subregion,
      country_status: countryStatus,
      country_approval_date: countryApprovalDate,
      country_introduction_date: countryIntroDate,
      approval_lag_days: approvalLag,
      introduction_lag_days: introLag,
      source_url: sourceUrl,
      evidence_grade: evidenceGrade,
      notes,
    });
  }

  let finalRecords = importedRecords;
  if (merge && Array.isArray(existingAtlas?.records) && existingAtlas.records.length) {
    const byKey = new Map();
    for (const r of existingAtlas.records) {
      byKey.set(`${r.product_slug}::${r.country_iso3}`, r);
    }
    const seenIncoming = new Set();
    for (const r of importedRecords) {
      const key = `${r.product_slug}::${r.country_iso3}`;
      if (seenIncoming.has(key)) {
        errors.push(`CSV contains duplicate (${r.product_slug}, ${r.country_iso3}) row during --merge.`);
      }
      seenIncoming.add(key);
      byKey.set(key, r);
    }
    finalRecords = [...byKey.values()];
  }

  // Deterministic ordering keeps git diffs clean and reviewable.
  finalRecords.sort(
    (a, b) =>
      String(a.product_slug || "").localeCompare(String(b.product_slug || "")) ||
      String(a.country_iso3 || "").localeCompare(String(b.country_iso3 || "")),
  );

  const nextPublished = typeof publish === "boolean" ? publish : Boolean(existingAtlas?.published);
  const nextUpdated = updated !== undefined ? updated : existingAtlas?.updated ?? null;
  const nextVersion = version !== undefined ? version : existingAtlas?.version || "0.1.0-draft";
  const nextDoi = doi !== undefined ? doi : existingAtlas?.doi || "";
  const nextTemporal =
    temporalCoverage !== undefined
      ? temporalCoverage
      : computeTemporalCoverage(finalRecords) || existingAtlas?.temporal_coverage || "";
  const nextCitation =
    citation !== undefined
      ? citation
      : existingAtlas?.citation || "Present Lab. The Access Lag Atlas. https://presentlab.org/atlas/";

  const nextAtlas = {
    dataset: existingAtlas?.dataset || "The Access Lag Atlas",
    subtitle:
      existingAtlas?.subtitle ||
      "How long each vaccine, test and medicine takes to reach each African country after first approval.",
    version: nextVersion,
    published: nextPublished,
    updated: nextUpdated,
    license: existingAtlas?.license || "CC-BY-4.0",
    license_url: existingAtlas?.license_url || "https://creativecommons.org/licenses/by/4.0/",
    doi: nextDoi,
    citation: nextCitation,
    methodology_url: existingAtlas?.methodology_url || "https://presentlab.org/atlas/methodology/",
    spatial_coverage: existingAtlas?.spatial_coverage || "Africa",
    temporal_coverage: nextTemporal,
    records: finalRecords,
  };

  const validation = validateAtlas(nextAtlas);
  const allErrors = [...errors, ...validation.errors];
  const allWarnings = [...warnings, ...validation.warnings];

  const uniqueProducts = new Set(finalRecords.map((r) => r.product_slug).filter(Boolean));
  const uniqueCountries = new Set(finalRecords.map((r) => r.country_iso3).filter(Boolean));

  return {
    ok: allErrors.length === 0,
    atlas: allErrors.length === 0 ? nextAtlas : null,
    errors: allErrors,
    warnings: allWarnings,
    stats: {
      rowsRead: parsedRows.length - 1,
      totalRecords: finalRecords.length,
      products: uniqueProducts.size,
      countries: uniqueCountries.size,
      autoFilledCountries,
      autoComputedLags,
    },
  };
}
