/**
 * GET /api/cal/birthdays - employee birthdays from employee_dob.csv, for tenant
 * members only. Only MM-DD is returned; the birth year never leaves the server.
 */
const { requireTenantMember } = require('../shared/authorise');
const { readCalBlob } = require('../shared/calblob');
const { parseCsv, pick, monthDay } = require('../shared/calcsv');
const { cached } = require('../shared/calcache');

const TTL_MS = 60 * 60 * 1000;

async function load() {
  const rows = parseCsv(await readCalBlob('employee_dob.csv'));
  const birthdays = rows
    .map(r => ({
      employeeId: String(pick(r, ['employee_id', 'employeeid', 'empid', 'payrollid'])).trim(),
      email: String(pick(r, ['email', 'mail', 'upn', 'userprincipalname'])).toLowerCase(),
      name: String(pick(r, ['full_name', 'fullname', 'name', 'employee', 'displayname'])).trim(),
      birthday: monthDay(pick(r, ['birth_date', 'birthdate', 'dateofbirth', 'date_of_birth', 'dob', 'birthday']))
    }))
    // A usable row has a birthday we could parse and at least one match key.
    .filter(b => b.birthday && (b.employeeId || b.email || b.name));
  return { birthdays, count: birthdays.length, at: new Date().toISOString() };
}

module.exports = async function (context, req) {
  if (!(await requireTenantMember(context, req))) return;
  try {
    context.res = {
      status: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=60' },
      body: await cached('birthdays', TTL_MS, load)
    };
  } catch (e) {
    context.log.error(`cal/birthdays: ${e && e.message}`);
    context.res = {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Retry-After': '5' },
      body: { error: 'Could not load the calendar data.', retryable: true }
    };
  }
};
