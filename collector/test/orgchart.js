/**
 * Tests for the org chart endpoints' gate: any tenant MEMBER, guests refused.
 * Graph is stubbed at fetch and @azure/identity before authorise loads (see
 * access.js for why). Every case uses a distinct sign-in name because decisions
 * are cached for five minutes.
 *
 * Run: node collector/test/orgchart.js
 */
const assert = require('assert');
const Module = require('module');

const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') {
    return {
      DefaultAzureCredential: function () {
        this.getToken = async () => { if (global.__tokenFails) throw new Error('no token'); return { token: 'test-token', expiresOnTimestamp: Date.now() + 3600e3 }; };
      }
    };
  }
  return realLoad.apply(this, arguments);
};

const { requireTenantMember } = require('../shared/authorise');

let passed = 0;
const it = async (n, f) => { await f(); passed++; console.log(`  ok  ${n}`); };

let calls = 0;
function graph(respond) {
  globalThis.fetch = async function (url) {
    calls++;
    const u = String(url);
    const m = /\/users\/([^/?]+)\?\$select=userType$/.exec(u);
    if (!m) throw new Error('unexpected fetch to ' + u);
    const r = respond(decodeURIComponent(m[1]));
    return { ok: r.status === 200, status: r.status, text: async () => '', json: async () => r.body || {} };
  };
}
function reqAs(userDetails, extra) {
  const p = Object.assign({ identityProvider: 'aad', userId: 'uid:' + userDetails, userDetails }, extra);
  return { headers: { 'x-ms-client-principal': Buffer.from(JSON.stringify(p)).toString('base64') } };
}
function ctx() {
  const c = { res: null };
  c.log = Object.assign(function () {}, { error: function () {}, warn: function () {} });
  return c;
}

(async function () {
  console.log('\ntenant-member gate\n');

  await it('401 with no principal header', async () => {
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, { headers: {} }), null);
    assert.strictEqual(c.res.status, 401);
  });

  await it('401 with a userId but no userDetails, and no Graph request', async () => {
    graph(() => { throw new Error('must not reach Graph'); });
    const before = calls;
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, reqAs('', { userId: 'abc' })), null);
    assert.strictEqual(c.res.status, 401);
    assert.strictEqual(calls, before);
  });

  await it('401 for a non-Entra sign-in, and no Graph request', async () => {
    graph(() => { throw new Error('must not reach Graph'); });
    const before = calls;
    const c = ctx();
    const guid = '11111111-2222-3333-4444-555555555555';
    assert.strictEqual(await requireTenantMember(c, reqAs(guid, { identityProvider: 'github' })), null);
    assert.strictEqual(c.res.status, 401);
    assert.strictEqual(calls, before);
  });

  await it('503 when the Graph token cannot be acquired; not cached', async () => {
    graph(() => ({ status: 200, body: { userType: 'Member' } }));
    global.__tokenFails = true;
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, reqAs('notoken@gagamuller.com')), null);
    assert.strictEqual(c.res.status, 503);
    global.__tokenFails = false;
    assert.ok(await requireTenantMember(ctx(), reqAs('notoken@gagamuller.com')));
  });

  await it('403 for a guest', async () => {
    graph(() => ({ status: 200, body: { userType: 'Guest' } }));
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, reqAs('guest@partner.com')), null);
    assert.strictEqual(c.res.status, 403);
    assert.strictEqual(c.res.body.error, 'This view is for GagaMuller staff accounts.');
    assert.strictEqual(c.res.body.retryable, false);
  });

  await it('403 when Graph has no such user', async () => {
    graph(() => ({ status: 404 }));
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, reqAs('ghost@gagamuller.com')), null);
    assert.strictEqual(c.res.status, 403);
  });

  await it('admits a member', async () => {
    graph(() => ({ status: 200, body: { userType: 'Member' } }));
    const c = ctx();
    const who = await requireTenantMember(c, reqAs('Member@gagamuller.com'));
    assert.strictEqual(who.userDetails, 'member@gagamuller.com');
    assert.strictEqual(c.res, null);
  });

  await it('503 and retryable when Graph fails; the failure is not cached', async () => {
    graph(() => ({ status: 500 }));
    const c = ctx();
    assert.strictEqual(await requireTenantMember(c, reqAs('flaky@gagamuller.com')), null);
    assert.strictEqual(c.res.status, 503);
    assert.strictEqual(c.res.headers['Retry-After'], '5');
    assert.strictEqual(c.res.body.retryable, true);
    graph(() => ({ status: 200, body: { userType: 'Member' } }));
    const c2 = ctx();
    assert.ok(await requireTenantMember(c2, reqAs('flaky@gagamuller.com')));
    assert.strictEqual(c2.res, null);
  });

  await it('second call within 5 minutes makes no Graph request', async () => {
    graph(() => ({ status: 200, body: { userType: 'Member' } }));
    await requireTenantMember(ctx(), reqAs('cached@gagamuller.com'));
    const before = calls;
    assert.ok(await requireTenantMember(ctx(), reqAs('cached@gagamuller.com')));
    assert.strictEqual(calls, before);
  });

  console.log("--- GET /api/org");
  const GetOrg = require('../GetOrg/index.js');
  const orgcache = require('../shared/orgcache');
  let usersCalls = 0, usersFail = false, gate = 'Member';
  const U = (name, mail, mgr, extra) => Object.assign({ id: name, displayName: name, mail, manager: mgr ? { mail: mgr } : null }, extra);
  const USERS = [
    U('Paddy Ryan', 'paddy@gagamuller.com', null),
    U('Ann Staff', 'ann@gagamuller.com', 'paddy@gagamuller.com'),
    U('Outsider', 'out@other.com', 'paddy@gagamuller.com'),
    U('Dexter Cottam', 'dexter@gagamuller.com', 'paddy@gagamuller.com'),
    U('Under Dexter', 'ud@gagamuller.com', 'dexter@gagamuller.com')
  ];
  function orgGraph() {
    globalThis.fetch = async function (url) {
      const u = String(url);
      if (/\/users\?\$select=id,/.test(u)) {
        usersCalls++;
        await new Promise(r => setTimeout(r, 5));
        if (usersFail) return { ok: false, status: 500, text: async () => '', json: async () => ({}) };
        return { ok: true, status: 200, text: async () => '', json: async () => ({ value: USERS }) };
      }
      if (/\$select=userType$/.test(u)) return { ok: true, status: 200, text: async () => '', json: async () => ({ userType: gate }) };
      throw new Error('unexpected fetch to ' + u);
    };
  }
  const callOrg = async who => { const c = ctx(); await GetOrg(c, reqAs(who)); return c.res; };

  await it('GetOrg refuses a guest before calling Graph for users', async () => {
    orgcache._reset(); orgGraph(); usersCalls = 0; gate = 'Guest';
    const res = await callOrg('g1@partner.com');
    assert.strictEqual(res.status, 403);
    assert.strictEqual(usersCalls, 0);
    gate = 'Member';
  });

  await it('GetOrg returns the cleaned directory', async () => {
    orgcache._reset(); orgGraph();
    const res = await callOrg('m1@gagamuller.com');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['Cache-Control'], 'no-store');
    assert.strictEqual(res.headers['Content-Type'], 'application/json');
    assert.deepStrictEqual(res.body.people.map(p => p.email).sort(), ['ann@gagamuller.com', 'paddy@gagamuller.com']);
    assert.deepStrictEqual(res.body.ceoEmails, ['paddy@gagamuller.com']);
    assert.ok(!isNaN(Date.parse(res.body.generatedAt)));
  });

  await it('two concurrent cold calls make one /users walk', async () => {
    orgcache._reset(); orgGraph(); usersCalls = 0;
    const [a, b] = await Promise.all([callOrg('m2@gagamuller.com'), callOrg('m3@gagamuller.com')]);
    assert.strictEqual(a.status, 200); assert.strictEqual(b.status, 200);
    assert.strictEqual(usersCalls, 1);
  });

  await it('a second call within 5 minutes makes no /users request', async () => {
    orgcache._reset(); orgGraph(); usersCalls = 0;
    await callOrg('m4@gagamuller.com');
    await callOrg('m4@gagamuller.com');
    assert.strictEqual(usersCalls, 1);
  });

  await it('503 retryable when the walk fails, and the next call retries', async () => {
    orgcache._reset(); orgGraph(); usersCalls = 0; usersFail = true;
    const bad = await callOrg('m5@gagamuller.com');
    assert.strictEqual(bad.status, 503);
    assert.deepStrictEqual(bad.body, { error: 'Could not load the directory.', retryable: true });
    usersFail = false;
    const good = await callOrg('m5@gagamuller.com');
    assert.strictEqual(good.status, 200);
    assert.strictEqual(usersCalls, 2);
  });

  /* Tasks 3 and 4 append their cases above this line. */
  console.log(`\n${passed} passed`);
})().catch(e => { console.error(e); process.exit(1); });
