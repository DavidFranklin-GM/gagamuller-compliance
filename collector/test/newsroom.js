/**
 * Tests for the intranet document feed behind the hub's carousel.
 *
 * The case that matters most is the one where SharePoint cannot be read. The
 * collector holds Sites.Selected, which grants nothing until a named site is
 * granted to it, so "the home site has not been granted yet" is the NORMAL
 * state until a SharePoint administrator runs the grant - and it must degrade
 * to news-only rather than taking the hero panel down with it.
 *
 * Graph is stubbed at fetch, so this needs no tenant and no credential.
 *
 * Run: node collector/test/newsroom.js
 */

const assert = require('assert');
const Module = require('module');

/* Same reason as test/access.js: without this, DefaultAzureCredential finds the
   developer's az login and the test quietly exercises a live credential. */
const realLoad = Module._load;
Module._load = function (request) {
  if (request === '@azure/identity') {
    return { DefaultAzureCredential: class { async getToken() { return { token: 'stub', expiresOnTimestamp: Date.now() + 3600e3 }; } } };
  }
  return realLoad.apply(this, arguments);
};

let fails = 0;
function check(name, ok, detail) {
  if (ok) { console.log('PASS  ' + name); return; }
  fails++;
  console.log('FAIL  ' + name + (detail === undefined ? '' : '   ' + JSON.stringify(detail)));
}

const DAY = 86400000;
function iso(offsetDays) { return new Date(Date.now() - offsetDays * DAY).toISOString(); }

/* A listing shaped the way Graph returns one. */
function children(extra) {
  return {
    value: [
      { id: '1', name: 'HR001-HR Portal-User Guide.docx', webUrl: 'https://sp/1', size: 1503912, lastModifiedDateTime: iso(0), file: {} },
      { id: '2', name: 'HR-002-HR Portal-Performance Review User Guide.docx', webUrl: 'https://sp/2', size: 1240048, lastModifiedDateTime: iso(1), file: {} },
      { id: '3', name: 'Archive',                                            lastModifiedDateTime: iso(1),   folder: { childCount: 3 } },
      { id: '4', name: 'notes.exe',                 webUrl: 'https://sp/4', size: 10,     lastModifiedDateTime: iso(1),   file: {} },
      { id: '5', name: 'Handbook 2024.docx',        webUrl: 'https://sp/5', size: 90000,  lastModifiedDateTime: iso(400), file: {} }
    ].concat(extra || [])
  };
}

function stub(mode) {
  globalThis.fetch = async function (url) {
    const u = String(url);
    if (mode === 'nogrant') {
      return { ok: false, status: 403, text: async () => JSON.stringify({ error: { message: 'Access denied' } }) };
    }
    if (u.includes('/shares/') && u.includes('/children')) {
      const body = children();
      return { ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) };
    }
    return { ok: true, status: 200, json: async () => ({ value: [] }), text: async () => '{"value":[]}' };
  };
}

(async function () {
  /* 1. The happy path: a readable library. */
  {
    stub('ok');
    delete require.cache[require.resolve('../shared/newsroom')];
    const { recentDocuments } = require('../shared/newsroom');
    const r = await recentDocuments();

    check('reads documents when the site is granted', r.unavailable === false && r.documents.length > 0, r);
    const titles = r.documents.map(d => d.title);
    check('folders are not listed as documents', !titles.includes('Archive'), titles);
    check('unknown file types are skipped', !titles.some(t => /notes/.test(t)), titles);
    check('the age filter is off by default, so a curated folder keeps its contents',
          titles.some(t => /Handbook 2024/.test(t)), titles);
    check('the extension is stripped and hyphens become separators',
          titles.includes('HR001 · HR Portal · User Guide'), titles);
    /* The code is an identifier, not two words. Splitting "HR-002" renames a
       controlled document, which is the kind of tidying nobody asked for. */
    check('a hyphenated document code is left intact',
          titles.includes('HR-002 · HR Portal · Performance Review User Guide'), titles);
    check('the kind is carried separately',
          r.documents.every(d => typeof d.kind === 'string' && d.kind.length), r.documents);
    check('newest first', /HR001/.test(r.documents[0].title), titles);
    check('every document has a date and a link',
          r.documents.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.url), r.documents);
  }

  /* 2. The site has not been granted, which is the state until an admin runs
     the grant script. The hub must still render. */
  {
    stub('nogrant');
    delete require.cache[require.resolve('../shared/newsroom')];
    const { recentDocuments } = require('../shared/newsroom');
    const r = await recentDocuments();

    check('an ungranted site does not throw', Array.isArray(r.documents), r);
    check('an ungranted site returns no documents', r.documents.length === 0, r);
    check('an ungranted site says so', r.unavailable === true && !!r.reason, r);
  }

  /* 3. The endpoint wrapper: anonymous callers get a body, not a 500. */
  {
    stub('ok');
    delete require.cache[require.resolve('../shared/newsroom')];
    const handler = require('../GetNews');
    const ctx = { res: null };
    await handler(ctx, { headers: {} });
    check('anonymous caller gets 200 with an empty list',
          ctx.res.status === 200 && ctx.res.body.authenticated === false &&
          ctx.res.body.documents.length === 0, ctx.res && ctx.res.body);
  }

  console.log(fails ? '\n' + fails + ' FAILED' : '\nall green');
  process.exit(fails ? 1 : 0);
})();
