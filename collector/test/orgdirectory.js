/**
 * Tests for the server-side org directory cleaning.
 *
 * The chart silently shows whoever survives this step, so the cases that matter
 * are the ones where junk accounts or Uconia staff could leak onto it.
 *
 * Run: node collector/test/orgdirectory.js
 */

const assert = require('assert');
const { cleanDirectory, mapUser } = require('../shared/orgdirectory');

const p = (name, mgrEmail, extra) => {
  const email = name.toLowerCase().replace(/[^a-z]+/g, '.') + '@gagamuller.com';
  return Object.assign({ id: email, name, email, role: 'x', dept: 'd', office: 'o', mgrEmail: mgrEmail || '' }, extra);
};
const emails = r => r.people.map(x => x.email);

function test(name, fn) { fn(); console.log('ok - ' + name); }

test('keeps only gagamuller.com mail', () => {
  const paddy = p('Paddy Ryan');
  const r = cleanDirectory([paddy, p('Ann', paddy.email), { ...p('Other', paddy.email), email: 'x@other.com' }]);
  assert(!emails(r).includes('x@other.com'));
  assert.strictEqual(r.people.length, 2);
});

test('picks the real Paddy Ryan', () => {
  const real = p('Paddy Ryan');
  const fake = { ...p('Paddy Ryan (test)'), email: 'paddy.test@gagamuller.com' };
  const reports = ['A', 'B', 'C'].map(n => p(n, real.email));
  const r = cleanDirectory([fake, real, ...reports]);
  assert.deepStrictEqual(r.ceoEmails, [real.email]);
  assert(!emails(r).includes(fake.email));
});

test('hides Thomas Gillen while SHOW_THOMAS_GILLEN is false', () => {
  const paddy = p('Paddy Ryan');
  const thomas = p('Thomas Gillen');
  const r = cleanDirectory([paddy, thomas, p('Ann', paddy.email)]);
  assert(!emails(r).includes(thomas.email));
  assert(!r.ceoEmails.includes(thomas.email));
});

test('drops managerless non-CEOs', () => {
  const paddy = p('Paddy Ryan');
  const r = cleanDirectory([paddy, p('365 Admin'), p('Ann', paddy.email)]);
  assert(!r.people.some(x => x.name === '365 Admin'));
});

test('hides a Uconia lead and their whole subtree', () => {
  const paddy = p('Paddy Ryan');
  const mgr = p('Mary', paddy.email);
  const jason = p('Jason Carey', mgr.email);
  const rep = p('Rep One', jason.email);
  const rep2 = p('Rep Two', rep.email);
  const r = cleanDirectory([paddy, mgr, jason, rep, rep2]);
  assert.deepStrictEqual(emails(r).sort(), [paddy.email, mgr.email].sort());
});

test('normalises curly quotes', () => {
  const paddy = p('Paddy Ryan');
  const shane = { ...p('Shane O\u2019Donnell', paddy.email), email: 'shane@gagamuller.com' };
  assert(!emails(cleanDirectory([paddy, shane])).includes(shane.email));
});

test('survives a manager cycle', () => {
  const paddy = p('Paddy Ryan');
  const a = { ...p('Aa', 'bb@gagamuller.com'), email: 'aa@gagamuller.com' };
  const b = { ...p('Bb', 'aa@gagamuller.com'), email: 'bb@gagamuller.com' };
  assert.deepStrictEqual(emails(cleanDirectory([paddy, a, b])).sort(), ['aa@gagamuller.com', 'bb@gagamuller.com', paddy.email].sort());
});

test('mapUser lower-cases emails and flattens extension attributes', () => {
  const m = mapUser({ id: '1', displayName: 'A', mail: 'A@GagaMuller.com', manager: { mail: 'M@x.com' },
    onPremisesExtensionAttributes: { extensionAttribute1: 'L3', extensionAttribute2: 'D@X.com' } });
  assert.strictEqual(m.email, 'a@gagamuller.com');
  assert.strictEqual(m.mgrEmail, 'm@x.com');
  assert.strictEqual(m.level, 'L3');
  assert.strictEqual(m.dottedEmail, 'd@x.com');
});
