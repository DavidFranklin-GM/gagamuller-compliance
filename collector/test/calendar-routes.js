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

globalThis.fetch = async function (url) {
  const m = /\/users\/([^/?]+)\?\$select=userType,accountEnabled$/.exec(String(url));
  if (!m) throw new Error('unexpected fetch ' + url);
  const guest = decodeURIComponent(m[1]).startsWith('guest');
  return { ok: true, status: 200, text: async () => '', json: async () => ({ userType: guest ? 'Guest' : 'Member', accountEnabled: true }) };
};

const birthdays = require('../GetCalBirthdays/index');
const leave = require('../GetCalLeave/index');
const wfh = require('../GetCalWfh/index');
const calcache = require('../shared/calcache');

const reqAs = upn => ({ headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify({ identityProvider: 'aad', userId: 'uid:' + upn, userDetails: upn })).toString('base64') } });
const ctx = () => ({ res: null, log: Object.assign(function () {}, { error() {}, warn() {} }) });
async function call(fn, who) { const c = ctx(); await fn(c, reqAs(who)); return c.res; }
const parse = r => (typeof r.body === 'string' ? JSON.parse(r.body) : r.body);
let n = 0;
const member = () => `member${++n}@example.test`;   // fresh name each time: gate decisions are cached

let passed = 0;
const it = async (name, f) => { calcache._reset(); reads = []; for (const k of Object.keys(blobs)) delete blobs[k]; await f(); passed++; console.log(`  ok  ${name}`); };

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

  console.log(`\n${passed} passed\n`);
})().catch(e => { console.error(e); process.exit(1); });
