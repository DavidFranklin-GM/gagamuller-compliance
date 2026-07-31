/**
 * One control, everything that evidences it, and the ability to say so.
 *
 * WHY THIS PANEL EXISTS
 * The rest of the portal is organised by evidence type — a list of artefacts, a
 * list of obligations, a list of documents. An assessor works the other way
 * round: they pick a control and ask what supports it. Answering that meant
 * cross-referencing three tabs by hand, which is also why nobody had ever
 * confirmed the mappings were sound.
 *
 * The attest action is deliberately not a single button on the list view. You
 * have to open the control, and the artefacts are readable from here, because an
 * attestation that can be given without reading anything is worth nothing — and
 * would put a named person's judgement against evidence they never saw.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pill, Message, Loading } from './Shared';

/* Attestation states borrow the existing pill vocabulary rather than adding a
   second colour language to the same screen. */
const ATTEST_PILL = {
  CURRENT: 'OK',
  DUE_SOON: 'DUE_SOON',
  EXPIRED: 'OVERDUE',
  NONE: 'BASELINE'
};

export default function ControlDetail({ framework, controlId, onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [artefact, setArtefact] = useState(null);
  const [loadingArtefact, setLoadingArtefact] = useState(null);

  const load = () => {
    setData(null); setErr(null);
    api.controlEvidence(framework, controlId).then(setData).catch(e => setErr(e.message));
  };
  useEffect(load, [framework, controlId]);

  async function openArtefact(a) {
    setLoadingArtefact(a.path);
    try {
      setArtefact(await api.artefact(a.path, a.sha256));
    } catch (e) {
      setErr(e.message);
    } finally {
      setLoadingArtefact(null);
    }
  }

  async function attest() {
    setSaving(true); setErr(null);
    try {
      await api.attestControl({
        framework, controlId, note,
        evidence: (data.artefacts || []).map(a => ({ path: a.path, sha256: a.sha256 }))
      });
      setNote('');
      load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  }

  if (err && !data) return <Message>{err}</Message>;
  if (!data) return <Loading />;

  const att = data.attestation || {};

  return (
    <div className="cmp-detail">
      <div className="cmp-detail-head">
        <h2>{controlId}</h2>
        <button type="button" className="cmp-btn" onClick={onClose}>Back to controls</button>
      </div>

      {err && <Message>{err}</Message>}

      {/* Collected and attested are separate claims and are shown as such. */}
      <div className="cmp-grid">
        <div className="cmp-card">
          <h3>Evidence held</h3>
          <div className="cmp-stat">{data.hasEvidence ? 'Yes' : 'None'}</div>
          <p className="note">
            {data.artefacts.length} artefact(s) · {data.obligations.length} obligation(s) · {data.documents.length} document(s)
          </p>
        </div>
        <div className="cmp-card">
          <h3>Confirmed by a person</h3>
          <div className="cmp-stat"><Pill status={ATTEST_PILL[att.status] || 'BASELINE'} /></div>
          <p className="note">
            {att.attestedBy
              ? `${att.attestedBy}, ${att.ageDays} day(s) ago`
              : 'Nobody has confirmed this evidence satisfies the control.'}
          </p>
        </div>
      </div>

      {att.evidenceChanged && (
        <Message>
          <strong>The evidence has changed since this was confirmed.</strong>{' '}
          {att.changes.length} change(s). The attestation still stands for its period — it records
          what was reviewed at the time — but it was made against a different set of artefacts.
        </Message>
      )}

      <h3>Collected artefacts</h3>
      {!data.artefacts.length && <p className="sub">No collector produces evidence for this control.</p>}
      {data.artefacts.map(a => (
        <div key={a.path} className="cmp-row">
          <div>
            <strong>{a.collectorTitle}</strong>
            <div className="sub">{new Date(a.collectedAt).toLocaleString()} · {a.sizeBytes} bytes</div>
            <code className="cmp-hash">{a.sha256.slice(0, 16)}…</code>
          </div>
          <button type="button" className="cmp-btn" disabled={loadingArtefact === a.path}
                  onClick={() => openArtefact(a)}>
            {loadingArtefact === a.path ? 'Opening…' : 'Read'}
          </button>
        </div>
      ))}

      {artefact && (
        <div className="cmp-artefact">
          <div className="cmp-detail-head">
            <h3>{artefact.path}</h3>
            <button type="button" className="cmp-btn" onClick={() => setArtefact(null)}>Close</button>
          </div>
          <p className="sub">
            {artefact.intact === true && <>Hash matches the value recorded at collection — this is what was collected.</>}
            {artefact.intact === false && <strong>Hash does NOT match the recorded value. Treat this artefact as suspect.</strong>}
            {artefact.intact === null && <>No hash was recorded for this artefact, so integrity cannot be confirmed.</>}
          </p>
          <pre className="cmp-pre">{artefact.body}</pre>
        </div>
      )}

      <h3>Obligations</h3>
      {!data.obligations.length && <p className="sub">No manual review is mapped to this control.</p>}
      {data.obligations.map(o => (
        <div key={o.id} className="cmp-row">
          <div><strong>{o.title}</strong><div className="sub">{o.cadence} · {o.owner}</div></div>
          <Pill status={o.status} />
        </div>
      ))}

      <h3>Documents</h3>
      {!data.documents.length && <p className="sub">No document is mapped to this control.</p>}
      {data.documents.map(d => (
        <div key={d.id} className="cmp-row">
          <div>
            <strong>{d.title}</strong>
            <div className="sub">
              {d.source ? `ISMS Library · ${d.source.path}` : 'Generated by this platform'}
              {d.dateIsProxy && ' · approval date approximated from Modified'}
            </div>
          </div>
          <Pill status={d.status} />
        </div>
      ))}

      <h3>Confirm this control</h3>
      {!data.hasEvidence ? (
        <Message>
          There is nothing to confirm yet. Attesting a control with no evidence would be signing off an
          empty folder, so it is refused.
        </Message>
      ) : (
        <>
          <p className="sub">
            Records that you have reviewed the evidence above and consider it to satisfy {controlId}.
            The artefact hashes are stored with it, so what you saw is reproducible.
          </p>
          <textarea className="cmp-textarea" rows={3} value={note} maxLength={4000}
                    placeholder="Anything an assessor should know about this judgement (optional)"
                    onChange={e => setNote(e.target.value)} />
          <button type="button" className="cmp-btn" disabled={saving} onClick={attest}>
            {saving ? 'Recording…' : att.status === 'NONE' ? 'Confirm this control' : 'Re-confirm this control'}
          </button>
        </>
      )}
    </div>
  );
}
