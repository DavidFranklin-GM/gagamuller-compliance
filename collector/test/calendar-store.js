/**
 * Tests for the calendar blob reader and CSV helpers. Storage is stubbed.
 * Run: node collector/test/calendar-store.js
 */
const assert = require('assert');
const Module = require('module');

let stored = Buffer.from('');
let fail = null;
const asked = [];
const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') return { DefaultAzureCredential: function () {} };
  if (request === '@azure/storage-blob') {
    return {
      ContainerClient: function (url) {
        this.getBlockBlobClient = (n) => ({
          downloadToBuffer: async () => { asked.push([url, n]); if (fail) throw fail; return stored; },
        });
      },
    };
  }
  return realLoad.apply(this, arguments);
};

const { CAL_BLOBS, readCalBlob } = require('../shared/calblob');
const { parseCsv, pick } = require('../shared/calcsv');

let passed = 0;
const it = async (n, f) => { await f(); passed++; console.log(`  ok  ${n}`); };

(async () => {
  await it('allow-list is the five files and frozen', () => {
    assert.deepStrictEqual([...CAL_BLOBS], ['employee_dob.csv', 'approved_leaves.csv', 'work_from_home_series.csv', 'work_from_home_week_override.csv', 'leave-2026.json']);
    assert.ok(Object.isFrozen(CAL_BLOBS));
  });
  await it('refuses names outside the allow-list without touching storage', async () => {
    for (const n of ['../x', 'employees.csv', undefined]) await assert.rejects(readCalBlob(n), /not allowed/);
    assert.strictEqual(asked.length, 0);
  });
  await it('reads an allowed blob from the default container and strips a BOM', async () => {
    stored = Buffer.from('\uFEFFname,dob\nAnn,01-02\n', 'utf8');
    assert.strictEqual(await readCalBlob('employee_dob.csv'), 'name,dob\nAnn,01-02\n');
    assert.deepStrictEqual(asked[0], ['https://rgitproda6c2.blob.core.windows.net/employee-calendar-data', 'employee_dob.csv']);
  });
  await it('storage failure propagates', async () => {
    fail = new Error('403');
    await assert.rejects(readCalBlob('leave-2026.json'), /403/);
    fail = null;
  });
  await it('parseCsv: lower-cased trimmed headers, quotes, escaped quotes, CRLF, blank lines', () => {
    const rows = parseCsv(' Name , Note \r\n"Doe, Jo","say ""hi"""\r\n\r\nAnn,plain');
    assert.deepStrictEqual(rows, [{ name: 'Doe, Jo', note: 'say "hi"' }, { name: 'Ann', note: 'plain' }]);
    assert.deepStrictEqual(parseCsv('a,b\n1,2\n'), [{ a: '1', b: '2' }]);
    assert.deepStrictEqual(parseCsv(''), []);
  });
  await it('pick returns the first non-empty alias in alias order', () => {
    const row = { email: '', mail: 'a@x', upn: 'b@x' };
    assert.strictEqual(pick(row, ['email', 'mail', 'upn']), 'a@x');
    assert.strictEqual(pick(row, ['upn', 'mail']), 'b@x');
    assert.strictEqual(pick(row, ['nope']), '');
  });
  console.log(`${passed} passed`);
})().catch((e) => { console.error(e); process.exit(1); });
