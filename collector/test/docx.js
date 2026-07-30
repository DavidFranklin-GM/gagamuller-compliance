/**
 * Tests for the dependency-free .docx reader.
 *
 * The archive is built here rather than committed as a fixture, so the test
 * exercises the ZIP structure itself - central directory offsets, the local
 * header's own extra-field length, stored vs deflated - rather than trusting a
 * blob someone generated once. CI has no access to the ISMS library, so the
 * real documents cannot be the test.
 *
 * Verified separately against Python's zipfile on four real documents: the
 * extracted word/document.xml was byte-identical in every case.
 *
 * Run: node collector/test/docx.js
 */

const assert = require('assert');
const zlib = require('zlib');
const { extract, readEntry } = require('../shared/docx');

/** Build a ZIP containing the given {name: Buffer} entries. */
function zip(entries, { store = false, extraLocal = 0 } = {}) {
  const locals = [];
  const central = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = store ? content : zlib.deflateRawSync(content);
    const method = store ? 0 : 8;
    const crc = crc32(content);

    /* Local header, optionally with an extra field the central record does not
       repeat - which is exactly the case that breaks a reader assuming the two
       extra lengths are equal. */
    const extra = Buffer.alloc(extraLocal);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt16LE(method, 8);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(content.length, 22);
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(extra.length, 28);
    locals.push(Buffer.concat([lh, nameBuf, extra, data]));

    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt16LE(method, 10);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(content.length, 24);
    ch.writeUInt16LE(nameBuf.length, 28);
    ch.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([ch, nameBuf]));

    offset += 30 + nameBuf.length + extra.length + data.length;
  }

  const cen = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(cen.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cen, eocd]);
}

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = (crc ^ buf[i]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const doc = (body) => Buffer.from(
  `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`, 'utf8');

const para = t => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const cell = t => `<w:tc>${para(t)}</w:tc>`;
const row = (...c) => `<w:tr>${c.map(cell).join('')}</w:tr>`;
/* A bare <w:tr> is not a table - the reader looks for <w:tbl>, correctly. */
const table = (...rows) => `<w:tbl>${rows.join('')}</w:tbl>`;

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };

console.log('\ndocx reader\n');

it('reads a deflated entry', () => {
  const b = zip({ 'word/document.xml': doc(para('Hello')) });
  assert.strictEqual(extract(b).paragraphs[0], 'Hello');
});

it('reads a stored (uncompressed) entry', () => {
  const b = zip({ 'word/document.xml': doc(para('Stored')) }, { store: true });
  assert.strictEqual(extract(b).paragraphs[0], 'Stored');
});

it('honours a local extra field the central record does not repeat', () => {
  /* Assuming the two extra lengths match is the classic ZIP reader bug: the
     data offset lands mid-header and inflate fails or returns rubbish. */
  const b = zip({ 'word/document.xml': doc(para('Offset')) }, { extraLocal: 28 });
  assert.strictEqual(extract(b).paragraphs[0], 'Offset');
});

it('finds the entry among several', () => {
  const b = zip({
    '[Content_Types].xml': Buffer.from('<Types/>'),
    'word/styles.xml': Buffer.from('<styles/>'),
    'word/document.xml': doc(para('Third')),
    'docProps/core.xml': Buffer.from('<props/>')
  });
  assert.strictEqual(extract(b).paragraphs[0], 'Third');
});

it('rejoins runs split mid-sentence', () => {
  const split = '<w:p><w:r><w:t>Nali</w:t></w:r><w:r><w:t>tec Ltd</w:t></w:r></w:p>';
  assert.strictEqual(extract(zip({ 'word/document.xml': doc(split) })).paragraphs[0], 'Nalitec Ltd');
});

it('decodes entities without double-decoding an ampersand', () => {
  /* &amp;lt; must survive as "&lt;", not become "<". */
  const b = zip({ 'word/document.xml': doc(para('A &amp;amp; B &amp;lt; C')) });
  assert.strictEqual(extract(b).paragraphs[0], 'A &amp; B &lt; C');
});

it('separates tables from paragraphs', () => {
  const b = zip({ 'word/document.xml': doc(
    table(row('Approved By', '', '')) + para('Body text here')) });
  const r = extract(b);
  assert.strictEqual(r.tables.length, 1);
  assert.deepStrictEqual(r.tables[0][0], ['Approved By', '', '']);
  assert.deepStrictEqual(r.paragraphs, ['Body text here']);
});

it('keeps an outer table whole when a cell contains another table', () => {
  /* The procedure template does exactly this. Ending the outer table at the
     inner table's closing tag drops the rest of the outer rows into the
     paragraph stream, where an approval grid arrives as four loose words. */
  const nested = `<w:tc>${table(row('inner a', 'inner b'))}</w:tc>`;
  const outer = `<w:tbl><w:tr>${cell('Activity')}${nested}</w:tr>${row('Approval', 'signed')}</w:tbl>`;
  const r = extract(zip({ 'word/document.xml': doc(outer + para('After the table')) }));

  assert.strictEqual(r.tables.length, 1, 'the nested table is part of its parent, not a sibling');
  assert.deepStrictEqual(r.tables[0], [['Activity', 'inner a | inner b'], ['Approval', 'signed']]);
  assert.deepStrictEqual(r.paragraphs, ['After the table']);
});

it('reports blocks in document order', () => {
  const b = zip({ 'word/document.xml': doc(
    para('First') + table(row('T1')) + para('Second') + table(row('T2'))) });
  assert.deepStrictEqual(extract(b).blocks.map(x => x.type), ['p', 'table', 'p', 'table']);
});

it('counts words in the body only, not in tables', () => {
  const b = zip({ 'word/document.xml': doc(table(row('one two three')) + para('four five')) });
  assert.strictEqual(extract(b).words, 2);
});

it('throws a clear error on a non-zip', () => {
  assert.throws(() => extract(Buffer.from('not a zip at all')), /not a zip archive/);
});

it('throws a clear error when word/document.xml is absent', () => {
  assert.throws(() => extract(zip({ 'xl/workbook.xml': Buffer.from('<wb/>') })),
    /not a Word document/);
});

it('returns null for an entry that is not present', () => {
  assert.strictEqual(readEntry(zip({ 'a.xml': Buffer.from('<a/>') }), 'b.xml'), null);
});

console.log(`\n${passed} passed\n`);
