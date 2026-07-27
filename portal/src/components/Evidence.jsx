/**
 * Evidence register.
 *
 * Artefact CONTENT is deliberately not shown. The evidence includes user
 * inventories and sign-in data; the register proves it exists, when it was
 * collected, and that it is intact — without turning the compliance dashboard
 * into a personal-data browser that everyone with portal access can read.
 *
 * The Verify action re-hashes the stored artefact and compares it with the hash
 * recorded at collection time. That is the property that makes this register
 * worth more than a folder of exports, and it is the demonstration to run in
 * front of an assessor.
 */

import { useEffect, useState } from 'react';
import { api } from '../api';
import { Message, Loading } from './Shared';

export default function Evidence() {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [verifying, setVerifying] = useState(null);
  const [results, setResults] = useState({});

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

      <div className="cmp-tablewrap">
        <table className="cmp-table">
          <thead>
            <tr>
              <th className="w-when">Collected</th>
              <th>Evidence</th>
              <th className="w-st">Status</th>
              <th className="w-hash">SHA-256</th>
              <th className="w-int">Integrity</th>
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
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
