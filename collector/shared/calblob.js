/**
 * Reads the staff calendar files from the private employee-calendar-data
 * container with the Function App's managed identity (no SAS). Only the fixed
 * names below can be read, so a route can never be steered at another blob.
 */
"use strict";

const { DefaultAzureCredential } = require("@azure/identity");
const { ContainerClient } = require("@azure/storage-blob");

const CAL_BLOBS = Object.freeze([
  "employee_dob.csv",
  "approved_leaves.csv",
  "work_from_home_series.csv",
  "work_from_home_week_override.csv",
  "leave-2026.json",
]);

const DEFAULT_URL = "https://rgitproda6c2.blob.core.windows.net/employee-calendar-data";

let _container;
function container() {
  if (!_container) {
    _container = new ContainerClient(process.env.CALENDAR_CONTAINER_URL || DEFAULT_URL, new DefaultAzureCredential());
  }
  return _container;
}

/** UTF-8 text of an allow-listed blob, BOM stripped. Storage errors propagate so callers can answer 503. */
async function readCalBlob(name) {
  if (!CAL_BLOBS.includes(name)) throw new Error(`calendar blob not allowed: ${name}`);
  const buf = await container().getBlockBlobClient(name).downloadToBuffer();
  return buf.toString("utf8").replace(/^\uFEFF/, "");
}

module.exports = { CAL_BLOBS, readCalBlob };
