/*
 * pipeline.js: files in, translated pages out.
 *
 * Everything that has to do with pictures happens in this browser: decoding images and PDFs, finding and reading
 * the lettering (reader.js, detect.js), taking it off (heal.js) and lettering the translation (letter.js,
 * typeset.js). Only the texts go to the server, see ask.js.
 *
 * Between reading and erasing the visitor reviews the boxes: desk.js. A box can be moved, made larger or smaller,
 * drawn or deleted. Only boxes with `on` are translated. The original lettering of a box goes too, unless it has
 * `over`: then the translation is written on top of it. Lettering that lies over the drawing is not `safe` to
 * erase. It is left alone unless the visitor ticks it.
 *
 * The page itself is never changed. What is erased is kept apart, as a transparent layer: `page.clean` lies over
 * `page.blob`.
 *
 * One page is worked on at a time. The networks and all long work on pictures run in background workers
 * (reader.js, bench.js), so the site never stands still. A page may take 30 seconds. When it takes longer, its work
 * is stopped and fails with 'late'. The page is as it was before then, and whoever asked goes on with the next one.
 */
(function (MP) {
  'use strict';

  const { clamp } = MP;

  // The largest canvas every browser accepts, iPhones included.
  const MAX_AREA = 16e6;
  const MAX_SIDE = 14000;
  const READ = 2400; // long side of the copy that letters are read from. They are found on one of 1600, but in that small print has to be read again and again.
  const MOST = 60; // texts on one page. What lies beyond that are mostly shapes in the drawing.
  const LIMIT = 30; // seconds that a page may take. A double page counts as two, a long strip as several.

  const toBlob = (canvas, quality) => new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality));

  /** How many seconds the work on a page may take. */
  const patience = ({ w, h }) => LIMIT * Math.max(1, Math.round(Math.max(h, w * 1.45) / Math.min(h, w * 1.45)));

  /**
   * Does the work on a page in the time it may take. The work gets a clock. When half
   * of the time is gone it is late(), and what the page can do without is left out. left(part) tells how many
   * milliseconds there are until that part of the time is gone. When all of it is gone, reader and bench are
   * stopped. check() comes before anything on the page is changed.
   */
  async function timed(page, { reader }, work) {
    if (reader) await reader.ready(); // it may have been stopped, and starting it is not the fault of this page
    const all = patience(page) * 1000;
    let spent = 0;
    let last = performance.now();
    const clock = { late: () => spent > all / 2, left: (part) => Math.max(0, all * part - spent), check() { if (spent >= all) throw new Error('late'); } };
    return new Promise((yes, no) => {
      const tick = setInterval(() => {
        const now = performance.now();
        spent += Math.min(2000, now - last); // nothing is done while the device is asleep
        last = now;
        if (spent < all) return;
        clearInterval(tick);
        no(new Error('late'));
        MP.pipeline.halt();
      }, 500);
      work(clock).then(yes, no).finally(() => clearInterval(tick));
    });
  }

  /* ---------- Files to pages ---------- */

  let worker = null;
  let server = MP.MIRRORS[0]; // the one that answered: the decoders and tables of PDF.js come from there as well
  /**
   * PDF.js with its worker started from a verified download. A worker cannot
   * be started straight from a CDN address, least of all on a file:// page.
   */
  async function pdfLib() {
    if (!(await MP.load('pdfjs'))) throw new Error('pdf-offline');
    const { pdfjsLib } = window;
    if (worker) return pdfjsLib;
    const { file, sri } = MP.LIBS.pdfworker;
    for (const base of MP.MIRRORS) {
      try {
        const code = await (await fetch(base + file, { integrity: sri })).blob();
        worker = new Worker(URL.createObjectURL(code), { type: 'module' });
        server = base;
        pdfjsLib.GlobalWorkerOptions.workerPort = worker;
        return pdfjsLib;
      } catch (e) { /* try the next mirror */ }
    }
    if (!(await MP.load('pdfworker'))) throw new Error('pdf-offline'); // slower: runs on the page itself
    return pdfjsLib;
  }

  MP.pages = {
    /** Reads one image that js/files.js has let in. Throws when it cannot be decoded. */
    async fromImage({ blob, name }) {
      const bmp = await createImageBitmap(blob);
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height), Math.sqrt(MAX_AREA / (bmp.width * bmp.height)));
      const page = { id: MP.uid(), name, blob, w: Math.round(bmp.width * k), h: Math.round(bmp.height * k) };
      bmp.close();
      return page;
    },

    /** Turns PDF pages into images. Calls onPage(page, n, total); returns how many were left out. */
    async fromPdf({ blob, name }, room, onPage) {
      const lib = await pdfLib();
      const base = server + MP.LIBS.pdfjs.file.split('/')[0];
      // wasmUrl: the decoders for JPEG 2000 and JBIG2, which many scanned books are made of.
      const task = lib.getDocument({ data: await blob.arrayBuffer(), maxImageSize: MP.CONFIG.maxPixels, cMapUrl: base + '/cmaps/', cMapPacked: true, standardFontDataUrl: base + '/standard_fonts/', wasmUrl: base + '/wasm/', iccUrl: base + '/iccs/' });
      try {
        const doc = await task.promise;
        const total = Math.min(doc.numPages, room);
        for (let n = 1; n <= total; n++) {
          const p = await doc.getPage(n);
          const size = p.getViewport({ scale: 1 });
          const viewport = p.getViewport({ scale: Math.min(4, 1400 / size.width, Math.sqrt(MAX_AREA / (size.width * size.height))) });
          const c = MP.canvas(viewport.width, viewport.height);
          await p.render({ canvasContext: c.getContext('2d'), viewport }).promise;
          onPage({ id: MP.uid(), name: `${name} · ${n}`, blob: await toBlob(c, 0.93), w: c.width, h: c.height }, n, total);
          p.cleanup();
        }
        return doc.numPages - total;
      } finally { task.destroy(); }
    },
  };

  /* ---------- What a box says ---------- */

  /** What a line says. What the visitor typed for it comes before what was read. */
  const wording = (l) => (l.said === undefined ? l.text || '' : l.said);

  /** Some lines of a box in reading order. */
  function inOrder(b, lines) {
    const [across, along] = b.tall ? ['cx', 'cy'] : ['cy', 'cx'];
    const rows = [];
    lines.sort((m, n) => (b.tall ? n[across] - m[across] : m[across] - n[across])).forEach((l) => {
      const last = rows[rows.length - 1];
      if (last && Math.abs(last[0][across] - l[across]) < b.thick * 0.5) last.push(l); else rows.push([l]);
    });
    const back = !b.tall && b.lines.some((l) => MP.words.ARABIC.test(wording(l))) ? -1 : 1; // Arabic rows start on the right
    return rows.flatMap((r) => r.sort((m, n) => (m[along] - n[along]) * back));
  }

  /** The text of a box, line after line, in reading order. */
  function compose(b) {
    const parts = inOrder(b, b.lines.filter((l) => !l.ruby && wording(l))).map((l) => wording(l).trim());
    const letters = parts.join('').match(/\p{L}/gu) || [];
    const spaced = letters.filter((ch) => /[\u3041-\u30FF\u3400-\u9FFF]/.test(ch)).length * 2 <= letters.length; // Japanese and Chinese have no spaces
    return spaced ? parts.join(' ').replace(/(\p{Ll})- (?=\p{Ll})/gu, '$1') : parts.join('');
  }

  /** How sure the reader is of some lines, long ones first. What was typed is certain. */
  const weigh = (lines) => { const n = lines.reduce((m, l) => m + wording(l).length, 0); return n ? lines.reduce((m, l) => m + (l.said === undefined ? l.sure : 1) * wording(l).length, 0) / n : 0; };

  /** Fills in what was read: text, certainty and kind. */
  function describe(b, src) {
    if (b.lines.some(wording)) { b.src = MP.plain(compose(b)); b.sure = weigh(b.lines.filter((l) => !l.ruby && wording(l))); }
    b.src = b.src || '';
    b.sure = b.sure || 0;
    if (!inFrame(b) && MP.words.isSound(b.src, MP.words.script(b.src, src))) b.kind = 'fx';
    return b;
  }

  // Shapes in drawings that look like a letter to any reader.
  const LIKE_ART = /^([しくへつのノ]|[一二三十川口ロ日目品〇○oOcCIl|1368]+)$/;
  const CREDIT = /©|原作|作画|copyright|all rights reserved/i;
  const CJK_ONE = /[\u3041-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
  const CJK = new RegExp(CJK_ONE, 'g');

  const lettersOf = (b) => b.src.replace(/[^\p{L}\p{N}]/gu, '');
  const inFrame = (b) => b.kind === 'say' || b.kind === 'note';
  const readIn = (b) => b.lines.filter((l) => !l.ruby && l.text);

  /** Whether all that was read are single letters, in more than one place. */
  function loose(b) {
    const parts = readIn(b).flatMap((l) => l.text.split(/[^\p{L}\p{N}]+/u)).filter(Boolean);
    return parts.length > 1 && parts.every((x) => x.length < 2);
  }

  /** Signs that do not make a word: letters of different scripts side by side, or loose ones in line after line. */
  function jumble(b, src) {
    const letters = lettersOf(b);
    const foreign = (letters.match(CJK) || []).length;
    return (src === 'en' && letters.length < 6 && foreign && foreign < letters.length) || (loose(b) && b.sure < 0.9);
  }

  /** Whether a find is lettering beyond doubt. Only then it is ticked at once. */
  function certain(b, src) {
    const letters = lettersOf(b);
    const bubble = inFrame(b);
    if (!letters) return bubble && !b.guess && b.sure > 0.5 && /[!?！？…‥]/.test(b.src);
    if (letters.replace(/\p{N}/gu, '').length < letters.length * 0.4) return false; // dates, page and room numbers need no translation
    if (CREDIT.test(b.src)) return false; // the names of the makers belong on the page
    if (LIKE_ART.test(letters)) return bubble && b.sure > 0.9;
    if (letters.length < 2 && !bubble && /\p{Script=Latin}/u.test(letters)) return false; // a crook or a loop
    // A lone letter of another script is part of the drawing. A smooth face looks like a bubble, and its closed eyes like two letters far from each other.
    if (src !== 'any' && MP.words.script(letters, src) !== src && (letters.length < (bubble ? 2 : 3) || loose(b))) return false;
    if (letters.length === 2 && !CJK_ONE.test(letters) && readIn(b).length > 1 && readIn(b).every((l) => l.text.trim().length < 2)) return false;
    if (jumble(b, src)) return false;
    if (b.guess) return letters.length > 1 && b.sure >= 0.8;
    // Outside of bubbles a star or an eye is easily taken for one or two signs, above all among the thousands of Chinese ones.
    if (letters.length < 3 && !bubble && !MP.words.isSound(b.src, MP.words.script(b.src, src))) {
      const han = [...letters].every((ch) => MP.words.HAN.test(ch));
      return b.sure >= (letters.length < 2 ? (han ? 0.97 : 0.9) : han ? 0.88 : 0.75);
    }
    return b.sure >= (letters.length > 1 ? 0.6 : bubble && MP.words.KANA.test(letters) ? 0.5 : 0.8);
  }

  /**
   * Finds of a few signs that are far smaller than the rest of the lettering on the page. In very large pictures
   * these are mostly grass, shine or cloth, so the reader has to be sure of them.
   */
  function specks(boxes) {
    const sizes = boxes.filter((b) => b.on).flatMap((b) => Array(lettersOf(b).length).fill(b.thick)).sort((m, n) => m - n);
    const usual = sizes[sizes.length >> 1] || 0;
    return boxes.filter((b) => b.thick < usual * 0.5 && lettersOf(b).length < 4 && b.sure < 0.85);
  }

  /** Whether an uncertain find is worth showing. Stars, eyes and drops of sweat are not. */
  function possible(b, page, src) {
    const letters = lettersOf(b);
    if (!letters || LIKE_ART.test(letters) || jumble(b, src)) return false;
    const fits = src === 'any' || MP.words.script(letters, src) === src;
    if (b.thick > page.w * 0.05 && fits) return b.sure >= 0.4; // large lettering is often drawn by hand and hard to read
    if (letters.length < 2) return inFrame(b) && fits && b.sure >= 0.5;
    if (!/\p{L}/u.test(letters) && letters.length < 3) return false; // the shine in an eye
    return b.sure >= (b.guess || !fits ? 0.6 : 0.5);
  }

  const areaOf = ({ w, h }) => w * h;
  const sharedOf = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

  /** Of two boxes that share much of their place only one stays: the one that is filled best by the text it holds. */
  function apart(boxes) {
    const rank = (b) => { const n = lettersOf(b).length; return [b.on ? 1 : 0, (n * b.thick * b.thick) / areaOf(b.text) > 0.3 ? 1 : 0, n * b.sure, -areaOf(b.text)]; };
    const best = boxes.map((b) => [b, rank(b)]).sort(([, p], [, q]) => { const i = p.findIndex((v, n) => v !== q[n]); return i < 0 ? 0 : q[i] - p[i]; });
    const kept = [];
    best.forEach(([b]) => { if (!kept.some(({ text }) => sharedOf(text, b.text) > 0.4 * Math.min(areaOf(text), areaOf(b.text)))) kept.push(b); });
    return boxes.filter((b) => kept.includes(b));
  }

  /** Whether a page is read from right to left: Japanese and Arabic ones, and manga in English keep that order. Korean and Chinese pages and long strips do not. */
  function fromRight(page, boxes, src) {
    const langs = src === 'any' ? boxes.map((b) => MP.words.script(b.src || '')) : [src];
    if (langs.includes('ja') || langs.includes('ar')) return true;
    return !langs.includes('ko') && !langs.includes('zh') && page.h / page.w <= 2.1;
  }

  /** Reading order: top to bottom in bands, and inside a band from the side where reading begins. */
  function order(page, boxes, src) {
    const band = Math.min(page.h, page.w * 1.45) * 0.09;
    const way = fromRight(page, boxes, src) ? 1 : -1;
    return (a, b) => (Math.abs(a.text.y - b.text.y) > band ? a.text.y - b.text.y : (b.text.x - a.text.x) * way);
  }

  /** Dots and hatching can look like hundreds of lines. Only the largest are worth the time, up to a sum of about `most` letters. */
  function affordable(lines, most) {
    let sum = 0;
    return [...lines].sort((a, b) => b.w * b.h - a.w * a.h).filter((l) => { sum += Math.max(5, Math.max(l.w, l.h) / Math.min(l.w, l.h)); return sum <= most; });
  }

  /**
   * Reads lines. What stays uncertain is read again from slightly smaller and larger
   * cuttings: a known word wins, then the longest reading, then the surest. Not so a place
   * between two lines: a larger cutting of it would show their letters. Nor when it is late.
   */
  async function read(reader, lines, src, clock) {
    await reader.read(lines);
    if (clock.late()) return;
    const weak = affordable(lines.filter((l) => l.sure > 0.1 && l.sure < 0.75 && !l.between), 250);
    const tries = weak.flatMap((l) => [-0.12, 0.3, 0.5].map((by) => { const more = Math.min(l.w, l.h) * by; return { ...l, w: l.w + more, h: l.h + more * 0.8, of: l }; }));
    if (!tries.length) return;
    await reader.read(tries);
    const rank = ({ text, sure }) => {
      const from = MP.words.script(text, src);
      return [MP.words.sound(text, from) || MP.words.phrase(text, from) ? 1 : 0, text.replace(/[^\p{L}]/gu, '').length, sure];
    };
    weak.forEach((l) => {
      const [best] = [l, ...tries.filter((x) => x.of === l && x.sure > 0.4)].sort((a, b) => { const [p, q] = [rank(a), rank(b)]; return q[0] - p[0] || q[1] - p[1] || q[2] - p[2]; });
      Object.assign(l, { text: best.text, sure: best.sure });
    });
  }

  /**
   * Looks at the page once more, softened: screen tone turns into plain grey, and the
   * letters over it stand out. A line that says more this way replaces those it covers.
   */
  async function lookAgain(reader, lines, src, clock) {
    const area = (l) => (l.x1 - l.x0) * (l.y1 - l.y0);
    const shared = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
    const worth = ({ text, sure }) => [...text].reduce((n, ch) => n + (MP.words.HAN.test(ch) ? 2 : /[\p{L}\p{N}]/u.test(ch) ? 1 : 0.5), 0) * sure;
    const fresh = affordable((await reader.find(null, 1.5)).filter((l) => !lines.some((b) => b.sure >= 0.75 && shared(l, b) > 0.75 * Math.max(area(l), area(b)))), 700);
    fresh.forEach((l) => { l.soft = 1; });
    await read(reader, fresh, src, clock);
    fresh.sort((a, b) => worth(b) - worth(a)).forEach((l) => {
      const from = MP.words.script(l.text, src);
      const letters = l.text.replace(/[^\p{L}\p{N}]/gu, '');
      const known = l.sure >= 0.5 && letters.length > 1 && !!MP.words.sound(l.text, from);
      if (!known && l.sure < 0.8) return;
      const under = lines.filter((b) => shared(l, b) > 0.4 * Math.min(area(l), area(b)));
      const better = under.length
        ? worth(l) > 1.1 * under.reduce((n, b) => n + worth(b), 0) || (known && !under.some((b) => MP.words.sound(b.text, from)))
        : letters.length > 1 && !LIKE_ART.test(letters);
      if (better) lines = [...lines.filter((b) => !under.includes(b)), l];
    });
    return lines;
  }

  /* ---------- Boxes made by hand ---------- */

  const placeOf = ({ x0, y0, x1, y1 }) => ({ x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
  const overlap = (a, b) => sharedOf(placeOf(a), placeOf(b)) / Math.min(areaOf(placeOf(a)), areaOf(placeOf(b)));
  /** Whether a line is meant by a rectangle: most of it has to lie inside. */
  const meant = (l, rect) => sharedOf(placeOf(l), rect) > 0.75 * areaOf(placeOf(l));

  /**
   * Which of the lines read in one place are lettering. Beside a certain one, a shape in the drawing must
   * not pass for a line. But a weak reading may stay if it stands in a row with the others.
   */
  function believed(fresh, known, src) {
    const count = (l) => l.text.replace(/[^\p{L}\p{N}]/gu, '').length;
    const strange = (l) => src !== 'any' && MP.words.script(l.text, src) !== src;
    fresh = fresh.filter((l) => count(l) !== 1 || !strange(l) || /\p{N}/u.test(l.text)); // a lone letter of another script is part of the drawing
    const kept = [...known, ...fresh.filter((l) => l.sure >= 0.9 && count(l) > 1 && !strange(l))];
    if (!kept.length) return fresh.filter((l) => l.sure >= (count(l) > 1 ? 0.3 : 0.5));
    for (let next = fresh; next.length;) {
      next = fresh.filter((l) => !kept.includes(l) && l.sure >= (strange(l) ? 0.9 : (kept.some((o) => MP.shapes.together(l, o)) ? 0.3 : 0.65) + (count(l) < 2 ? 0.25 : 0)));
      kept.push(...next);
    }
    return fresh.filter((l) => kept.includes(l));
  }

  /**
   * The lines inside a rectangle that the visitor has set: `known` ones, and what the reader finds beside
   * them. `rest` are lines that belong elsewhere: a piece of one that reaches in is not read.
   */
  async function linesIn(page, rect, known, rest, { reader, src }, clock) {
    if (!reader) return known;
    await reader.page(await MP.bench.picture(page, READ), page.w, page.h);
    const open = (list, taken) => list.filter((l) => meant(l, rect) && !taken.some((o) => overlap(l, o) > 0.3));
    // The finder does better when it sees what is around. Where that joins a line with its neighbour, the rectangle alone tells them apart.
    const more = clamp(Math.max(rect.w, rect.h) * 0.3, 12, 80);
    const [x, y] = [Math.max(0, rect.x - more), Math.max(0, rect.y - more)];
    let fresh = open(await reader.find({ x, y, w: Math.min(page.w, rect.x + rect.w + more) - x, h: Math.min(page.h, rect.y + rect.h + more) - y }), [...known, ...rest]);
    if (!fresh.length) fresh = open(await reader.find(rect), [...known, ...rest]);
    await read(reader, fresh, src, clock);
    const lines = [...known, ...believed(fresh.filter((l) => l.text).map(MP.shapes.line), known, src)];
    if (lines.length) {
      const between = open(MP.shapes.gaps(lines, rect), rest);
      await read(reader, between, src, clock);
      return [...lines, ...between.filter((l) => MP.shapes.filled(l, lines))];
    }
    const all = MP.lineOf(rect); // no line stands out: read the whole rectangle as one
    await read(reader, [all], src, clock);
    const sound = MP.words.sound(all.text, MP.words.script(all.text, src));
    if (all.sure < (sound ? 0.3 : 0.6) || !believed([all], [], src).length) all.text = ''; // hardly a word: the visitor may type it
    return [all];
  }

  /** Moves the edges of a rectangle off its neighbours, as far as the lines in it allow. */
  function aside(rect, lines, others) {
    const own = lines.length ? MP.shapes.bounds(lines) : null;
    let [l, t, r, b] = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h];
    others.forEach(({ text: o }) => {
      const [x0, y0, x1, y1] = [o.x, o.y, o.x + o.w, o.y + o.h];
      if (l >= x1 || r <= x0 || t >= y1 || b <= y0) return;
      const ways = [
        [x1 - l, () => { l = x1; }, !own || x1 <= own.x0], [r - x0, () => { r = x0; }, !own || x0 >= own.x1],
        [y1 - t, () => { t = y1; }, !own || y1 <= own.y0], [b - y0, () => { b = y0; }, !own || y0 >= own.y1],
      ].filter(([, , free]) => free).sort((m, n) => m[0] - n[0]);
      if (ways.length) ways[0][1]();
    });
    return { x: l, y: t, w: r - l, h: b - t };
  }

  /** Whole pixels, inside the page. */
  function onPage({ x, y, w, h }, page) {
    const [l, t] = [clamp(Math.round(x), 0, page.w - 4), clamp(Math.round(y), 0, page.h - 4)];
    return { x: l, y: t, w: clamp(Math.round(x + w) - l, 4, page.w - l), h: clamp(Math.round(y + h) - t, 4, page.h - t) };
  }

  /** A line without what lies outside of a rectangle. */
  function clipped(l, { x, y, w, h }) {
    const { x0, y0, x1, y1 } = MP.shapes.line(l);
    const [a, b, c, d] = [Math.max(x0, x), Math.max(y0, y), Math.min(x1, x + w), Math.min(y1, y + h)];
    return l.a || c - a < 4 || d - b < 4 ? l : { ...l, cx: (a + c) / 2, cy: (b + d) / 2, w: c - a, h: d - b };
  }

  /** What a box says after its lines have changed. `was` is the box as it was before, if there was one. */
  function retell(made, was, { src }) {
    describe(made, src);
    // Typed words are not thrown away for a reading that is hardly one.
    if (was && made.sure < 0.6 && was.lines.some((l) => l.said)) MP.pipeline.setText(made, was.src, src);
    if (was && was.picked) made.kind = was.kind;
  }

  /**
   * The visitor sets a rectangle on the page, for the box `b` or for a new one, and what lies inside belongs
   * to it from now on. Boxes that lose all their lines to it go, and those that lose some keep the rest.
   * A new box is read from scratch and drawn tightly around its letters. One that was there keeps the lines
   * it knows, with their corrections, and the size it is given. Nothing is changed before all of this is known.
   */
  async function claim(page, rect, b, tools, clock) {
    const lines = new Map(page.boxes.map((o) => [o, o.lines.map(MP.shapes.line)]));
    const count = (o, on) => lines.get(o).filter((l) => !l.ruby && meant(l, rect) === on).length;
    const others = page.boxes.filter((o) => o !== b);
    const stay = others.filter((o) => count(o, false) && (count(o, true) || b || sharedOf(o.text, rect) < areaOf(o.text) * 0.4));
    const torn = stay.filter((o) => count(o, true));
    torn.forEach((o) => lines.get(o).forEach((l) => { delete l.said; })); // a correction was made for all of it
    const known = b ? page.boxes.flatMap((o) => lines.get(o).filter((l) => meant(l, rect))) : [];
    const rest = (b ? [b, ...stay] : stay).flatMap((o) => lines.get(o).filter((l) => !meant(l, rect)));
    const mine = await linesIn(page, rect, known, rest, tools, clock);

    const own = b && aside(onPage(rect, page), mine, stay);
    const same = b && mine.length === b.lines.length && known.length === mine.length && mine.every((l) => lines.get(b).includes(l));
    const made = same ? { ...b } : await MP.bench.detectIn(page, own || rect, mine);
    if (!same) retell(made, b, tools);
    if (!b && torn.length === 1 && made.kind === 'text') made.kind = torn[0].kind; // cut out of a bubble, it is still speech
    const halves = [];
    for (const o of torn) {
      const left = lines.get(o).filter((l) => !meant(l, rect));
      const half = await MP.bench.detectIn(page, placeOf(MP.shapes.bounds(left)), left);
      retell(half, o, tools);
      halves.push([half, o]);
    }

    /** Finds out what lies behind the letters of a new box, or of one that takes the place of another. */
    const look = async (box, place, edges) => {
      delete box.stuck;
      delete box.rushed;
      box.own = edges;
      await MP.bench.study(page, [box]);
      if (edges && !box.safe && box.ground) {
        // The place of a line may reach over an outline that the visitor has left out.
        const slim = { ...box, lines: box.lines.map((l) => clipped(l, edges)) };
        await MP.bench.study(page, [slim]);
        if (slim.safe) Object.assign(box, slim);
      }
      if (!box.ground) box.safe = true; // no letters stand out in it, so there is nothing to erase
      [box.crop] = await MP.bench.crops(page, [place || box.text]);
      return Object.assign(box, { on: !!box.src, real: !!box.src, over: !box.safe });
    };
    await look(made, !b && rect, own);
    for (const [half] of halves) await look(half);
    clock.check();

    /** For the visitor it stays the same box: number, tick and choices. */
    const replace = (was, box) => {
      const { id, picked } = was;
      Object.assign(box, { id, picked, on: box.on && (was.on || !was.src), real: box.real && (was === b || was.real), over: box.safe === was.safe ? was.over : box.over });
      Object.keys(was).forEach((k) => { delete was[k]; });
      return Object.assign(was, box);
    };
    const box = b ? replace(b, made) : made;
    halves.forEach(([half, o]) => replace(o, half));
    page.failed = '';
    const list = page.boxes.filter((o) => o === b || stay.includes(o));
    if (!b) {
      const next = list.findIndex((o) => order(page, list, tools.src)(box, o) < 0); // the first box to be read after it
      list.splice(next < 0 ? list.length : next, 0, box);
    }
    page.boxes = list;
    return box;
  }

  /** No way was found to take the letters of a box off, not even at a risk. They stay, and the translation is written over them. */
  const keep = (b) => Object.assign(b, { over: true, stuck: true });

  /** What a translation depends on. With other words, or as another kind, a box has to be translated again. */
  const asks = (b) => `${b.kind === 'fx'} ${b.src}`;

  MP.pipeline = {
    /** Stops the work on pages, and gives back the memory of readers and bench. They start again when they are needed. */
    halt() { MP.bench.halt(); MP.reader.stop(); },

    /** Text typed by the visitor. It is certain, and wanted unless it is empty. */
    setText(b, text, src) {
      text = MP.plain(text);
      // The first line says it all from now on. If other lines come into the box later, it stays in its place among them.
      inOrder(b, b.lines.filter((l) => !l.ruby)).forEach((l, i) => { l.said = i ? '' : text; });
      Object.assign(b, { src: text, sure: 1, on: !!text, real: !!text });
      if (b.kind === 'text' && MP.words.isSound(text, MP.words.script(text, src))) b.kind = 'fx';
    },

    /** The reader for a language, for scan(). Without one, js/detect.js still finds the bubbles, and the visitor types what they say. */
    async tools(src, report) {
      await MP.words.load(src);
      try { return { src, reader: await MP.reader.open(src, report) }; } catch (e) { console.warn('[MangaPeak] text reader:', e.message); }
      return { src };
    },

    /** Stages 1 and 2: finds every piece of lettering on a page and reads it. */
    async scan(page, { reader, src }) {
      await timed(page, { reader }, async (clock) => {
        let lines = null;
        if (reader) {
          await reader.page(await MP.bench.picture(page, READ), page.w, page.h);
          lines = await reader.find();
          await read(reader, lines, src, clock);
          if (!clock.late()) lines = await lookAgain(reader, lines, src, clock);
          lines.forEach((l) => { l.doubt = l.sure < (l.text.length > 1 ? 0.4 : 0.6); }); // each of these stays a box of its own
        }
        let boxes = await MP.bench.detect(page, lines, reader && ((fresh) => read(reader, fresh, src, clock)));
        // Without any reader nothing is ticked: the visitor types the texts in the review, which ticks their boxes.
        const able = !!reader;
        boxes.forEach((b) => { describe(b, src); b.on = able && certain(b, src); });
        specks(boxes).forEach((b) => { b.on = false; });
        if (able) boxes = boxes.filter((b) => b.on || possible(b, page, src));
        const best = (most) => { const list = [...boxes].sort((a, b) => b.on - a.on || b.sure - a.sure).slice(0, most); boxes = boxes.filter((b) => list.includes(b)); };
        if (boxes.length > MOST * 2) best(MOST * 2); // hardly any page is like that, and looking at all of them would take minutes
        await MP.bench.study(page, [...boxes].sort((a, b) => b.on - a.on), clock.left(0.88));
        // Not lettering: a place without any letters, or one that covers a third of the page.
        const most = page.w * Math.min(page.h, page.w * 1.45) * 0.35;
        boxes = boxes.filter((b) => b.ground && areaOf(b.text) <= most);
        if (able) boxes = apart(boxes);
        boxes.forEach((b) => { b.real = b.on; b.over = !b.safe; b.on = b.on && b.safe; }); // `real`: lettering beyond doubt, not a tuft of grass that was read as some
        if (boxes.length > MOST) best(MOST);
        boxes.sort(order(page, boxes, src));
        const crops = await MP.bench.crops(page, boxes.map((b) => (inFrame(b) ? b : b.text)));
        boxes.forEach((b, i) => { b.crop = crops[i]; });
        clock.check();
        Object.assign(page, { boxes, failed: '' });
      });
    },

    /** Reads inside a rectangle the visitor has drawn, and adds it to the page as a box. */
    addBox: (page, drawn, tools) => timed(page, tools, (clock) => claim(page, drawn, null, tools, clock)),

    /** Gives a box other edges, or another place. Larger than its letters, it leaves the translation more room. */
    reshape: (page, b, rect, tools) => timed(page, tools, (clock) => claim(page, rect, b, tools, clock)),

    chosen: (page) => (page.boxes || []).filter((b) => b.on),

    /** Whether the translation of a box is there and still fits its words. */
    told: (b) => !!b.out && b.told === asks(b),

    /** The chosen boxes that have no such translation. */
    open(page) { return this.chosen(page).filter((b) => !this.told(b)); },

    /** Whether the original lettering of a box is to go. */
    erases: (b) => b.on && !b.over && !!b.ground,

    /** Stage 3: takes letters off plain ground, which is most of them. */
    erase(page) { return this.heal(page, (b) => b.ground === 'plain', { fresh: true }); },

    /** Stage 4: letters over screen tone, where the pattern has to be carried on, and those that the visitor wants erased from a drawing. */
    rebuild(page) { return this.heal(page, (b) => b.ground !== 'plain', { done: true }); },

    /** Adds the patches of some boxes to the layer that lies over the untouched page. The first step begins it, and the last one hands it over. */
    async heal(page, which, step) {
      const boxes = this.chosen(page).filter((b) => this.erases(b) && which(b));
      const { layer, none } = await timed(page, {}, () => MP.bench.layer(page, boxes, step));
      none.forEach((i) => keep(boxes[i]));
      if (layer) page.clean = layer;
    },

    /** Stage 5: a translation for every chosen box that has none, in `b.out` = { text, by }. `answers` is what MP.ask.lines() promised for the boxes of open(page). */
    async translate(page, answers) {
      const open = this.open(page).map((b) => [b, asks(b)]);
      const out = await answers;
      open.forEach(([b, told], i) => { Object.assign(b, { out: { ...out[i], text: MP.plain(out[i].text) }, told }); });
    },

    /** Stage 6: the lettering of a page, for MP.chapter.draw. */
    async typeset(page, tgt) {
      const boxes = this.chosen(page);
      await MP.fonts.ensure([MP.fontFor(tgt)], boxes.map((b) => b.out.text).join(''));
      page.layers = boxes.map((b) => ({ ...MP.letter(b, b.out.text, tgt), src: b.src, by: b.out.by }));
    },

    /** Texts over the drawing that stay as they are. */
    untouched: (page) => (page.boxes || []).filter((b) => !b.on && !b.safe && b.real),

    /** Counts found, chosen, translated and left-out boxes, and writes them to the console. */
    report(pages) {
      const sum = { found: 0, chosen: 0, translated: 0, skipped: 0, untouched: 0, ways: {} };
      const rows = pages.map((page) => {
        const chosen = this.chosen(page);
        const done = chosen.filter((b) => b.out && b.out.text);
        done.forEach((b) => { sum.ways[b.out.by] = (sum.ways[b.out.by] || 0) + 1; });
        const untouched = this.untouched(page).length;
        const row = { found: page.boxes.length, chosen: chosen.length, translated: done.length, skipped: page.boxes.length - chosen.length - untouched, untouched };
        Object.keys(row).forEach((k) => { sum[k] += row[k]; });
        return row;
      });
      const line = (r) => `found ${r.found}, chosen ${r.chosen}, translated ${r.translated}, left out by choice ${r.skipped}, left alone over the drawing ${r.untouched}`;
      console.groupCollapsed(`[MangaPeak] ${line(sum)}`);
      rows.forEach((r, i) => console.info(`page ${i + 1}: ${line(r)}`));
      console.info(`translated by: ${Object.entries(sum.ways).map(([way, n]) => `${way} ${n}`).join(', ') || 'nothing'}`);
      console.groupEnd();
      if (sum.translated < sum.chosen) console.error(`[MangaPeak] ${sum.chosen - sum.translated} chosen boxes have no translation`);
    },
  };
})((window.MP = window.MP || {}));
