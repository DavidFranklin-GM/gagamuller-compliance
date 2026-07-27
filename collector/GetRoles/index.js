/**
 * Static Web Apps roles source.
 *
 * SWA calls this once per sign-in, and whatever roles it returns become the
 * user's `userRoles` — which is what `allowedRoles` in staticwebapp.config.json
 * actually enforces. That distinction matters: Entra app-role and group claims
 * do NOT automatically become SWA roles, so without this function the only way
 * to restrict a route is the invitation system, which is per-user and does not
 * follow joiners and leavers. Using group membership instead means access is
 * governed by the same directory process as everything else — and, usefully, is
 * itself evidence for the access control obligations this platform tracks.
 *
 * Membership is resolved server-side with the Function App's managed identity,
 * not from a token the browser could influence. The request body is supplied by
 * the platform, and only `userId` is trusted from it.
 *
 * Once `rolesSource` is configured, Microsoft makes this function unreachable
 * from external HTTP requests — so it cannot be called directly to mint roles.
 *
 * Returning `{ roles: [] }` is the safe default. Every failure path does that
 * rather than granting anything: a Graph outage should lock people out of the
 * compliance dashboard, never let the wrong people in.
 */

const { DefaultAzureCredential } = require('@azure/identity');

/* Group whose members get the `compliance` role. Defaults to the existing
   ISMS-ISO27001:2022 group so there is one place to manage this. */
const COMPLIANCE_GROUP_ID =
  process.env.COMPLIANCE_GROUP_ID || 'f83c6a06-4a3f-44a4-97f2-64155e3a17af';

const credential = new DefaultAzureCredential();
let tokenCache = { value: null, expiresAt: 0 };

async function graphToken() {
  const now = Date.now();
  if (tokenCache.value && now < tokenCache.expiresAt) return tokenCache.value;
  const t = await credential.getToken('https://graph.microsoft.com/.default');
  if (!t || !t.token) return null;
  tokenCache = { value: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
  return tokenCache.value;
}

/**
 * Transitive membership check. `checkMemberGroups` follows nested groups, so a
 * user who is a member via another group still resolves correctly — which a
 * simple /members lookup would miss.
 */
async function isMember(userId, groupId, context) {
  const token = await graphToken();
  if (!token) {
    context.log.error('GetRoles: could not acquire a Graph token');
    return false;
  }
  const r = await fetch(
    `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(userId)}/checkMemberGroups`,
    {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ groupIds: [groupId] })
    }
  );
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    context.log.error(`GetRoles: Graph ${r.status} — ${body.slice(0, 200)}`);
    return false;
  }
  const j = await r.json();
  return Array.isArray(j.value) && j.value.includes(groupId);
}

module.exports = async function (context, req) {
  const roles = [];
  try {
    const body = req.body || {};
    const userId = body.userId;

    if (!userId) {
      context.log.warn('GetRoles: no userId in payload — returning no roles');
    } else if (await isMember(userId, COMPLIANCE_GROUP_ID, context)) {
      roles.push('compliance');
      context.log(`GetRoles: granted 'compliance' to ${body.userDetails || userId}`);
    } else {
      context.log(`GetRoles: no compliance role for ${body.userDetails || userId}`);
    }
  } catch (e) {
    /* Fail closed. An error here must never widen access. */
    context.log.error(`GetRoles: ${e && e.message}`);
  }

  context.res = {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    body: { roles }
  };
};
