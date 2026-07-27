/**
 * Local preview of obligation status and reminder emails. No Azure required.
 *
 * Run:  node test/preview-notifications.js
 *
 * Prints what the daily check would do today and writes a rendered sample of
 * each reminder to test/preview.html so the wording can be reviewed before it
 * ever reaches a colleague's inbox.
 */

process.env.COMPLIANCE_PORTAL_URL =
  process.env.COMPLIANCE_PORTAL_URL || "https://compliance.gagamuller.com";

const fs = require("fs");
const path = require("path");
const { OBLIGATIONS, statusOf, daysUntilDue, unsupportedClaims } = require("../shared/obligations");
const { subjectFor, bodyFor } = require("../shared/notify");

/* Simulated attestation history. Empty = the position on day one: every claim
   in the document set is unsupported until someone does the review. */
const completions = JSON.parse(process.env.SIM_COMPLETIONS || "{}");

const rows = Object.values(OBLIGATIONS).map(o => {
  const last = completions[o.id] || null;
  return { obligation: o, title: o.title, status: statusOf(o, last), lastCompleted: last, daysUntilDue: daysUntilDue(o, last) };
});

const rank = { ESCALATED: 0, OVERDUE: 1, DUE_SOON: 2, BASELINE: 3, OK: 4 };
rows.sort((a, b) => rank[a.status] - rank[b.status] || a.title.localeCompare(b.title));

const pad = (s, n) => String(s).padEnd(n);
console.log(`\n${pad("STATUS", 11)}${pad("OWNER", 32)}${pad("CADENCE", 12)}OBLIGATION`);
console.log("-".repeat(100));
for (const r of rows) {
  console.log(`${pad(r.status, 11)}${pad(r.obligation.owner, 32)}${pad(r.obligation.cadence, 12)}${r.title}`);
}

const counts = rows.reduce((a, r) => ((a[r.status] = (a[r.status] || 0) + 1), a), {});
console.log(
  `\n${rows.length} tracked | OK ${counts.OK || 0} | baseline ${counts.BASELINE || 0} | ` +
  `due soon ${counts.DUE_SOON || 0} | overdue ${counts.OVERDUE || 0} | escalated ${counts.ESCALATED || 0}`
);

const unsupported = unsupportedClaims(completions);
console.log(`\n${unsupported.length} document claim(s) currently UNSUPPORTED:`);
for (const u of unsupported) console.log(`  - ${u.owner}: "${u.claim}"`);

const cap = Number(process.env.NOTIFY_MAX_PER_RUN || 3);
const pending = rows.filter(r => r.status !== "OK");
const notifiable = pending.slice(0, cap);
console.log(
  `\n${pending.length} need attention; ${notifiable.length} reminder(s) would be sent today (cap ${cap}):`
);
for (const r of notifiable) console.log(`  ${subjectFor(r)}`);
if (pending.length > cap) console.log(`  ...${pending.length - cap} more queued for following days`);

/* Each email is a complete HTML document, so preview it in an isolated iframe -
   anything else would let the preview page's own styles leak in and show us
   something the recipient will never see.

   The dark column forces the prefers-color-scheme block on, so both themes can
   be checked without changing OS settings. */
const esc = s => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
const forceDark = s => s.replace("@media (prefers-color-scheme: dark)", "@media all");

const blocks = notifiable
  .map(r => {
    const doc = bodyFor(r);
    return `<section>
  <p class="subj">${subjectFor(r)}</p>
  <div class="pair">
    <figure><figcaption>Light</figcaption><iframe srcdoc="${esc(doc)}"></iframe></figure>
    <figure><figcaption>Dark</figcaption><iframe srcdoc="${esc(forceDark(doc))}"></iframe></figure>
  </div>
</section>`;
  })
  .join("\n");

const out = path.join(__dirname, "preview.html");
fs.writeFileSync(
  out,
  `<!doctype html><meta charset="utf-8"><title>Reminder preview</title>
<style>
  body { margin:0; padding:24px; background:#22222A; color:#F5F4F8;
         font-family:'Segoe UI',system-ui,sans-serif; }
  h1 { font-size:17px; margin:0 0 20px; font-weight:600; }
  section { margin-bottom:36px; }
  .subj { font-family:ui-monospace,Consolas,monospace; font-size:12px; color:#B681FF; margin:0 0 8px; }
  .pair { display:grid; grid-template-columns:1fr 1fr; gap:16px; }
  figure { margin:0; }
  figcaption { font-size:11px; text-transform:uppercase; letter-spacing:.06em;
               color:#8A8399; margin-bottom:6px; }
  iframe { width:100%; height:760px; border:1px solid rgba(255,255,255,.12);
           border-radius:8px; background:#fff; }
  @media (max-width:900px) { .pair { grid-template-columns:1fr; } }
</style>
<h1>Obligation reminder emails &mdash; light and dark rendering</h1>
${blocks}`
);
console.log(`\nRendered sample written to ${out}`);
