// Progressive-enhancement filter and sort explorer for The Access Lag Atlas.
// Zero dependencies, strict-CSP safe (no inline scripts or inline styles), and
// pure query/sort helpers exported for unit testing in Node.

export const STATUS_RANK = Object.freeze({
  introduced: 1,
  approved: 2,
  pending: 3,
  not_approved: 4,
  no_public_record: 5,
});

export const EVIDENCE_RANK = Object.freeze({
  verified_regulatory: 1,
  official_ministry_or_who: 2,
  secondary_report: 3,
  unverified: 4,
});

export function foldText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function parseComparable(raw, type = "text") {
  const str = raw === null || raw === undefined ? "" : String(raw).trim();
  if (!str) return { missing: true, value: type === "number" || type === "status" || type === "evidence" ? 0 : "" };

  if (type === "number") {
    const num = Number(str);
    return Number.isFinite(num) ? { missing: false, value: num } : { missing: true, value: 0 };
  }
  if (type === "status") {
    const rank = STATUS_RANK[str];
    return rank !== undefined ? { missing: false, value: rank } : { missing: true, value: 99 };
  }
  if (type === "evidence") {
    const rank = EVIDENCE_RANK[str];
    return rank !== undefined ? { missing: false, value: rank } : { missing: true, value: 99 };
  }
  return { missing: false, value: str };
}

export function compareRowData(a, b, { key = "name", type = "text", dir = "asc" } = {}) {
  const pa = parseComparable(a?.[key], type);
  const pb = parseComparable(b?.[key], type);

  // Missing or unverified metrics always sink to the bottom regardless of sort direction.
  if (pa.missing && !pb.missing) return 1;
  if (!pa.missing && pb.missing) return -1;

  let diff = 0;
  if (!pa.missing && !pb.missing) {
    if (type === "number" || type === "status" || type === "evidence") {
      diff = pa.value - pb.value;
    } else if (type === "date") {
      diff = pa.value < pb.value ? -1 : pa.value > pb.value ? 1 : 0;
    } else {
      diff = pa.value.localeCompare(pb.value, "en", { sensitivity: "base" });
    }
    if (diff !== 0) return dir === "desc" ? -diff : diff;
  }

  return String(a?.name || "").localeCompare(String(b?.name || ""), "en", { sensitivity: "base" });
}

export function matchesRowData(rowData, { query = "", filters = {} } = {}) {
  for (const [field, expected] of Object.entries(filters || {})) {
    const want = foldText(expected);
    if (!want) continue;
    const actual = foldText(rowData?.[field]);
    if (actual !== want) return false;
  }

  const tokens = foldText(query).split(/\s+/).filter(Boolean);
  if (!tokens.length) return true;

  const haystack = foldText(rowData?.search || rowData?.name);
  return tokens.every((token) => haystack.includes(token));
}

export function applyExplorerQuery(items, { query = "", filters = {}, sortKey = "name", sortType = "text", sortDir = "asc" } = {}) {
  return (items || [])
    .filter((item) => matchesRowData(item, { query, filters }))
    .sort((a, b) => compareRowData(a, b, { key: sortKey, type: sortType, dir: sortDir }));
}

export function formatStatusCount(visible, total, singular = "record", plural = "records") {
  const unit = total === 1 ? singular : plural;
  if (visible === 0) return `No matching ${plural} (${total} total)`;
  if (visible === total) return total === 1 ? `Showing 1 ${singular}` : `Showing all ${total} ${plural}`;
  return `Showing ${visible} of ${total} ${unit}`;
}

function parseSortSpec(spec, fallbackKey = "name", fallbackDir = "asc") {
  const [rawKey, rawDir] = String(spec || "").split(":");
  const key = rawKey ? rawKey.trim() : fallbackKey;
  const dir = rawDir === "desc" ? "desc" : rawDir === "asc" ? "asc" : fallbackDir;
  return { key, dir };
}

export function initAtlasExplorer(root, searchParams = null) {
  if (!root) return null;
  const table = root.querySelector("table.atlas-table");
  const tbody = table?.querySelector("tbody");
  if (!tbody) return null;

  const rows = [...tbody.querySelectorAll("tr[data-row]")];
  if (!rows.length) return null;

  const controls = root.querySelector(".atlas-controls");
  const controlsBar = root.querySelector(".atlas-controls-bar");
  const searchInput = root.querySelector("[data-filter-search]");
  const filterSelects = [...root.querySelectorAll("[data-filter-select]")];
  const sortSelect = root.querySelector("[data-sort-select]");
  const sortButtons = [...table.querySelectorAll("thead th button[data-sort-key]")];
  const resetButtons = [...root.querySelectorAll("[data-filter-reset]")];
  const statusEl = root.querySelector("[data-explorer-status]");
  const emptyRow = tbody.querySelector("tr.atlas-empty-row");

  const singular = root.dataset.itemSingular || "record";
  const plural = root.dataset.itemPlural || "records";
  const defaultSort = parseSortSpec(root.dataset.defaultSort || "name:asc");

  const typeForKey = (key) => {
    const btn = sortButtons.find((b) => b.dataset.sortKey === key);
    if (btn?.dataset.sortType) return btn.dataset.sortType;
    const opt = sortSelect ? [...sortSelect.options].find((o) => o.value.startsWith(`${key}:`)) : null;
    return opt?.dataset.sortType || "text";
  };

  const state = {
    query: "",
    filters: {},
    sortKey: defaultSort.key,
    sortType: typeForKey(defaultSort.key),
    sortDir: defaultSort.dir,
  };

  // Optional one-way URL query pre-filtering (e.g. /atlas/?category=vaccine or ?subregion=West+Africa).
  if (searchParams) {
    const q = searchParams.get("q");
    if (q && searchInput) {
      searchInput.value = q;
      state.query = q;
    }
    for (const sel of filterSelects) {
      const field = sel.dataset.filterSelect;
      const val = searchParams.get(field);
      if (val && [...sel.options].some((o) => o.value.toLowerCase() === val.toLowerCase())) {
        const match = [...sel.options].find((o) => o.value.toLowerCase() === val.toLowerCase());
        sel.value = match.value;
        state.filters[field] = match.value;
      }
    }
    const sortParam = searchParams.get("sort");
    if (sortParam) {
      const parsed = parseSortSpec(sortParam, defaultSort.key, defaultSort.dir);
      if (sortButtons.some((b) => b.dataset.sortKey === parsed.key)) {
        state.sortKey = parsed.key;
        state.sortDir = parsed.dir;
        state.sortType = typeForKey(parsed.key);
      }
    }
  }

  const syncSortUi = () => {
    for (const btn of sortButtons) {
      const th = btn.closest("th");
      if (!th) continue;
      if (btn.dataset.sortKey === state.sortKey) {
        th.setAttribute("aria-sort", state.sortDir === "desc" ? "descending" : "ascending");
      } else {
        th.setAttribute("aria-sort", "none");
      }
    }
    if (sortSelect) {
      const wanted = `${state.sortKey}:${state.sortDir}`;
      const existingCustom = sortSelect.querySelector("option[data-sort-custom]");
      const builtIn = [...sortSelect.options].find((o) => !o.hasAttribute("data-sort-custom") && o.value === wanted);
      if (builtIn) {
        if (existingCustom) existingCustom.remove();
        sortSelect.value = wanted;
      } else {
        const activeBtn = sortButtons.find((b) => b.dataset.sortKey === state.sortKey);
        const label = activeBtn ? activeBtn.textContent.trim() : state.sortKey;
        const opt = existingCustom || document.createElement("option");
        opt.setAttribute("data-sort-custom", "");
        opt.value = wanted;
        opt.textContent = `${label} (${state.sortDir === "desc" ? "descending" : "ascending"})`;
        if (!existingCustom) sortSelect.appendChild(opt);
        sortSelect.value = wanted;
      }
    }
  };

  const isModified = () => {
    if (state.query.trim()) return true;
    if (Object.values(state.filters).some((v) => String(v || "").trim())) return true;
    return state.sortKey !== defaultSort.key || state.sortDir !== defaultSort.dir;
  };

  const render = () => {
    const sorted = [...rows].sort((a, b) =>
      compareRowData(a.dataset, b.dataset, { key: state.sortKey, type: state.sortType, dir: state.sortDir }),
    );

    const frag = document.createDocumentFragment();
    let visible = 0;
    for (const row of sorted) {
      const show = matchesRowData(row.dataset, { query: state.query, filters: state.filters });
      row.hidden = !show;
      if (show) visible += 1;
      frag.appendChild(row);
    }
    if (emptyRow) {
      emptyRow.hidden = visible > 0;
      frag.appendChild(emptyRow);
    }
    tbody.appendChild(frag);

    syncSortUi();
    if (statusEl) {
      statusEl.textContent = formatStatusCount(visible, rows.length, singular, plural);
    }
    const modified = isModified();
    for (const btn of resetButtons) {
      if (btn.closest(".atlas-empty-row")) continue;
      btn.hidden = !modified;
    }
  };

  if (searchInput) {
    searchInput.addEventListener("input", () => {
      state.query = searchInput.value;
      render();
    });
  }

  for (const sel of filterSelects) {
    const field = sel.dataset.filterSelect;
    sel.addEventListener("change", () => {
      state.filters[field] = sel.value;
      render();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener("change", () => {
      const { key, dir } = parseSortSpec(sortSelect.value, defaultSort.key, defaultSort.dir);
      state.sortKey = key;
      state.sortDir = dir;
      state.sortType = typeForKey(key);
      render();
    });
  }

  for (const btn of sortButtons) {
    btn.addEventListener("click", () => {
      const key = btn.dataset.sortKey;
      const type = btn.dataset.sortType || "text";
      if (state.sortKey === key) {
        state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
      } else {
        state.sortKey = key;
        state.sortDir = btn.dataset.defaultDir === "desc" ? "desc" : "asc";
      }
      state.sortType = type;
      render();
    });
  }

  for (const btn of resetButtons) {
    btn.addEventListener("click", () => {
      const fromEmpty = Boolean(btn.closest(".atlas-empty-row"));
      state.query = "";
      state.filters = {};
      state.sortKey = defaultSort.key;
      state.sortDir = defaultSort.dir;
      state.sortType = typeForKey(defaultSort.key);
      if (searchInput) searchInput.value = "";
      for (const sel of filterSelects) sel.value = "";
      if (sortSelect) sortSelect.value = `${defaultSort.key}:${defaultSort.dir}`;
      render();
      if (fromEmpty && searchInput) searchInput.focus();
    });
  }

  if (controls) controls.hidden = false;
  if (controlsBar) controlsBar.hidden = false;
  render();
  return { render, state };
}

export function initAllAtlasExplorers() {
  if (typeof document === "undefined") return [];
  const params = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  return [...document.querySelectorAll("[data-atlas-explorer]")].map((el) => initAtlasExplorer(el, params)).filter(Boolean);
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initAllAtlasExplorers());
  } else {
    initAllAtlasExplorers();
  }
}
