/**
 * Is each collector still running on schedule?
 *
 * WHY THIS IS NEEDED AT ALL
 * The existing alert fires when a collector logs an error. It cannot fire when
 * a collector simply stops - a wedged host, a broken deployment, a disabled
 * trigger - because silence produces no log line to match. That is the failure
 * mode the design calls the one that matters: "a silent gap in the register",
 * evidence that cannot be created retrospectively, and a register that looks
 * healthy right up until an auditor asks for the missing months.
 *
 * WHY NOT A LOG-QUERY ALERT
 * The obvious fix is a scheduled query rule saying "no successful run in 8
 * days". Azure caps scheduled query rule windowSize at 2 days, and the identity
 * collector runs weekly, so the window cannot span the cadence. Rather than
 * bend the schedule to fit the alerting product, the app checks its own
 * freshness daily and logs an error when it finds itself stale; a short-window
 * alert then catches that log line, which is well within the 2-day limit.
 *
 * Pure: no I/O, no configuration. `now` is injected so the boundaries are
 * testable rather than dependent on when the suite happens to run.
 */

const { COLLECTORS, CADENCE_DAYS } = require('./controls');

/* How far past its cadence a collector may drift before it is called stale.
   1.5x rather than 1.0: a weekly collector that runs on Monday is 7 days old
   every Monday morning before it fires again, and alerting on that would train
   people to ignore the alert. */
const GRACE_MULTIPLIER = 1.5;

/* Below this, a missed run is not yet worth waking anyone. A daily collector
   silent for 36 hours is a blip; silent for three days is a fault. */
const MIN_GRACE_DAYS = 2;

function toleranceDays(cadence) {
  const period = CADENCE_DAYS[cadence] || 366;
  return Math.max(MIN_GRACE_DAYS, Math.round(period * GRACE_MULTIPLIER));
}

/**
 * @param {object} lastCollected  { collectorId: ISO timestamp } - as returned
 *                                by state.lastCollected()
 * @param {Date}   now
 * @param {object} opts           { started } first-ever collection timestamp;
 *                                collectors are not judged stale before the
 *                                register has anything in it at all
 * @returns {Array} one entry per collector that is overdue
 */
function staleCollectors(lastCollected = {}, now = new Date(), opts = {}) {
  const out = [];

  for (const c of Object.values(COLLECTORS)) {
    const tolerance = toleranceDays(c.cadence);
    const lastIso = lastCollected[c.id];

    if (!lastIso) {
      /* Never collected. Only a fault once collection has demonstrably started
         for something - otherwise a fresh deployment reports every collector as
         stale before its first scheduled run, which is noise, not a finding. */
      if (!opts.started) continue;
      const daysSinceStart = Math.floor((now - new Date(opts.started)) / 86400000);
      if (daysSinceStart > tolerance) {
        out.push({ id: c.id, title: c.title, cadence: c.cadence, tolerance, daysSince: null, neverRun: true });
      }
      continue;
    }

    const daysSince = Math.floor((now - new Date(lastIso)) / 86400000);
    if (daysSince > tolerance) {
      out.push({ id: c.id, title: c.title, cadence: c.cadence, tolerance, daysSince, neverRun: false, lastIso });
    }
  }

  return out.sort((a, b) => (b.daysSince || 1e9) - (a.daysSince || 1e9));
}

/**
 * The log line for a stale collector.
 *
 * Contains the literal token COLLECTION STALE, which the alert rule in
 * infra/main.bicep matches on. Changing this string means changing that rule -
 * they are a pair, and the alert is the only reason this text is stable.
 */
function describe(s) {
  return s.neverRun
    ? `COLLECTION STALE: ${s.id} has never run, and collection started more than ${s.tolerance} days ago`
    : `COLLECTION STALE: ${s.id} last ran ${s.daysSince} days ago (cadence ${s.cadence}, tolerance ${s.tolerance} days)`;
}

module.exports = { staleCollectors, describe, toleranceDays, GRACE_MULTIPLIER, MIN_GRACE_DAYS };
