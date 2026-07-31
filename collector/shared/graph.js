/**
 * Microsoft Graph access using the Function App's system-assigned managed
 * identity.
 *
 * There is deliberately no client secret anywhere in this application. Azure
 * issues and rotates the identity's tokens; nothing needs storing, and nothing
 * can expire and silently break collection at 2am - a failure mode this estate
 * has already experienced (two expired secrets sat unnoticed on an existing app
 * registration for over a year).
 *
 * The identity needs these Graph APPLICATION permissions, granted once via
 * admin consent (see infra/grant-graph-permissions.ps1):
 *
 *   Directory.Read.All                    users, groups, directory roles
 *   Policy.Read.All                       Conditional Access policies
 *   DeviceManagementManagedDevices.Read.All   Intune device compliance
 *   AuditLog.Read.All                     sign-in logs
 *   Reports.Read.All                      authentication method registration
 *   Application.Read.All                  app registration credential expiry
 *   IdentityRiskyUser.Read.All            users flagged at risk (needs Entra ID P2)
 *   IdentityRiskEvent.Read.All            risk detections (needs Entra ID P2)
 *
 * Every one is READ-ONLY. The collector cannot modify the tenant.
 */

const { DefaultAzureCredential } = require("@azure/identity");

const SCOPE = "https://graph.microsoft.com/.default";
const BASE = "https://graph.microsoft.com/v1.0";

const credential = new DefaultAzureCredential();
let cached = { token: null, expiresAt: 0 };

async function token() {
  const now = Date.now();
  if (cached.token && now < cached.expiresAt) return cached.token;
  const t = await credential.getToken(SCOPE);
  if (!t || !t.token) throw new Error("managed identity returned no Graph token");
  /* refresh 5 minutes early */
  cached = { token: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
  return cached.token;
}

/**
 * GET a Graph resource, following @odata.nextLink so we get the full set rather
 * than the first page - an incomplete user list is worse than none, because it
 * looks complete to an auditor.
 *
 * @param {string} path   e.g. "/users?$select=id,displayName"
 * @param {object} opts   { max } safety cap on total records
 */
async function getAll(path, opts = {}) {
  const max = opts.max || 50000;
  const headers = { Authorization: "Bearer " + (await token()) };
  if (opts.consistencyLevel) headers.ConsistencyLevel = opts.consistencyLevel;

  let url = path.startsWith("http") ? path : BASE + path;
  const out = [];
  let pages = 0;

  while (url && out.length < max) {
    const r = await fetch(url, { headers });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`Graph ${r.status} for ${url.replace(BASE, "")}: ${body.slice(0, 300)}`);
    }
    const j = await r.json();
    if (Array.isArray(j.value)) out.push(...j.value);
    else return j;                       /* single object, not a collection */

    url = j["@odata.nextLink"] || null;
    pages++;
    /* refresh the header each page in case the token rolled mid-walk */
    if (url) headers.Authorization = "Bearer " + (await token());
    if (pages > 500) break;              /* pathological-paging guard */
  }
  return out;
}

/** Single Graph object (no paging). */
async function getOne(path) {
  const r = await fetch(BASE + path, { headers: { Authorization: "Bearer " + (await token()) } });
  if (!r.ok) throw new Error(`Graph ${r.status} for ${path}`);
  return r.json();
}

module.exports = { getAll, getOne, token, BASE };
