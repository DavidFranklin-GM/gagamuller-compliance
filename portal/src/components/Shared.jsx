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
  UNSUPPORTED: ['pill-due', 'Unsupported']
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
  /* Bold and inline code only — the generator emits nothing else inline. */
  const parts = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let last = 0, m, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    const t = m[0];
    if (t.startsWith('**')) parts.push(<strong key={`${keyPrefix}b${i++}`}>{t.slice(2, -2)}</strong>);
    else parts.push(<code key={`${keyPrefix}c${i++}`}>{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

const cells = row => row.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
const isDivider = row => /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(row);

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

    if (line.startsWith('# ')) { out.push(<h1 key={key++}>{inline(line.slice(2), key)}</h1>); i++; continue; }
    if (line.startsWith('## ')) { out.push(<h2 key={key++}>{inline(line.slice(3), key)}</h2>); i++; continue; }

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
    /* The generator emits a small inline span for control references; strip the
       tag rather than render raw HTML. */
    const clean = buf.join(' ').replace(/<\/?span[^>]*>/g, '');
    out.push(<p key={key++}>{inline(clean, key)}</p>);
  }

  return <div className="cmp-md">{out}</div>;
}
