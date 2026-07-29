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
const { readLibrary } = require("../shared/sharepoint");
const { diff, describe } = require("../shared/register-diff");

const run = async function (context) {
  const started = Date.now();
  const collector = COLLECTORS.documentRegister;

  try {
    const { documents, missingColumns } = await readLibrary();

    const files = documents.filter(d => !d.isFolder);
    const approved = files.filter(d => /^approved$/i.test(d.documentStatus)).length;
    const controlled = files.filter(d => /^controlled$/i.test(d.controlLevel)).length;
    const noStatus = files.filter(d => !d.documentStatus).length;

    const previous = await readLatestEvidence(collector.id);
    const changes = diff(previous && previous.payload && previous.payload.documents, documents);

    const summary = {
      items: files.length,
      approved,
      controlled,
      withoutStatus: noStatus,
      changes: changes.length,
      significantChanges: changes.filter(c => c.significant).length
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
