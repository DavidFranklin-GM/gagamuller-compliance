/**
 * Preview entry point. Stubs fetch with the generated fixtures so the real
 * components run unmodified — the preview cannot drift from what ships, because
 * it IS what ships.
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import Compliance from '../src/Compliance.jsx';

const F = window.__FIXTURES__;

const json = body => Promise.resolve({
  ok: true, status: 200,
  json: () => Promise.resolve(body)
});

window.fetch = (url) => {
  const u = new URL(url, 'https://my.gagamuller.com');
  const p = u.pathname.replace(/^\/api\//, '');
  const q = u.searchParams;

  /* Without this the preview sits on the access check for ever, or shows the
     "not a member" message, so nothing below it was ever reviewable here. */
  if (p === 'access') return json({ compliance: true, user: 'preview@gagamuller.com' });
  if (p === 'obligations') return json(F.obligations);
  if (p === 'coverage') return json(F.coverage[q.get('framework') || 'none']);
  if (p === 'evidence') {
    if (q.get('verify')) {
      return json({ artefactPath: q.get('verify'), match: true, actual: q.get('sha256'),
                    expected: q.get('sha256'),
                    interpretation: 'The stored artefact matches the hash recorded at collection time.' });
    }
    return json(F.evidence);
  }
  /* Approving a referenced document is refused by the API, so the preview has
     to refuse it too or the harness tests a behaviour that does not exist. */
  if (p === 'documents/approve') {
    return Promise.resolve({
      ok: false, status: 409,
      json: () => Promise.resolve({ error: 'Approve it in the controlled library.' })
    });
  }
  if (p === 'documents') {
    const id = q.get('id');
    return json(id ? F.documentBodies[id] : F.documentsIndex);
  }
  /* Artefact content, so the Read action can be exercised here rather than
     only against the live tenant. Invented content: the real artefacts hold
     staff data and must not sit in a repository. */
  if (p === 'artefact') {
    return json({
      path: q.get('path'),
      intact: true,
      sizeBytes: 412,
      body: JSON.stringify({
        collectedAt: '2026-07-24T02:00:03.000Z',
        note: 'Preview fixture. The live endpoint returns the collected artefact.',
        users: [
          { upn: 'sample.one@example.invalid', enabled: true, lastSignIn: '2026-07-23T18:04:11Z' },
          { upn: 'sample.two@example.invalid', enabled: false, lastSignIn: '2026-02-11T09:22:40Z' }
        ]
      }, null, 2)
    });
  }
  return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found in preview' }) });
};

createRoot(document.getElementById('root')).render(<Compliance />);
