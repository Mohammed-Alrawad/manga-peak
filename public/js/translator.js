/*
 * translator.js: the two translation engines, both on the visitor's own device.
 *
 *   browser    the translator built into Chrome and Edge
 *   bergamot   Mozilla's Firefox translation models in WebAssembly, for browsers
 *              that have none of their own (Brave, Firefox and others), and for
 *              Chrome and Edge when theirs does not start or stops in the middle
 *
 * No key, no server, and no text leaves the device. Each engine downloads its
 * language files once. MP.translator.open(from, to, report) resolves to
 * { name, run(list) }, or throws when neither engine can be started.
 */
(function (MP) {
  'use strict';

  /* ---------- Built into the browser ---------- */

  const ANSWER = 4000; // a browser that does not even say whether it can translate has no translator for us...
  const SIGN = 15000; // ...give up when no download has begun by then (seen in Edge)...
  const PATIENCE = 60000; // ...when one stands still for this long...
  const LINE = 20000; // ...or when a single line takes longer than this

  let silent = false;
  /** Whether the browser can translate this pair. The browser window inside some apps carries the name and never answers. */
  async function offers(pair) {
    if (silent || !('Translator' in window)) return false;
    const answer = await Promise.race([window.Translator.availability(pair), MP.wait(ANSWER)]);
    silent = !answer; // it is not asked again on this page
    return !silent && answer !== 'unavailable';
  }

  async function builtIn(from, to, report) {
    const pair = { sourceLanguage: from, targetLanguage: to };
    if (!(await offers(pair))) return null;
    const stop = new AbortController();
    const halted = new Promise((_, reject) => { stop.signal.onabort = () => reject(new Error('no answer')); });
    halted.catch(() => {}); // only matters to a call that still waits
    let timer = 0;
    const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), ms); };
    try {
      wait(SIGN);
      const own = await Promise.race([halted, window.Translator.create({ ...pair, signal: stop.signal, monitor: (m) => m.addEventListener('downloadprogress', (e) => { wait(PATIENCE); report(e.loaded, 1); }) })]);
      return {
        name: 'browser',
        async run(list) {
          const out = [];
          try {
            for (const text of list) { wait(LINE); out.push(await Promise.race([halted, own.translate(text)])); }
          } finally { clearTimeout(timer); }
          return out;
        },
      };
    } finally { clearTimeout(timer); }
  }

  /* ---------- Bergamot, in a worker ---------- */

  /** Runs before the engine's own script, which picks up `Module` and waits here for its WebAssembly file. */
  function before() {
    // Matrix functions the engine carries itself, under the names it asks for.
    const OWN = { int8_prepare_a: 'int8PrepareAFallback', int8_prepare_b: 'int8PrepareBFallback', int8_prepare_b_from_transposed: 'int8PrepareBFromTransposedFallback', int8_prepare_b_from_quantized_transposed: 'int8PrepareBFromQuantizedTransposedFallback', int8_prepare_bias: 'int8PrepareBiasFallback', int8_multiply_and_add_bias: 'int8MultiplyAndAddBiasFallback', int8_select_columns_of_b: 'int8SelectColumnsOfBFallback' };
    self.Module = {
      instantiateWasm(info, accept) {
        const gemm = Object.fromEntries(Object.entries(OWN).map(([name, own]) => [name, (...args) => self.Module.asm[own](...args)]));
        self.begin = (wasm) => WebAssembly.instantiate(wasm, { ...info, wasm_gemm: gemm }).then(({ instance }) => accept(instance));
        return {};
      },
    };
    self.started = new Promise((resolve) => { self.Module.onRuntimeInitialized = resolve; });
  }

  /** The worker itself. Sent as text, so it may use nothing from outside. */
  function room() {
    const { Module } = self;
    const models = new Map();
    let service = null;
    const memory = (buffer, align) => { const m = new Module.AlignedMemory(buffer.byteLength, align); m.getByteArrayView().set(new Int8Array(buffer)); return m; };
    const jobs = {
      async open({ wasm }) {
        await self.begin(wasm);
        await self.started;
        service = new Module.BlockingService({ cacheSize: 0 });
      },
      load({ key, model, lex, vocabs }) {
        const words = new Module.AlignedMemoryList();
        vocabs.forEach((v) => words.push_back(memory(v, 64)));
        const config = `beam-size: 1\nnormalize: 1.0\nword-penalty: 0\ncpu-threads: 0\ngemm-precision: int8shiftAlphaAll\nskip-cost: true\nalignment: soft\nquiet: true\nquiet-translation: true\nmax-length-break: 128\nmini-batch-words: 1024\nworkspace: 128\nmax-length-factor: 2.0\n`;
        models.set(key, new Module.TranslationModel(config, memory(model, 256), memory(lex, 64), words, null));
      },
      run({ chain, list }) {
        const input = new Module.VectorString();
        const options = new Module.VectorResponseOptions();
        list.forEach((text) => { input.push_back(text); options.push_back({ qualityScores: false, alignment: false, html: false }); });
        const used = chain.map((key) => models.get(key));
        const res = used.length > 1 ? service.translateViaPivoting(...used, input, options) : service.translate(...used, input, options);
        const out = list.map((_, i) => res.get(i).getTranslatedText());
        [input, options, res].forEach((v) => v.delete());
        return out;
      },
    };
    self.onmessage = async ({ data: { id, job, args } }) => {
      try { self.postMessage({ id, out: await jobs[job](args) }); } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
    };
  }

  const { bergamot } = MP.ENGINES;
  const chainOf = (from, to) => (from === 'en' || to === 'en' ? [`${from}>${to}`] : [`${from}>en`, `en>${to}`]); // everything passes through English

  /** The model of one direction, as files for js/models.js: [network, word list, one or two vocabularies]. */
  function filesOf(key) {
    const { raw, zip, list } = MP.PAIRS;
    if (!list[key]) throw new Error(`no model for ${key}`);
    const { files, folder } = list[key];
    return files.map(([name, plain, size, sha, small]) => ({ urls: [raw + plain], size, sha, zip: small && { url: `${zip}${folder}/${name}.gz`, size: small } }));
  }

  const ROOM = 3; // models that fit into the engine's memory together; two more stop it for good
  let worker = null;
  let call = null; // call(job, args, transfer) sends a job to the worker
  const held = new Set(); // models in its memory, like "ja>en"
  const coming = new Map(); // "engine" or "ja>en" → promise of its files, until they are used
  let last = Promise.resolve();

  /** One job after another, so that no model leaves the memory while a line still needs it. */
  function inTurn(job) {
    const next = last.then(job);
    last = next.catch(() => {});
    return next;
  }

  /** Downloads files, or reads them from this device. Two directions may ask for the same ones. */
  function bring(name, report) {
    if (!coming.has(name)) {
      const job = MP.models.get(name === 'engine' ? bergamot : filesOf(name), report);
      coming.set(name, job);
      job.catch(() => coming.delete(name));
    }
    return coming.get(name);
  }
  const take = (name) => { const job = bring(name); coming.delete(name); return job; };

  function close() {
    if (worker) worker.terminate();
    worker = null;
    held.clear();
  }

  async function boot() {
    const [glue, wasm] = await take('engine');
    const url = URL.createObjectURL(new Blob([`(${before})();\n`, new TextDecoder().decode(glue), `\n;(${room})();`], { type: 'text/javascript' }));
    const mine = new Worker(url);
    URL.revokeObjectURL(url);
    const waiting = new Map();
    let n = 0;
    mine.onmessage = ({ data }) => {
      const [resolve, reject] = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) reject(new Error(data.error)); else resolve(data.out);
    };
    mine.onerror = (e) => { waiting.forEach(([, reject]) => reject(new Error(e.message || 'translator'))); waiting.clear(); };
    worker = mine;
    call = (job, args, transfer = []) => new Promise((resolve, reject) => { waiting.set(++n, [resolve, reject]); mine.postMessage({ id: n, job, args }, transfer); });
    await call('open', { wasm }, [wasm]);
  }

  /** The engine running, with the models of this direction in its memory. */
  async function ready(chain) {
    if (new Set([...held, ...chain]).size > ROOM) close();
    if (!worker) await boot();
    for (const key of chain) {
      if (held.has(key)) continue;
      const [model, lex, ...vocabs] = await take(key);
      await call('load', { key, model, lex, vocabs }, [model, lex, ...vocabs]);
      held.add(key);
    }
  }

  async function ownEngine(from, to, report) {
    if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') return null;
    const chain = chainOf(from, to);
    // One progress figure for the engine and every language file.
    const parts = new Map();
    const tell = (name) => (done, total) => { parts.set(name, [done, total]); report(...[...parts.values()].reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1]], [0, 0])); };
    const names = [...(worker ? [] : ['engine']), ...chain.filter((key) => !held.has(key))];
    await Promise.all(names.map((name) => bring(name, tell(name))));
    /** An engine that stopped (out of memory, for example) never recovers, so it is started again, once. */
    const again = (job) => inTurn(() => job().catch(() => { close(); return job(); }));
    await again(() => ready(chain));
    names.forEach((name) => coming.delete(name));
    return { name: 'bergamot', run: (list) => again(async () => { await ready(chain); return call('run', { chain, list }); }) };
  }

  /* ---------- Choice ---------- */

  const open = new Map(); // "ja>ar" → promise of an engine

  /** The browser's engine can start and still fail at its first line (seen in Chrome), so the other one stands by. */
  function backed(first, second) {
    let now = first;
    return {
      get name() { return now.name; },
      async run(list) {
        try { return await now.run(list); } catch (e) {
          if (now !== first) throw e;
          console.info('[MangaPeak] the translator of the browser stopped, using our own:', e.message);
          now = await second();
          return now.run(list);
        }
      },
    };
  }

  MP.translator = {
    /** Starts an engine for one direction, or returns the one already running. */
    open(from, to, report = () => {}) {
      const key = `${from}>${to}`;
      if (!open.has(key)) {
        const ours = () => ownEngine(from, to, report).then((e) => { if (!e) throw new Error('no translation engine'); return e; });
        const job = builtIn(from, to, report).catch(() => null).then((first) => (first ? backed(first, ours) : ours()));
        open.set(key, job);
        job.catch(() => open.delete(key));
      }
      return open.get(key);
    },

    /** What a first use has to download, in MB. The browser's own translator reports no size, so it counts as 0. */
    async missing(from, to) {
      try {
        if (await offers({ sourceLanguage: from, targetLanguage: to })) return 0;
      } catch (e) { /* no built-in translator here */ }
      return (await MP.models.missing([...bergamot, ...chainOf(from, to).flatMap(filesOf)])) / 1e6;
    },
  };
})((window.MP = window.MP || {}));
