/**
 * Read the text of a .docx without a dependency.
 *
 * WHY NOT A LIBRARY
 * This runs inside the compliance collector, which reads the controlled ISMS
 * library. Every package added here is supply-chain surface on the system that
 * evidences the organisation's security posture, and only one entry of one zip
 * is ever needed - word/document.xml. Node ships zlib, which is the only hard
 * part, so the rest is about eighty lines of ZIP central-directory reading.
 *
 * WHAT IT EXTRACTS
 * The two house templates in this library express their control block, approval
 * table and change register as tables, and their body as paragraphs. Both are
 * returned separately, because the app renders the metadata itself and needs
 * the body as content rather than as one flattened string.
 *
 * Deliberately NOT a general OOXML parser. It handles what this library
 * contains and reports what it cannot read rather than guessing.
 */

const zlib = require("zlib");

/* ── minimal ZIP reading ──────────────────────────────────────────────────── */

const EOCD_SIG = 0x06054b50;
const CEN_SIG = 0x02014b50;

/** Locate the End Of Central Directory record, scanning back over any comment. */
function findEOCD(buf) {
  const max = Math.min(buf.length, 0xffff + 22);
  for (let i = 22; i <= max; i++) {
    const at = buf.length - i;
    if (at < 0) break;
    if (buf.readUInt32LE(at) === EOCD_SIG) return at;
  }
  return -1;
}

/**
 * Extract one entry by name. Returns a Buffer, or null when absent.
 *
 * Only stored (0) and deflate (8) are supported; those are the only methods
 * Word and Excel produce. Anything else returns null rather than corrupt bytes.
 */
function readEntry(buf, wanted) {
  const eocd = findEOCD(buf);
  if (eocd < 0) throw new Error("not a zip archive: no end-of-central-directory record");

  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);

  for (let i = 0; i < count; i++) {
    if (buf.readUInt32LE(p) !== CEN_SIG) break;

    const method = buf.readUInt16LE(p + 10);
    const compressedSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);

    if (name === wanted) {
      /* The local header repeats the name and extra fields, and its extra
         length may differ from the central one - so read it, do not assume. */
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const raw = buf.subarray(start, start + compressedSize);

      if (method === 0) return raw;
      if (method === 8) return zlib.inflateRawSync(raw);
      return null;
    }

    p += 46 + nameLen + extraLen + commentLen;
  }
  return null;
}

/* ── OOXML text ───────────────────────────────────────────────────────────── */

const ENTITIES = [
  [/&lt;/g, "<"], [/&gt;/g, ">"], [/&quot;/g, '"'],
  [/&apos;/g, "'"], [/&amp;/g, "&"]          /* ampersand last, or it double-decodes */
];

function decode(s) {
  for (const [re, to] of ENTITIES) s = s.replace(re, to);
  return s;
}

/** Visible text of one <w:p>, runs rejoined. */
function paragraphText(xml) {
  const parts = [];
  const re = /<w:(t|delText)(?:\s[^>]*)?>([\s\S]*?)<\/w:\1>|<w:tab\s*\/>|<w:br\s*\/>/g;
  let m;
  while ((m = re.exec(xml))) parts.push(m[2] === undefined ? " " : decode(m[2]));
  return parts.join("").replace(/\s+/g, " ").trim();
}

/* ── depth-aware block walking ─────────────────────────────────────────────
 *
 * Tables nest. The procedure template wraps its front matter in an outer table
 * whose cells contain further tables, and a non-greedy `<w:tbl>...</w:tbl>`
 * match ends at the FIRST closing tag - the inner one. Everything after it in
 * the outer table then falls out of the table stream and is read as loose
 * paragraphs, so an approval grid arrives as the disconnected words "Activity",
 * "Role", "Date", "Signature" with the names somewhere below. This walks the
 * four container elements with a stack instead.
 */
const CONTAINERS = "w:tbl|w:tr|w:tc|w:p";
const BLOCK_RE = new RegExp(`<(${CONTAINERS})(?:\\s[^>]*?)?(/?)>|</(${CONTAINERS})>`, "g");

/** Top-level blocks of the given tags, in order, as {tag, xml}. */
function findTop(xml, wanted) {
  const out = [];
  const stack = [];
  let startAt = -1, startTag = null;
  const re = new RegExp(BLOCK_RE.source, "g");
  let m;

  while ((m = re.exec(xml))) {
    const open = m[1], selfClosing = m[2] === "/", close = m[3];
    if (open) {
      if (selfClosing) {
        if (!stack.length && wanted.includes(open)) out.push({ tag: open, xml: m[0] });
        continue;
      }
      if (!stack.length && wanted.includes(open)) { startAt = m.index; startTag = open; }
      stack.push(open);
    } else {
      /* An unbalanced close would otherwise unwind the stack past zero and put
         the walk permanently out of step; ignoring it keeps the rest readable. */
      if (stack[stack.length - 1] !== close) continue;
      stack.pop();
      if (!stack.length && startTag === close && startAt >= 0) {
        out.push({ tag: close, xml: xml.slice(startAt, m.index + m[0].length) });
        startAt = -1; startTag = null;
      }
    }
  }
  return out;
}

/** Content of a block, without its own opening and closing tags. */
const inner = xml => xml.replace(/^<[^>]*>/, "").replace(/<\/[^>]*>$/, "");

/** Text of one cell, including any table nested inside it. */
function cellText(tcXml) {
  const parts = [];
  for (const b of findTop(inner(tcXml), ["w:p", "w:tbl"])) {
    if (b.tag === "w:p") { const t = paragraphText(b.xml); if (t) parts.push(t); }
    else for (const row of tableRows(b.xml)) parts.push(row.filter(Boolean).join(" | "));
  }
  return parts.join("\n");
}

function tableRows(xml) {
  const rows = [];
  for (const r of findTop(inner(xml), ["w:tr"])) {
    const cells = findTop(inner(r.xml), ["w:tc"]).map(c => cellText(c.xml));
    if (cells.some(Boolean)) rows.push(cells);
  }
  return rows;
}

/**
 * @param {Buffer} buffer  the .docx bytes
 * @returns {{blocks: Array, tables: string[][][], paragraphs: string[], words: number}}
 *
 * `blocks` is the document in reading order; `tables` and `paragraphs` are
 * views over it. The order matters: in the procedure template a RACI matrix,
 * a KPI table and a severity table each sit at a specific point in the text,
 * and reading the two streams separately puts all three at the end, under
 * whatever heading happens to be last. Callers that reproduce the document
 * should walk `blocks`.
 */
function extract(buffer) {
  const xml = readEntry(buffer, "word/document.xml");
  if (!xml) throw new Error("no word/document.xml - not a Word document");

  const text = xml.toString("utf8");
  const body = (text.match(/<w:body[\s\S]*?<\/w:body>/) || [text])[0];

  const blocks = [];

  /* Walk blocks in order so a paragraph is not mistaken for table content. */
  for (const b of findTop(body, ["w:tbl", "w:p"])) {
    if (b.tag === "w:tbl") {
      const rows = tableRows(b.xml);
      if (rows.length) blocks.push({ type: "table", rows });
    } else {
      const t = paragraphText(b.xml);
      if (t) blocks.push({ type: "p", text: t });
    }
  }

  const tables = blocks.filter(b => b.type === "table").map(b => b.rows);
  const paragraphs = blocks.filter(b => b.type === "p").map(b => b.text);
  const words = paragraphs.reduce((n, p) => n + p.split(/\s+/).filter(Boolean).length, 0);
  /* Diagrams are counted but not extracted - a process flow is an image, and a
     rendering that quietly omitted it would read as complete when it is not. */
  const images = (body.match(/<w:drawing\b|<w:pict\b/g) || []).length;
  return { blocks, tables, paragraphs, words, images };
}

module.exports = { extract, readEntry };
