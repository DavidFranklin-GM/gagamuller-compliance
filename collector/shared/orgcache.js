/**
 * The cleaned staff directory, cached in memory.
 *
 * One Graph walk serves every caller: concurrent cold calls share one in-flight
 * promise, and the result is reused for five minutes from generatedAt. A failed
 * load is not kept, so the next call retries. Shared by /api/org and the photo
 * endpoint.
 */
const { getAll } = require('./graph');
const { mapUser, cleanDirectory } = require('./orgdirectory');

const TTL_MS = 5 * 60 * 1000;
const PATH = "/users?$select=id,displayName,mail,jobTitle,department,country,usageLocation,officeLocation,accountEnabled,userType,onPremisesExtensionAttributes&$expand=manager($select=mail)&$filter=userType eq 'Member' and accountEnabled eq true&$top=999";

let cache = null;     /* { people, ceoEmails, generatedAt } */
let inflight = null;

async function load() {
  const users = await getAll(PATH);
  const { people, ceoEmails } = cleanDirectory(users.map(mapUser));
  return { people, ceoEmails, generatedAt: new Date().toISOString() };
}

async function getDirectory(context) {
  if (cache && Date.now() - Date.parse(cache.generatedAt) < TTL_MS) return cache;
  if (!inflight) {
    inflight = load()
      .then(r => { cache = r; return r; })
      .catch(e => { context && context.log.error(`orgcache: ${e && e.message}`); throw e; })
      .finally(() => { inflight = null; });
  }
  return inflight;
}

function _reset() { cache = null; inflight = null; }

module.exports = { getDirectory, _reset };
