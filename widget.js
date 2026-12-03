(function () {
  const ZOOMS = {
    day: { key: "day", spanDays: 7 },
    week: { key: "week", spanDays: 28 },
    month: { key: "month", spanDays: 91 },
    year: { key: "year", spanDays: 365 },
    all: { key: "all", spanDays: null }
  };

  const PALETTES = [
    { name: "Okabe–Ito", colors: ["#000000", "#0072B2", "#E69F00", "#56B4E9", "#D55E00", "#009E73", "#CC79A7", "#F0E442"] },
    { name: "Paul Tol · Bright", colors: ["#BBBBBB", "#4477AA", "#CCBB44", "#66CCEE", "#EE6677", "#228833", "#AA3377"] },
    { name: "Paul Tol · High contrast", colors: ["#000000", "#004488", "#DDAA33", "#BB5566"] },
    { name: "Cividis", colors: ["#00224E", "#384670", "#666970", "#958E78", "#C7B56C", "#FEE838"] },
  ];

  const LEVELS = [
    { key: "level1", level: 1, label: "Niveau 1", required: true },
    { key: "level2", level: 2, label: "Niveau 2", required: false },
    { key: "level3", level: 3, label: "Niveau 3", required: false }
  ];

  const FIELD_LABELS = {
    level: "Niveau",
    name: "Nom",
    start: "Début",
    end: "Fin",
    status: "Statut",
    responsible: "Responsable",
    progress: "Avancement",
    sourceTable: "Table source"
  };

  const TODAY_POSITION_RATIO = 1 / 4;
  const NAVIGATION_STEP_RATIO = 1 / 24;
  const NO_DATE_RANGE_MESSAGE = "Mappez une colonne Date début ou Date fin et renseignez une date pour afficher les éléments sur la timeline.";

  const WIDGET_STATE_OPTION_KEY = "uiState";
  const DIRECT_MAPPING_OPTION_KEY = "directMapping";
  const DIRECT_FIELDS = ["name", "start", "end", "status", "responsible", "progress"];
  const DIRECT_FIELD_AUTOMAP_LABELS = {
    name: ["Titre", "Nom", "Title", "Name", "Libellé"],
    start: ["DateDebut", "Début", "Start", "StartDate"],
    end: ["DateFin", "Fin", "End", "EndDate", "Échéance"],
    status: ["Statut"],
    responsible: ["Responsable"],
    progress: ["Avancement"]
  };
  const TABLE_DEFAULT_VISIBLE_FIELDS = ["name", "start", "end", "status", "responsible", "progress"];
  const TABLE_FIELD_WIDTHS = {
    name: "30%",
    start: "130px",
    end: "130px",
    status: "150px",
    responsible: "170px",
    progress: "120px"
  };
  const TABLE_TITLE_WIDTH = { min: 125, initial: 240, max: 900 };

  let zoomMode = "all";
  let allRecords = [];
  const statuses = window.workspaceStatuses;
  const statusCatalogs = new Map();
  const timelineShowClosed = document.getElementById("timelineShowClosed");
  let showClosed = false;
  let treeRoots = [];
  let flatTracks = [];
  let nodeById = new Map();
  let expandedNodes = {};
  let tableExpandedNodes = {};
  let globalMinDate = null;
  let globalMaxDate = null;
  let visibleStart = null;
  let visibleEnd = null;
  let colorField = "status";
  let paletteIndex = 0;
  let labelsVisible = true;
  let compactChildren = false;
  let allowEditing = false;
  let tableAllowEditing = false;
  const planningLayout = document.documentElement.dataset.planningLayout === "true";
  const planningWide = matchMedia("(min-width: 701px)");
  let viewMode = planningLayout ? "split" : "timeline";
  function levelLabel(level) {
    return String(directMappingConfig.levels[level]?.label || "").trim() || `Niveau ${level}`;
  }
  const alignedLayout = () => planningLayout && viewMode === "split" && planningWide.matches;
  const tableExpansion = () => alignedLayout() ? expandedNodes : tableExpandedNodes;
  let timelineScopes = [];
  let tableSelection = new Set();
  let tableSelectionAnchor = null;
  let timelineSortField = "default";
  let hierarchySort = HierarchySort.normalize();
  let extraSort = null;
  let nativeRowOrder = new Map();
  let tableVisibleFields = [...TABLE_DEFAULT_VISIBLE_FIELDS];
  let tableTitleWidth = TABLE_TITLE_WIDTH.initial;
  let tableColumnFilters = {};
  let openTableFilterField = null;
  let currentTableId = null;
  let currentViewRecords = null;
  let latestWriteSummary = "docApi.applyUserActions (mapping interne)";
  let selectedNodeId = null;
  let directMappingConfig = normalizeDirectMappingConfig();
  let optionalLevelsOpen = false;
  let directMappingModeActive = hasDirectMappingConfig(directMappingConfig);
  let directRefreshTimer = null;
  let directRefreshInFlight = false;
  let directRefreshQueued = false;
  let directRefreshWaiters = [];
  let directRefreshRequest = null;
  let directRefreshQueuedRequest = null;
  let sourceColumnMetaPromise = null;
  const sourceColumnMetaCache = new Map();
  const directTableRowsCache = new Map();
  let directUnconstrainedTreeCache = null;
  let directBuildConfigSignature = null;
  const tableMetaCache = new Map();
  const refOptionsCache = new Map();
  const referenceRows = new Map();
  const tooltipState = { nodeId: null, editingField: null, draftValue: null, forceRefresh: false };
  let tooltipHideTimer = null;

  const mappingInfoEl = document.getElementById("mappingInfo");
  const debugStatusEl = document.getElementById("debugStatus");
  const debugSyncModeEl = document.getElementById("debugSyncMode");
  const debugActionEl = document.getElementById("debugAction");
  const taskListEl = document.getElementById("taskList");
  const timelineGridEl = document.getElementById("timelineGrid");
  const yearsRowEl = document.getElementById("yearsRow");
  const monthsRowEl = document.getElementById("monthsRow");
  const weeksRowEl = document.getElementById("weeksRow");
  const daysRowEl = document.getElementById("daysRow");
  const timelineHeaderEl = document.getElementById("timelineHeader");
  const timelineBodyEl = document.getElementById("timelineBody");
  const currentPeriodEl = document.getElementById("currentPeriod");
  const colorFieldSelect = document.getElementById("colorFieldSelect");
  const paletteButton = document.getElementById("nextPalette");
  const toastContainer = document.getElementById("toastContainer");
  const tooltipEl = document.getElementById("tooltip");
  const ttStartEl = document.getElementById("ttStart");
  const ttEndEl = document.getElementById("ttEnd");
  const ttExtraEl = document.getElementById("ttExtra");
  const dragBubbleEl = document.getElementById("dragBubble");
  const taskCountEl = document.getElementById("taskCount");
  const expandAllBtn = document.getElementById("expandAllBtn");
  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const todayBtn = document.getElementById("todayBtn");
  const toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
  const toggleLabelsBtn = document.getElementById("toggleLabelsBtn");
  const groupChildrenBtn = document.getElementById("groupChildrenBtn");
  const toggleDateEditBtn = document.getElementById("toggleDateEditBtn");
  const ganttContainer = document.getElementById("ganttContainer");
  const toggleMappingPanelBtn = document.getElementById("toggleMappingPanelBtn");
  const mappingPanelEl = document.getElementById("mappingPanel");
  const debugPanelEl = document.getElementById("debugPanel");
  const paneDivider = document.getElementById("paneDivider");
  const timelineViewBtn = document.getElementById("timelineViewBtn");
  const addLevel1Btn = document.getElementById("addLevel1Btn");
  const tableViewEl = document.getElementById("tableView");
  const hierarchyTableWrapEl = document.getElementById("hierarchyTableWrap");
  const tableAddLevel1Btn = document.getElementById("tableAddLevel1Btn");
  const tableExpandAllBtn = document.getElementById("tableExpandAllBtn");
  const tableToggleEditBtn = document.getElementById("tableToggleEditBtn");
  const timelineDateSortSelect = document.getElementById("timelineDateSortSelect");
  const tableToolbarActionsEl = document.getElementById("tableToolbarActions");
  const tableFieldPickerEl = document.getElementById("tableFieldPicker");
  const tableFieldSelectBtn = document.getElementById("tableFieldSelectBtn");
  const tableFieldSelect = document.getElementById("tableFieldSelect");
  const zoomControlsEl = document.querySelector(".zoom-controls");
  const planningModeButtons = [...document.querySelectorAll("[data-planning-mode]")];
  const planningDisplay = document.querySelector(".planning-display");
  const ganttBody = document.querySelector(".gantt-body");

  const dragState = {
    active: false,
    type: null,
    bar: null,
    milestone: null,
    nodeId: null,
    originalStart: null,
    originalEnd: null,
    originalMilestoneDate: null,
    startX: 0,
    pxPerDay: 0
  };

  function setDebugStatus(message) {
    if (debugStatusEl) debugStatusEl.textContent = message;
  }

  function setDebugAction(message) {
    if (debugActionEl) debugActionEl.textContent = message;
  }

  function setDebugSyncMode(message) {
    latestWriteSummary = message;
    if (debugSyncModeEl) debugSyncModeEl.textContent = message;
  }

  function serializedState() {
    return {
      zoomMode,
      rangeLayoutVersion: 2,
      ...(planningLayout ? { planningLayoutVersion: 1, tableTitleWidth, showClosed } : {}),
      colorField,
      paletteIndex,
      extraSort,
      labelsVisible,
      compactChildren,
      allowEditing,
      tableAllowEditing,
      viewMode,
      selectedViewMode: viewMode,
      timelineSortField,
      tableVisibleFields,
      tableColumnFilters,
      expandedNodes,
      tableExpandedNodes,
      visibleStart: visibleStart ? toGristDateString(visibleStart) : null,
      visibleEnd: visibleEnd ? toGristDateString(visibleEnd) : null
    };
  }

  function applyState(s, options = {}) {
    if (!s || typeof s !== "object") return;
    const { includeViewMode = true } = options;
    zoomMode = s.rangeLayoutVersion === 2 && ZOOMS[s.zoomMode] ? s.zoomMode : "all";
    if (s.colorField) colorField = s.colorField;
    if (Number.isInteger(s.paletteIndex) && PALETTES[s.paletteIndex]) paletteIndex = s.paletteIndex;
    extraSort = parseExtraFieldKey(s.extraSort?.field) && ["asc", "desc"].includes(s.extraSort.direction) ? s.extraSort : null;
    if (typeof s.labelsVisible === "boolean") labelsVisible = s.labelsVisible;
    if (typeof s.compactChildren === "boolean") compactChildren = s.compactChildren;
    if (typeof s.allowEditing === "boolean") allowEditing = s.allowEditing;
    else if (typeof s.allowTimelineDateEdit === "boolean") allowEditing = s.allowTimelineDateEdit;
    const savedViewMode = s.selectedViewMode || s.viewMode;
    if (includeViewMode && (savedViewMode === "table" || savedViewMode === "timeline" || planningLayout && savedViewMode === "split"))
      viewMode = planningLayout && !s.planningLayoutVersion && savedViewMode === "timeline" ? "split" : savedViewMode;
    const savedTimelineSortField = s.timelineSortField || s.tableSortField;
    if (isValidDateSortField(savedTimelineSortField)) timelineSortField = savedTimelineSortField;
    if (Array.isArray(s.tableVisibleFields)) tableVisibleFields = sanitizeTableVisibleFields(s.tableVisibleFields);
    if (s.tableColumnFilters && typeof s.tableColumnFilters === "object") tableColumnFilters = sanitizeTableColumnFilters(s.tableColumnFilters);
    tableAllowEditing = typeof s.tableAllowEditing === "boolean" ? s.tableAllowEditing : allowEditing;
    if (planningLayout) {
      if (!s.planningLayoutVersion && allowEditing !== tableAllowEditing) allowEditing = false;
      tableAllowEditing = allowEditing;
      if (typeof s.showClosed === "boolean") showClosed = s.showClosed;
      if (Number.isFinite(s.tableTitleWidth)) tableTitleWidth = clampTitleWidth(s.tableTitleWidth);
    }
    if (s.expandedNodes && typeof s.expandedNodes === "object") expandedNodes = { ...s.expandedNodes };
    const savedTableExpansion = s.tableExpandedNodes ?? s.expandedNodes;
    if (savedTableExpansion && typeof savedTableExpansion === "object") tableExpandedNodes = { ...savedTableExpansion };
    if (s.rangeLayoutVersion === 2 && s.visibleStart) visibleStart = normalizeDate(s.visibleStart);
    if (s.rangeLayoutVersion === 2 && s.visibleEnd) visibleEnd = normalizeDate(s.visibleEnd);
  }

  function createEmptyDirectLevelConfig() {
    return { tableId: "", parentCol: "", nameCol: "", startCol: "", endCol: "", statusCol: "", responsibleCol: "", progressCol: "", extraFields: [] };
  }

  function normalizeDirectMappingConfig(config) {
    const normalized = { levels: {} };
    for (const levelInfo of LEVELS) {
      const existing = config?.levels?.[levelInfo.level] || {};
      normalized.levels[levelInfo.level] = normalizeDirectLevelConfig(existing, levelInfo.level);
    }
    return normalized;
  }


  function normalizeExtraField(field, level, index) {
    const id = String(field?.id || `extra_${level}_${Date.now()}_${index}`).replace(/[^a-zA-Z0-9_-]/g, "_");
    return { id, label: String(field?.label || "").trim(), colId: String(field?.colId || "") };
  }

  function normalizeDirectLevelConfig(existing, level) {
    const cfg = { ...createEmptyDirectLevelConfig(), ...existing };
    cfg.extraFields = Array.isArray(existing?.extraFields)
      ? existing.extraFields.map((field, index) => normalizeExtraField(field, level, index)).filter((field) => field.id)
      : [];
    return cfg;
  }

  function normalizeAutomapText(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toLowerCase();
  }

  function columnsForTable(tableId, { writableOnly = true } = {}) {
    return Array.from(sourceColumnMetaCache.values())
      .filter((col) => col.tableId === tableId && (!writableOnly || !col.isFormula));
  }

  function findAutomapColumn(tableId, labels, options = {}) {
    const wanted = new Set(labels.map(normalizeAutomapText));
    return columnsForTable(tableId, options)
      .filter((col) => !options.onlyTypes || options.onlyTypes.includes(baseGristType(col.type)))
      .find((col) => wanted.has(normalizeAutomapText(col.label)) || wanted.has(normalizeAutomapText(col.colId))) || null;
  }

  function automapDirectLevelConfig(cfg) {
    if (!cfg?.tableId) return false;
    let changed = false;
    for (const field of DIRECT_FIELDS) {
      const key = `${field}Col`;
      if (cfg[key]) continue;
      const onlyTypes = field === "start" || field === "end" ? ["Date", "DateTime"] : null;
      const col = findAutomapColumn(cfg.tableId, DIRECT_FIELD_AUTOMAP_LABELS[field] || [], { onlyTypes, writableOnly: false });
      if (col) {
        cfg[key] = col.colId;
        changed = true;
      }
    }
    return changed;
  }

  function fieldKeyForExtra(extra) {
    return `extra:${extra.id}`;
  }

  function parseExtraFieldKey(field) {
    return String(field || "").startsWith("extra:") ? String(field).slice(6) : null;
  }

  function extraFieldConfigForNode(node, field) {
    const extraId = parseExtraFieldKey(field);
    if (!extraId || !node) return null;
    return node.extraFields?.[extraId] || null;
  }

  function extraFieldDefinitionsForLevel(level) {
    const cfg = directMappingConfig.levels[level];
    return (cfg?.extraFields || []).filter((field) => field.label && field.colId);
  }

  function allTableFieldDefs() {
    const defaults = [
      { field: "name", label: "Élément", width: TABLE_FIELD_WIDTHS.name },
      { field: "start", label: "Début", width: TABLE_FIELD_WIDTHS.start },
      { field: "end", label: "Fin", width: TABLE_FIELD_WIDTHS.end },
      { field: "status", label: "Statut", width: TABLE_FIELD_WIDTHS.status },
      { field: "responsible", label: "Responsable", width: TABLE_FIELD_WIDTHS.responsible },
      { field: "progress", label: "Avancement", width: TABLE_FIELD_WIDTHS.progress }
    ];
    const extras = [];
    const seen = new Set(defaults.map((def) => def.field));
    for (const levelInfo of LEVELS) {
      for (const extra of extraFieldDefinitionsForLevel(levelInfo.level)) {
        const field = fieldKeyForExtra(extra);
        if (seen.has(field)) continue;
        seen.add(field);
        extras.push({ field, label: extra.label, width: "150px", level: levelInfo.level });
      }
    }
    return [...defaults, ...extras];
  }

  function sanitizeTableVisibleFields(fields = tableVisibleFields) {
    const available = allTableFieldDefs().map((def) => def.field);
    const selected = fields.filter((field) => available.includes(field));
    return selected.length ? selected : [...TABLE_DEFAULT_VISIBLE_FIELDS].filter((field) => available.includes(field));
  }

  function isTableFilterableField(field) {
    return field !== "start" && field !== "end" && field !== "progress";
  }

  function sanitizeTableColumnFilters(filters = tableColumnFilters) {
    const available = new Set(allTableFieldDefs().map((def) => def.field).filter(isTableFilterableField));
    const normalized = {};
    for (const [field, values] of Object.entries(filters || {})) {
      if (!available.has(field) || !Array.isArray(values)) continue;
      const cleanValues = Array.from(new Set(values.map((value) => String(value))));
      if (cleanValues.length) normalized[field] = cleanValues;
    }
    return normalized;
  }

  function hasActiveTableFilters() {
    return Object.values(tableColumnFilters || {}).some((values) => Array.isArray(values) && values.length);
  }

  function pruneHiddenTableFilters() {
    const visible = new Set(tableVisibleFields);
    for (const field of Object.keys(tableColumnFilters || {})) {
      if (!visible.has(field)) delete tableColumnFilters[field];
    }
  }

  function saveDirectMappingConfig() {
    grist.setOption(DIRECT_MAPPING_OPTION_KEY, directMappingConfig).catch(error => {
      showToast(error.message || "Impossible d’enregistrer le mapping Grist", "error");
    });
  }

  function hasDirectMappingConfig(config) {
    const level1 = config?.levels?.[1];
    return !!(level1?.tableId && level1?.nameCol);
  }

  function directMappingWaitMessage(config = directMappingConfig) {
    const level1 = config?.levels?.[1];
    if (!level1?.tableId) return "Dans Mapping, choisissez la table du niveau 1.";
    if (!level1?.nameCol) return "Dans Mapping, choisissez la colonne Titre du niveau 1.";
    return "Aucun élément à afficher.";
  }

  function clearDirectRecords() {
    allRecords = [];
    treeRoots = [];
    flatTracks = [];
    nodeById = new Map();
    globalMinDate = null;
    globalMaxDate = null;
    directUnconstrainedTreeCache = null;
    directBuildConfigSignature = null;
  }

  function saveState() {
    grist.setOption(WIDGET_STATE_OPTION_KEY, serializedState())
      .catch(error => console.warn("Impossible de sauvegarder l’état du widget Grist :", error));
  }

  function normalizeDate(value) {
    if (!value) return null;
    if (Array.isArray(value)) {
      if (!["D", "d"].includes(value[0])) return null;
      value = value[1];
    }
    if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    if (typeof value === "number") {
      const d = new Date(value * 1000);
      return isNaN(d.getTime()) ? null : new Date(d.getFullYear(), d.getMonth(), d.getDate());
    }
    const dateOnly = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
    const d = new Date(dateOnly ? value + "T00:00:00" : value);
    if (isNaN(d.getTime())) return null;
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function addDays(date, n) {
    const d = new Date(date.getTime());
    d.setDate(d.getDate() + n);
    return d;
  }

  function addMonths(date, n) {
    const d = new Date(date.getTime());
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + n);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }

  function diffInDays(a, b) {
    const da = normalizeDate(a);
    const db = normalizeDate(b);
    return Math.round((db - da) / 86400000);
  }

  function startOfYear(date) { return new Date(date.getFullYear(), 0, 1); }
  function endOfYear(date) { return new Date(date.getFullYear(), 11, 31); }
  function isWeekend(d) { return d.getDay() === 0 || d.getDay() === 6; }
  function isSameDay(a, b) { return a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }

  function formatDate(d) {
    if (!d) return "–";
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
  }

  function formatDateShort(d) {
    if (!d) return "–";
    return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`;
  }

  function toGristDateString(d) {
    if (!d) return null;
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function isoWeekNumber(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
  }

  function cleanRecordForUpdate(obj) {
    const out = {};
    for (const [key, value] of Object.entries(obj || {})) {
      if (value !== undefined && key !== "id") out[key] = value;
    }
    return out;
  }

  function hashStringToInt(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return Math.abs(h);
  }

  function showToast(message, type = "info") {
    if (!toastContainer) return;
    const el = document.createElement("div");
    el.className = "toast " + (type === "success" ? "success" : type === "error" ? "error" : "");
    el.textContent = message;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  function showDragBubble(html, x, y) {
    if (!dragBubbleEl) return;
    dragBubbleEl.innerHTML = html;
    dragBubbleEl.style.left = x + "px";
    dragBubbleEl.style.top = y + "px";
    dragBubbleEl.classList.add("visible");
  }

  function hideDragBubble() {
    if (dragBubbleEl) dragBubbleEl.classList.remove("visible");
  }

  function coalesce(...values) {
    for (const value of values) {
      if (value !== undefined && value !== null && String(value).trim() !== "") return value;
    }
    return null;
  }

  function mappedEntry(mapped, aliases) {
    for (const alias of aliases || []) {
      if (Object.prototype.hasOwnProperty.call(mapped, alias) && mapped[alias] !== undefined && mapped[alias] !== null && String(mapped[alias]).trim() !== "") {
        return { alias, value: mapped[alias] };
      }
    }
    return { alias: null, value: null };
  }

  function mappedValue(mapped, aliases) {
    return mappedEntry(mapped, aliases).value;
  }

  function hasLevelSpecificSource(sourceEntries, level) {
    return !!(sourceEntries?.rowId?.alias && sourceEntries.rowId.alias.startsWith(`level${level}`));
  }

  function isGristList(value) {
    return Array.isArray(value) && value[0] === "L";
  }

  function looksLikeSingleRefTuple(value) {
    return Array.isArray(value) && value.length >= 1 && value.length <= 3 && !isGristList(value) && !Array.isArray(value[0]) &&
      !(typeof value[0] === "object" && value[0] !== null) &&
      (value.length === 1 || value[1] == null || typeof value[1] === "string") &&
      (value.length < 3 || value[2] == null || typeof value[2] === "string");
  }

  function splitListValue(value) {
    if (!Array.isArray(value)) return [value];
    if (!value.length) return [];
    if (isGristList(value)) return value.slice(1);
    if (looksLikeSingleRefTuple(value)) return [value];
    if (Array.isArray(value[0]) || (typeof value[0] === "object" && value[0] !== null)) return value;
    return value;
  }

  function valueAtListIndex(value, index, listLength) {
    if (value == null || listLength <= 1) return value;
    const values = splitListValue(value);
    if (values.length === listLength) return values[index];
    return value;
  }

  function parseRefValue(value) {
    if (value == null) return { label: "", rowId: null, tableId: null };
    if (Array.isArray(value)) {
      if (!value.length) return { label: "", rowId: null, tableId: null };
      if (value[0] === "R") return { rowId: Number(value[2]), label: String(value[2]), tableId: value[1] };
      if (isGristList(value)) return parseRefValue(value[1]);
      if (Array.isArray(value[0]) || (typeof value[0] === "object" && value[0] !== null)) return parseRefValue(value[0]);
      const rowId = Number(value[0]);
      return {
        label: value[1] != null ? String(value[1]) : String(value[0] ?? ""),
        rowId: Number.isFinite(rowId) ? rowId : null,
        tableId: value[2] != null ? String(value[2]) : null
      };
    }
    if (typeof value === "object") {
      const rowId = Number(value.id ?? value.rowId ?? value.Ref ?? value.ref);
      const label = value.label ?? value.name ?? value.displayValue ?? value.value ?? value.title ?? value.id ?? "";
      const tableId = value.tableId ?? value.table ?? value.tableName ?? null;
      return { label: String(label || ""), rowId: Number.isFinite(rowId) ? rowId : null, tableId: tableId ? String(tableId) : null };
    }
    return { label: String(value), rowId: Number.isFinite(Number(value)) ? Number(value) : null, tableId: null };
  }

  function parseRefValues(value) {
    return splitListValue(value).map(parseRefValue).filter((ref) => (ref.label || "").trim());
  }

  function displayValueForField(value) {
    const refs = parseRefValues(value);
    if (refs.length) return refs.map((ref) => ref.label).join(", ");
    return value == null ? "" : String(value);
  }

  function rawValueForField(node, field) {
    if (field === "progress") return node.progress == null ? "" : Number(node.progress.toFixed(10));
    return node?.fieldRawValues && Object.prototype.hasOwnProperty.call(node.fieldRawValues, field)
      ? node.fieldRawValues[field]
      : fieldDisplayValue(node, field);
  }

  function parseProgress(value, baseOne) {
    if (value == null || value === "") return null;
    if (typeof baseOne === "boolean") {
      const n = Number(String(value).trim().replace(",", "."));
      return Number.isFinite(n) ? Math.max(0, Math.min(100, n * (baseOne ? 100 : 1))) : null;
    }
    if (typeof value === "string") {
      const cleaned = value.replace("%", "").replace(",", ".").trim();
      if (!cleaned) return null;
      const n = Number(cleaned);
      if (!Number.isFinite(n)) return null;
      return Math.max(0, Math.min(100, n <= 1 && !value.includes("%") ? n * 100 : n));
    }
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return Math.max(0, Math.min(100, n <= 1 ? n * 100 : n));
  }

  function makeNodeId(level, parts, refInfo, source, sourceEntries) {
    const pathId = `L${level}:path:${parts.map((p) => String(p || "").trim()).join("›")}`;
    const hasStableLevelSource = hasLevelSpecificSource(sourceEntries, level);
    if (hasStableLevelSource && source.tableId && source.rowId != null) return `L${level}:src:${source.tableId}:${source.rowId}`;
    if (refInfo && refInfo.tableId && refInfo.rowId != null) return `L${level}:ref:${refInfo.tableId}:${refInfo.rowId}`;
    if (refInfo && refInfo.rowId != null) return `L${level}:ref:${refInfo.rowId}`;
    return pathId;
  }

  function normalizedHierarchyLabel(value) {
    return String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLocaleLowerCase("fr");
  }

  function groupingKey(node) {
    return `${node.level}::${node.parentId || ""}::${normalizedHierarchyLabel(node.label)}`;
  }

  function earliestDate(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return a < b ? a : b;
  }

  function latestDate(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return a > b ? a : b;
  }

  function mergeDuplicateNodeData(target, duplicate) {
    for (const rowId of duplicate.rawRows) {
      if (!target.rawRows.includes(rowId)) target.rawRows.push(rowId);
    }
    if (duplicate.sourceIndex < target.sourceIndex) target.sourceIndex = duplicate.sourceIndex;
    if (!target.firstDisplayRowId && duplicate.firstDisplayRowId) target.firstDisplayRowId = duplicate.firstDisplayRowId;

    target.startDate = earliestDate(target.startDate, duplicate.startDate);
    target.endDate = latestDate(target.endDate, duplicate.endDate);
    target.explicitDates = target.explicitDates || duplicate.explicitDates;
    if (!target.status && duplicate.status) target.status = duplicate.status;
    if (!target.responsible && duplicate.responsible) target.responsible = duplicate.responsible;
    if (target.progress == null && duplicate.progress != null) target.progress = duplicate.progress;
    target.fieldRawValues = { ...(duplicate.fieldRawValues || {}), ...(target.fieldRawValues || {}) };
    if (target.order == null || (duplicate.order != null && duplicate.order < target.order)) target.order = duplicate.order;

    target.source = {
      tableId: target.source.tableId || duplicate.source.tableId || null,
      rowId: target.source.rowId != null ? target.source.rowId : duplicate.source.rowId,
      startCol: target.source.startCol || duplicate.source.startCol || null,
      endCol: target.source.endCol || duplicate.source.endCol || null,
      progressCol: target.source.progressCol || duplicate.source.progressCol || null,
      progressBaseOne: target.source.progressBaseOne ?? duplicate.source.progressBaseOne,
      nameCol: target.source.nameCol || duplicate.source.nameCol || null,
      statusCol: target.source.statusCol || duplicate.source.statusCol || null,
      responsibleCol: target.source.responsibleCol || duplicate.source.responsibleCol || null,
      parentCol: target.source.parentCol || duplicate.source.parentCol || null,
      extraCols: { ...(duplicate.source.extraCols || {}), ...(target.source.extraCols || {}) }
    };
    target.fallbackAliases = target.fallbackAliases || duplicate.fallbackAliases;
  }

  function dedupeHierarchySiblings(siblings, nodes) {
    const unique = [];
    const byKey = new Map();

    for (const node of siblings) {
      const key = groupingKey(node);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, node);
        unique.push(node);
        continue;
      }

      mergeDuplicateNodeData(existing, node);
      for (const child of node.children) {
        child.parentId = existing.id;
        existing.children.push(child);
      }
      nodes.delete(node.id);
    }

    for (const node of unique) {
      node.children = dedupeHierarchySiblings(node.children, nodes);
    }

    return unique;
  }

  function createEmptyNode({ id, level, label, parentId, sourceIndex, sourceRowId, source }) {
    return {
      id,
      level,
      label: label || `(Niveau ${level} sans nom)`,
      parentId: parentId || null,
      children: [],
      sourceIndex,
      firstDisplayRowId: sourceRowId,
      startDate: null,
      endDate: null,
      aggStart: null,
      aggEnd: null,
      explicitDates: false,
      isMilestone: false,
      milestoneDate: null,
      status: "",
      responsible: "",
      progress: null,
      order: null,
      source: source || {},
      fallbackAliases: {},
      rawRows: [],
      fieldRawValues: {}
    };
  }

  function mergeNodeData(node, data) {
    if (!node.rawRows.includes(data.displayRowId)) node.rawRows.push(data.displayRowId);
    if (data.sourceIndex < node.sourceIndex) node.sourceIndex = data.sourceIndex;
    if (!node.firstDisplayRowId && data.displayRowId) node.firstDisplayRowId = data.displayRowId;

    if (data.startDate || data.endDate) {
      node.startDate = data.startDate || node.startDate;
      node.endDate = data.endDate || node.endDate;
      node.explicitDates = true;
    }
    if (!node.status && data.status) node.status = data.status;
    if (!node.responsible && data.responsible) node.responsible = data.responsible;
    if (node.progress == null && data.progress != null) node.progress = data.progress;
    node.fieldRawValues = { ...(node.fieldRawValues || {}), ...(data.fieldRawValues || {}) };
    if (node.order == null && data.order != null) node.order = data.order;

    node.source = {
      tableId: node.source.tableId || data.source.tableId || null,
      rowId: node.source.rowId != null ? node.source.rowId : data.source.rowId,
      startCol: node.source.startCol || data.source.startCol || null,
      endCol: node.source.endCol || data.source.endCol || null,
      progressCol: node.source.progressCol || data.source.progressCol || null,
      progressBaseOne: node.source.progressBaseOne ?? data.source.progressBaseOne,
      nameCol: node.source.nameCol || data.source.nameCol || null,
      statusCol: node.source.statusCol || data.source.statusCol || null,
      responsibleCol: node.source.responsibleCol || data.source.responsibleCol || null,
      parentCol: node.source.parentCol || data.source.parentCol || null
    };
    node.fallbackAliases = data.fallbackAliases || node.fallbackAliases;
  }

  function hierarchyDescriptor(node) {
    const childDates=key=>(node.children||[]).map(child=>hierarchyDescriptor(child)[key]).filter(value=>value!==null);
    const starts=childDates('start'),ends=childDates('end');
    return {id:node.source?.rowId ?? node.id,title:node.label,start:HierarchySort.date(node.startDate) ?? (starts.length?Math.min(...starts):null),end:HierarchySort.date(node.endDate) ?? (ends.length?Math.max(...ends):null),priority:node.sortPriority ?? null,manual:node.order ?? node.source?.rowId ?? node.sourceIndex};
  }
  function sortNodes(a, b) {
    if (a.level !== b.level) return a.level - b.level;
    if (extraSort && extraFieldDefinitionsForLevel(a.level).some(extra => fieldKeyForExtra(extra) === extraSort.field)) {
      const byExtra = compareExtraValues(a, b, extraSort);
      if (byExtra) return byExtra;
    }
    const scope = a.level === 1 ? "projects" : "children";
    if (hierarchySort[scope] === "native" && a.source.tableId === currentTableId && b.source.tableId === currentTableId) {
      const byGrist = (nativeRowOrder.get(a.source.rowId) ?? Infinity) - (nativeRowOrder.get(b.source.rowId) ?? Infinity);
      if (byGrist) return byGrist;
    }
    return HierarchySort.compare(hierarchyDescriptor(a), hierarchyDescriptor(b),
      hierarchySort[scope] === "native" ? (scope === "projects" ? "title" : "end") : hierarchySort[scope]);
  }

  function compareExtraValues(a, b, { field, direction }) {
    const value = node => {
      const type = baseGristType(sourceColumnMeta(node, field)?.type);
      const raw = rawValueForField(node, field);
      if (raw == null || raw === "") return null;
      if (type === "Date" || type === "DateTime") return HierarchySort.date(Array.isArray(raw) ? raw[1] : raw);
      if (type === "Numeric" || type === "Int" || type === "Bool") return Number(raw);
      return fieldDisplayValue(node, field) || null;
    };
    const left = value(a), right = value(b);
    if (left == null || right == null) return Number(left == null) - Number(right == null);
    const compared = typeof left === "number" && typeof right === "number" ? left - right :
      String(left).localeCompare(String(right), "fr", { numeric: true, sensitivity: "base" });
    return direction === "asc" ? compared : -compared;
  }

  function sourceOrderComparison(a, b) {
    return (a.sourceIndex ?? Infinity) - (b.sourceIndex ?? Infinity) || a.label.localeCompare(b.label, "fr");
  }

  function isValidDateSortField(value) {
    return value === "default" || /^date(?:Start|End)[1-3]$/.test(value || "");
  }

  function computeGlobalRange(nodes) {
    let min = null;
    let max = null;
    if (!Array.isArray(nodes) || !nodes.length) return { min, max, hasRecords: false, hasDateRange: false };
    for (const n of nodes) {
      for (const d of [n.startDate, n.endDate, n.aggStart, n.aggEnd, n.milestoneDate]) {
        if (!d) continue;
        if (!min || d < min) min = d;
        if (!max || d > max) max = d;
      }
    }
    return { min, max, hasRecords: true, hasDateRange: !!(min && max) };
  }

  function hasLoadedRecordsWithoutDates() {
    return allRecords.length > 0 && (!globalMinDate || !globalMaxDate);
  }

  function resetTimelineViewportForNoDateRange() {
    timelineGridEl.style.width = "";
    timelineGridEl.style.height = "";
    timelineGridEl.style.minHeight = "";
    timelineBodyEl.style.height = "";
    timelineBodyEl.style.minHeight = "";
    yearsRowEl.innerHTML = monthsRowEl.innerHTML = weeksRowEl.innerHTML = daysRowEl.innerHTML = "";
    currentPeriodEl.textContent = "–";
  }

  function renderNoDateRangeMessage() {
    resetTimelineViewportForNoDateRange();
    timelineGridEl.innerHTML = `<div class="empty">${escapeHtml(NO_DATE_RANGE_MESSAGE)}</div>`;
  }

  function isNodeExpanded(node, expansion = expandedNodes) {
    if (!node.children.length) return false;
    return expansion[node.id] !== false;
  }

  function statusAvailable(node) {
    if (!planningLayout || !statuses || showClosed) return true;
    return (node.statusCategory || "open") === "open" || node.children.some(statusAvailable);
  }

  function scopedTimelineNodes() {
    const nodes = [];
    function addDescendants(node) {
      if (!statusAvailable(node)) return;
      nodes.push(node);
      node.children.forEach(addDescendants);
    }
    timelineScopes.forEach(addDescendants);
    return nodes;
  }

  function refreshTimelineRange(reset = false) {
    const roots = new Set();
    for (const id of tableSelection) {
      const root = ancestorChainForNode(nodeById.get(id))[0];
      if (root && statusAvailable(root)) roots.add(root);
    }
    const nextScopes = (alignedLayout() || !roots.size ? treeRoots.filter(statusAvailable) : [...roots]).sort(compareNodesForTimeline);
    reset ||= nextScopes.length !== timelineScopes.length
      || nextScopes.some((root, index) => root.id !== timelineScopes[index].id);
    timelineScopes = nextScopes;
    const range = computeGlobalRange(scopedTimelineNodes());
    globalMinDate = range.min;
    globalMaxDate = range.max;
    if (reset || zoomMode === "all") setVisibleRangeForZoom();
    else keepOrRecomputeVisibleRange();
  }

  function buildTracks() {
    if (alignedLayout()) {
      flatTracks = visibleTableRows().map(node => ({ kind: "node", node }));
      return flatTracks;
    }
    const tracks = [];
    function walk(node) {
      if (!statusAvailable(node)) return;
      const children = sortedTimelineChildren(node).filter(statusAvailable);
      tracks.push({ kind: "node", node });
      if (!isNodeExpanded(node)) return;
      if (compactChildren && children.length && children.every((c) => !c.children.length && !isNodeSelected(c.id))) {
        tracks.push({ kind: "compact", parent: node, nodes: children });
      } else {
        children.forEach(walk);
      }
    }
    [...timelineScopes].sort(compareNodesForTimeline).forEach(walk);
    flatTracks = tracks;
    return tracks;
  }

  function getNavigationBounds() {
    if (!globalMinDate || !globalMaxDate) return { minAllowed: null, maxAllowed: null };
    const minDate = globalMinDate;
    const maxDate = globalMaxDate;
    if (zoomMode === "all") {
      return {
        minAllowed: new Date(minDate.getFullYear() - 2, 0, 1),
        maxAllowed: new Date(maxDate.getFullYear() + 2, 11, 31)
      };
    }
    const fullSpan = diffInDays(minDate, maxDate) + 1;
    const requested = ZOOMS[zoomMode]?.spanDays || fullSpan;
    const marginDays = Math.max(15, requested);
    const todayRange = positionRangeAroundToday(getZoomSpan());
    return {
      minAllowed: new Date(Math.min(addDays(minDate, -marginDays), addDays(todayRange.start, -marginDays))),
      maxAllowed: new Date(Math.max(addDays(maxDate, marginDays), addDays(todayRange.end, marginDays)))
    };
  }

  function positionRangeAroundReferenceDate(referenceDate, span) {
    const daysBeforeReference = Math.floor(span * TODAY_POSITION_RATIO);
    const start = addDays(referenceDate, -daysBeforeReference);
    return { start, end: addDays(start, span - 1) };
  }

  function positionRangeAroundToday(span) {
    return positionRangeAroundReferenceDate(normalizeDate(new Date()), span);
  }

  function setAllZoomRange() {
    const interval = Math.max(1, diffInDays(globalMinDate, globalMaxDate));
    const margin = Math.max(1, Math.ceil(interval * 0.05));
    visibleStart = addDays(globalMinDate, -margin);
    visibleEnd = addDays(globalMaxDate, margin);
  }

  function getTimelineAvailableWidth() {
    return timelineBodyEl?.clientWidth || timelineHeaderEl?.clientWidth || 800;
  }

  function getZoomSpan() {
    return ZOOMS[zoomMode]?.spanDays || 30;
  }

  function setVisibleRangeForZoom() {
    if (!globalMinDate || !globalMaxDate) {
      visibleStart = null;
      visibleEnd = null;
      return;
    }
    if (zoomMode === "all") {
      setAllZoomRange();
      return;
    }
    const span = getZoomSpan();
    const range = positionRangeAroundToday(span);
    let start = range.start;
    let end = range.end;
    const { minAllowed, maxAllowed } = getNavigationBounds();
    if (start < minAllowed) { start = new Date(minAllowed.getTime()); end = addDays(start, span - 1); }
    if (end > maxAllowed) { end = new Date(maxAllowed.getTime()); start = addDays(end, -span + 1); }
    visibleStart = start;
    visibleEnd = end;
  }

  function keepOrRecomputeVisibleRange() {
    if (!visibleStart || !visibleEnd) return setVisibleRangeForZoom();
    const { minAllowed, maxAllowed } = getNavigationBounds();
    if (!minAllowed || !maxAllowed) return setVisibleRangeForZoom();
    const span = getZoomSpan();
    let start = new Date(visibleStart.getTime());
    let end = addDays(start, span - 1);
    if (start < minAllowed) { start = new Date(minAllowed.getTime()); end = addDays(start, span - 1); }
    if (end > maxAllowed) { end = new Date(maxAllowed.getTime()); start = addDays(end, -span + 1); }
    visibleStart = start;
    visibleEnd = end;
  }

  function getNavigationStepMonths() {
    if (zoomMode === "month") return 1;
    if (zoomMode === "year" || zoomMode === "all") return 3;
    return 0;
  }

  function shiftVisibleRange(direction) {
    if (!visibleStart || !visibleEnd) return;
    const span = diffInDays(visibleStart, visibleEnd) + 1;
    const monthStep = getNavigationStepMonths();
    if (monthStep) {
      visibleStart = addMonths(visibleStart, direction === "left" ? -monthStep : monthStep);
      visibleEnd = addDays(visibleStart, span - 1);
    } else {
      const step = Math.max(1, Math.round(span * NAVIGATION_STEP_RATIO));
      const delta = direction === "left" ? -step : step;
      visibleStart = addDays(visibleStart, delta);
      visibleEnd = addDays(visibleEnd, delta);
    }
    const { minAllowed, maxAllowed } = getNavigationBounds();
    if (visibleStart < minAllowed) { visibleStart = new Date(minAllowed.getTime()); visibleEnd = addDays(visibleStart, span - 1); }
    if (visibleEnd > maxAllowed) { visibleEnd = new Date(maxAllowed.getTime()); visibleStart = addDays(visibleEnd, -span + 1); }
    saveState();
    renderTimelinePane();
  }

  function recomputeCellWidth(totalDays) {
    const bodyWidth = getTimelineAvailableWidth();
    // Every zoom must display its entire announced period inside the viewport.
    const containerWidth = Math.max(1, bodyWidth);
    const cellWidth = containerWidth / Math.max(1, totalDays);
    document.documentElement.style.setProperty("--cell-width", cellWidth + "px");
    return { cellWidth, containerWidth };
  }

  function updateZoomButtons() {
    document.querySelectorAll(".zoom-controls .btn").forEach((btn) => btn.classList.toggle("active", btn.dataset.zoom === zoomMode));
  }

  function initColorFieldSelect() {
    const fields = ["level", "name", "status", "responsible", "progress", "sourceTable", "start", "end"];
    colorFieldSelect.innerHTML = "";
    for (const f of fields) {
      const opt = document.createElement("option");
      opt.value = f;
      opt.textContent = FIELD_LABELS[f] || f;
      colorFieldSelect.appendChild(opt);
    }
    if (!fields.includes(colorField)) colorField = "status";
    colorFieldSelect.value = colorField;
  }

  function colorValue(node) {
    if (colorField === "level") return levelLabel(node.level);
    if (colorField === "name") return node.label;
    if (colorField === "status") return node.status;
    if (colorField === "responsible") return node.responsible;
    if (colorField === "progress") return node.progress == null ? "" : `${Number(node.progress.toFixed(10))}%`;
    if (colorField === "sourceTable") return node.source.tableId || "";
    if (colorField === "start") return node.aggStart ? toGristDateString(node.aggStart) : "";
    if (colorField === "end") return node.aggEnd ? toGristDateString(node.aggEnd) : "";
    return node.label;
  }

  function textForBackground(hex) {
    const channels=hex.replace('#','').match(/../g).map(x=>parseInt(x,16)/255);
    const luminance=channels.map(c=>c<=0.04045?c/12.92:((c+0.055)/1.055)**2.4)
      .reduce((sum,c,i)=>sum+c*[0.2126,0.7152,0.0722][i],0);
    return luminance>0.179?'#000000':'#ffffff';
  }

  function getColorForNode(node) {
    const colors = PALETTES[paletteIndex].colors;
    if (colorField === "level") return colors[node.level % colors.length];
    if (colorField === "status") {
      if (paletteIndex === 0 && node.statusInfo?.color) return node.statusInfo.color;
      const status = String(node.status || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
      const category = node.statusInfo?.category || statuses.classify(status);
      if (category === "done") return colors[0];
      if (category === "cancelled") return colors.at(-1);
      if (["en cours", "ongoing", "started"].includes(status)) return colors[1];
      if (["en attente", "bloque", "blocked"].includes(status)) return colors[2];
      if (!status || ["a faire", "todo", "non demarre"].includes(status)) return colors[3];
    }
    return colors[hashStringToInt(colorValue(node)) % colors.length];
  }

  function buildHeaders() {
    for (const el of [yearsRowEl, monthsRowEl, weeksRowEl, daysRowEl]) {
      el.innerHTML = "";
      el.style.display = "none";
      el.style.gridTemplateColumns = "";
      el.style.position = "";
      el.style.width = "";
      el.style.height = "";
    }
    if (!visibleStart || !visibleEnd) return;
    const totalDays = diffInDays(visibleStart, visibleEnd) + 1;
    if (totalDays <= 0) return;
    const { containerWidth } = recomputeCellWidth(totalDays);
    const dates = Array.from({ length: totalDays }, (_, i) => addDays(visibleStart, i));
    const today = normalizeDate(new Date());

    if (zoomMode === "all") {
      yearsRowEl.style.display = "block";
      yearsRowEl.style.position = "relative";
      yearsRowEl.style.width = containerWidth + "px";
      yearsRowEl.style.height = "24px";
      for (let y = visibleStart.getFullYear(); y <= visibleEnd.getFullYear(); y++) {
        const segStart = y === visibleStart.getFullYear() ? visibleStart : startOfYear(new Date(y, 0, 1));
        const segEnd = y === visibleEnd.getFullYear() ? visibleEnd : endOfYear(new Date(y, 0, 1));
        const cell = document.createElement("div");
        cell.className = "time-cell";
        cell.textContent = String(y);
        cell.style.position = "absolute";
        cell.style.left = ((diffInDays(visibleStart, segStart) / totalDays) * containerWidth) + "px";
        cell.style.width = (((diffInDays(segStart, segEnd) + 1) / totalDays) * containerWidth) + "px";
        cell.style.height = "24px";
        cell.style.display = "flex";
        cell.style.alignItems = "center";
        cell.style.justifyContent = "center";
        yearsRowEl.appendChild(cell);
      }
    } else if (zoomMode === "year") {
      monthsRowEl.style.display = "grid";
      monthsRowEl.style.gridTemplateColumns = `repeat(${totalDays}, var(--cell-width))`;
      addSegmentedHeader(monthsRowEl, dates, (d) => d.getMonth(), (d) => String(d.getMonth() + 1).padStart(2, "0"));
    } else if (zoomMode === "month") {
      monthsRowEl.style.display = "grid";
      weeksRowEl.style.display = "grid";
      monthsRowEl.style.gridTemplateColumns = weeksRowEl.style.gridTemplateColumns = `repeat(${totalDays}, var(--cell-width))`;
      addSegmentedHeader(monthsRowEl, dates, (d) => `${d.getFullYear()}-${d.getMonth()}`, (d) => d.toLocaleDateString("fr-FR", { month: "short", year: "numeric" }));
      addSegmentedHeader(weeksRowEl, dates, (d) => `${d.getFullYear()}-${isoWeekNumber(d)}`, (d) => "S" + isoWeekNumber(d).toString().padStart(2, "0"));
    } else {
      monthsRowEl.style.display = "grid";
      daysRowEl.style.display = "grid";
      monthsRowEl.style.gridTemplateColumns = daysRowEl.style.gridTemplateColumns = `repeat(${totalDays}, var(--cell-width))`;
      addSegmentedHeader(monthsRowEl, dates, (d) => `${d.getFullYear()}-${d.getMonth()}`, (d) => d.toLocaleDateString("fr-FR", { month: "short", year: "numeric" }));
      for (const d of dates) {
        const cell = document.createElement("div");
        cell.className = "time-cell" + (isWeekend(d) ? " weekend" : "") + (isSameDay(d, today) ? " today" : "");
        cell.textContent = d.getDate().toString().padStart(2, "0");
        daysRowEl.appendChild(cell);
      }
    }
    currentPeriodEl.textContent = `${formatDate(visibleStart)} – ${formatDate(visibleEnd)}`;
  }

  function addSegmentedHeader(el, dates, keyFn, labelFn) {
    let start = 0;
    let current = keyFn(dates[0]);
    for (let i = 0; i < dates.length; i++) {
      const isLast = i === dates.length - 1;
      const next = !isLast ? keyFn(dates[i + 1]) : null;
      if (isLast || next !== current) {
        const cell = document.createElement("div");
        cell.className = "time-cell";
        cell.textContent = labelFn(dates[i]);
        cell.style.gridColumn = `${start + 1} / ${i + 2}`;
        el.appendChild(cell);
        start = i + 1;
        current = next;
      }
    }
  }

  function buildSidebarMeta(node) {
    const parts = [];
    if (node.aggStart || node.aggEnd) parts.push(`${formatDateShort(node.aggStart || node.aggEnd)} – ${formatDateShort(node.aggEnd || node.aggStart)}`);
    if (node.status) parts.push(node.status);
    if (node.responsible) parts.push(node.responsible);
    if (node.progress != null) parts.push(`${Number(node.progress.toFixed(10))}%`);
    if (!planningLayout && node.source.tableId) parts.push(`↳ ${node.source.tableId}`);
    return parts.join(" · ");
  }

  function renderTaskList() {
    const showLevels = configuredLevels().length > 1;
    const tracks = buildTracks();
    taskListEl.innerHTML = "";
    taskCountEl.textContent = `${scopedTimelineNodes().length} élément(s)`;
    if (!tracks.length) {
      taskListEl.innerHTML = '<div class="empty">Aucun élément à afficher.</div>';
      return;
    }

    for (const track of tracks) {
      if (track.kind === "compact") {
        const row = document.createElement("div");
        row.className = `task-row child-row level-${Math.min(3, track.parent.level + 1)} compact-row`;
        row.style.paddingLeft = `${planningLayout ? 8 + track.parent.level * 7 : 16 + track.parent.level * 18}px`;
        row.innerHTML = `<div class="task-info"><div class="task-name">${track.nodes.length} élément(s) regroupé(s)</div><div class="task-meta">${track.parent.label}</div></div>`;
        taskListEl.appendChild(row);
        continue;
      }

      const node = track.node;
      const row = document.createElement("div");
      row.className = `task-row ${node.children.length ? "parent-row" : "child-row"} level-${node.level}` + (isNodeSelected(node.id) ? " selected" : "");
      row.style.paddingLeft = `${8 + (node.level - 1) * (planningLayout ? 7 : 18)}px`;
      row.dataset.nodeId = node.id;
      row.dataset.kind = "node";

      const toggle = document.createElement("button");
      toggle.className = "parent-toggle";
      toggle.textContent = node.children.length ? (isNodeExpanded(node) ? "▾" : "▸") : "";
      toggle.disabled = !node.children.length;
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        expandedNodes[node.id] = !isNodeExpanded(node);
        saveState();
        renderTimelinePane();
        updateExpandAllButton();
      });
      row.addEventListener("click", () => selectNodeLocally(node));

      const info = document.createElement("div");
      info.className = "task-info";
      const main = document.createElement("div");
      main.className = "task-name";
      main.textContent = node.label;
      const meta = document.createElement("div");
      meta.className = "task-meta";
      meta.textContent = buildSidebarMeta(node);
      info.appendChild(main);
      info.appendChild(meta);
      row.appendChild(toggle);
      if (showLevels) {
        const tier = document.createElement("span");
        tier.className = "table-level-label";
        tier.textContent = `N${node.level}`;
        tier.title = levelLabel(node.level);
        tier.setAttribute("aria-label", tier.title);
        row.appendChild(tier);
      }
      row.appendChild(info);
      taskListEl.appendChild(row);
    }
  }

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function metadataKey(tableId, colId) {
    return `${String(tableId || "")}::${String(colId || "")}`;
  }

  function rowsFromGristTable(table) {
    if (Array.isArray(table)) return table;
    if (!table || typeof table !== "object") return [];
    const keys = Object.keys(table).filter((key) => Array.isArray(table[key]));
    const length = keys.reduce((max, key) => Math.max(max, table[key].length), 0);
    const rows = [];
    for (let i = 0; i < length; i++) {
      const row = {};
      for (const key of keys) row[key] = table[key][i];
      rows.push(row);
    }
    return rows;
  }

  function parseWidgetOptions(value) {
    if (!value) return {};
    if (typeof value === "object") return value;
    if (typeof value !== "string") return {};
    try {
      return JSON.parse(value);
    } catch (e) {
      return {};
    }
  }

  function normalizeChoices(options) {
    const source = options?.choices || options?.choiceOptions || [];
    if (!Array.isArray(source)) return [];
    return source
      .map((choice) => {
        if (choice == null) return null;
        if (typeof choice === "object") return String(choice.label ?? choice.value ?? choice.name ?? "");
        return String(choice);
      })
      .filter((choice) => choice.trim() !== "");
  }

  function baseGristType(type) {
    return String(type || "").split(":")[0];
  }

  function refTableIdFromType(type) {
    const parts = String(type || "").split(":");
    return (parts[0] === "Ref" || parts[0] === "RefList") && parts[1] ? parts[1] : null;
  }

  function friendlyFieldType(type) {
    const base = baseGristType(type);
    if (base === "Choice") return "choix";
    if (base === "ChoiceList") return "choix multiples";
    if (base === "Ref") return "référence";
    if (base === "RefList") return "références";
    if (base === "Text") return "texte";
    if (base === "Numeric" || base === "Int") return "numérique";
    if (base === "Date") return "date";
    if (base === "DateTime") return "date/heure";
    if (base === "Bool") return "oui/non";
    return base || "type inconnu";
  }

  async function loadSourceColumnMetadata() {
    if (sourceColumnMetaPromise) return sourceColumnMetaPromise;
    sourceColumnMetaPromise = (async () => {
      const [tablesRaw, columnsRaw] = await Promise.all([
        grist.docApi.fetchTable("_grist_Tables"),
        grist.docApi.fetchTable("_grist_Tables_column")
      ]);
      const tableIdByRecordId = new Map();
      tableMetaCache.clear();
      for (const table of rowsFromGristTable(tablesRaw)) {
        if (table.id != null && table.tableId) {
          const tableId = String(table.tableId);
          tableIdByRecordId.set(Number(table.id), tableId);
          tableMetaCache.set(tableId, { tableId, label: String(table.summarySourceTable || table.tableId) });
        }
      }
      sourceColumnMetaCache.clear();
      const columnRows = rowsFromGristTable(columnsRaw);
      const colIdByRecordId = new Map();
      for (const col of columnRows) {
        const tableId = tableIdByRecordId.get(Number(col.parentId));
        const colId = col.colId ? String(col.colId) : null;
        if (tableId && colId && col.id != null) colIdByRecordId.set(Number(col.id), { tableId, colId });
      }
      for (const col of columnRows) {
        const tableId = tableIdByRecordId.get(Number(col.parentId));
        const colId = col.colId ? String(col.colId) : null;
        if (!tableId || !colId || colId.startsWith("gristHelper_")) continue;
        const widgetOptions = parseWidgetOptions(col.widgetOptions);
        const type = String(col.type || "");
        const visibleCol = colIdByRecordId.get(Number(col.visibleCol));
        const displayCol = colIdByRecordId.get(Number(col.displayCol));
        const refTableId = refTableIdFromType(type);
        sourceColumnMetaCache.set(metadataKey(tableId, colId), {
          tableId,
          colId,
          type,
          refTableId,
          visibleColId: visibleCol?.tableId === refTableId ? visibleCol.colId :
            widgetOptions.visibleCol || (col.visibleCol === 0 ? "id" : null),
          displayColId: displayCol?.tableId === tableId && displayCol.colId !== colId ? displayCol.colId : null,
          typeLabel: friendlyFieldType(type),
          choices: normalizeChoices(widgetOptions),
          label: col.label || colId,
          isFormula: !!col.isFormula
        });
      }
      return sourceColumnMetaCache;
    })().catch((err) => {
      sourceColumnMetaPromise = null;
      throw err;
    });
    return sourceColumnMetaPromise;
  }

  function sourceColumnMeta(node, field) {
    const colId = fieldSourceColumn(node, field);
    if (!node?.source?.tableId || !colId) return null;
    return sourceColumnMetaCache.get(metadataKey(node.source.tableId, colId)) || null;
  }

  function tableOptionsHtml(selectedTableId) {
    const tables = Array.from(tableMetaCache.values()).sort((a, b) => a.tableId.localeCompare(b.tableId, "fr"));
    return `<option value="">— choisir une table —</option>` + tables.map((table) => {
      const selected = table.tableId === selectedTableId ? "selected" : "";
      return `<option value="${escapeHtml(table.tableId)}" ${selected}>${escapeHtml(table.tableId)}</option>`;
    }).join("");
  }

  function columnOptionsHtml(tableId, selectedColId, { onlyTypes = null, parentTable = null } = {}) {
    const cols = Array.from(sourceColumnMetaCache.values())
      .filter((col) => col.tableId === tableId)
      .filter((col) => !onlyTypes || onlyTypes.includes(baseGristType(col.type)))
      .filter((col) => !parentTable || !col.refTableId || col.refTableId === parentTable)
      .sort((a, b) => a.colId.localeCompare(b.colId, "fr"));
    return `<option value="">—</option>` + cols.map((col) => {
      const selected = col.colId === selectedColId ? "selected" : "";
      return `<option value="${escapeHtml(col.colId)}" ${selected}>${escapeHtml(col.label || col.colId)} (${escapeHtml(col.colId)} · ${escapeHtml(col.typeLabel)})</option>`;
    }).join("");
  }

  function directFieldValue(row, cfg, field) {
    const col = cfg?.[`${field}Col`];
    return col ? row?.[col] : null;
  }

  function directParentIds(row, parentCol) {
    if (!parentCol || row?.[parentCol] == null) return [];
    const value = row[parentCol];
    const ids = parseRefValues(value).map(ref => ref.rowId).filter(id => id != null);
    const candidates = ids.length ? ids : Array.isArray(value) ? splitListValue(value).map(Number) : [Number(value)];
    return [...new Set(candidates.filter(id => Number.isInteger(id) && id > 0))];
  }

  function directNodeFromRow(row, level, cfg, sourceIndex) {
    const rowId = rowIdFromGristRow(row);
    if (rowId == null) return null;
    const display = col => displaySourceField(row, sourceColumnMetaCache.get(metadataKey(cfg.tableId, col)), col);
    const label = String(display(cfg.nameCol) || row.Name || row.name || row.id || "").trim();
    const startDate = normalizeDate(directFieldValue(row, cfg, "start"));
    const endDate = normalizeDate(directFieldValue(row, cfg, "end"));
    const source = {
      tableId: cfg.tableId,
      rowId,
      startCol: cfg.startCol || null,
      endCol: cfg.endCol || null,
      progressCol: cfg.progressCol || null,
      progressBaseOne: cfg.progressBaseOne,
      nameCol: cfg.nameCol || null,
      statusCol: cfg.statusCol || null,
      responsibleCol: cfg.responsibleCol || null,
      parentCol: cfg.parentCol || null,
      extraCols: {}
    };
    for (const extra of cfg.extraFields || []) {
      if (extra?.id && extra.colId) source.extraCols[extra.id] = extra.colId;
    }
    const node = createEmptyNode({
      id: `L${level}:src:${cfg.tableId}:${rowId}`,
      level,
      label,
      parentId: null,
      sourceIndex,
      sourceRowId: rowId,
      source
    });
    node.order = row[cfg.orderCol] ?? row.manualSort ?? rowId;
    node.sortPriority = HierarchySort.priority(row[cfg.priorityCol],sourceColumnMetaCache.get(metadataKey(cfg.tableId,cfg.priorityCol))?.choices||[]);
    node.startDate = startDate;
    node.endDate = endDate;
    node.explicitDates = !!(startDate || endDate);
    const rawStatus = directFieldValue(row, cfg, "status");
    const statusColumn = sourceColumnMetaCache.get(metadataKey(cfg.tableId, cfg.statusCol));
    node.statusInfo = statusCatalogs.get(statuses?.findTable(statusColumn))?.get(parseRefValue(rawStatus).rowId);
    node.status = display(cfg.statusCol);
    node.statusCategory = node.statusInfo?.category || statuses.classify(node.status);
    const responsibleRaw = directFieldValue(row, cfg, "responsible");
    node.responsible = display(cfg.responsibleCol);
    node.progress = parseProgress(directFieldValue(row, cfg, "progress"), cfg.progressBaseOne);
    node.fieldRawValues = {
      name: directFieldValue(row, cfg, "name"),
      status: directFieldValue(row, cfg, "status"),
      responsible: responsibleRaw,
      progress: directFieldValue(row, cfg, "progress")
    };
    node.extraFields = {};
    for (const extra of cfg.extraFields || []) {
      if (!extra?.id || !extra.colId) continue;
      const raw = row?.[extra.colId];
      const fieldKey = fieldKeyForExtra(extra);
      node.extraFields[extra.id] = { ...extra, raw, value: display(extra.colId) };
      node.fieldRawValues[fieldKey] = raw;
    }
    node.rawRows = [rowId];
    node.isLinkedSelection = false;
    return node;
  }

  function rowIdFromGristRow(row) {
    const rowId = Number(row?.id ?? row?.Id ?? row?.ID);
    return Number.isFinite(rowId) ? rowId : null;
  }

  function isDirectLevelDrivenByCurrentView(cfg) {
    return !!(cfg?.tableId && currentTableId && cfg.tableId === currentTableId && Array.isArray(currentViewRecords));
  }

  function normalizeDirectRefreshRequest(refresh = {}) {
    if (typeof refresh === "string") return { reason: refresh, mode: refresh === "write" ? "write" : "full" };
    const reason = refresh?.reason || "scheduled";
    const mode = ["full", "selection", "write"].includes(refresh?.mode) ? refresh.mode : "full";
    return { reason, mode };
  }

  function directMappingSignature() {
    return JSON.stringify(directMappingConfig || {});
  }

  function directSourceTableIds() {
    return [...new Set(configuredLevels().map(({ cfg }) => cfg.tableId))];
  }

  function configuredLevels() {
    const active = [];
    for (const { level } of LEVELS) {
      const cfg = directMappingConfig.levels[level];
      if (!cfg.tableId || !cfg.nameCol) break;
      if (level > 1) {
        const column = sourceColumnMetaCache.get(metadataKey(cfg.tableId, cfg.parentCol));
        if (!column || !["Ref", "RefList", "Int", "Numeric"].includes(baseGristType(column.type))) break;
        if (column.refTableId && column.refTableId !== active.at(-1).cfg.tableId) break;
      }
      active.push({ level, cfg });
    }
    return active;
  }

  function invalidateDirectTableCache(tableId = null) {
    if (tableId) directTableRowsCache.delete(tableId);
    else directTableRowsCache.clear();
    directUnconstrainedTreeCache = null;
  }

  async function fetchDirectTableRows(tableId, refresh = {}) {
    const request = normalizeDirectRefreshRequest(refresh);
    const cached = directTableRowsCache.get(tableId);
    if (cached && request.mode !== "write") return cached.rows;
    const rows = rowsFromGristTable(await grist.docApi.fetchTable(tableId));
    directTableRowsCache.set(tableId, { rows });
    return rows;
  }

  function directCurrentViewMatchesCachedSourceRows(tableId, records = currentViewRecords) {
    if (!tableId || !Array.isArray(records)) return false;
    const cached = directTableRowsCache.get(tableId);
    if (!cached) return false;
    const cachedById = new Map();
    for (const row of cached.rows) {
      const rowId = rowIdFromGristRow(row);
      if (rowId != null) cachedById.set(rowId, row);
    }
    return records.every((record) => {
      const rowId = rowIdFromGristRow(record);
      if (rowId == null) return true;
      const cachedRow = cachedById.get(rowId);
      return cachedRow && Object.keys(record).every((key) => JSON.stringify(record[key]) === JSON.stringify(cachedRow[key]));
    });
  }

  function directSelectionRefreshCanReuseSources(tableId, records = currentViewRecords) {
    if (!tableId || !directSourceTableIds().includes(tableId)) return false;
    if (!directUnconstrainedTreeCache || directBuildConfigSignature !== directMappingSignature()) return false;
    return directSourceTableIds().every((sourceTableId) => directTableRowsCache.has(sourceTableId))
      && directCurrentViewMatchesCachedSourceRows(tableId, records);
  }

  async function directRowsForLevel(cfg, refresh = {}) {
    const sourceRows = (await fetchDirectTableRows(cfg.tableId, refresh)).filter(row => (!cfg.archivedCol || ![true,1,"true"].includes(row[cfg.archivedCol])) && (!cfg.manualArchivedCol || ![true,1,"true"].includes(row[cfg.manualArchivedCol])));
    if (!isDirectLevelDrivenByCurrentView(cfg)) return { rows: sourceRows, sourceRows, isConstrained: false };

    const sourceRowsById = new Map();
    for (const row of sourceRows) {
      const rowId = rowIdFromGristRow(row);
      if (rowId != null) sourceRowsById.set(rowId, row);
    }

    const visibleRows = currentViewRecords
      .map(rowIdFromGristRow)
      .filter((rowId) => rowId != null)
      .map((rowId) => sourceRowsById.get(rowId))
      .filter(Boolean);

    return { rows: visibleRows, sourceRows, isConstrained: true };
  }

  function constrainedDirectTree(roots, nodes, levelNodes) {
    const constrainedNodeIds = new Set();
    let hasConstrainedLevel = false;

    for (const current of levelNodes.values()) {
      if (!current.isConstrained) continue;
      hasConstrainedLevel = true;

      for (const placements of current.byRowId.values()) {
        for (const node of placements) {
          constrainedNodeIds.add(node.id);
        }
      }
    }
    if (!hasConstrainedLevel) return { roots, nodes };
    if (!constrainedNodeIds.size) return { roots: [], nodes: new Map() };

    const visibleIds = new Set();
    const descendantVisits = new Set();
    function includeAncestors(node) {
      let current = node;
      while (current) {
        visibleIds.add(current.id);
        current = current.parentId ? nodes.get(current.parentId) : null;
      }
    }
    function includeDescendants(node) {
      if (!node || descendantVisits.has(node.id)) return;
      descendantVisits.add(node.id);
      visibleIds.add(node.id);
      node.children.forEach(includeDescendants);
    }

    for (const nodeId of constrainedNodeIds) {
      const node = nodes.get(nodeId);
      if (!node) continue;
      node.isLinkedSelection = true;
      includeAncestors(node);
      includeDescendants(node);
    }

    function prune(node) {
      if (!visibleIds.has(node.id)) return null;
      node.children = node.children.map(prune).filter(Boolean);
      return node;
    }

    const prunedRoots = roots.map(prune).filter(Boolean);
    const prunedNodes = new Map();
    for (const [id, node] of nodes.entries()) {
      if (visibleIds.has(id)) prunedNodes.set(id, node);
    }
    return { roots: prunedRoots, nodes: prunedNodes };
  }

  function cloneDirectUnconstrainedTree(cache) {
    const nodes = new Map();
    for (const [id, node] of cache.nodes.entries()) nodes.set(id, { ...node, children: [], isLinkedSelection: false });
    for (const [id, node] of cache.nodes.entries()) {
      const clone = nodes.get(id);
      clone.children = node.children.map((child) => nodes.get(child.id)).filter(Boolean);
    }
    const levelNodes = new Map();
    for (const [level, current] of cache.levelNodes.entries()) {
      const byRowId = new Map();
      for (const [rowId, placements] of current.byRowId)
        byRowId.set(rowId, placements.map(node => nodes.get(node.id)));
      levelNodes.set(level, { ...current, byRowId, isConstrained: false });
    }
    return {
      roots: cache.roots.map((root) => nodes.get(root.id)).filter(Boolean),
      nodes,
      levelNodes
    };
  }

  function applyDirectSelectionConstraintFromCache() {
    const cloned = cloneDirectUnconstrainedTree(directUnconstrainedTreeCache);
    for (const [level, current] of cloned.levelNodes.entries()) {
      if (!isDirectLevelDrivenByCurrentView(current.cfg)) continue;
      const visibleRowIds = new Set(currentViewRecords.map(rowIdFromGristRow).filter((rowId) => rowId != null));
      const byRowId = new Map([...current.byRowId].filter(([rowId]) => visibleRowIds.has(rowId)));
      cloned.levelNodes.set(level, { ...current, byRowId, isConstrained: true });
    }
    return constrainedDirectTree(cloned.roots, cloned.nodes, cloned.levelNodes);
  }

  function updateMilestone(node) {
    const { startDate, endDate } = node;
    node.milestoneDate = !startDate || !endDate || isSameDay(startDate, endDate)
      ? (startDate || endDate || null)
      : null;
    node.isMilestone = !!node.milestoneDate;
  }

  function finalizeDirectVisibleTree(visibleRoots, visibleNodes) {
    function finalize(node) {
      updateMilestone(node);
      let min = node.startDate || node.milestoneDate;
      let max = node.endDate || node.startDate || null;
      node.children.sort(sortNodes);
      for (const child of node.children) {
        finalize(child);
        if (child.aggStart && (!min || child.aggStart < min)) min = child.aggStart;
        if (child.aggEnd && (!max || child.aggEnd > max)) max = child.aggEnd;
        if (!node.status && child.status) node.status = child.status;
        if (!node.responsible && child.responsible) node.responsible = child.responsible;
      }
      node.aggStart = node.startDate || min;
      node.aggEnd = node.endDate || max || min;
      return node;
    }

    visibleRoots.sort(sortNodes).forEach(finalize);
    nodeById = visibleNodes;
    allRecords = Array.from(visibleNodes.values());
    treeRoots = visibleRoots;
    return allRecords;
  }

  async function buildDirectMultitableRecords(refresh = {}) {
    const request = normalizeDirectRefreshRequest(refresh);
    const signature = directMappingSignature();
    if (request.mode === "write") invalidateDirectTableCache();
    await loadSourceColumnMetadata();
    if (signature !== directMappingSignature()) return null;
    if (request.mode === "selection" && directUnconstrainedTreeCache && directBuildConfigSignature === directMappingSignature()) {
      const constrained = applyDirectSelectionConstraintFromCache();
      return finalizeDirectVisibleTree(constrained.roots, constrained.nodes);
    }

    await loadMappedReferences();
    if (signature !== directMappingSignature()) return null;
    statusCatalogs.clear();
    if (planningLayout && statuses) {
      const columns = [...sourceColumnMetaCache.values()];
      const refs = new Set(configuredLevels().map(({ cfg }) => {
        return statuses.findTable(sourceColumnMetaCache.get(metadataKey(cfg?.tableId, cfg?.statusCol)));
      }).filter(Boolean));
      await Promise.all([...refs].map(async table => {
        const fields = columns.filter(col => col.tableId === table);
        if (!statuses.build(fields, [])) return;
        try {
          const catalog = statuses.build(fields, await fetchDirectTableRows(table));
          statusCatalogs.set(table, catalog);
        } catch { /* Missing reference data keeps the source rows visible. */ }
      }));
    }

    const nodes = new Map();
    const levelNodes = new Map();
    const constraintLevelNodes = new Map();
    const constrainedLevels = new Set();
    let sourceIndex = 0;

    for (const { level, cfg } of configuredLevels()) {
      const { rows, sourceRows, isConstrained } = await directRowsForLevel(cfg);
      const current = { rows: sourceRows, byRowId: new Map(), cfg, isConstrained: false };
      levelNodes.set(level, current);
      if (isConstrained) {
        constrainedLevels.add(level);
        constraintLevelNodes.set(level, { ...current, rows, byRowId: new Map(), isConstrained: true });
      }
    }
    if (signature !== directMappingSignature()) return null;

    const hasConstrainedLevel = constrainedLevels.size > 0;
    const minConstrainedLevel = hasConstrainedLevel ? Math.min(...constrainedLevels) : null;
    const roots = [];
    for (const levelInfo of LEVELS) {
      const level = levelInfo.level;
      const current = levelNodes.get(level);
      if (!current) continue;
      const parent = levelNodes.get(level - 1);
      for (const row of current.rows) {
        const node = directNodeFromRow(row, level, current.cfg, sourceIndex++);
        if (!node) continue;
        const parentIds = level > 1 ? directParentIds(row, current.cfg.parentCol) : [];
        const parents = parentIds.flatMap(id => parent?.byRowId.get(id) || []);
        node.sharedParent = parentIds.length > 1;
        // A path has its own hierarchy state; every occurrence keeps the same Grist source.
        const placements = parents.length ? parents.map((parentNode, index) => {
          const placement = index ? { ...node, id: `${node.id}@${parentNode.id}`, children: [] } : node;
          placement.parentId = parentNode.id;
          parentNode.children.push(placement);
          return placement;
        }) : [node];
        if (!parents.length && (!hasConstrainedLevel || level <= minConstrainedLevel || !parent))
          roots.push(node);
        current.byRowId.set(node.source.rowId, placements);
        for (const placement of placements) nodes.set(placement.id, placement);
      }
    }
    for (const [level, current] of constraintLevelNodes) {
      const byRowId = levelNodes.get(level).byRowId;
      for (const row of current.rows) {
        const id = rowIdFromGristRow(row);
        if (byRowId.has(id)) current.byRowId.set(id, byRowId.get(id));
      }
    }

    const unconstrained = cloneDirectUnconstrainedTree({ roots, nodes, levelNodes });
    directUnconstrainedTreeCache = unconstrained;
    directBuildConfigSignature = directMappingSignature();
    const constrained = constrainedDirectTree(roots, nodes, constraintLevelNodes);
    return finalizeDirectVisibleTree(constrained.roots, constrained.nodes);
  }

  async function loadAndRenderDirectMapping(refresh = {}) {
    const request = normalizeDirectRefreshRequest(refresh);
    directMappingModeActive = hasDirectMappingConfig(directMappingConfig);
    if (!directMappingModeActive) return false;
    try {
      setDebugStatus("Chargement interne des tables sources…");
      if (!await buildDirectMultitableRecords(request)) return true;
      const range = computeGlobalRange(allRecords);
      refreshTimelineRange();
      setDebugStatus(range.hasRecords && !range.hasDateRange
        ? `Mapping interne OK: ${allRecords.length} élément(s), aucune date`
        : `Mapping interne OK: ${allRecords.length} élément(s)`);
      setDebugSyncMode("docApi.fetchTable/applyUserActions (mapping interne)");
      render();
      return true;
    } catch (err) {
      console.error(err);
      showToast(err.message || "Erreur de chargement du mapping interne", "error");
      setDebugStatus("Mapping interne KO");
      return true;
    }
  }

  function resolveDirectRefreshWaiters(result) {
    const waiters = directRefreshWaiters;
    directRefreshWaiters = [];
    waiters.forEach((resolve) => resolve(result));
  }

  function mergeDirectRefreshRequests(current, next) {
    if (!current) return next;
    const priority = { selection: 1, full: 2, write: 3 };
    const mode = priority[next.mode] > priority[current.mode] ? next.mode : current.mode;
    return { reason: `${current.reason}; ${next.reason}`, mode };
  }

  function scheduleDirectMappingRefresh(refresh = "scheduled") {
    const request = normalizeDirectRefreshRequest(refresh);
    directRefreshRequest = mergeDirectRefreshRequests(directRefreshRequest, request);
    if (directRefreshTimer) clearTimeout(directRefreshTimer);

    return new Promise((resolve) => {
      directRefreshWaiters.push(resolve);
      directRefreshTimer = setTimeout(async () => {
        directRefreshTimer = null;

        if (!directMappingModeActive) {
          resolveDirectRefreshWaiters(false);
          return;
        }

        if (directRefreshInFlight) {
          directRefreshQueued = true;
          directRefreshQueuedRequest = mergeDirectRefreshRequests(directRefreshQueuedRequest, directRefreshRequest);
          directRefreshRequest = null;
          return;
        }

        directRefreshInFlight = true;
        let refreshed = false;
        try {
          do {
            directRefreshQueued = false;
            const activeRequest = directRefreshRequest || directRefreshQueuedRequest || request;
            directRefreshRequest = null;
            directRefreshQueuedRequest = null;
            setDebugAction(`Refresh mapping interne (${activeRequest.reason})`);
            refreshed = await loadAndRenderDirectMapping(activeRequest);
            directRefreshRequest = directRefreshQueuedRequest;
          } while (directRefreshQueued && directMappingModeActive);
        } finally {
          directRefreshInFlight = false;
          resolveDirectRefreshWaiters(refreshed);
        }
      }, 100);
    });
  }

  function scheduleTooltipMetadataRefresh(node) {
    if (!node?.source?.tableId) return;
    const fields = ["name", "start", "end", "status", "responsible", "progress", ...Object.keys(node.extraFields || {}).map((id) => `extra:${id}`)];
    const needsMetadata = fields.some((field) => {
      const colId = fieldSourceColumn(node, field);
      return colId && !sourceColumnMetaCache.has(metadataKey(node.source.tableId, colId));
    });
    if (!needsMetadata) return;
    loadSourceColumnMetadata()
      .then(() => {
        if (tooltipState.nodeId === node.id && tooltipEl?.classList.contains("visible")) {
          tooltipState.forceRefresh = true;
          refreshActiveTooltip();
        }
      })
      .catch((err) => {
        console.warn("Impossible de charger les métadonnées des colonnes sources :", err);
      });
  }

  function fieldDisplayValue(node, field) {
    const extra = extraFieldConfigForNode(node, field);
    if (extra) return extra.value;
    if (field === "name") return node.label || "";
    if (field === "status") return node.status || "";
    if (field === "responsible") return node.responsible || "";
    if (field === "progress") return node.progress == null ? "" : Number(node.progress.toFixed(10));
    if (field === "start") return formatDate(node.startDate || node.milestoneDate || node.aggStart);
    if (field === "end") return formatDate(node.endDate || node.aggEnd || node.milestoneDate);
    return "";
  }

  function editableTooltipRows(node) {
    const rows = [
      { field: "name", label: "Titre", value: fieldDisplayValue(node, "name"), editable: allowEditing },
      { field: "start", label: "Début", value: formatDate(node.startDate), editable: allowEditing && !!fieldSourceColumn(node, "start") },
      { field: "end", label: "Fin", value: formatDate(node.endDate), editable: allowEditing && !!fieldSourceColumn(node, "end") },
      { field: "status", label: "Statut", value: fieldDisplayValue(node, "status"), editable: allowEditing },
      { field: "responsible", label: "Responsable", value: fieldDisplayValue(node, "responsible"), editable: allowEditing },
      { field: "progress", label: "Avancement", value: node.progress == null ? "" : `${Number(node.progress.toFixed(10))}%`, editable: allowEditing },
      ...Object.values(node.extraFields || {}).map((extra) => ({
        field: fieldKeyForExtra(extra),
        label: extra.label,
        value: fieldDisplayValue(node, fieldKeyForExtra(extra)),
        editable: allowEditing
      }))
    ];
    return rows
      .map((row) => {
        const sourceCol = fieldSourceColumn(node, row.field);
        const meta = sourceColumnMeta(node, row.field);
        return { ...row, sourceCol, meta, editable: row.editable && !!meta && !meta.isFormula && (!meta.refTableId || referenceRows.has(meta.refTableId)) };
      })
      .filter((row) => row.field === "name" || row.value || row.editable);
  }

  function rowTooltipAction(row) {
    if (!allowEditing) return "Édition bloquée";
    return row.editable ? "Modifier" : "Lecture seule";
  }

  function selectedChoiceValues(raw, multiple) {
    if (Array.isArray(raw)) return raw.map(String);
    const values = multiple ? splitListValue(raw) : [raw];
    return values.filter((value) => value != null && String(value).trim() !== "").map(String);
  }

  function buildChoiceInput(row, raw) {
    const multiple = baseGristType(row.meta?.type) === "ChoiceList";
    const selected = selectedChoiceValues(raw, multiple);
    const options = row.meta.choices || [];
    const optionHtml = options.map((choice) => {
      const isSelected = selected.includes(choice);
      return `<option value="${escapeHtml(choice)}" ${isSelected ? "selected" : ""}>${escapeHtml(choice)}</option>`;
    }).join("");
    const empty = multiple ? "" : `<option value="" ${selected.length ? "" : "selected"}>—</option>`;
    return `<select data-edit-input ${multiple ? "multiple" : ""}>${empty}${optionHtml}</select>`;
  }


  function refOptionsKey(meta) {
    return `${meta?.tableId || ""}.${meta?.colId || ""}`;
  }

  function referenceValues(meta, raw) {
    if (baseGristType(meta?.type) !== "RefList") return [raw];
    if (!Array.isArray(raw)) return raw == null ? [] : [raw];
    if (raw[0] === "r") return raw[2] || [];
    return isGristList(raw) ? raw.slice(1) : raw;
  }

  function displayGristValue(raw) {
    if (Array.isArray(raw) && ["E", "C", "U"].includes(raw[0])) return "";
    if (Array.isArray(raw) && ["D", "d"].includes(raw[0])) return formatDate(normalizeDate(raw));
    return displayValueForField(raw);
  }

  function displaySourceField(row, meta, col = meta?.colId, path = new Set()) {
    const raw = row?.[col];
    const type = baseGristType(meta?.type);
    if (type === "Date") return formatDate(normalizeDate(raw));
    if (type === "DateTime") {
      const timestamp = HierarchySort.date(Array.isArray(raw) ? raw[1] : raw);
      return timestamp == null ? "" : new Date(timestamp).toLocaleString("fr-FR");
    }
    if (!meta?.refTableId) return displayGristValue(raw);
    if (Array.isArray(raw) && ["E", "C", "U"].includes(raw[0])) return "";
    if (meta.displayColId && Object.hasOwn(row, meta.displayColId)) {
      const shown = row[meta.displayColId];
      if (!Array.isArray(shown) || !["E", "C", "U"].includes(shown[0])) return displayGristValue(shown);
    }
    return referenceValues(meta, raw)
      .map(parseRefValue)
      .filter(ref => ref.rowId !== 0 && ref.label)
      .map(ref => ref.rowId == null ? ref.label : referenceLabel(meta, ref.rowId, path) ?? ref.label)
      .join(", ");
  }

  function referenceLabel(meta, id, path = new Set()) {
    const key = refOptionsKey(meta);
    if (path.has(key)) return String(id);
    const row = referenceRows.get(meta.refTableId)?.get(id);
    if (!row) return null;
    const labelCol = meta.visibleColId ||
      ["Name", "name", "Title", "title", "Nom", "nom", "Titre", "Libelle"].find(col => Object.hasOwn(row, col)) || "id";
    const column = sourceColumnMetaCache.get(metadataKey(meta.refTableId, labelCol));
    return displaySourceField(row, column, labelCol, new Set([...path, key]));
  }

  async function loadMappedReferences() {
    referenceRows.clear();
    refOptionsCache.clear();
    const columns = configuredLevels().flatMap(({ cfg }) =>
      [cfg.nameCol, cfg.statusCol, cfg.responsibleCol, ...cfg.extraFields.map(extra => extra.colId)]
        .map(col => sourceColumnMetaCache.get(metadataKey(cfg.tableId, col))));
    const visited = new Set();
    while (columns.length) {
      const targets = new Set();
      for (const column of columns.splice(0)) {
        if (!column?.refTableId || visited.has(refOptionsKey(column))) continue;
        visited.add(refOptionsKey(column));
        if (!referenceRows.has(column.refTableId)) targets.add(column.refTableId);
        if (column.visibleColId) columns.push(sourceColumnMetaCache.get(metadataKey(column.refTableId, column.visibleColId)));
      }
      await Promise.all([...targets].map(async table => {
        try {
          const rows = await fetchDirectTableRows(table);
          referenceRows.set(table, new Map(rows.map(row => [rowIdFromGristRow(row), row])));
        } catch { /* The display column may still be available in the source row. */ }
      }));
    }
  }

  function loadRefOptions(meta) {
    const key = refOptionsKey(meta);
    if (!refOptionsCache.has(key)) {
      const catalog = statusCatalogs.get(meta.refTableId);
      const statusOrder = new Map([...(catalog?.keys() || [])].map((id, index) => [String(id), index]));
      const options = [...(referenceRows.get(meta.refTableId)?.keys() || [])]
        .filter(id => id > 0)
        .map(id => ({ value: String(id), label: referenceLabel(meta, id) || String(id) }))
        .sort((a, b) => (statusOrder.get(a.value) ?? Infinity) - (statusOrder.get(b.value) ?? Infinity)
          || a.label.localeCompare(b.label, "fr", { numeric: true }));
      refOptionsCache.set(key, options);
    }
    return refOptionsCache.get(key);
  }

  function selectedRefValues(raw, meta) {
    return referenceValues(meta, raw).map(parseRefValue)
      .filter(ref => ref.rowId > 0).map(ref => String(ref.rowId));
  }

  function buildRefInput(row, raw) {
    const multiple = baseGristType(row.meta?.type) === "RefList";
    const selected = selectedRefValues(raw, row.meta);
    const options = loadRefOptions(row.meta);
    const optionHtml = options.map((option) => {
      const isSelected = selected.includes(option.value);
      return `<option value="${escapeHtml(option.value)}" ${isSelected ? "selected" : ""}>${escapeHtml(option.label)}</option>`;
    }).join("");
    const empty = multiple ? "" : `<option value="" ${selected.length ? "" : "selected"}>—</option>`;
    return `<select data-edit-input ${multiple ? "multiple" : ""}>${empty}${optionHtml}</select>`;
  }

  function buildTooltipField(row, node) {
    const isEditing = tooltipState.nodeId === node.id && tooltipState.editingField === row.field;
    const classes = ["tooltip-edit-row"];
    if (row.editable) classes.push("editable");
    if (isEditing) classes.push("editing");
    const hint = rowTooltipAction(row);
    const value = row.value || "—";
    if (!isEditing) {
      return `<button type="button" class="${classes.join(" ")}" data-field="${row.field}" ${row.editable ? `title="${escapeHtml(hint)}"` : "disabled"}>
        <span>${escapeHtml(row.label)}</span><strong>${escapeHtml(value)}</strong>
      </button>`;
    }
    const isTimelineDate = row.field === "start" || row.field === "end";
    const raw = tooltipState.draftValue ?? (isTimelineDate
      ? (row.field === "start" ? node.startDate : node.endDate)
      : rawValueForField(node, row.field));
    const baseType = baseGristType(row.meta?.type);
    let input;
    if (isTimelineDate || baseType === "Date" || baseType === "DateTime") {
      input = `<input data-edit-input type="date" value="${escapeHtml(toGristDateString(normalizeDate(raw)))}" />`;
    } else if ((baseType === "Choice" || baseType === "ChoiceList") && row.meta?.choices?.length) {
      input = buildChoiceInput(row, raw);
    } else if ((baseType === "Ref" || baseType === "RefList") && row.meta?.refTableId) {
      input = buildRefInput(row, raw);
    } else if (row.field === "progress" || baseType === "Numeric" || baseType === "Int" || baseType === "Ref") {
      const attrs = row.field === "progress" ? ' min="0" max="100" step="any"' : ' step="any"';
      input = `<input data-edit-input type="number"${attrs} value="${escapeHtml(raw)}" />`;
    } else if (baseType === "Bool") {
      const checked = raw === true || String(raw).toLowerCase() === "true" || String(raw).toLowerCase() === "oui" || String(raw) === "1";
      input = `<select data-edit-input><option value="false" ${checked ? "" : "selected"}>Non</option><option value="true" ${checked ? "selected" : ""}>Oui</option></select>`;
    } else {
      input = `<input data-edit-input type="text" value="${escapeHtml(raw)}" />`;
    }
    return `<div class="${classes.join(" ")}" data-field="${row.field}">
      <span>${escapeHtml(row.label)}</span>${isTimelineDate
        ? `<div>${input}<button type="button" data-clear-date>Effacer</button></div>`
        : input}
    </div>`;
  }

  function cancelTooltipHide() {
    if (!tooltipHideTimer) return;
    window.clearTimeout(tooltipHideTimer);
    tooltipHideTimer = null;
  }

  function scheduleTooltipHide(delay = 120) {
    if(touchEditorPinned)return;
    cancelTooltipHide();
    tooltipHideTimer = window.setTimeout(() => {
      tooltipHideTimer = null;
      if (tooltipEl?.matches(":hover")) return;
      if (tooltipState.editingField) return;
      hideTooltip();
    }, delay);
  }

  function positionTooltip(x, y) {
    let left = x + 12;
    let top = y + 10;
    tooltipEl.style.left = left + "px";
    tooltipEl.style.top = top + "px";
    const rect = tooltipEl.getBoundingClientRect();
    if (rect.right > window.innerWidth - 12) left = x - rect.width - 12;
    if (rect.bottom > window.innerHeight - 12) top = window.innerHeight - rect.height - 12;
    tooltipEl.style.left = Math.max(12, left) + "px";
    tooltipEl.style.top = Math.max(12, top) + "px";
  }

  function showTooltip(x, y, node, start, end) {
    if (!tooltipEl) return;
    if(!touchEditorPinned && Date.now()-lastTimelineTouchAt<1000)return;
    if(touchEditorPinned && tooltipState.nodeId && (tooltipState.nodeId!==node.id || !tooltipState.forceRefresh))return;
    cancelTooltipHide();
    scheduleTooltipMetadataRefresh(node);
    const sameVisibleNode = tooltipState.nodeId === node.id && tooltipEl.classList.contains("visible");
    if (sameVisibleNode && !tooltipState.forceRefresh) return;
    tooltipState.forceRefresh = false;
    if (tooltipState.nodeId !== node.id) {
      tooltipState.nodeId = node.id;
      tooltipState.editingField = null;
      tooltipState.draftValue = null;
    }
    const titleEl = tooltipEl.querySelector(".tooltip-title");
    titleEl.textContent = node.label;
    const saveVisible = !!tooltipState.editingField;
    tooltipEl.classList.toggle("editing", saveVisible);
    ttStartEl.textContent = formatDate(start);
    ttEndEl.textContent = formatDate(end);
    ttStartEl.closest(".tooltip-row")?.setAttribute("hidden", "hidden");
    ttEndEl.closest(".tooltip-row")?.setAttribute("hidden", "hidden");
    ttExtraEl.innerHTML = `
      <button type="button" class="tooltip-save" ${saveVisible ? "" : "hidden"}>Enregistrer</button>
      <div class="tooltip-fields">${editableTooltipRows(node).map((row) => buildTooltipField(row, node)).join("")}</div>
    `;
    tooltipEl.classList.add("visible");
    positionTooltip(x, y);
    const input = tooltipEl.querySelector("[data-edit-input]");
    if (input) {
      input.focus();
      input.select();
    }
  }

  function refreshActiveTooltip() {
    const node = tooltipState.nodeId ? nodeById.get(tooltipState.nodeId) : null;
    if (!node || !tooltipEl?.classList.contains("visible")) return;
    const rect = tooltipEl.getBoundingClientRect();
    tooltipState.forceRefresh = true;
    showTooltip(rect.left, rect.top, node, node.startDate || node.milestoneDate || node.aggStart, node.endDate || node.aggEnd || node.milestoneDate);
  }

  function hideTooltip() {
    touchEditorPinned=false;
    tooltipEl?.classList.remove('touch-editor');
    cancelTooltipHide();
    if (tooltipEl) tooltipEl.classList.remove("visible", "editing");
    tooltipState.nodeId = null;
    tooltipState.editingField = null;
    tooltipState.draftValue = null;
    tooltipState.forceRefresh = false;
  }

  function renderTimeline() {
    timelineGridEl.innerHTML = "";
    if (hasLoadedRecordsWithoutDates()) {
      renderNoDateRangeMessage();
      return;
    }
    if (!visibleStart || !visibleEnd) return;
    const tracks = flatTracks.length ? flatTracks : buildTracks();
    if (!tracks.length) return;
    const totalDays = diffInDays(visibleStart, visibleEnd) + 1;
    if (totalDays <= 0) return;
    const { containerWidth } = recomputeCellWidth(totalDays);
    const rowHeight = 34;
    const totalHeight = tracks.length * rowHeight;
    timelineGridEl.style.width = containerWidth + "px";
    timelineGridEl.style.height = totalHeight + "px";
    timelineGridEl.style.minHeight = totalHeight + "px";
    timelineBodyEl.style.height = totalHeight + "px";
    timelineBodyEl.style.minHeight = totalHeight + "px";

    function dateToFrac(d) {
      if (!d) return null;
      const clamped = d < visibleStart ? visibleStart : d > visibleEnd ? visibleEnd : d;
      return diffInDays(visibleStart, clamped) / totalDays;
    }

    function dateToCenterFrac(d) {
      if (!d) return null;
      const clamped = d < visibleStart ? visibleStart : d > visibleEnd ? visibleEnd : d;
      return (diffInDays(visibleStart, clamped) + 0.5) / totalDays;
    }

    for (let t = 0; t < tracks.length; t++) {
      const row = document.createElement("div");
      row.className = "grid-row";
      if (planningLayout && tracks[t].node) row.classList.add(`planning-tier-${tracks[t].node.level}`);
      if (alignedLayout() && tracks[t].node) {
        row.dataset.nodeId = tracks[t].node.id;
        row.classList.toggle("selected", isNodeSelected(tracks[t].node.id));
      }
      row.style.width = containerWidth + "px";
      timelineGridEl.appendChild(row);
    }

    if (zoomMode !== "all") {
      for (let i = 0; i < totalDays; i++) {
        const d = addDays(visibleStart, i);
        if (!isWeekend(d)) continue;
        const band = document.createElement("div");
        band.className = "weekend-band";
        band.style.left = (i * (containerWidth / Math.max(1, totalDays))) + "px";
        band.style.width = (containerWidth / Math.max(1, totalDays)) + "px";
        timelineGridEl.appendChild(band);
      }
    }

    const today = normalizeDate(new Date());
    const todayDiff = diffInDays(visibleStart, today);
    if (todayDiff >= 0 && todayDiff < totalDays) {
      const line = document.createElement("div");
      line.className = "today-line";
      line.style.left = (todayDiff * (containerWidth / Math.max(1, totalDays))) + "px";
      timelineGridEl.appendChild(line);
    }

    function addNodeBar(trackIndex, node, hideLabel) {
      const start = node.isMilestone ? node.milestoneDate : (node.startDate || node.aggStart || node.endDate);
      const end = node.isMilestone ? node.milestoneDate : (node.endDate || node.aggEnd || start);
      if (!start || !end || end < visibleStart || start > visibleEnd) return;

      if (node.isMilestone) {
        const frac = dateToCenterFrac(node.milestoneDate);
        if (frac == null) return;
        const x = frac * containerWidth;
        const centerY = trackIndex * rowHeight + rowHeight / 2;
        const m = document.createElement("div");
        m.className = `gantt-milestone level-${node.level}` + (isNodeSelected(node.id) ? " selected" : "");
        m.style.left = x.toFixed(1) + "px";
        m.style.top = centerY.toFixed(1) + "px";
        m.style.background = getColorForNode(node);
        m.dataset.nodeId = node.id;
        m.style.touchAction=allowEditing&&dragFieldsWritable(node,'move-milestone')?'none':'auto';
        m.addEventListener("click", () => {if(Date.now()>=suppressTimelineClickUntil)selectNodeLocally(node);});
        m.addEventListener("mousemove", (ev) => showTooltip(ev.clientX, ev.clientY, node, node.milestoneDate, node.milestoneDate));
        m.addEventListener("mouseenter", (ev) => showTooltip(ev.clientX, ev.clientY, node, node.milestoneDate, node.milestoneDate));
        m.addEventListener("mouseleave", () => scheduleTooltipHide());
        attachMilestoneDrag(m);
        timelineGridEl.appendChild(m);
        if (labelsVisible && !hideLabel) {
          const label = document.createElement("span");
          label.className = `milestone-label level-${node.level}`;
          label.textContent = node.label;
          label.style.left = (x + 18) + "px";
          label.style.top = centerY + "px";
          timelineGridEl.appendChild(label);
        }
        return;
      }

      const s = normalizeDate(start);
      const e = normalizeDate(end);
      const leftFrac = dateToFrac(s);
      const rightFrac = dateToFrac(e);
      if (leftFrac == null || rightFrac == null) return;
      const widthFrac = Math.max(0.01, (rightFrac - leftFrac) + (1 / totalDays));
      const leftPx = leftFrac * containerWidth;
      const widthPx = widthFrac * containerWidth;
      const bar = document.createElement("div");
      bar.className = `gantt-bar level-${node.level}` + (node.children.length ? " parent" : "") + (isNodeSelected(node.id) ? " selected" : "");
      bar.style.left = leftPx.toFixed(1) + "px";
      bar.style.width = widthPx.toFixed(1) + "px";
      bar.style.top = trackIndex * rowHeight + 8 + "px";
      const barColor=getColorForNode(node);
      bar.style.background = barColor;
      bar.style.setProperty('--bar-text',textForBackground(barColor));
      if (node.statusInfo?.color && colorField === "status") bar.style.outline = "1px solid #536173";
      bar.dataset.nodeId = node.id;
      bar.dataset.start = s.toISOString();
      bar.dataset.end = e.toISOString();
      bar.dataset.explicitDates = node.explicitDates ? "1" : "";
      if (node.progress != null) {
        const progress = document.createElement("span");
        progress.className = "bar-progress";
        progress.style.width = Number(node.progress.toFixed(10)) + "%";
        bar.appendChild(progress);
      }
      if (labelsVisible && !hideLabel) {
        const label = document.createElement("span");
        label.className = widthPx >= 110 ? "bar-label inside" : "bar-label outside";
        label.textContent = node.label;
        bar.appendChild(label);
      }
      for(const [edge,label] of [['start','Déplacer la date de début'],['end','Déplacer la date de fin']]){
        const handle=document.createElement('span');handle.className='bar-resize-handle '+edge;handle.dataset.dateEdge=edge;handle.setAttribute('aria-hidden','true');handle.title=label;
        const clipped=edge==='start'?leftPx<14:leftPx+widthPx>containerWidth-14;
        if(clipped){handle.style[edge==='start'?'left':'right']='0';if(widthPx<54)handle.style.width=Math.max(4,widthPx/3)+'px';}
        handle.hidden=!node.explicitDates||!writableDate(node,edge==='start'?'start':'end');bar.append(handle);
      }
      bar.style.touchAction=allowEditing&&node.explicitDates&&(writableDate(node,'start')||writableDate(node,'end'))?'none':'auto';
      bar.addEventListener("click", () => {if(Date.now()>=suppressTimelineClickUntil)selectNodeLocally(node);});
      bar.addEventListener("mousemove", (ev) => {
        setBarCursor(bar, ev);
        showTooltip(ev.clientX, ev.clientY, node, s, e);
      });
      bar.addEventListener("mouseenter", (ev) => showTooltip(ev.clientX, ev.clientY, node, s, e));
      bar.addEventListener("mouseleave", () => {
        bar.style.cursor = "default";
        scheduleTooltipHide();
      });
      attachBarDrag(bar);
      timelineGridEl.appendChild(bar);
    }

    for (let i = 0; i < tracks.length; i++) {
      const track = tracks[i];
      if (track.kind === "node") addNodeBar(i, track.node, false);
      else if (track.kind === "compact") track.nodes.forEach((node) => addNodeBar(i, node, true));
    }
    syncTouchState();
  }

  function setBarCursor(bar, e) {
    if (!allowEditing) {
      bar.style.cursor = "default";
      return;
    }
    const rect = bar.getBoundingClientRect();
    if (e.clientX - rect.left < 8 || rect.right - e.clientX < 8) bar.style.cursor = "ew-resize";
    else bar.style.cursor = "grab";
  }

  let suppressTimelineClickUntil = 0, lastTimelineTouchAt = 0;
  function writableDate(node, field) {
    return !!fieldSourceColumn(node,field) && !sourceColumnMeta(node,field)?.isFormula;
  }
  function dragFieldsWritable(node,type) {
    if(type==='resize-left') return writableDate(node,'start');
    if(type==='resize-right') return writableDate(node,'end');
    return (!node.startDate || writableDate(node,'start')) && (!node.endDate || writableDate(node,'end')) && !!(node.startDate||node.endDate);
  }
  let touchArmedId = null, pendingTouch = null, touchEditorPinned = false, ignoredTouchPointer = null;
  let skipTouchEditorClick = false;
  function syncTouchState() {
    document.querySelectorAll('.gantt-bar,.gantt-milestone').forEach(element=>{
      const armed=allowEditing && element.dataset.nodeId===touchArmedId;
      element.classList.toggle('touch-armed',armed);
      element.style.touchAction=!allowEditing?'auto':armed?'none':'pan-y';
    });
  }
  function clearPendingTouch() {
    if(pendingTouch)clearTimeout(pendingTouch.timer);
    pendingTouch=null;
    document.removeEventListener('pointermove',pendingTouchMove);
    document.removeEventListener('pointerup',pendingTouchEnd);
    document.removeEventListener('pointercancel',pendingTouchCancel);
  }
  function resetTouchInteraction() {
    clearPendingTouch();touchArmedId=null;syncTouchState();
  }
  function openTouchEditor(node,event) {
    resetTouchInteraction();hideTooltip();touchEditorPinned=true;
    tooltipEl.classList.add('touch-editor');tooltipEl.setAttribute('role','dialog');tooltipEl.setAttribute('aria-label','Modifier '+node.label);
    let close=tooltipEl.querySelector('[data-touch-close]');
    if(!close){close=document.createElement('button');close.type='button';close.dataset.touchClose='';close.textContent='×';close.setAttribute('aria-label','Fermer');close.onclick=()=>hideTooltip();tooltipEl.prepend(close);}
    showTooltip(event.clientX,event.clientY,node,node.startDate||node.milestoneDate||node.aggStart,node.endDate||node.aggEnd||node.milestoneDate);
  }
  function pendingTouchMove(event) {
    const pending=pendingTouch;if(!pending||event.pointerId!==pending.event.pointerId)return;
    if(Math.hypot(event.clientX-pending.event.clientX,event.clientY-pending.event.clientY)<8)return;
    if(touchArmedId===pending.element.dataset.nodeId && (pending.long || pending.wasArmed)) {
      clearPendingTouch();startDatePointer(pending.element,pending.milestone,pending.event);if(dragState.active)onDragMove(event);
    } else {pending.moved=true;clearTimeout(pending.timer);}
  }
  function pendingTouchEnd(event) {
    const pending = pendingTouch;
    if (!pending || event.pointerId !== pending.event.pointerId) return;
    clearPendingTouch();
    suppressTimelineClickUntil = Date.now() + 700;
    if (pending.long || pending.moved) return;
    const node = nodeById.get(pending.element.dataset.nodeId);
    if (!node) return;
    skipTouchEditorClick = true;
    openTouchEditor(node, event);
  }
  function pendingTouchCancel(event) { if(pendingTouch?.event.pointerId===event.pointerId)clearPendingTouch(); }
  document.addEventListener("click", event => {
    if (!skipTouchEditorClick || !event.detail) return;
    skipTouchEditorClick = false;
    // The browser may dispatch the tap's click on the editor after it opens under the finger.
    if (tooltipEl.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('pointerdown',event=>{
    skipTouchEditorClick = false;
    if(tooltipEl?.contains(event.target))return;
    if(touchEditorPinned)hideTooltip();
    if(event.pointerType==='mouse')return;
    lastTimelineTouchAt=Date.now();
    const element=event.target.closest('.gantt-bar,.gantt-milestone');
    if(touchArmedId && element?.dataset.nodeId!==touchArmedId){ignoredTouchPointer=event.pointerId;resetTouchInteraction();suppressTimelineClickUntil=Date.now()+700;}
    else ignoredTouchPointer=null;
  },true);
  document.addEventListener('pointerup',event=>{if(event.pointerType!=='mouse')lastTimelineTouchAt=Date.now();if(ignoredTouchPointer===event.pointerId){suppressTimelineClickUntil=Date.now()+700;ignoredTouchPointer=null;}});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&(touchArmedId||pendingTouch||touchEditorPinned)){resetTouchInteraction();hideTooltip();}});
  window.addEventListener('blur',()=>{resetTouchInteraction();hideTooltip();});
  function bindDatePointer(element,milestone) {
    element.addEventListener('contextmenu',event=>{if(allowEditing)event.preventDefault();});
    element.addEventListener('pointerdown',event=>{
      if(event.button!==0||event.isPrimary===false||!allowEditing||dragState.active||historyBusy)return;
      if(event.pointerType==='mouse'){resetTouchInteraction();startDatePointer(element,milestone,event);return;}
      if(ignoredTouchPointer===event.pointerId)return;
      hideTooltip();clearPendingTouch();
      const pending={element,milestone,event,wasArmed:touchArmedId===element.dataset.nodeId,long:false,moved:false};pendingTouch=pending;
      pending.timer=setTimeout(()=>{
        if(pendingTouch!==pending||pending.moved)return;
        pending.long=true;suppressTimelineClickUntil=Date.now()+700;
        if(pending.wasArmed){touchArmedId=null;syncTouchState();return;}
        const node=nodeById.get(element.dataset.nodeId);
        if(!node?.explicitDates || !(writableDate(node,'start')||writableDate(node,'end'))){showToast('Cet élément ne possède pas de date source éditable.','error');return;}
        touchArmedId=node.id;syncTouchState();
      },500);
      document.addEventListener('pointermove',pendingTouchMove,{passive:false});
      document.addEventListener('pointerup',pendingTouchEnd);
      document.addEventListener('pointercancel',pendingTouchCancel);
    });
  }
  function startDatePointer(element,milestone,event) {
      const node=nodeById.get(element.dataset.nodeId);
      if(!node || !node.explicitDates)return;
      const rect=element.getBoundingClientRect(),touch=event.pointerType!=='mouse';
      const edge=event.target.closest('[data-date-edge]')?.dataset.dateEdge;
      const padding=touch?Math.min(18,rect.width/3):8;
      const type=milestone?'move-milestone':edge==='start'?'resize-left':edge==='end'?'resize-right':touch?'move':event.clientX-rect.left<padding?'resize-left':rect.right-event.clientX<padding?'resize-right':'move';
      if(!dragFieldsWritable(node,type)){showToast('Cette date est calculée ou non mappée : modifiez une date source éditable.','error');return;}
      event.preventDefault();hideTooltip();
      Object.assign(dragState,{active:true,ending:false,pointerId:event.pointerId,element,type,nodeId:node.id,bar:milestone?null:element,milestone:milestone?element:null,originalStart:normalizeDate(element.dataset.start),originalEnd:normalizeDate(element.dataset.end),originalMilestoneDate:node.milestoneDate?new Date(node.milestoneDate):null,startX:event.clientX,originalLeft:element.style.left,originalWidth:element.style.width,pxPerDay:(timelineBodyEl.clientWidth||timelineHeaderEl.clientWidth||rect.width)/Math.max(1,diffInDays(visibleStart,visibleEnd)+1)});
      try{element.setPointerCapture(event.pointerId);}catch{}
      document.addEventListener('pointermove',onDragMove,{passive:false});
      document.addEventListener('pointerup',onDragEnd,{passive:false});
      document.addEventListener('pointercancel',cancelDateDrag);
      window.addEventListener('blur',cancelDateDrag);
      document.addEventListener('keydown',dateDragKey);
  }
  function attachBarDrag(bar) { bindDatePointer(bar,false); }
  function attachMilestoneDrag(milestone) { bindDatePointer(milestone,true); }
  function unbindDatePointer() {
    document.removeEventListener('pointermove',onDragMove);document.removeEventListener('pointerup',onDragEnd);document.removeEventListener('pointercancel',cancelDateDrag);
    window.removeEventListener('blur',cancelDateDrag);document.removeEventListener('keydown',dateDragKey);
    try{if(dragState.element?.hasPointerCapture(dragState.pointerId))dragState.element.releasePointerCapture(dragState.pointerId);}catch{}
  }
  function clearDateDrag() {
    Object.assign(dragState,{active:false,ending:false,type:null,bar:null,milestone:null,nodeId:null,element:null,pointerId:null});hideDragBubble();
  }
  function cancelDateDrag(event) {
    if(!dragState.active||dragState.ending || (event?.pointerId!=null&&event.pointerId!==dragState.pointerId))return;
    unbindDatePointer();clearDateDrag();renderTimelinePane();
  }
  function dateDragKey(event) { if(event.key==='Escape'){event.preventDefault();cancelDateDrag();} }
  function onDragMove(e) {
    if (!dragState.active || dragState.ending || e.pointerId!==dragState.pointerId) return;
    e.preventDefault();
    const deltaDays = Math.round((e.clientX - dragState.startX) / dragState.pxPerDay);
    const totalDays = diffInDays(visibleStart, visibleEnd) + 1;
    const containerWidth = timelineBodyEl.clientWidth || timelineHeaderEl.clientWidth;
    if (!containerWidth || !totalDays) return;

    if (dragState.bar) {
      let newStart = new Date(dragState.originalStart.getTime());
      let newEnd = new Date(dragState.originalEnd.getTime());
      if (dragState.type === "move") {
        newStart = addDays(newStart, deltaDays);
        newEnd = addDays(newEnd, deltaDays);
      } else if (dragState.type === "resize-left") {
        newStart = addDays(newStart, deltaDays);
        if (newStart > newEnd) newStart = new Date(newEnd.getTime());
      } else if (dragState.type === "resize-right") {
        newEnd = addDays(newEnd, deltaDays);
        if (newEnd < newStart) newEnd = new Date(newStart.getTime());
      }
      const leftFrac = diffInDays(visibleStart, newStart) / totalDays;
      const rightFrac = diffInDays(visibleStart, newEnd) / totalDays;
      const widthFrac = Math.max(0.01, (rightFrac - leftFrac) + (1 / totalDays));
      dragState.bar.style.left = (leftFrac * containerWidth).toFixed(1) + "px";
      dragState.bar.style.width = (widthFrac * containerWidth).toFixed(1) + "px";
      dragState.bar.dataset.start = newStart.toISOString();
      dragState.bar.dataset.end = newEnd.toISOString();
      const rect = dragState.bar.getBoundingClientRect();
      showDragBubble(`${formatDate(newStart)} → ${formatDate(newEnd)}<span class="muted">édition</span>`, e.clientX, rect.top + rect.height / 2);
    } else if (dragState.milestone) {
      const newDate = addDays(dragState.originalMilestoneDate, deltaDays);
      const x = ((diffInDays(visibleStart, newDate) + 0.5) / totalDays) * containerWidth;
      dragState.milestone.style.left = x.toFixed(1) + "px";
      const rect = dragState.milestone.getBoundingClientRect();
      showDragBubble(`${formatDate(newDate)}<span class="muted">jalon</span>`, e.clientX, rect.top + rect.height / 2);
    }
  }

  async function onDragEnd(event) {
    if(!dragState.active||dragState.ending||event.pointerId!==dragState.pointerId)return;
    event.preventDefault();
    const deltaDays=Math.round((event.clientX-dragState.startX)/dragState.pxPerDay);
    if(deltaDays)onDragMove(event);
    else {
      dragState.element.style.left=dragState.originalLeft;
      if(dragState.bar){dragState.bar.style.width=dragState.originalWidth;dragState.bar.dataset.start=dragState.originalStart.toISOString();dragState.bar.dataset.end=dragState.originalEnd.toISOString();}
    }
    dragState.ending=true;unbindDatePointer();hideDragBubble();
    try {
      const node=nodeById.get(dragState.nodeId);
      if(!node||!deltaDays)return;
      if(!allowEditing||!dragFieldsWritable(node,dragState.type))throw new Error('L’édition des dates est bloquée.');
      suppressTimelineClickUntil=Date.now()+600;
      if(dragState.type==='move-milestone') {
        const date=addDays(dragState.originalMilestoneDate,deltaDays);
        await updateNodeDates(node,node.startDate?date:undefined,node.endDate?date:undefined);
      } else {
        const start=normalizeDate(dragState.bar.dataset.start),end=normalizeDate(dragState.bar.dataset.end);
        if(start.getTime()===dragState.originalStart.getTime()&&end.getTime()===dragState.originalEnd.getTime())return;
        await updateNodeDates(node,dragState.type==='resize-right'?undefined:start,dragState.type==='resize-left'?undefined:end);
      }
      showToast('Dates mises à jour dans la table source','success');
    } catch(error) {
      showToast(error.message || 'Erreur lors de la mise à jour','error');
    } finally { clearDateDrag();if(deltaDays)renderTimelinePane(); }
  }

  function fieldSourceColumn(node, field) {
    const extraId = parseExtraFieldKey(field);
    if (extraId) return node.source.extraCols?.[extraId] || null;
    if (field === "name") return node.source.nameCol;
    if (field === "status") return node.source.statusCol;
    if (field === "responsible") return node.source.responsibleCol;
    if (field === "progress") return node.source.progressCol;
    if (field === "start") return node.source.startCol;
    if (field === "end") return node.source.endCol;
    return null;
  }


  // Local history covers updates in this Table/Timeline session. Creation/deletion starts a new history.
  const undoEdits=[],redoEdits=[];
  let historyBusy=false;
  function syncHistoryButtons() {
    for(const [id,stack] of [['timelineUndo',undoEdits],['timelineRedo',redoEdits]]){
      const button=document.getElementById(id);if(button)button.disabled=historyBusy||!(allowEditing||tableAllowEditing)||!stack.length;
    }
  }
  async function writeWithHistory(node,sourceFields) {
    if(historyBusy)throw new Error('Une modification est déjà en cours.');
    historyBusy=true;syncHistoryButtons();
    try{
      const beforeRow=rowsFromGristTable(await grist.docApi.fetchTable(node.source.tableId)).find(row=>Number(row.id)===Number(node.source.rowId));
      if(!beforeRow)throw new Error('La ligne source n’est plus disponible.');
      const before=Object.fromEntries(Object.keys(sourceFields).map(key=>[key,structuredClone(beforeRow[key]??null)]));
      await grist.docApi.applyUserActions([['UpdateRecord',node.source.tableId,node.source.rowId,sourceFields]]);
      let afterRow;
      try { afterRow=rowsFromGristTable(await grist.docApi.fetchTable(node.source.tableId)).find(row=>Number(row.id)===Number(node.source.rowId)); }
      catch(error) { console.warn("Relecture après enregistrement indisponible",error); }
      const after=Object.fromEntries(Object.keys(sourceFields).map(key=>[key,structuredClone(afterRow?.[key]??sourceFields[key]??null)]));
      if(JSON.stringify(before)!==JSON.stringify(after)){undoEdits.push({table:node.source.tableId,id:node.source.rowId,before,after});if(undoEdits.length>100)undoEdits.shift();redoEdits.length=0;}
    }finally{historyBusy=false;syncHistoryButtons();}
  }
  async function replayHistory(redo) {
    if(historyBusy||!(allowEditing||tableAllowEditing))return;
    const from=redo?redoEdits:undoEdits,to=redo?undoEdits:redoEdits,edit=from.at(-1);if(!edit)return;
    resetTouchInteraction();cancelDateDrag();hideTooltip();historyBusy=true;syncHistoryButtons();
    try{
      const row=rowsFromGristTable(await grist.docApi.fetchTable(edit.table)).find(row=>Number(row.id)===Number(edit.id));
      const expected=redo?edit.before:edit.after;
      if(!row||Object.entries(expected).some(([key,value])=>JSON.stringify(row[key]??null)!==JSON.stringify(value)))throw new Error('Cette valeur a changé depuis votre modification : annulation ou rétablissement impossible.');
      await grist.docApi.applyUserActions([['UpdateRecord',edit.table,edit.id,redo?edit.after:edit.before]]);
      from.pop();to.push(edit);await scheduleDirectMappingRefresh('write');
    }catch(error){showToast(error.message,'error');}
    finally{historyBusy=false;syncHistoryButtons();}
  }
  document.getElementById('timelineUndo')?.addEventListener('click',()=>replayHistory(false));
  document.getElementById('timelineRedo')?.addEventListener('click',()=>replayHistory(true));
  async function writeNodeFields(node, sourceFields, debugLabel) {
    if (node.source.tableId && node.source.rowId != null && Object.keys(sourceFields).length) {
      await writeWithHistory(node,sourceFields);
      setDebugSyncMode("docApi.applyUserActions (vraie table source)");
      setDebugAction(`Update ${node.source.tableId}#${node.source.rowId}: ${Object.keys(sourceFields).join(", ")}`);
      return;
    }

    throw new Error("Aucune cible d’écriture. Configurez le mapping interne avec la table, la ligne et la colonne source du niveau.");
  }

  async function updateNodeDates(node, newStart, newEnd, editingEnabled = allowEditing) {
    if (!editingEnabled) throw new Error("L’édition est bloquée.");
    const sourceFields = {};
    if (newStart !== undefined && node.source.startCol) sourceFields[node.source.startCol] = toGristDateString(newStart);
    if (newEnd !== undefined && node.source.endCol) sourceFields[node.source.endCol] = toGristDateString(newEnd);
    await writeNodeFields(node, sourceFields, "dates");
    if (directMappingModeActive) {
      await scheduleDirectMappingRefresh("write");
      return;
    }
    applyLocalDateChange(node, newStart, newEnd);
  }

  function coerceTooltipValueForSource(node, field, rawValue) {
    if (field === "progress") {
      if (String(rawValue).trim() === "") return null;
      const n = Number(String(rawValue).replace(",", "."));
      if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error("L’avancement doit être un nombre entre 0 et 100.");
      return node.source.progressBaseOne === true ? n / 100 : n;
    }

    const meta = sourceColumnMeta(node, field);
    const baseType = baseGristType(meta?.type);
    if (baseType === "Date" || baseType === "DateTime") {
      const date = normalizeDate(rawValue);
      return date ? toGristDateString(date) : null;
    }
    if (baseType === "ChoiceList") {
      const values = Array.isArray(rawValue) ? rawValue : splitListValue(rawValue);
      const choices = values.map((value) => String(value).trim()).filter(Boolean);
      return choices.length ? ["L", ...choices] : ["L"];
    }
    if (baseType === "RefList") {
      const values = Array.isArray(rawValue) ? rawValue : splitListValue(rawValue);
      const refs = values.map((value) => Number(value)).filter(Number.isFinite).map(Math.trunc);
      return refs.length ? ["L", ...refs] : ["L"];
    }
    if (baseType === "Numeric" || baseType === "Int" || baseType === "Ref") {
      if (String(rawValue).trim() === "") return null;
      const n = Number(String(rawValue).replace(",", "."));
      if (!Number.isFinite(n)) throw new Error("La valeur doit être numérique pour ce champ source.");
      return baseType === "Int" || baseType === "Ref" ? Math.trunc(n) : n;
    }
    if (baseType === "Bool") return rawValue === true || String(rawValue).toLowerCase() === "true" || String(rawValue) === "1";
    return rawValue;
  }

  async function updateTooltipField(node, field, rawValue, editingEnabled = allowEditing) {
    if (!editingEnabled) throw new Error("L’édition est bloquée.");
    if (field === "start" || field === "end") {
      if (!fieldSourceColumn(node, field)) throw new Error("Aucune colonne source n’est configurée pour cette date.");
      const date = normalizeDate(rawValue);
      await updateNodeDates(node, field === "start" ? date : undefined, field === "end" ? date : undefined, editingEnabled);
      return;
    }

    const value = coerceTooltipValueForSource(node, field, rawValue);
    const sourceFields = {};
    const sourceCol = fieldSourceColumn(node, field);
    if (sourceCol) sourceFields[sourceCol] = value;
    await writeNodeFields(node, sourceFields, FIELD_LABELS[field] || field);
    await refreshAfterWrite(node, field, value);
  }


  function finalizeTreeDates() {
    function finalize(node) {
      updateMilestone(node);
      let min = node.startDate || node.milestoneDate;
      let max = node.endDate || node.startDate || null;
      node.children.sort(sortNodes);
      for (const child of node.children) {
        finalize(child);
        if (child.aggStart && (!min || child.aggStart < min)) min = child.aggStart;
        if (child.aggEnd && (!max || child.aggEnd > max)) max = child.aggEnd;
      }
      node.aggStart = node.startDate || min;
      node.aggEnd = node.endDate || max || min;
    }
    treeRoots.forEach(finalize);
    refreshTimelineRange();
  }

  function applyLocalTooltipValue(node, field, value) {
    node.fieldRawValues = { ...(node.fieldRawValues || {}), [field]: value };
    if (field === "name") node.label = displayValueForField(value) || node.label;
    else if (field === "status") node.status = displayValueForField(value);
    else if (field === "responsible") {
      const meta = sourceColumnMeta(node, field);
      node.responsible = displaySourceField({ [meta?.colId]: value }, meta);
    } else if (field === "progress") node.progress = parseProgress(value, node.source.progressBaseOne);
  }

  function applyLocalDateChange(node, newStart, newEnd) {
    if (newStart !== undefined) node.startDate = newStart;
    if (newEnd !== undefined) node.endDate = newEnd;
    node.explicitDates = !!(node.startDate || node.endDate);
    finalizeTreeDates();
    render();
  }

  async function refreshAfterWrite(node, field, value) {
    if (directMappingModeActive) {
      await scheduleDirectMappingRefresh("write");
      return;
    }
    applyLocalTooltipValue(node, field, value);
    finalizeTreeDates();
    render();
  }

  function refreshTableInfo() {
    const routed = allRecords.filter((n) => n.source.tableId && n.source.rowId != null).length;
    const directTables = configuredLevels().map(({ cfg }) => cfg.tableId).join(" → ");
    if (mappingInfoEl) mappingInfoEl.textContent = directMappingModeActive
      ? `Mapping interne multitable : ${directTables || "aucune table"}, écritures routées = ${routed}/${allRecords.length}`
      : "Mapping interne multitable : à configurer avec le bouton Mapping";
    setDebugSyncMode(latestWriteSummary);
  }

  function readTooltipEditValue(input) {
    if (!input) return tooltipState.draftValue;
    if (input.tagName === "SELECT" && input.multiple) {
      return Array.from(input.selectedOptions).map((option) => option.value);
    }
    return input.value;
  }

  function updateExpandAllButton() {
    for (const [button, nodes, expansion] of [
      [expandAllBtn, scopedTimelineNodes(), expandedNodes],
      [tableExpandAllBtn, allRecords, tableExpansion()]
    ]) {
      if (!button) continue;
      const parents = nodes.filter((node) => node.children.length);
      button.disabled = !parents.length;
      button.textContent = parents.length && parents.every((node) => isNodeExpanded(node, expansion))
        ? "Tout plier" : "Tout déplier";
    }
  }

  function updateEditButtons() {
    document.body.classList.toggle('timeline-editing',allowEditing);
    if(!allowEditing)cancelDateDrag();
    if(!allowEditing)resetTouchInteraction();
    syncTouchState();syncHistoryButtons();
    for (const [button, enabled] of [[toggleDateEditBtn, allowEditing], [tableToggleEditBtn, tableAllowEditing]]) {
      if (!button) continue;
      button.setAttribute("aria-pressed", String(enabled));
      button.textContent = planningLayout ? (enabled ? "Édition activée" : "Édition désactivée") : (enabled ? "Édition autorisée" : "Édition bloquée");
      button.classList.toggle("active", enabled);
    }
  }

  function clearNodeSelectionClasses() {
    document.querySelectorAll(".selected[data-node-id]").forEach((el) => el.classList.remove("selected"));
  }

  function isNodeSelected(id) {
    if (selectedNodeId === id || tableSelection.has(id)) return true;
    if (!planningLayout || !selectedNodeId) return false;
    const source = nodeById.get(id)?.source, selected = nodeById.get(selectedNodeId)?.source;
    return !!source?.tableId && source.rowId != null && source.tableId === selected?.tableId && source.rowId === selected.rowId;
  }

  function applyNodeSelectionClasses() {
    clearNodeSelectionClasses();
    document.querySelectorAll("[data-node-id]").forEach((el) => {
      if (isNodeSelected(el.dataset.nodeId)) el.classList.add("selected");
    });
  }

  function ancestorChainForNode(node) {
    const chain = [];
    let current = node;
    while (current) {
      chain.unshift(current);
      current = current.parentId ? nodeById.get(current.parentId) : null;
    }
    return chain;
  }

  function selectNodeLocally(node) {
    if (!node) return;
    selectedNodeId = node.id;
    for (const ancestor of ancestorChainForNode(node).slice(0, -1)) tableExpansion()[ancestor.id] = true;
    TableView.renderTableView();
    applyNodeSelectionClasses();
    hierarchyTableWrapEl?.querySelector(`tr[data-node-id="${CSS.escape(node.id)}"]`)?.scrollIntoView({ block: "nearest" });
    setDebugAction(`Sélection locale ${node.source.tableId || "source"}#${node.source.rowId ?? "?"}`);
  }

  function selectTimelineScope(nodeId, extendSelection, toggleSelection) {
    const node = nodeById.get(nodeId);
    if (!node) return;
    const rows = extendSelection ? visibleTableRows() : [];
    const anchorIndex = rows.findIndex((row) => row.id === tableSelectionAnchor);
    const clickedIndex = rows.findIndex((row) => row.id === nodeId);
    if (toggleSelection) {
      if (tableSelection.has(nodeId)) tableSelection.delete(nodeId);
      else tableSelection.add(nodeId);
      tableSelectionAnchor = nodeId;
    } else if (anchorIndex >= 0 && clickedIndex >= 0) {
      const first = Math.min(anchorIndex, clickedIndex);
      const last = Math.max(anchorIndex, clickedIndex);
      tableSelection = new Set(rows.slice(first, last + 1).map((row) => row.id));
    } else {
      tableSelection = new Set([nodeId]);
      tableSelectionAnchor = nodeId;
    }
    selectedNodeId = tableSelection.has(nodeId) ? nodeId : null;
    for (const id of tableSelection) {
      for (const ancestor of ancestorChainForNode(nodeById.get(id)).slice(0, -1)) {
        expandedNodes[ancestor.id] = true;
      }
    }
    refreshTimelineRange();
    const start = node.startDate || node.milestoneDate || node.aggStart;
    const end = node.endDate || node.milestoneDate || node.aggEnd || start;
    if (selectedNodeId && start && end && visibleStart && visibleEnd && (end < visibleStart || start > visibleEnd)) {
      const range = positionRangeAroundReferenceDate(start, diffInDays(visibleStart, visibleEnd) + 1);
      visibleStart = range.start;
      visibleEnd = range.end;
      keepOrRecomputeVisibleRange();
    }
    if (viewMode !== "table") {
      renderTimelinePane();
      updateExpandAllButton();
      if (selectedNodeId) taskListEl.querySelector(`[data-node-id="${CSS.escape(nodeId)}"]`)?.scrollIntoView({ block: "nearest" });
    }
    applyNodeSelectionClasses();
  }

  function updateTimelineDateSortSelect() {
    for(const [id,scope] of [['projectSortSelect','projects'],['timelineDateSortSelect','children']]) {
      const select=document.getElementById(id);if(!select)continue;
      select.innerHTML=HierarchySort.options.map(([key,label])=>`<option value="${key}" ${key==='priority' && !(scope==='projects'?[1]:LEVELS.filter(l=>l.level>1).map(l=>l.level)).some(level=>directMappingConfig.levels[level]?.priorityCol)?'disabled':''}>${label}</option>`).join('');select.value=hierarchySort[scope];
    }
  }

  function updateViewModeButtons() {
    if (planningLayout) {
      const showTimeline = viewMode !== "table", showTable = viewMode !== "timeline";
      document.body.dataset.planningMode = viewMode;
      for (const button of planningModeButtons) {
        button.setAttribute("aria-pressed", String(button.dataset.planningMode === viewMode));
        if (button.dataset.planningMode === "split") button.textContent = planningWide.matches ? "Côte à côte" : "Vue combinée";
      }
      ganttContainer.hidden = !showTimeline;
      tableViewEl.hidden = !showTable;
      paneDivider.hidden = viewMode !== "split";
      tableToolbarActionsEl.hidden = !showTable;
      zoomControlsEl.closest(".timeline-toolbar").hidden = !showTimeline;
      for (const control of [toggleLabelsBtn, colorFieldSelect.parentElement]) control.hidden = !showTimeline;
      paletteButton.title = PALETTES[paletteIndex].name;
      paletteButton.setAttribute("aria-label", `Palette suivante. Palette actuelle : ${paletteButton.title}`);
      toggleLabelsBtn.textContent = labelsVisible ? "Masquer les libellés" : "Afficher les libellés";
      const hasChildren = configuredLevels().length > 1;
      expandAllBtn.hidden = !hasChildren || !showTimeline || alignedLayout();
      groupChildrenBtn.hidden = expandAllBtn.hidden;
      toggleSidebarBtn.hidden = !showTimeline || alignedLayout();
      tableExpandAllBtn.hidden = !hasChildren;
      timelineDateSortSelect.hidden = !hasChildren;
      timelineDateSortSelect.labels[0].hidden = !hasChildren;
      tableFieldPickerEl.hidden = !showTable;
      paneDivider.setAttribute("aria-orientation", alignedLayout() ? "vertical" : "horizontal");
      paneDivider.setAttribute("aria-label", alignedLayout() ? "Largeur du tableau" : "Hauteur du tableau");
      if (tableAddLevel1Btn) tableAddLevel1Btn.disabled = !canAddLevel(1);
      if (tableAddLevel1Btn) tableAddLevel1Btn.textContent = `+ ${levelLabel(1)}`;
      updateEditButtons();
      renderTableFieldSelect();
      updateTimelineDateSortSelect();
      return;
    }
    timelineViewBtn?.setAttribute("aria-pressed", String(viewMode === "timeline"));
    if (timelineViewBtn) timelineViewBtn.textContent = viewMode === "timeline" ? "Masquer la timeline" : "Afficher la timeline";
    if (ganttContainer) ganttContainer.hidden = viewMode !== "timeline";
    if (paneDivider) paneDivider.hidden = viewMode !== "timeline";
    document.body.classList.toggle("timeline-hidden", viewMode !== "timeline");
    if (tableViewEl) tableViewEl.hidden = false;
    if (addLevel1Btn) {
      addLevel1Btn.hidden = true;
      addLevel1Btn.disabled = !canAddLevel(1);
    }
    if (tableAddLevel1Btn) tableAddLevel1Btn.disabled = !canAddLevel(1);
    updateEditButtons();
    const timelineOnly = [expandAllBtn, prevBtn, nextBtn, todayBtn, toggleSidebarBtn, toggleLabelsBtn, groupChildrenBtn, toggleDateEditBtn];
    timelineOnly.forEach((btn) => { if (btn) btn.hidden = viewMode !== "timeline"; });
    if (zoomControlsEl) zoomControlsEl.hidden = viewMode !== "timeline";
    if (currentPeriodEl) currentPeriodEl.hidden = viewMode !== "timeline";
    if (tableToolbarActionsEl) tableToolbarActionsEl.hidden = false;
    renderTableFieldSelect();
    if (timelineDateSortSelect?.parentElement) timelineDateSortSelect.parentElement.hidden = !(viewMode === "timeline" || viewMode === "table");
    updateTimelineDateSortSelect();
  }

  function hasLinkedSelectionInSubtree(node) {
    if (node.isLinkedSelection) return true;
    return node.children.some(hasLinkedSelectionInSubtree);
  }

  function timelineSortConfig() {
    const match = /^date(Start|End)([1-3])$/.exec(timelineSortField || "");
    if (!match) return null;
    return { kind: match[1] === "Start" ? "start" : "end", level: Number(match[2]) };
  }

  function dateValueForTimelineSort(node, config) {
    if (!node || !config) return null;
    if (node.level === config.level) {
      if (config.kind === "start") return node.startDate || node.milestoneDate || node.aggStart || null;
      return node.endDate || node.aggEnd || node.milestoneDate || node.startDate || null;
    }

    let selected = null;
    function visit(candidate) {
      if (!candidate || candidate.level > config.level) return;
      if (candidate.level === config.level) {
        const value = config.kind === "start"
          ? candidate.startDate || candidate.milestoneDate || candidate.aggStart || null
          : candidate.endDate || candidate.aggEnd || candidate.milestoneDate || candidate.startDate || null;
        if (value && (!selected || value < selected)) selected = value;
        return;
      }
      candidate.children.forEach(visit);
    }
    node.children.forEach(visit);
    return selected;
  }

  function compareNodesForTimeline(a, b) { return sortNodes(a,b); }

  function sortedTimelineChildren(node) {
    return [...(node.children || [])].sort(compareNodesForTimeline);
  }

  function sortedDefaultChildren(node) {
    return [...(node.children || [])].sort(sortNodes);
  }

  function tableFilterValue(node, field) {
    const value = tableFieldValue(node, field);
    if (field === "progress" && value !== "") return `${value}%`;
    if (field === "start" || field === "end") return formatDate(value);
    return String(value || "").trim();
  }

  function nodeMatchesTableFilters(node) {
    const filters = sanitizeTableColumnFilters(tableColumnFilters);
    for (const [field, selectedValues] of Object.entries(filters)) {
      if (!selectedValues.length) continue;
      const value = tableFilterValue(node, field);
      if (!selectedValues.includes(value)) return false;
    }
    return true;
  }

  function subtreeMatchesTableFilters(node) {
    if (nodeMatchesTableFilters(node)) return true;
    return (node.children || []).some(subtreeMatchesTableFilters);
  }

  function visibleTableRows() {
    const rows = [];
    const filtered = hasActiveTableFilters();
    const selectedPath = new Set();
    for (const id of [...tableSelection, selectedNodeId]) {
      for (const node of ancestorChainForNode(nodeById.get(id))) selectedPath.add(node.id);
    }
    function walk(node) {
      if (!statusAvailable(node)) return;
      const matchesSelf = !filtered || isNodeSelected(node.id) || nodeMatchesTableFilters(node);
      const matchesSubtree = !filtered || matchesSelf || (node.children || []).some(subtreeMatchesTableFilters) || selectedPath.has(node.id);
      if (!matchesSubtree) return;
      rows.push(node);
      const expanded = filtered || isNodeExpanded(node, tableExpansion());
      for (const child of (alignedLayout() ? sortedTimelineChildren(node) : sortedDefaultChildren(node))) {
        if (expanded || hasLinkedSelectionInSubtree(child)) walk(child);
      }
    }
    [...treeRoots].sort(alignedLayout() ? compareNodesForTimeline : sortNodes).forEach(walk);
    return rows;
  }

  function tableFieldValue(node, field) {
    if (field === "start") return node.startDate || node.milestoneDate || "";
    if (field === "end") return node.endDate || node.aggEnd || node.milestoneDate || "";
    if (field === "progress") return node.progress == null ? "" : Number(node.progress.toFixed(10));
    return fieldDisplayValue(node, field);
  }

  function renderTableFieldSelect() {
    if (!tableFieldSelect) return;
    const fields = allTableFieldDefs();
    tableVisibleFields = sanitizeTableVisibleFields(tableVisibleFields);
    const selected = new Set(tableVisibleFields);
    const options = fields.map((field) => {
      const suffix = field.level && configuredLevels().length > 1 ? ` (N${field.level})` : "";
      const checked = selected.has(field.field) ? "checked" : "";
      return `<label class="table-field-option" role="menuitemcheckbox" aria-checked="${checked ? "true" : "false"}"><input type="checkbox" value="${escapeHtml(field.field)}" ${checked}>${escapeHtml(field.label + suffix)}</label>`;
    }).join("");
    tableFieldSelect.innerHTML = `<div class="table-field-option disabled" aria-disabled="true">Choix</div>${options}`;
    if (tableFieldSelectBtn) tableFieldSelectBtn.textContent = "Choix";
  }

  function tableFilterOptions(field) {
    const values = new Map();
    for (const node of allRecords) {
      const value = tableFilterValue(node, field);
      values.set(value, (values.get(value) || 0) + 1);
    }
    return Array.from(values.entries())
      .map(([value, count]) => ({ value, label: value || "—", count }))
      .sort((a, b) => {
        if (!a.value && b.value) return 1;
        if (a.value && !b.value) return -1;
        return a.label.localeCompare(b.label, "fr", { numeric: true, sensitivity: "base" });
      });
  }

  function renderTableHeaderFilter(col) {
    if (!isTableFilterableField(col.field)) return "";
    const options = tableFilterOptions(col.field);
    if (!options.length) return "";
    const selected = new Set(tableColumnFilters[col.field] || []);
    const isOpen = openTableFilterField === col.field;
    const active = selected.size > 0;
    const optionHtml = options.map((option) => {
      const checked = selected.has(option.value) ? "checked" : "";
      const count = option.count > 1 ? ` <small>(${option.count})</small>` : "";
      return `<label class="table-filter-option" role="menuitemcheckbox" aria-checked="${checked ? "true" : "false"}"><input type="checkbox" value="${escapeHtml(option.value)}" ${checked}>${escapeHtml(option.label)}${count}</label>`;
    }).join("");
    return `
      <div class="table-column-filter ${isOpen ? "open" : ""}" data-table-filter-menu="${escapeHtml(col.field)}">
        <button type="button" class="table-filter-button ${active ? "active" : ""}" data-table-filter-toggle="${escapeHtml(col.field)}" aria-haspopup="true" aria-expanded="${isOpen ? "true" : "false"}" title="Filtrer ${escapeHtml(col.label)}">${active ? selected.size : ""}</button>
        <div class="table-filter-options" ${isOpen ? "" : "hidden"} role="menu">
          <div class="table-filter-actions">
            <button type="button" class="table-filter-action" data-table-filter-all="${escapeHtml(col.field)}">Tout</button>
            <button type="button" class="table-filter-action" data-table-filter-clear="${escapeHtml(col.field)}">Effacer</button>
          </div>
          ${optionHtml}
        </div>
      </div>`;
  }

  function renderTableHeaderCell(col) {
    const handle = planningLayout && col.field === "name"
      ? `<span class="table-title-resize" role="separator" tabindex="0" aria-label="Largeur de la colonne titre" aria-orientation="vertical" aria-valuemin="${TABLE_TITLE_WIDTH.min}" aria-valuemax="${TABLE_TITLE_WIDTH.max}" aria-valuenow="${tableTitleWidth}" title="Redimensionner la colonne titre"></span>` : "";
    const sizing = planningLayout ? (handle ? ' class="table-title-cell"' : "") : ` style="width:${col.width}"`;
    const direction = extraSort?.field === col.field ? extraSort.direction : null;
    const sortable = !!parseExtraFieldKey(col.field);
    const sortState = direction === "asc" ? "ascending" : direction === "desc" ? "descending" : "none";
    const sortLabel = direction === "asc" ? "Tri décroissant" : direction === "desc" ? "Rétablir l’ordre" : "Tri croissant";
    const title = sortable
      ? `<button type="button" class="table-sort-button" data-sort-extra="${escapeHtml(col.field)}" title="${sortLabel}" aria-label="${sortLabel} · ${escapeHtml(col.label)}">${escapeHtml(col.label)} <span aria-hidden="true">${direction === "asc" ? "↑" : direction === "desc" ? "↓" : "↕"}</span></button>`
      : `<span>${escapeHtml(col.label)}</span>`;
    return `<th${sizing}${sortable ? ` aria-sort="${sortState}"` : ""}><div class="table-header-cell">${title}${renderTableHeaderFilter(col)}</div>${handle}</th>`;
  }

  function visibleTableFieldDefs() {
    const byField = new Map(allTableFieldDefs().map((field) => [field.field, field]));
    tableVisibleFields = sanitizeTableVisibleFields(tableVisibleFields);
    const leading = alignedLayout() ? ["name", "status"] : planningLayout ? ["name"] : [];
    const fields = [...new Set(leading.filter(field => tableVisibleFields.includes(field)).concat(tableVisibleFields))];
    return fields.map(field => byField.get(field)).filter(Boolean);
  }

  function tableFieldEditable(node, field) {
    if (!tableAllowEditing) return false;
    const meta = sourceColumnMeta(node, field);
    if (!meta || meta.isFormula || (meta.refTableId && !referenceRows.has(meta.refTableId))) return false;
    if (field === "end" && !node.source.endCol) return false;
    return true;
  }

  function buildTableInput(node, field) {
    const editable = tableFieldEditable(node, field);
    const raw = rawValueForField(node, field);
    const value = tableFieldValue(node, field);
    const baseAttrs = `class="table-cell-editor" data-node-id="${escapeHtml(node.id)}" data-field="${escapeHtml(field)}" ${editable ? "" : "disabled"}`;
    if (!editable) return `<span class="table-cell-readonly">${escapeHtml(field === "progress" && value !== "" ? `${value}%` : (field === "start" || field === "end" ? formatDate(value) : value || "—"))}</span>`;

    const meta = sourceColumnMeta(node, field);
    const baseType = baseGristType(meta?.type);
    if (field === "start" || field === "end" || baseType === "Date" || baseType === "DateTime") {
      const date = field === "start" ? node.startDate : field === "end" ? node.endDate : normalizeDate(raw) || normalizeDate(value);
      return `<input ${baseAttrs} type="date" value="${escapeHtml(toGristDateString(date))}" />`;
    }
    if ((baseType === "Choice" || baseType === "ChoiceList") && meta?.choices?.length) {
      const multiple = baseType === "ChoiceList";
      const selected = selectedChoiceValues(raw, multiple);
      const options = meta.choices.map((choice) => `<option value="${escapeHtml(choice)}" ${selected.includes(choice) ? "selected" : ""}>${escapeHtml(choice)}</option>`).join("");
      const empty = multiple ? "" : `<option value="" ${selected.length ? "" : "selected"}>—</option>`;
      return `<select ${baseAttrs} ${multiple ? "multiple" : ""}>${empty}${options}</select>`;
    }
    if (meta?.refTableId) {
      const multiple = baseType === "RefList";
      const selected = selectedRefValues(raw, meta);
      const options = loadRefOptions(meta).map((option) => `<option value="${escapeHtml(option.value)}" ${selected.includes(option.value) ? "selected" : ""}>${escapeHtml(option.label)}</option>`).join("");
      const empty = multiple ? "" : `<option value="" ${selected.length ? "" : "selected"}>—</option>`;
      return `<select ${baseAttrs} ${multiple ? "multiple" : ""}>${empty}${options}</select>`;
    }
    if (field === "progress" || baseType === "Numeric" || baseType === "Int" || baseType === "Ref") {
      const attrs = field === "progress" ? 'min="0" max="100" step="any"' : 'step="any"';
      return `<input ${baseAttrs} type="number" ${attrs} value="${escapeHtml(raw ?? value ?? "")}" />`;
    }
    if (baseType === "Bool") {
      const checked = raw === true || String(raw).toLowerCase() === "true" || String(raw).toLowerCase() === "oui" || String(raw) === "1";
      return `<select ${baseAttrs}><option value="false" ${checked ? "" : "selected"}>Non</option><option value="true" ${checked ? "selected" : ""}>Oui</option></select>`;
    }
    return `<input ${baseAttrs} type="text" value="${escapeHtml(raw ?? value ?? "")}" />`;
  }

  function renderTableView() {
    if (!hierarchyTableWrapEl) return;
    const restoreResizeFocus = hierarchyTableWrapEl.contains(document.activeElement)
      && document.activeElement.matches(".table-title-resize");
    const rows = visibleTableRows();
    renderTableFieldSelect();
    if (taskCountEl) taskCountEl.textContent = `${scopedTimelineNodes().length} élément(s)`;
    if (!rows.length) {
      hierarchyTableWrapEl.innerHTML = '<div class="table-empty">Aucun élément à afficher.</div>';
      return;
    }
    tableColumnFilters = sanitizeTableColumnFilters(tableColumnFilters);
    const tableFields = visibleTableFieldDefs();
    const levelCount = configuredLevels().length;
    const actionsHeader = planningLayout ? "<th>Actions</th>" : '<th style="width:180px">Actions</th>';
    const header = tableFields.map(renderTableHeaderCell).join("") + actionsHeader;
    const body = rows.map((node) => {
      const color = getColorForNode(node);
      const pad = planningLayout ? 6 + (node.level - 1) * 6 : 10 + (node.level - 1) * 24;
      const tier = levelCount > 1
        ? `<span class="table-level-label" title="${escapeHtml(levelLabel(node.level))}" aria-label="${escapeHtml(levelLabel(node.level))}">N${node.level}</span>`
        : "";
      const toggle = `<button type="button" class="table-expander" data-table-toggle="${escapeHtml(node.id)}" ${node.children.length ? `aria-expanded="${isNodeExpanded(node, tableExpansion())}" aria-label="${isNodeExpanded(node, tableExpansion()) ? "Plier" : "Déplier"} ${escapeHtml(node.label)}"` : "disabled"}>${node.children.length ? (isNodeExpanded(node, tableExpansion()) ? "▾" : "▸") : ""}</button>`;
      const cells = tableFields.map((col, index) => {
        if (col.field === "name") {
          const nameCell = `<div class="table-name-cell" style="padding-left:${pad}px">${toggle}${tier}<span class="level-pill" style="background:${escapeHtml(color)}"></span>${buildTableInput(node, "name")}</div>`;
          return `<td${planningLayout ? ' class="table-title-cell"' : ""}>${nameCell}</td>`;
        }
        if (index === 0) {
          const labelCell = `<div class="table-name-cell" style="padding-left:${pad}px">${toggle}${tier}<span class="level-pill" style="background:${escapeHtml(color)}"></span>${buildTableInput(node, col.field)}</div>`;
          return `<td>${labelCell}</td>`;
        }
        return `<td>${buildTableInput(node, col.field)}</td>`;
      });
      const addAction = node.level < levelCount
        ? `<button type="button" class="btn btn-small row-add-btn" data-add-child="${escapeHtml(node.id)}" ${canAddLevel(node.level + 1) ? "" : "disabled"}>+ ${escapeHtml(levelLabel(node.level + 1))}</button>`
        : "";
      const deleteAction = `<button type="button" class="btn btn-small row-delete-btn" data-delete-node="${escapeHtml(node.id)}" ${canDeleteNode(node) ? "" : "disabled"}>Supprimer</button>`;
      return `<tr class="level-${node.level}${isNodeSelected(node.id) ? " selected" : ""}" data-node-id="${escapeHtml(node.id)}">${cells.join("")}<td class="table-actions-cell">${addAction}${deleteAction}</td></tr>`;
    }).join("");
    if (planningLayout) {
      hierarchyTableWrapEl.style.setProperty("--table-title-width", `${tableTitleWidth}px`);
    }
    hierarchyTableWrapEl.innerHTML = `<table class="hierarchy-table"><thead><tr>${header}</tr></thead><tbody>${body}</tbody></table>`;
    if (restoreResizeFocus) hierarchyTableWrapEl.querySelector(".table-title-resize")?.focus({ preventScroll: true });
  }

  function clampTitleWidth(width) {
    return Math.max(TABLE_TITLE_WIDTH.min, Math.min(TABLE_TITLE_WIDTH.max, Math.round(width)));
  }

  function bindTitleColumnResize() {
    const table = hierarchyTableWrapEl;
    let drag;
    const update = width => {
      tableTitleWidth = clampTitleWidth(width);
      table.style.setProperty("--table-title-width", `${tableTitleWidth}px`);
      table.querySelector(".table-title-resize")?.setAttribute("aria-valuenow", String(tableTitleWidth));
    };
    table.addEventListener("pointerdown", event => {
      if (drag || event.button !== 0 || !event.target.closest(".table-title-resize")) return;
      drag = { id: event.pointerId, x: event.clientX, width: tableTitleWidth };
      table.setPointerCapture(event.pointerId);
      if (event.pointerType !== "touch") event.preventDefault();
    });
    table.addEventListener("pointermove", event => {
      if (drag?.id === event.pointerId) update(drag.width + event.clientX - drag.x);
    });
    const finish = (event, commit) => {
      if (drag?.id !== event.pointerId) return;
      const initial = drag.width;
      drag = null;
      if (!commit) update(initial);
      else if (tableTitleWidth !== initial) saveState();
    };
    table.addEventListener("pointerup", event => finish(event, true));
    table.addEventListener("pointercancel", event => finish(event, false));
    table.addEventListener("lostpointercapture", event => finish(event, false));
    table.addEventListener("keydown", event => {
      if (!event.target.matches(".table-title-resize")) return;
      const widths = { ArrowLeft: tableTitleWidth - 16, ArrowRight: tableTitleWidth + 16, Home: TABLE_TITLE_WIDTH.min, End: TABLE_TITLE_WIDTH.max };
      if (!Object.hasOwn(widths, event.key)) return;
      event.preventDefault();
      update(widths[event.key]);
      saveState();
    });
  }

  function readTableEditValue(input) {
    if (input.tagName === "SELECT" && input.multiple) return Array.from(input.selectedOptions).map((option) => option.value);
    return input.value;
  }

  function canAddLevel(level) {
    if (!tableAllowEditing) return false;
    const cfg = configuredLevels()[level - 1]?.cfg;
    const title = cfg && sourceColumnMetaCache.get(metadataKey(cfg.tableId, cfg.nameCol));
    const parent = level > 1 && title && sourceColumnMetaCache.get(metadataKey(cfg.tableId, cfg.parentCol));
    return !!title && !title.isFormula && (level === 1 || !!parent && !parent.isFormula);
  }

  function canDeleteNode(node) {
    return !!(tableAllowEditing && node?.source?.tableId && node.source.rowId != null && !node.sharedParent);
  }

  function parentValueForAdd(level, parentNode) {
    if (level <= 1) return null;
    const cfg = directMappingConfig.levels[level];
    const meta = cfg?.parentCol ? sourceColumnMetaCache.get(metadataKey(cfg.tableId, cfg.parentCol)) : null;
    const parentId = parentNode?.source?.rowId;
    if (parentId == null) throw new Error("Le parent n’a pas de ligne source identifiable.");
    return baseGristType(meta?.type) === "RefList" ? ["L", parentId] : parentId;
  }

  async function deleteDirectItem(node) {
    if (!canDeleteNode(node)) throw new Error("Autorisez l’édition et vérifiez que la ligne source est identifiable avant de supprimer.");
    const hasChildren = !!node.children?.length;
    const childWarning = hasChildren ? "\n\nAttention : cet élément contient des sous-éléments. Seule cette ligne sera supprimée ; vérifiez les lignes enfants après suppression." : "";
    const confirmed = window.confirm(`Supprimer définitivement « ${node.label || "cet élément"} » ?${childWarning}`);
    if (!confirmed) return false;
    if (node.source.parentCol) {
      const current = rowsFromGristTable(await grist.docApi.fetchTable(node.source.tableId))
        .find(row => rowIdFromGristRow(row) === node.source.rowId);
      if (!current) throw new Error("La ligne source n’est plus disponible.");
      if (directParentIds(current, node.source.parentCol).length > 1)
        throw new Error("Cet élément est rattaché à plusieurs parents. Modifiez ses rattachements dans la table source avant de le supprimer.");
    }
    await grist.docApi.applyUserActions([["RemoveRecord", node.source.tableId, node.source.rowId]]);
    undoEdits.length=redoEdits.length=0;syncHistoryButtons();
    setDebugSyncMode("docApi.applyUserActions (suppression table source)");
    setDebugAction(`Remove ${node.source.tableId}#${node.source.rowId}`);
    if (selectedNodeId === node.id) selectedNodeId = null;
    tableSelection.delete(node.id);
    hideTooltip();
    await scheduleDirectMappingRefresh("write");
    showToast("Élément supprimé définitivement", "success");
    return true;
  }

  async function addDirectItem(level, parentNode = null) {
    if (!canAddLevel(level)) throw new Error(level === 1
      ? "Configurez la table et la colonne titre du niveau 1, puis autorisez l’édition."
      : `Configurez la table, la colonne titre et le parent du niveau ${level}, puis autorisez l’édition.`);
    const cfg = directMappingConfig.levels[level];
    const fields = { [cfg.nameCol]: planningLayout ? `Nouvel élément · ${levelLabel(level)}` : `Nouveau niveau ${level}` };
    if (level > 1) fields[cfg.parentCol] = parentValueForAdd(level, parentNode);
    await grist.docApi.applyUserActions([["AddRecord", cfg.tableId, null, fields]]);
    undoEdits.length=redoEdits.length=0;syncHistoryButtons();
    setDebugSyncMode("docApi.applyUserActions (ajout table source)");
    setDebugAction(`Add ${cfg.tableId}: ${Object.keys(fields).join(", ")}`);
    if (parentNode) tableExpandedNodes[parentNode.id] = true;
    await scheduleDirectMappingRefresh("write");
    showToast(`Niveau ${level} ajouté`, "success");
  }

  function render() {
    if (timelineShowClosed) timelineShowClosed.checked = showClosed;
    updateZoomButtons();
    updateViewModeButtons();
    if (!allRecords.length) {
      const waitMessage = directMappingWaitMessage();
      taskListEl.innerHTML = `<div class="empty">${escapeHtml(waitMessage)}</div>`;
      timelineGridEl.innerHTML = "";
      yearsRowEl.innerHTML = monthsRowEl.innerHTML = weeksRowEl.innerHTML = daysRowEl.innerHTML = "";
      currentPeriodEl.textContent = "–";
      taskCountEl.textContent = "";
      if (hierarchyTableWrapEl) hierarchyTableWrapEl.innerHTML = `<div class="table-empty">${escapeHtml(waitMessage)}</div>`;
      updateExpandAllButton();
      return;
    }
    initColorFieldSelect();
    TableView.renderTableView();
    if (viewMode !== "table") renderTimelinePane();
    refreshTableInfo();
    updateExpandAllButton();
  }


  function renderTimelinePane() {
    if (!allRecords.length) return;
    TimelineView.renderTaskList();
    if (!timelineScopes.length) {
      resetTimelineViewportForNoDateRange();
      timelineGridEl.innerHTML = '<div class="empty">Sélectionnez une ligne dans la table pour afficher sa timeline.</div>';
    } else if (hasLoadedRecordsWithoutDates()) {
      renderNoDateRangeMessage();
    } else {
      TimelineView.buildHeaders();
      TimelineView.renderTimeline();
    }
    if (alignedLayout()) {
      document.body.style.setProperty("--planning-axis-height", `${timelineHeaderEl.parentElement.offsetHeight}px`);
      document.body.style.setProperty("--planning-legend-height", `${ganttContainer.querySelector(".legend").offsetHeight}px`);
      ganttBody.scrollTop = hierarchyTableWrapEl.scrollTop;
    }
  }

  function setViewMode(mode) {
    viewMode = mode;
    updateViewModeButtons();
    if (mode !== "table") refreshTimelineRange();
    hideTooltip();
    saveState();
    render();
  }

  function toggleEditing() {
    allowEditing = !allowEditing;
    if(allowEditing&&matchMedia('(pointer: coarse)').matches)showToast('Appui court : données. Appui long : déplacer ou ajuster les dates.','success');
    if (planningLayout) {
      tableAllowEditing = allowEditing;
      renderTableView();
    }
    updateEditButtons();
    if (!allowEditing && tooltipState.editingField) {
      tooltipState.editingField = null;
      tooltipState.draftValue = null;
      refreshActiveTooltip();
    }
    saveState();
  }

  function toggleAllNodes(inTable) {
    const nodes = inTable ? allRecords : scopedTimelineNodes();
    const expansion = inTable ? tableExpansion() : expandedNodes;
    const parents = nodes.filter((node) => node.children.length);
    const shouldExpand = !parents.every((node) => isNodeExpanded(node, expansion));
    for (const node of parents) expansion[node.id] = shouldExpand;
    saveState();
    if (inTable) renderTableView();
    if (!inTable || alignedLayout()) renderTimelinePane();
    updateExpandAllButton();
  }

  async function handleAddLevel1() {
    try {
      await addDirectItem(1);
    } catch (err) {
      console.error(err);
      showToast(err.message || "Erreur lors de l’ajout", "error");
    }
  }

  function bindTableHandlers() {
    tableAddLevel1Btn?.addEventListener("click", handleAddLevel1);
    if (planningLayout) bindTitleColumnResize();

    hierarchyTableWrapEl?.addEventListener("click", async (e) => {
      const sortButton = e.target.closest("[data-sort-extra]");
      if (sortButton) {
        const field = sortButton.dataset.sortExtra;
        const direction = extraSort?.field === field ? extraSort.direction : null;
        extraSort = direction === "desc" ? null : { field, direction: direction === "asc" ? "desc" : "asc" };
        refreshTimelineRange();
        render();
        saveState();
        hierarchyTableWrapEl.querySelector(`[data-sort-extra="${CSS.escape(field)}"]`)?.focus({ preventScroll: true });
        return;
      }
      const filterToggle = e.target.closest("[data-table-filter-toggle]");
      if (filterToggle) {
        e.stopPropagation();
        const field = filterToggle.dataset.tableFilterToggle;
        openTableFilterField = openTableFilterField === field ? null : field;
        renderTableView();
        return;
      }

      const filterAll = e.target.closest("[data-table-filter-all]");
      if (filterAll) {
        e.stopPropagation();
        delete tableColumnFilters[filterAll.dataset.tableFilterAll];
        saveState();
        renderTableView();
        if (alignedLayout()) renderTimelinePane();
        return;
      }

      const filterClear = e.target.closest("[data-table-filter-clear]");
      if (filterClear) {
        e.stopPropagation();
        delete tableColumnFilters[filterClear.dataset.tableFilterClear];
        saveState();
        renderTableView();
        if (alignedLayout()) renderTimelinePane();
        return;
      }

      if (e.target.closest("[data-table-filter-menu]")) {
        e.stopPropagation();
        return;
      }

      openTableFilterField = null;

      const toggle = e.target.closest("[data-table-toggle]");
      if (toggle) {
        const node = nodeById.get(toggle.dataset.tableToggle);
        if (!node) return;
        const expansion = tableExpansion();
        expansion[node.id] = !isNodeExpanded(node, expansion);
        saveState();
        renderTableView();
        if (alignedLayout()) renderTimelinePane();
        updateExpandAllButton();
        return;
      }

      const deleteBtn = e.target.closest("[data-delete-node]");
      if (deleteBtn) {
        const node = nodeById.get(deleteBtn.dataset.deleteNode);
        if (!node) return;
        try {
          await deleteDirectItem(node);
        } catch (err) {
          console.error(err);
          showToast(err.message || "Erreur lors de la suppression", "error");
        }
        return;
      }

      const addBtn = e.target.closest("[data-add-child]");
      if (addBtn) {
        const parent = nodeById.get(addBtn.dataset.addChild);
        if (!parent) return;
        try {
          await addDirectItem(parent.level + 1, parent);
        } catch (err) {
          console.error(err);
          showToast(err.message || "Erreur lors de l’ajout", "error");
        }
        return;
      }

      const row = e.target.closest("tr[data-node-id]");
      if (row) {
        const toggleSelection = e.ctrlKey || e.metaKey;
        if ((e.shiftKey || toggleSelection) && !e.target.closest(".table-cell-editor")) e.preventDefault();
        selectTimelineScope(row.dataset.nodeId, e.shiftKey, toggleSelection);
      }
    });

    hierarchyTableWrapEl?.addEventListener("change", async (e) => {
      const filterInput = e.target.closest('[data-table-filter-menu] input[type="checkbox"]');
      if (filterInput) {
        const menu = filterInput.closest("[data-table-filter-menu]");
        const field = menu?.dataset.tableFilterMenu;
        if (!field) return;
        const selected = Array.from(menu.querySelectorAll('input[type="checkbox"]:checked')).map((option) => option.value);
        if (selected.length) tableColumnFilters[field] = selected;
        else delete tableColumnFilters[field];
        tableColumnFilters = sanitizeTableColumnFilters(tableColumnFilters);
        openTableFilterField = field;
        saveState();
        renderTableView();
        if (alignedLayout()) renderTimelinePane();
        return;
      }

      const input = e.target.closest(".table-cell-editor");
      if (!input) return;
      const node = nodeById.get(input.dataset.nodeId);
      const field = input.dataset.field;
      if (!node || !field) return;
      try {
        await updateTooltipField(node, field, readTableEditValue(input), tableAllowEditing);
        showToast("Champ mis à jour dans la table source", "success");
      } catch (err) {
        console.error(err);
        showToast(err.message || "Erreur lors de la mise à jour", "error");
        renderTableView();
      }
    });

    hierarchyTableWrapEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches(".table-cell-editor")) {
        e.preventDefault();
        e.target.blur();
      }
      if (e.key === "Escape" && e.target.matches(".table-cell-editor")) renderTableView();
    });
  }

  // Modules internes : chaque façade regroupe un périmètre fonctionnel tout en conservant
  // un seul fichier widget.js chargé par index.html pour le widget Grist.
  const DataModel = Object.freeze({
    buildDirectMultitableRecords,
    loadAndRenderDirectMapping,
    directNodeFromRow,
    writeNodeFields,
    loadSourceColumnMetadata,
    rowsFromGristTable,
    sourceColumnMeta,
    computeGlobalRange,
    finalizeTreeDates
  });

  const TimelineView = Object.freeze({
    buildTracks,
    buildHeaders,
    renderTaskList,
    renderTimeline,
    showTooltip,
    hideTooltip,
    refreshActiveTooltip,
    attachBarDrag,
    attachMilestoneDrag,
    onDragMove,
    onDragEnd
  });

  const TableView = Object.freeze({
    visibleTableRows,
    renderTableFieldSelect,
    buildTableInput,
    renderTableView,
    bindHandlers: bindTableHandlers,
    readTableEditValue,
    updateTooltipField
  });

  const Controller = Object.freeze({
    render,
    setViewMode,
    toggleEditing,
    toggleAllNodes,
    handleAddLevel1,
    get viewMode() { return viewMode; }
  });

  function setTablePaneHeight(height) {
    const tableTop = tableViewEl.getBoundingClientRect().top;
    const available = Math.max(0, document.documentElement.clientHeight - tableTop - paneDivider.offsetHeight);
    const minimum = Math.min(72, available / 3);
    const maximum = Math.max(minimum, available - Math.min(145, available / 2));
    const next = Math.max(minimum, Math.min(height, maximum));
    document.body.style.setProperty("--table-height", `${next}px`);
    paneDivider.setAttribute("aria-valuenow", String(Math.round(100 * next / (available || 1))));
  }
  function setTablePaneWidth(width) {
    const panes = tableViewEl.parentElement;
    const available = panes.clientWidth;
    const fraction = Math.max(.28, Math.min(.68, width / available));
    document.body.style.setProperty("--planning-width", `${fraction * 100}%`);
    paneDivider.setAttribute("aria-valuenow", String(Math.round(fraction * 100)));
    if (allRecords.length) renderTimelinePane();
  }

  paneDivider?.addEventListener("pointerdown", (event) => {
    if (event.button === 0) paneDivider.setPointerCapture(event.pointerId);
  });
  paneDivider?.addEventListener("pointermove", (event) => {
    if (paneDivider.hasPointerCapture(event.pointerId)) {
      const bounds = tableViewEl.getBoundingClientRect();
      if (alignedLayout()) setTablePaneWidth(event.clientX - bounds.left);
      else setTablePaneHeight(event.clientY - bounds.top);
    }
  });
  paneDivider?.addEventListener("keydown", (event) => {
    if (alignedLayout()) {
      if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
      event.preventDefault();
      setTablePaneWidth(tableViewEl.getBoundingClientRect().width + (event.key === "ArrowLeft" ? -24 : 24));
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    setTablePaneHeight(tableViewEl.getBoundingClientRect().height + (event.key === "ArrowUp" ? -24 : 24));
  });

  timelineViewBtn?.addEventListener("click", () => Controller.setViewMode(viewMode === "timeline" ? "table" : "timeline"));
  for (const button of planningModeButtons) button.addEventListener("click", () => setViewMode(button.dataset.planningMode));
  if (planningLayout) {
    for (const [source, target] of [[hierarchyTableWrapEl, ganttBody], [ganttBody, hierarchyTableWrapEl]]) {
      source.addEventListener("scroll", () => {
        if (alignedLayout() && target.scrollTop !== source.scrollTop) target.scrollTop = source.scrollTop;
      }, { passive: true });
    }
  }
  addLevel1Btn?.addEventListener("click", Controller.handleAddLevel1);
  TableView.bindHandlers();

  if (tooltipEl) {
    tooltipEl.addEventListener("mouseenter", () => cancelTooltipHide());
    tooltipEl.addEventListener("mouseleave", () => scheduleTooltipHide(80));

    tooltipEl.addEventListener("click", async (e) => {
      e.stopPropagation();
      const node = tooltipState.nodeId ? nodeById.get(tooltipState.nodeId) : null;
      if (!node) return;
      const input = e.target.closest("[data-edit-input]");
      if (input) return;

      if (e.target.closest("[data-clear-date]")) {
        tooltipState.draftValue = "";
        tooltipEl.querySelector("[data-edit-input]").value = "";
        return;
      }

      const saveBtn = e.target.closest(".tooltip-save");
      if (saveBtn) {
        if (!allowEditing) {
          showToast("L’édition est bloquée", "error");
          return;
        }
        const activeInput = tooltipEl.querySelector("[data-edit-input]");
        try {
          await updateTooltipField(node, tooltipState.editingField, readTooltipEditValue(activeInput));
          tooltipState.editingField = null;
          tooltipState.draftValue = null;
          showToast("Champ mis à jour dans la table source", "success");
          hideTooltip();
        } catch (err) {
          console.error(err);
          showToast(err.message || "Erreur lors de la mise à jour", "error");
        }
        return;
      }

      const row = e.target.closest(".tooltip-edit-row.editable");
      if (!row || !allowEditing) return;
      const field = row.dataset.field;
      tooltipState.editingField = field;
      tooltipState.draftValue = null;
      refreshActiveTooltip();
    });

    tooltipEl.addEventListener("input", (e) => {
      if (e.target.matches("[data-edit-input]")) tooltipState.draftValue = readTooltipEditValue(e.target);
    });

    tooltipEl.addEventListener("change", (e) => {
      if (e.target.matches("[data-edit-input]")) tooltipState.draftValue = readTooltipEditValue(e.target);
    });

    tooltipEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && e.target.matches("[data-edit-input]")) {
        e.preventDefault();
        tooltipEl.querySelector(".tooltip-save")?.click();
      } else if (e.key === "Escape") {
        e.preventDefault();
        tooltipState.editingField = null;
        tooltipState.draftValue = null;
        refreshActiveTooltip();
      }
    });
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest(".gantt-bar, .gantt-milestone, .gantt-zero-duration, #tooltip")) return;
    hideTooltip();
  });

  document.querySelectorAll(".zoom-controls .btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      zoomMode = btn.dataset.zoom;
      updateZoomButtons();
      setVisibleRangeForZoom();
      saveState();
      renderTimelinePane();
    });
  });

  prevBtn.addEventListener("click", () => shiftVisibleRange("left"));
  nextBtn.addEventListener("click", () => shiftVisibleRange("right"));
  todayBtn.addEventListener("click", () => { setVisibleRangeForZoom(); saveState(); renderTimelinePane(); });
  toggleSidebarBtn.addEventListener("click", () => {
    const collapsed = ganttContainer.classList.toggle("sidebar-collapsed");
    toggleSidebarBtn.textContent = collapsed ? "Afficher liste" : "Masquer liste";
  });
  timelineShowClosed?.addEventListener("change", () => {
    showClosed = timelineShowClosed.checked;
    refreshTimelineRange();
    saveState();
    render();
  });
  toggleLabelsBtn.addEventListener("click", () => {
    labelsVisible = !labelsVisible;
    toggleLabelsBtn.textContent = planningLayout
      ? (labelsVisible ? "Masquer les libellés" : "Afficher les libellés") : (labelsVisible ? "Masquer labels" : "Afficher labels");
    saveState();
    renderTimelinePane();
  });
  groupChildrenBtn.addEventListener("click", () => {
    compactChildren = !compactChildren;
    groupChildrenBtn.textContent = compactChildren ? "Niveaux bas : 1 ligne" : "Niveaux bas : multi-lignes";
    saveState();
    renderTimelinePane();
  });
  toggleDateEditBtn.addEventListener("click", toggleEditing);
  function reloadMappingData() {
    sourceColumnMetaPromise = null;
    return scheduleDirectMappingRefresh("write");
  }
  document.getElementById("timelineRefresh")?.addEventListener("click", reloadMappingData);
  tableToggleEditBtn?.addEventListener("click", () => {
    tableAllowEditing = !tableAllowEditing;
    saveState();
    updateEditButtons();
    if (tableAddLevel1Btn) tableAddLevel1Btn.disabled = !canAddLevel(1);
    renderTableView();
  });
  for(const [id,scope] of [['projectSortSelect','projects'],['timelineDateSortSelect','children']])document.getElementById(id)?.addEventListener('change',async(event)=>{
    hierarchySort={...hierarchySort,[scope]:event.target.value};flatTracks=[];
    extraSort = null;
    saveState();
    refreshTimelineRange();
    if (planningDisplay) planningDisplay.open = false;
    render();
    try {await grist.setOption(HierarchySort.key,hierarchySort);}catch(error){showToast(error.message,'error');}
  });
  expandAllBtn.addEventListener("click", () => toggleAllNodes(false));
  tableExpandAllBtn?.addEventListener("click", () => toggleAllNodes(true));
  document.getElementById("tableSelectAllBtn")?.addEventListener("click", () => {
    const rows = hasActiveTableFilters() ? allRecords.filter(nodeMatchesTableFilters) : allRecords;
    if (!rows.length) return;
    tableSelection = new Set(rows.map((node) => node.id));
    tableSelectionAnchor = null;
    selectedNodeId = null;
    refreshTimelineRange();
    render();
  });
  colorFieldSelect.addEventListener("change", (e) => {
    colorField = e.target.value;
    if (planningDisplay) planningDisplay.open = false;
    saveState();
    render();
  });
  paletteButton.addEventListener("click", () => {
    paletteIndex = (paletteIndex + 1) % PALETTES.length;
    render();
    saveState();
  });
  tableFieldSelectBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    const isOpen = tableFieldSelectBtn.getAttribute("aria-expanded") === "true";
    tableFieldSelectBtn.setAttribute("aria-expanded", String(!isOpen));
    if (tableFieldSelect) tableFieldSelect.hidden = isOpen;
    tableFieldPickerEl?.classList.toggle("open", !isOpen);
  });
  tableFieldSelect?.addEventListener("click", (e) => e.stopPropagation());
  tableFieldSelect?.addEventListener("change", () => {
    tableVisibleFields = Array.from(tableFieldSelect.querySelectorAll('input[type="checkbox"]:checked')).map((option) => option.value);
    tableVisibleFields = sanitizeTableVisibleFields(tableVisibleFields);
    pruneHiddenTableFilters();
    saveState();
    renderTableView();
    if (alignedLayout()) renderTimelinePane();
  });
  document.addEventListener("click", (e) => {
    if (planningDisplay?.open && !planningDisplay.contains(e.target)) planningDisplay.open = false;
    if (!hierarchyTableWrapEl?.contains(e.target)) {
      openTableFilterField = null;
      if (hierarchyTableWrapEl?.querySelector(".table-column-filter.open")) renderTableView();
    }
    if (tableFieldPickerEl?.contains(e.target)) return;
    if (tableFieldSelectBtn) tableFieldSelectBtn.setAttribute("aria-expanded", "false");
    if (tableFieldSelect) tableFieldSelect.hidden = true;
    tableFieldPickerEl?.classList.remove("open");
  });
  planningDisplay?.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !planningDisplay.open) return;
    event.preventDefault();
    planningDisplay.open = false;
    planningDisplay.querySelector("summary").focus();
  });
  function positionPlanningDisplay() {
    if (!planningDisplay?.open) return;
    const options = planningDisplay.querySelector(".display-options");
    const shift = Math.min(0, innerWidth - 8 - planningDisplay.getBoundingClientRect().left - options.offsetWidth);
    options.style.setProperty("--display-shift", `${shift}px`);
  }
  planningDisplay?.addEventListener("toggle", positionPlanningDisplay);
  window.addEventListener("resize", () => {
    positionPlanningDisplay();
    if (!allRecords.length) return;
    if (zoomMode === "day") keepOrRecomputeVisibleRange();
    render();
  });
  if (planningLayout) planningWide.addEventListener("change", () => {
    if (viewMode === "split" && allRecords.length) refreshTimelineRange();
    render();
  });

  function renderDirectMappingPanel() {
    if (!mappingPanelEl) return;
    const previousOptional = mappingPanelEl.querySelector(".mapping-optional");
    if (previousOptional) optionalLevelsOpen = previousOptional.open;
    const activeLevels = configuredLevels().length;
    const levelBlocks = LEVELS.map((levelInfo) => {
      const { level } = levelInfo;
      const cfg = directMappingConfig.levels[level];
      const tableId = cfg.tableId || "";
      const dateTypes = ["Date", "DateTime"];
      const refTypes = ["Ref", "RefList", "Int", "Numeric"];
      const parentTable = directMappingConfig.levels[level - 1]?.tableId;
      const selectRow = (label, field, options) => `
        <div class="row"><label for="mapping-${level}-${field}">${escapeHtml(label)}</label><select id="mapping-${level}-${field}" data-direct-level="${level}" data-direct-field="${field}">${options}</select></div>`;
      const parentRow = level === 1 ? "" : selectRow("Parent · " + levelLabel(level - 1), "parentCol",
        columnOptionsHtml(tableId, cfg.parentCol, { onlyTypes: refTypes, parentTable }));
      const extraRows = (cfg.extraFields || []).map((extra) => `
        <div class="row mapping-extra-row" data-extra-id="${escapeHtml(extra.id)}">
          <label>Champ libre</label>
          <div class="mapping-extra-controls">
            <input type="text" placeholder="Nom affiché" value="${escapeHtml(extra.label)}" data-direct-level="${levelInfo.level}" data-extra-id="${escapeHtml(extra.id)}" data-extra-prop="label" />
            <select data-direct-level="${levelInfo.level}" data-extra-id="${escapeHtml(extra.id)}" data-extra-prop="colId">${columnOptionsHtml(tableId, extra.colId)}</select>
            <button type="button" class="btn btn-small" data-remove-extra-field="${escapeHtml(extra.id)}" data-direct-level="${levelInfo.level}">Retirer</button>
          </div>
        </div>`).join("");
      return `
        <fieldset class="mapping-level">
          <legend>Niveau ${level}${levelInfo.required ? " (requis)" : ""}</legend>
          ${selectRow("Table source", "tableId", tableOptionsHtml(tableId))}
          ${tableId ? `
          ${selectRow("Titre", "nameCol", columnOptionsHtml(tableId, cfg.nameCol))}
          ${parentRow}
          ${level > 1 && activeLevels < level ? '<div class="mapping-hint">Pour activer ce niveau, configurez le niveau précédent, le titre et la colonne parent.</div>' : ''}
          <div class="row"><label for="mapping-label-${level}">Nom du niveau</label><input id="mapping-label-${level}" value="${escapeHtml(cfg.label || "")}" data-direct-level="${level}" data-direct-field="label"></div>
          ${selectRow("Date début", "startCol", columnOptionsHtml(tableId, cfg.startCol, { onlyTypes: dateTypes }))}
          ${selectRow("Date fin", "endCol", columnOptionsHtml(tableId, cfg.endCol, { onlyTypes: dateTypes }))}
          <div class="row"><label>Statut</label><select data-direct-level="${levelInfo.level}" data-direct-field="statusCol">${columnOptionsHtml(tableId, cfg.statusCol)}</select></div>
          <div class="row"><label>Responsable</label><select data-direct-level="${levelInfo.level}" data-direct-field="responsibleCol">${columnOptionsHtml(tableId, cfg.responsibleCol)}</select></div>
          <div class="row"><label>Avancement</label><select data-direct-level="${levelInfo.level}" data-direct-field="progressCol">${columnOptionsHtml(tableId, cfg.progressCol)}</select></div>
          <div class="row"><label>Base avancement</label><select data-direct-level="${levelInfo.level}" data-direct-field="progressBaseOne"><option value="auto" ${typeof cfg.progressBaseOne!=='boolean'?'selected':''}>Automatique (ancien comportement)</option><option value="true" ${cfg.progressBaseOne===true?'selected':''}>Base 1 : 0,1 = 10 %</option><option value="false" ${cfg.progressBaseOne===false?'selected':''}>Base 100 : 0,1 = 0,1 %</option></select></div>
          <div class="row"><label>Priorité (tri)</label><select data-direct-level="${levelInfo.level}" data-direct-field="priorityCol">${columnOptionsHtml(tableId,cfg.priorityCol)}</select></div>
          <div class="row"><label>Ordre manuel</label><select data-direct-level="${levelInfo.level}" data-direct-field="orderCol">${columnOptionsHtml(tableId,cfg.orderCol)}</select></div>
          ${extraRows}
          <div class="mapping-actions"><button type="button" class="btn btn-small" data-add-extra-field="${levelInfo.level}">+ Ajouter un champ</button></div>
          ` : ""}
        </fieldset>`;
    });

    mappingPanelEl.innerHTML = `
      <div>Choisissez une table et une colonne titre au niveau 1. Mappez les dates pour afficher les éléments sur la timeline.</div>
      ${levelBlocks[0]}
      <details class="mapping-optional" ${optionalLevelsOpen ? "open" : ""}>
        <summary>Niveaux 2 et 3 (facultatifs)</summary>
        ${levelBlocks.slice(1).join("")}
      </details>
      <div class="mapping-actions">
        <button class="btn btn-small" id="reloadDirectMappingBtn">Recharger depuis les tables</button>
        <button class="btn btn-small" id="resetManualMappingBtn">Réinitialiser mapping interne</button>
      </div>
    `;
  }

  async function ensureDirectMappingPanelReady() {
    await loadSourceColumnMetadata();
    let changed = false;
    for (const levelInfo of LEVELS) {
      const cfg = directMappingConfig.levels[levelInfo.level];
      const hasManualFields = DIRECT_FIELDS.some((field) => cfg?.[`${field}Col`]);
      if (cfg?.tableId && !hasManualFields) changed = automapDirectLevelConfig(cfg) || changed;
    }
    if (changed) saveDirectMappingConfig();
    renderDirectMappingPanel();
  }

  if (mappingPanelEl) {
    mappingPanelEl.addEventListener("change", async (e) => {
      const select = e.target.closest("[data-direct-level][data-direct-field]");
      if (!select) return;
      const level = Number(select.dataset.directLevel);
      const field = select.dataset.directField;
      const cfg = directMappingConfig.levels[level];
      if (!cfg) return;
      if (field === "tableId" && cfg.tableId !== select.value) {
        const child = directMappingConfig.levels[level + 1];
        if (child) child.parentCol = "";
      }
      cfg[field] = field === "progressBaseOne" ? (select.value==='auto'?undefined:select.value==='true') : select.value;
      if (field === "tableId") {
        for (const directField of ["parentCol", "orderCol", "priorityCol", ...DIRECT_FIELDS.map((name) => `${name}Col`)]) cfg[directField] = "";
        cfg.extraFields = [];
        automapDirectLevelConfig(cfg);
      }
      saveDirectMappingConfig();
      directMappingModeActive = hasDirectMappingConfig(directMappingConfig);
      if (!directMappingModeActive) {
        clearDirectRecords();
        render();
      }
      renderDirectMappingPanel();
      await scheduleDirectMappingRefresh("write");
    });

    mappingPanelEl.addEventListener("input", (e) => {
      const input = e.target.closest("[data-direct-level][data-extra-id][data-extra-prop]");
      if (!input) return;
      const cfg = directMappingConfig.levels[Number(input.dataset.directLevel)];
      const extra = cfg?.extraFields?.find((field) => field.id === input.dataset.extraId);
      if (!extra) return;
      extra[input.dataset.extraProp] = input.value;
      saveDirectMappingConfig();
    });

    mappingPanelEl.addEventListener("change", async (e) => {
      const input = e.target.closest("[data-direct-level][data-extra-id][data-extra-prop]");
      if (!input) return;
      const cfg = directMappingConfig.levels[Number(input.dataset.directLevel)];
      const extra = cfg?.extraFields?.find((field) => field.id === input.dataset.extraId);
      if (!extra) return;
      extra[input.dataset.extraProp] = input.value;
      saveDirectMappingConfig();
      renderDirectMappingPanel();
      await scheduleDirectMappingRefresh("write");
    });

    mappingPanelEl.addEventListener("click", async (e) => {
      const addExtraBtn = e.target.closest("[data-add-extra-field]");
      if (addExtraBtn) {
        const level = Number(addExtraBtn.dataset.addExtraField);
        const cfg = directMappingConfig.levels[level];
        const id = `extra_${level}_${Date.now()}`;
        cfg.extraFields.push({ id, label: "", colId: "" });
        saveDirectMappingConfig();
        renderDirectMappingPanel();
        return;
      }
      const removeExtraBtn = e.target.closest("[data-remove-extra-field]");
      if (removeExtraBtn) {
        const level = Number(removeExtraBtn.dataset.directLevel);
        const cfg = directMappingConfig.levels[level];
        cfg.extraFields = (cfg.extraFields || []).filter((field) => field.id !== removeExtraBtn.dataset.removeExtraField);
        tableVisibleFields = sanitizeTableVisibleFields(tableVisibleFields);
        saveDirectMappingConfig();
        saveState();
        renderDirectMappingPanel();
        await scheduleDirectMappingRefresh("write");
        return;
      }
      if (e.target.closest("#resetManualMappingBtn")) {
        directMappingConfig = normalizeDirectMappingConfig({});
        directMappingModeActive = false;
        clearDirectRecords();
        invalidateDirectTableCache();
        saveDirectMappingConfig();
        renderDirectMappingPanel();
        render();
        showToast("Mapping interne réinitialisé", "success");
        return;
      }
      if (e.target.closest("#reloadDirectMappingBtn")) {
        await reloadMappingData();
        renderDirectMappingPanel();
      }
    });
  }

  if (toggleMappingPanelBtn && mappingPanelEl && debugPanelEl) {
    toggleMappingPanelBtn.textContent = "Mapping";
    toggleMappingPanelBtn.addEventListener("click", async () => {
      const shouldShow = mappingPanelEl.hasAttribute("hidden");
      for (const panel of [debugPanelEl, mappingPanelEl]) {
        if (shouldShow) panel.removeAttribute("hidden");
        else panel.setAttribute("hidden", "hidden");
      }
      toggleMappingPanelBtn.classList.toggle("active", shouldShow);
      toggleMappingPanelBtn.textContent = shouldShow ? "Masquer mapping" : "Mapping";
      if (shouldShow) {
        try { await ensureDirectMappingPanelReady(); }
        catch (err) { console.error(err); showToast("Impossible de charger les tables Grist", "error"); }
      }
    });
  }

  updateEditButtons();
  toggleLabelsBtn.textContent = labelsVisible ? "Masquer labels" : "Afficher labels";
  groupChildrenBtn.textContent = compactChildren ? "Niveaux bas : 1 ligne" : "Niveaux bas : multi-lignes";
  updateExpandAllButton();
  updateZoomButtons();

  grist.ready({ requiredAccess: "full", allowSelectBy: true });

  grist.onOptions(function (options) {
    hierarchySort = HierarchySort.normalize(options?.[HierarchySort.key]);
    flatTracks = [];
    const previousMapping = directMappingSignature();
    directMappingConfig = normalizeDirectMappingConfig(options?.[DIRECT_MAPPING_OPTION_KEY]);
    directMappingModeActive = hasDirectMappingConfig(directMappingConfig);
    if (previousMapping !== directMappingSignature()) {
      invalidateDirectTableCache();
      clearDirectRecords();
      renderDirectMappingPanel();
      if (directMappingModeActive) scheduleDirectMappingRefresh("options");
    }
    applyState(options?.[WIDGET_STATE_OPTION_KEY]);
    render();
  });

  let latestRecordsEvent = 0;
  grist.onRecords(async function (records) {
    const eventId = ++latestRecordsEvent;
    setDebugStatus(`onRecords reçu: ${records ? records.length : 0} ligne(s)`);
    let tableId = null;
    try {
      tableId = await grist.selectedTable.getTableId();
    } catch { /* The widget can still load its configured tables. */ }
    if (eventId !== latestRecordsEvent) return;
    currentTableId = tableId;
    currentViewRecords = Array.isArray(records) ? records : [];
    // Grist delivers the visible records in view order, separately from the source tables.
    nativeRowOrder = new Map(currentViewRecords.map((record, index) => [rowIdFromGristRow(record), index]));
    setDebugAction("Rafraîchissement suite à onRecords: " + (currentTableId || "table inconnue"));

    const refetchSelectedTable = directSourceTableIds().includes(currentTableId)
      && directTableRowsCache.has(currentTableId)
      && !directCurrentViewMatchesCachedSourceRows(currentTableId);
    if (refetchSelectedTable) invalidateDirectTableCache(currentTableId);
    const refreshMode = directSelectionRefreshCanReuseSources(currentTableId, currentViewRecords) ? "selection" : "full";
    if (await scheduleDirectMappingRefresh({
      reason: "onRecords: " + (currentTableId || "table inconnue"),
      mode: refreshMode
    })) return;

    allRecords = [];
    treeRoots = [];
    flatTracks = [];
    nodeById = new Map();
    globalMinDate = null;
    globalMaxDate = null;
    setDebugStatus("Mapping interne à configurer");
    render();
    refreshTableInfo();
  }, { keepEncoded: true, expandRefs: false, includeColumns: "normal", cellFormat: "normal" });
})();
