/** GET /api/cal/roster - the staff roster, for tenant members only. */
const { requireTenantMember } = require('../shared/authorise');
const { getRoster } = require('../shared/calroster');

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  try {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=60' },
      body: await getRoster(context)
    };
  } catch (e) {
    context.log.error(`cal/roster: ${e && e.message}`);
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: { error: 'Could not load the calendar data.', retryable: true }
    };
  }
};
