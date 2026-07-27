/**
 * Obligations view and attestation form.
 *
 * The form is deliberately not a tick box. It requires a description of what was
 * reviewed and at least one evidence reference, and the API enforces both. A
 * one-click "done" would make the register look complete while proving nothing —
 * which is a worse position than an obvious gap, because nobody goes looking for
 * it until the auditor does.
 *
 * Every obligation shows the document claim it backs, so whoever performs the
 * review can see exactly what the management system asserts on the strength of
 * their work.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pill, Message, Loading } from './Shared';

export default function Obligations() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [openId, setOpenId] = useState(null);

  const load = () => api.obligations().then(setData).catch(e => setErr(e.message));
  useEffect(() => { load(); }, []);

  if (err) return <Message>{err}</Message>;
  if (!data) return <Loading what="Loading obligations" />;

  return (
    <>
      <p className="sub cmp-sub-tight">
        {data.totals.tracked} obligations tracked. Reminders are issued automatically to the named owner before
        each is due, and again if it slips.
      </p>

      {data.obligations.map(o => (
        <article className="cmp-oblig" key={o.id}>
          <header>
            <div>
              <h3>{o.title}</h3>
              <div className="meta">
                {o.cadence} · Owner: {o.owner} · Approver: {o.approver}
                {o.lastCompleted
                  ? ` · Last completed ${new Date(o.lastCompleted.completedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} by ${o.lastCompleted.attestedBy}`
                  : ' · Never completed'}
              </div>
            </div>
            <Pill status={o.status} />
          </header>

          <div className={`cmp-claim${o.status === 'OK' || o.status === 'DUE_SOON' ? '' : ' unsupported'}`}>
            <strong>The management system states:</strong> “{o.documentClaim}”
            {(o.status !== 'OK' && o.status !== 'DUE_SOON') && (
              <>
                <br />
                <span className="t-dim">
                  Not currently evidenced, so the generated documents state this as a scheduled commitment rather
                  than a fact.
                </span>
              </>
            )}
          </div>

          <p className="t-body">{o.whatIsRequired}</p>

          <strong className="t-label">
            Evidence to retain
          </strong>
          <ul>{o.evidenceRequired.map((e, i) => <li key={i}>{e}</li>)}</ul>

          {o.supportedBy.length > 0 && (
            <p className="t-note">
              Automated evidence available to start from: <strong>{o.supportedBy.join(', ')}</strong>
            </p>
          )}

          {openId === o.id
            ? <AttestForm obligation={o} onDone={() => { setOpenId(null); load(); }} onCancel={() => setOpenId(null)} />
            : (
              <div className="cmp-mt-sm">
                <button className="btn" onClick={() => setOpenId(o.id)}>Record completion</button>
              </div>
            )}
        </article>
      ))}
    </>
  );
}

function AttestForm({ obligation, onDone, onCancel }) {
  const [notes, setNotes] = useState('');
  const [refs, setRefs] = useState('');
  const [approvedBy, setApprovedBy] = useState('');
  const [exceptions, setExceptions] = useState('');
  const [period, setPeriod] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [ok, setOk] = useState(null);

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await api.attest({
        obligationId: obligation.id,
        notes: notes.trim(),
        evidenceRefs: refs.split('\n').map(s => s.trim()).filter(Boolean),
        approvedBy: approvedBy.trim() || null,
        exceptionsRaised: exceptions.split('\n').map(s => s.trim()).filter(Boolean),
        periodCovered: period.trim() || null
      });
      setOk(r);
      setTimeout(onDone, 1600);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (ok) {
    return (
      <Message kind="ok">
        Recorded. Evidence written to <code>{ok.artefactPath}</code> with SHA-256 <code>{ok.sha256.slice(0, 16)}…</code>.
        Next due approximately {new Date(ok.nextDueApproximately).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.
      </Message>
    );
  }

  return (
    <form className="cmp-form" onSubmit={submit}>
      {err && <Message>{err}</Message>}

      <div>
        <label htmlFor={`n-${obligation.id}`}>What did you review, and what did you find?</label>
        <textarea
          id={`n-${obligation.id}`}
          value={notes}
          onChange={e => setNotes(e.target.value)}
          placeholder="e.g. Reviewed all 62 enabled accounts against the current staff list. Three leavers still enabled — disabled and confirmed. Two contractors re-scoped to read-only."
          required
        />
        <p className="hint">
          This becomes the audit record. An assessor reads it to judge whether the review was real, so specifics
          matter more than length.
        </p>
      </div>

      <div>
        <label htmlFor={`r-${obligation.id}`}>Evidence references — one per line</label>
        <textarea
          id={`r-${obligation.id}`}
          value={refs}
          onChange={e => setRefs(e.target.value)}
          placeholder={obligation.evidenceRequired.join('\n')}
          required
        />
        <p className="hint">Where the evidence lives: a file path, ticket, meeting record or collected artefact.</p>
      </div>

      <div>
        <label htmlFor={`p-${obligation.id}`}>Period covered (optional)</label>
        <input id={`p-${obligation.id}`} value={period} onChange={e => setPeriod(e.target.value)} placeholder="e.g. Q2 2026" />
      </div>

      <div>
        <label htmlFor={`a-${obligation.id}`}>Approved by (optional)</label>
        <input
          id={`a-${obligation.id}`}
          value={approvedBy}
          onChange={e => setApprovedBy(e.target.value)}
          placeholder={obligation.approver}
        />
        <p className="hint">
          Your own name is taken from your sign-in and cannot be edited. This field records who approved the
          outcome, where that is a different person.
        </p>
      </div>

      <div>
        <label htmlFor={`e-${obligation.id}`}>Exceptions raised (optional, one per line)</label>
        <textarea id={`e-${obligation.id}`} value={exceptions} onChange={e => setExceptions(e.target.value)} />
      </div>

      <div className="cmp-row">
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Recording…' : 'Record completion'}</button>
        <button className="btn btn-ghost" type="button" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
