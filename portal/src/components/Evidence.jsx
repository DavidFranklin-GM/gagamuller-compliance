/**
 * Evidence register.
 *
 * Two actions, and the distinction between them is the point.
 *
 * Verify re-hashes the stored artefact and compares it with the hash recorded
 * at collection time. It reads no content, so it is the cheap sweep: run it
 * across the register and see that nothing has been altered.
 *
 * Read opens the artefact itself, with that same hash check applied to what is
 * being shown. This view originally offered only Verify, on the reasoning that
 * the artefacts hold user inventories and sign-in data and a compliance
 * dashboard should not become a personal-data browser. That reasoning was
 * sound and the conclusion was still wrong: confirming an artefact satisfies a
 * control means reading it, and "verified intact" answers a question nobody
 * asked if the reader cannot see what was verified. An assessor asks what is
 * in it, not whether its checksum matches.
 *
 * The original concern is handled where it belongs, in GetArtefact: membership
 * checked per request, one artefact at a time by explicit path, never listed in
 * bulk, and every read logged so that access to staff data in the evidence is
 * itself auditable.
 */

import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { Message, Loading } from './Shared';

export default function Evidence() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [verifying, setVerifying] = useState(null);
  const [results, setResults] = useState({});
  const [opening, setOpening] = useState(null);
  const [artefact, setArtefact] = useState(null);
  const [readErr, setReadErr] = useState(null);
  const panel = useRef(null);

  useEffect(() => { api.evidence({ limit: 200 }).then(setData).catch(e => setErr(e.message)); }, []);

  const verify = async row => {
    setVerifying(row.artefactPath);
    try {
      const r = await api.verifyArtefact(row.artefactPath, row.sha256);
      setResults(x => ({ ...x, [row.artefactPath]: r }));
    } catch (e) {
      setResults(x => ({ ...x, [row.artefactPath]: { match: false, interpretation: e.message } }));
    } finally {
      setVerifying(null);
    }
  };

  /* The hash is sent with the request so the server compares what it serves
     against what was recorded, rather than the browser being told the answer. */
  const open = async row => {
    setOpening(row.artefactPath);
    setReadErr(null);
    try {
      setArtefact(await api.artefact(row.artefactPath, row.sha256));
    } catch (e) {
      setReadErr(e.message);
      setArtefact(null);
    } finally {
      setOpening(null);
    }
  };

  /* The register runs to fifty rows and more, so an artefact opened from a row
     near the top used to render a screenful below the fold: the click appeared
     to do nothing, and the only thing still on screen was the unrelated
     collection-failure banner. The panel now sits above the table and is
     scrolled to, so the result of the click is always where the eye is. */
  useEffect(() => {
    if (artefact && panel.current && panel.current.scrollIntoView) {
      panel.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [artefact]);

  if (err) return <Message>{err}</Message>;
  if (!data) return <Loading what="Loading evidence register" />;

  if (!data.entries.length) {
    return (
      <div className="cmp-empty">
        No evidence collected yet. Once the collector runs, every artefact appears here with the hash recorded
        at collection time.
      </div>
    );
  }

  return (
    <>
      <p className="sub cmp-sub-tight">
        {data.totals.collected} successful collections · {data.totals.failed} failed ·{' '}
        {data.totals.collectorsConfigured} collectors configured
      </p>

      {data.recentFailures.length > 0 && (
        <Message>
          <strong>{data.recentFailures.length} collection failure(s) recorded.</strong> A failed run is a gap in
          the observation window and cannot be backfilled — investigate the same day.
        </Message>
      )}

      {readErr && <Message>{readErr}</Message>}

      {artefact && (
        <div className="cmp-artefact" ref={panel}>
          <div className="cmp-detail-head">
            <h3>{artefact.path}</h3>
            <button type="button" className="cmp-btn" onClick={() => setArtefact(null)}>Close</button>
          </div>
          <p className="sub">
            {artefact.intact === true &&
              <>Hash matches the value recorded at collection, so this is what was collected and nothing has changed since.</>}
            {artefact.intact === false &&
              <strong>Hash does NOT match the recorded value. Treat this artefact as suspect and do not attest against it.</strong>}
            {artefact.intact === null &&
              <>No hash was recorded for this artefact, so its integrity cannot be confirmed.</>}
          </p>
          <pre className="cmp-pre">{artefact.body}</pre>
        </div>
      )}

      <div className="cmp-tablewrap">
        <table className="cmp-table">
          <thead>
            <tr>
              <th className="w-when">Collected</th>
              <th>Evidence</th>
              <th className="w-st">Status</th>
              <th className="w-hash">SHA-256</th>
              <th className="w-int">Integrity</th>
              <th className="w-read">Content</th>
            </tr>
          </thead>
          <tbody>
            {data.entries.map((e, i) => {
              const r = results[e.artefactPath];
              return (
                <tr key={i}>
                  <td className="mono">
                    {new Date(e.collectedAt).toLocaleString('en-GB', {
                      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
                    })}
                  </td>
                  <td>
                    <div className="strong">{e.title}</div>
                    <div className="t-sub">
                      {e.controls.iso27001.length > 0 && `ISO 27001: ${e.controls.iso27001.join(', ')}`}
                      {e.controls.soc2.length > 0 && ` · SOC 2: ${e.controls.soc2.join(', ')}`}
                    </div>
                    {e.error && <div className="t-err">{e.error}</div>}
                  </td>
                  <td>
                    <span className={`pill ${e.status === 'Collected' ? 'pill-ok' : 'pill-overdue'}`}>
                      {e.status}
                    </span>
                  </td>
                  <td className="mono">{e.sha256 ? e.sha256.slice(0, 12) + '…' : '—'}</td>
                  <td>
                    {!e.sha256 ? <span className="t-muted">—</span> : r ? (
                      <span className={r.match ? 't-ok' : 't-bad'}>
                        {r.match ? 'Verified intact' : 'MISMATCH'}
                      </span>
                    ) : (
                      <button
                        className="btn btn-ghost btn-xs"
                        onClick={() => verify(e)}
                        disabled={verifying === e.artefactPath}
                      >
                        {verifying === e.artefactPath ? 'Checking…' : 'Verify'}
                      </button>
                    )}
                  </td>
                  <td>
                    {e.status === 'Collected' && e.artefactPath ? (
                      <button
                        className="btn btn-ghost btn-xs"
                        onClick={() => open(e)}
                        disabled={opening === e.artefactPath}
                      >
                        {opening === e.artefactPath ? 'Opening…' : 'Read'}
                      </button>
                    ) : (
                      /* A failed run records the failure, not an artefact. */
                      <span className="t-muted">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
