/**
 * Tests for the Azure exposure judgement.
 *
 * The collector's fetches either work or throw. These decisions are the part
 * that can be quietly wrong, and wrong in the direction that matters: reporting
 * an estate as sound when it is not. So the cases below lean on absent and
 * malformed properties as much as on the obvious true/false ones.
 *
 * Run: node collector/test/exposure.js
 */

const assert = require('assert');
const { evaluate, inventorySummary, tlsBelow12 } = require('../shared/exposure');

let passed = 0;
const it = (n, f) => { f(); passed++; console.log(`  ok  ${n}`); };
const issues = r => r.findings.map(f => f.issue);

const storage = (name, properties) => ({ name, properties });
const site = (name, properties) => ({ id: `/subscriptions/s/rg/providers/Microsoft.Web/sites/${name}`, name, properties });
const rule = (name, props) => ({ name, properties: { direction: 'Inbound', access: 'Allow', priority: 100, ...props } });
const nsg = (name, rules, attached = true) => ({
  name,
  properties: {
    securityRules: rules,
    networkInterfaces: attached ? [{ id: '/subscriptions/s/rg/nic/one' }] : []
  }
});

console.log('\nazure exposure\n');

it('reports anonymous blob access and plaintext HTTP as high', () => {
  const r = evaluate({ storageAccounts: [storage('stone', {
    allowBlobPublicAccess: true, supportsHttpsTrafficOnly: false, minimumTlsVersion: 'TLS1_2'
  })] });
  assert.strictEqual(r.counts.high, 2);
  assert.ok(issues(r).some(i => /Anonymous blob access/.test(i)));
  assert.ok(issues(r).some(i => /Plaintext HTTP/.test(i)));
});

it('passes a storage account that is configured correctly', () => {
  const r = evaluate({ storageAccounts: [storage('sttwo', {
    allowBlobPublicAccess: false, supportsHttpsTrafficOnly: true, minimumTlsVersion: 'TLS1_2',
    allowSharedKeyAccess: false, publicNetworkAccess: 'Enabled', networkAcls: { defaultAction: 'Deny' }
  })] });
  assert.deepStrictEqual(r.findings, []);
});

it('does not treat an absent property as compliant', () => {
  /* An older API version, or a partial response, must not read as a pass. */
  assert.strictEqual(tlsBelow12(undefined), null);
  assert.strictEqual(tlsBelow12(''), null);
  const r = evaluate({ storageAccounts: [storage('stbare', {})] });
  assert.deepStrictEqual(r.findings, [], 'unknown is not a finding, but nor is it silently a pass');
});

it('reads TLS versions in the shapes different providers use', () => {
  assert.strictEqual(tlsBelow12('TLS1_0'), true);
  assert.strictEqual(tlsBelow12('1.1'), true);
  assert.strictEqual(tlsBelow12('TLS1_2'), false);
  assert.strictEqual(tlsBelow12('1.3'), false);
});

it('reports a web app whose config could not be read, rather than passing it', () => {
  const s = site('app-one', { httpsOnly: true });
  const r = evaluate({ sites: [s], siteConfigs: {} });
  assert.deepStrictEqual(issues(r), ['TLS and FTP settings not readable']);
});

it('reads TLS and FTP settings from the config sub-resource', () => {
  const s = site('app-two', { httpsOnly: true });
  const r = evaluate({
    sites: [s],
    siteConfigs: { [s.id]: { properties: { minTlsVersion: '1.0', ftpsState: 'AllAllowed' } } }
  });
  assert.strictEqual(r.findings.length, 2);
  assert.ok(issues(r).some(i => /TLS below 1\.2/.test(i)));
  assert.ok(issues(r).some(i => /Plaintext FTP/.test(i)));
});

it('flags an NSG rule opening RDP to the internet', () => {
  const r = evaluate({ nsgs: [nsg('nsg-app', [
    rule('allow-rdp', { sourceAddressPrefix: 'Internet', destinationPortRange: '3389' })
  ])] });
  assert.strictEqual(r.counts.high, 1);
  assert.ok(/RDP \(3389\)/.test(r.findings[0].issue));
});

it('finds management ports inside a port range', () => {
  /* 3000-4000 names neither RDP nor MySQL, which is how a rule like this gets
     waved through in review. Both are inside it, and both are reported. */
  const r = evaluate({ nsgs: [nsg('nsg-range', [
    rule('allow-range', { sourceAddressPrefix: '0.0.0.0/0', destinationPortRanges: ['3000-4000'] })
  ])] });
  assert.deepStrictEqual(issues(r).sort(), [
    'Rule "allow-range" exposes MySQL (3306) to any source',
    'Rule "allow-range" exposes RDP (3389) to any source'
  ]);
});

it('treats a rule allowing every port from any source as one finding, not nine', () => {
  const r = evaluate({ nsgs: [nsg('nsg-any', [
    rule('allow-all', { sourceAddressPrefix: '*', destinationPortRange: '*' })
  ])] });
  assert.strictEqual(r.findings.length, 1);
  assert.ok(/allows all inbound traffic/.test(r.findings[0].issue));
});

it('ignores outbound, denied, and internally-sourced rules', () => {
  const r = evaluate({ nsgs: [nsg('nsg-ok', [
    rule('out', { direction: 'Outbound', sourceAddressPrefix: '*', destinationPortRange: '*' }),
    rule('deny', { access: 'Deny', sourceAddressPrefix: '*', destinationPortRange: '*' }),
    rule('vnet', { sourceAddressPrefix: 'VirtualNetwork', destinationPortRange: '3389' }),
    rule('office', { sourceAddressPrefix: '203.0.113.4/32', destinationPortRange: '22' })
  ])] });
  assert.deepStrictEqual(r.findings, []);
});

it('drops an unattached group to medium and says why', () => {
  /* A leftover group carrying "RDP from any" protects nothing today, so it must
     not compete for attention with a rule that is actually enforcing - but it is
     a loaded gun for whoever attaches it next, so it is still reported. */
  const r = evaluate({ nsgs: [nsg('nsg-orphan', [
    rule('RDP', { sourceAddressPrefix: '*', destinationPortRange: '3389' })
  ], false)] });
  assert.strictEqual(r.counts.high, 0);
  assert.strictEqual(r.counts.medium, 1);
  assert.ok(/not attached to any subnet or interface/.test(r.findings[0].detail));
});

it('keeps an attached group at high', () => {
  const r = evaluate({ nsgs: [nsg('nsg-live', [
    rule('RDP', { sourceAddressPrefix: '*', destinationPortRange: '3389' })
  ], true)] });
  assert.strictEqual(r.counts.high, 1);
  assert.ok(!/not attached/.test(r.findings[0].detail));
});

it('flags a key vault without purge protection', () => {
  const r = evaluate({ vaults: [{ name: 'kv-one', properties: { enableSoftDelete: true } }] });
  assert.deepStrictEqual(issues(r), ['Purge protection not enabled']);
});

const sql = (name, properties) => ({ id: `/subscriptions/s/rg/sql/${name}`, name, properties });
const fw = (name, start, end) => ({ name, startIpAddress: start, endIpAddress: end });

it('calls "Allow Azure services" what it is', () => {
  /* 0.0.0.0/0.0.0.0 reads like "our own Azure resources" and means every Azure
     subscription in every tenant, including strangers'. */
  const s = sql('sql-one', { publicNetworkAccess: 'Enabled', minimalTlsVersion: '1.2' });
  const r = evaluate({ sqlServers: [s], sqlFirewallRules: {
    [s.id]: [fw('AllowAllWindowsAzureIps', '0.0.0.0', '0.0.0.0')] } });
  assert.strictEqual(r.counts.high, 1);
  assert.ok(/any Azure subscription in any tenant/.test(r.findings[0].issue));
});

it('flags a firewall rule spanning the whole internet', () => {
  const s = sql('sql-two', { publicNetworkAccess: 'Enabled' });
  const r = evaluate({ sqlServers: [s], sqlFirewallRules: {
    [s.id]: [fw('open', '0.0.0.0', '255.255.255.255')] } });
  assert.strictEqual(r.counts.high, 1);
  assert.ok(/entire internet/.test(r.findings[0].issue));
});

it('reports specific address rules as posture, not as a high finding', () => {
  /* Always-on highs get filtered, and then the real one is missed too. */
  const s = sql('sql-three', { publicNetworkAccess: 'Enabled' });
  const r = evaluate({ sqlServers: [s], sqlFirewallRules: {
    [s.id]: [fw('Office', '77.75.99.206', '77.75.99.206'), fw('Home', '51.187.111.57', '51.187.111.57')] } });
  assert.strictEqual(r.counts.high, 0);
  assert.strictEqual(r.counts.medium, 1);
  assert.ok(/2 address rule\(s\)/.test(r.findings[0].issue));
  assert.ok(/Office, Home/.test(r.findings[0].detail));
});

it('says so when the firewall rules could not be read', () => {
  const s = sql('sql-four', { publicNetworkAccess: 'Enabled' });
  const r = evaluate({ sqlServers: [s], sqlFirewallRules: {} });
  assert.strictEqual(r.counts.medium, 1);
  assert.ok(/not readable/.test(r.findings[0].issue));
});

it('reports nothing for a SQL server with public access disabled', () => {
  const s = sql('sql-five', { publicNetworkAccess: 'Disabled', minimalTlsVersion: '1.2' });
  const r = evaluate({ sqlServers: [s], sqlFirewallRules: { [s.id]: [] } });
  assert.deepStrictEqual(r.findings, []);
});

it('counts distinct resources with findings, not findings', () => {
  const r = evaluate({ storageAccounts: [storage('stmany', {
    allowBlobPublicAccess: true, supportsHttpsTrafficOnly: false, minimumTlsVersion: 'TLS1_0'
  })] });
  assert.strictEqual(r.counts.total, 3);
  assert.strictEqual(r.counts.resourcesWithFindings, 1);
});

it('summarises an inventory by type, location and resource group', () => {
  const s = inventorySummary([
    { id: '/subscriptions/x/resourceGroups/rg-a/providers/Microsoft.Web/sites/one', type: 'Microsoft.Web/sites', location: 'uksouth' },
    { id: '/subscriptions/x/resourceGroups/rg-a/providers/Microsoft.Web/sites/two', type: 'Microsoft.Web/sites', location: 'uksouth' },
    { id: '/subscriptions/x/resourceGroups/rg-b/providers/Microsoft.Storage/storageAccounts/st', type: 'Microsoft.Storage/storageAccounts', location: 'ukwest' }
  ]);
  assert.strictEqual(s.total, 3);
  assert.strictEqual(s.types, 2);
  assert.strictEqual(s.byType['Microsoft.Web/sites'], 2);
  assert.strictEqual(s.byResourceGroup['rg-a'], 2);
  assert.strictEqual(s.byLocation.ukwest, 1);
});

it('returns an empty result for an empty estate rather than throwing', () => {
  const r = evaluate({});
  assert.deepStrictEqual(r.findings, []);
  assert.strictEqual(r.counts.total, 0);
});

console.log(`\n${passed} passed\n`);
