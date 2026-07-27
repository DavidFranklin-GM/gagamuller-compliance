/**
 * Timer-triggered identity and endpoint evidence collection.
 *
 * Runs on a schedule and captures a contemporaneous, hashed snapshot of the
 * controls an ISO 27001 or SOC 2 auditor will sample. "Contemporaneous" is the
 * operative word: SOC 2 Type II and ISO surveillance both assess whether
 * controls OPERATED over a period, and evidence cannot be created retroactively.
 * Every run this function completes is a day of observation window earned.
 *
 * Read-only throughout, via managed identity. It cannot change the tenant.
 */

const { COLLECTORS } = require("../shared/controls");
const { writeEvidence, writeFailure } = require("../shared/store");
const graph = require("../shared/graph");

/* ---------- individual collectors ---------- */

async function entraUsers() {
  const users = await graph.getAll(
    "/users?$select=id,displayName,userPrincipalName,accountEnabled,userType,createdDateTime,signInActivity&$top=999"
  );
  const now = Date.now();
  const dormantDays = 90;
  const rows = users.map(u => ({
    id: u.id,
    upn: u.userPrincipalName,
    displayName: u.displayName,
    enabled: u.accountEnabled,
    type: u.userType,
    created: u.createdDateTime,
    lastSignIn: u.signInActivity && u.signInActivity.lastSignInDateTime
  }));
  const dormant = rows.filter(
    r => r.enabled && r.lastSignIn && (now - Date.parse(r.lastSignIn)) / 86400000 > dormantDays
  );
  return {
    payload: { collectedAt: new Date().toISOString(), users: rows },
    summary: {
      total: rows.length,
      enabled: rows.filter(r => r.enabled).length,
      disabled: rows.filter(r => !r.enabled).length,
      guests: rows.filter(r => r.type === "Guest").length,
      dormantOver90Days: dormant.length
    }
  };
}

async function entraMfa() {
  const reg = await graph.getAll("/reports/authenticationMethods/userRegistrationDetails?$top=999");
  const rows = reg.map(r => ({
    upn: r.userPrincipalName,
    mfaCapable: r.isMfaCapable,
    mfaRegistered: r.isMfaRegistered,
    passwordless: r.isPasswordlessCapable,
    ssprRegistered: r.isSsprRegistered,
    methods: r.methodsRegistered
  }));
  return {
    payload: { collectedAt: new Date().toISOString(), registrations: rows },
    summary: {
      total: rows.length,
      mfaRegistered: rows.filter(r => r.mfaRegistered).length,
      notMfaRegistered: rows.filter(r => !r.mfaRegistered).length,
      passwordlessCapable: rows.filter(r => r.passwordless).length
    }
  };
}

async function entraPrivilegedRoles() {
  const roles = await graph.getAll("/directoryRoles");
  const out = [];
  for (const role of roles) {
    const members = await graph.getAll(
      `/directoryRoles/${role.id}/members?$select=id,displayName,userPrincipalName`
    );
    for (const m of members) {
      out.push({
        role: role.displayName,
        roleTemplateId: role.roleTemplateId,
        memberId: m.id,
        member: m.displayName,
        upn: m.userPrincipalName
      });
    }
  }
  const byRole = {};
  for (const r of out) byRole[r.role] = (byRole[r.role] || 0) + 1;
  return {
    payload: { collectedAt: new Date().toISOString(), assignments: out },
    summary: { roles: roles.length, assignments: out.length, byRole }
  };
}

async function conditionalAccess() {
  const pols = await graph.getAll("/identity/conditionalAccess/policies");
  const rows = pols.map(p => {
    const u = (p.conditions && p.conditions.users) || {};
    const g = p.grantControls || {};
    return {
      id: p.id,
      name: p.displayName,
      state: p.state,
      includeUsers: u.includeUsers || [],
      includeGroups: u.includeGroups || [],
      includeRoles: u.includeRoles || [],
      excludeUsers: u.excludeUsers || [],
      excludeGroups: u.excludeGroups || [],
      excludeRoles: u.excludeRoles || [],
      platforms: (p.conditions && p.conditions.platforms) || null,
      grantControls: g.builtInControls || [],
      authenticationStrength: (g.authenticationStrength || {}).displayName || null,
      operator: g.operator
    };
  });

  /* Surface the two failure modes that look like coverage but are not:
     policies that are not enforcing, and policies scoped to nothing. */
  const notEnforcing = rows.filter(r => r.state !== "enabled").map(r => r.name);
  const inert = rows.filter(r => {
    if (r.state !== "enabled") return false;
    const scoped =
      r.includeUsers.length || r.includeGroups.length || r.includeRoles.length;
    if (!scoped) return true;
    const p = r.platforms;
    if (p && Array.isArray(p.includePlatforms) && Array.isArray(p.excludePlatforms)) {
      return p.includePlatforms.every(x => p.excludePlatforms.includes(x));
    }
    return false;
  }).map(r => r.name);

  const excludedUsers = new Set();
  rows.forEach(r => r.excludeUsers.forEach(x => excludedUsers.add(x)));

  return {
    payload: { collectedAt: new Date().toISOString(), policies: rows },
    summary: {
      total: rows.length,
      enabled: rows.filter(r => r.state === "enabled").length,
      notEnforcing,
      inertEnabledPolicies: inert,
      distinctExcludedUsers: excludedUsers.size
    }
  };
}

async function intuneCompliance() {
  const devices = await graph.getAll(
    "/deviceManagement/managedDevices?$select=id,deviceName,operatingSystem,osVersion,complianceState,lastSyncDateTime,userPrincipalName,managedDeviceOwnerType&$top=999"
  );
  const rows = devices.map(d => ({
    name: d.deviceName,
    os: d.operatingSystem,
    osVersion: d.osVersion,
    compliance: d.complianceState,
    lastSync: d.lastSyncDateTime,
    upn: d.userPrincipalName,
    ownership: d.managedDeviceOwnerType
  }));
  const byState = {};
  rows.forEach(r => { byState[r.compliance] = (byState[r.compliance] || 0) + 1; });
  return {
    payload: { collectedAt: new Date().toISOString(), devices: rows },
    summary: { total: rows.length, byComplianceState: byState }
  };
}

async function secretExpiry() {
  const apps = await graph.getAll(
    "/applications?$select=id,appId,displayName,passwordCredentials,keyCredentials&$top=999"
  );
  const now = Date.now();
  const rows = [];
  for (const a of apps) {
    for (const c of a.passwordCredentials || []) {
      rows.push({
        app: a.displayName, appId: a.appId, kind: "secret",
        name: c.displayName, expires: c.endDateTime,
        daysRemaining: Math.round((Date.parse(c.endDateTime) - now) / 86400000)
      });
    }
    for (const c of a.keyCredentials || []) {
      rows.push({
        app: a.displayName, appId: a.appId, kind: "certificate",
        name: c.displayName, expires: c.endDateTime,
        daysRemaining: Math.round((Date.parse(c.endDateTime) - now) / 86400000)
      });
    }
  }
  return {
    payload: { collectedAt: new Date().toISOString(), credentials: rows },
    summary: {
      total: rows.length,
      expired: rows.filter(r => r.daysRemaining < 0).length,
      expiringWithin30Days: rows.filter(r => r.daysRemaining >= 0 && r.daysRemaining <= 30).length
    }
  };
}

const RUNNERS = {
  entraUsers,
  entraMfa,
  entraPrivilegedRoles,
  conditionalAccess,
  intuneCompliance,
  secretExpiry
};

module.exports = async function (context, myTimer) {
  const started = Date.now();
  const results = [];

  /* Which collectors to run this invocation. Defaults to all; the manual HTTP
     webhook can pass a subset for testing. */
  const only = (process.env.COLLECT_ONLY || "").split(",").map(s => s.trim()).filter(Boolean);
  const ids = only.length ? only : Object.keys(RUNNERS);

  for (const id of ids) {
    const collector = COLLECTORS[id];
    const run = RUNNERS[id];
    if (!collector || !run) {
      context.log.warn(`unknown collector: ${id}`);
      continue;
    }
    try {
      const { payload, summary } = await run();
      const record = await writeEvidence(collector, payload, summary);
      context.log(`${id}: collected -> ${record.artefactPath} (${record.sizeBytes} bytes)`);
      results.push({ id, status: "Collected", summary });
    } catch (e) {
      context.log.error(`${id}: FAILED - ${e && e.message}`);
      await writeFailure(collector, e).catch(() => {});
      results.push({ id, status: "Failed", error: String(e && e.message) });
    }
  }

  const ok = results.filter(r => r.status === "Collected").length;
  context.log(
    `identity evidence run complete: ${ok}/${results.length} collected in ${Date.now() - started}ms`
  );
};
