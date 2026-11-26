/**
 * Tests for GET /api/calendar: the tenant-member gate runs first, only the two
 * known CSVs can be requested, and storage failures surface as a retryable 503.
 * @azure/identity and @azure/storage-blob are stubbed before the modules load.
 *
 * Run: node collector/test/calendar.js
 */
const assert = require('assert');
const Module = require('module');

let blobReads = [];
let containerUrls = [];
let storageFails = false;
let bodyOverride = null;

const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') {
    return {
      DefaultAzureCredential: function () {
        this.getToken = async () => ({ token: 'test-token', expiresOnTimestamp: Date.now() + 3600e3 });
      }
    };
  }
  if (request === '@azure/storage-blob') {
    const ContainerClient = function (url) {
      containerUrls.push(url);
      this.getBlockBlobClient = name => ({
        downloadToBuffer: async () => {
          blobReads.push(name);
          if (storageFails) throw new Error('storage down');
          return bodyOverride || Buffer.from('h1,h2\nÉamon,1\n', 'utf8');
        }
      });
    };
    return { ContainerClient, BlobServiceClient: function () {} };
  }
  return realLoad.apply(this, arguments);
};

const GetCalendar = require('../GetCalendar/index.js');
const { readCalendarFile } = require('../shared/calendarstore');

let passed = 0;
const it = async (n, f) => { await f(); passed++; console.log(`  ok  ${n}`); };

let userType = 'Member';
globalThis.fetch = async function (url) {
  if (!/\$select=userType,accountEnabled$/.test(String(url))) throw new Error('unexpected fetch to ' + url);
  return { ok: true, status: 200, text: async () => '', json: async () => ({ userType }) };
};
function reqAs(userDetails, file) {
  const p = { identityProvider: 'aad', userId: 'uid:' + userDetails, userDetails };
  return { headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify(p)).toString('base64') }, query: file === undefined ? {} : { file } };
}
async function call(who, file) {
  const c = { res: null, log: Object.assign(function () {}, { error() {}, warn() {} }) };
  await GetCalendar(c, reqAs(who, file));
  return c.res;
}

(async function () {
  console.log('\nGET /api/calendar\n');

  await it('401 for an anonymous caller, even with a bad file name', async () => {
    const c = { res: null, log: Object.assign(function () {}, { error() {}, warn() {} }) };
    await GetCalendar(c, { headers: {}, query: { file: 'nope' } });
    assert.strictEqual(c.res.status, 401);
    assert.strictEqual(blobReads.length, 0);
  });

  await it('refuses a guest before reading storage', async () => {
    userType = 'Guest';
    const res = await call('cal-guest@partner.com', 'employees');
    userType = 'Member';
    assert.strictEqual(res.status, 403);
    assert.strictEqual(blobReads.length, 0);
  });

  await it('400 for an unknown file, no storage read', async () => {
    for (const f of ['../x', 'employees.csv', '', undefined, 'other']) {
      const res = await call('cal-m1@gagamuller.com', f);
      assert.strictEqual(res.status, 400, String(f));
      assert.deepStrictEqual(res.body, { error: 'Unknown file.' });
    }
    assert.strictEqual(blobReads.length, 0);
  });

  await it('returns employees.csv as text/csv, no-store', async () => {
    const res = await call('cal-m2@gagamuller.com', 'employees');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['Content-Type'], 'text/csv; charset=utf-8');
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');
    assert.strictEqual(res.body, 'h1,h2\nÉamon,1\n');
    assert.deepStrictEqual(blobReads, ['employees.csv']);
  });

  await it('returns employeeleave.csv', async () => {
    blobReads = [];
    const res = await call('cal-m2@gagamuller.com', 'employeeleave');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(blobReads, ['employeeleave.csv']);
  });

  await it('503 retryable when storage throws', async () => {
    storageFails = true;
    const res = await call('cal-m2@gagamuller.com', 'employees');
    storageFails = false;
    assert.strictEqual(res.status, 503);
    assert.strictEqual(res.headers['Retry-After'], '5');
    assert.deepStrictEqual(res.body, { error: 'Could not load the calendar data.', retryable: true });
  });

  await it('uses the default container URL, and CALENDAR_CONTAINER_URL when set', async () => {
    delete process.env.CALENDAR_CONTAINER_URL;
    await readCalendarFile('employees');
    assert.strictEqual(containerUrls.pop(), 'https://rgitproda6c2.blob.core.windows.net/employee-calendar-data');
    process.env.CALENDAR_CONTAINER_URL = 'https://example.blob.core.windows.net/other';
    await readCalendarFile('employees');
    assert.strictEqual(containerUrls.pop(), 'https://example.blob.core.windows.net/other');
    delete process.env.CALENDAR_CONTAINER_URL;
  });

  await it('strips a leading byte-order mark', async () => {
    bodyOverride = Buffer.from('\uFEFFfullName,email\n', 'utf8');
    const text = await readCalendarFile('employees');
    bodyOverride = null;
    assert.strictEqual(text, 'fullName,email\n');
  });

  await it('the store itself refuses any other name', async () => {
    blobReads = [];
    await assert.rejects(readCalendarFile('../secret'));
    assert.strictEqual(blobReads.length, 0);
  });

  console.log(`\n${passed} passed`);
})().catch(e => { console.error(e); process.exit(1); });
