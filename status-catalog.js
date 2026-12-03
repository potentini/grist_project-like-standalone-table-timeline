/* Shared status values for the tracking workspace and the planning view. */
window.workspaceStatuses = (() => {
  const normalize = value => String(value ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const key = value => normalize(value).replace(/[^a-z0-9]/g, "");
  const findTable = column => /^Ref:/.test(column?.type || "") ? column.type.slice(4) : "";
  function build(columns, records) {
    const field = name => columns.find(column => [column.label, column.colId].some(value => key(value) === name))?.colId;
    const label = field("libelle"), category = field("categorie"), code = field("code");
    if (!label || !category || !code) return null;
    const color = field("couleur"), order = field("ordre");
    return new Map(records.filter(row => Number(row.id) > 0 && String(row[label] || "").trim())
      .sort((a, b) => (Number(a[order]) || 0) - (Number(b[order]) || 0) || a.id - b.id)
      .map(row => [Number(row.id), {
        label: String(row[label]), category: classify(row[category]),
        color: /^#[0-9a-f]{6}$/i.test(row[color]) ? row[color] : "",
      }]));
  }
  function classify(value) {
    const name = normalize(value);
    if (["fait", "termine", "terminee", "done", "clos", "cloture", "cloturee"].includes(name)) return "done";
    if (["annule", "annulee", "abandonne", "abandonnee", "cancelled", "canceled"].includes(name)) return "cancelled";
    return "open";
  }
  return { findTable, build, classify };
})();
