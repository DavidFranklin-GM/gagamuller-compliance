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
const Module = require('module');

/**
 * @azure/identity is stubbed BEFORE authorise is loaded.
 *
 * Without this the test passes locally and fails in CI, for a reason worth
 * recording: DefaultAzureCredential finds the developer's `az login` and mints
 * a real Graph token, so the local run quietly exercises a live credential and
 * takes as long as the network does. A build agent has no such login, the
 * credential chain runs to its timeout, and every case fails as 503. Neither
 * behaviour is the one being tested.
 */
const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') {
    return {
      DefaultAzureCredential: function () {
        this.getToken = async () => ({ token: 'test-token', expiresOnTimestamp: Date.now() + 3600e3 });
      }
    };
  }
  return realLoad.apply(this, arguments);
};

/* TILE_GROUPS is read when the module loads - a missing setting should be a
   startup-shaped problem - so the cases below set it BEFORE the first require. */
process.env.TILE_GROUPS = 'approvalmax:aaaaaaaa-0000-0000-0000-000000000001;itreporting:;itbudget:bbbbbbbb-0000-0000-0000-00000000000b;appdelivery:cccccccc-0000-0000-0000-00000000000c';
process.env.FULL_VIEW_GROUP_IDS = 'dddddddd-0000-0000-0000-00000000000d,55555555-0000-0000-0000-000000000005';

const authorise = require('../shared/authorise');
const { GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID, STANDARD_GROUP_IDS,
        TILE_GROUPS, parseTileGroups, FULL_VIEW_GROUP_IDS, inGroups, MembershipCheckError } = authorise;
const APPROVALMAX = TILE_GROUPS.approvalmax[0];
const getAccess = require('../GetAccess/index.js');

let passed = 0;
const it = (n, f) => { const r = f(); const done = () => { passed++; console.log(`  ok  ${n}`); };
                       return r && r.then ? r.then(done) : done(); };

/* Graph itself is stubbed at fetch, which every path goes through. */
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

  await it('the three groups are different ids', () => {
    const ids = [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID];
    assert.strictEqual(new Set(ids).size, 3, 'two tiles would share a gate');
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

  await it('being in none is reported as none', async () => {
    graph(() => []);
    const c = ctx();
    await getAccess(c, reqAs('neither@gagamuller.com'));
    assert.strictEqual(c.res.body.compliance, false);
    assert.strictEqual(c.res.body.smt, false);
    assert.strictEqual(c.res.body.onboarding, false);
  });

  /* The onboarding tile guards a report that names joiners and leavers, so it
     must not be turned on by membership of one of the other two. */
  await it('onboarding is answered from its own group alone', async () => {
    graph(() => [ONBOARDING_GROUP_ID]);
    let c = ctx();
    await getAccess(c, reqAs('hr.only@gagamuller.com'));
    assert.strictEqual(c.res.body.onboarding, true);
    assert.strictEqual(c.res.body.compliance, false);
    assert.strictEqual(c.res.body.smt, false);

    graph(() => [GROUP_ID, SMT_GROUP_ID]);
    c = ctx();
    await getAccess(c, reqAs('not.hr@gagamuller.com'));
    assert.strictEqual(c.res.body.onboarding, false, 'another group granted the onboarding tile');
  });

  await it('every group is asked about in one round trip', async () => {
    let calls = 0;
    const expected = [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID].concat(STANDARD_GROUP_IDS);
    graph((who, asked) => {
      calls++;
      assert.deepStrictEqual(asked.slice().sort(), expected.slice().sort());
      /* checkMemberGroups refuses more than 20 ids. Nowhere near it today, but
         this list grows every time a country is added. */
      assert.ok(asked.length <= 20, 'checkMemberGroups takes at most 20 ids');
      return [];
    });
    const c = ctx();
    await getAccess(c, reqAs('one.call@gagamuller.com'));
    assert.strictEqual(calls, 1);
  });

  /* The everyday tiles hang off `standard`, so this decides whether an ordinary
     member of staff sees a catalogue at all. */
  await it('any one regional group makes somebody standard', async () => {
    for (const g of STANDARD_GROUP_IDS) {
      graph(() => [g]);
      const c = ctx();
      await getAccess(c, reqAs('region-' + g + '@gagamuller.com'));
      assert.strictEqual(c.res.body.standard, true, 'group ' + g + ' did not grant standard');
      assert.strictEqual(c.res.body.compliance, false);
      assert.strictEqual(c.res.body.onboarding, false);
    }
  });

  await it('somebody in no regional group is not standard', async () => {
    graph(() => []);
    const c = ctx();
    await getAccess(c, reqAs('no-region@gagamuller.com'));
    assert.strictEqual(c.res.body.standard, false);
  });

  /* A restricted group must not stand in for the everyday one, or somebody
     added to compliance would silently gain the whole catalogue. */
  await it('a restricted group alone does not make somebody standard', async () => {
    graph(() => [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID]);
    const c = ctx();
    await getAccess(c, reqAs('restricted-only@gagamuller.com'));
    assert.strictEqual(c.res.body.standard, false, 'a restricted group granted the everyday tiles');
    assert.strictEqual(c.res.body.compliance, true);
  });

  await it('the regional groups are five distinct ids, none shared with a restricted one', () => {
    assert.strictEqual(new Set(STANDARD_GROUP_IDS).size, STANDARD_GROUP_IDS.length, 'duplicate regional id');
    [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID].forEach(g => {
      assert.ok(STANDARD_GROUP_IDS.indexOf(g) < 0, 'a restricted group is also in the regional list');
    });
  });

  /* Gates declared in TILE_GROUPS, so a new view is an app setting rather than
     a release. */
  await it('a configured tile group grants its own field only', async () => {
    graph(() => [APPROVALMAX]);
    const c = ctx();
    await getAccess(c, reqAs('approvalmax-user@gagamuller.com'));
    assert.strictEqual(c.res.body.approvalmax, true);
    assert.strictEqual(c.res.body.standard, false, 'a tile group granted the everyday catalogue');
    assert.strictEqual(c.res.body.compliance, false);
  });

  /* The reason this case exists: IT Reporting is declared but its group does
     not exist yet. It must be HIDDEN in the meantime, not shown to everyone. */
  await it('a declared gate with no ids yet is false, not missing', async () => {
    graph(() => [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID].concat(STANDARD_GROUP_IDS));
    const c = ctx();
    await getAccess(c, reqAs('everything-else@gagamuller.com'));
    assert.strictEqual(c.res.body.itreporting, false, 'an empty gate let somebody through');
    assert.ok('itreporting' in c.res.body, 'the field vanished rather than being false');
    assert.strictEqual(c.res.body.standard, true);
  });

  await it('the fields are present for an anonymous caller too', async () => {
    const c = ctx();
    await getAccess(c, { headers: {} });
    Object.keys(TILE_GROUPS).forEach(n => {
      assert.strictEqual(c.res.body[n], false, n + ' missing when signed out');
    });
  });

  await it('tile group config survives the shapes people actually type', () => {
    assert.deepStrictEqual(parseTileGroups(' a : x | y ; b : z '), { a: ['x', 'y'], b: ['z'] });
    assert.deepStrictEqual(parseTileGroups(''), {});
    assert.deepStrictEqual(parseTileGroups(';;'), {});
    assert.deepStrictEqual(parseTileGroups('nogroups:'), { nogroups: [] });
  });

  /* IT and the leadership team see every tile. The point of the override is
     that nobody has to remember to add them to each new group. EVERY group in
     the list has to work on its own - one of them silently doing nothing is
     precisely the failure that would go unnoticed. */
  await it('each full-view group grants every gate on its own', async () => {
    for (const g of FULL_VIEW_GROUP_IDS) {
      graph(() => [g]);
      const c = ctx();
      await getAccess(c, reqAs('full-' + g + '@gagamuller.com'));
      assert.strictEqual(c.res.body.fullView, true, g + ' did not grant the full view');
      ['compliance', 'smt', 'onboarding', 'standard'].concat(Object.keys(TILE_GROUPS))
        .filter(k => k !== 'itbudget' && k !== 'appdelivery')
        .forEach(k => assert.strictEqual(c.res.body[k], true, g + ' did not grant ' + k));
    }
  });

  /* The IT Budget report (three named people) and the Application Delivery
     Report (GM-App-Dev) are private. IT and the leadership team see everything
     else, but not these - and each tile's own group still opens it. */
  await it('the full view does not open a private tile; its own group does', async () => {
    for (const tile of ['itbudget', 'appdelivery']) {
      for (const g of FULL_VIEW_GROUP_IDS) {
        graph(() => [g]);
        const c = ctx();
        await getAccess(c, reqAs('full-' + g + '@gagamuller.com'));
        assert.strictEqual(c.res.body[tile], false, g + ' opened the private ' + tile + ' tile');
      }
      graph(() => [TILE_GROUPS[tile][0]]);
      const c = ctx();
      await getAccess(c, reqAs(tile + '-member@gagamuller.com'));
      assert.strictEqual(c.res.body[tile], true, 'the ' + tile + ' group did not open its own tile');
    }
  });

  await it('no other group confers the full view', async () => {
    graph(() => [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID].concat(STANDARD_GROUP_IDS));
    const c = ctx();
    await getAccess(c, reqAs('not-full-view@gagamuller.com'));
    assert.strictEqual(c.res.body.fullView, false);
    /* and the gates it did not earn stay shut */
    Object.keys(TILE_GROUPS).forEach(k =>
      assert.strictEqual(c.res.body[k], false, k + ' opened without its group'));
  });

  /* The override is the one thing here that grants everything, so the case
     where its id is absent has to be certain rather than assumed. */
  await it('an unset full-view setting matches nobody', async () => {
    const path = require('path');
    const mod = path.join(__dirname, '..', 'shared', 'authorise.js');
    const keep = { f: process.env.FULL_VIEW_GROUP_IDS, a: process.env.ADMIN_GROUP_ID };
    process.env.FULL_VIEW_GROUP_IDS = '';
    delete process.env.ADMIN_GROUP_ID;
    delete require.cache[require.resolve(mod)];
    const fresh = require(mod);
    assert.deepStrictEqual(fresh.FULL_VIEW_GROUP_IDS, [],
      'clearing the setting fell back to a default - the override could not be turned off');
    process.env.FULL_VIEW_GROUP_IDS = keep.f;
    if (keep.a === undefined) delete process.env.ADMIN_GROUP_ID; else process.env.ADMIN_GROUP_ID = keep.a;
    delete require.cache[require.resolve(mod)];
    require(mod);
  });

  /* The old single-value setting is still on the Function App. It has to keep
     working until it is replaced, or the deploy takes IT's view away. */
  await it('the old ADMIN_GROUP_ID setting still works', async () => {
    const path = require('path');
    const mod = path.join(__dirname, '..', 'shared', 'authorise.js');
    const keep = process.env.FULL_VIEW_GROUP_IDS;
    delete process.env.FULL_VIEW_GROUP_IDS;
    process.env.ADMIN_GROUP_ID = 'eeeeeeee-0000-0000-0000-00000000000e';
    delete require.cache[require.resolve(mod)];
    const fresh = require(mod);
    assert.deepStrictEqual(fresh.FULL_VIEW_GROUP_IDS, ['eeeeeeee-0000-0000-0000-00000000000e']);
    process.env.FULL_VIEW_GROUP_IDS = keep;
    delete process.env.ADMIN_GROUP_ID;
    delete require.cache[require.resolve(mod)];
    require(mod);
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
    assert.strictEqual(c.res.body.onboarding, false);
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
