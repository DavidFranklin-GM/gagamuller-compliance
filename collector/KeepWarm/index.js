/**
 * Keeps a host instance resident so the portal does not pay a cold start.
 *
 * WHY THIS EXISTS
 * On the Y1 consumption plan the host unloads when idle. Measured on 28 July
 * 2026: a first request to /api/access took 14,762ms and the browser aborted it
 * (HTTP 499); GetDocuments took 9,203ms on its first call and 32ms thereafter.
 * Warm, every endpoint answers in 5-70ms. The problem is entirely instance
 * startup, not the code.
 *
 * A 5-minute timer is enough to keep an instance alive. It costs roughly 8,600
 * executions a month against a 1,000,000 free grant, so the meaningful cost is
 * zero.
 *
 * This is a mitigation, not a fix. Flex Consumption removes cold starts
 * properly and costs less than Premium; that is the right destination once the
 * platform work settles. Until then this is what stops a compliance reviewer
 * being told they have no access because a host was asleep.
 *
 * Deliberately does no work and touches no dependency. Anything it called would
 * become a thing that can fail every five minutes and fill the log with noise
 * the collection-failure alert would then have to distinguish from real faults.
 */

module.exports = async function (context) {
  /* Verbose, not info: this fires 288 times a day and must not drown the
     collector output that someone actually reads. */
  context.log.verbose('keepwarm');
};
