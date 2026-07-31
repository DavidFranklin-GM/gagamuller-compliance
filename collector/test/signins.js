/**
 * Tests for sign-in log aggregation.
 *
 * The figure that matters is the failure count, because it is the one a reader
 * will quote. Counting MFA challenges as failures would inflate it several-fold
 * and make the evidence actively misleading, so that distinction is tested
 * hardest here.
 *
 * Run: node collector/test/signins.js
 */

const assert = require('assert');
const { summarise } = require('../shared/signins');

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };

const rec = (o = {}) => ({
  userPrincipalName: 'someone@gagamuller.com',
  clientAppUsed: 'Browser',
  appDisplayName: 'Office 365',
  conditionalAccessStatus: 'success',
  authenticationRequirement: 'multiFactorAuthentication',
  status: { errorCode: 0 },
  location: { countryOrRegion: 'GB' },
  ...o
});

console.log('\nsign-in aggregation\n');

it('counts a clean sign-in as a success', () => {
  const { summary } = summarise([rec(), rec()]);
  assert.strictEqual(summary.total, 2);
  assert.strictEqual(summary.success, 2);
  assert.strictEqual(summary.failure, 0);
});

it('counts an MFA challenge as an interruption, not a failure', () => {
  /* 50074 is logged when the user is asked for a second factor and is followed
     by a success. Counting it as a failure would roughly double the number. */
  const { summary } = summarise([
    rec({ status: { errorCode: 50074, failureReason: 'Strong authentication is required.' } }),
    rec()
  ]);
  assert.strictEqual(summary.interrupted, 1);
  assert.strictEqual(summary.failure, 0);
  assert.strictEqual(summary.success, 1);
});

it('counts a wrong password as a failure and names the account', () => {
  const { summary, detail } = summarise([
    rec({ userPrincipalName: 'a@gagamuller.com', status: { errorCode: 50126, failureReason: 'Invalid username or password.' } }),
    rec({ userPrincipalName: 'a@gagamuller.com', status: { errorCode: 50126, failureReason: 'Invalid username or password.' } }),
    rec({ userPrincipalName: 'b@gagamuller.com', status: { errorCode: 50126, failureReason: 'Invalid username or password.' } })
  ]);
  assert.strictEqual(summary.failure, 3);
  assert.strictEqual(summary.distinctFailingAccounts, 2);
  assert.deepStrictEqual(detail.topFailingAccounts[0], { upn: 'a@gagamuller.com', failures: 2 });
  assert.deepStrictEqual(detail.byErrorCode[0],
    { errorCode: 50126, count: 3, reason: 'Invalid username or password.' });
});

it('counts legacy authentication attempts', () => {
  const { summary } = summarise([
    rec({ clientAppUsed: 'IMAP4' }),
    rec({ clientAppUsed: 'Authenticated SMTP' }),
    rec({ clientAppUsed: 'Browser' }),
    rec({ clientAppUsed: 'Mobile Apps and Desktop clients' })
  ]);
  assert.strictEqual(summary.legacyAuthAttempts, 2);
});

it('reports risk levels hidden by licensing separately from no risk', () => {
  /* Without P2 the level comes back as "hidden". Folding that into "none"
     would report a clean week when nothing was actually looked at. */
  const { summary } = summarise([
    rec({ riskLevelDuringSignIn: 'hidden' }),
    rec({ riskLevelDuringSignIn: 'hidden' }),
    rec({ riskLevelDuringSignIn: 'none' }),
    rec({ riskLevelDuringSignIn: 'medium' })
  ]);
  assert.strictEqual(summary.riskLevelHiddenByLicensing, 2);
  assert.strictEqual(summary.riskySignIns, 1);
});

it('computes a failure rate to one decimal place', () => {
  const records = [...Array(7)].map(() => rec())
    .concat([rec({ status: { errorCode: 50126 } })]);
  const { summary } = summarise(records);
  assert.strictEqual(summary.failureRatePercent, 12.5);
});

it('handles an empty period without dividing by zero', () => {
  const { summary, detail } = summarise([], { start: 'a', end: 'b' });
  assert.strictEqual(summary.total, 0);
  assert.strictEqual(summary.failureRatePercent, 0);
  assert.deepStrictEqual(detail.topFailingAccounts, []);
  assert.deepStrictEqual(summary.window, { start: 'a', end: 'b' });
});

it('tolerates records missing status, location and client app', () => {
  /* Graph omits fields on some record types; a collector that throws on one
     malformed row loses the whole week. */
  const { summary } = summarise([{}, { status: {} }, { location: null }]);
  assert.strictEqual(summary.total, 3);
  assert.strictEqual(summary.success, 3);
});

it('keeps at most ten failing accounts and fifteen error codes', () => {
  const many = [];
  for (let i = 0; i < 30; i++) {
    many.push(rec({ userPrincipalName: `u${i}@gagamuller.com`, status: { errorCode: 50000 + i } }));
  }
  const { detail } = summarise(many);
  assert.strictEqual(detail.topFailingAccounts.length, 10);
  assert.strictEqual(detail.byErrorCode.length, 15);
});

it('groups conditional access outcomes and countries', () => {
  const { detail } = summarise([
    rec({ conditionalAccessStatus: 'success', location: { countryOrRegion: 'GB' } }),
    rec({ conditionalAccessStatus: 'notApplied', location: { countryOrRegion: 'IE' } }),
    rec({ conditionalAccessStatus: 'notApplied', location: { countryOrRegion: 'GB' } })
  ]);
  assert.strictEqual(detail.byConditionalAccessStatus.notApplied, 2);
  assert.strictEqual(detail.byCountry.GB, 2);
});

console.log(`\n${passed} passed\n`);
