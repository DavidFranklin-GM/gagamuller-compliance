/**
 * Compliance API client.
 *
 * All requests are same-origin relative paths. The portal is served by the hub,
 * and /api is proxied to the linked Functions app, so there is no token to
 * acquire, no CORS, and nothing bearer-shaped in the browser. Authentication is
 * the session cookie the platform already set — which is exactly why the earlier
 * MSAL-in-the-browser approach was removed from the hub.
 */

async function get(path, params) {
  const qs = params ? '?' + new URLSearchParams(params) : '';
  const r = await fetch(`/api/${path}${qs}`, { credentials: 'include', cache: 'no-store' });
  if (r.status === 401) throw new ApiError('Your session has expired. Reload the page to sign in again.', 401);
  if (!r.ok) throw new ApiError(await message(r), r.status);
  return r.json();
}

async function post(path, body) {
  const r = await fetch(`/api/${path}`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!r.ok) throw new ApiError(await message(r), r.status);
  return r.json();
}

async function message(r) {
  try {
    const j = await r.json();
    return j.error || `Request failed (${r.status})`;
  } catch {
    return `Request failed (${r.status})`;
  }
}

export class ApiError extends Error {
  constructor(msg, status) {
    super(msg);
    this.status = status;
  }
}

export const api = {
  coverage: framework => get('coverage', framework ? { framework } : null),
  obligations: () => get('obligations'),
  evidence: params => get('evidence', params),
  verifyArtefact: (path, sha256) => get('evidence', { verify: path, sha256 }),
  documents: () => get('documents'),
  document: id => get('documents', { id }),
  attest: payload => post('attestations', payload),
  approveDocument: payload => post('documents/approve', payload),

  /* Control attestation and evidence inspection. Added with the attestation
     view: coverage could say a control was evidenced, but nothing let a person
     read the evidence and confirm it actually satisfies the control. */
  controlEvidence: (framework, controlId) => get(`controls/${framework}/${encodeURIComponent(controlId)}`),
  attestControl: payload => post('controls/attest', payload),
  artefact: (path, sha256) => get('artefact', sha256 ? { path, sha256 } : { path }),
  exportPack: params => get('export', params)
};
