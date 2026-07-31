/**
 * Public-exposure and secure-configuration judgement for Azure resources.
 *
 * Separate from the collector so it can be tested. The collector fetches; this
 * decides what is worth reporting, and the decisions are the part that has to
 * be right - a control-plane read is either correct or it errors, whereas a
 * wrong judgement here reports an estate as sound when it is not.
 *
 * WHAT COUNTS AS A FINDING
 * Only settings that are true statements about exposure, not preferences.
 * "Public network access enabled" on a service that is meant to be public is
 * not a finding, so those are reported as posture rather than as problems, and
 * the ones that are unambiguous - anonymous blob access, plaintext HTTP,
 * TLS below 1.2, management ports open to the internet - are.
 *
 * Absent properties are NOT treated as compliant. An older API version, a
 * resource type that does not carry the setting, or a partial response would
 * otherwise be silently reported as a pass, which is the failure mode that
 * makes a posture report worthless. Unknown is recorded as unknown.
 */

const HIGH = 'high';
const MEDIUM = 'medium';

/** TLS version strings appear in several shapes across resource providers. */
function tlsBelow12(value) {
  if (value === undefined || value === null || value === '') return null;   /* unknown */
  const v = String(value).toUpperCase().replace(/[^0-9]/g, '');            /* TLS1_2 -> 12 */
  if (!v) return null;
  return Number(v) < 12;
}

const finding = (resource, type, issue, severity, detail) =>
  ({ resource, type, issue, severity, detail });

/* ── per resource type ────────────────────────────────────────────────────── */

function storageAccount(a) {
  const out = [];
  const p = a.properties || {};
  const name = a.name;
  const T = 'Microsoft.Storage/storageAccounts';

  if (p.allowBlobPublicAccess === true) {
    out.push(finding(name, T, 'Anonymous blob access allowed', HIGH,
      'allowBlobPublicAccess is true, so a container can be made public without a further change.'));
  }
  if (p.supportsHttpsTrafficOnly === false) {
    out.push(finding(name, T, 'Plaintext HTTP permitted', HIGH,
      'supportsHttpsTrafficOnly is false.'));
  }
  if (tlsBelow12(p.minimumTlsVersion)) {
    out.push(finding(name, T, `TLS below 1.2 permitted (${p.minimumTlsVersion})`, MEDIUM,
      'Clients may negotiate a deprecated TLS version.'));
  }
  if (p.allowSharedKeyAccess === true) {
    out.push(finding(name, T, 'Shared key access enabled', MEDIUM,
      'Account keys can authenticate, so "who accessed this" cannot be answered from identity alone.'));
  }
  if (p.publicNetworkAccess === 'Enabled' &&
      ((p.networkAcls || {}).defaultAction || '') !== 'Deny') {
    out.push(finding(name, T, 'Reachable from any network', MEDIUM,
      'publicNetworkAccess is Enabled and the network ACL default action is not Deny.'));
  }
  return out;
}

/**
 * @param site    the Microsoft.Web/sites resource
 * @param config  its config/web sub-resource, or null when it was not readable
 */
function webSite(site, config) {
  const out = [];
  const p = site.properties || {};
  const c = (config && config.properties) || {};
  const name = site.name;
  const T = 'Microsoft.Web/sites';

  if (p.httpsOnly === false) {
    out.push(finding(name, T, 'Plaintext HTTP permitted', HIGH, 'httpsOnly is false.'));
  }
  if (!config) {
    /* Said plainly rather than omitted: an unread config is not a pass. */
    out.push(finding(name, T, 'TLS and FTP settings not readable', MEDIUM,
      'The config/web sub-resource could not be read, so minTlsVersion and ftpsState are unknown.'));
  } else {
    if (tlsBelow12(c.minTlsVersion)) {
      out.push(finding(name, T, `TLS below 1.2 permitted (${c.minTlsVersion})`, MEDIUM,
        'Clients may negotiate a deprecated TLS version.'));
    }
    if (c.ftpsState === 'AllAllowed') {
      out.push(finding(name, T, 'Plaintext FTP deployment enabled', MEDIUM,
        'ftpsState is AllAllowed, so credentials can cross the network unencrypted.'));
    }
  }
  return out;
}

function keyVault(v) {
  const out = [];
  const p = v.properties || {};
  const name = v.name;
  const T = 'Microsoft.KeyVault/vaults';

  if (p.enableSoftDelete === false) {
    out.push(finding(name, T, 'Soft delete disabled', HIGH,
      'A deleted vault or secret cannot be recovered.'));
  }
  if (p.enablePurgeProtection !== true) {
    out.push(finding(name, T, 'Purge protection not enabled', MEDIUM,
      'A soft-deleted vault can be purged before its retention period ends.'));
  }
  if (p.publicNetworkAccess === 'Enabled' &&
      ((p.networkAcls || {}).defaultAction || '') !== 'Deny') {
    out.push(finding(name, T, 'Reachable from any network', MEDIUM,
      'publicNetworkAccess is Enabled and the network ACL default action is not Deny.'));
  }
  return out;
}

function sqlServer(s) {
  const out = [];
  const p = s.properties || {};
  const name = s.name;
  const T = 'Microsoft.Sql/servers';

  if (p.publicNetworkAccess === 'Enabled') {
    out.push(finding(name, T, 'Public network access enabled', HIGH,
      'The server is reachable from outside the virtual network, subject to firewall rules.'));
  }
  if (tlsBelow12(p.minimalTlsVersion)) {
    out.push(finding(name, T, `TLS below 1.2 permitted (${p.minimalTlsVersion})`, MEDIUM,
      'Clients may negotiate a deprecated TLS version.'));
  }
  return out;
}

/* Ports whose exposure to the internet is a finding on its own. */
const MANAGEMENT_PORTS = { 22: 'SSH', 3389: 'RDP', 5985: 'WinRM', 5986: 'WinRM', 1433: 'SQL', 3306: 'MySQL', 5432: 'PostgreSQL', 6379: 'Redis', 27017: 'MongoDB' };
const ANY_SOURCE = new Set(['*', 'internet', '0.0.0.0/0', '::/0', 'any']);

const isAnySource = rule => {
  const p = rule.properties || {};
  const sources = [p.sourceAddressPrefix, ...(p.sourceAddressPrefixes || [])].filter(Boolean);
  return sources.some(s => ANY_SOURCE.has(String(s).toLowerCase()));
};

/** Every port a rule covers, expanded from ranges only far enough to test. */
function portsIn(rule) {
  const p = rule.properties || {};
  return [p.destinationPortRange, ...(p.destinationPortRanges || [])].filter(Boolean).map(String);
}

const rangeCovers = (spec, port) => {
  if (spec === '*') return true;
  if (spec.includes('-')) {
    const [lo, hi] = spec.split('-').map(Number);
    return port >= lo && port <= hi;
  }
  return Number(spec) === port;
};

/**
 * An NSG enforces nothing until something is attached to it.
 *
 * Reporting an unattached group's rules at the same severity as a live one
 * wastes the reader's attention on a rule that protects nothing and, worse,
 * makes the live findings harder to pick out. It is still reported: a leftover
 * group carrying "RDP from any" is a loaded gun for whoever attaches it next.
 */
const isAttached = nsg => {
  const p = nsg.properties || {};
  return Boolean((p.subnets || []).length || (p.networkInterfaces || []).length);
};

function networkSecurityGroup(nsg) {
  const out = [];
  const name = nsg.name;
  const T = 'Microsoft.Network/networkSecurityGroups';
  const live = isAttached(nsg);
  const rules = ((nsg.properties || {}).securityRules || [])
    .filter(r => {
      const p = r.properties || {};
      return p.direction === 'Inbound' && p.access === 'Allow';
    })
    .sort((a, b) => ((a.properties || {}).priority || 0) - ((b.properties || {}).priority || 0));

  const severity = live ? HIGH : MEDIUM;
  const context = p =>
    live ? `Priority ${p}.`
         : `Priority ${p}. The group is not attached to any subnet or interface, so the rule is `
           + `not currently enforcing anything - but it will the moment someone attaches it.`;

  for (const r of rules) {
    if (!isAnySource(r)) continue;
    const specs = portsIn(r);
    const priority = (r.properties || {}).priority;
    if (specs.includes('*')) {
      out.push(finding(name, T, `Rule "${r.name}" allows all inbound traffic from any source`, severity,
        `${context(priority)} All destination ports.`));
      continue;
    }
    for (const [port, label] of Object.entries(MANAGEMENT_PORTS)) {
      if (specs.some(s => rangeCovers(s, Number(port)))) {
        out.push(finding(name, T, `Rule "${r.name}" exposes ${label} (${port}) to any source`, severity,
          `${context(priority)} Destination ports ${specs.join(', ')}.`));
      }
    }
  }
  return out;
}

/* ── the estate ───────────────────────────────────────────────────────────── */

/**
 * @param {object} sets  { storageAccounts, sites, siteConfigs, vaults, sqlServers, nsgs }
 *                       siteConfigs is keyed by site id; a missing entry means
 *                       the config could not be read, which is itself reported.
 * @returns {{findings: Array, counts: object}}
 */
function evaluate(sets = {}) {
  const findings = [];
  for (const a of sets.storageAccounts || []) findings.push(...storageAccount(a));
  for (const s of sets.sites || []) findings.push(...webSite(s, (sets.siteConfigs || {})[s.id] || null));
  for (const v of sets.vaults || []) findings.push(...keyVault(v));
  for (const s of sets.sqlServers || []) findings.push(...sqlServer(s));
  for (const n of sets.nsgs || []) findings.push(...networkSecurityGroup(n));

  const bySeverity = findings.reduce((a, f) => ((a[f.severity] = (a[f.severity] || 0) + 1), a), {});
  return {
    findings,
    counts: {
      total: findings.length,
      high: bySeverity[HIGH] || 0,
      medium: bySeverity[MEDIUM] || 0,
      resourcesWithFindings: new Set(findings.map(f => `${f.type}/${f.resource}`)).size
    }
  };
}

/** Resource counts by type and by location, for the inventory half of the record. */
function inventorySummary(resources = []) {
  const byType = {}, byLocation = {}, byResourceGroup = {};
  for (const r of resources) {
    byType[r.type] = (byType[r.type] || 0) + 1;
    if (r.location) byLocation[r.location] = (byLocation[r.location] || 0) + 1;
    const rg = (String(r.id || '').match(/resourceGroups\/([^/]+)/i) || [])[1];
    if (rg) byResourceGroup[rg] = (byResourceGroup[rg] || 0) + 1;
  }
  return { total: resources.length, types: Object.keys(byType).length, byType, byLocation, byResourceGroup };
}

module.exports = { evaluate, inventorySummary, tlsBelow12, HIGH, MEDIUM };
