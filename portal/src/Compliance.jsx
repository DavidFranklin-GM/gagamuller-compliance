/**
 * Compliance portal root.
 *
 * Mounts at /compliance inside the hub SPA, so it inherits the hub's session,
 * header and theme. It deliberately declares no theme handling of its own: the
 * hub already sets data-theme on <html>, and compliance.css consumes the same
 * custom properties as every other hub view. See UI-CONVENTIONS.md.
 *
 * Tab state lives in the URL hash so a specific view can be linked to — which
 * matters because reminder emails point people straight at an obligation.
 */

import { useEffect, useState } from 'react';
import Dashboard from './components/Dashboard';
import Obligations from './components/Obligations';
import Controls from './components/Controls';
import Documents from './components/Documents';
import Evidence from './components/Evidence';
import './styles/compliance.css';

const TABS = [
  { key: 'dashboard', label: 'Readiness', C: Dashboard },
  { key: 'obligations', label: 'Obligations', C: Obligations },
  { key: 'controls', label: 'Controls', C: Controls },
  { key: 'documents', label: 'Documents', C: Documents },
  { key: 'evidence', label: 'Evidence', C: Evidence }
];

/* Guarded so the component can be rendered without a DOM — by the smoke test,
   and by any prerender or SSR step the hub might later add. Reading
   window.location during render would otherwise throw before anything mounts. */
const fromHash = () => {
  if (typeof window === 'undefined') return 'dashboard';
  const m = (window.location.hash || '').match(/[#&]view=([a-z]+)/);
  return TABS.some(t => t.key === (m && m[1])) ? m[1] : 'dashboard';
};

export default function Compliance() {
  const [tab, setTab] = useState(fromHash);
  /* null = still checking, false = not a member, true = allowed */
  const [access, setAccess] = useState(null);

  /* The route itself is only gated to `authenticated`, because SWA cannot see
     Entra group membership. Authorisation lives in the API, which checks the
     group on every call. Asking once up front means someone without access gets
     a clear explanation rather than five panels each failing with a 403. */
  useEffect(() => {
    fetch('/api/access', { credentials: 'include', cache: 'no-store' })
      .then(r => (r.ok ? r.json() : null))
      .then(d => setAccess(Boolean(d && d.compliance)))
      .catch(() => setAccess(false));
  }, []);

  useEffect(() => {
    const onHash = () => setTab(fromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const go = key => {
    setTab(key);
    /* replaceState rather than pushState: moving between tabs should not fill
       the back button with steps the user has to walk out of. */
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `${window.location.pathname}#view=${key}`);
    }
  };

  const Active = (TABS.find(t => t.key === tab) || TABS[0]).C;

  if (access === null) {
    return <div className="cmp"><div className="cmp-loading">Checking access…</div></div>;
  }

  if (access === false) {
    return (
      <div className="cmp">
        <h1>Compliance</h1>
        <div className="cmp-msg cmp-msg-warn">
          <strong>You don’t have access to this area.</strong> Compliance evidence is restricted to members of
          the ISMS group, because it holds security posture information and allows reviews to be signed off.
          Contact IT if you need access.
        </div>
      </div>
    );
  }

  return (
    <div className="cmp">
      <h1>Compliance</h1>
      <p className="sub">
        ISO/IEC 27001:2022, ISO 9001:2015 and SOC 2 — evidence, obligations and the documented management
        system, generated from what is actually being collected.
      </p>

      <div className="cmp-tabs" role="tablist">
        {TABS.map(t => (
          <button
            key={t.key}
            role="tab"
            className="cmp-tab"
            aria-selected={tab === t.key}
            onClick={() => go(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Active onNavigate={go} />
    </div>
  );
}
