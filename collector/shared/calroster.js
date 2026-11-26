/**
 * The staff roster for the calendar, ported from the browser's GM_DIR reader:
 * transitive user members of "Everyone @ GagaMuller", managers expanded, read
 * with the app's managed identity. There is no tenant-wide or /me fallback; if
 * the group read fails the caller gets an error, not a partial roster.
 */
"use strict";
const { getAll } = require('./graph');
const { cached } = require('./calcache');

const GROUP = 'ff113a2c-a744-4f2e-9993-6870fe56af46';
const SUFFIX = '@gagamuller.com';
const TTL_MS = 30 * 60 * 1000;
const MAX_PAGES = 20;
const SELECT = 'id,employeeId,displayName,mail,userPrincipalName,jobTitle,department,officeLocation,usageLocation,country,city,employeeHireDate,employeeType,accountEnabled';
const BASE = `/groups/${GROUP}/transitiveMembers/microsoft.graph.user?$select=${SELECT}&$top=999`;
const EXPAND = '&$expand=manager($select=id,displayName,mail,userPrincipalName)';

let loadTimeoutMs = 15000;
const mailOf = u => String(u.mail || u.userPrincipalName || '').toLowerCase();

function person(u) {
  const mgr = u.manager || {};
  return {
    employeeId: String(u.employeeId || u.id || '').trim(),
    id: u.id || '',
    name: u.displayName || '',
    jobTitle: u.jobTitle || '',
    department: u.department || '',
    country: u.country || '',
    usageLocation: u.usageLocation || '',
    officeLocation: u.officeLocation || '',
    city: u.city || '',
    mail: mailOf(u),
    managerMail: String(mgr.mail || mgr.userPrincipalName || '').toLowerCase(),
    startDate: u.employeeHireDate ? String(u.employeeHireDate).slice(0, 10) : '',
    active: u.accountEnabled !== false
  };
}

async function load() {
  const opts = { consistencyLevel: 'eventual', max: 999 * MAX_PAGES };
  let users;
  // Some tenants refuse $expand on this endpoint; the roster is still useful without managers.
  // Only a 400 means "refused"; a 429/5xx must fail so a manager-less roster is never cached.
  try { users = await getAll(BASE + EXPAND, opts); } catch (e) {
    if (!/Graph 400/.test(String(e && e.message))) throw e;
    users = await getAll(BASE, opts);
  }
  if (!users.length) throw new Error('roster group resolved but is empty');

  // transitiveMembers returns one row per nesting path: de-dupe by id, then by mail,
  // preferring an enabled account that has a real mail, employee id and manager.
  const rank = u => (u.accountEnabled === false ? 0 : 8) + (u.mail ? 4 : 0) + (u.employeeId ? 2 : 0) + (u.manager ? 1 : 0);
  const byMail = new Map(), seenIds = new Set();
  for (const u of users) {
    if (!u) continue;
    if (u.id) { if (seenIds.has(u.id)) continue; seenIds.add(u.id); }
    const mail = mailOf(u);
    if (!mail.endsWith(SUFFIX)) continue;
    const held = byMail.get(mail);
    if (!held || rank(u) > rank(held)) byMail.set(mail, u);
  }
  const people = [...byMail.values()].map(person).filter(p => p.active);
  return { people, at: new Date().toISOString() };
}

// getAll is shared and has no timeout of its own, so bound the whole load here.
const withTimeout = p => {
  let t;
  const timer = new Promise((_, rej) => { t = setTimeout(() => rej(new Error('roster load timed out')), loadTimeoutMs); });
  return Promise.race([p, timer]).finally(() => clearTimeout(t));
};
const getRoster = context => cached('roster', TTL_MS, () => withTimeout(load()));

module.exports = { getRoster, _setLoadTimeoutMs: n => { loadTimeoutMs = n; } };
