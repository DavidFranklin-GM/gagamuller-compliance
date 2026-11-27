/**
 * GET /api/cal/photo?id=<objectId> - one roster member's photo, for tenant
 * members only. Only ids in the roster are served, so this cannot be used to
 * pull photos of accounts the calendar does not show.
 */
const { requireTenantMember } = require('../shared/authorise');
const { getRoster } = require('../shared/calroster');
const { token, BASE } = require('../shared/graph');

const json = (status, body, headers) => ({ status, headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, headers), body });

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;

  let roster;
  try {
    roster = await getRoster(context);
  } catch (e) {
    context.log.error(`cal/photo: roster: ${e && e.message}`);
    context.res = json(503, { error: 'Could not load the calendar data.', retryable: true }, { 'Retry-After': '5' });
    return;
  }

  const id = req.query && req.query.id;
  if (!id || !roster.people.some(p => p.id === id)) {
    context.res = json(404, { error: 'Unknown person.' });
    return;
  }

  try {
    const r = await fetch(`${BASE}/users/${encodeURIComponent(id)}/photos/48x48/$value`, { headers: { Authorization: 'Bearer ' + (await token()) }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) {
      // A 404 just means no photo; any other failure also degrades to initials.
      if (r.status !== 404) context.log.error(`cal/photo: graph ${r.status} [${context.invocationId}]`);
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
    context.log.error(`cal/photo: unexpected error [${context.invocationId}]: ${e && e.message}`);
    context.res = { status: 204 };
  }
};
