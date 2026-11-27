/**
 * GET /api/cal/admin-leave - everyone's leave codes, including sickness, for
 * named admins only. Order is gate, then admin decision, then blob: a
 * non-admin never causes a storage read.
 */
const { requireTenantMember, inGroups } = require('../shared/authorise');
const { readCalBlob } = require('../shared/calblob');
const { cached } = require('../shared/calcache');

const TTL_MS = 5 * 60 * 1000;
const DEFAULT_ALLOW = 'mateusz.przechadzki@gagamuller.com,timmy.falvey@gagamuller.com,david.franklin@gagamuller.com';

const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean);
const json = (status, body, extra) => ({
  status,
  headers: Object.assign({ 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, extra),
  body: JSON.stringify(body)
});
const unavailable = (status, error) => json(status, { error, retryable: true }, { 'Retry-After': '5' });

// Parsed and re-serialised so a corrupt blob becomes a 503 rather than garbage in a 200.
const load = async () => JSON.parse(await readCalBlob('leave-2026.json'));

module.exports = async function (context, req) {
  const who = await requireTenantMember(context, req);
  if (!who) return;

  // Settings are read per request so they can change without a restart.
  const upn = String(who.userDetails).toLowerCase();
  // CAL_ADMIN_ALLOW='' (empty) falls back to the three default names; ',' is the way to name nobody.
  let admin = list(process.env.CAL_ADMIN_ALLOW || DEFAULT_ALLOW).map(s => s.toLowerCase()).includes(upn);
  if (!admin) {
    const ids = list(process.env.CAL_ADMIN_GROUP_IDS);
    if (ids.length) {
      try {
        admin = (await inGroups(who.userDetails, ids, context)).length > 0;
      } catch (e) {
        context.log.error(`cal/admin-leave: group check failed: ${e && e.message}`);
        context.res = unavailable(503, 'Could not verify your access just now.');
        return;
      }
    }
  }
  if (!admin) { context.res = json(403, { error: 'forbidden' }); return; }

  try {
    context.res = json(200, await cached('admin-leave', TTL_MS, load));
  } catch (e) {
    context.log.error(`cal/admin-leave: ${e && e.message}`);
    context.res = unavailable(503, 'Could not load the calendar data.');
  }
};
