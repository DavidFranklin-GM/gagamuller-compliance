/**
 * GET /api/calendar?file=employees|employeeleave - the staff calendar CSVs, for
 * tenant members only. The gate runs first so an anonymous caller gets 401 (not
 * 400) and no request without a valid member reaches storage.
 */
const { requireTenantMember } = require('../shared/authorise');
const { readCalendarFile, FILES } = require('../shared/calendarstore');

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  const file = req.query && req.query.file;
  if (typeof file !== 'string' || !Object.prototype.hasOwnProperty.call(FILES, file)) {
    context.res = {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: { error: 'Unknown file.' }
    };
    return;
  }
  try {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
      body: await readCalendarFile(file)
    };
  } catch (e) {
    context.log.error('calendar read failed: ' + e.message);
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: { error: 'Could not load the calendar data.', retryable: true }
    };
  }
};
