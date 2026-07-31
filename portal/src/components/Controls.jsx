/**
 * Framework coverage matrix — every control, its status, and what evidences it.
 *
 * This is the view an assessor is walked through, so it shows the evidence chain
 * rather than a colour: which collector, which review, which document. A control
 * marked green with no traceable source is exactly the thing that collapses under
 * sampling, so the source is always on screen.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pill, Message, Loading } from './Shared';
import ControlDetail from './ControlDetail';

const TABS = [
  { key: 'iso27001', label: 'ISO 27001' },
  { key: 'iso9001', label: 'ISO 9001' },
  { key: 'soc2', label: 'SOC 2' }
];

export default function Controls() {
  const [fw, setFw] = useState('iso27001');
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState('all');
  /* Opening a control is what makes attestation possible - see ControlDetail. */
  const [openControl, setOpenControl] = useState(null);

  useEffect(() => {
    setData(null);
    api.coverage(fw).then(setData).catch(e => setErr(e.message));
  }, [fw]);

  if (err) return <Message>{err}</Message>;

  if (openControl) {
    return <ControlDetail framework={fw} controlId={openControl} onClose={() => setOpenControl(null)} />;
  }

  const groups = data ? buildGroups(fw, data) : [];
  const visible = groups
    .map(g => ({ ...g, rows: g.rows.filter(r => filter === 'all' || r.status === filter) }))
    .filter(g => g.rows.length);

  return (
    <>
      <div className="cmp-tabs cmp-tabs-mb" role="tablist">
        {TABS.map(t => (
          <button
            key={t.key}
            role="tab"
            className="cmp-tab"
            aria-selected={fw === t.key}
            onClick={() => setFw(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="cmp-row-mb">
        {[
          ['all', 'All'],
          ['EVIDENCED', 'Evidenced'],
          ['UNEVIDENCED', 'Not evidenced'],
          ['UNCOVERED', 'Uncovered'],
          ['EXCLUDED', 'Excluded']
        ].map(([k, label]) => (
          <button
            key={k}
            className={`btn btn-sm ${filter === k ? '' : 'btn-ghost'}`}
            onClick={() => setFilter(k)}
          >
            {label}
          </button>
        ))}
      </div>

      {!data ? <Loading what="Loading controls" /> : null}

      {data && !visible.length && (
        <div className="cmp-empty">No controls match this filter.</div>
      )}

      {visible.map(g => (
        <section key={g.title} className="cmp-section">
          <h2 className="cmp-section-h">
            {g.title} <span className="count">({g.rows.length})</span>
          </h2>
          <div className="cmp-tablewrap">
            <table className="cmp-table">
              <thead>
                <tr>
                  <th className="w-ref">Ref</th>
                  <th className="w-ctrl">Control</th>
                  <th className="w-status">Status</th>
                  <th>Implementation</th>
                  <th className="w-ev">Evidenced by</th>
                </tr>
              </thead>
              <tbody>
                {g.rows.map(r => (
                  <tr key={r.id}>
                    <td className="mono">
                      {/* The reference is the affordance: an assessor navigates
                          by control id, so that is what opens the detail. */}
                      <button type="button" className="cmp-link" onClick={() => setOpenControl(r.id)}>
                        {r.ref}
                      </button>
                    </td>
                    <td className="strong">{r.title}</td>
                    <td><Pill status={r.status} /></td>
                    <td>{r.status === 'EXCLUDED' ? <em>{r.justification || 'No justification recorded.'}</em> : r.intent}</td>
                    <td className="t-small">{evidenceCell(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </>
  );
}

function evidenceCell(r) {
  const bits = [];
  if (r.freshCollectors && r.freshCollectors.length) bits.push(`Automated: ${r.freshCollectors.join(', ')}`);
  if (r.currentObligations && r.currentObligations.length) bits.push(`Review: ${r.currentObligations.join(', ')}`);
  if (r.currentDocuments && r.currentDocuments.length) bits.push(`Document: ${r.currentDocuments.join(', ')}`);
  if (bits.length) return bits.map((b, i) => <div key={i}>{b}</div>);
  return <span className="t-muted">{r.gap || '—'}</span>;
}

function buildGroups(fw, data) {
  if (fw === 'iso27001' && data.iso27001) {
    const themes = {};
    for (const r of data.iso27001.annexA.rows) {
      const t = r.themeLabel || 'Annex A';
      (themes[t] = themes[t] || []).push({ ...r, ref: `A.${r.id}` });
    }
    const groups = Object.entries(themes).map(([title, rows]) => ({ title, rows }));
    groups.push({
      title: 'Management system clauses 4–10',
      rows: data.iso27001.clauses.rows.map(r => ({ ...r, ref: `Cl. ${r.id}` }))
    });
    return groups;
  }
  if (fw === 'iso9001' && data.iso9001) {
    return [{ title: 'ISO 9001:2015 clauses', rows: data.iso9001.rows.map(r => ({ ...r, ref: `Cl. ${r.id}` })) }];
  }
  if (fw === 'soc2' && data.soc2) {
    const cats = {};
    for (const r of data.soc2.rows) {
      const t = r.categoryName || 'Criteria';
      (cats[t] = cats[t] || []).push({ ...r, ref: r.id, title: r.title });
    }
    return Object.entries(cats).map(([title, rows]) => ({ title, rows }));
  }
  return [];
}
