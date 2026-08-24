/**
 * Tests for the tile-visibility answer the hub asks for.
 *
 * This is the one endpoint whose wrong answer is silent: a tile that should be
 * there simply is not, and nobody reports a missing button. The cases that
 * matter are therefore the ones where the two groups could be confused for each
 * other, and the one where Graph could not be reached at all - which must stay
 * distinguishable from "not a member", because collapsing the two is what told
 * an ISMS member they had no access on 28 July 2026.
 *
 * Graph is stubbed at fetch, so this needs no tenant and no credential.
 *
 * Run: node collector/test/access.js
 */

const assert = require('assert');
const path = require('path');

const authorise = require('../shared/authorise');
const { GROUP_ID, SMT_GROUP_ID, inGroups, MembershipCheckError } = authorise;
const getAccess = require('../GetAccess/index.js');

let passed = 0;
const it = (n, f) => { const r = f(); const done = () => { passed++; console.log(`  ok  ${n}`); };
                       return r && r.then ? r.then(done) : done(); };

/* The identity library is only reached through graphToken; stubbing the token
   endpoint is more trouble than replacing fetch, which every path goes through
   anyway. A token is minted by @azure/identity, so that must still resolve -
   it does, because the module is a production dependency. */
function graph(groupsFor) {
  globalThis.fetch = async function (url, opt) {
    const u = String(url);
    if (/checkMemberGroups/.test(u)) {
      const who = decodeURIComponent(u.split('/users/')[1].split('/')[0]);
      const asked = JSON.parse(opt.body).groupIds;
      const got = groupsFor(who, asked);
      if (got === 'down') return { ok: false, status: 503, text: async () => 'Service Unavailable' };
      return { ok: true, status: 200, text: async () => '', json: async () => ({ value: got }) };
    }
    throw new Error('unexpected fetch to ' + u);
  };
}

function reqAs(userDetails) {
  const p = { identityProvider: 'aad', userId: 'uid:' + userDetails, userDetails };
  return { headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify(p)).toString('base64') } };
}
function ctx() {
  const c = { res: null };
  c.log = Object.assign(function () {}, { error: function () {}, warn: function () {} });
  return c;
}

/* Every case uses a distinct sign-in name: membership decisions are cached for
   five minutes, and a shared name would let one case answer the next. */
(async function () {
  console.log('\ntile visibility\n');

  await it('the two groups are different ids', () => {
    assert.notStrictEqual(GROUP_ID, SMT_GROUP_ID);
  });

  await it('a compliance member gets compliance only', async () => {
    graph(() => [GROUP_ID]);
    const c = ctx();
    await getAccess(c, reqAs('isms.only@gagamuller.com'));
    assert.strictEqual(c.res.status, 200);
    assert.strictEqual(c.res.body.compliance, true);
    assert.strictEqual(c.res.body.smt, false);
  });

  await it('an SMT member gets smt only - not compliance', async () => {
    graph(() => [SMT_GROUP_ID]);
    const c = ctx();
    await getAccess(c, reqAs('smt.only@gagamuller.com'));
    assert.strictEqual(c.res.body.compliance, false);
    assert.strictEqual(c.res.body.smt, true);
  });

  await it('being in both is reported as both', async () => {
    graph(() => [GROUP_ID, SMT_GROUP_ID]);
    const c = ctx();
    await getAccess(c, reqAs('both@gagamuller.com'));
    assert.strictEqual(c.res.body.compliance, true);
    assert.strictEqual(c.res.body.smt, true);
  });

  await it('being in neither is reported as neither', async () => {
    graph(() => []);
    const c = ctx();
    await getAccess(c, reqAs('neither@gagamuller.com'));
    assert.strictEqual(c.res.body.compliance, false);
    assert.strictEqual(c.res.body.smt, false);
  });

  await it('both groups are asked about in one round trip', async () => {
    let calls = 0;
    graph((who, asked) => {
      calls++;
      assert.deepStrictEqual(asked.slice().sort(), [GROUP_ID, SMT_GROUP_ID].sort());
      return [];
    });
    const c = ctx();
    await getAccess(c, reqAs('one.call@gagamuller.com'));
    assert.strictEqual(calls, 1);
  });

  await it('an unreachable directory is 503, not a denial', async () => {
    graph(() => 'down');
    const c = ctx();
    await getAccess(c, reqAs('graph.down@gagamuller.com'));
    assert.strictEqual(c.res.status, 503);
    assert.strictEqual(c.res.body.retryable, true);
    assert.strictEqual(c.res.body.compliance, undefined);
  });

  await it('a failure is not cached, so the next attempt can succeed', async () => {
    graph(() => 'down');
    let c = ctx();
    await getAccess(c, reqAs('recovers@gagamuller.com'));
    assert.strictEqual(c.res.status, 503);

    graph(() => [SMT_GROUP_ID]);
    c = ctx();
    await getAccess(c, reqAs('recovers@gagamuller.com'));
    assert.strictEqual(c.res.status, 200);
    assert.strictEqual(c.res.body.smt, true);
  });

  await it('an anonymous caller is answered, not refused', async () => {
    const c = ctx();
    await getAccess(c, { headers: {} });
    assert.strictEqual(c.res.status, 200);
    assert.strictEqual(c.res.body.authenticated, false);
    assert.strictEqual(c.res.body.compliance, false);
    assert.strictEqual(c.res.body.smt, false);
  });

  /* The cache is keyed by the set of groups asked about. If it were keyed by
     person alone, an answer about one group would be served as an answer about
     another - which is how a tile appears for someone who should not see it. */
  await it('the cache does not answer across different group sets', async () => {
    graph(() => [SMT_GROUP_ID]);
    const first = await inGroups('cachekey@gagamuller.com', [SMT_GROUP_ID], ctx());
    assert.deepStrictEqual(first, [SMT_GROUP_ID]);

    graph(() => []);
    const second = await inGroups('cachekey@gagamuller.com', [GROUP_ID], ctx());
    assert.deepStrictEqual(second, [], 'the SMT answer was reused for the compliance group');
  });

  await it('asking about no groups asks Graph nothing', async () => {
    graph(() => { throw new Error('should not have been called'); });
    assert.deepStrictEqual(await inGroups('nobody@gagamuller.com', [], ctx()), []);
  });

  await it('inGroups throws rather than returning empty when it cannot tell', async () => {
    graph(() => 'down');
    await assert.rejects(() => inGroups('throws@gagamuller.com', [GROUP_ID], ctx()),
                         e => e instanceof MembershipCheckError);
  });

  console.log(`\n  ${passed} passed\n`);
})().catch(e => { console.error('\n  FAILED:', e && e.message, '\n'); process.exit(1); });
