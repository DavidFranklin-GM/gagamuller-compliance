/**
 * Azure Resource Manager access using the Function App's system-assigned
 * managed identity.
 *
 * The identity holds READER at subscription scope and nothing more. It can
 * enumerate resources and read their configuration; it cannot change anything,
 * and it cannot read data planes - Reader does not grant blob contents, key
 * vault secrets, or database rows. That boundary is deliberate: this collector
 * evidences the security posture of the estate, and an evidence collector that
 * could alter what it measures is worth very little at audit.
 *
 * Reader does not include listing storage keys or web app connection strings
 * either, which is why nothing here reads a secret. The posture questions -
 * "is public blob access allowed", "is TLS 1.2 enforced" - are answered from
 * the control plane, where the answer actually lives.
 *
 * No client secret, same as Graph. Azure issues and rotates the token.
 */

const { DefaultAzureCredential } = require("@azure/identity");

const SCOPE = "https://management.azure.com/.default";
const BASE = "https://management.azure.com";

const credential = new DefaultAzureCredential();
let cached = { token: null, expiresAt: 0 };

async function token() {
  const now = Date.now();
  if (cached.token && now < cached.expiresAt) return cached.token;
  const t = await credential.getToken(SCOPE);
  if (!t || !t.token) throw new Error("managed identity returned no ARM token");
  /* refresh 5 minutes early */
  cached = { token: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
  return cached.token;
}

/** The subscription to inventory. Explicit setting wins; otherwise the only one visible. */
async function subscriptionId() {
  if (process.env.AZURE_SUBSCRIPTION_ID) return process.env.AZURE_SUBSCRIPTION_ID;
  const subs = await getAll("/subscriptions?api-version=2022-12-01");
  const enabled = subs.filter(s => s.state === "Enabled");
  if (!enabled.length) throw new Error("the identity can see no enabled subscription");
  /* More than one and no setting is ambiguous, and quietly inventorying the
     wrong one would produce evidence about an estate nobody asked about. */
  if (enabled.length > 1) {
    throw new Error(
      `${enabled.length} subscriptions visible; set AZURE_SUBSCRIPTION_ID to say which to inventory`
    );
  }
  return enabled[0].subscriptionId;
}

/**
 * GET an ARM collection, following nextLink.
 *
 * @param {string} path  e.g. "/subscriptions/x/resources?api-version=2021-04-01"
 */
async function getAll(path, opts = {}) {
  const max = opts.max || 20000;
  let url = path.startsWith("http") ? path : BASE + path;
  const out = [];
  let pages = 0;

  while (url && out.length < max) {
    const r = await fetch(url, { headers: { Authorization: "Bearer " + (await token()) } });
    if (!r.ok) {
      const body = await r.text().catch(() => "");
      throw new Error(`ARM ${r.status} for ${url.replace(BASE, "")}: ${body.slice(0, 300)}`);
    }
    const j = await r.json();
    if (Array.isArray(j.value)) out.push(...j.value);
    else return j;                        /* single object, not a collection */

    url = j.nextLink || j["@odata.nextLink"] || null;
    if (++pages > 200) break;             /* pathological-paging guard */
  }
  return out;
}

/** Single ARM object. Returns null on 404 so a missing sub-resource is not fatal. */
async function getOne(path) {
  const r = await fetch(BASE + path, {
    headers: { Authorization: "Bearer " + (await token()) }
  });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`ARM ${r.status} for ${path}`);
  return r.json();
}

module.exports = { getAll, getOne, token, subscriptionId, BASE };
