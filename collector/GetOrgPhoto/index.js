/**
 * GET /api/org/photo?id=<objectId> - one person's photo, for tenant members only.
 * Only ids in the cleaned directory are served, so the endpoint cannot be used
 * to pull photos of hidden accounts (e.g. other tenants' staff, service users).
 */
const { requireTenantMember } = require('../shared/authorise');
const { getDirectory } = require('../shared/orgcache');
const { token, BASE } = require('../shared/graph');

const json = (status, body, headers) => ({ status, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers), body });

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;

  let d;
  try {
    d = await getDirectory(context);
  } catch (e) {
    context.res = json(503, { error: 'Could not load the directory.', retryable: true }, { 'Retry-After': '5' });
    return;
  }

  const id = req.query && req.query.id;
  if (!id || !d.people.some(p => p.id === id)) {
    context.res = json(404, { error: 'Unknown person.' });
    return;
  }

  try {
    const r = await fetch(`${BASE}/users/${encodeURIComponent(id)}/photos/96x96/$value`, { headers: { Authorization: 'Bearer ' + (await token()) } });
    if (!r.ok) {
      /* 404 just means no photo; anything else degrades to initials too */
      if (r.status !== 404) context.log.error(`org photo: graph ${r.status} [${context.invocationId}]`);
      context.res = { status: 204 };
      return;
    }
    context.res = {
      status: 200,
      isRaw: true,
      headers: {
        'Content-Type': r.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff'
      },
      body: Buffer.from(await r.arrayBuffer())
    };
  } catch (e) {
    context.log.error(`org photo: unexpected error [${context.invocationId}]: ${e && e.message}`);
    context.res = { status: 204 };
  }
};
