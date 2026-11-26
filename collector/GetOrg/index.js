/**
 * GET /api/org - the cleaned staff directory, for tenant members only.
 * The gate runs first, so a guest never causes a Graph walk.
 */
const { requireTenantMember } = require('../shared/authorise');
const { getDirectory } = require('../shared/orgcache');

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  try {
    const d = await getDirectory(context);
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { people: d.people, ceoEmails: d.ceoEmails, generatedAt: d.generatedAt }
    };
  } catch (e) {
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: { error: 'Could not load the directory.', retryable: true }
    };
  }
};
