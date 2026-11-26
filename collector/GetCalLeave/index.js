/**
 * GET /api/cal/leave - approved leave from approved_leaves.csv, for tenant
 * members only. Rows that ended more than 30 days ago are dropped.
 */
const { requireTenantMember } = require('../shared/authorise');
const { readCalBlob } = require('../shared/calblob');
const { parseCsv, pick, isoDate } = require('../shared/calcsv');
const { cached } = require('../shared/calcache');

const TTL_MS = 30 * 60 * 1000;
const WINDOW_BACK_DAYS = 30;

let now = () => new Date();

async function load() {
  const rows = parseCsv(await readCalBlob('approved_leaves.csv'));
  const d = now();
  d.setUTCDate(d.getUTCDate() - WINDOW_BACK_DAYS);
  const cutoff = d.toISOString().slice(0, 10);
  const leave = rows
    .map(r => {
      let start = isoDate(pick(r, ['start_date', 'startdate', 'start', 'from', 'fromdate', 'leavestart', 'leavefrom']));
      let end = isoDate(pick(r, ['end_date', 'enddate', 'end', 'to', 'todate', 'leaveend', 'leaveto'])) || start;
      if (start && end && end < start) [start, end] = [end, start];
      const halfDay = String(pick(r, ['halfday', 'half_day', 'ishalfday'])).trim();
      const totalDays = String(pick(r, ['totaldays', 'total_days', 'days'])).trim();
      return {
        email: String(pick(r, ['email', 'mail', 'upn', 'userprincipalname'])).toLowerCase(),
        employeeId: String(pick(r, ['employee_id', 'employeeid', 'empid', 'payrollid'])).trim(),
        name: String(pick(r, ['full_name', 'fullname', 'name', 'employee', 'employeename', 'displayname'])).trim(),
        type: String(pick(r, ['leave_type', 'leavetype', 'leavetypes', 'type', 'category'])).trim() || 'Leave',
        halfDay: halfDay === '1' || /^(true|yes|y)$/i.test(halfDay),
        halfDaySlot: String(pick(r, ['halfdayslot', 'half_day_slot', 'slot'])).trim().toUpperCase(),
        totalDays: totalDays ? Number(totalDays) : null,
        start, end
      };
    })
    // The HR export carries only EmployeeId; the browser joins it to the roster.
    .filter(l => l.start && (l.email || l.employeeId || l.name))
    .filter(l => l.end >= cutoff)
    .sort((a, b) => a.start.localeCompare(b.start));
  return { leave, count: leave.length, at: now().toISOString() };
}

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  try {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=60' },
      body: await cached('leave', TTL_MS, load)
    };
  } catch (e) {
    context.log.error(`cal/leave: ${e && e.message}`);
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: { error: 'Could not load the calendar data.', retryable: true }
    };
  }
};

// Tests pin the clock; production never calls this.
module.exports._setNow = fn => { now = fn; };
