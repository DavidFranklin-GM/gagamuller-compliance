/**
 * Tests for /api/cal/birthdays, /api/cal/leave and /api/cal/wfh: gate order,
 * parsing, privacy of the birth year, failure shapes and caching. Identity,
 * storage and Graph are stubbed before the routes load. All names and dates
 * are invented.
 *
 * Run: node collector/test/calendar-routes.js
 */
const assert = require('assert');
const Module = require('module');

const graphCalls = [];
const blobs = {};        // name -> text, or an Error to throw
let reads = [];
const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') {
    return { DefaultAzureCredential: function () { this.getToken = async () => ({ token: 't', expiresOnTimestamp: Date.now() + 3600e3 }); } };
  }
  if (request === '@azure/storage-blob') {
    return {
      ContainerClient: function () {
        this.getBlockBlobClient = name => ({
          downloadToBuffer: async () => {
            reads.push(name);
            await new Promise(r => setTimeout(r, 5));
            const v = blobs[name];
            if (v instanceof Error) throw v;
            return Buffer.from(v == null ? '' : v, 'utf8');
          }
        });
      }
    };
  }
  return realLoad.apply(this, arguments);
};

let groupCalls = 0;
let groupsReply = async () => ({ status: 200, body: { value: [] } });
let graphEvents = null;   // (url) => { status, body } for calendarView calls
let rosterReply = null;   // (url) => { status, body } for roster calls
let photoReply = null;    // (url) => { status, type, bytes } for photo calls
const rosterCalls = [], photoCalls = [];
globalThis.fetch = async function (url, opts) {
  if (/\/transitiveMembers\//.test(String(url))) {
    rosterCalls.push({ url: String(url), headers: opts && opts.headers });
    const g = await rosterReply(String(url));
    return { ok: g.status < 400, status: g.status, text: async () => JSON.stringify(g.body), json: async () => g.body };
  }
  if (/\/photos\/48x48\/\$value$/.test(String(url))) {
    photoCalls.push(String(url));
    const g = await photoReply(String(url));
    return { ok: g.status < 400, status: g.status, headers: { get: () => g.type || null }, arrayBuffer: async () => Buffer.from(g.bytes || '') };
  }
  if (/\/calendarView\?/.test(String(url))) {
    graphCalls.push({ url: String(url), headers: opts && opts.headers });
    const g = await Promise.race([graphEvents(String(url)), new Promise((_, rej) => opts && opts.signal && opts.signal.addEventListener('abort', () => rej(new Error('aborted'))))]);
    return { ok: g.status < 400, status: g.status, text: async () => JSON.stringify(g.body), json: async () => g.body };
  }
  if (/\/checkMemberGroups$/.test(String(url))) {
    groupCalls++;
    const g = await groupsReply();
    return { ok: g.status < 400, status: g.status, text: async () => '', json: async () => g.body };
  }
  const m = /\/users\/([^/?]+)\?\$select=userType,accountEnabled$/.exec(String(url));
  if (!m) throw new Error('unexpected fetch ' + url);
  const guest = decodeURIComponent(m[1]).startsWith('guest');
  return { ok: true, status: 200, text: async () => '', json: async () => ({ userType: guest ? 'Guest' : 'Member', accountEnabled: true }) };
};

const birthdays = require('../GetCalBirthdays/index');
const leave = require('../GetCalLeave/index');
const wfh = require('../GetCalWfh/index');
const events = require('../GetCalEvents/index');
const adminLeave = require('../GetCalAdminLeave/index');
const roster = require('../GetCalRoster/index');
const photo = require('../GetCalPhoto/index');
const calcache = require('../shared/calcache');

const reqAs = upn => ({ headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify({ identityProvider: 'aad', userId: 'uid:' + upn, userDetails: upn })).toString('base64') } });
const ctx = () => ({ res: null, log: Object.assign(function () {}, { error() {}, warn() {}, info() {} }) });
async function call(fn, who) { const c = ctx(); await fn(c, reqAs(who)); return c.res; }
const parse = r => (typeof r.body === 'string' ? JSON.parse(r.body) : r.body);
let n = 0;
const member = () => `member${++n}@example.test`;   // fresh name each time: gate decisions are cached

let passed = 0;
const it = async (name, f) => { calcache._reset(); reads = []; rosterCalls.length = 0; photoCalls.length = 0; for (const k of Object.keys(blobs)) delete blobs[k]; await f(); passed++; console.log(`  ok  ${name}`); };

(async function () {
  console.log('\ncalendar routes\n');

  await it('guest gets 403 from every route before any blob read', async () => {
    for (const fn of [birthdays, leave, wfh]) assert.strictEqual((await call(fn, 'guest-a@example.test')).status, 403);
    assert.deepStrictEqual(reads, []);
  });

  await it('birthdays: MM-DD from ISO and dd/mm/yyyy, no year anywhere, malformed rows skipped', async () => {
    blobs['employee_dob.csv'] = '﻿EmployeeId,Email,Full_Name,DateOfBirth\n' +
      'T-1,ann@example.test,Ann Test,1988-04-23\n' +
      'T-2,bob@example.test,Bob Test,07/11/1975\n' +
      'T-3,cat@example.test,Cat Test,not a date\n' +
      'T-4,dan@example.test,Dan Test,1990-13-45\n' +
      'T-5,eve@example.test,Eve Test,\n' +
      'T-6,f@example.test,F Test,32256\nT-7,g@example.test,G Test,1\nT-8,h@example.test,H Test,31/02/1990\n' +
      'T-9,i@example.test,I Test,"June 5, 1990"\nT-10,j@example.test,J Test,1990/06/05\nT-11,k@example.test,K Test,29/02/1992\n';
    const r = await call(birthdays, member());
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Cache-Control'], 'private, max-age=60');
    const b = parse(r);
    assert.deepStrictEqual(b.birthdays.map(x => [x.employeeId, x.birthday]), [['T-1', '04-23'], ['T-2', '11-07'], ['T-11', '02-29']]);
    assert.strictEqual(b.count, 3);
    assert.ok(b.birthdays.every(x => /^\d{2}-\d{2}$/.test(x.birthday)));
    assert.ok(!/(19|20)\d{2}/.test(JSON.stringify(b)), 'a year appears in the response');
  });

  await it('birthdays: blob failure is 503 retryable with Retry-After', async () => {
    blobs['employee_dob.csv'] = new Error('storage down');
    const r = await call(birthdays, member());
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.headers['Retry-After'], '5');
    assert.deepStrictEqual(parse(r), { error: 'Could not load the calendar data.', retryable: true });
  });

  await it('birthdays: second call within TTL reads nothing; a failed load is not kept', async () => {
    blobs['employee_dob.csv'] = new Error('storage down');
    assert.strictEqual((await call(birthdays, member())).status, 503);
    blobs['employee_dob.csv'] = 'employeeid,dob\nT-1,2000-01-02\n';
    assert.strictEqual((await call(birthdays, member())).status, 200);
    assert.strictEqual((await call(birthdays, member())).status, 200);
    assert.strictEqual(reads.length, 2);
  });

  await it('birthdays: concurrent cold calls share one read', async () => {
    blobs['employee_dob.csv'] = 'employeeid,dob\nT-1,2000-01-02\n';
    const rs = await Promise.all([1, 2, 3].map(() => call(birthdays, member())));
    assert.ok(rs.every(r => r.status === 200));
    assert.strictEqual(reads.length, 1);
  });

  await it('leave: drops rows ended more than 30 days before "now", sorts by start, keeps shape', async () => {
    leave._setNow(() => new Date('2026-06-30T12:00:00Z'));   // cutoff 2026-05-31
    blobs['approved_leaves.csv'] = 'EmployeeId,LeaveTypes,StartDate,EndDate,HalfDay,HalfDaySlot,TotalDays\n' +
      'T-1,Annual Leave,2026-07-10,2026-07-12,0,,3\n' +
      'T-2,Sick,2026-05-01,2026-05-30,0,,10\n' +
      'T-3,Annual Leave,2026-05-31,2026-05-31,1,am,0.5\n' +
      'T-4,Annual Leave,2026-06-01,2026-06-02,0,,2\n' +
      'T-5,Annual Leave,,,0,,\n';
    const r = await call(leave, member());
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Cache-Control'], 'private, max-age=60');
    const b = parse(r);
    assert.deepStrictEqual(b.leave.map(x => x.employeeId), ['T-3', 'T-4', 'T-1']);
    assert.deepStrictEqual(b.leave[0], { email: '', employeeId: 'T-3', name: '', type: 'Annual Leave', halfDay: true, halfDaySlot: 'AM', totalDays: 0.5, start: '2026-05-31', end: '2026-05-31' });
    assert.strictEqual(b.at, '2026-06-30T12:00:00.000Z');
    assert.strictEqual(b.count, 3);
  });

  await it('leave: blob failure is 503 retryable', async () => {
    blobs['approved_leaves.csv'] = new Error('storage down');
    const r = await call(leave, member());
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.headers['Retry-After'], '5');
  });

  await it('wfh: both lists, parsed days, inactive series dropped', async () => {
    blobs['work_from_home_series.csv'] = 'WorkFromHomeSeriesId,EmployeeId,DaysJson,EffectiveFrom,Status\n' +
      '1,T-1,"[""Mon"",""Wed""]",2026-01-05,Active\n2,T-2,"[1]",2026-01-05,Inactive\n';
    blobs['work_from_home_week_override.csv'] = 'EmployeeId,WeekStartDate,OverrideDaysJson\nT-1,2026-07-06,"[2]"\n';
    const r = await call(wfh, member());
    assert.strictEqual(r.status, 200);
    const b = parse(r);
    assert.deepStrictEqual(b.series, [{ employeeId: 'T-1', days: [1, 3], effectiveFrom: '2026-01-05', status: 'Active' }]);
    assert.deepStrictEqual(b.overrides, [{ employeeId: 'T-1', weekStart: '2026-07-06', days: [2] }]);
    assert.strictEqual(b.count, 2);
  });

  await it('wfh: one blob failing returns the other list and an empty one, 200', async () => {
    blobs['work_from_home_series.csv'] = new Error('storage down');
    blobs['work_from_home_week_override.csv'] = 'EmployeeId,WeekStartDate,OverrideDaysJson\nT-1,2026-07-06,"[2]"\n';
    const r = await call(wfh, member());
    assert.strictEqual(r.status, 200);
    const b = parse(r);
    assert.deepStrictEqual(b.series, []);
    assert.strictEqual(b.overrides.length, 1);
  });

  await it('wfh: a result built from a failed read is not cached', async () => {
    blobs['work_from_home_series.csv'] = new Error('storage down');
    blobs['work_from_home_week_override.csv'] = '';
    const a = parse(await call(wfh, member()));
    assert.deepStrictEqual(a.series, []);
    blobs['work_from_home_series.csv'] = 'EmployeeId,DaysJson\nT-1,"[1]"\n';
    assert.strictEqual(parse(await call(wfh, member())).series.length, 1);
  });

  await it('wfh: second call within TTL reads nothing', async () => {
    blobs['work_from_home_series.csv'] = 'EmployeeId,DaysJson\nT-1,"[1]"\n';
    blobs['work_from_home_week_override.csv'] = '';
    await call(wfh, member()); await call(wfh, member());
    assert.strictEqual(reads.length, 2);
  });

  const ev = (subject, s, e, x) => Object.assign({ subject, start: { dateTime: s + 'T00:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: e + 'T00:00:00.0000000', timeZone: 'UTC' }, isAllDay: true, isCancelled: false }, x);
  const NOW = () => new Date('2026-11-26T12:00:00Z');
  const mbOf = u => decodeURIComponent(/users\/([^/]+)\/calendarView/.exec(u)[1]);

  await it('events: every mailbox 403 -> 200 with holidays and mailboxState error', async () => {
    events._setNow(NOW); graphCalls.length = 0;
    graphEvents = async () => ({ status: 403, body: { error: 'denied' } });
    const r = await call(events, member());
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Cache-Control'], 'private, max-age=60');
    const b = parse(r);
    assert.strictEqual(b.mailboxState, 'error');
    assert.ok(b.holidays > 0 && b.events.length === b.holidays);
    assert.strictEqual(b.companyEvents, 0);
  });

  await it('events: error result is not cached, so a later grant shows at once', async () => {
    events._setNow(NOW);
    graphEvents = async () => ({ status: 403, body: {} });
    assert.strictEqual(parse(await call(events, member())).mailboxState, 'error');
    graphEvents = async () => ({ status: 200, body: { value: [ev('Away day', '2026-12-01', '2026-12-02')] } });
    assert.strictEqual(parse(await call(events, member())).mailboxState, 'live');
  });

  await it('events: all-day expanded per day; cancelled and timed skipped; query as live', async () => {
    events._setNow(NOW); graphCalls.length = 0;
    graphEvents = async u => ({ status: 200, body: { value: mbOf(u).startsWith('calendar-dublin') ? [
      ev('Offsite', '2026-12-01', '2026-12-04'),
      ev('Cancelled thing', '2026-12-05', '2026-12-06', { isCancelled: true }),
      ev('Timed', '2026-12-07', '2026-12-08', { isAllDay: false })] : [] } });
    const b = parse(await call(events, member()));
    assert.strictEqual(b.mailboxState, 'live');
    assert.deepStrictEqual(b.events.filter(e => e.type === 'company_event'), ['2026-12-01', '2026-12-02', '2026-12-03'].map(date => ({ type: 'company_event', region: 'IE', name: 'Offsite', date })));
    assert.strictEqual(b.companyEvents, 3);
    assert.deepStrictEqual(graphCalls.map(c => mbOf(c.url)), ['dublin', 'london', 'canada', 'helsinki', 'us'].map(x => `calendar-${x}@gagamuller.com`));
    const c = graphCalls[0];
    assert.ok(c.url.includes('startDateTime=2026-11-26T00:00:00Z&endDateTime=2031-11-26T00:00:00Z'));
    assert.ok(c.url.endsWith('&$select=subject,start,end,isAllDay,isCancelled,type&$top=100'));
    assert.strictEqual(c.headers.Prefer, 'outlook.timezone="UTC"');
    assert.ok(/^Bearer /.test(c.headers.Authorization));
  });

  await it('events: legacy {date} shape still accepted; Graph dateTime end is exclusive', async () => {
    events._setNow(NOW);
    graphEvents = async u => ({ status: 200, body: { value: mbOf(u).startsWith('calendar-dublin') ? [
      { subject: 'Xmas', start: { dateTime: '2026-12-24T00:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-12-26T00:00:00.0000000', timeZone: 'UTC' }, isAllDay: true },
      { subject: 'Old', start: { date: '2026-12-30' }, end: { date: '2026-12-31' }, isAllDay: true }] : [] } });
    const b = parse(await call(events, member()));
    assert.deepStrictEqual(b.events.filter(e => e.type === 'company_event').map(e => e.date), ['2026-12-24', '2026-12-25', '2026-12-30']);
  });

  await it('events: a mailbox that never answers times out -> error, holidays kept', async () => {
    events._setNow(NOW); events._setTimeoutMs(20);
    const keepAlive = setTimeout(() => {}, 2000); // AbortSignal.timeout is unref'd
    graphEvents = () => new Promise(() => {});
    try {
      const b = parse(await call(events, member()));
      assert.strictEqual(b.mailboxState, 'error');
      assert.ok(b.holidays > 0);
    } finally { events._setTimeoutMs(10000); clearTimeout(keepAlive); }
  });

  await it('events: nextLink is followed, capped at 20 pages', async () => {
    events._setNow(NOW);
    let pages = 0;
    graphEvents = async u => {
      if (!mbOf(u).startsWith('calendar-us')) return { status: 200, body: { value: [] } };
      pages++;
      return { status: 200, body: { value: [ev('P' + pages, '2026-12-01', '2026-12-02')], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/users/calendar-us%40gagamuller.com/calendarView?page=' + pages } };
    };
    const b = parse(await call(events, member()));
    assert.strictEqual(pages, 20);
    assert.strictEqual(b.companyEvents, 20);
  });

  await it('events: one mailbox failing keeps the others but reports error', async () => {
    events._setNow(NOW);
    graphEvents = async u => mbOf(u).startsWith('calendar-london') ? { status: 403, body: {} }
      : { status: 200, body: { value: mbOf(u).startsWith('calendar-us') ? [ev('Town hall', '2026-12-09', '2026-12-10')] : [] } };
    const b = parse(await call(events, member()));
    assert.strictEqual(b.mailboxState, 'error');
    assert.strictEqual(b.companyEvents, 1);
  });

  await it('events: guest gets 403 without touching Graph; good result cached 30 min', async () => {
    events._setNow(NOW); graphCalls.length = 0;
    graphEvents = async () => ({ status: 200, body: { value: [] } });
    assert.strictEqual((await call(events, 'guest-b@example.test')).status, 403);
    assert.strictEqual(graphCalls.length, 0);
    await call(events, member()); await call(events, member());
    assert.strictEqual(graphCalls.length, 5);
  });

  const CHART = { year: 2026, teams: ['Ops'], people: [{ name: 'Ann Test', team: 'Ops' }, { name: 'Bob Test', team: 'Ops' }], codes: { A: 'Annual', S: 'Sick' } };
  const setAdmin = (allow, groups) => { for (const [k, v] of [['CAL_ADMIN_ALLOW', allow], ['CAL_ADMIN_GROUP_IDS', groups]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } groupCalls = 0; };
  const asAdmin = async who => { const c = ctx(); await adminLeave(c, reqAs(who)); return c.res; };

  await it('admin-leave: guest gets 403 before any admin check or blob read', async () => {
    setAdmin('guest-c@example.test', 'g1'); blobs['leave-2026.json'] = JSON.stringify(CHART);
    assert.strictEqual((await asAdmin('guest-c@example.test')).status, 403);
    assert.deepStrictEqual(reads, []); assert.strictEqual(groupCalls, 0);
  });

  await it('admin-leave: allow-listed UPN in another case gets the chart, re-serialised, no-store', async () => {
    const who = member(); setAdmin(' ' + who.toUpperCase() + ' ,other@example.test');
    blobs['leave-2026.json'] = '\uFEFF' + JSON.stringify(CHART, null, 2);
    const r = await asAdmin(who);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Cache-Control'], 'no-store');
    assert.strictEqual(r.headers['Content-Type'], 'application/json');
    assert.deepStrictEqual(JSON.parse(r.body), CHART);
    assert.strictEqual(groupCalls, 0);
  });

  await it('admin-leave: default allow-list applies when the setting is unset', async () => {
    setAdmin(undefined); blobs['leave-2026.json'] = JSON.stringify(CHART);
    assert.strictEqual((await asAdmin('david.franklin@gagamuller.com')).status, 200);
  });

  await it('admin-leave: non-admin with no group setting gets 403 forbidden, no group call, no blob read', async () => {
    setAdmin('someone.else@example.test'); blobs['leave-2026.json'] = JSON.stringify(CHART);
    const r = await asAdmin(member());
    assert.strictEqual(r.status, 403);
    assert.deepStrictEqual(parse(r), { error: 'forbidden' });
    assert.strictEqual(groupCalls, 0); assert.deepStrictEqual(reads, []);
  });

  await it('admin-leave: group member gets 200; non-member gets 403 with no blob read', async () => {
    setAdmin('x@example.test', 'g1, g2'); blobs['leave-2026.json'] = JSON.stringify(CHART);
    groupsReply = async () => ({ status: 200, body: { value: ['g2'] } });
    assert.strictEqual((await asAdmin(member())).status, 200);
    reads = []; calcache._reset();
    groupsReply = async () => ({ status: 200, body: { value: [] } });
    assert.strictEqual((await asAdmin(member())).status, 403);
    assert.deepStrictEqual(reads, []);
  });

  await it('admin-leave: group check failing is 503 retryable, never 200, no blob read', async () => {
    setAdmin('x@example.test', 'g1'); blobs['leave-2026.json'] = JSON.stringify(CHART);
    groupsReply = async () => ({ status: 500, body: {} });
    const r = await asAdmin(member());
    assert.strictEqual(r.status, 503);
    assert.deepStrictEqual(parse(r), { error: 'Could not verify your access just now.', retryable: true });
    assert.strictEqual(r.headers['Retry-After'], '5');
    assert.deepStrictEqual(reads, []);
  });

  await it('admin-leave: blob failure and invalid JSON are 503; a good load is cached', async () => {
    const who = member(); setAdmin(who);
    blobs['leave-2026.json'] = new Error('storage down');
    assert.strictEqual((await asAdmin(who)).status, 503);
    blobs['leave-2026.json'] = '<html>not json';
    const bad = await asAdmin(who);
    assert.strictEqual(bad.status, 503); assert.strictEqual(bad.headers['Retry-After'], '5');
    blobs['leave-2026.json'] = JSON.stringify(CHART); reads = [];
    assert.strictEqual((await asAdmin(who)).status, 200);
    await asAdmin(who);
    assert.strictEqual(reads.length, 1);
  });

  // ---- roster and photo ----
  const gu = (id, o) => Object.assign({ id, displayName: 'P ' + id, mail: id + '@gagamuller.com', accountEnabled: true }, o);
  const callQ = async (fn, who, query) => { const c = ctx(); await fn(c, Object.assign(reqAs(who), { query })); return c.res; };

  await it('roster: guest gets 403 and Graph is not called', async () => {
    rosterReply = async () => ({ status: 200, body: { value: [] } });
    assert.strictEqual((await call(roster, 'guest-r@example.test')).status, 403);
    assert.strictEqual((await callQ(photo, 'guest-r@example.test', { id: 'u1' })).status, 403);
    assert.strictEqual(rosterCalls.length, 0);
  });

  await it('roster: maps, filters to enabled @gagamuller.com, de-dupes by mail, and sends the live query', async () => {
    rosterReply = async () => ({ status: 200, body: { value: [
      gu('u1', { employeeId: 'E1', jobTitle: 'Tester', department: 'QA', country: 'Ireland', usageLocation: 'IE', officeLocation: 'Dublin', city: 'Dublin', employeeHireDate: '2020-03-01T00:00:00Z',
                 manager: { mail: 'Boss@GagaMuller.com' } }),
      gu('u2', { mail: null, userPrincipalName: 'Upn.Only@GagaMuller.com' }),
      gu('u3', { accountEnabled: false }),
      gu('u4', { mail: 'guest@other.test' }),
      gu('u5', { mail: 'dup@gagamuller.com' }),
      gu('u5b', { mail: 'dup@gagamuller.com', employeeId: 'E5', manager: { userPrincipalName: 'm@gagamuller.com' } }),
      gu('u1')     // same id again via a second nesting path
    ] } });
    const r = await call(roster, member());
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Cache-Control'], 'private, max-age=60');
    const b = parse(r);
    assert.ok(b.at);
    assert.deepStrictEqual(b.people.map(p => p.id), ['u1', 'u2', 'u5b']);
    assert.deepStrictEqual(b.people[0], { employeeId: 'E1', id: 'u1', name: 'P u1', jobTitle: 'Tester', department: 'QA', country: 'Ireland', usageLocation: 'IE',
      officeLocation: 'Dublin', city: 'Dublin', mail: 'u1@gagamuller.com', managerMail: 'boss@gagamuller.com', startDate: '2020-03-01', active: true });
    assert.strictEqual(b.people[1].mail, 'upn.only@gagamuller.com');
    assert.strictEqual(b.people[1].employeeId, 'u2');   // falls back to the object id, as live
    assert.strictEqual(b.people[2].managerMail, 'm@gagamuller.com');
    const c = rosterCalls[0];
    assert.ok(c.url.includes('/groups/ff113a2c-a744-4f2e-9993-6870fe56af46/transitiveMembers/microsoft.graph.user?$select='));
    assert.ok(c.url.includes('$expand=manager($select=id,displayName,mail,userPrincipalName)') && c.url.includes('$top=999'));
    assert.strictEqual(c.headers.ConsistencyLevel, 'eventual');
  });

  await it('roster: $expand refused is retried without it and managerMail is empty', async () => {
    rosterReply = async url => url.includes('$expand') ? { status: 400, body: {} } : { status: 200, body: { value: [gu('u1')] } };
    const r = await call(roster, member());
    assert.strictEqual(r.status, 200);
    assert.strictEqual(parse(r).people[0].managerMail, '');
    assert.strictEqual(rosterCalls.length, 2);
    assert.ok(!rosterCalls[1].url.includes('$expand'));
  });

  await it('roster: a 429 on $expand is 503, not retried without $expand, not cached', async () => {
    rosterReply = async () => ({ status: 429, body: {} });
    assert.strictEqual((await call(roster, member())).status, 503);
    assert.strictEqual(rosterCalls.length, 1);
  });

  await it('roster: a load that never finishes is 503 after the timeout', async () => {
    require('../shared/calroster')._setLoadTimeoutMs(20);
    rosterReply = () => new Promise(() => {});
    try { assert.strictEqual((await call(roster, member())).status, 503); }
    finally { require('../shared/calroster')._setLoadTimeoutMs(15000); }
  });

  await it('roster: follows nextLink across pages', async () => {
    rosterReply = async url => url.includes('page2')
      ? { status: 200, body: { value: [gu('u2')] } }
      : { status: 200, body: { value: [gu('u1')], '@odata.nextLink': 'https://graph.microsoft.com/v1.0/page2/transitiveMembers/x' } };
    assert.deepStrictEqual(parse(await call(roster, member())).people.map(p => p.id), ['u1', 'u2']);
  });

  await it('roster: Graph failure or empty group is 503 retryable, not kept, and a good load is cached', async () => {
    rosterReply = async () => ({ status: 500, body: {} });
    const r = await call(roster, member());
    assert.strictEqual(r.status, 503); assert.strictEqual(r.headers['Retry-After'], '5');
    assert.deepStrictEqual(parse(r), { error: 'Could not load the calendar data.', retryable: true });
    rosterReply = async () => ({ status: 200, body: { value: [] } });
    assert.strictEqual((await call(roster, member())).status, 503);
    rosterReply = async () => ({ status: 200, body: { value: [gu('u1')] } });
    rosterCalls.length = 0;
    assert.strictEqual((await call(roster, member())).status, 200);
    await call(roster, member());
    assert.strictEqual(rosterCalls.length, 1);
  });

  await it('photo: id outside the roster, or missing, is 404 with no Graph photo call', async () => {
    rosterReply = async () => ({ status: 200, body: { value: [gu('u1')] } });
    photoReply = async () => ({ status: 200, bytes: 'x' });
    for (const q of [{ id: 'someone-else' }, { id: '' }, {}]) {
      const r = await callQ(photo, member(), q);
      assert.strictEqual(r.status, 404); assert.deepStrictEqual(parse(r), { error: 'Unknown person.' });
    }
    assert.deepStrictEqual(photoCalls, []);
  });

  await it('photo: roster unavailable is 503 with no photo call', async () => {
    rosterReply = async () => ({ status: 500, body: {} });
    const r = await callQ(photo, member(), { id: 'u1' });
    assert.strictEqual(r.status, 503); assert.strictEqual(r.headers['Retry-After'], '5');
    assert.deepStrictEqual(photoCalls, []);
  });

  await it('photo: success returns the image with cache and nosniff headers; Graph 404 and errors are 204', async () => {
    rosterReply = async () => ({ status: 200, body: { value: [gu('u1')] } });
    photoReply = async () => ({ status: 200, type: 'image/png', bytes: 'PNGDATA' });
    const r = await callQ(photo, member(), { id: 'u1' });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.headers['Content-Type'], 'image/png');
    assert.strictEqual(r.headers['Cache-Control'], 'private, max-age=3600');
    assert.strictEqual(r.headers['X-Content-Type-Options'], 'nosniff');
    assert.strictEqual(r.body.toString(), 'PNGDATA');
    assert.ok(photoCalls[0].endsWith('/users/u1/photos/48x48/$value'));
    photoReply = async () => ({ status: 404 });
    assert.strictEqual((await callQ(photo, member(), { id: 'u1' })).status, 204);
    photoReply = async () => ({ status: 500 });
    assert.strictEqual((await callQ(photo, member(), { id: 'u1' })).status, 204);
  });

  console.log(`\n${passed} passed\n`);
})().catch(e => { console.error(e); process.exit(1); });
