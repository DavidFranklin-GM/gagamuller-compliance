/**
 * GET /api/cal/wfh - work-from-home series and week overrides, for tenant
 * members only. A blob that cannot be read yields an empty list (logged), not
 * an error, as the live calendar did.
 */
const { requireTenantMember } = require('../shared/authorise');
const { readCalBlob } = require('../shared/calblob');
const { parseCsv, pick, isoDate } = require('../shared/calcsv');
const { cached } = require('../shared/calcache');

const TTL_MS = 30 * 60 * 1000;
const DAY_IX = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, weds: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };

/* A DaysJson value -> weekday indexes 0=Sun..6=Sat. Accepts JSON arrays of names or numbers, or "Mon,Wed". */
function parseDays(v) {
  if (v == null || v === '') return [];
  let tokens = [];
  const s = String(v).trim();
  try { const j = JSON.parse(s); if (Array.isArray(j)) tokens = j; } catch { /* not JSON */ }
  if (!tokens.length) tokens = s.replace(/[\[\]"']/g, '').split(/[,\s]+/).filter(Boolean);
  const out = [];
  for (const t of tokens) {
    if (typeof t === 'number' && t >= 0 && t <= 6) { out.push(t); continue; }
    const k = String(t).trim().toLowerCase();
    if (/^[0-6]$/.test(k)) { out.push(+k); continue; }
    const ix = DAY_IX[k.slice(0, 4)] ?? DAY_IX[k.slice(0, 3)];
    if (ix != null) out.push(ix);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

async function load(context) {
  let failed = false;
  const rowsOf = async name => {
    try { return parseCsv(await readCalBlob(name)); }
    catch (e) { failed = true; context.log.warn(`cal/wfh ${name}: ${e && e.message}`); return []; }
  };
  const [seriesRows, overrideRows] = await Promise.all([rowsOf('work_from_home_series.csv'), rowsOf('work_from_home_week_override.csv')]);

  const series = seriesRows
    .map(r => ({
      employeeId: String(pick(r, ['employee_id', 'employeeid', 'empid'])).trim(),
      days: parseDays(pick(r, ['daysjson', 'days', 'weekdays'])),
      effectiveFrom: isoDate(pick(r, ['effectivefrom', 'effective_from', 'from', 'startdate'])),
      status: String(pick(r, ['status'])).trim() || 'Active'
    }))
    .filter(s => s.employeeId && s.days.length && !/^inactive|disabled|cancelled$/i.test(s.status));

  const overrides = overrideRows
    .map(r => ({
      employeeId: String(pick(r, ['employee_id', 'employeeid', 'empid'])).trim(),
      weekStart: isoDate(pick(r, ['weekstartdate', 'week_start_date', 'weekstart', 'weekof'])),
      days: parseDays(pick(r, ['overridedaysjson', 'overridedays', 'daysjson', 'days']))
    }))
    .filter(o => o.employeeId && o.weekStart);

  const body = { series, overrides, count: series.length + overrides.length, at: new Date().toISOString() };
  // A body built from a failed read must not be cached, so reject with it: cached() keeps nothing and the handler still answers 200.
  if (failed) throw Object.assign(new Error('partial wfh data'), { partialBody: body });
  return body;
}

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  let body;
  try { body = await cached('wfh', TTL_MS, () => load(context)); }
  catch (e) { if (!e.partialBody) throw e; body = e.partialBody; }
  context.res = { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=60' }, body };
};
