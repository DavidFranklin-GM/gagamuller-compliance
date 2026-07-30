/**
 * Notification delivery for manual compliance obligations.
 *
 * Two independent channels so a single failure does not mean a silently missed
 * review - which would be the worst outcome, because the document set claims
 * the review happens:
 *
 *   1. Email via Microsoft Graph sendMail, using the Function App's managed
 *      identity (Mail.Send application permission, restricted to a single
 *      sending mailbox via an application access policy - see the infra README).
 *   2. An optional generic webhook (Power Automate, Teams workflow, or any
 *      HTTPS endpoint) via NOTIFY_WEBHOOK_URL.
 *
 * Notifications are deliberately specific. "Access review due" produces nothing;
 * telling someone exactly what to do, what evidence to keep, which controls it
 * satisfies and what happens if it slips is what actually gets it done.
 */

const { DefaultAzureCredential } = require("@azure/identity");
const iso27001 = require("./frameworks/iso27001");

const SENDER = process.env.NOTIFY_SENDER;               /* e.g. compliance@gagamuller.com */
const WEBHOOK = process.env.NOTIFY_WEBHOOK_URL || "";
const PORTAL = process.env.COMPLIANCE_PORTAL_URL || "";
const DRY_RUN = String(process.env.NOTIFY_DRY_RUN || "").toLowerCase() === "true";

const credential = new DefaultAzureCredential();
let cached = { token: null, expiresAt: 0 };

async function graphToken() {
  const now = Date.now();
  if (cached.token && now < cached.expiresAt) return cached.token;
  const t = await credential.getToken("https://graph.microsoft.com/.default");
  cached = { token: t.token, expiresAt: (t.expiresOnTimestamp || now + 3600e3) - 300e3 };
  return cached.token;
}

/**
 * Urgency colours drawn from the GagaMuller palette (Brand Guidelines 2026),
 * using each theme's variant exactly as the hub does: the light values are the
 * darkened forms that hold contrast on white, the dark values the lighter forms
 * that hold contrast on #0A0A0F.
 *
 * ESCALATED deepens the official dark pink rather than introducing a new hue,
 * so it reads as more severe than OVERDUE without leaving the palette.
 */
const URGENCY = {
  BASELINE:  { label: "Baseline needed", cls: "u-base", light: "#7215F4", dark: "#B681FF" },
  DUE_SOON:  { label: "Due soon",        cls: "u-due",  light: "#B96C0A", dark: "#E7891C" },
  OVERDUE:   { label: "OVERDUE",         cls: "u-over", light: "#D2004D", dark: "#F692C2" },
  ESCALATED: { label: "ESCALATED",       cls: "u-esc",  light: "#9B0039", dark: "#FF6E9C" }
};

function subjectFor(item) {
  const u = URGENCY[item.status] || URGENCY.DUE_SOON;
  const when =
    item.status === "BASELINE"
      ? "first review required to start the cycle"
      : item.daysUntilDue >= 0
        ? `due in ${item.daysUntilDue} day${item.daysUntilDue === 1 ? "" : "s"}`
        : `${Math.abs(item.daysUntilDue)} days overdue`;
  return `[${u.label}] ${item.title} - ${when}`;
}

function bodyFor(item) {
  const o = item.obligation;
  const u = URGENCY[item.status] || URGENCY.DUE_SOON;
  const frameworks = [
    o.controls.iso27001.length
      ? `ISO 27001: ${o.controls.iso27001.map(iso27001.refLabel).join(", ")}` : null,
    o.controls.iso9001.length ? `ISO 9001: ${o.controls.iso9001.join(", ")}` : null,
    o.controls.soc2.length ? `SOC 2: ${o.controls.soc2.join(", ")}` : null
  ].filter(Boolean);

  const last = item.lastCompleted
    ? new Date(item.lastCompleted).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "not yet recorded";

  const rationale =
    item.status === "BASELINE"
      ? `No completed review has been recorded for this yet, so the statement above is not currently evidenced. Completing it once establishes the baseline and starts the ${o.cadence} cycle.`
      : "That statement is only true while this review actually happens. If it lapses, the claim becomes a nonconformity at audit.";

  /* Base (light) styling is inline so clients that strip <style> still render
     correctly; the dark palette is applied by the media query below. Outlook on
     Windows ignores prefers-color-scheme and will show the light version, which
     is why light is the inline default rather than the override. */
  return `<!doctype html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${o.title}</title>
<style>
  :root { color-scheme: light dark; }
  @media (prefers-color-scheme: dark) {
    .gm-body   { background:#0A0A0F !important; }
    .gm-card   { background:#131319 !important; border-color:rgba(255,255,255,0.11) !important; }
    .gm-quote  { background:#1C1C26 !important; border-left-color:#B681FF !important; }
    .gm-h      { color:#F5F4F8 !important; }
    .gm-t      { color:#CFC9DD !important; }
    .gm-muted  { color:#A9A1B8 !important; }
    .gm-foot   { color:#8A8399 !important; border-top-color:rgba(255,255,255,0.11) !important; }
    .gm-btn    { background:#B681FF !important; color:#17161D !important; }
    .u-base    { background:#B681FF !important; color:#17161D !important; }
    .u-due     { background:#E7891C !important; color:#17161D !important; }
    .u-over    { background:#F692C2 !important; color:#17161D !important; }
    .u-esc     { background:#FF6E9C !important; color:#17161D !important; }
  }
</style>
</head>
<body class="gm-body" style="margin:0;padding:24px 12px;background:#F6F6F9;font-family:'Plus Jakarta Sans','Segoe UI',system-ui,-apple-system,'Helvetica Neue',Arial,sans-serif;">
<div class="gm-card" style="max-width:680px;margin:0 auto;padding:28px 30px;background:#FFFFFF;border:1px solid rgba(20,16,40,0.10);border-radius:12px;font-size:14px;line-height:1.55;">

  <p style="margin:0 0 14px"><span class="${u.cls}" style="display:inline-block;padding:4px 11px;border-radius:4px;background:${u.light};color:#FFFFFF;font-weight:700;font-size:11px;letter-spacing:0.04em;text-transform:uppercase">${u.label}</span></p>

  <h2 class="gm-h" style="margin:0 0 6px;font-size:19px;font-weight:700;color:#17161D">${o.title}</h2>
  <p class="gm-muted" style="margin:0 0 20px;font-size:13px;color:#5D5A6A">Cadence: ${o.cadence} &middot; Owner: ${o.owner} &middot; Last completed: ${last}</p>

  <p class="gm-h" style="margin:0 0 6px;font-weight:700;color:#17161D">Why you are receiving this</p>
  <div class="gm-quote" style="margin:0 0 20px;padding:12px 14px;background:#F4F3F8;border-left:3px solid #7215F4;border-radius:0 6px 6px 0">
    <span class="gm-t" style="color:#3B3946">The documented management system states: &ldquo;${o.documentClaim}&rdquo;</span><br>
    <span class="gm-muted" style="color:#5D5A6A">${rationale}</span>
  </div>

  <p class="gm-h" style="margin:0 0 6px;font-weight:700;color:#17161D">What is required</p>
  <p class="gm-t" style="margin:0 0 20px;color:#3B3946">${o.whatIsRequired}</p>

  <p class="gm-h" style="margin:0 0 6px;font-weight:700;color:#17161D">Evidence to retain</p>
  <ul class="gm-t" style="margin:0 0 20px;padding-left:20px;color:#3B3946">${o.evidenceRequired.map(e => `<li style="margin-bottom:4px">${e}</li>`).join("")}</ul>

  ${(o.supportedBy || []).length ? `<p class="gm-muted" style="margin:0 0 20px;color:#5D5A6A">Automated evidence already collected to support this review: <strong>${o.supportedBy.join(", ")}</strong>. Use it as the starting data set rather than gathering it by hand.</p>` : ""}

  <p class="gm-h" style="margin:0 0 6px;font-weight:700;color:#17161D">Controls satisfied</p>
  <p class="gm-muted" style="margin:0 0 20px;color:#5D5A6A">${frameworks.join("<br>")}</p>

  <p class="gm-h" style="margin:0 0 6px;font-weight:700;color:#17161D">Approval</p>
  <p class="gm-muted" style="margin:0 0 24px;color:#5D5A6A">Requires sign-off by: ${o.approver}</p>

  ${PORTAL ? `<p style="margin:0 0 24px"><a class="gm-btn" href="${PORTAL}/obligations/${o.id}" style="display:inline-block;padding:11px 20px;background:#7215F4;color:#FFFFFF;text-decoration:none;border-radius:6px;font-weight:700">Record completion</a></p>` : ""}

  <p class="gm-foot" style="margin:0;font-size:12px;color:#807D8E;border-top:1px solid rgba(20,16,40,0.10);padding-top:14px">
    GagaMuller compliance platform &middot; automated reminder &middot; evidence for ISO/IEC 27001:2022, ISO 9001:2015 and SOC 2.
    Completing this records dated, attributable evidence against the controls listed above.
  </p>
</div>
</body>
</html>`;
}

async function sendEmail(to, subject, html) {
  if (!SENDER) throw new Error("NOTIFY_SENDER not configured");
  const url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(SENDER)}/sendMail`;
  const r = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + (await graphToken()),
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: {
        subject,
        body: { contentType: "HTML", content: html },
        toRecipients: to.map(a => ({ emailAddress: { address: a } }))
      },
      saveToSentItems: true
    })
  });
  if (!r.ok) {
    const t = await r.text().catch(() => "");
    throw new Error(`sendMail ${r.status}: ${t.slice(0, 300)}`);
  }
}

async function postWebhook(item) {
  if (!WEBHOOK) return;
  await fetch(WEBHOOK, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      status: item.status,
      title: item.title,
      owner: item.obligation.owner,
      cadence: item.obligation.cadence,
      daysUntilDue: item.daysUntilDue,
      claim: item.obligation.documentClaim,
      controls: item.obligation.controls,
      portalUrl: PORTAL ? `${PORTAL}/obligations/${item.obligation.id}` : null
    })
  }).catch(() => {});   /* webhook failure must never block the email */
}

/**
 * Notify for one obligation. Recipients resolve from OBLIGATION_OWNERS
 * (id:email pairs) with NOTIFY_FALLBACK as the backstop, so a missing mapping
 * still reaches someone rather than silently dropping.
 */
async function notifyObligation(item, context) {
  const map = {};
  for (const pair of (process.env.OBLIGATION_OWNERS || "").split(",")) {
    const [k, v] = pair.split(":").map(s => (s || "").trim());
    if (k && v) map[k] = v;
  }
  const fallback = process.env.NOTIFY_FALLBACK;
  const to = [map[item.obligation.id] || fallback].filter(Boolean);

  if (!to.length) {
    context && context.log.warn(`no recipient for ${item.obligation.id}`);
    return { sent: false, reason: "no recipient" };
  }

  const subject = subjectFor(item);
  if (DRY_RUN) {
    context && context.log(`[dry run] would email ${to.join(", ")}: ${subject}`);
    return { sent: false, dryRun: true, to, subject };
  }

  await sendEmail(to, subject, bodyFor(item));
  await postWebhook(item);
  return { sent: true, to, subject };
}

module.exports = { notifyObligation, subjectFor, bodyFor };
