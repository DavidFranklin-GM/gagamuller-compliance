/**
 * Compare two document register snapshots.
 *
 * Kept separate from CollectDocumentRegister so it can be tested without the
 * Azure SDKs: this is the only part of that collector with judgement in it -
 * what counts as a change, and which changes warrant a warning rather than a
 * log line - and coupling it to blob storage would have made it untestable for
 * no benefit.
 *
 * Pure: no I/O, no clock, no configuration.
 */

/* Fields whose change is worth reporting. Size and lastModified churn on every
   trivial save and would bury the transitions that matter. */
const TRACKED = [
  ["versionLabel", "version label"],
  ["documentStatus", "status"],
  ["controlLevel", "control level"],
  ["isoClauseReference", "clause reference"],
  ["annexAControlReference", "Annex A reference"],
  ["documentType", "document type"],
  ["auditCycle", "audit cycle"]
];

/**
 * @param {Array|null|undefined} previous  documents from the last snapshot
 * @param {Array} current                  documents from this run
 * @returns {Array} change records, each with `significant` set when a human
 *                  should look at it today rather than at the next review
 */
function diff(previous, current) {
  const before = new Map((previous || []).filter(d => !d.isFolder).map(d => [d.path, d]));
  const after = new Map((current || []).filter(d => !d.isFolder).map(d => [d.path, d]));
  const changes = [];

  for (const [path, doc] of after) {
    const was = before.get(path);
    if (!was) {
      changes.push({
        kind: "added", path, name: doc.name, status: doc.documentStatus,
        /* A new document arriving without an approval status is worth noticing:
           it is in the controlled library while evidencing nothing. */
        significant: !doc.documentStatus
      });
      continue;
    }
    for (const [field, label] of TRACKED) {
      const from = was[field] || "";
      const to = doc[field] || "";
      if (from === to) continue;
      changes.push({
        kind: to ? "changed" : "cleared",
        path, name: doc.name, field, label, from, to,
        /* Losing approval or control level invalidates whatever the document
           was evidencing, and nothing else in the system would notice. A
           cleared field is always worth a look - metadata rarely empties by
           intent. */
        significant: field === "documentStatus" || field === "controlLevel" || !to
      });
    }
  }

  for (const [path, doc] of before) {
    if (!after.has(path)) {
      changes.push({ kind: "removed", path, name: doc.name, significant: true });
    }
  }

  return changes;
}

/** One line per change, for the collector log. */
function describe(c) {
  switch (c.kind) {
    case "added":   return `ADDED    ${c.path} (${c.status || "no status"})`;
    case "removed": return `REMOVED  ${c.path}`;
    case "cleared": return `CLEARED  ${c.path} - ${c.label} was "${c.from}"`;
    default:        return `CHANGED  ${c.path} - ${c.label}: "${c.from}" -> "${c.to}"`;
  }
}

module.exports = { diff, describe, TRACKED };
