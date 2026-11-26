/**
 * Authorisation: is this caller a member of the compliance group?
 *
 * WHY THIS EXISTS RATHER THAN allowedRoles
 * The first design gated /compliance and /api/* at the edge using a SWA
 * `rolesSource` function. It does not work here: with a linked backend the
 * roles function is never invoked at sign-in - verified in Application Insights,
 * zero invocations across repeated sign-outs - so `userRoles` never contains
 * anything beyond anonymous and authenticated, and /.auth/me returns no claims
 * array to fall back on either.
 *
 * Rather than keep chasing a preview feature, authorisation moved here. This is
 * the better place for it regardless: routing rules describe which URLs are
 * reachable, whereas this decides who may read the data. Anything that bypassed
 * the routing layer would previously have bypassed authorisation entirely; now
 * every endpoint checks for itself.
 *
 * The check is against Entra group membership, resolved server-side with the
 * managed identity, so it follows joiners and leavers through the same directory
 * process as everything else - and cannot be influenced by the browser.
 */

const { DefaultAzureCredential } = require('@azure/identity');

const GROUP_ID = process.env.COMPLIANCE_GROUP_ID || 'f83c6a06-4a3f-44a4-97f2-64155e3a17af';

/* The SMT test group, whose members see the Feedback Portal tile on the hub. */
const SMT_GROUP_ID = process.env.SMT_GROUP_ID || '6e40d69a-7f24-421d-860c-68e45c5a43b5';

/* HR and IT, who see the On/Off Boarding tile. That report names joiners and
   leavers with their dates, so the tile follows the same group that guards the
   app itself - a tile linking somewhere you will be refused is worse than no
   tile. */
const ONBOARDING_GROUP_ID = process.env.ONBOARDING_GROUP_ID || '342ab58a-1967-4842-be60-cfe18124cd65';

/* The regional staff groups. Membership of ANY of them is what makes somebody
   an ordinary member of staff for the catalogue's purposes, and that is what
   the everyday tiles are gated on. Functional groups stay out of this list:
   Finance gets the everyday apps by also being in a regional group, and a
   functional group here would grant them a second way and hide the day the
   regional one stopped working.

   A LIST, and configurable, because these are dynamic groups keyed on
   user.country and the countries change. There is no group for Pakistan today
   and five staff there sit outside all five, so adding the sixth has to be an
   app setting rather than a release.
   Order does not matter; any one of them is enough. */
const STANDARD_GROUP_IDS = (process.env.STANDARD_GROUP_IDS ||
  [
    'e9116335-9add-4c25-84be-f4d58ba88ab7', /* GM-IRE-DUSERS */
    '888a2865-d002-473f-b273-5e2832d9c40d', /* GM-FIN-DUSERS */
    'a356e1fd-cf01-460d-809c-e4622ac732f5', /* GM-UK-DUSERS  */
    'f10629da-211c-4ad3-afb7-3bb377cecd4c', /* GM-US-DUSERS  */
    '959be596-2017-45cb-b028-e9c594893125'  /* GM-CAN-DUSERS */
  ].join(',')).split(',').map(function (s) { return s.trim(); }).filter(Boolean);

/**
 * The groups that see every tile: IT administrators and senior leadership.
 *
 * A deliberate override rather than membership of every group: keeping these
 * people in each group as it is created is the sort of housekeeping that gets
 * missed, and it would also put them in groups that mean something else -
 * being in GM-Portal-SMT should mean you are an SMT tester, not that you
 * administer the estate or sit on the leadership team.
 *
 * A LIST, because it is already two groups with different reasons for being
 * there: GM-IT-Admin administers the estate, GM-SLT-Users simply needs to see
 * all of it. Calling the answer `admin` for both would have been wrong.
 *
 * It is an override on VISIBILITY only. Every app still enforces its own
 * authorisation: the tile appears, and the app decides. Nothing here grants
 * anybody data.
 *
 * NO DEFAULT, unlike the gates above, and the difference is functional rather
 * than stylistic. With a default in the source, clearing the setting falls
 * straight back to it - so the one switch that grants everything could not be
 * turned off without a release. Unset means nobody, which is the state this
 * should fail to. A test asserts it, because that is not obvious from reading
 * the line. The ids live in the app settings beside the other groups.
 *
 * ADMIN_GROUP_ID is still read as a fallback so the setting that is already on
 * the Function App keeps working until FULL_VIEW_GROUP_IDS replaces it.
 */
const FULL_VIEW_GROUP_IDS = (process.env.FULL_VIEW_GROUP_IDS || process.env.ADMIN_GROUP_ID || '')
  .split(',').map(function (x) { return x.trim(); }).filter(Boolean);

/**
 * Extra gates, as configuration rather than code.
 *
 * Every tile added to the hub so far has meant editing this file, GetAccess and
 * the front end. The first two are the ones that keep catching people out, and
 * there are more views coming: ApprovalMax and IT Reporting now, others after.
 * So further gates are declared in one app setting instead:
 *
 *   TILE_GROUPS="approvalmax:<id>|<id>;itreporting:<id>"
 *
 * Names become response fields, so the hub gates a tile with
 * requiresGroup: "approvalmax" and nothing here changes. A name with NO ids is
 * legal and means nobody - which is the honest state for a view whose group has
 * not been created yet, and it hides the tile rather than showing it to all.
 *
 * The three original gates keep their own settings; they predate this and
 * changing them buys nothing.
 */
function parseTileGroups(raw) {
  const out = {};
  String(raw || '').split(';').forEach(function (entry) {
    const bits = entry.split(':');
    const name = (bits[0] || '').trim();
    if (!name) return;
    /* Pipe-separated, because the semicolon and comma are already spoken for
       and a nested comma is where this kind of config usually goes wrong. */
    out[name] = (bits.slice(1).join(':') || '')
      .split('|').map(function (x) { return x.trim(); }).filter(Boolean);
  });
  return out;
}
const TILE_GROUPS = parseTileGroups(process.env.TILE_GROUPS);

/* Separate from `decisions` because it is keyed by the set of groups asked
   about, not by the person alone. */
const groupDecisions = new Map();
const CACHE_TTL_MS = 5 * 60 * 1000;

const credential = new DefaultAzureCredential();
let tokenCache = { value: null, expiresAt: 0 };

/* Membership rarely changes and Graph is a network hop on every request, so
   decisions are cached briefly per user. Five minutes bounds how long a removal
   takes to take effect, which is a reasonable trade for a read-only dashboard.
   Deliberately short - an access decision that is stale for an hour is the kind
   of thing that turns up in an access review as a finding. */
const decisions = new Map();

async function graphToken() {
  const now = Date.now();
  if (tokenCache.value && now < tokenCache.expiresAt) return tokenCache.value;
  const t = await credential.getToken('https://graph.microsoft.com/.default');
  if (!t || !t.token) return null;
  tokenCache = { value: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
  return tokenCache.value;
}

/**
 * Identify the caller from the platform-set principal.
 *
 * Trustworthy because the Function App is reachable only through the static web
 * app: linking created an `azureStaticWebApps` identity provider that rejects
 * direct calls, verified by 401 on every endpoint from outside. Note the header
 * carries userId and userDetails but NOT a claims array.
 */
function principal(req) {
  const b64 = req.headers['x-ms-client-principal'];
  if (!b64) return null;
  try {
    const p = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const userId = (p.userId || '').trim();
    const userDetails = (p.userDetails || '').trim().toLowerCase();
    if (!userId && !userDetails) return null;
    return { userId, userDetails, roles: p.userRoles || [], identityProvider: p.identityProvider };
  } catch {
    return null;
  }
}

/**
 * Raised when membership could not be determined - no token, Graph unreachable,
 * Graph error. Distinct from a determined `false`, because the two must not be
 * reported to a caller the same way.
 *
 * A cold start on this consumption plan has been observed at 15 seconds, long
 * enough for the browser to abort. Collapsing that into "not a member" told a
 * genuine ISMS member they were unauthorised. Access is still refused either
 * way - this only changes what the caller is told, and whether retrying is
 * worth their time.
 */
class MembershipCheckError extends Error {
  constructor(reason) {
    super(reason);
    this.name = 'MembershipCheckError';
  }
}

/**
 * Transitive check, so membership via a nested group still counts.
 *
 * Returns true/false when the answer is known. Throws MembershipCheckError when
 * it could not be established - never returns false to mean "could not check".
 * Failures are deliberately not cached, so an outage cannot pin a denial for
 * the cache lifetime.
 */
async function isMember(userKey, context) {
  const cached = decisions.get(userKey);
  if (cached && Date.now() < cached.expiresAt) return cached.allowed;

  let allowed = false;
  try {
    const token = await graphToken();
    if (!token) {
      context && context.log.error('authorise: no Graph token');
      throw new MembershipCheckError('no Graph token');
    }
    const r = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userKey)}/checkMemberGroups`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupIds: [GROUP_ID] })
      }
    );
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      context && context.log.error(`authorise: Graph ${r.status} - ${body.slice(0, 200)}`);
      throw new MembershipCheckError(`Graph returned ${r.status}`);
    }
    const j = await r.json();
    allowed = Array.isArray(j.value) && j.value.includes(GROUP_ID);
  } catch (e) {
    if (e instanceof MembershipCheckError) throw e;
    context && context.log.error(`authorise: ${e && e.message}`);
    throw new MembershipCheckError(e && e.message);
  }

  decisions.set(userKey, { allowed, expiresAt: Date.now() + CACHE_TTL_MS });
  return allowed;
}

/**
 * Which of `groupIds` is this person in? Same transitive check as isMember,
 * asked about several groups in one round trip.
 *
 * Added for the hub's catalogue, which now decides two tiles rather than one:
 * Compliance & Assurance, and the SMT Feedback Portal. Asking twice would be
 * two Graph calls on the same page load to answer one question.
 *
 * Same contract as isMember - throws rather than returning an empty list when
 * the answer could not be established, and never caches a failure.
 */
async function inGroups(userKey, groupIds, context) {
  const wanted = (groupIds || []).filter(Boolean);
  if (!wanted.length) return [];

  /* Keyed by the set asked about: a cached answer for one group must not be
     read as an answer about another. */
  const key = userKey + '|' + wanted.slice().sort().join(',');
  const cached = groupDecisions.get(key);
  if (cached && Date.now() < cached.expiresAt) return cached.value;

  let value;
  try {
    const token = await graphToken();
    if (!token) {
      context && context.log.error('authorise: no Graph token');
      throw new MembershipCheckError('no Graph token');
    }
    const r = await fetch(
      `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userKey)}/checkMemberGroups`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ groupIds: wanted })
      }
    );
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      context && context.log.error(`authorise: Graph ${r.status} - ${body.slice(0, 200)}`);
      throw new MembershipCheckError(`Graph returned ${r.status}`);
    }
    const j = await r.json();
    value = Array.isArray(j.value) ? j.value : [];
  } catch (e) {
    if (e instanceof MembershipCheckError) throw e;
    context && context.log.error(`authorise: ${e && e.message}`);
    throw new MembershipCheckError(e && e.message);
  }

  groupDecisions.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
  return value;
}

/**
 * Gate an HTTP function. Returns the principal when allowed, or null after
 * having already written the response.
 *
 *   const who = await requireCompliance(context, req);
 *   if (!who) return;
 */
async function requireCompliance(context, req) {
  const who = principal(req);
  if (!who) {
    context.res = {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
      body: { error: 'Authentication required.' }
    };
    return null;
  }

  const key = who.userId || who.userDetails;

  let allowed;
  try {
    allowed = await isMember(key, context);
  } catch (e) {
    /* Access is still refused - but 503 says "ask again", where 403 says "you
       are not allowed". Only the second is a claim about the person. */
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '5' },
      body: {
        error: 'Could not verify your access just now.',
        detail: 'This is a temporary problem checking group membership, not a decision about your permissions. Try again in a moment.',
        retryable: true
      }
    };
    return null;
  }

  if (!allowed) {
    context.log(`authorise: denied ${who.userDetails || key}`);
    context.res = {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
      body: {
        error: 'You are not a member of the compliance group.',
        detail: 'Access to compliance evidence is restricted to members of the ISMS group. Contact IT if you need access.',
        retryable: false
      }
    };
    return null;
  }
  return who;
}

/* Separate from `decisions`: that one answers "in the compliance group", this
   one answers "is a tenant member rather than a guest". Keyed by userDetails. */
const memberDecisions = new Map();

/**
 * Gate for views open to every tenant MEMBER (the org chart). Guests are refused.
 * Same contract as requireCompliance: the principal when allowed, else null with
 * context.res already written. Only definitive answers are cached (member, not
 * member, Graph 404); a failure is never cached.
 */
async function requireTenantMember(context, req) {
  const who = principal(req);
  /* Entra sign-ins only, and a UPN is required: Graph /users/{x} also resolves
     object ids, and an empty key would hit the users LIST endpoint. */
  if (!who || who.identityProvider !== 'aad' || !who.userDetails) {
    context.res = {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Authentication required.' }
    };
    return null;
  }

  const key = who.userDetails;
  let isStaff;
  const cached = memberDecisions.get(key);
  if (cached && Date.now() < cached.expiresAt) {
    isStaff = cached.isStaff;
  } else {
    try {
      const token = await graphToken();
      if (!token) throw new MembershipCheckError('no Graph token');
      const r = await fetch(
        `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(key)}?$select=userType,accountEnabled`,
        { headers: { Authorization: 'Bearer ' + token } }
      );
      if (r.status === 404) {
        isStaff = false;
      } else if (!r.ok) {
        const body = await r.text().catch(() => '');
        context.log.error(`authorise: Graph ${r.status} - ${body.slice(0, 200)}`);
        throw new MembershipCheckError(`Graph returned ${r.status}`);
      } else {
        const u = await r.json();
        /* A disabled account keeps userType Member, so a leaver's live session must be refused here. */
        isStaff = u.userType === 'Member' && u.accountEnabled !== false;
      }
      memberDecisions.set(key, { isStaff, expiresAt: Date.now() + CACHE_TTL_MS });
    } catch (e) {
      context.log.error(`authorise: ${e && e.message}`);
      context.res = {
        status: 503,
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
        body: {
          error: 'Could not verify your access just now.',
          detail: 'This is a temporary problem checking your account, not a decision about your permissions. Try again in a moment.',
          retryable: true
        }
      };
      return null;
    }
  }

  if (!isStaff) {
    context.log(`authorise: tenant-member denied ${key}`);
    context.res = {
      status: 403,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'This view is for GagaMuller staff accounts.', retryable: false }
    };
    return null;
  }
  return who;
}

module.exports = { requireCompliance, requireTenantMember, principal, isMember, inGroups, MembershipCheckError,
                   GROUP_ID, SMT_GROUP_ID, ONBOARDING_GROUP_ID, STANDARD_GROUP_IDS,
                   TILE_GROUPS, parseTileGroups, FULL_VIEW_GROUP_IDS };
