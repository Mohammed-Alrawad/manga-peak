/*
 * bench.js: the workbench. The long work on a page is done here, in a background worker of its
 * own, so that the site never stands still: finding boxes (js/detect.js), looking at what lies
 * behind the letters and taking them off (js/heal.js), and all pictures that are made of a page.
 *
 * A page opened by double-click cannot start a worker from a file. So code that is needed on
 * both sides goes through MP.part(): it runs on the page, and its text is sent to the worker.
 * Such code knows `MP` and nothing else from outside. A browser that cannot draw in a worker
 * does the same work on the page, with short breaks.
 *
 * Every call names its page, { id, blob, w, h }. One page at a time lies on the bench. Large ones
 * are looked at in a smaller copy: 1600 pixels for the long side of a page, where a double page
 * counts as two and a long strip as several. Everything that goes in or comes out is in pixels
 * of the page itself.
 */
(function (MP) {
  'use strict';

  MP.canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });

  const parts = [];
  /** Runs a piece of code, and keeps it for the worker. */
  MP.part = (code) => { parts.push(code); code(MP); };

  /** Everything the bench can do. This function is sent as text as well. `rest` lets the page move on between two boxes. */
  function hands(MP, rest) {
    const LONG = 1600; // long side of a page while it is looked at
    let on = null; // the page on the bench: { id, w, h, small, whole, over }

    const toBlob = (c, type, quality) => (c.convertToBlob ? c.convertToBlob({ type, quality }) : new Promise((done) => { c.toBlob(done, type, quality); }));

    /** Takes the page off the bench. A canvas without a size gives its memory back at once. */
    function clear() {
      if (on) [on.small.ctx.canvas, on.whole.ctx.canvas, on.over].forEach((c) => { if (c) c.width = c.height = 0; });
      on = null;
    }

    /** Puts a page on the bench: `whole` is the page itself, `small` its smaller copy. For most pages both are the same. */
    async function lay({ id, blob, w, h }) {
      if (on && on.id === id) return on;
      clear();
      const picture = await createImageBitmap(blob);
      const k = Math.min(1, LONG / Math.min(h, w * 1.45));
      const whole = MP.heal.sheet(picture, w, h);
      on = { id, w, h, whole, small: k < 1 ? MP.heal.sheet(picture, w, h, k) : whole };
      picture.close();
      return on;
    }

    /** A cutting as a small picture, at most `wide` by `high`. */
    async function cutting({ small, whole }, { x, y, w, h }, wide, high) {
      const s = Math.min(1.5, high / h, wide / w);
      const { ctx, k } = s > small.k ? whole : small;
      const c = MP.canvas(w * s, h * s);
      c.getContext('2d').drawImage(ctx.canvas, x * k, y * k, w * k, h * k, 0, 0, c.width, c.height);
      if (c.toDataURL) return c.toDataURL('image/jpeg', 0.8);
      const bytes = new Uint8Array(await (await toBlob(c, 'image/jpeg', 0.8)).arrayBuffer());
      let text = '';
      for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
      return `data:image/jpeg;base64,${btoa(text)}`;
    }

    /** The patch of a box, made on the sheet that the box was judged on. */
    const patchOf = (b) => (b.k < 1 ? MP.heal.patch(on.small, b, on.whole) : MP.heal.patch(on.whole, b));

    return {
      /** Boxes for the lines that were found, see MP.detect. `read` reads more lines. */
      async detect({ page, lines }, read) { return MP.detect((await lay(page)).small, page.w, page.h, lines, read); },
      async detectIn({ page, rect, lines }) { return MP.detectIn((await lay(page)).small, page.w, page.h, rect, lines); },

      /**
       * What MP.heal.study finds out about some boxes. Most letters stand on even ground, and for them a quick
       * look at the smaller copy will do. In case of doubt the page itself is looked at, one box after the other
       * for `time` milliseconds. What is left then stays `rushed`, so that no page is lost over a few hard places.
       */
      async study({ page, boxes, time = Infinity }) {
        const { small, whole } = await lay(page);
        const end = performance.now() + time;
        const out = [];
        for (const b of boxes) { out.push((small.k < 1 && MP.heal.study(small, b, whole, true)) || MP.heal.study(whole, b, null, true)); await rest(); }
        let most = 0; // the longest that one of the hard ones took
        for (const [i, b] of boxes.entries()) {
          const now = performance.now();
          if (now + most > end) break;
          if (!out[i].rushed) continue;
          out[i] = MP.heal.study(whole, b);
          most = Math.max(most, performance.now() - now);
          await rest();
        }
        return out;
      },

      async crops({ page, rects, wide, high }) { const now = await lay(page); return Promise.all(rects.map((r) => cutting(now, r, wide, high))); },

      /** A copy for the text reader, with `long` pixels for the long side of a page at most. */
      async picture({ page, long }) {
        const bmp = await createImageBitmap(page.blob);
        const k = Math.min(1, long / Math.min(bmp.height, bmp.width * 1.45));
        if (k === 1) return bmp;
        const c = MP.canvas(bmp.width * k, bmp.height * k);
        const ctx = c.getContext('2d');
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(bmp, 0, 0, c.width, c.height);
        bmp.close();
        return c.transferToImageBitmap ? c.transferToImageBitmap() : createImageBitmap(c);
      },

      /**
       * Adds the patches of some boxes to the see-through layer that lies over a page. `fresh` begins a new layer.
       * Answers with the numbers of the boxes that no patch could be made for, and with the layer when it is `done`.
       * Then the bench is empty.
       */
      async layer({ page, boxes, fresh, done }) {
        await lay(page);
        if (fresh || !on.over) on.over = MP.canvas(page.w, page.h);
        const ctx = on.over.getContext('2d');
        const none = [];
        for (const [i, b] of boxes.entries()) { const patch = patchOf(b); if (patch) ctx.drawImage(patch, b.text.x, b.text.y); else none.push(i); await rest(); }
        const out = { none };
        if (done) { out.layer = await toBlob(on.over, 'image/png'); clear(); } // PNG keeps every pixel, and what is see-through
        return out;
      },

      clear,
    };
  }

  /* ---------- The worker's side ---------- */

  /** Takes one job after the other. A job may ask the page to read some lines in between. This is sent as text, too. */
  function serve(jobs) {
    const open = new Map(); // questions to the page
    let n = 0;
    let last = Promise.resolve();
    const ask = (id, lines) => new Promise((yes, no) => { open.set(++n, { yes, no }); self.postMessage({ id, ask: n, lines }); });
    const pictures = (out) => (Array.isArray(out) ? out : [out]).filter((x) => x instanceof ImageBitmap); // these are handed over, not copied
    self.onmessage = ({ data }) => {
      if (data.told) { const { yes, no } = open.get(data.told); open.delete(data.told); if (data.error) no(new Error(data.error)); else yes(data.out); return; }
      last = last.then(async () => {
        const { id, job, args } = data;
        try {
          const read = args.reads && (async (lines) => { const out = await ask(id, lines.map(({ cx, cy, w, h, a, between }) => ({ cx, cy, w, h, a, between }))); lines.forEach((l, i) => Object.assign(l, out[i])); });
          const out = await jobs[job](args, read);
          self.postMessage({ id, out }, pictures(out));
        } catch (e) { self.postMessage({ id, error: String((e && e.message) || e) }); }
      });
    };
    self.postMessage({ ready: true });
  }

  /* ---------- The page's side ---------- */

  const able = () => typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && !!OffscreenCanvas.prototype.convertToBlob;
  let room = null; // promise of { run(job, args, read), end() } while there is a bench

  /** The bench on the page itself, for browsers that cannot draw in a worker. */
  function onPage() {
    let ended = false;
    let rested = 0;
    let last = Promise.resolve();
    const jobs = hands(MP, async () => {
      if (performance.now() - rested > 60) { await MP.wait(0); rested = performance.now(); }
      if (ended) throw new Error('halted');
    });
    return {
      run(job, args, read) { const mine = last.then(() => jobs[job](args, read)); last = mine.catch(() => {}); return mine; },
      end() { ended = true; last.then(jobs.clear); },
    };
  }

  /** Starts the worker. Where that is not allowed, the page does the work. */
  function start() {
    if (!able()) return Promise.resolve(onPage());
    return new Promise((done) => {
      const kit = `{ clamp: ${MP.clamp}, uid: ${MP.uid}, canvas: (w, h) => new OffscreenCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))), words: { ARABIC: ${MP.words.ARABIC} } }`;
      const code = `'use strict';\nconst MP = ${kit};\n${parts.map((part) => `(${part})(MP);`).join('\n')}\n(${serve})((${hands})(MP, () => {}));`;
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const waiting = new Map();
      let n = 0;
      let ready = false;
      let worker = null;
      const end = (why = 'halted') => { worker.terminate(); waiting.forEach(({ no }) => no(new Error(why))); waiting.clear(); };
      const bench = {
        run: (job, args, read) => new Promise((yes, no) => { waiting.set(++n, { yes, no, read }); worker.postMessage({ id: n, job, args }); }),
        end,
      };
      try { worker = new Worker(url); } catch (e) { done(onPage()); return; }
      worker.onerror = (e) => {
        console.warn('[MangaPeak] background worker:', e.message || 'refused');
        end(e.message || 'worker');
        if (!ready) done(onPage()); else room = null; // the next job gets a new one
      };
      worker.onmessage = async ({ data }) => {
        if (data.ready) { ready = true; URL.revokeObjectURL(url); done(bench); return; }
        const job = waiting.get(data.id);
        if (!job) return;
        if (data.ask) {
          const { lines, ask: told } = data;
          try { await job.read(lines); worker.postMessage({ told, out: lines.map(({ text, sure }) => ({ text, sure })) }); } catch (e) { worker.postMessage({ told, error: String((e && e.message) || e) }); }
          return;
        }
        waiting.delete(data.id);
        if (data.error) job.no(new Error(data.error)); else job.yes(data.out);
      };
    });
  }

  async function run(job, { page: { id, blob, w, h }, ...args }, read) {
    const bench = await (room = room || start());
    return bench.run(job, { ...args, page: { id, blob, w, h }, reads: !!read }, read);
  }

  // What the bench has to know about lines and boxes. The rest of them, like elements of the page, cannot be sent.
  const rectOf = ({ x, y, w, h }) => ({ x, y, w, h });
  const lineOf = ({ cx, cy, w, h, a, ruby, text, sure, said, soft, between, doubt }) => ({ cx, cy, w, h, a, ruby, text, sure, said, soft, between, doubt });
  const boxOf = ({ text, own, angle, ground, safe, k, lines }) => ({ text: rectOf(text), own: own && rectOf(own), angle, ground, safe, k, lines: lines.map(lineOf) });

  MP.bench = {
    detect: (page, lines, read) => run('detect', { page, lines: lines && lines.map(lineOf) }, read),
    detectIn: (page, rect, lines) => run('detectIn', { page, rect: rectOf(rect), lines: lines.map(lineOf) }),
    /** Adds to each box what MP.heal.study finds out about it. */
    async study(page, boxes, time) { (await run('study', { page, boxes: boxes.map(boxOf), time })).forEach((is, i) => Object.assign(boxes[i], is)); },
    crops: (page, rects, wide = 260, high = 150) => run('crops', { page, rects: rects.map(rectOf), wide, high }),
    picture: (page, long) => run('picture', { page, long }),
    layer: (page, boxes, more) => run('layer', { page, boxes: boxes.map(boxOf), ...more }),

    /** Stops whatever is being done, and gives all memory back. The next call starts anew. */
    halt() {
      const was = room;
      room = null;
      if (was) was.then((bench) => bench.end());
    },
  };
})((window.MP = window.MP || {}));
