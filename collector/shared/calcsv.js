/**
 * CSV helpers for the calendar feeds, ported from the live calendar app's
 * api/lib/blob.js so the hub reads the HR exports exactly as the old app did.
 */
"use strict";

/* Minimal RFC-4180-ish CSV parser: handles quoted fields, embedded commas,
   escaped double-quotes ("") and CRLF/LF line endings. Good enough for the
   daily HR exports (Excel / Power Automate style). */
function parseCsv(text) {
  const clean = String(text || "").replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], field = "", inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; }   // escaped quote
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(field); field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;          // swallow CRLF pair
      row.push(field); field = "";
      if (row.some(v => v !== "")) rows.push(row);           // skip blank lines
      row = [];
    } else {
      field += c;
    }
  }
  if (field !== "" || row.length) { row.push(field); if (row.some(v => v !== "")) rows.push(row); }
  if (!rows.length) return [];

  const header = rows.shift().map(h => h.trim().toLowerCase());
  return rows.map(cols => {
    const o = {};
    header.forEach((h, i) => { o[h] = (cols[i] != null ? String(cols[i]).trim() : ""); });
    return o;
  });
}

/** First non-empty value among the header aliases, in alias order; "" if none. Aliases are lower-case because parseCsv lower-cases headers. */
function pick(row, aliases) {
  for (const a of aliases) {
    const v = row[a];
    if (v != null && v !== "") return v;
  }
  return "";
}

module.exports = { parseCsv, pick };
