/**
 * Evidence store: immutable artefacts in Blob, an append-only register in Table.
 *
 * Design intent - this is what makes the output audit-grade rather than a folder
 * of CSVs:
 *
 *   1. ARTEFACT IMMUTABILITY. Each collection run writes to a date-stamped,
 *      never-overwritten blob path. Combined with container-level versioning and
 *      an immutability policy (set in infra/main.bicep), an auditor can rely on
 *      the artefact not having been edited after the fact.
 *
 *   2. TAMPER EVIDENCE. We record the SHA-256 of every artefact in the register.
 *      Anyone can verify an artefact still matches the hash recorded at
 *      collection time. This is the property the previous localStorage tool had
 *      no way to offer.
 *
 *   3. APPEND-ONLY REGISTER. Each run inserts a NEW row keyed by timestamp
 *      rather than updating a "current status" row, so the register is a history
 *      of what was true and when - which is precisely what "evidence of
 *      operation over a period" means to a certification body.
 *
 * Authentication is via the Function App's managed identity throughout. There
 * are no connection strings or secrets in configuration.
 */

const crypto = require("crypto");
const { DefaultAzureCredential } = require("@azure/identity");
const { BlobServiceClient } = require("@azure/storage-blob");
const { TableClient } = require("@azure/data-tables");
const iso27001 = require("./frameworks/iso27001");

const ACCOUNT = process.env.EVIDENCE_STORAGE_ACCOUNT;
const CONTAINER = process.env.EVIDENCE_CONTAINER || "evidence";
const TABLE = process.env.EVIDENCE_TABLE || "EvidenceRegister";

const credential = new DefaultAzureCredential();

let _blob, _table;
function blobService() {
  if (!_blob) {
    _blob = new BlobServiceClient(`https://${ACCOUNT}.blob.core.windows.net`, credential);
  }
  return _blob;
}
function tableClient() {
  if (!_table) {
    _table = new TableClient(`https://${ACCOUNT}.table.core.windows.net`, TABLE, credential);
  }
  return _table;
}

/** UTC stamp used for both the blob path and the register row key. */
function stamp(d) {
  return d.toISOString().replace(/[:.]/g, "-");
}

/**
 * Persist one collection run.
 *
 * @param {object} collector  entry from shared/controls.js
 * @param {object} payload    the collected evidence (serialisable)
 * @param {object} summary    small human-readable counts for the register row
 * @returns {object} the register record that was written
 */
async function writeEvidence(collector, payload, summary = {}) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);

  const body = Buffer.from(JSON.stringify(payload, null, 2), "utf8");
  const sha256 = crypto.createHash("sha256").update(body).digest("hex");

  /* Date-stamped path: never overwritten, so history is preserved by design. */
  const blobPath = `${collector.id}/${day}/${stamp(now)}.json`;

  const container = blobService().getContainerClient(CONTAINER);
  await container.createIfNotExists();
  const blob = container.getBlockBlobClient(blobPath);
  await blob.upload(body, body.length, {
    blobHTTPHeaders: { blobContentType: "application/json" },
    metadata: {
      collector: collector.id,
      sha256,
      collectedAt: now.toISOString()
    }
  });

  /* Append-only register row. PartitionKey groups by collector; RowKey is a
     reverse timestamp so the newest run sorts first on a simple range query. */
  const reverse = (99999999999999 - Number(now.toISOString().replace(/\D/g, "").slice(0, 14))).toString();
  const record = {
    partitionKey: collector.id,
    rowKey: `${reverse}-${stamp(now)}`,
    title: collector.title,
    collectedAt: now.toISOString(),
    cadence: collector.cadence,
    retentionDays: collector.retentionDays,
    artefactPath: blobPath,
    sha256,
    sizeBytes: body.length,
    iso27001: (collector.controls.iso27001 || []).map(iso27001.refLabel).join(" "),
    iso9001: (collector.controls.iso9001 || []).join(" "),
    soc2: (collector.controls.soc2 || []).join(" "),
    summary: JSON.stringify(summary).slice(0, 30000),
    status: "Collected"
  };

  const table = tableClient();
  await table.createTable().catch(() => {});   /* idempotent */
  await table.createEntity(record);

  return record;
}

/** Record a failed run so a gap is visible rather than silent. */
async function writeFailure(collector, error) {
  const now = new Date();
  const reverse = (99999999999999 - Number(now.toISOString().replace(/\D/g, "").slice(0, 14))).toString();
  const table = tableClient();
  await table.createTable().catch(() => {});
  await table.createEntity({
    partitionKey: collector.id,
    rowKey: `${reverse}-${stamp(now)}`,
    title: collector.title,
    collectedAt: now.toISOString(),
    cadence: collector.cadence,
    status: "Failed",
    error: String(error && error.message ? error.message : error).slice(0, 2000)
  });
}

/** Verify a stored artefact still matches the hash recorded at collection. */
async function verifyArtefact(blobPath, expectedSha256) {
  const container = blobService().getContainerClient(CONTAINER);
  const buf = await container.getBlockBlobClient(blobPath).downloadToBuffer();
  const actual = crypto.createHash("sha256").update(buf).digest("hex");
  return { match: actual === expectedSha256, actual, expected: expectedSha256 };
}

/**
 * The payload of the most recent successful run of a collector, or null.
 *
 * Exists so a collector can diff against its own previous snapshot. The register
 * row key is a reverse timestamp, so the first row returned for the partition is
 * the newest and no sorting or full scan is needed.
 *
 * Returns null rather than throwing when there is no prior run, because "first
 * run" is a normal state and a collector should not fail on it.
 */
async function readLatestEvidence(collectorId) {
  const rows = tableClient().listEntities({
    queryOptions: { filter: `PartitionKey eq '${collectorId}' and status eq 'Collected'` }
  });

  let newest = null;
  for await (const row of rows) { newest = row; break; }   /* reverse key: first is newest */
  if (!newest || !newest.artefactPath) return null;

  try {
    const blob = blobService().getContainerClient(CONTAINER).getBlockBlobClient(newest.artefactPath);
    const buf = await blob.downloadToBuffer();
    return { record: newest, payload: JSON.parse(buf.toString("utf8")) };
  } catch {
    /* A missing or unreadable prior artefact must not stop today's collection -
       the run still has value as a snapshot even if it cannot report a diff. */
    return null;
  }
}


/**
 * Read one artefact by path, with its recorded hash re-checked.
 *
 * The re-check is the point. Serving the bytes alone would make this a file
 * download; returning them alongside a fresh hash comparison is what lets a
 * reviewer say "I read this exact artefact and it is intact" - which is the
 * claim an attestation rests on. A mismatch is returned rather than thrown, so
 * the caller can show the artefact AND the fact that it no longer matches.
 */
async function readArtefact(blobPath, expectedSha256 = null) {
  const container = blobService().getContainerClient(CONTAINER);
  const blob = container.getBlockBlobClient(blobPath);

  const props = await blob.getProperties();
  const buf = await blob.downloadToBuffer();
  const actual = crypto.createHash("sha256").update(buf).digest("hex");
  const recorded = expectedSha256 || (props.metadata && props.metadata.sha256) || null;

  return {
    path: blobPath,
    sizeBytes: buf.length,
    collectedAt: (props.metadata && props.metadata.collectedAt) || null,
    collector: (props.metadata && props.metadata.collector) || null,
    sha256: actual,
    recordedSha256: recorded,
    intact: recorded ? actual === recorded : null,
    body: buf.toString("utf8")
  };
}

/** Register rows within a date range, newest first. Used to build an export. */
async function listEvidence({ from = null, to = null, collectorId = null } = {}) {
  const filters = ["status eq 'Collected'"];
  if (collectorId) filters.push(`PartitionKey eq '${collectorId}'`);

  const out = [];
  for await (const row of tableClient().listEntities({ queryOptions: { filter: filters.join(' and ') } })) {
    if (from && row.collectedAt < from) continue;
    if (to && row.collectedAt > to) continue;
    out.push(row);
  }
  return out.sort((a, b) => String(b.collectedAt).localeCompare(String(a.collectedAt)));
}

module.exports = { writeEvidence, writeFailure, verifyArtefact, readLatestEvidence, readArtefact, listEvidence };
