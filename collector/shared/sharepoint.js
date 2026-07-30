/**
 * Read the controlled ISMS library from SharePoint.
 *
 * WHY THE LIBRARY IS READ RATHER THAN COPIED
 * The library is the source of truth for ISO 27001 documents: 15 policies, 16
 * procedures and 28 forms, already approved and already in front of a
 * certification body. It also already carries the mapping - "ISO Clause
 * Reference" and "Annex A Control Reference" are columns on every item. Keeping
 * a second copy of any of that in this repo would guarantee drift, and two
 * versions of an approved policy is a Clause 7.5.3 finding in itself.
 *
 * ACCESS
 * Sites.Selected, granted `read` on this one site only (see
 * infra/grant-sharepoint-access.ps1). The identity cannot see any other site
 * and cannot write to this one.
 *
 * The field names below are the INTERNAL names SharePoint assigns, which differ
 * from the display names in the UI - spaces are encoded as _x0020_ and a column
 * renamed after creation keeps its original internal name. resolveFields()
 * discovers them at runtime instead of hardcoding guesses, because a hardcoded
 * guess fails silently as an empty column rather than loudly as an error.
 */

const graph = require("./graph");

const HOSTNAME = process.env.ISMS_SITE_HOSTNAME || "gagamullerltd.sharepoint.com";
const SITE_PATH = process.env.ISMS_SITE_PATH || "/sites/ISMS-ISO270012022";
const LIBRARY = process.env.ISMS_LIBRARY || "ISMS Library";

/* Display name -> the key we want on the output record. */
const WANTED = {
  "Document Type": "documentType",
  "Document Status": "documentStatus",
  "Control Level": "controlLevel",
  "ISO Standard": "isoStandard",
  "ISO Clause Reference": "isoClauseReference",
  "Annex A Control Reference": "annexAControlReference",
  "Audit Cycle": "auditCycle",
  "Evidence Type": "evidenceType",
  "Version Label": "versionLabel",
  "Department": "department"
};

async function siteId() {
  const site = await graph.getOne(`/sites/${HOSTNAME}:${SITE_PATH}`);
  if (!site || !site.id) throw new Error(`ISMS site not found: ${HOSTNAME}${SITE_PATH}`);
  return site.id;
}

async function listId(site) {
  const lists = await graph.getAll(`/sites/${site}/lists?$select=id,name,displayName`);
  const list = lists.find(l => l.displayName === LIBRARY || l.name === LIBRARY);
  if (!list) throw new Error(`Library "${LIBRARY}" not found on the ISMS site`);
  return list.id;
}

/** Map display names to internal names, so a renamed column still resolves. */
async function resolveFields(site, list) {
  const cols = await graph.getAll(`/sites/${site}/lists/${list}/columns?$select=name,displayName`);
  const byInternal = {};
  for (const c of cols) {
    const key = WANTED[c.displayName];
    if (key) byInternal[c.name] = key;
  }
  const missing = Object.values(WANTED).filter(k => !Object.values(byInternal).includes(k));
  return { byInternal, missing };
}

/**
 * Every item in the library, flattened to the fields that matter for document
 * control. Folders are included: the clause-section folders are part of how the
 * library is organised and their absence would misreport the structure.
 */
async function readLibrary() {
  const site = await siteId();
  const list = await listId(site);
  const { byInternal, missing } = await resolveFields(site, list);

  const items = await graph.getAll(
    /* `id` is selected explicitly. Without it the expansion returns no driveItem
       id, downloadContent has nothing to address, and content collection fails
       silently for every document rather than loudly for one. */
    `/sites/${site}/lists/${list}/items?expand=fields,driveItem($select=id,name,size,webUrl,parentReference,file,folder,lastModifiedDateTime,lastModifiedBy)&$top=500`
  );

  const docs = items.map(it => {
    const f = it.fields || {};
    const d = it.driveItem || {};
    const path = (d.parentReference && d.parentReference.path
      ? String(d.parentReference.path).replace(/^.*?\/root:?/, "")
      : "").replace(/^\/+/, "");

    const rec = {
      itemId: it.id,
      driveItemId: d.id || "",
      name: d.name || f.FileLeafRef || "",
      path: path ? `${path}/${d.name || ""}` : (d.name || ""),
      isFolder: Boolean(d.folder),
      sizeBytes: d.size || 0,
      webUrl: d.webUrl || "",
      lastModified: d.lastModifiedDateTime || f.Modified || "",
      lastModifiedBy:
        (d.lastModifiedBy && d.lastModifiedBy.user && d.lastModifiedBy.user.displayName) || "",
      /* SharePoint's own version, distinct from the "Version Label" column the
         documents maintain by hand - they disagree more often than not, which
         is itself worth surfacing. */
      sharePointVersion: f["_UIVersionString"] || ""
    };

    for (const [internal, key] of Object.entries(byInternal)) {
      const v = f[internal];
      rec[key] = Array.isArray(v) ? v.join(", ") : (v === undefined || v === null ? "" : String(v));
    }
    for (const key of Object.values(WANTED)) if (rec[key] === undefined) rec[key] = "";

    return rec;
  });

  docs.sort((a, b) => a.path.localeCompare(b.path));
  return { site, list, missingColumns: missing, documents: docs };
}

/**
 * The bytes of one document, addressed through the list item it came from.
 *
 * NOT `/sites/{site}/drive/items/{id}`. That is the site's DEFAULT document
 * library, and the ISMS Library is a different drive - so every download
 * returned 404 while the identical ids read back fine as list items. Going via
 * the list cannot pick the wrong drive: these are the same site, list and item
 * ids the register was just built from.
 *
 * A raw fetch rather than graph.getAll, which parses JSON - this endpoint
 * returns the file itself, via a redirect to a storage URL. The redirect is
 * followed WITHOUT the Authorization header, because that URL carries its own
 * signed token and forwarding a bearer token to another host is how
 * credentials leak.
 */
async function downloadContent(siteId, listId, itemId) {
  const t = await graph.token();
  const url = `https://graph.microsoft.com/v1.0/sites/${siteId}/lists/${listId}` +
    `/items/${itemId}/driveItem/content`;

  const r = await fetch(url, {
    headers: { Authorization: "Bearer " + t },
    redirect: "follow"
  });
  if (!r.ok) throw new Error(`Graph ${r.status} downloading item ${itemId}`);
  return Buffer.from(await r.arrayBuffer());
}

module.exports = { readLibrary, downloadContent, WANTED };
