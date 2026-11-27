/**
 * GET /api/cal/events - public holidays (bundled events.csv) plus all-day
 * company events from the five regional calendar mailboxes, read with the
 * Function App's managed identity. Tenant members only.
 *
 * Holidays are always returned. If any mailbox cannot be read the response is
 * still 200 with mailboxState "error", and that result is not cached: the Graph
 * grant may land any minute and the page should pick it up straight away.
 */
const fs = require('fs');
const path = require('path');
const { requireTenantMember } = require('../shared/authorise');
const { token, BASE } = require('../shared/graph');
const { cached } = require('../shared/calcache');

const TTL_MS = 30 * 60 * 1000;
const MAX_PAGES = 20;
const TOP = 100;
const MAILBOXES = [
  { mailbox: 'calendar-dublin@gagamuller.com', region: 'IE' },
  { mailbox: 'calendar-london@gagamuller.com', region: 'UK' },
  { mailbox: 'calendar-canada@gagamuller.com', region: 'CA' },
  { mailbox: 'calendar-helsinki@gagamuller.com', region: 'FI' },
  { mailbox: 'calendar-us@gagamuller.com', region: 'US' }
];

let now = () => new Date();
let timeoutMs = 10000;

// type,country,name,date with no quoted commas, exactly as the live parser.
function holidays() {
  const text = fs.readFileSync(path.join(__dirname, 'events.csv'), 'utf8').replace(/^﻿/, '');
  const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
  const header = lines.shift().split(',').map(h => h.trim().toLowerCase());
  const ix = n => header.indexOf(n);
  return lines.map(line => {
    const c = line.split(',');
    const f = n => (c[ix(n)] || '').trim();
    return { type: f('type'), country: f('country'), name: f('name'), date: f('date') };
  });
}

// Graph all-day events end on the day AFTER their last day, so emit one row per
// covered day to make multi-day events render like holidays do.
function expandAllDay(ev, region) {
  const s = String((ev.start && (ev.start.dateTime || ev.start.date)) || '').slice(0, 10);
  let e = String((ev.end && (ev.end.dateTime || ev.end.date)) || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return [];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e)) e = s;
  const name = String(ev.subject || '').trim() || 'Company event';
  const out = [];
  const cur = new Date(s + 'T00:00:00Z');
  const endExcl = new Date(e + 'T00:00:00Z');
  for (let guard = 0; cur < endExcl && guard < 366; guard++) {
    out.push({ type: 'company_event', region, name, date: cur.toISOString().slice(0, 10) });
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return out.length ? out : [{ type: 'company_event', region, name, date: s }];
}

async function readMailbox(mailbox, region, startIso, endIso) {
  let url = `${BASE}/users/${encodeURIComponent(mailbox)}/calendarView`
    + `?startDateTime=${startIso}T00:00:00Z&endDateTime=${endIso}T00:00:00Z`
    + `&$select=subject,start,end,isAllDay,isCancelled,type&$top=${TOP}`;
  const out = [];
  for (let pages = 0; url && pages < MAX_PAGES; pages++) {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + (await token()), Prefer: 'outlook.timezone="UTC"' }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) throw new Error(`Graph ${r.status}`);
    const j = await r.json();
    for (const ev of (j.value || [])) {
      if (!ev || ev.isAllDay !== true || ev.isCancelled === true) continue;
      out.push(...expandAllDay(ev, region));
    }
    url = j['@odata.nextLink'] || null;
  }
  return out;
}

// A degraded result is thrown, not returned, because calcache never keeps a
// failed load; concurrent callers still share the one attempt.
class Degraded extends Error { constructor(body) { super('degraded'); this.body = body; } }

async function load(log) {
  const shipped = holidays();
  const start = now(), end = now();
  end.setUTCFullYear(end.getUTCFullYear() + 5);
  const iso = d => d.toISOString().slice(0, 10);
  const results = await Promise.allSettled(MAILBOXES.map(m => readMailbox(m.mailbox, m.region, iso(start), iso(end))));
  const company = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') { company.push(...r.value); log.info(`cal/events: ${MAILBOXES[i].mailbox} produced ${r.value.length} company-event rows`); }
    else log.error(`cal/events: ${MAILBOXES[i].mailbox} failed: ${r.reason && r.reason.message}`);
  });
  const failed = results.some(r => r.status === 'rejected');
  const body = {
    events: shipped.concat(company),
    holidays: shipped.length,
    companyEvents: company.length,
    mailboxState: failed ? 'error' : 'live',
    at: now().toISOString()
  };
  if (failed) throw new Degraded(body);
  return body;
}

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  let body;
  try {
    body = await cached('events', TTL_MS, () => load(context.log));
  } catch (e) {
    if (!(e instanceof Degraded)) {
      // Holidays still make the page useful, so even an unexpected failure is not a 503.
      context.log.error(`cal/events: ${e && e.message}`);
      const h = holidays();
      e = { body: { events: h, holidays: h.length, companyEvents: 0, mailboxState: 'error', at: now().toISOString() } };
    }
    body = e.body;
  }
  context.res = { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=60' }, body };
};

// Tests pin the clock; production never calls this.
module.exports._setNow = fn => { now = fn; };
module.exports._setTimeoutMs = n => { timeoutMs = n; };
