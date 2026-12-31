/*
 * reader.js: finds and reads lettering with small trained networks.
 *
 * They run in a background worker through ONNX Runtime (WebAssembly), so the page
 * stays smooth and nothing is uploaded. The files are listed in MP.ENGINES.
 *
 * MP.reader.open(language, report) resolves to:
 *   page(picture, W, H)  hands over the page to work on
 *   find(box)            lines of lettering on the page, or inside one box
 *   read(lines)          fills in `text` and `sure` (0 to 1) of each line
 *   ready()              waits until all of this is loaded
 *
 * MP.reader.stop() ends whatever is being done and gives the memory back. The next call of any
 * of the above starts the reader again, from the files that are on the device by then.
 */
(function (MP) {
  'use strict';

  /** The worker. This function is sent as text, so it may use nothing from outside. */
  function room() {
    const { ort } = self;
    const nets = {};
    let page = null; // { bmp, W, H }

    const TILE = 1600; // tallest piece looked at in one go, in network pixels
    const LAP = 400; // tiles share this much, so that no line is cut in both

    const sheet = (w, h) => {
      const x = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
      x.imageSmoothingQuality = 'high';
      return x;
    };

    /** Pixels to the blue-green-red planes the networks expect. */
    function planes(x, w, h, mean, dev, width = w) {
      const px = x.getImageData(0, 0, w, h).data;
      const n = width * h;
      const out = new Float32Array(n * 3);
      for (let ch = 0; ch < 3; ch++) {
        for (let y = 0; y < h; y++) {
          for (let i = 0; i < w; i++) out[ch * n + y * width + i] = (px[(y * w + i) * 4 + 2 - ch] / 255 - mean[ch]) / dev[ch];
        }
      }
      return new ort.Tensor('float32', out, [1, 3, h, width]);
    }

    async function run(name, tensor) {
      const { session } = nets[name];
      return (await session.run({ [session.inputNames[0]]: tensor }))[session.outputNames[0]];
    }

    /** Smallest rectangle, at any angle, around a set of points. */
    function wrap(points) {
      points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const turn = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = (list) => {
        const s = [];
        for (const p of list) { while (s.length > 1 && turn(s[s.length - 2], s[s.length - 1], p) <= 0) s.pop(); s.push(p); }
        s.pop();
        return s;
      };
      const hull = [...half(points), ...half([...points].reverse())];
      let best = null;
      hull.forEach(([ax, ay], i) => {
        const [bx, by] = hull[(i + 1) % hull.length];
        const a = Math.atan2(by - ay, bx - ax);
        const c = Math.cos(a);
        const s = Math.sin(a);
        const us = hull.map(([x, y]) => x * c + y * s);
        const vs = hull.map(([x, y]) => y * c - x * s);
        const u = [Math.min(...us), Math.max(...us)];
        const v = [Math.min(...vs), Math.max(...vs)];
        const w = u[1] - u[0];
        const h = v[1] - v[0];
        const mu = (u[0] + u[1]) / 2;
        const mv = (v[0] + v[1]) / 2;
        if (!best || w * h < best.w * best.h) best = { a, w, h, cx: mu * c - mv * s, cy: mu * s + mv * c };
      });
      // Keep the angle within 45 degrees of upright.
      while (Math.abs(best.a) > Math.PI / 4 + 1e-6) { best.a -= Math.sign(best.a) * (Math.PI / 2); [best.w, best.h] = [best.h, best.w]; }
      return best;
    }

    /** Lines are the connected parts of the network's map of "this pixel is lettering". */
    function linesOf(map, w, h) {
      const MIN = 0.3; // a pixel counts from here
      const seen = new Uint8Array(w * h);
      const stack = new Int32Array(w * h);
      const out = [];
      for (let start = 0; start < map.length; start++) {
        if (seen[start] || map[start] < MIN) continue;
        let top = 0;
        let sum = 0;
        let area = 0;
        const edge = [];
        stack[top++] = start;
        seen[start] = 1;
        while (top) {
          const q = stack[--top];
          const x = q % w;
          const y = (q / w) | 0;
          let inner = 0;
          sum += map[q];
          area++;
          for (let Y = Math.max(0, y - 1); Y <= y + 1 && Y < h; Y++) {
            for (let X = Math.max(0, x - 1); X <= x + 1 && X < w; X++) {
              const r = Y * w + X;
              if (map[r] < MIN) continue;
              inner++;
              if (!seen[r]) { seen[r] = 1; stack[top++] = r; }
            }
          }
          if (inner < 9) edge.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
        }
        if (area < 12 || sum / area < 0.5) continue;
        const r = wrap(edge);
        if (Math.min(r.w, r.h) < 3) continue;
        const grow = (r.w * r.h * 1.5) / (r.w + r.h); // the network marks only the core of a line
        out.push({ ...r, w: r.w + grow, h: r.h + grow, grow });
      }
      // Two pieces of one row or column that grew into each other meet halfway.
      out.forEach((a, i) => out.slice(i + 1).forEach((b) => {
        const row = a.w > a.h;
        if (row !== b.w > b.h || Math.abs(a.a - b.a) > 0.12) return;
        const [c, len, other, thick] = row ? ['cx', 'w', 'cy', 'h'] : ['cy', 'h', 'cx', 'w'];
        const over = (a[len] + b[len]) / 2 - Math.abs(a[c] - b[c]);
        if (Math.abs(a[other] - b[other]) > Math.min(a[thick], b[thick]) * 0.4 || over <= 0 || over > (a.grow + b.grow) / 2) return;
        const [first, last] = a[c] < b[c] ? [a, b] : [b, a];
        [[first, -1], [last, 1]].forEach(([l, way]) => { l[len] -= over / 2; l[c] += (way * over) / 4; });
      }));
      return out;
    }

    /** Upright bounds of a turned rectangle. */
    function bounds(l) {
      const c = Math.abs(Math.cos(l.a));
      const s = Math.abs(Math.sin(l.a));
      const w = (l.w * c + l.h * s) / 2;
      const h = (l.w * s + l.h * c) / 2;
      return { x0: l.cx - w, y0: l.cy - h, x1: l.cx + w, y1: l.cy + h };
    }

    /** How much of `a` is already covered by a list of lines. */
    const covered = (a, list) => list.reduce((n, b) => n + Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)), 0) / ((a.x1 - a.x0) * (a.y1 - a.y0));

    /** Looks at one part of the page, enlarged or reduced by `k`. `soft` blurs it: screen tone turns into plain grey. */
    async function look({ x, y, w, h }, k, soft) {
      const out = [];
      const tall = h * k > TILE * 1.25 ? TILE / k : h;
      for (let top = 0; ; top += tall - LAP / k) {
        const from = Math.max(0, Math.min(top, h - tall)); // the last tile is as tall as the others
        const nw = Math.max(32, Math.round((w * k) / 32) * 32);
        const nh = Math.max(32, Math.round((tall * k) / 32) * 32);
        const c = sheet(nw, nh);
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, nw, nh);
        c.setTransform((nw / w) * (page.W / page.bmp.width), 0, 0, (nh / tall) * (page.H / page.bmp.height), (-x * nw) / w, (-(y + from) * nh) / tall);
        if (soft) c.filter = `blur(${soft}px)`;
        c.drawImage(page.bmp, 0, 0);
        const map = await run('finder', planes(c, nw, nh, [0.485, 0.456, 0.406], [0.229, 0.224, 0.225]));
        const kx = w / nw;
        const ky = tall / nh;
        for (const l of linesOf(map.data, nw, nh)) {
          const line = { cx: x + l.cx * kx, cy: y + from + l.cy * ky, w: l.w * kx, h: l.h * ky, a: l.a };
          const b = bounds(line);
          // A line cut by the edge of this tile is whole in the next one.
          const cut = (b.y0 < y + from + 3 && from > 0) || (b.y1 > y + from + tall - 3 && from + tall < h - 1);
          if (!cut && covered(b, out) < 0.3) out.push({ ...line, ...b });
        }
        if (from + tall >= h - 1) return out;
      }
    }

    /** Reads one line. Columns are laid on their side, as in the network's training. */
    async function readLine(name, l) {
      const tall = l.h / l.w >= 1.5;
      const k = 48 / (tall ? l.w : l.h);
      const len = Math.min(3200, Math.max(48, Math.round((tall ? l.h : l.w) * k)));
      const x = sheet(len, 48);
      x.fillStyle = '#ffffff';
      x.fillRect(0, 0, len, 48);
      x.translate(len / 2, 24);
      if (tall) x.rotate(-Math.PI / 2);
      x.scale(k, k);
      x.rotate(-l.a);
      x.translate(-l.cx, -l.cy);
      if (l.soft) x.filter = `blur(${l.soft}px)`;
      x.drawImage(page.bmp, 0, 0, page.W, page.H);
      const { data, dims: [, steps, size] } = await run(name, planes(x, len, 48, [0.5, 0.5, 0.5], [0.5, 0.5, 0.5]));
      const { letters } = nets[name];
      let text = '';
      let last = 0;
      let sum = 0;
      let count = 0;
      for (let t = 0; t < steps; t++) {
        let best = 0;
        for (let i = 1; i < size; i++) if (data[t * size + i] > data[t * size + best]) best = i;
        if (best && best !== last) { text += letters[best - 1] || ' '; sum += data[t * size + best]; count++; } // the last class is a space
        last = best;
      }
      return { text: (name === 'arabic' ? fromRight(text) : text).trim(), sure: count ? sum / count : 0 };
    }

    /** The networks read from left to right, so an Arabic line arrives backwards. Its numbers and Latin words do not. */
    const fromRight = (text) => (text.match(/[A-Za-z0-9.:%*/+-]+(?: +[A-Za-z0-9.:%*/+-]+)*|[^]/g) || []).reverse().join('').replace(/[()[\]{}<>«»]/g, (c) => '()[]{}<>«»'['()[]{}<>«»'.indexOf(c) ^ 1]);

    /** The alphabet is a list in the settings file that comes with a network. */
    function alphabet(yml) {
      const out = [];
      for (const row of yml.slice(yml.indexOf('character_dict:')).split('\n').slice(1)) {
        const m = /^\s*- (.*)$/.exec(row);
        if (!m) break;
        out.push(/^'.*'$/.test(m[1]) ? m[1].slice(1, -1).replace(/''/g, "'") : /^".*"$/.test(m[1]) ? JSON.parse(m[1]) : m[1]);
      }
      return out;
    }

    const jobs = {
      open({ glue, wasm }) {
        ort.env.wasm.numThreads = 1; // more needs headers that a file:// page cannot have
        const file = (data, type) => URL.createObjectURL(new Blob([data], { type }));
        ort.env.wasm.wasmPaths = { mjs: file(glue, 'text/javascript'), wasm: file(wasm, 'application/wasm') };
      },
      async net({ name, model, yml }) {
        nets[name] = { session: await ort.InferenceSession.create(model, { executionProviders: ['wasm'], logSeverityLevel: 3 }), letters: yml && alphabet(new TextDecoder().decode(yml)) };
      },
      page(next) {
        if (page) page.bmp.close();
        page = next;
      },
      async find({ box, soft }) {
        const { W, H } = page;
        // Letters keep about the same size for a page, a double page and a long strip.
        const unit = Math.min(H, W * 1.45);
        if (box) return look(box, Math.min(3, 960 / Math.max(box.w, box.h), (1600 / unit) * 1.6));
        const all = { x: 0, y: 0, w: W, h: H };
        if (soft) return look(all, 1600 / unit, soft);
        const lines = await look(all, 1600 / unit);
        // A second, smaller look finds big drawn sounds.
        for (const l of await look(all, 640 / unit)) if (covered(l, lines) < 0.3) lines.push(l);
        return lines;
      },
      async read({ name, lines }) {
        const out = [];
        for (const l of lines) out.push(await readLine(name, l));
        return out;
      },
    };

    self.onmessage = async ({ data: { id, job, args } }) => {
      try { self.postMessage({ id, out: await jobs[job](args) }); } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
    };
  }

  // ONNX Runtime reports processors it does not know as an error. It is harmless.
  const QUIET = 'const say = console.error; console.error = (...a) => { if (!/cpuinfo/.test(a[0])) say(...a); };';

  const { runtime, finder, readers } = MP.ENGINES;
  const wanted = (src) => readers[{ ja: 'manga', ko: 'korean', ar: 'arabic' }[src] || 'wide'];
  const supported = () => typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined';

  let ask = null; // ask(job, args, transfer) once the worker runs
  let end = () => {}; // stops the worker
  let life = 0; // goes up whenever it is stopped
  const loaded = new Map(); // network name → promise

  /** Puts the runtime and our code into one worker. Everything comes from checked files. */
  function boot([lib, glue, wasm]) {
    const text = (bytes) => new TextDecoder().decode(bytes);
    const url = URL.createObjectURL(new Blob([QUIET, text(lib), `\n;(${room})();`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    const waiting = new Map();
    let n = 0;
    const fail = (why) => { waiting.forEach(([, reject]) => reject(new Error(why))); waiting.clear(); };
    worker.onmessage = ({ data }) => {
      const [resolve, reject] = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) reject(new Error(data.error)); else resolve(data.out);
    };
    worker.onerror = (e) => fail(e.message || 'reader');
    end = () => { worker.terminate(); fail('halted'); };
    ask = (job, args, transfer = []) => new Promise((resolve, reject) => { waiting.set(++n, [resolve, reject]); worker.postMessage({ id: n, job, args }, transfer); });
    return ask('open', { glue: text(glue), wasm }, [wasm]);
  }

  /** Downloads and starts what is not running yet. */
  async function prepare(names, report) {
    if (!supported()) throw new Error('reader-unsupported');
    const mine = life;
    const files = { runtime, finder: [finder], ...readers };
    const needed = ['runtime', 'finder', ...names];
    const fresh = needed.filter((name) => !loaded.has(name));
    const all = fresh.length && MP.models.get(fresh.flatMap((name) => files[name]), report);
    let from = 0;
    let before = loaded.get('runtime') || Promise.resolve();
    for (const name of fresh) {
      const at = from;
      from += files[name].length;
      before = before.then(async () => {
        const parts = (await all).slice(at, at + files[name].length);
        if (mine !== life) throw new Error('halted'); // stopped while the files were on their way
        if (name === 'runtime') return boot(parts);
        return ask('net', { name, model: parts[0], yml: parts[1] }, [parts[0]]);
      });
      loaded.set(name, before);
    }
    try { await Promise.all(needed.map((name) => loaded.get(name))); } catch (e) { if (mine === life) fresh.forEach((name) => loaded.delete(name)); throw e; }
  }

  MP.reader = {
    /** Megabytes a first visit has to download for these languages. */
    missing: async (...langs) => (supported() ? (await MP.models.missing([...new Set([...runtime, finder, ...langs.flatMap(wanted)])])) / 1e6 : 0),

    async open(src, report) {
      let first = Object.keys(readers).find((name) => readers[name] === wanted(src));
      try { await prepare([first], report); } catch (e) {
        if (first !== 'manga') throw e;
        first = 'wide'; // the manga edition is gone: the original reads Japanese too
        await prepare([first], report);
      }
      const ready = () => prepare([first]); // it may have been stopped meanwhile
      return {
        ready,
        async page(bitmap, W, H) { await ready(); return ask('page', { bmp: bitmap, W, H }, [bitmap]); },
        async find(box, soft) { await ready(); return ask('find', { box, soft }); },
        async read(lines) {
          if (!lines.length) return;
          await ready();
          const rects = lines.map(({ cx, cy, w, h, a, soft }) => ({ cx, cy, w, h, a, soft }));
          let out = await ask('read', { name: first, lines: rects });
          const sure = (list) => list.reduce((n, r) => n + r.sure * r.text.length, 0) / Math.max(1, list.reduce((n, r) => n + r.text.length, 0));
          // Unknown language: Hangul and Arabic letters have networks of their own, tried when the first one is unsure.
          for (const name of src === 'any' ? ['korean', 'arabic'] : []) {
            if (sure(out) >= 0.8) break;
            const there = await prepare([name], report).then(() => true, () => false);
            const other = there ? await ask('read', { name, lines: rects }) : [];
            if (sure(other) > sure(out)) out = other;
          }
          lines.forEach((l, i) => Object.assign(l, out[i]));
        },
      };
    },

    stop() {
      life++;
      loaded.clear();
      end();
      end = () => {};
      ask = null;
    },
  };
})((window.MP = window.MP || {}));
