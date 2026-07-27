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
  if (p === 'documents') {
    const id = q.get('id');
    return json(id ? F.documentBodies[id] : F.documentsIndex);
  }
  return Promise.resolve({ ok: false, status: 404, json: () => Promise.resolve({ error: 'not found in preview' }) });
};

createRoot(document.getElementById('root')).render(<Compliance />);
