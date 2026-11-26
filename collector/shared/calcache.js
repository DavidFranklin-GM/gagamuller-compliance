/**
 * Per-instance memory cache for the calendar routes, modelled on orgcache.js.
 *
 * Concurrent cold calls for a key share one in-flight load, a value is reused
 * for ttlMs, and a failed load is not kept so the next call retries.
 */
"use strict";

const entries = new Map();   /* key -> { at, value } */
const inflight = new Map();  /* key -> Promise */

function cached(key, ttlMs, loader) {
  const hit = entries.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return Promise.resolve(hit.value);
  if (!inflight.has(key)) {
    const p = Promise.resolve().then(loader)
      .then(value => { entries.set(key, { at: Date.now(), value }); return value; })
      .finally(() => { inflight.delete(key); });
    inflight.set(key, p);
  }
  return inflight.get(key);
}

function _reset() { entries.clear(); inflight.clear(); }

module.exports = { cached, _reset };
