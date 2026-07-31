#!/usr/bin/env node
/**
 * CLI wrapper around the document renderer.
 *
 * The rendering logic lives in collector/shared/render.js rather than here,
 * because GetDocuments serves documents on demand from the running Function App
 * and `func publish` only packages the collector directory. Keeping the renderer
 * inside that directory means the API and this CLI cannot diverge — a document
 * generated on someone's laptop is byte-identical to the one the portal serves.
 *
 * Usage:
 *   node docs/generate.js --out ./output [--state state.json]
 *
 * Without --state, everything renders at its day-one position: no approvals, no
 * completed reviews, no collection. That is the correct default — it shows what
 * the document set honestly says before any evidence exists.
 */

const fs = require('fs');
const path = require('path');

const { DOCUMENTS } = require('../collector/shared/documents');
const { renderDocument, renderSoA, renderReadiness } = require('../collector/shared/render');

const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

/* A fixed generation date, so the committed output is a pure function of its
   inputs. Without this the documents carry today's date and differ from a fresh
   build on any later day - which passed CI on the day it was written and failed
   the next morning. The live API passes no generatedAt and still shows real
   dates. Override with --generated-at when regenerating deliberately.

   It must sit at or after the newest date in state.sample.json. The sample
   describes a position at a moment, and generating it as at an earlier moment
   reports reviews that had not yet been performed and a Type II window opening
   in the future. That inconsistency stayed invisible for as long as the day
   counts came from the real clock rather than from this date, so
   test/determinism.js asserts the relationship instead of leaving it to be
   rediscovered. */
const FIXED_GENERATED_AT = '2026-07-25T00:00:00.000Z';

function loadState(p, generatedAt) {
  const base = (p && fs.existsSync(p))
    ? JSON.parse(fs.readFileSync(p, 'utf8'))
    : { completions: {}, approvals: {}, lastCollected: {}, collectionStarted: null };
  return { ...base, generatedAt };
}

function main() {
  const args = process.argv.slice(2);
  const outDir = args.includes('--out') ? args[args.indexOf('--out') + 1] : path.join(__dirname, 'output');
  const statePath = args.includes('--state') ? args[args.indexOf('--state') + 1] : null;
  const generatedAt = args.includes('--generated-at')
    ? args[args.indexOf('--generated-at') + 1]
    : FIXED_GENERATED_AT;
  const state = loadState(statePath, generatedAt);

  fs.mkdirSync(outDir, { recursive: true });
  const manifest = [];

  const byTier = Object.values(DOCUMENTS).sort((a, b) => a.tier - b.tier || a.title.localeCompare(b.title));
  for (const doc of byTier) {
    const r = renderDocument(doc, state);
    const file = `${doc.tier}-${slug(doc.title)}.md`;
    fs.writeFileSync(path.join(outDir, file), r.markdown, 'utf8');
    manifest.push({
      id: doc.id, title: doc.title, tier: doc.tier, type: doc.type, file,
      status: r.status.status, claims: r.claims, unsupportedClaims: r.unsupported,
      owner: doc.owner, approver: doc.approver, reviewCadence: doc.reviewCadence
    });
  }

  fs.writeFileSync(path.join(outDir, '0-statement-of-applicability.md'), renderSoA(state), 'utf8');
  fs.writeFileSync(path.join(outDir, '0-readiness-summary.md'), renderReadiness(state), 'utf8');
  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    /* Deliberately no generatedAt.
     *
     * docs/output is a committed build artefact, and a committed artefact
     * should be a pure function of its inputs - otherwise it differs on every
     * run and 'is this stale?' becomes unanswerable. The CI check that compares
     * regenerated output against what is committed could never have passed with
     * a timestamp in here; it would have been red on every build, which is the
     * quickest way to teach people to ignore a check.
     *
     * Git already records when this was regenerated, and by whom. */
    JSON.stringify({ documents: manifest }, null, 2),
    'utf8'
  );

  const notCurrent = manifest.filter(m => m.status !== 'CURRENT').length;
  const unsupported = manifest.reduce((a, m) => a + m.unsupportedClaims, 0);
  console.log(`Generated ${manifest.length} documents + Statement of Applicability + readiness summary -> ${outDir}`);
  console.log(`  ${manifest.length - notCurrent} current, ${notCurrent} not yet valid as evidence`);
  console.log(`  ${unsupported} claim(s) written as commitments rather than assertions because they are not yet evidenced`);
}

main();
