/**
 * Daily check that every collector is still running on schedule.
 *
 * The collection-failure alert catches a collector that errors. Nothing catches
 * one that simply stops - and a register with a silent gap in it is the failure
 * the whole design is built to prevent, because SOC 2 Type II and ISO
 * surveillance both assess operation over a period and that evidence cannot be
 * created retrospectively.
 *
 * See shared/freshness.js for why this is a function rather than a log-query
 * alert (Azure caps scheduled query windowSize at 2 days; the identity
 * collector runs weekly).
 *
 * Logs at error level so the existing alert rule picks it up. Does not throw:
 * a stale collector is a finding to report, not a failure of this function, and
 * throwing would additionally trip the failure alert with a misleading cause.
 */

const state = require("../shared/state");
const { staleCollectors, describe } = require("../shared/freshness");

module.exports = async function (context) {
  const [lastCollected, started] = await Promise.all([
    state.lastCollected(),
    state.collectionStarted()
  ]);

  const stale = staleCollectors(lastCollected, new Date(), { started });

  if (!stale.length) {
    const n = Object.keys(lastCollected || {}).length;
    context.log(`collection freshness: all ${n} collector(s) within tolerance`);
    return;
  }

  for (const s of stale) context.log.error(describe(s));
  context.log.error(
    `collection freshness: ${stale.length} collector(s) STALE - evidence gaps cannot be backfilled`
  );
};
