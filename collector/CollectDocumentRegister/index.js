/**
 * Timer-triggered snapshot of the controlled document register, with change
 * detection against the previous run.
 *
 * WHY A SNAPSHOT RATHER THAN A LIVE READ
 * The portal could read SharePoint on demand, and for "what is approved right
 * now" that would be enough. It cannot answer "what was approved on 15 March",
 * which is the question an auditor sampling a period actually asks. SharePoint
 * keeps per-file version history, but reconstructing the state of a 300-item
 * library on a given date from it is not something anyone will do under audit
 * conditions.
 *
 * So each run writes a hashed, immutable snapshot of the whole register. The
 * document control state becomes evidence in its own right - which is precisely
 * what Clause 7.5 asks you to demonstrate, and the one control whose evidence
 * cannot be a document.
 *
 * WHAT IT REPORTS
 * The diff, not the dump. A snapshot nobody reads has no value; the changes
 * between snapshots are what someone acts on:
 *
 *   - documents added or removed
 *   - version label changes
 *   - status transitions, including Approved -> Draft, which is the one that
 *     silently invalidates evidence and which nothing else would surface
 *   - approval or control-level metadata being cleared
 *
 * Read-only. The identity holds `read` on this one site and nothing else.
 */

const { COLLECTORS } = require("../shared/controls");
const { writeEvidence, writeFailure, readLatestEvidence } = require("../shared/store");
const { readLibrary, downloadContent } = require("../shared/sharepoint");
const { diff, describe } = require("../shared/register-diff");
const { DOCUMENTS } = require("../shared/documents");
const { extract } = require("../shared/docx");

/**
 * Capture the text of the documents the platform actually renders.
 *
 * Only those referenced by DOCUMENTS - eighteen of three hundred - because the
 * portal shows their content and the rest are records nobody reads through the
 * app. Downloading the whole library daily would be a lot of Graph traffic for
 * text that would never be displayed.
 *
 * Content is carried forward unchanged when the document has not changed, so a
 * normal day downloads nothing. The first run, and any run after an edit, pays
 * for what actually moved.
 */
async function collectContent(site, list, documents, previousDocs, context) {
  const wanted = new Map();
  for (const d of Object.values(DOCUMENTS)) {
    if (d.source && d.source.path) wanted.set(d.source.path, d.id);
  }

  const before = new Map((previousDocs || []).map(d => [d.path, d]));
  let fetched = 0, reused = 0, failed = 0;

  for (const doc of documents) {
    if (doc.isFolder || !wanted.has(doc.path)) continue;

    const prior = before.get(doc.path);
    const unchanged = prior && prior.content &&
      prior.lastModified === doc.lastModified &&
      prior.versionLabel === doc.versionLabel;

    if (unchanged) {
      doc.content = prior.content;
      reused++;
      continue;
    }

    if (!doc.itemId || !/\.docx$/i.test(doc.name)) continue;

    try {
      const bytes = await downloadContent(site, list, doc.itemId);
      const { blocks, words, images } = extract(bytes);
      /* Blocks only, not the tables/paragraphs views as well - they are derived
         from the same content, and storing both would double every snapshot. */
      doc.content = { blocks, words, images, capturedAt: new Date().toISOString() };
      fetched++;
    } catch (e) {
      /* One unreadable document must not cost the whole register. The snapshot
         is still valid evidence of document control without its body text. */
      failed++;
      context.log.warn(`documentRegister: could not read ${doc.path} - ${e && e.message}`);
    }
  }

  return { fetched, reused, failed, tracked: wanted.size };
}

const run = async function (context) {
  const started = Date.now();
  const collector = COLLECTORS.documentRegister;

  try {
    const { site, list, documents, missingColumns } = await readLibrary();

    const files = documents.filter(d => !d.isFolder);
    const approved = files.filter(d => /^approved$/i.test(d.documentStatus)).length;
    const controlled = files.filter(d => /^controlled$/i.test(d.controlLevel)).length;
    const noStatus = files.filter(d => !d.documentStatus).length;

    const previous = await readLatestEvidence(collector.id);
    const previousDocs = previous && previous.payload && previous.payload.documents;
    const changes = diff(previousDocs, documents);

    const content = await collectContent(site, list, documents, previousDocs, context);
    context.log(
      `documentRegister: content for ${content.tracked} referenced document(s) - ` +
      `${content.fetched} fetched, ${content.reused} unchanged, ${content.failed} unreadable`
    );

    /* One unreadable document is a problem with that document, and is tolerated
       above. Every one of them failing is a fault in this collector or its
       access - a different thing, and otherwise visible only to someone reading
       the logs, because the run writes a valid register snapshot either way.
       Deliberately not the "FAILED" token: the register itself was collected,
       and firing the collection-failure alert over a partial degradation is how
       an alert stops being believed. */
    if (content.failed && !(content.fetched + content.reused)) {
      context.log.error(
        `documentRegister: no document content could be read at all ` +
        `(${content.failed} of ${content.tracked}). The register is intact; documents ` +
        `will render without their text until this is fixed.`
      );
    }

    const summary = {
      items: files.length,
      approved,
      controlled,
      withoutStatus: noStatus,
      changes: changes.length,
      significantChanges: changes.filter(c => c.significant).length,
      contentFetched: content.fetched,
      contentFailed: content.failed
    };

    const record = await writeEvidence(collector, { documents, changes, missingColumns }, summary);

    context.log(
      `documentRegister: ${files.length} items, ${approved} approved, ${controlled} controlled, ` +
      `${noStatus} with no status -> ${record.artefactPath}`
    );

    if (missingColumns.length) {
      /* Warn rather than fail: a renamed or deleted column means the register is
         thinner than intended, but a thin register still beats no run at all. */
      context.log.warn(
        `documentRegister: columns not found in the library, so not captured: ${missingColumns.join(", ")}`
      );
    }

    if (!previous) {
      context.log("documentRegister: first run, no previous snapshot to compare against");
    } else if (!changes.length) {
      context.log("documentRegister: no changes since the previous snapshot");
    } else {
      context.log(`documentRegister: ${changes.length} change(s) since the previous snapshot`);
      for (const c of changes) {
        const line = describe(c);
        if (c.significant) context.log.warn(line); else context.log(line);
      }
    }

    context.log(`document register run complete in ${Date.now() - started}ms`);
  } catch (e) {
    /* "FAILED" is the token the collection-failure alert matches on. */
    context.log.error(`documentRegister: FAILED - ${e && e.message}`);
    await writeFailure(collector, e).catch(() => {});
    throw e;
  }
};

module.exports = run;
