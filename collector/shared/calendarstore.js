/**
 * Reads the two staff calendar CSVs from the private employee-calendar-data
 * container using the Function App's managed identity (Storage Blob Data Reader,
 * granted by infra/grant-calendar-storage.ps1). No SAS token or key is involved.
 */
const { DefaultAzureCredential } = require('@azure/identity');
const { ContainerClient } = require('@azure/storage-blob');

const DEFAULT_URL = 'https://rgitproda6c2.blob.core.windows.net/employee-calendar-data';
// The only blobs ever served; the endpoint validates too, this is defence in depth.
const FILES = { employees: 'employees.csv', employeeleave: 'employeeleave.csv' };

let credential;
let client;
let clientUrl;

function container() {
  const url = process.env.CALENDAR_CONTAINER_URL || DEFAULT_URL;
  if (!client || url !== clientUrl) {
    credential = credential || new DefaultAzureCredential();
    client = new ContainerClient(url, credential);
    clientUrl = url;
  }
  return client;
}

async function readCalendarFile(name) {
  if (!Object.prototype.hasOwnProperty.call(FILES, name)) throw new Error('Unknown calendar file.');
  const buf = await container().getBlockBlobClient(FILES[name]).downloadToBuffer();
  // Excel saves CSVs with a BOM; it would glue itself to the first header name.
  return buf.toString('utf8').replace(/^\uFEFF/, '');
}

module.exports = { readCalendarFile, FILES };
