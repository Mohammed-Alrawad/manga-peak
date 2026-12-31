/*
 * models.js: brings the engine files of MP.ENGINES to this device, once.
 *
 * Every file is checked against its SHA-256 fingerprint before it is used, then
 * kept in IndexedDB. The next visit downloads nothing and works offline.
 */
(function (MP) {
  'use strict';

  const SILENCE = 20000; // give up on a server that sends nothing for this long
  const subtle = window.crypto && window.crypto.subtle; // missing on plain http pages

  async function matches(bytes, sha) {
    const hash = new Uint8Array(await subtle.digest('SHA-256', bytes));
    return btoa(String.fromCharCode(...hash)) === sha;
  }

  // Some files also have a smaller, compressed copy (`zip`), for browsers that can unpack it.
  const unpacks = !!subtle && 'DecompressionStream' in window;
  /** Bytes one file takes on its way here. */
  const weight = (f) => (unpacks && f.zip ? f.zip.size : f.size);

  /**
   * Tries each address in turn, then the first one again: most failures are short, and a spare
   * host may not allow other sites. `onShare` gets the part received so far, from 0 to 1.
   */
  async function download({ urls, size, sha, zip }, onShare) {
    let problem = null;
    const ways = urls.map((url) => ({ url, size }));
    if (unpacks && zip) ways.unshift({ ...zip, packed: true });
    ways.push({ ...ways[0], again: true });
    for (const { url, size: whole, packed, again } of ways) {
      if (again && navigator.onLine) await MP.wait(2000);
      const stop = new AbortController();
      let timer = 0;
      const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), SILENCE); };
      try {
        alive();
        // Without crypto.subtle the browser itself checks the fingerprint, in one go.
        const res = await fetch(url, { signal: stop.signal, ...(subtle ? {} : { integrity: `sha256-${sha}` }) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        let come = 0;
        const counted = res.body.pipeThrough(new TransformStream({ transform(part, next) { come += part.length; alive(); onShare(Math.min(1, come / whole)); next.enqueue(part); } }));
        const body = (packed ? counted.pipeThrough(new DecompressionStream('gzip')) : counted).getReader();
        const bytes = new Uint8Array(size);
        let at = 0;
        for (let part = await body.read(); !part.done; part = await body.read()) {
          bytes.set(part.value, at); // throws when the file is larger than announced
          at += part.value.length;
        }
        if (at !== size || (subtle && !(await matches(bytes, sha)))) throw new Error('fingerprint');
        return bytes.buffer;
      } catch (e) {
        problem = e;
        stop.abort(); // nothing more of a file that is not used
        onShare(0);
      } finally { clearTimeout(timer); }
    }
    throw problem;
  }

  MP.models = {
    /** Bytes that still have to be downloaded for these files. */
    async missing(files) {
      const have = new Set(await MP.store.modelKeys());
      return files.reduce((n, f) => n + (have.has(f.sha) ? 0 : weight(f)), 0);
    },

    /** The files as ArrayBuffers, in the same order. `report(done, total)` counts downloaded bytes only. */
    async get(files, report = () => {}) {
      const have = new Set(await MP.store.modelKeys());
      const fresh = files.filter((f) => !have.has(f.sha));
      const total = fresh.reduce((n, f) => n + weight(f), 0);
      const got = new Map();
      const tell = () => { if (total) report([...got.values()].reduce((n, v) => n + v, 0), total); };
      tell();
      return Promise.all(files.map(async (f) => {
        const kept = have.has(f.sha) && (await MP.store.getModel(f.sha));
        if (kept) return kept;
        const bytes = await download(f, (share) => { got.set(f, share * weight(f)); tell(); });
        await MP.store.putModel(f.sha, bytes);
        return bytes;
      }));
    },
  };
})((window.MP = window.MP || {}));
