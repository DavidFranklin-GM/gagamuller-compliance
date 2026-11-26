/**
 * Cleans the Entra user directory before the org chart sees it.
 *
 * The live directory holds accounts that do not belong on a chart: admin and
 * backup mailboxes, duplicate and test accounts, other domains, and Uconia staff
 * who still have GagaMuller accounts. Doing this on the server means the browser
 * never receives the people it is not meant to show. Tree building and the
 * Managing Director fallback stay in the browser, because they are presentation.
 *
 * Pure: no Graph calls and no environment, so it is testable with plain arrays.
 */

const DOMAIN = 'gagamuller.com';

// Thomas Gillen moved to a background role in October 2026 but his account is
// still active. Dropping him from the CEO set leaves him with no manager, so the
// managerless rule removes him. Set true to show him beside Paddy again.
const SHOW_THOMAS_GILLEN = false;

// Uconia staff keep GagaMuller accounts until those are disabled. Once they are,
// the accountEnabled filter removes them and this can be switched off.
const HIDE_UCONIA = true;
const UCONIA_LEADS = ['dexter cottam', 'jason carey', "shane o'donnell", 'saoirse mulligan'];

/** Maps one Graph user (with $expand=manager) to the shape the chart uses. */
function mapUser(u) {
  const ext = u.onPremisesExtensionAttributes || {};
  return {
    id: u.id,
    name: u.displayName || '',
    email: (u.mail || '').toLowerCase(),
    role: u.jobTitle || '',
    dept: u.department || '',
    loc: u.usageLocation || '',
    country: u.country || '',
    office: u.officeLocation || '',
    level: ext.extensionAttribute1 || '',
    dottedEmail: (ext.extensionAttribute2 || '').toLowerCase(),
    mgrEmail: (u.manager && u.manager.mail ? u.manager.mail : '').toLowerCase()
  };
}

const norm = s => (s || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").trim();

function cleanDirectory(all) {
  let people = all.filter(p => (p.email || '').toLowerCase().endsWith('@' + DOMAIN));

  // The genuine CEO account is the one with reports; variant names are penalised
  // so an empty duplicate never wins.
  const reportCount = {};
  people.forEach(p => { if (p.mgrEmail) reportCount[p.mgrEmail] = (reportCount[p.mgrEmail] || 0) + 1; });
  const isVariant = p => /\bgb\b|\btest\b|backup|duplicate|\bextra\b|\bold\b|(^|\W)zz/i.test((p.name || '') + ' ' + (p.email || ''));
  const score = p =>
    (reportCount[(p.email || '').toLowerCase()] || 0) * 1000
    + (p.dept ? 20 : 0) + (p.office ? 10 : 0) + (p.role ? 5 : 0)
    - (isVariant(p) ? 500 : 0);
  const pickBest = re => people.filter(p => re.test(p.name || '')).sort((a, b) => score(b) - score(a))[0] || null;

  const paddy = pickBest(/(?=.*paddy)(?=.*ryan)/i);
  const thomas = SHOW_THOMAS_GILLEN ? pickBest(/(?=.*thomas)(?=.*gillen)/i) : null;
  const ceos = [paddy, thomas].filter(Boolean);

  people = people.filter(p => ceos.includes(p) || p.mgrEmail);

  if (HIDE_UCONIA) {
    // The browser original detached the MD from his Entra manager before painting Uconia; if that manager were ever a lead the MD's subtree would vanish here. Accepted as very unlikely.
    const leads = new Set(UCONIA_LEADS.map(norm));
    const byEmail = new Map(people.map(p => [p.email.toLowerCase(), p]));
    // Walk up the manager chain rather than down the tree: a person is hidden if
    // they or anyone above them is a lead. The seen set stops a manager cycle.
    const hidden = p => {
      const seen = new Set();
      for (let c = p; c && !seen.has(c); c = byEmail.get(c.mgrEmail)) {
        if (leads.has(norm(c.name))) return true;
        seen.add(c);
      }
      return false;
    };
    people = people.filter(p => !hidden(p));
  }

  return { people, ceoEmails: ceos.map(c => c.email.toLowerCase()) };
}

module.exports = { mapUser, cleanDirectory, DOMAIN, SHOW_THOMAS_GILLEN, HIDE_UCONIA, UCONIA_LEADS };
