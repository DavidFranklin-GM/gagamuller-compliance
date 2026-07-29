/**
 * GET /api/access — may the caller use the compliance portal?
 *
 * The hub asks this to decide whether to show the Compliance & Assurance tile.
 * It exists because SWA `rolesSource` does not fire with a linked backend, so
 * `userRoles` never carries anything the catalogue could filter on.
 *
 * This is a VISIBILITY decision only. Every endpoint that returns data performs
 * its own membership check, so hiding the tile is a courtesy rather than a
 * control — someone who navigated to /compliance directly would simply see an
 * access message and empty views. That separation matters: a UI that hides
 * things is not a security boundary, and treating it as one is how authorisation
 * gaps get shipped.
 *
 * Deliberately open to any authenticated caller, returning only a boolean about
 * themselves. It leaks nothing beyond "you are or are not in the group", which
 * the person already knows.
 */

const { principal, isMember } = require('../shared/authorise');

module.exports = async function (context, req) {
  const who = principal(req);
  if (!who) {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { authenticated: false, compliance: false }
    };
    return;
  }

  let allowed;
  try {
    allowed = await isMember(who.userId || who.userDetails, context);
  } catch (e) {
    /* 503, not 200 with compliance:false. The hub uses this to decide whether to
       show the tile, and the portal to decide whether to tell someone they lack
       access. Answering "false" when the truth is "unknown" produces a confident
       lie - which is what a 15-second cold start was doing. */
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: {
        error: 'Could not determine access.',
        detail: 'Temporary problem checking group membership. This is not a decision about your permissions.',
        retryable: true
      }
    };
    return;
  }

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: {
      authenticated: true,
      userDetails: who.userDetails,
      compliance: allowed
    }
  };
};
