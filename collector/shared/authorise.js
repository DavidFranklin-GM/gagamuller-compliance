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
    return { userId, userDetails, roles: p.userRoles || [] };
  } catch {
    return null;
  }
}

/** Transitive check, so membership via a nested group still counts. */
async function isMember(userKey, context) {
  const cached = decisions.get(userKey);
  if (cached && Date.now() < cached.expiresAt) return cached.allowed;

  let allowed = false;
  try {
    const token = await graphToken();
    if (!token) {
      context && context.log.error('authorise: no Graph token');
      return false;          /* fail closed, and do not cache a failure */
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
      return false;          /* fail closed, do not cache */
    }
    const j = await r.json();
    allowed = Array.isArray(j.value) && j.value.includes(GROUP_ID);
  } catch (e) {
    context && context.log.error(`authorise: ${e && e.message}`);
    return false;
  }

  decisions.set(userKey, { allowed, expiresAt: Date.now() + CACHE_TTL_MS });
  return allowed;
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
  if (!(await isMember(key, context))) {
    context.log(`authorise: denied ${who.userDetails || key}`);
    context.res = {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
      body: {
        error: 'You are not a member of the compliance group.',
        detail: 'Access to compliance evidence is restricted to members of the ISMS group. Contact IT if you need access.'
      }
    };
    return null;
  }
  return who;
}

module.exports = { requireCompliance, principal, isMember, GROUP_ID };
