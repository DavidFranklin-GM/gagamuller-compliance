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

const pad = n => String(n).padStart(2, "0");

/** Date in various shapes -> ISO yyyy-mm-dd (ISO or dd/mm/yyyy, else Date parse); "" if unparseable. */
function isoDate(v) {
  if (v == null || v === "") return "";
  const s = String(v).trim();
  let m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  if (m) return m[1];
  m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(m[2])}-${pad(m[1])}`;
  const d = new Date(s);   // as live; free-text dates parse at local midnight, so a host east of UTC can read one day early
  return isNaN(d) ? "" : d.toISOString().slice(0, 10);
}

/** Birthday -> "MM-DD" so the birth year never leaves the server. Only explicit formats are parsed field by field (ISO yyyy-mm-dd, dd/mm/yyyy, dd-mm-yyyy, bare mm-dd); anything else, or an impossible date, gives "". There is deliberately no Date() fallback: it would turn serial numbers or free text into invented birthdays. */
function monthDay(v) {
  if (v == null || v === "") return "";
  const s = String(v).trim();
  let mm, dd, m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|[T ])/))) { mm = +m[2]; dd = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/))) { mm = +m[2]; dd = +m[1]; }
  else if ((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})$/))) { mm = +m[1]; dd = +m[2]; }
  else return "";
  const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];   // Feb allows 29: a leap-day birthday is real
  if (mm < 1 || mm > 12 || dd < 1 || dd > days[mm - 1]) return "";
  return `${pad(mm)}-${pad(dd)}`;
}

module.exports = { parseCsv, pick, isoDate, monthDay };
