/**
 * GET /api/news — recent documents from the intranet home site.
 *
 * Feeds the hub's news carousel, which pairs these with the editorial entries
 * that live in the hub's own catalogue. Only the documents come from here: the
 * news items are content the hub already owns and there is no reason to make
 * the page wait on SharePoint to render them.
 *
 * Open to any authenticated caller, like /api/access. The library behind it is
 * the general-staff home site, and the answer is the same for everybody - see
 * the warning in shared/newsroom.js about which library this may point at.
 *
 * Never fails the page. If SharePoint cannot be read the body still comes back
 * 200 with an empty list and `unavailable: true`, so the carousel drops to news
 * only instead of the hero losing a panel.
 */

const { principal } = require('../shared/authorise');
const { recentDocuments } = require('../shared/newsroom');

module.exports = async function (context, req) {
  const who = principal(req);
  if (!who) {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { authenticated: false, documents: [], unavailable: true, reason: 'not signed in' }
    };
    return;
  }

  const result = await recentDocuments();

  context.res = {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      /* Ten minutes matches the module's own cache. A document appearing on the
         intranet is not something anyone is watching the second hand for. */
      'Cache-Control': 'private, max-age=300'
    },
    body: Object.assign({ authenticated: true }, result)
  };
};
