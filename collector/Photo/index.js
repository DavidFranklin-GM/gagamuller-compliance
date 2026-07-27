/**
 * GET /api/photo
 *
 * Returns the SIGNED-IN USER'S OWN Microsoft 365 profile photo.
 *
 * MIGRATED FROM THE HUB'S MANAGED FUNCTIONS.
 * A static web app supports one API backend, so linking this Functions app
 * replaces the hub's managed API and this function has to come across with it.
 * That is a constraint rather than a choice - but it is also an improvement.
 *
 * The managed-functions version needed a client secret (AZURE_CLIENT_SECRET) to
 * call Graph app-only, because managed functions cannot have a managed identity.
 * Here it uses the same system-assigned identity as the collectors, so the
 * secret is gone. Two secrets in this estate previously expired unnoticed for
 * over a year; removing one from the path of a user-visible feature is worth
 * having on its own.
 *
 * Whose photo? Derived solely from the `x-ms-client-principal` header, which the
 * platform sets after authenticating the request. This function accepts NO user
 * input naming a subject, so it can only ever return the caller's own photo.
 *
 * Two credential paths, tried in order:
 *   1. DELEGATED - the user's own forwarded Graph token, if present. Least
 *      privilege: User.Read.
 *   2. MANAGED IDENTITY - app-only via DefaultAzureCredential. Requires
 *      User.Read.All or ProfilePhoto.Read.All granted to the identity. Broad
 *      permission, narrowly used: only ever for the authenticated caller.
 *
 * X-Photo-Source reports which path served the request, so the delegated path
 * can be confirmed working. It leaks no secret and no personal data.
 */

const { DefaultAzureCredential } = require('@azure/identity');

const credential = new DefaultAzureCredential();

/* A managed-identity token is a round trip to the IMDS endpoint and is valid for
   roughly an hour. Held in module scope for the life of the instance and
   refreshed 5 minutes early, so a photo load does not pay for it every time. */
let tokenCache = { value: null, expiresAt: 0 };

async function appOnlyToken() {
  const now = Date.now();
  if (tokenCache.value && now < tokenCache.expiresAt) return tokenCache.value;
  try {
    const t = await credential.getToken('https://graph.microsoft.com/.default');
    if (!t || !t.token) return null;
    tokenCache = { value: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
    return tokenCache.value;
  } catch {
    return null;
  }
}

/* The x-ms-client-principal header available to an API function does NOT include
   the `claims` array - claims are only exposed on /.auth/me. So the Entra object
   id is not available here and `userDetails` (the UPN) is the identity key.
   Microsoft Graph accepts a UPN in place of an object id.

   An earlier version read `oid` from the claims array; it was therefore always
   undefined and every request returned 204. */
function principal(req) {
  try {
    const b64 = req.headers['x-ms-client-principal'];
    if (!b64) return null;
    const p = JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));
    const userDetails = (p.userDetails || '').trim().toLowerCase();
    if (!userDetails) return null;
    return { userDetails, userId: p.userId };
  } catch {
    return null;
  }
}

module.exports = async function (context, req) {
  const cid = context.invocationId;

  const me = principal(req);
  if (!me) {
    /* Should be unreachable - the route is gated to authenticated - but fail closed. */
    context.res = {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'unauthenticated' })
    };
    return;
  }

  try {
    const forwarded = req.headers['x-ms-token-aad-access-token'];
    let url, token, source;

    if (forwarded) {
      url = 'https://graph.microsoft.com/v1.0/me/photos/96x96/$value';
      token = forwarded;
      source = 'delegated';
    } else {
      token = await appOnlyToken();
      if (!token) {
        context.log.error(`photo: could not acquire managed-identity token [${cid}]`);
        context.res = { status: 204, headers: { 'X-Photo-Source': 'managed-identity-token-failed' } };
        return;   /* degrade to initials, never error the UI */
      }
      url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(me.userDetails)}/photos/96x96/$value`;
      source = 'managed-identity';
    }

    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + token } });

    /* 404 simply means no photo is set - let the UI show initials. */
    if (r.status === 404) {
      context.res = { status: 204, headers: { 'X-Photo-Source': source } };
      return;
    }
    if (!r.ok) {
      context.log.error(`photo: graph ${r.status} via ${source} [${cid}]`);
      context.res = { status: 204, headers: { 'X-Photo-Source': source } };
      return;
    }

    const buf = Buffer.from(await r.arrayBuffer());
    context.res = {
      status: 200,
      isRaw: true,
      headers: {
        'Content-Type': r.headers.get('content-type') || 'image/jpeg',
        /* personal data: private cache only, never a shared or CDN cache */
        'Cache-Control': 'private, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
        'X-Photo-Source': source
      },
      body: buf
    };
  } catch (e) {
    context.log.error(`photo: unexpected error [${cid}]: ${e && e.message}`);
    context.res = { status: 204 };
  }
};
