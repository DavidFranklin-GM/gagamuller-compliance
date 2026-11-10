/**
 * GET /api/access — which restricted tiles may the caller see?
 *
 * The hub asks this to decide whether to show the Compliance & Assurance tile,
 * the SMT Feedback Portal tile and the On/Off Boarding tile. One question, one round trip: two calls to
 * answer two halves of the same page load would double the cold-start cost of
 * drawing the catalogue.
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

const { principal, inGroups, GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID,
        STANDARD_GROUP_IDS, TILE_GROUPS, FULL_VIEW_GROUP_IDS } = require('../shared/authorise');

/* Tiles the full view does not open. The IT Budget report is for three named
   people (GM-ITBudget-Users), and the Application Delivery Report, with its
   security findings, is for GM-App-Dev - not for all of IT and the leadership team. */
const PRIVATE_TILES = ['itbudget', 'appdelivery'];

/* Every id this endpoint has an opinion about, asked in one round trip. */
const EXTRA_IDS = Object.keys(TILE_GROUPS)
  .reduce(function (all, name) { return all.concat(TILE_GROUPS[name]); }, []);
const ALL_IDS = [GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID]
  .concat(FULL_VIEW_GROUP_IDS).concat(STANDARD_GROUP_IDS).concat(EXTRA_IDS)
  .filter(function (g, i, a) { return g && a.indexOf(g) === i; });

module.exports = async function (context, req) {
  const who = principal(req);
  if (!who) {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: Object.assign({ authenticated: false, compliance: false, smt: false,
                            onboarding: false, standard: false },
                          /* Named the same way whether or not anybody is signed
                             in, so the front end never sees a field appear and
                             disappear. */
                          Object.keys(TILE_GROUPS).reduce(function (o, n) { o[n] = false; return o; }, {}),
                          { fullView: false })
    };
    return;
  }

  let member;
  try {
    member = await inGroups(who.userId || who.userDetails, ALL_IDS, context);
  } catch (e) {
    /* 503, not 200 with everything false. The hub uses this to decide whether
       to show the tiles, and the portal to decide whether to tell someone they
       lack access. Answering "false" when the truth is "unknown" produces a
       confident lie - which is what a 15-second cold start was doing. */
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
      compliance: member.includes(GROUP_ID),
      smt: member.includes(SMT_GROUP_ID),
      onboarding: member.includes(ONBOARDING_GROUP_ID),
      /* Any one regional group is enough: they partition staff by country, so
         nobody is in two and everybody who works here should be in one. */
      standard: STANDARD_GROUP_IDS.some(function (g) { return member.includes(g); })
    }
  };
  /* A configured gate with no ids yet resolves to false - hidden, not shown to
     everyone - which is the safe direction for a view waiting on its group. */
  Object.keys(TILE_GROUPS).forEach(function (name) {
    context.res.body[name] = TILE_GROUPS[name].some(function (g) { return member.includes(g); });
  });

  /* IT and the leadership team see everything. Applied AFTER the individual
     gates so it cannot be undone by one of them, and `some` over a filtered
     list so an unset setting can never match. Visibility only - every app still
     decides for itself who may read its data.
     PRIVATE_TILES are the exception: named people only, so membership of IT or
     the leadership team is not enough to be offered them. */
  const fullView = FULL_VIEW_GROUP_IDS.some(function (g) { return member.includes(g); });
  context.res.body.fullView = fullView;
  if (fullView) {
    Object.keys(context.res.body).forEach(function (k) {
      if (context.res.body[k] === false && PRIVATE_TILES.indexOf(k) < 0) context.res.body[k] = true;
    });
  }
};
