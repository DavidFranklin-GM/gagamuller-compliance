/**
 * Document library.
 *
 * Documents are rendered on demand from current evidence, not stored as files.
 * So the policy on screen always reflects the position at the moment it is
 * opened — a claim cannot sit asserted in a document while the review behind it
 * is overdue, because there is no stale copy to go out of date.
 *
 * The four states are shown honestly, and UNSUPPORTED is called out: approved,
 * in date, and asserting something that is no longer true. It is the most
 * dangerous of the four precisely because it looks healthy in a file share.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Pill, Message, Loading, Markdown } from './Shared';

const TIERS = { 1: 'Management system core', 2: 'Operational policies', 3: 'Procedures' };

export default function Documents() {
  const [index, setIndex] = useState(null);
  const [sel, setSel] = useState('readiness');
  const [doc, setDoc] = useState(null);
  const [err, setErr] = useState(null);

  const loadIndex = () => api.documents().then(setIndex).catch(e => setErr(e.message));
  useEffect(() => { loadIndex(); }, []);

  useEffect(() => {
    setDoc(null);
    if (sel) api.document(sel).then(setDoc).catch(e => setErr(e.message));
  }, [sel]);

  if (err) return <Message>{err}</Message>;
  if (!index) return <Loading what="Loading document set" />;

  const byTier = {};
  for (const d of index.documents) (byTier[d.tier] = byTier[d.tier] || []).push(d);

  return (
    <>
      {index.totals.unsupported > 0 && (
        <Message kind="warn">
          <strong>{index.totals.unsupported} document{index.totals.unsupported === 1 ? '' : 's'} approved and in
          date but making claims that are no longer backed by a completed review.</strong>{' '}
          This is the state to fix first — it reads as healthy in any file share, and is the one an assessor
          finds by sampling.
        </Message>
      )}

      {index.totals.unknown > 0 && (
        <Message kind="warn">
          <strong>{index.totals.unknown} document{index.totals.unknown === 1 ? '' : 's'} held in the controlled
          library {index.totals.unknown === 1 ? 'has' : 'have'} not been read yet.</strong>{' '}
          Their approval state is whatever SharePoint says, and this platform has not looked. It resolves on the
          next run of the document register collector; if it persists, the collector is not running.
        </Message>
      )}

      <div className="cmp-doc">
        <nav className="cmp-doclist">
          <div className="tier">Generated</div>
          <button aria-current={sel === 'readiness'} onClick={() => setSel('readiness')}>
            Readiness summary
          </button>
          <button aria-current={sel === 'soa'} onClick={() => setSel('soa')}>
            Statement of Applicability
          </button>

          {Object.keys(TIERS).map(t => byTier[t] && (
            <div key={t}>
              <div className="tier">{TIERS[t]}</div>
              {byTier[t].map(d => (
                <button key={d.id} aria-current={sel === d.id} onClick={() => setSel(d.id)}>
                  <span>{d.title}</span>
                  <Pill status={d.status} />
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div>
          {!doc ? <Loading what="Rendering document" /> : (
            <>
              {doc.status && doc.status.status !== 'CURRENT' && (
                <Message kind={doc.status.status === 'UNSUPPORTED' ? 'warn' : 'error'}>
                  <strong>{doc.status.status}.</strong> {doc.status.reason}
                </Message>
              )}
              <Markdown text={doc.markdown} />
              {doc.id !== 'soa' && doc.id !== 'readiness' && (
                doc.source
                  /* Approving here did nothing: documentStatus reads a
                     referenced document's approval from the register snapshot
                     and discards anything recorded through the portal. The form
                     returned a success message and the status never moved. */
                  ? <Message kind="warn">
                      <strong>Approved in the controlled library, not here.</strong> This is the controlled copy
                      held at <code>{doc.source.path}</code> in the {doc.source.library}. Complete its own
                      approval block there and increment the version; the change appears here at the next
                      document register collection. Approving in two places would give you two records that
                      disagree, and the library is the record of issue.
                    </Message>
                  : <ApproveForm doc={doc} onDone={() => { loadIndex(); api.document(sel).then(setDoc); }} />
              )}
            </>
          )}
        </div>
      </div>
    </>
  );
}

function ApproveForm({ doc, onDone }) {
  const [open, setOpen] = useState(false);
  const [version, setVersion] = useState('1.0');
  const [changeNote, setChangeNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [ok, setOk] = useState(null);

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setErr(null);
    try {
      const r = await api.approveDocument({ documentId: doc.id, version, changeNote: changeNote.trim() });
      setOk(r);
      setTimeout(() => { setOpen(false); setOk(null); onDone(); }, 1600);
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="cmp-mt">
        <button className="btn" onClick={() => setOpen(true)}>Approve this version</button>
      </div>
    );
  }

  if (ok) {
    return <Message kind="ok">Approved v{ok.version} as {ok.approvedBy}. Recorded to <code>{ok.artefactPath}</code>.</Message>;
  }

  return (
    <form className="cmp-form cmp-mt" onSubmit={submit}>
      {err && <Message>{err}</Message>}
      <div>
        <label htmlFor="ver">Version</label>
        <input id="ver" value={version} onChange={e => setVersion(e.target.value)} placeholder="1.0" required />
      </div>
      <div>
        <label htmlFor="chg">What changed in this version?</label>
        <textarea id="chg" value={changeNote} onChange={e => setChangeNote(e.target.value)} required
          placeholder="e.g. Initial issue. Or: added the remote working section following the move to permanent hybrid." />
        <p className="hint">
          Becomes the version history. The approver is taken from your sign-in and cannot be entered by hand —
          this document expects approval by the {doc.approver}.
        </p>
      </div>
      <div className="cmp-row">
        <button className="btn" type="submit" disabled={busy}>{busy ? 'Recording…' : 'Approve'}</button>
        <button className="btn btn-ghost" type="button" onClick={() => setOpen(false)} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
