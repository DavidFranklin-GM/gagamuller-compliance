/**
 * Small shared pieces for the compliance portal.
 *
 * The markdown renderer here is deliberately minimal and, importantly, does NOT
 * use dangerouslySetInnerHTML. Documents are generated server-side from our own
 * registries so the content is trusted, but building an HTML-injection path into
 * the one application whose job is demonstrating good security practice would be
 * an unforced error - and it is the first thing an assessor's tester would try.
 * Everything below builds React elements instead.
 */

export const STATUS_PILL = {
  OK: ['pill-ok', 'Current'],
  BASELINE: ['pill-baseline', 'Baseline needed'],
  DUE_SOON: ['pill-due', 'Due soon'],
  OVERDUE: ['pill-overdue', 'Overdue'],
  ESCALATED: ['pill-escalated', 'Escalated'],
  EVIDENCED: ['pill-ok', 'Evidenced'],
  UNEVIDENCED: ['pill-due', 'Not evidenced'],
  UNCOVERED: ['pill-overdue', 'Uncovered'],
  EXCLUDED: ['pill-baseline', 'Excluded'],
  CURRENT: ['pill-ok', 'Current'],
  DRAFT: ['pill-baseline', 'Draft'],
  EXPIRED: ['pill-overdue', 'Expired'],
  UNSUPPORTED: ['pill-due', 'Unsupported'],
  /* A claim about our own knowledge, not about the document: it is
     referenced in the controlled library but no register snapshot has been
     collected for it yet. Rendering the raw word was the giveaway that the
     UI had never been told this state exists. */
  UNKNOWN: ['pill-baseline', 'Not yet collected']
};

export function Pill({ status }) {
  const [cls, label] = STATUS_PILL[status] || ['pill-baseline', status];
  return <span className={`pill ${cls}`}>{label}</span>;
}

export function Stat({ label, value, suffix, note, percent }) {
  return (
    <div className="cmp-card">
      <h3>{label}</h3>
      <div className="cmp-stat">
        {value}
        {suffix ? <small>{suffix}</small> : null}
      </div>
      {percent !== undefined && (
        <progress className="cmp-bar" max="100" value={Math.max(0, Math.min(100, percent))} />
      )}
      {note ? <p className="note">{note}</p> : null}
    </div>
  );
}

export function Message({ kind = 'error', children }) {
  return <div className={`cmp-msg cmp-msg-${kind}`}>{children}</div>;
}

export function Loading({ what = 'Loading' }) {
  return <div className="cmp-loading">{what}…</div>;
}

/* ---------------------------------------------------------------- markdown */

function inline(text, keyPrefix) {
  /* Bold, italic, inline code, and the line break a table cell needs — a cell
     holding two paragraphs in the source document has nowhere else to put the
     break, since a pipe table row is one line. */
  const parts = [];
  const re = /(\*\*[^*]+\*\*|_[^_\n]+_|`[^`]+`|<br\s*\/?>)/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) parts.push(<strong key={`${keyPrefix}b${i++}`}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith('_')) parts.push(<em key={`${keyPrefix}i${i++}`}>{t.slice(1, -1)}</em>);
    else if (t.startsWith('<')) parts.push(<br key={`${keyPrefix}r${i++}`} />);
    else parts.push(<code key={`${keyPrefix}c${i++}`}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const cells = row => row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
/* A divider has to contain a dash. Without that condition an intentionally
   empty header row - "| | |", which is how a key/value table says it has no
   header - matched as a divider and was dropped, promoting the first row of
   data into the header. Every document's metadata block was rendering with
   "Organisation" as a column heading. */
const isDivider = row => row.includes('-') && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(row);

/**
 * Renders the subset of Markdown the generator produces: headings, paragraphs,
 * bullet lists, blockquotes and pipe tables.
 */
export function Markdown({ text }) {
  if (!text) return null;
  const lines = text.split('\n');
  const out = [];
  let i = 0, key = 0;

  while (i < lines.length) {
    const line = lines[i];

    if (!line.trim()) { i++; continue; }

    /* Longest marker first. Matching '## ' before '### ' would leave the third
       hash in the text; worse, an unmatched heading falls through to the
       paragraph branch below, whose loop refuses to consume a line starting
       with '#' - so the cursor never advances and the render hangs. Referenced
       library documents brought the first h3s into the app. */
    if (line.startsWith('#')) {
      const level = Math.min((line.match(/^#+/) || ['#'])[0].length, 4);
      const text = line.replace(/^#+\s*/, '');
      const H = ['h1', 'h2', 'h3', 'h4'][level - 1];
      out.push(<H key={key++}>{inline(text, key)}</H>);
      i++;
      continue;
    }

    if (line.startsWith('> ')) {
      const buf = [];
      while (i < lines.length && lines[i].startsWith('> ')) { buf.push(lines[i].slice(2)); i++; }
      out.push(<blockquote key={key++}>{inline(buf.join(' '), key)}</blockquote>);
      continue;
    }

    if (line.trimStart().startsWith('- ')) {
      const items = [];
      while (i < lines.length && lines[i].trimStart().startsWith('- ')) {
        const indented = lines[i].startsWith('  ');
        const content = lines[i].trimStart().slice(2);
        if (indented && items.length) items[items.length - 1].sub.push(content);
        else items.push({ text: content, sub: [] });
        i++;
      }
      out.push(
        <ul key={key++}>
          {items.map((it, n) => (
            <li key={n}>
              {inline(it.text, `l${n}`)}
              {it.sub.length > 0 && (
                <ul>{it.sub.map((s, k) => <li key={k}>{inline(s, `s${n}${k}`)}</li>)}</ul>
              )}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (line.trim().startsWith('|')) {
      const rows = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) { rows.push(lines[i]); i++; }
      const body = rows.filter(r => !isDivider(r));
      if (!body.length) continue;
      const head = cells(body[0]);
      const hasHead = head.some(h => h.length > 0);
      out.push(
        <table key={key++}>
          {hasHead && (
            <thead><tr>{head.map((h, n) => <th key={n}>{inline(h, `h${n}`)}</th>)}</tr></thead>
          )}
          <tbody>
            {body.slice(hasHead ? 1 : 0).map((r, n) => (
              <tr key={n}>{cells(r).map((c, k) => <td key={k}>{inline(c, `d${n}${k}`)}</td>)}</tr>
            ))}
          </tbody>
        </table>
      );
      continue;
    }

    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^[#>|]|^\s*- /.test(lines[i])) { buf.push(lines[i]); i++; }
    /* Nothing consumed means a line no branch above claimed. Take it as a
       paragraph regardless: rendering one line plainly is a blemish, whereas
       leaving the cursor where it is hangs the tab. */
    if (!buf.length) { buf.push(lines[i]); i++; }
    /* The generator emits a small inline span for control references; strip the
       tag rather than render raw HTML. */
    const clean = buf.join(' ').replace(/<\/?span[^>]*>/g, '');
    out.push(<p key={key++}>{inline(clean, key)}</p>);
  }

  return <div className="cmp-md">{out}</div>;
}
