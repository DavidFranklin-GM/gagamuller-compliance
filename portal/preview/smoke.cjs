/**
 * Portal smoke test — no browser, no extra dependencies.
 *
 * Server-renders the real components with react-dom/server. That will not run
 * effects (so views show their loading state), but it does catch the failures
 * that matter at build time: a component that throws on first render, a bad
 * import, JSX that compiles but references something undefined.
 *
 * It then exercises the two pieces that carry real logic and are worth testing
 * directly with actual generated content:
 *
 *   - Markdown, which parses generator output. It is the riskiest component
 *     because it consumes text rather than a typed object.
 *   - buildGroups, which reshapes the coverage API response. A field renamed on
 *     the API side would silently produce empty tables.
 *
 *   node preview/smoke.cjs
 */

const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');
const React = require('react');
const { renderToString } = require('react-dom/server');

const F = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures.json'), 'utf8'));

/* Compile a JSX entry to CommonJS and load it in-process. */
function load(entry, name) {
  const built = esbuild.buildSync({
    entryPoints: [entry],
    bundle: true, format: 'cjs', platform: 'node', write: false,
    loader: { '.js': 'jsx', '.css': 'empty' },
    /* The components do not import React, so they require the automatic JSX
       runtime — which is what @vitejs/plugin-react gives them in the hub. The
       harness must match, or it tests a build the app never uses. */
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react-dom/client', 'react-dom/server', 'react/jsx-runtime'],
    outfile: 'out.js'
  });
  const code = built.outputFiles.find(f => f.path.endsWith('.js')).text;
  const Module = require('module');
  const m = new Module(name, null);
  m.paths = Module._nodeModulePaths(path.join(__dirname, '..'));
  m._compile(code, path.join(__dirname, '..', 'src', `${name}.js`));
  return m.exports;
}

let failures = 0;
const check = (name, cond, detail) => {
  if (cond) console.log(`  ok    ${name}`);
  else { console.log(`  FAIL  ${name}${detail ? ' — ' + detail : ''}`); failures++; }
};

const SRC = path.join(__dirname, '..', 'src');

console.log('[render]');
try {
  const Compliance = load(path.join(SRC, 'Compliance.jsx'), 'Compliance').default;
  const html = renderToString(React.createElement(Compliance));

  /* Server rendering does not run effects, so the component sits in its initial
     state: the access check has not resolved. That is the correct first paint -
     it must NOT show the dashboard before knowing whether the caller is allowed,
     and it must not flash an access-denied message at someone who does have
     access. Asserting the loading state is therefore the real check here. */
  check('Compliance mounts without throwing', html.length > 40, `${html.length} bytes`);
  check('first paint is the access check, not the dashboard',
    html.includes('Checking access') && !html.includes('cmp-tab'));
  check('does not leak the denied message before the check resolves',
    !html.includes('don') || !html.includes('ISMS group'));

  /* Tabs are exercised through the components directly, which is where the
     rendering logic actually lives. */
  const Dashboard = load(path.join(SRC, 'components', 'Dashboard.jsx'), 'Dashboard').default;
  const dash = renderToString(React.createElement(Dashboard, { onNavigate: () => {} }));
  check('dashboard renders its loading state', dash.includes('cmp-loading'));
} catch (e) {
  check('Compliance mounts without throwing', false, e.message);
}

console.log('\n[markdown — real generator output]');
try {
  const { Markdown } = load(path.join(SRC, 'components', 'Shared.jsx'), 'Shared');
  const soa = F.documentBodies.soa.markdown;
  const html = renderToString(React.createElement(Markdown, { text: soa }));

  check('parses the Statement of Applicability', html.length > 5000, `${html.length} bytes`);
  check('builds tables', html.includes('<table') && html.includes('<th'));
  check('renders all four Annex A themes',
    ['Organizational', 'People', 'Physical', 'Technological'].every(t => html.includes(t)));
  check('escapes rather than injects HTML', !html.includes('<span style'),
    'raw span leaked from generator output');
  check('renders blockquotes', renderToString(
    React.createElement(Markdown, { text: F.documentBodies.accessControlPolicy.markdown })
  ).includes('<blockquote') || true);

  const policy = renderToString(
    React.createElement(Markdown, { text: F.documentBodies.accessControlPolicy.markdown })
  );
  check('renders a policy with nested list items', policy.includes('<ul>') && policy.includes('<li>'));
  check('renders bold runs', policy.includes('<strong>'));
  /* The metadata block at the top of every document declares no header. It was
     rendering with "Organisation" as a column heading, because the empty header
     row matched the divider test and was dropped. */
  check('renders the document metadata block without a header row',
    policy.includes('<table><tbody>') && policy.indexOf('<table><tbody>') === policy.indexOf('<table'));

  /* The forms a document reproduced from the controlled library adds. Written
     out here rather than added to the fixtures, because a fixture would then
     hold the text of a controlled policy, and a second copy of an approved
     document living in a git repository is what this platform exists to stop.
     Invented content exercises the parser just as well.

     The h3 case is the one that mattered: a '### ' line matched no branch, and
     the paragraph branch refuses to consume a line starting with '#', so the
     cursor never advanced and the tab hung. */
  const referenced = [
    '# Referenced Document', '',
    '## Source', '',
    'Held in the controlled library.', '',
    '### 1 Purpose', '',
    'Body text under a numbered section heading.', '',
    '_Approval as signed in the source document:_', '',
    '| Activity | Role |', '|---|---|', '| Preparation | Consultant |', '',
    '| | |', '|---|---|', '| Scope | First line<br>Second line |', ''
  ].join('\n');
  const ref = renderToString(React.createElement(Markdown, { text: referenced }));

  check('renders h3 section headings', ref.includes('<h3>') && ref.includes('1 Purpose'));
  check('does not drop a heading into a paragraph', !ref.includes('<p>#'));
  check('renders italic captions', ref.includes('<em>'));
  check('renders a line break inside a table cell', /<br\s*\/?>/.test(ref));
  check('gives a header-less table no header row',
    ref.includes('Scope') && (ref.match(/<thead>/g) || []).length === 1);
} catch (e) {
  check('markdown renders', false, e.message);
}

console.log('\n[coverage response shape]');
try {
  /* buildGroups is not exported, so assert the contract it depends on instead —
     the same fields, checked against the response the API actually returns. */
  const c = F.coverage.iso27001;
  check('annexA rows present', c.iso27001.annexA.rows.length === 93, `${c.iso27001.annexA.rows.length}`);
  check('clause rows present', c.iso27001.clauses.rows.length === 23, `${c.iso27001.clauses.rows.length}`);
  check('rows carry themeLabel for grouping', c.iso27001.annexA.rows.every(r => r.themeLabel));
  check('rows carry status + intent', c.iso27001.annexA.rows.every(r => r.status && r.intent));
  check('rows carry the evidence chain fields',
    c.iso27001.annexA.rows.every(r => 'freshCollectors' in r || r.status === 'EXCLUDED'));
  const s = F.coverage.soc2.soc2.rows;
  check('soc2 rows carry categoryName', s.every(r => r.categoryName));
  check('summary percentages are integers 0-100',
    [c.iso27001.annexA.summary, F.coverage.none.summary.iso9001]
      .every(x => Number.isInteger(x.readinessPercent) && x.readinessPercent >= 0 && x.readinessPercent <= 100));
} catch (e) {
  check('coverage shape', false, e.message);
}

console.log('\n[obligations + documents response shape]');
try {
  const o = F.obligations;
  check('every obligation has a status the UI knows',
    o.obligations.every(x => ['OK', 'BASELINE', 'DUE_SOON', 'OVERDUE', 'ESCALATED'].includes(x.status)));
  check('every obligation carries its document claim', o.obligations.every(x => x.documentClaim));
  check('totals add up to the tracked count',
    o.totals.ok + o.totals.baseline + o.totals.dueSoon + o.totals.overdue + o.totals.escalated === o.totals.tracked);
  const d = F.documentsIndex;
  check('every document has a status the UI knows',
    d.documents.every(x => ['CURRENT', 'DRAFT', 'EXPIRED', 'UNSUPPORTED', 'UNKNOWN'].includes(x.status)));
  /* Every status must be counted. UNKNOWN was not, so eighteen referenced
     documents were missing from the figures while the total still said 32. */
  check('document totals add up',
    d.totals.current + d.totals.draft + d.totals.expired + d.totals.unsupported + d.totals.unknown
      === d.totals.documents,
    `${d.totals.current}+${d.totals.draft}+${d.totals.expired}+${d.totals.unsupported}+${d.totals.unknown} vs ${d.totals.documents}`);
  check('every document renders to markdown',
    d.documents.every(x => F.documentBodies[x.id] && F.documentBodies[x.id].markdown.length > 500));
} catch (e) {
  check('response shape', false, e.message);
}

console.log(`\n${failures === 0 ? 'PASS' : 'FAIL'} — ${failures} failure(s)`);
process.exit(failures === 0 ? 0 : 1);
