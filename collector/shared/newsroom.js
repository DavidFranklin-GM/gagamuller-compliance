/**
 * Recent documents from a shared SharePoint folder, for the hub's news carousel.
 *
 * WHY THIS IS NOT shared/sharepoint.js
 * That module reads the controlled ISMS library: one site, one library, a fixed
 * set of ISO columns, and a caller already known to be in the compliance group.
 * This reads a general-staff folder and answers any signed-in employee, so it
 * shares none of those assumptions and should not inherit them by being bolted
 * onto the same file.
 *
 * HOW THE FOLDER IS IDENTIFIED
 * By its SharePoint sharing link, in NEWS_FOLDER_URL, rather than by a site path
 * and library name. A sharing link identifies the drive AND the folder in one
 * value that someone can copy out of SharePoint's own Share dialog, so moving
 * the folder or renaming the library is one setting change by whoever owns the
 * content. Graph resolves it through /shares, which needs the URL base64'd in
 * the "u!" form below.
 *
 * ACCESS - TWO SEPARATE THINGS, BOTH REQUIRED
 *
 *  1. The COLLECTOR must be able to read the site. It holds Sites.Selected,
 *     which grants nothing until a named site is granted to it:
 *
 *       pwsh ./infra/grant-sharepoint-access.ps1 -SitePath '/sites/Dept-InformationTechnology'
 *
 *     Until that runs, every call fails and this returns an empty list with a
 *     reason rather than an error - the carousel still has news to show and the
 *     hub must not break waiting on a SharePoint administrator.
 *
 *  2. STAFF must be able to open what they are shown. This reads with the
 *     application's identity, so every caller sees the same titles regardless of
 *     what they may personally open. Point NEWS_FOLDER_URL at a folder shared
 *     with the organisation and nothing else. Aimed at a restricted folder it
 *     becomes a way to read document titles around the permissions on them, and
 *     staff get a card that denies them when they click it.
 */

const graph = require("./graph");

/* The "User Guides" folder on the IT department site, shared organisation-wide.
   Both documents in it carry their own organisation-scoped view link, so any
   signed-in employee can open what the carousel shows them. */
const FOLDER_URL = process.env.NEWS_FOLDER_URL ||
  "https://gagamullerltd.sharepoint.com/:f:/s/Dept-InformationTechnology/IgA0NfL1O1e1QayzxYuWdQ3JAUAzK1QZVf4I7Uye9QHwfdw";

const MAX = Math.max(1, Math.min(parseInt(process.env.NEWS_MAX || "12", 10) || 12, 50));
/* 0 disables the age filter. A folder that is curated rather than busy - which
   this one is - should not have its contents vanish because nobody edited them
   for a season. */
const MAX_AGE_DAYS = Math.max(0, parseInt(process.env.NEWS_MAX_AGE_DAYS || "0", 10) || 0);

const TTL_MS = 10 * 60 * 1000;
let cache = { at: 0, value: null };

/* Extension -> the label the card shows. Anything not listed is skipped rather
   than shown as an unknown blob: a carousel of mystery files helps nobody. */
const KINDS = {
  pdf: "PDF", doc: "Word", docx: "Word", xls: "Excel", xlsx: "Excel",
  ppt: "Slides", pptx: "Slides", one: "OneNote", vsdx: "Diagram",
  csv: "Data", txt: "Note", md: "Note"
};

function extOf(name) {
  const m = /\.([A-Za-z0-9]{1,5})$/.exec(String(name || ""));
  return m ? m[1].toLowerCase() : "";
}

/* "HR001-HR Portal-User Guide.docx" -> "HR001 · HR Portal · User Guide".
   The extension goes because the card already carries the kind. The document
   code stays: "HR001" is how people refer to these, and inventing a prettier
   title than the one on the controlled document would be the wrong kind of
   helpful. */
function titleOf(name) {
  const base = String(name || "").replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[_]+/g, " ");
  /* A leading document code keeps its own hyphen. "HR-002" is one identifier,
     and the general hyphen rule below turns it into "HR \u00b7 002", which renames a
     controlled document on the way to looking tidy. */
  const m = /^([A-Za-z]{1,6}-?\d{1,4})\s*-\s*(.*)$/.exec(base);
  const code = m ? m[1] : "";
  const rest = (m ? m[2] : base)
    .replace(/\s*-\s*/g, " \u00b7 ")
    .replace(/\s{2,}/g, " ")
    .trim();
  return code ? code + " \u00b7 " + rest : rest;
}

/* Graph addresses a sharing link as "u!" plus the URL in base64url, unpadded. */
function shareId(url) {
  const b64 = Buffer.from(String(url), "utf8").toString("base64");
  return "u!" + b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The folder's files, newest first.
 *
 * Graph's `search` and `delta` both look tempting and neither is right: search
 * ranks rather than orders, and delta needs state kept between calls for a
 * folder this small. A listing sorted by lastModifiedDateTime is what the card
 * actually claims to show.
 */
async function recentDocuments() {
  if (cache.value && Date.now() - cache.at < TTL_MS) return cache.value;

  let out;
  try {
    const items = await graph.getAll(
      `/shares/${shareId(FOLDER_URL)}/driveItem/children` +
      `?$select=id,name,webUrl,size,lastModifiedDateTime,file,folder` +
      `&$orderby=lastModifiedDateTime desc&$top=${MAX * 3}`
    );
    const cutoff = MAX_AGE_DAYS ? Date.now() - MAX_AGE_DAYS * 86400000 : null;
    out = {
      documents: items
        .filter(i => i.file && !i.folder)
        .filter(i => KINDS[extOf(i.name)])
        .filter(i => !cutoff || Date.parse(i.lastModifiedDateTime) >= cutoff)
        .slice(0, MAX)
        .map(i => ({
          id: i.id,
          title: titleOf(i.name),
          kind: KINDS[extOf(i.name)],
          date: String(i.lastModifiedDateTime || "").slice(0, 10),
          url: i.webUrl,
          bytes: i.size || 0
        })),
      unavailable: false
    };
  } catch (e) {
    /* 200 with an empty list and a reason. The hub renders news either way, and
       "documents could not be read" is a state the page can show honestly
       rather than a 500 that takes the whole panel down. */
    out = {
      documents: [],
      unavailable: true,
      reason: e && e.message ? String(e.message).slice(0, 200) : "unknown"
    };
  }

  cache = { at: Date.now(), value: out };
  return out;
}

module.exports = { recentDocuments, KINDS, titleOf, shareId };
