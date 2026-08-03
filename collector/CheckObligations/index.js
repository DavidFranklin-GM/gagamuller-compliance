/**
 * Daily obligation check: chase the manual reviews, and flag any document claim
 * that has stopped being true.
 *
 * This is the counterpart to automated collection. Collection proves the
 * technical controls; this proves the human ones happened - and, critically,
 * keeps the document set honest. A polished policy claiming quarterly access
 * reviews is an asset while the reviews happen and a manufactured nonconformity
 * the moment they stop. This function is what prevents the second outcome.
 *
 * It never marks anything complete by itself. Only a person can attest, and the
 * attestation records who and when.
 */

const { OBLIGATIONS, statusOf, daysUntilDue, unsupportedClaims } = require("../shared/obligations");
const { notifyObligation } = require("../shared/notify");
const state = require("../shared/state");

const STATE_TABLE = process.env.NOTIFY_STATE_TABLE || "NotifyState";

/**
 * Suppress repeat notifications so reminders stay meaningful. One notification
 * per obligation per status band per 7 days - frequent enough to chase, rare
 * enough that people keep reading them.
 *
 * WHY THE CHECK AND THE RECORD ARE SEPARATE
 * They used to be one function that wrote the timestamp as a side effect of
 * being asked. Two consequences, both silent:
 *
 *   - A dry run consumed the window. The point of a dry run is to see what
 *     would happen without anything happening, and instead it muted fifteen
 *     obligations for a week. Monday's run reported "15 needing attention,
 *     0 notified" for exactly this reason.
 *   - A failed send consumed it too, so the one person who needed telling was
 *     not told, and would not be for another seven days.
 *
 * The window is now recorded only when a reminder actually left the building.
 */
const SUPPRESSION_DAYS = 7;

async function recentlyNotified(obligationId, status, now = Date.now()) {
  const client = await state.ensure(STATE_TABLE);
  try {
    const e = await client.getEntity(obligationId, status);
    return (now - Date.parse(e.lastNotifiedAt)) / 86400000 < SUPPRESSION_DAYS;
  } catch {
    return false;                      /* never notified for this band */
  }
}

async function recordNotified(obligationId, status) {
  const client = await state.ensure(STATE_TABLE);
  await client.upsertEntity(
    { partitionKey: obligationId, rowKey: status, lastNotifiedAt: new Date().toISOString() },
    "Replace"
  );
}

/* Highest urgency first, so a backlog drains in the order that matters. */
const RANK = { ESCALATED: 0, OVERDUE: 1, DUE_SOON: 2, BASELINE: 3, OK: 4 };

module.exports = async function (context, myTimer) {
  const completions = await state.completions();
  const due = [];
  const notified = [];

  /* Cap notifications per run. On day one every obligation needs a baseline;
     mailing fifteen at once guarantees they are all ignored. A small daily
     queue gets worked through, which is the outcome we actually want. */
  const maxPerRun = Number(process.env.NOTIFY_MAX_PER_RUN || 3);

  const pending = Object.values(OBLIGATIONS)
    .map(o => {
      const last = completions[o.id] || null;
      return {
        obligation: o,
        title: o.title,
        status: statusOf(o, last),
        lastCompleted: last,
        daysUntilDue: daysUntilDue(o, last)
      };
    })
    .filter(i => i.status !== "OK")
    .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.daysUntilDue ?? 0) - (b.daysUntilDue ?? 0));

  for (const item of pending) {
    const o = item.obligation;
    due.push({ id: o.id, status: item.status, daysUntilDue: item.daysUntilDue, owner: o.owner });

    if (notified.length >= maxPerRun) continue;      /* still counted, just not mailed today */
    if (await recentlyNotified(o.id, item.status)) continue;

    try {
      const r = await notifyObligation(item, context);
      /* Only a reminder that was actually sent starts the quiet period. A dry
         run reports what it would do and changes nothing. */
      if (r.sent) await recordNotified(o.id, item.status);
      notified.push({ id: o.id, status: item.status, ...r });
    } catch (e) {
      context.log.error(`notify failed for ${o.id}: ${e && e.message}`);
    }
  }

  /* Document claims no longer backed by a completed obligation. Surfacing these
     is the whole point: it means the document set cannot drift into fiction
     without someone being told. */
  const unsupported = unsupportedClaims(completions);
  if (unsupported.length) {
    context.log.warn(
      `${unsupported.length} document claim(s) currently UNSUPPORTED by a completed review:`
    );
    for (const u of unsupported) {
      context.log.warn(`  [${u.status}] ${u.obligation} (${u.owner}) - "${u.claim}"`);
    }
  }

  context.log(
    `obligations: ${Object.keys(OBLIGATIONS).length} tracked, ${due.length} needing attention, ` +
    `${notified.length} notified (cap ${maxPerRun}), ${unsupported.length} unsupported claim(s)`
  );
};
