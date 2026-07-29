#!/usr/bin/env node
/**
 * Import the controlled ISMS library into the app's document model.
 *
 * WHY AN IMPORTER RATHER THAN RETYPING
 * The SharePoint library holds 15 policies, 16 procedures and 28 forms that are
 * already written, already mapped to clauses and Annex A controls, and already
 * in front of a certification body. Re-authoring that content in the app would
 * produce a second version of every statement and a document control problem
 * (Clause 7.5.3). Importing it means the app renders what the ISMS actually
 * says, in the app's format, from one source.
 *
 * WHAT IT NORMALISES
 * 30 of the 31 policies and procedures name "Nalitec Complete Consultancy Ltd"
 * - the consultancy template they were built from was never rebranded. Only the
 * Privacy Policy says GagaMuller. Confirmed 29 July 2026 that GagaMuller is
 * correct, so the org name is substituted on import.
 *
 * This does NOT fix the source documents. The SharePoint library still names
 * Nalitec and still goes to the 2026 recertification saying so. That is a
 * separate remediation, and this importer is not a substitute for it.
 *
 * Usage:
 *   node tools/import-isms.js --src "C:/ISO27001-ISMS" --out tools/imported
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

/* Longest form first so "Nalitec Complete Consultancy Ltd" is not left as
   "GagaMuller Complete Consultancy Ltd". The bare form matters too: several
   documents say "Nalitec's" with a curly apostrophe, which an exact
   company-name match misses entirely. */
const ORG_PATTERNS = [
  [/Nalitec\s+Complete\s+Consultancy\s+(?:Ltd|Limited)\.?/gi, 'GagaMuller'],
  [/\bNalitec\b/gi, 'GagaMuller']
];
const ORG_TO = 'GagaMuller';

/* ── docx reading ─────────────────────────────────────────────────────────
   A .docx is a zip; word/document.xml holds the body. Word fragments text
   across runs for revision ids and spell-check state, so a visible phrase is
   often not contiguous in the XML - everything below works at paragraph level
   and re-joins runs rather than matching across them. */

function documentXml(file) {
  return execFileSync('unzip', ['-p', file, 'word/document.xml'], {
    encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
  });
}

const decode = s => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&amp;/g, '&');

/** Visible text of one <w:p>, runs re-joined, tabs and breaks flattened. */
function paraText(xml) {
  const parts = [];
  const re = /<w:(t|delText)(?:\s[^>]*)?>([\s\S]*?)<\/w:\1>|<w:tab\s*\/>|<w:br\s*\/>/g;
  let m;
  while ((m = re.exec(xml))) parts.push(m[2] === undefined ? ' ' : decode(m[2]));
  return parts.join('').replace(/\s+/g, ' ').trim();
}

/** Built-in style name, used to tell headings from body text. */
function paraStyle(xml) {
  const m = xml.match(/<w:pStyle\s+w:val="([^"]+)"/);
  return m ? m[1] : '';
}

const headingLevel = style => {
  const m = /^Heading(\d)$/i.exec(style) || /^berschrift(\d)$/i.exec(style);
  return m ? Number(m[1]) : (/^Title$/i.test(style) ? 0 : null);
};

/**
 * Split the body into an ordered stream of blocks: paragraphs and tables.
 * Tables matter here because the whole control block - version, classification,
 * approvals, change register - is expressed as tables in the house template.
 */
function blocks(xml) {
  const body = (xml.match(/<w:body[\s\S]*?<\/w:body>/) || [xml])[0];
  const out = [];
  const re = /<w:tbl[\s>][\s\S]*?<\/w:tbl>|<w:p[\s>][\s\S]*?<\/w:p>|<w:p\s*\/>/g;
  let m;
  while ((m = re.exec(body))) {
    const chunk = m[0];
    if (chunk.startsWith('<w:tbl')) {
      out.push({ kind: 'table', rows: tableRows(chunk) });
    } else {
      const text = paraText(chunk);
      const style = paraStyle(chunk);
      if (text) out.push({ kind: 'para', text, style, heading: headingLevel(style) });
    }
  }
  return out;
}

function tableRows(xml) {
  const rows = [];
  const rowRe = /<w:tr[\s>][\s\S]*?<\/w:tr>/g;
  let r;
  while ((r = rowRe.exec(xml))) {
    const cells = [];
    const cellRe = /<w:tc[\s>][\s\S]*?<\/w:tc>/g;
    let c;
    while ((c = cellRe.exec(r[0]))) {
      const paras = [];
      const pRe = /<w:p[\s>][\s\S]*?<\/w:p>|<w:p\s*\/>/g;
      let p;
      while ((p = pRe.exec(c[0]))) { const t = paraText(p[0]); if (t) paras.push(t); }
      cells.push(paras.join('\n'));
    }
    if (cells.some(x => x)) rows.push(cells);
  }
  return rows;
}

/* ── house template ───────────────────────────────────────────────────────
   Reference Number / Version / Version Date / Classification, then a
   Prepared-Reviewed-Approved table, then a Change Register, then the body. */

const LABELS = {
  'reference number': 'referenceNumber',
  'version': 'version',
  'version date': 'versionDate',
  'classification': 'classification'
};

function controlBlock(bs) {
  const meta = {};
  const approvals = [];
  const changes = [];

  for (const b of bs) {
    if (b.kind !== 'table') continue;
    for (const row of b.rows) {
      const key = (row[0] || '').toLowerCase().trim().replace(/:$/, '');

      if (LABELS[key] && meta[LABELS[key]] === undefined) {
        meta[LABELS[key]] = (row[1] || '').trim();
      }
      if (/^(prepared|reviewed|approved) by$/.test(key)) {
        approvals.push({
          stage: key.replace(/ by$/, ''),
          responsibility: (row[1] || '').trim(),
          signature: (row[2] || '').trim()
        });
      }
      /* change register rows start with a version number */
      if (/^\d{1,3}$/.test(key) && row.length >= 4) {
        changes.push({
          version: key,
          issueDate: (row[1] || '').trim(),
          description: (row[2] || '').trim(),
          changedBy: (row[3] || '').trim(),
          approvedBy: (row[4] || '').trim()
        });
      }
    }
  }
  return { meta, approvals, changes };
}

/** Labelled single-row blocks such as Scope Statement and References. */
function labelled(bs, label) {
  const want = label.toLowerCase();
  for (const b of bs) {
    if (b.kind !== 'table') continue;
    for (const row of b.rows) {
      if ((row[0] || '').toLowerCase().trim().replace(/:$/, '') === want) {
        return (row[1] || '').trim();
      }
    }
  }
  /* also accept it as a heading followed by paragraphs */
  const i = bs.findIndex(b => b.kind === 'para' && b.text.toLowerCase().replace(/:$/, '') === want);
  if (i === -1) return '';
  const acc = [];
  for (let j = i + 1; j < bs.length; j++) {
    if (bs[j].kind !== 'para') break;
    if (bs[j].heading !== null) break;
    acc.push(bs[j].text);
  }
  return acc.join('\n');
}

/**
 * Body sections.
 *
 * There are two house templates and they mark sections differently. Policies
 * use a "Policy Statements" block with unnumbered titles; procedures use
 * numbered capitals ("5. RESPONSIBILITY", "6.1. Audit Program"). Neither
 * applies Word Heading styles consistently, so style alone finds almost
 * nothing - an earlier version of this keyed off "Policy Statements" and
 * silently dropped the body of 182 of 223 documents.
 *
 * So: take everything after the control tables, and recognise a heading by any
 * of the three signals actually present in these files.
 */
const NUMBERED = /^\d+(\.\d+)*\.?\s+\S/;

function isHeading(b, next) {
  if (b.heading !== null) return true;
  if (b.text.length > 110) return false;

  const numbered = NUMBERED.test(b.text);
  const shouty = b.text === b.text.toUpperCase() && /[A-Z]{3}/.test(b.text);
  const bare = !/[.;:,]$/.test(b.text) && b.text.length < 80;

  /* A numbered or capitalised line is a heading on its own. A bare short line
     only counts when prose follows, otherwise every list item becomes one. */
  if (numbered || shouty) return true;
  return bare && next && next.kind === 'para' && next.text.length > 110;
}

function sections(bs) {
  /* Body starts after the last control table - version block, approvals and
     change register are all tables and all precede the content. */
  let start = 0;
  for (let i = 0; i < bs.length; i++) if (bs[i].kind === 'table') start = i + 1;

  const out = [];
  let current = null;

  for (let i = start; i < bs.length; i++) {
    const b = bs[i];
    if (b.kind !== 'para') continue;
    if (/^(policy statements?|procedure)$/i.test(b.text)) continue;

    if (isHeading(b, bs[i + 1])) {
      current = { heading: b.text.replace(/^(\d+(\.\d+)*)\.?\s+/, '$1 '), paragraphs: [] };
      out.push(current);
    } else if (current) {
      current.paragraphs.push(b.text);
    } else {
      /* Prose before the first recognised heading still belongs to the
         document; losing it would be worse than an untitled section. */
      current = { heading: '', paragraphs: [b.text] };
      out.push(current);
    }
  }
  return out.filter(s => s.paragraphs.length);
}

function importOne(file, srcRoot) {
  const bs = blocks(documentXml(file));
  const { meta, approvals, changes } = controlBlock(bs);

  /* Title from the filename, not the first paragraph. The procedure template
     opens with a table whose first cell is "Activity", which produced a library
     full of documents called Activity. Filenames here are already the
     controlled names ("01 - Access Control Policy.docx"), so they are both
     accurate and stable; the in-document heading is kept alongside for
     comparison rather than trusted. */
  const firstPara = bs.find(b => b.kind === 'para');

  const doc = {
    sourceFile: path.basename(file),
    /* Immediate parent only, kept for display. */
    sourceFolder: path.basename(path.dirname(file)),
    /* Full path relative to the library root. Needed because the recert
       submission pack nests copies under its own subfolders - filtering on the
       immediate parent alone let those through and made the pack's legitimate
       copies look like duplicate controlled documents. */
    sourcePath: path.relative(srcRoot, file).split(path.sep).join('/'),
    title: path.basename(file, '.docx').replace(/^\d+\s*[-–]\s*/, '').trim(),
    headingInDocument: (firstPara && firstPara.text) || '',
    referenceNumber: meta.referenceNumber || '',
    version: meta.version || '',
    versionDate: meta.versionDate || '',
    classification: meta.classification || 'Internal',
    approvals,
    changeRegister: changes,
    scopeStatement: labelled(bs, 'scope statement'),
    references: labelled(bs, 'references'),
    sections: sections(bs)
  };

  /* Rebrand on the way in, everywhere. */
  const rebrand = s => ORG_PATTERNS.reduce((acc, [re, to]) => acc.replace(re, to), s);
  const walk = v =>
    typeof v === 'string' ? rebrand(v)
    : Array.isArray(v) ? v.map(walk)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    : v;

  return walk(doc);
}

function main() {
  const args = process.argv.slice(2);
  const src = args.includes('--src') ? args[args.indexOf('--src') + 1] : 'C:/ISO27001-ISMS';
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : path.join(__dirname, 'imported');

  const files = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.docx') && !e.name.startsWith('~$')) files.push(p);
    }
  })(src);

  fs.mkdirSync(out, { recursive: true });
  const index = [];
  let failed = 0;

  for (const f of files) {
    try {
      const doc = importOne(f, src);
      const slug = doc.sourcePath.toLowerCase().replace(/\.docx$/, '').replace(/[^a-z0-9]+/g, '-');
      fs.writeFileSync(path.join(out, slug + '.json'), JSON.stringify(doc, null, 2));
      const paragraphs = doc.sections.reduce((n, s) => n + s.paragraphs.length, 0);
      const words = doc.sections.reduce(
        (n, s) => n + s.paragraphs.reduce((w, p) => w + p.split(/\s+/).length, 0), 0);
      index.push({
        slug, file: doc.sourceFile, folder: doc.sourceFolder, path: doc.sourcePath, title: doc.title,
        version: doc.version, versionDate: doc.versionDate,
        approvedBy: (doc.approvals.find(a => a.stage === 'approved') || {}).responsibility || '',
        sections: doc.sections.length, paragraphs, words,
        hasScope: Boolean(doc.scopeStatement)
      });
    } catch (e) {
      failed++;
      console.error(`  FAILED ${path.basename(f)}: ${e.message}`);
    }
  }

  fs.writeFileSync(path.join(out, '_index.json'), JSON.stringify(index, null, 2));
  console.log(`imported ${index.length} of ${files.length} documents (${failed} failed) -> ${out}`);

  const unapproved = index.filter(d => !d.approvedBy);
  if (unapproved.length) {
    console.log(`\n${unapproved.length} document(s) with no name in "Approved By":`);
    for (const d of unapproved) console.log(`  ${d.folder}/${d.file}`);
  }
}

main();
