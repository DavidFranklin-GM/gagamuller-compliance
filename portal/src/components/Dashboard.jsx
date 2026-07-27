/**
 * Readiness dashboard.
 *
 * Leads with the two numbers that actually determine whether the programme
 * succeeds, rather than the ones that look best:
 *
 *   1. Unsupported claims — document statements no completed review backs.
 *      Zero is the target before any audit. Non-zero means the document set is
 *      asserting things that are not happening, which is worse than a gap.
 *   2. Observation-window days remaining — the only constraint that cannot be
 *      compressed by working harder.
 *
 * Readiness percentages come after those, because a percentage is a summary and
 * these two are decisions.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Stat, Message, Loading, Pill } from './Shared';

export default function Dashboard({ onNavigate }) {
  const [cov, setCov] = useState(null);
  const [obl, setObl] = useState(null);
  const [docs, setDocs] = useState(null);
  const [err, setErr] = useState(null);

  useEffect(() => {
    Promise.all([api.coverage(), api.obligations(), api.documents()])
      .then(([c, o, d]) => { setCov(c); setObl(o); setDocs(d); })
      .catch(e => setErr(e.message));
  }, []);

  if (err) return <Message>{err}</Message>;
  if (!cov || !obl || !docs) return <Loading what="Loading readiness position" />;

  const w = cov.observationWindow;
  const unsupported = obl.unsupportedClaims.length;
  const needsAction = obl.totals.escalated + obl.totals.overdue + obl.totals.dueSoon + obl.totals.baseline;

  return (
    <>
      {unsupported > 0 && (
        <Message kind="warn">
          <strong>{unsupported} document claim{unsupported === 1 ? '' : 's'} not currently backed by a completed review.</strong>{' '}
          Until these are cleared, the generated documents state them as scheduled commitments rather than
          facts. That is the honest position — but an assessor sampling those controls today would find nothing
          to sample.{' '}
          <a href="#obligations" onClick={e => { e.preventDefault(); onNavigate('obligations'); }}>
            Review the obligations
          </a>.
        </Message>
      )}

      <div className="cmp-grid">
        <Stat
          label="Unsupported claims"
          value={unsupported}
          note={unsupported === 0
            ? 'Every claim the document set makes is currently evidenced.'
            : 'Target is zero before internal audit.'}
        />
        <Stat
          label="SOC 2 window"
          value={w.started ? (w.complete ? 'Complete' : w.daysRemaining) : '—'}
          suffix={w.started && !w.complete ? 'days left' : ''}
          note={w.note}
        />
        <Stat
          label="Obligations needing action"
          value={needsAction}
          suffix={`of ${obl.totals.tracked}`}
          note={`${obl.totals.escalated} escalated · ${obl.totals.overdue} overdue · ${obl.totals.dueSoon} due soon · ${obl.totals.baseline} baseline`}
        />
        <Stat
          label="Documents current"
          value={docs.totals.current}
          suffix={`of ${docs.totals.documents}`}
          note={`${docs.totals.draft} draft · ${docs.totals.expired} expired · ${docs.totals.unsupported} unsupported`}
        />
      </div>

      <h2 className="cmp-h2">Control coverage</h2>
      <div className="cmp-grid">
        <Framework name="ISO 27001 Annex A" s={cov.summary.iso27001AnnexA} />
        <Framework name="ISO 27001 clauses 4–10" s={cov.summary.iso27001Clauses} />
        <Framework name="ISO 9001:2015" s={cov.summary.iso9001} />
        <Framework name="SOC 2" s={cov.summary.soc2} />
      </div>

      <Message kind="ok">
        These percentages count only controls whose evidence is <strong>current</strong> — a collector that has
        run recently, a review completed within its cadence, or an approved and in-date document. Controls that
        are merely mapped are excluded. That makes the number lower than most tools report, and a far better
        estimate of what would survive sampling.
      </Message>

      {obl.unsupportedClaims.length > 0 && (
        <>
          <h2 className="cmp-h2-spaced">Claims currently unsupported</h2>
          <div className="cmp-tablewrap">
            <table className="cmp-table">
              <thead>
                <tr><th>Status</th><th>Claim</th><th>Owner</th></tr>
              </thead>
              <tbody>
                {obl.unsupportedClaims.map(c => (
                  <tr key={c.obligation}>
                    <td><Pill status={c.status} /></td>
                    <td className="strong">{c.claim}</td>
                    <td className="mono">{c.owner}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}

function Framework({ name, s }) {
  return (
    <Stat
      label={name}
      value={`${s.readinessPercent}%`}
      percent={s.readinessPercent}
      note={`${s.evidenced} of ${s.inScope} evidenced · ${s.unevidenced + s.uncovered} outstanding${s.excluded ? ` · ${s.excluded} excluded` : ''}`}
    />
  );
}
