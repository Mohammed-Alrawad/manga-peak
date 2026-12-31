/*
 * heal.js: takes lettering off a page without touching the drawing.
 *
 * It never works with a rectangle alone. Inside the place of each line, the ink of the
 * letters is told apart from outlines and drawing that pass through it, and only that ink
 * goes. The result is a transparent patch that lies over the untouched original, so
 * everything outside the boxes stays as it was, to the last pixel.
 *
 * What lies behind the letters decides how the gap is filled:
 *   plain  an even or softly changing colour: carried on
 *   tone   screen tone, a pattern that repeats: copied from some steps further
 *   art    drawing. Nobody can know what was there, so such a box is not safe to erase.
 *
 * MP.heal.study(sheet, box) finds that out before anything is changed, and draws the box
 * tightly around its letters, unless the visitor has set its edges. MP.heal.patch(sheet, box)
 * paints the patch.
 *
 * All sizes below are made for letters 10 to 60 pixels high. So a very large page is looked at in a
 * smaller copy, which takes a fraction of the time. What such a copy cannot tell, like whether the
 * paper is really even, is looked up on the page itself, and the patch always has its full size.
 *
 * This runs in the background worker of js/bench.js, so it uses nothing of the page.
 */
window.MP.part(function (MP) {
  'use strict';

  const { clamp } = MP;
  const { label, line, habit, bounds } = MP.shapes;

  const AIR = 1; // open ground around lettering on plain paper, see airOf()
  const DOTS = 0.12; // from this share of small marks around the letters on, they stand on screen tone
  const CELL = 8; // the ground is followed in squares of so many pixels
  const SHADE = 9; // so far from a letter JPEG pictures carry shadows of it
  const PAD = 3; // room between the letters and the box around them, in page pixels
  const AWAY = 2.5; // room between the letters of the translation and drawing that reaches into the box
  const FAR = 1e6;
  const EDGE = 1e-6; // what counting with fractions may leave behind
  const GRAIN = 8; // contrast of paper with a little grain. Screen tone and lines have more.
  const PIECE = 6; // side of the squares in which that is looked for, on the copy
  const AROUND = 20; // how far from the letters

  /* ---------- Pixels and masks ---------- */

  /** The page, ready for reading pixels. `w` and `h` are its size, and `k` is below 1 for a smaller copy. */
  function sheetOf(source, w, h, k = 1) {
    const canvas = MP.canvas(Math.ceil(w * k - EDGE), Math.ceil(h * k - EDGE));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (k < 1) ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, w * k, h * k);
    return { ctx, k, w: canvas.width, h: canvas.height, page: { w, h } };
  }

  /** The part of the page around some lines, and around the rectangle `also` if there is one. Everything in it is counted from its own corner. */
  function cut(sheet, lines, thick, also) {
    const b = bounds(lines);
    const pad = clamp(thick * 0.9, 20, 80);
    const x0 = Math.max(0, Math.floor(Math.min(b.x0 - pad, also ? also.x : FAR)));
    const y0 = Math.max(0, Math.floor(Math.min(b.y0 - pad, also ? also.y : FAR)));
    const w = Math.min(sheet.w, Math.ceil(Math.max(b.x1 + pad, also ? also.x + also.w : 0))) - x0;
    const h = Math.min(sheet.h, Math.ceil(Math.max(b.y1 + pad, also ? also.y + also.h : 0))) - y0;
    const own = lines.map((l) => ({ ...l, cx: l.cx - x0, cy: l.cy - y0, x0: l.x0 - x0, x1: l.x1 - x0, y0: l.y0 - y0, y1: l.y1 - y0 }));
    const ends = [x0 > 0, y0 > 0, x0 + w < sheet.w, y0 + h < sheet.h]; // sides where the page goes on
    return { x0, y0, w, h, thick, ends, lines: own, px: sheet.ctx.getImageData(x0, y0, w, h).data };
  }

  /** Marks the pixels inside the lines, each made larger by `more` on every side. */
  function within({ w, h, lines }, more) {
    const mask = new Uint8Array(w * h);
    const m = Math.max(0, more);
    lines.forEach((l) => {
      const c = Math.cos(l.a);
      const n = Math.sin(l.a);
      for (let y = Math.max(0, Math.floor(l.y0 - m)); y < Math.min(h, l.y1 + m); y++) {
        for (let x = Math.max(0, Math.floor(l.x0 - m)); x < Math.min(w, l.x1 + m); x++) {
          const u = x + 0.5 - l.cx;
          const v = y + 0.5 - l.cy;
          if (Math.abs(u * c + v * n) < l.w / 2 + more && Math.abs(v * c - u * n) < l.h / 2 + more) mask[y * w + x] = 1;
        }
      }
    });
    return mask;
  }

  /** The distance from every pixel to the nearest marked one. */
  function away(mask, w, h) {
    const d = new Float32Array(w * h).fill(FAR);
    const S = Math.SQRT2;
    for (let p = 0; p < d.length; p++) if (mask[p]) d[p] = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = y * w + x;
        let v = d[p];
        if (x) v = Math.min(v, d[p - 1] + 1);
        if (y) { v = Math.min(v, d[p - w] + 1); if (x) v = Math.min(v, d[p - w - 1] + S); if (x < w - 1) v = Math.min(v, d[p - w + 1] + S); }
        d[p] = v;
      }
    }
    for (let y = h - 1; y >= 0; y--) {
      for (let x = w - 1; x >= 0; x--) {
        const p = y * w + x;
        let v = d[p];
        if (x < w - 1) v = Math.min(v, d[p + 1] + 1);
        if (y < h - 1) { v = Math.min(v, d[p + w] + 1); if (x < w - 1) v = Math.min(v, d[p + w + 1] + S); if (x) v = Math.min(v, d[p + w - 1] + S); }
        d[p] = v;
      }
    }
    return d;
  }

  const middle = (list, share = 0.5) => { const s = Float32Array.from(list).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * share))] : 0; };

  /** How light a pixel is. `q` is where it begins in the data. */
  const light = (data, q) => (data[q] * 77 + data[q + 1] * 150 + data[q + 2] * 29) / 256;

  /** The first and the last column and row of a mask, as left, top, right, bottom. */
  function spanOf(mask, w, h) {
    let [l, t, r, b] = [w, h, -1, -1];
    for (let p = 0; p < mask.length; p++) if (mask[p]) { const x = p % w; const y = (p / w) | 0; if (x < l) l = x; if (x > r) r = x; if (y < t) t = y; if (y > b) b = y; }
    return [l, t, r, b];
  }

  /* ---------- Ground: the colour behind the letters ---------- */

  /**
   * The colour most of the pixels `at` agree on. It may change across the window: a plane for
   * each channel comes first, and from there it is followed cell by cell as long as it changes
   * softly. Answers with { off(p), noise }: how far a pixel is from the ground, and how much
   * pixels of the ground differ among themselves.
   */
  function groundOf({ px, w, h }, at) {
    const step = Math.max(1, Math.floor(at.length / 8000));
    const some = at.filter((_, i) => i % step === 0);
    const count = new Map();
    some.forEach((p) => { const k = ((px[p * 4] >> 4) << 8) | ((px[p * 4 + 1] >> 4) << 4) | (px[p * 4 + 2] >> 4); count.set(k, (count.get(k) || 0) + 1); });
    const [top] = [...count].sort((a, b) => b[1] - a[1])[0];
    let f = [8, 4, 0].map((s) => [((top >> s) & 15) * 16 + 8, 0, 0]);
    const [mx, my] = [w / 2, h / 2];
    const at3 = (p, i) => f[i][0] + f[i][1] * ((p % w) - mx) + f[i][2] * (((p / w) | 0) - my);
    const off = (p) => Math.max(Math.abs(px[p * 4] - at3(p, 0)), Math.abs(px[p * 4 + 1] - at3(p, 1)), Math.abs(px[p * 4 + 2] - at3(p, 2)));
    let agree = some;
    for (let round = 0; round < 8; round++) {
      const near = some.filter((p) => off(p) < (round < 2 ? 26 : 18));
      if (near.length < 20) break;
      agree = near;
      // Least squares: v = a + b * x + c * y. The first rounds look for an even colour only.
      let [n, X, Y, XX, YY, XY] = [near.length, 0, 0, 0, 0, 0];
      near.forEach((p) => { const x = (p % w) - mx; const y = ((p / w) | 0) - my; X += x; Y += y; XX += x * x; YY += y * y; XY += x * y; });
      const [xx, yy, xy] = [XX - (X * X) / n, YY - (Y * Y) / n, XY - (X * Y) / n];
      const det = xx * yy - xy * xy;
      f = [0, 1, 2].map((i) => {
        let [V, VX, VY] = [0, 0, 0];
        near.forEach((p) => { const v = px[p * 4 + i]; V += v; VX += v * ((p % w) - mx); VY += v * (((p / w) | 0) - my); });
        const [vx, vy] = [VX - (V * X) / n, VY - (V * Y) / n];
        const [b, c] = round < 2 || det < 1e-3 * xx * yy + 1 ? [0, 0] : [(vx * yy - vy * xy) / det, (vy * xx - vx * xy) / det];
        return [(V - b * X - c * Y) / n, b, c];
      });
    }
    const noise = middle(agree.map(off));
    const [cw, ch] = [Math.ceil(w / CELL), Math.ceil(h / CELL)];
    const own = new Uint8ClampedArray(cw * ch * 4);
    const ok = new Uint8Array(cw * ch);
    /** Takes a cell for ground when enough of its pixels are close to what is expected there. */
    const take = (x, y, close) => {
      let [n, all] = [0, 0];
      const sum = [0, 0, 0];
      for (let v = y * CELL; v < Math.min(h, (y + 1) * CELL); v++) for (let u = x * CELL; u < Math.min(w, (x + 1) * CELL); u++) { const p = v * w + u; all++; if (close(p)) { n++; for (let i = 0; i < 3; i++) sum[i] += px[p * 4 + i]; } }
      if (n < all * 0.4) return false;
      for (let i = 0; i < 3; i++) own[(y * cw + x) * 4 + i] = sum[i] / n;
      return true;
    };
    let edge = [];
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) if (take(x, y, (p) => off(p) < 18)) edge.push([x, y]);
    edge.forEach(([x, y]) => { ok[y * cw + x] = 1; });
    while (edge.length) {
      const next = [];
      edge.forEach(([x, y]) => [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(([dx, dy]) => {
        const [u, v] = [x + dx, y + dy];
        if (u < 0 || v < 0 || u >= cw || v >= ch || ok[v * cw + u]) return;
        const at = (y * cw + x) * 4;
        const back = x - dx >= 0 && y - dy >= 0 && x - dx < cw && y - dy < ch && ok[(y - dy) * cw + x - dx] ? ((y - dy) * cw + x - dx) * 4 : at;
        const want = [0, 1, 2].map((i) => own[at + i] + clamp(own[at + i] - own[back + i], -12, 12));
        if (!take(u, v, (p) => Math.max(...want.map((c, i) => Math.abs(px[p * 4 + i] - c))) < 11)) return;
        ok[v * cw + u] = 1;
        next.push([u, v]);
      }));
      edge = next;
    }
    if (!ok.includes(1)) return { off, noise };
    const all = smooth(own, ok, cw, ch);
    return {
      noise,
      off(p) {
        const fx = clamp(((p % w) + 0.5) / CELL - 0.5, 0, cw - 1);
        const fy = clamp((((p / w) | 0) + 0.5) / CELL - 0.5, 0, ch - 1);
        const [x, y] = [fx | 0, fy | 0];
        const [a, b] = [(y * cw + x) * 3, (Math.min(ch - 1, y + 1) * cw + x) * 3];
        const r = x < cw - 1 ? 3 : 0;
        let far = 0;
        for (let i = 0; i < 3; i++) { const t = all[a + i] + (all[a + r + i] - all[a + i]) * (fx - x); const e = all[b + i] + (all[b + r + i] - all[b + i]) * (fx - x); far = Math.max(far, Math.abs(px[p * 4 + i] - t - (e - t) * (fy - y))); }
        return far;
      },
    };
  }

  /* ---------- Letters and drawing ---------- */

  /** Measures the marks of a mask: how many of their pixels lie in the lines and deep in them, and whether they stay clear of the window's edge. */
  function marksOf(mask, inside, core, { w, h, ends: [left, top, right, bottom] }) {
    const labels = new Int32Array(w * h);
    const list = label(mask, w, h, labels);
    list.forEach((m) => { m.inside = 0; m.core = 0; m.long = Math.max(m.x1 - m.x0, m.y1 - m.y0) + 1; m.loose = !(left && !m.x0) && !(top && !m.y0) && !(right && m.x1 === w - 1) && !(bottom && m.y1 === h - 1); });
    for (let p = 0; p < labels.length; p++) if (labels[p]) { const m = list[labels[p] - 1]; if (inside[p]) m.inside++; if (core[p]) m.core++; }
    return { labels, list };
  }

  /**
   * A mark that is both: a letter that touches the outline of its bubble, for example. What
   * lies close to the world outside is the outline, and what is much thicker than a stroke
   * is drawing. The rest, deep inside the lines, belongs to the letters.
   */
  function part(win, strong, inside, core, labels, m, stroke, shaded) {
    const { w, h, thick } = win;
    const total = w * h;
    const free = strong.map((v) => 1 - v);
    const ground = new Int32Array(total);
    const areas = label(free, w, h, ground);
    const share = new Uint32Array(areas.length + 1);
    for (let p = 0; p < total; p++) if (ground[p] && inside[p]) share[ground[p]]++;
    const [home] = [...areas].sort((a, b) => share[b.id] - share[a.id]);
    // The world outside: other free areas, except the small holes in letters such as "o".
    const outside = new Uint8Array(total);
    let any = false;
    for (let p = 0; p < total; p++) {
      const g = ground[p];
      if (!g || !home || g === home.id) continue;
      const a = areas[g - 1];
      if (share[g] > a.area * 0.7 && a.area < thick * thick * 0.7) continue;
      outside[p] = 1;
      any = true;
    }
    for (let p = 0; p < total; p++) if (shaded[p]) { outside[p] = 1; any = true; }
    if (!any) return null; // not an outline, but some line that runs into the letters
    const r = Math.max(2, stroke * 0.9);
    const solid = away(Uint8Array.from(away(free, w, h), (v) => (v > r ? 1 : 0)), w, h);
    const d = away(outside, w, h);
    // How thick the outline is where no letter can be: at its inner edge, outside the lines.
    const edge = [];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const p = y * w + x; if (labels[p] === m.id && !inside[p] && [p - 1, p + 1, p - w, p + w].some((q) => ground[q] === home.id)) edge.push(d[p]); }
    const line = Math.min(edge.length > 8 ? middle(edge, 0.8) : stroke * 1.5, thick * 0.5) + 1.5;
    let own = new Uint8Array(total);
    for (let p = 0; p < total; p++) if (labels[p] === m.id && inside[p] && solid[p] > r + 1.5 && d[p] > line) own[p] = 1;
    // Hatching is much thinner than a stroke.
    const slim = Math.max(1, stroke * 0.28);
    const body = away(Uint8Array.from(away(own.map((v) => 1 - v), w, h), (v) => (v > slim ? 1 : 0)), w, h);
    own = own.map((v, p) => (v && body[p] <= slim + 1 ? 1 : 0));
    // Crumbs, and pieces that only reach into the rim of a line, stay with the drawing.
    const { labels: ids, list } = marksOf(own, inside, core, win);
    for (let p = 0; p < total; p++) if (ids[p]) { const c = list[ids[p] - 1]; if (c.long < thick * 0.16 || c.core < c.area * 0.55) own[p] = 0; }
    return own;
  }

  /** Broad grey areas of the drawing that lie beside the lines, like clothes. What runs between them and the letters is an outline. */
  function shadesOf({ w, h, thick }, d, strong, inside, least) {
    const grey = Uint8Array.from(d, (v, p) => (!strong[p] && v >= least ? 1 : 0));
    const broad = away(Uint8Array.from(away(grey.map((v) => 1 - v), w, h), (v) => (v > 3 ? 1 : 0)), w, h);
    const ids = new Int32Array(w * h);
    const list = label(grey.map((v, p) => (v && broad[p] <= 3 ? 1 : 0)), w, h, ids);
    const mine = new Uint32Array(list.length + 1);
    for (let p = 0; p < ids.length; p++) if (ids[p] && inside[p]) mine[ids[p]]++;
    return Uint8Array.from(ids, (id) => (id && list[id - 1].area > thick * thick * 0.3 && mine[id] < list[id - 1].area * 0.3 ? 1 : 0));
  }

  /** On coloured pages, marks of quite another colour than the lettering are drawing. */
  function strangers({ px }, list, labels) {
    list.forEach((m) => { m.tint = [0, 0]; });
    for (let p = 0; p < labels.length; p++) if (labels[p]) { const { tint } = list[labels[p] - 1]; tint[0] += px[p * 4] - px[p * 4 + 1]; tint[1] += px[p * 4 + 1] - px[p * 4 + 2]; }
    list.forEach((m) => { m.tint = m.tint.map((v) => v / m.area); });
    const own = list.filter((m) => m.kind === 'letter');
    const all = own.reduce((n, m) => n + m.area, 0);
    own.forEach((m) => { if (own.reduce((n, o) => n + (Math.hypot(o.tint[0] - m.tint[0], o.tint[1] - m.tint[1]) < 60 ? o.area : 0), 0) < all * 0.2) m.kind = 'art'; });
    // The same for coloured drawing that touches a letter and leads away from it. A highlight stays inside the line.
    const left = own.filter((m) => m.kind === 'letter');
    const main = [0, 1].map((i) => middle(left.flatMap((m) => Array(Math.ceil(m.area / 8)).fill(m.tint[i]))));
    const odd = new Uint8Array(labels.length);
    let n = 0;
    for (let p = 0; p < labels.length; p++) if (labels[p] && list[labels[p] - 1].kind === 'letter' && list[labels[p] - 1].inside < list[labels[p] - 1].area * 0.97 && Math.hypot(px[p * 4] - px[p * 4 + 1] - main[0], px[p * 4 + 1] - px[p * 4 + 2] - main[1]) > 70) { odd[p] = 1; n++; }
    return n && n < all * 0.2 ? odd : null;
  }

  /**
   * Outlined lettering: the strokes are of the colour of the ground, and shut in by an outline
   * that is equally wide everywhere. Answers with the distance of every pixel from those
   * strokes, and with how wide the outline is. Null for other lettering.
   */
  function outlineOf({ w, h, thick }, letters, areas, home, inside) {
    const size = new Map();
    let ink = 0;
    const deep = away(Uint8Array.from(areas, (a) => (a && a !== home ? 0 : 1)), w, h);
    for (let p = 0; p < letters.length; p++) {
      ink += letters[p];
      if (!areas[p] || areas[p] === home) continue;
      const a = size.get(areas[p]) || { n: 0, deep: 0, in: 0 };
      a.n++;
      a.in += inside[p];
      a.deep = Math.max(a.deep, deep[p]);
      size.set(areas[p], a);
    }
    const holes = new Set([...size].filter(([, a]) => a.in > a.n * 0.9 && a.n > thick * thick * 0.006 && a.deep > thick * 0.02).map(([id]) => id));
    let within = 0;
    size.forEach((a, id) => { if (holes.has(id)) within += a.n; });
    if (!ink || within < ink * 0.2) return null;
    const toHole = away(Uint8Array.from(areas, (a) => (holes.has(a) ? 1 : 0)), w, h);
    const far = toHole.filter((_, p) => letters[p]);
    const width = middle(far, 0.8) / 0.8;
    if (width > thick * 0.3 || far.filter((v) => v > width * 1.25 + 2).length > far.length * 0.12) return null;
    return { toHole, width };
  }

  /** Cuts off drawing that hangs on a letter: thin lines that lead out of the lettering, and whatever goes on beyond the outline of outlined letters. */
  function tails({ w, h, thick }, letters, outline, depth, stroke, inside) {
    const toLine = away(inside, w, h);
    const body = away(Uint8Array.from(depth, (v, p) => (letters[p] && v > stroke * 0.3 ? 1 : 0)), w, h);
    for (let p = 0; p < letters.length; p++) {
      if (!letters[p]) continue;
      if (toLine[p] > Math.max(3, thick * 0.08) && body[p] > stroke * 0.3 + 2) letters[p] = 0;
      if (outline && outline.toHole[p] > outline.width * 1.25 + 2) letters[p] = 0;
    }
  }

  /**
   * Japanese lettering often carries its reading in small signs, to the right of a column or
   * above a row. The reader leaves them out. They go together with their line.
   */
  function readings({ lines, thick }, list, centre, atHome) {
    lines.forEach((l) => {
      const [c, n] = [Math.cos(l.a), Math.sin(l.a)];
      const beside = list.filter((m) => {
        if (m.kind === 'letter' && m.inside > m.area * 0.5) return false;
        const [x, y] = centre(m);
        const [u, v] = [x + 0.5 - l.cx, y + 0.5 - l.cy];
        const [along, up] = l.tall ? [Math.abs(v * c - u * n) / l.h, u * c + v * n - l.w / 2] : [Math.abs(u * c + v * n) / l.w, -(v * c - u * n) - l.h / 2];
        return along < 0.52 && up > -l.thick * 0.12 && up < l.thick * 0.6;
      });
      const small = beside.filter((m) => m.loose && m.long < l.thick * 0.5 && m.long > Math.max(3, l.thick * 0.06));
      const rest = beside.filter((m) => !small.includes(m) && m.area > 6);
      if (small.length > 2 && !rest.length && small.filter(atHome).length > small.length * 0.8 && small.some((m) => m.long > l.thick * 0.16)) beside.forEach((m) => { m.kind = 'letter'; });
    });
  }

  /**
   * How many drawn lines end at the letters. They went on behind them once, and nobody knows
   * how. Lines that only pass by, like the outline of a bubble, leave a small circle around
   * the place in two directions, lines that end there in one. `first` is how close the drawing
   * comes: with a glow around the letters, all the lines that it cuts end at that distance.
   */
  function endsAt(art, toLetter, reach, w, h) {
    let first = FAR;
    for (let p = 0; p < art.length; p++) if (art[p] && toLetter[p] < first) first = toLetter[p];
    if (first > reach - 3) return { ends: 0, first };
    const ids = new Int32Array(w * h);
    const places = label(art.map((v, p) => (v && toLetter[p] <= first + 2 ? 1 : 0)), w, h, ids);
    const R = 9;
    const D = R * 2 + 1;
    const ends = places.filter((m) => {
      if (Math.max(m.x1 - m.x0, m.y1 - m.y0) > R) return false; // runs along the letters
      const [cx, cy] = [(m.x0 + m.x1) >> 1, (m.y0 + m.y1) >> 1];
      const seen = new Uint8Array(D * D);
      const todo = [];
      for (let y = m.y0; y <= m.y1; y++) for (let x = m.x0; x <= m.x1; x++) if (ids[y * w + x] === m.id) { seen[(y - cy + R) * D + x - cx + R] = 1; todo.push([x, y]); }
      const out = [];
      while (todo.length) {
        const [x, y] = todo.pop();
        if (Math.hypot(x - cx, y - cy) > R - 1.2) out.push(Math.atan2(y - cy, x - cx));
        for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) {
          for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
            const q = (v - cy + R) * D + u - cx + R;
            if (Math.hypot(u - cx, v - cy) > R || seen[q] || !art[v * w + u]) continue;
            seen[q] = 1;
            todo.push([u, v]);
          }
        }
      }
      if (!out.length) return false; // a mark of its own, like a dot of a pattern
      out.sort((i, j) => i - j);
      const ways = out.filter((v, i) => (i ? v - out[i - 1] : v + Math.PI * 2 - out[out.length - 1]) > 0.45).length;
      return ways < 2 && out.length < R * 3.2;
    });
    // Hatching has many ends side by side. They are one place, and count as two at most.
    const groups = [];
    ends.forEach((m) => {
      const beside = groups.filter((g) => g.some((o) => Math.hypot(m.x0 + m.x1 - o.x0 - o.x1, m.y0 + m.y1 - o.y0 - o.y1) < R * 2.6));
      beside.forEach((g) => groups.splice(groups.indexOf(g), 1));
      groups.push([m, ...beside.flat()]);
    });
    return { ends: groups.reduce((n, g) => n + Math.min(2, g.length), 0), first };
  }

  /**
   * Tells letters from drawing around the lines of a box. Answers with masks for both, the
   * ground, how much open ground is around the letters (`air`), how much of their surroundings
   * is screen tone (`dots`), how many drawn lines end at them (`ends`), and which part of the
   * lettering had to be cut from the drawing (`merged`).
   */
  function separate(win) {
    const { w, h, thick } = win;
    const total = w * h;
    const core = within(win, -thick * 0.1);
    const inside = within(win, Math.max(2, thick * 0.08));
    const rim = within(win, 3);
    const inner = within(win, -Math.min(2, thick * 0.05));
    const band = [];
    for (let p = 0; p < total; p++) if (rim[p] && !inner[p]) band.push(p);
    if (band.length < 20) return null;
    const ground = groundOf(win, band);
    const d = Float32Array.from({ length: total }, (_, p) => ground.off(p));
    const trace = clamp(ground.noise * 4 + 6, 10, 30); // from here on a pixel is not just ground
    const inks = [];
    for (let p = 0; p < total; p++) if (inner[p] && d[p] > trace) inks.push(d[p]);
    if (inks.length < 10) return null;
    const full = Math.max(trace * 1.4, middle(inks, 0.8) * 0.45); // from here on it is ink
    const strong = Uint8Array.from(d, (v) => (v >= full ? 1 : 0));

    const { labels, list } = marksOf(strong, inside, core, win);
    list.forEach((m) => {
      const share = m.inside / m.area;
      m.small = m.long <= Math.max(4, thick * 0.2);
      const mid = ((m.y0 + m.y1) >> 1) * w + ((m.x0 + m.x1) >> 1);
      if (m.loose && (share >= 0.85 || (share >= 0.45 && core[mid] && m.long < thick * 1.25))) m.kind = 'letter';
      else m.kind = !m.small && m.core > Math.max(12, thick * thick * 0.012) ? 'both' : 'art';
    });
    // Screen tone is many small marks on the ground the letters stand on. From outside it reaches in between the letters.
    const near = within(win, thick * 0.9);
    const areas = new Int32Array(total);
    const lands = label(strong.map((v) => 1 - v), w, h, areas);
    const share = new Uint32Array(lands.length + 1);
    for (let p = 0; p < total; p++) if (areas[p] && inside[p]) share[areas[p]]++;
    const home = share.indexOf(Math.max(...share));
    const centre = (m) => [(m.x0 + m.x1) >> 1, (m.y0 + m.y1) >> 1];
    const atHome = (m) => { const [x, y] = centre(m); return [[m.x0 - 1, y], [m.x1 + 1, y], [x, m.y0 - 1], [x, m.y1 + 1]].some(([u, v]) => u >= 0 && u < w && v >= 0 && v < h && areas[v * w + u] === home); };
    const around = list.filter((m) => { const [x, y] = centre(m); return m.small && m.area > 1 && m.inside < m.area * 0.5 && near[y * w + x] && atHome(m); });
    const spots = around.map(centre);
    const step = around.length > 7 ? middle(spots.map(([x, y], i) => spots.reduce((n, [u, v], j) => (i === j ? n : Math.min(n, Math.hypot(u - x, v - y))), FAR))) : 0; // from one dot to the next
    let dots = around.length > 10 && step < thick * 0.6 ? 1 : 0;
    if (step && step < thick * 0.3) {
      const size = middle(around.map((m) => m.long), 0.9) * 1.4;
      const open = list.filter((m) => m.small && m.kind === 'letter' && m.long <= size).map((m) => [m, centre(m)]);
      const all = [...spots, ...open.map(([, c]) => c)];
      // Dots of a pattern have others on all sides. The three dots of a pause do not.
      open.forEach(([m, [x, y]]) => { if (all.filter(([u, v]) => Math.hypot(u - x, v - y) < step * 1.6).length > 4) { m.kind = 'art'; around.push(m); } });
    }
    // Letters stand in the middle of their line. What only lies at its very edge belongs to the drawing.
    /** Where points lie in the line that `m` belongs to: from -1 to 1 across it. Null when there is no such line. */
    const across = (m, points) => {
      const [x, y] = centre(m);
      const all = win.lines.map((l) => {
        const [c, n] = [Math.cos(l.a), Math.sin(l.a)];
        const at = ([px, py]) => { const [u, v] = [px + 0.5 - l.cx, py + 0.5 - l.cy]; const [i, j] = [(u * c + v * n) / l.w * 2, (v * c - u * n) / l.h * 2]; return l.tall ? [i, j] : [j, i]; };
        const [off, along] = at([x, y]);
        return { off: Math.abs(off), along: Math.abs(along), tall: l.tall, points: points.map((q) => at(q)[0]) };
      }).filter((l) => l.along < 1.1).sort((a, b) => a.off - b.off);
      return all[0] || null;
    };
    list.forEach((m) => {
      if (m.kind !== 'letter') return;
      const at = across(m, [[m.x0, m.y0], [m.x1, m.y0], [m.x0, m.y1], [m.x1, m.y1]]);
      if (!at) { m.kind = 'art'; return; }
      const [from, to] = [Math.min(...at.points), Math.max(...at.points)];
      if (m.long <= thick * 0.35 ? at.off > (at.tall ? 0.78 : 0.92) : m.long > thick * 1.3 && (from > 0.5 || to < -0.5)) m.kind = 'art';
      // Long thin lines are drawing as well, unless they run straight down the middle like a dash.
      else if (at.tall && m.y1 - m.y0 > thick * 1.5 && m.area < m.long * thick * 0.25 && (to - from > 0.7 || Math.abs(to + from) > 0.7)) m.kind = 'slim';
    });
    // Strokes of the same lettering are about equally thick. Thin lines between them are hatching.
    const depth = away(strong.map((v) => 1 - v), w, h);
    list.forEach((m) => { m.deep = 0; });
    for (let p = 0; p < total; p++) if (labels[p]) { const m = list[labels[p] - 1]; m.deep = Math.max(m.deep, depth[p]); }
    const kindOf = (p) => (labels[p] ? list[labels[p] - 1].kind : '');
    const stroke = Math.max(2, middle(depth.filter((_, p) => kindOf(p) === 'letter'), 0.75) * 2);
    const outline = outlineOf(win, Uint8Array.from(labels, (id) => (id && (list[id - 1].kind === 'letter' || list[id - 1].kind === 'slim') ? 1 : 0)), areas, home, inside);
    list.forEach((m) => {
      if (m.kind === 'slim') m.kind = outline ? 'letter' : 'art';
      if (m.kind !== 'letter' || m.small) return;
      const width = m.deep * 2;
      const bar = m.y1 - m.y0 > thick * 0.8 && m.area < m.long * width * 1.2; // a single thick stroke among thin letters
      if (width < stroke * 0.4 || (bar && !outline && width > stroke * 2.6 + 1)) m.kind = 'art';
    });
    const odd = strangers(win, list, labels);
    readings(win, list, centre, atHome);
    const letters = new Uint8Array(total);
    let sure = 0;
    for (let p = 0; p < total; p++) if (kindOf(p) === 'letter' && !(odd && odd[p])) letters[p] = 1;
    tails(win, letters, outline, depth, stroke, inside);
    // What lies between the strokes of a letter, like the inside of outlined lettering, is part of it.
    const by = away(letters, w, h);
    list.forEach((m) => { m.gap = 0; });
    for (let p = 0; p < total; p++) if (labels[p]) { const m = list[labels[p] - 1]; m.gap = Math.max(m.gap, by[p]); }
    list.forEach((m) => { if (m.kind === 'art' && m.loose && m.gap <= Math.max(3, thick * 0.08) && m.inside > m.area * 0.85) { m.kind = 'letter'; m.fresh = true; } });
    for (let p = 0; p < total; p++) if (labels[p] && list[labels[p] - 1].kind === 'letter' && list[labels[p] - 1].fresh) letters[p] = 1;
    for (let p = 0; p < total; p++) sure += letters[p];
    const reach = clamp(thick * 0.3, 6, 24);
    /**
     * How much open ground lies around the letters, compared with the length of the way round
     * them. In a bubble or a gutter it goes on beyond them somewhere. The glow of lettering on
     * tone or hatching ends all around at the same distance.
     */
    const airOf = (toLetter, toArt) => {
      const gap = Math.max(3, thick * 0.07);
      const ids = new Int32Array(total);
      const open = label(Uint8Array.from(toArt, (v, p) => (v >= gap && !strong[p] ? 1 : 0)), w, h, ids);
      const joined = new Set();
      for (let p = 0; p < total; p++) if (ids[p] && toLetter[p] <= 4) joined.add(ids[p]);
      let [ring, out] = [0, 0];
      for (let p = 0; p < total; p++) { if (toLetter[p] >= reach && toLetter[p] < reach + 1.5) ring++; if (toLetter[p] > reach + 2 && joined.has(ids[p])) out++; }
      return open.length && ring ? out / ring : 0;
    };
    const rough = sure > 0 && airOf(away(letters, w, h), away(strong.map((v, p) => (v && !letters[p] ? 1 : 0)), w, h)) < AIR;
    let taken = 0;
    let stuck = 0; // drawing that runs deep into the lines and cannot be told from the letters
    const both = list.filter((m) => m.kind === 'both');
    const shaded = both.length ? shadesOf(win, d, strong, inside, Math.max(trace * 1.5, full * 0.4)) : null;
    both.forEach((m) => {
      const own = part(win, strong, inside, core, labels, m, stroke, shaded);
      if (!own) { if (m.deep < stroke * 1.2) stuck += m.core; return; }
      for (let p = 0; p < total; p++) if (own[p]) { taken++; if (!rough) letters[p] = 1; }
    });
    if (sure + taken < 10) return null;

    // Soft edges and traces go with whatever ink is nearer. A grey area that goes on beyond them is drawing, right up to the edge of the letters.
    const art = Uint8Array.from(strong, (v, p) => (v && !letters[p] ? 1 : 0));
    let toLetter = away(letters, w, h);
    let toArt = away(art, w, h);
    const grey = new Int32Array(total);
    const greys = label(Uint8Array.from(d, (v, p) => (!strong[p] && v >= Math.max(trace * 1.5, full * 0.4) && toLetter[p] > 2 ? 1 : 0)), w, h, grey).map(() => 0);
    for (let p = 0; p < total; p++) if (grey[p] && toLetter[p] > 9) greys[grey[p] - 1]++;
    const soft = new Uint8Array(total);
    for (let p = 0; p < total; p++) {
      if (strong[p] || d[p] < trace) continue;
      if (toLetter[p] <= 6 && toLetter[p] <= toArt[p] && !(grey[p] && greys[grey[p] - 1] > 24)) letters[p] = 1; else soft[p] = 1;
    }
    // Faint marks further away are drawing too, unless they are mere specks, or the glow of the letters.
    const faint = marksOf(soft, inside, core, win);
    for (let p = 0; p < total; p++) if (soft[p] && toLetter[p] <= 1.5) faint.list[faint.labels[p] - 1].joined = true;
    for (let p = 0; p < total; p++) {
      if (!soft[p]) continue;
      const m = faint.list[faint.labels[p] - 1];
      if (m.joined && m.inside > m.area * 0.85) letters[p] = 1; else if (toArt[p] < 4 || m.area > 14) art[p] = 1;
    }

    toLetter = away(letters, w, h);
    toArt = away(art, w, h);
    if (dots) {
      const mask = new Uint8Array(total);
      const own = new Set(around.map((m) => m.id));
      for (let p = 0; p < total; p++) if (own.has(labels[p])) mask[p] = 1;
      const toDot = away(mask, w, h);
      const from = clamp(thick * 0.45, 8, 40);
      let [ring, beside] = [0, 0];
      for (let p = 0; p < total; p++) if (toLetter[p] >= from && toLetter[p] < from + 1.5) { ring++; if (toDot[p] < step * 1.2) beside++; }
      dots = beside / Math.max(1, ring);
    }
    // How many drawn marks there are close by: one around a small bubble, dozens in a pattern.
    const beside = new Set();
    for (let p = 0; p < total; p++) if (labels[p] && !letters[p] && toLetter[p] < reach * 1.5) beside.add(labels[p]);
    // Letters on both sides of a line lie across it.
    const touch = new Map();
    for (let p = 0; p < total; p++) if (areas[p] && toLetter[p] > 0 && toLetter[p] < 1.5) touch.set(areas[p], (touch.get(areas[p]) || 0) + 1);
    const sides = [...touch].filter(([id]) => share[id] < lands[id - 1].area * 0.7 || lands[id - 1].area > thick * thick * 0.7).map(([, n]) => n);
    const split = sides.length ? 1 - Math.max(...sides) / sides.reduce((n, v) => n + v, 0) : 0;
    let [rubs, mine, other] = [0, 0, 0];
    for (let p = 0; p < total; p++) {
      if (letters[p] && toArt[p] <= 2) rubs++;
      if (core[p] && letters[p]) mine++;
      if (core[p] && art[p]) other++;
    }
    // Every line has to have its letters. Where one has hardly any, they were not told from the ground.
    const dense = win.lines.filter((l) => l.thick > thick * 0.6).map((l) => { const own = within({ w, h, lines: [l] }, 0); let [n, all] = [0, 0]; for (let p = 0; p < total; p++) if (own[p]) { all++; n += letters[p]; } return n / Math.max(1, all); });
    const even = Math.min(...dense) / Math.max(0.001, middle(dense));
    // One mark in several lines at once: they touch, or drawing runs through them.
    let crossing = 0;
    if (!outline && win.lines.length > 1) {
      const count = list.map(() => new Map());
      win.lines.forEach((l, i) => { const own = within({ w, h, lines: [l] }, -l.thick * 0.15); for (let p = 0; p < total; p++) if (own[p] && letters[p] && labels[p]) { const c = count[labels[p] - 1]; c.set(i, (c.get(i) || 0) + 1); } });
      list.forEach((m, i) => { if ([...count[i].values()].filter((n) => n > Math.max(12, thick * thick * 0.012)).length > 1) crossing += m.area; });
    }
    // Marks that lie only half inside the lines may be drawing.
    const unsure = list.filter((m) => m.kind === 'letter' && !m.fresh && m.inside < m.area * 0.85).reduce((n, m) => n + m.area, 0) / Math.max(1, sure);
    return { d, trace, noise: ground.noise, strong, areas, home, letters, art, toLetter, toArt, stroke, hollow: !!outline, dots, unsure, crossing: crossing / Math.max(1, sure), stuck: stuck / (sure + taken), air: airOf(toLetter, toArt), ...endsAt(strong.map((v, p) => (v && !letters[p] ? 1 : 0)), toLetter, reach, w, h), marks: beside.size, split, even, merged: taken / (sure + taken), rubs: rubs / (sure + taken), own: mine / Math.max(1, mine + other) };
  }

  /* ---------- Filling ---------- */

  /** Fills the pixels that are not `known` smoothly from around them, with a small image pyramid. Answers with r, g, b for each pixel. */
  function smooth(px, known, w, h) {
    const levels = [{ w, h, c: new Float32Array(w * h * 3), k: new Float32Array(w * h) }];
    const [base] = levels;
    for (let p = 0; p < w * h; p++) if (known[p]) { base.k[p] = 1; for (let i = 0; i < 3; i++) base.c[p * 3 + i] = px[p * 4 + i]; }
    for (let up = base; up.w > 1 || up.h > 1;) {
      const next = { w: (up.w + 1) >> 1, h: (up.h + 1) >> 1 };
      next.c = new Float32Array(next.w * next.h * 3);
      next.k = new Float32Array(next.w * next.h);
      for (let y = 0; y < up.h; y++) {
        for (let x = 0; x < up.w; x++) {
          const p = y * up.w + x;
          const q = (y >> 1) * next.w + (x >> 1);
          next.k[q] += up.k[p];
          for (let i = 0; i < 3; i++) next.c[q * 3 + i] += up.c[p * 3 + i] * up.k[p];
        }
      }
      for (let q = 0; q < next.k.length; q++) if (next.k[q]) { for (let i = 0; i < 3; i++) next.c[q * 3 + i] /= next.k[q]; next.k[q] = Math.min(1, next.k[q]); }
      levels.push(next);
      up = next;
    }
    for (let n = levels.length - 2; n >= 0; n--) {
      const low = levels[n + 1];
      const now = levels[n];
      for (let y = 0; y < now.h; y++) {
        for (let x = 0; x < now.w; x++) {
          const p = y * now.w + x;
          const had = now.k[p];
          if (had >= 1) continue;
          // Blend the four nearest pixels of the smaller picture.
          const fx = clamp(x / 2 - 0.25, 0, low.w - 1);
          const fy = clamp(y / 2 - 0.25, 0, low.h - 1);
          const x0 = fx | 0;
          const y0 = fy | 0;
          const x1 = Math.min(low.w - 1, x0 + 1);
          const y1 = Math.min(low.h - 1, y0 + 1);
          for (let i = 0; i < 3; i++) {
            const top = low.c[(y0 * low.w + x0) * 3 + i] * (1 - fx + x0) + low.c[(y0 * low.w + x1) * 3 + i] * (fx - x0);
            const end = low.c[(y1 * low.w + x0) * 3 + i] * (1 - fx + x0) + low.c[(y1 * low.w + x1) * 3 + i] * (fx - x0);
            now.c[p * 3 + i] = now.c[p * 3 + i] * had + (top * (1 - fy + y0) + end * (fy - y0)) * (1 - had);
          }
          now.k[p] = 1;
        }
      }
    }
    // Settle: every filled pixel becomes the mean of its neighbours, so that no blocks or streaks are left.
    const open = [];
    for (let p = 0; p < w * h; p++) if (!known[p]) open.push(p);
    for (let round = 0; round < 40; round++) {
      for (let j = 0; j < open.length; j++) {
        const p = open[round % 2 ? open.length - 1 - j : j];
        const x = p % w;
        const [l, r, t, b] = [x ? p - 1 : p + 1, x < w - 1 ? p + 1 : p - 1, p >= w ? p - w : p + w, p < w * (h - 1) ? p + w : p - w];
        for (let i = 0; i < 3; i++) base.c[p * 3 + i] += ((base.c[l * 3 + i] + base.c[r * 3 + i] + base.c[t * 3 + i] + base.c[b * 3 + i]) / 4 - base.c[p * 3 + i]) * 1.75;
      }
    }
    return base.c;
  }

  const T = 8; // grain is taken in squares of so many pixels

  /** Squares of the ground with nothing on them, as their first corners. Null when there are too few. */
  function bareOf({ w, h }, known) {
    const { n } = meanOf(known, known, w, h, T >> 1); // how many known pixels lie around each
    const spots = [];
    for (let y = T; y < h - T; y += 3) for (let x = T; x < w - T; x += 3) if (n[y * w + x] === (T + 1) ** 2) spots.push([x - (T >> 1), y - (T >> 1)]);
    return spots.length < 12 ? null : spots;
  }

  /** The grain of scanned paper: what its pixels differ from their surroundings by, taken from bare places. Null for a clean ground. */
  function grainOf({ px, w, h }, known, spots) {
    if (!spots) return null;
    const mean = [0, 1, 2].map((i) => meanOf({ at: (p) => px[p * 4 + i] }, known, w, h, 3).mean);
    const rough = middle(spots.map(([x, y]) => Math.abs(px[((y + 4) * w + x + 4) * 4 + 1] - mean[1][(y + 4) * w + x + 4])), 0.6);
    if (rough < 0.8) return null;
    const roll = dice();
    const tiles = new Map();
    return (x, y, i) => {
      const key = ((y / T) | 0) * w + ((x / T) | 0);
      if (!tiles.has(key)) tiles.set(key, spots[roll(spots.length)]);
      const [u, v] = tiles.get(key);
      const p = (v + (y % T)) * w + u + (x % T);
      return px[p * 4 + i] - mean[i][p];
    };
  }

  /* ---------- Tone: patterns that repeat ---------- */

  const TILE = 6;
  const VIEW = 9; // how far around a tile is looked at

  /** Brightness, softened a little: dots of the same pattern are never quite alike. */
  function greyOf(px, w, h) {
    const g = Float32Array.from({ length: w * h }, (_, p) => px[p * 4] * 0.3 + px[p * 4 + 1] * 0.59 + px[p * 4 + 2] * 0.11);
    const pass = (from, by, last) => from.map((v, p) => { const at = by === 1 ? p % w : (p / w) | 0; return (v * 2 + from[at ? p - by : p] + from[at < last ? p + by : p]) / 4; });
    return pass(pass(g, 1, w - 1), w, h - 1);
  }

  /** The mean of the pixels in `use` over the square of `r` pixels around every pixel, and how many there were. */
  function meanOf(v, use, w, h, r) {
    const at = v.at && !v.length ? v.at : (p) => v[p];
    const W = w + 1;
    const sum = new Float64Array(W * (h + 1));
    const count = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      for (let x = 0, a = 0, b = 0; x < w; x++) {
        const p = y * w + x;
        if (use[p]) { a += at(p); b++; }
        sum[(y + 1) * W + x + 1] = sum[y * W + x + 1] + a;
        count[(y + 1) * W + x + 1] = count[y * W + x + 1] + b;
      }
    }
    const mean = new Float32Array(w * h);
    const n = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      const [t, b] = [Math.max(0, y - r) * W, Math.min(h, y + r + 1) * W];
      for (let x = 0; x < w; x++) {
        const [l, e] = [Math.max(0, x - r), Math.min(w, x + r + 1)];
        const p = y * w + x;
        n[p] = count[b + e] - count[t + e] - count[b + l] + count[t + l];
        mean[p] = n[p] ? (sum[b + e] - sum[t + e] - sum[b + l] + sum[t + l]) / n[p] : 0;
      }
    }
    return { mean, n };
  }

  const dice = () => { let n = 7; return (most) => { n = (n * 16807) % 2147483647; return n % most; }; }; // the same page always gets the same patch

  /**
   * Looks for the steps after which the pattern around a hole comes again, and fills the
   * hole (1, or 2 at its rim) tile by tile, from its edge inwards, with what lies one such
   * step away and fits what is already there. Null when there is too little to go by. With
   * `any`, steps are taken that repeat nothing.
   *
   * `from` says for each pixel where it was taken from. How good that is: `miss` tells how
   * badly the same way would have foretold the known surroundings (0 is perfect, 1 no better
   * than chance) and `alien` in how many places it was quite wrong. `bad` is the share of the
   * patch that is lighter or darker than it should be, `lost` the number of tiles without a source.
   */
  function weave({ px, w, h }, hole, art, any) {
    const total = w * h;
    const grey = greyOf(px, w, h);
    const known = hole.map((v) => (v ? 0 : 1));
    const deep = away(known, w, h);
    const beside = away(hole, w, h);
    const toArt = away(art, w, h);
    const roll = dice();
    const pick = (list, n) => (list.length <= n ? list : Array.from({ length: n }, () => list[roll(list.length)]));
    const close = [];
    for (let p = 0; p < total; p++) if (known[p] && beside[p] < 70 && toArt[p] < 5) close.push(p);
    if (close.length < 150) return null;
    const spots = Int32Array.from(pick(close, 400));
    const chance = spots.reduce((n, p, i) => n + Math.abs(grey[p] - grey[spots[(i * 7 + 3) % spots.length]]), 0) / spots.length; // the difference between any two places
    if (chance < 4) return null;

    // How dark the pattern should be inside the hole, going by its surroundings.
    const low = meanOf(grey, known, w, h, 7);
    const flat = new Uint8ClampedArray(total * 4);
    const firm = new Uint8Array(total);
    for (let p = 0; p < total; p++) { flat[p * 4] = low.mean[p]; firm[p] = known[p] && low.n[p] > 80 ? 1 : 0; }
    const wish = smooth(flat, firm, w, h);

    // Every step up to a limit, by how alike the page is before and after it.
    const far = Math.min(170, Math.ceil(middle(deep.filter((v) => v > 0), 0.98)) + 60);
    const found = [];
    for (let dy = 0; dy <= Math.min(far, h - 1); dy++) {
      for (let dx = dy ? -far : 1; dx <= far; dx++) {
        if (dx * dx + dy * dy < 9 || Math.abs(dx) >= w) continue;
        let n = 0;
        let sum = 0;
        for (let i = 0; i < spots.length; i++) {
          const p = spots[i];
          const x = (p % w) + dx;
          const y = ((p / w) | 0) + dy;
          if (x < 0 || x >= w || y >= h || hole[y * w + x]) continue;
          n++;
          sum += Math.abs(grey[p] - grey[y * w + x]);
          if (n === 50 && sum > chance * 40 && !any) { n = 0; break; } // hopeless
        }
        if (n > spots.length * 0.3) found.push({ dx, dy, miss: sum / n / chance });
      }
    }
    found.sort((a, b) => a.miss - b.miss);
    const steps = [];
    const most = found.length ? Math.max(0.45, found[0].miss * 1.7) : 0;
    for (const f of found) {
      if (steps.length >= 70 || (f.miss > most && !any)) break;
      if (!steps.some((s) => Math.abs(s.dx - f.dx) < 3 && Math.abs(s.dy - f.dy) < 3)) steps.push(f);
    }
    if (!steps.length) return null;
    const both = steps.flatMap((s) => [s, { dx: -s.dx, dy: -s.dy, miss: s.miss }]);

    // Drawing is what does not come again after the best steps. It is no source for the pattern.
    const [one, two] = [new Float32Array(total).fill(9), new Float32Array(total).fill(9)];
    both.slice(0, 16).forEach(({ dx, dy }) => {
      const miss = new Float32Array(total);
      const seen = new Uint8Array(total);
      const by = dy * w + dx;
      for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) { const p = y * w + x; if (known[p] && known[p + by]) { miss[p] = Math.abs(grey[p] - grey[p + by]); seen[p] = 1; } }
      const { mean, n } = meanOf(miss, seen, w, h, 4);
      for (let p = 0; p < total; p++) if (n[p] > 20) { const v = mean[p] / chance; if (v < one[p]) { two[p] = one[p]; one[p] = v; } else if (v < two[p]) two[p] = v; }
    });
    // Neither are the edge of the pattern, a frame or a line: there the page is not evenly dark.
    const pitch = steps.filter((s) => s.miss < steps[0].miss * 1.3 + 0.05).reduce((n, s) => Math.min(n, Math.hypot(s.dx, s.dy)), 99);
    const fine = clamp(Math.round(pitch / 2), 3, 10);
    const near = meanOf(grey, known, w, h, fine);
    const wide = meanOf(grey, known, w, h, fine * 2 + 1);
    const uneven = near.mean.map((v, p) => Math.abs(v - wide.mean[p]) / chance);
    const usual = middle(spots.length ? Array.from(spots, (p) => uneven[p]) : [0], 0.5);
    const calm = Math.max(0.12, usual * 2.5);
    // Lines of the drawing that end at the glow keep their ends.
    for (let p = 0; p < total; p++) if (hole[p] && art[p] && uneven[p] > calm * 1.5) { hole[p] = 0; known[p] = 1; }
    const source = Uint8Array.from(two, (v, p) => (known[p] && v < 0.6 && uneven[p] < calm ? 1 : 0));

    const now = Float32Array.from(grey);
    const from = new Int32Array(total).fill(-1);
    const done = Uint8Array.from(known);
    const about = new Int32Array((TILE + VIEW * 2) ** 2);

    /** The best step for a tile: it fits the pixels around it that are there already, and is as dark as it should be. `blind` leaves the tile itself out. */
    const choose = (x0, y0, own, blind) => {
      let n = 0;
      for (let y = Math.max(0, y0 - VIEW); y < Math.min(h, y0 + TILE + VIEW); y++) {
        for (let x = Math.max(0, x0 - VIEW); x < Math.min(w, x0 + TILE + VIEW); x++) {
          const p = y * w + x;
          if ((x + y) % 2 || !done[p] || (blind && x >= x0 - 1 && x <= x0 + TILE && y >= y0 - 1 && y <= y0 + TILE)) continue;
          about[n++] = p;
        }
      }
      const mid = own[own.length >> 1];
      const dark = blind ? low.mean[mid] : wish[mid * 3];
      let top = null;
      for (let round = 0; round < 2 && !top; round++) {
        const good = round ? done : source;
        for (const s of both) {
          const { dx, dy } = s;
          if (x0 + dx < 0 || y0 + dy < 0 || x0 + dx + TILE > w || y0 + dy + TILE > h) continue;
          if (blind && Math.abs(dx) <= TILE && Math.abs(dy) <= TILE) continue;
          const by = dy * w + dx;
          let ok = true;
          for (let i = 0; i < own.length && ok; i++) ok = good[own[i] + by] === 1;
          if (!ok) continue;
          const base = s.miss * 0.3 + Math.abs(low.mean[mid + by] - dark) / chance + round;
          const limit = top ? (top.cost - base) * chance : Infinity;
          if (limit <= 0) continue;
          let m = 0;
          let sum = 0;
          for (let i = 0; i < n; i++) {
            const p = about[i];
            const x = (p % w) + dx;
            const q = p + by;
            if (x < 0 || x >= w || q < 0 || q >= total || !done[q]) continue;
            m++;
            sum += Math.abs(now[p] - now[q]);
            if (i === n >> 2 && sum > limit * m * 2.5) { m = 0; break; } // no chance to win
          }
          if (m < n * 0.4 || !m) continue;
          const cost = base + sum / m / chance;
          if (!top || cost < top.cost) top = { by, cost };
        }
      }
      return top;
    };

    // Would it have foretold what is there? Tiles beside the hole are covered and guessed.
    const tests = [];
    for (let y = VIEW; y + TILE + VIEW < h; y += 4) for (let x = VIEW; x + TILE + VIEW < w; x += 4) { const p = (y + 3) * w + x + 3; if (known[p] && beside[p] > 3 && beside[p] < 13) tests.push([x, y]); }
    let [wrong, alien, seen] = [0, 0, 0];
    pick(tests, 120).forEach(([x0, y0]) => {
      const own = [];
      for (let y = y0; y < y0 + TILE; y++) for (let x = x0; x < x0 + TILE; x++) if (known[y * w + x]) own.push(y * w + x);
      const mean = own.reduce((n, p) => n + grey[p], 0) / own.length;
      const life = own.reduce((n, p) => n + Math.abs(grey[p] - mean), 0) / own.length;
      if (life < chance * 0.25) return; // an empty tile proves nothing
      const top = choose(x0, y0, own, true);
      const miss = top ? own.reduce((n, p) => n + Math.abs(grey[p] - grey[p + top.by]), 0) / own.length / life : 1.5;
      seen++;
      wrong += Math.min(1.5, miss);
      if (miss > 0.9) alien++;
    });

    const tiles = [];
    for (let y = 0; y < h; y += TILE) {
      for (let x = 0; x < w; x += TILE) {
        const own = [];
        let edge = FAR;
        for (let v = y; v < Math.min(h, y + TILE); v++) for (let u = x; u < Math.min(w, x + TILE); u++) { const p = v * w + u; if (hole[p]) { own.push(p); edge = Math.min(edge, deep[p]); } }
        if (own.length) tiles.push({ x, y, own, edge });
      }
    }
    tiles.sort((a, b) => a.edge - b.edge);
    const lay = ({ x, y, own }) => {
      const top = choose(x, y, own);
      if (!top) return true;
      own.forEach((p) => { const q = p + top.by; from[p] = from[q] < 0 ? q : from[q]; now[p] = now[q]; low.mean[p] = low.mean[q]; done[p] = source[p] = 1; });
      return false;
    };
    let lost = tiles.filter(lay);
    for (let i = 0; i < 4 && lost.length; i++) lost = lost.filter(lay); // what found nothing at first may do so now
    // The finished patch has to be as even as its surroundings, without lumps.
    const after = meanOf(now, done, w, h, fine).mean;
    let [bad, all] = [0, 0];
    for (let p = 0; p < total; p++) if (hole[p]) { all++; if (Math.abs(after[p] - wish[p * 3]) / chance > Math.max(0.3, calm * 1.6)) bad++; }
    return { from, miss: seen > 5 ? wrong / seen : 1, alien: seen > 5 ? alien / seen : 1, bad: bad / all, lost: lost.length };
  }

  /** The hole that letters on a pattern leave, as a mask for weave(): they often have a plain glow, and dots cut by it belong to the hole as well. */
  function holeOf({ w, h, thick }, { letters, art, toLetter }) {
    const ids = new Int32Array(w * h);
    const marks = label(letters, w, h, ids);
    const big = (m) => Math.max(m.x1 - m.x0, m.y1 - m.y0) + 1 > thick * 0.3;
    const toBig = away(Uint8Array.from(ids, (id) => (id && big(marks[id - 1]) ? 1 : 0)), w, h);
    const near = [];
    for (let p = 0; p < art.length; p++) if (art[p] && toBig[p] < thick * 0.5) near.push(toBig[p]);
    const glow = near.length ? middle(near, 0.03) : 2;
    return Uint8Array.from(toLetter, (v) => (v <= glow + 0.5 ? 1 : v <= glow + 3 ? 2 : 0));
  }

  /** The ground that the letters stand on, as a mask. Beyond the outline of a bubble or a picture lies another one, often of another colour. */
  function landOf({ w, h }, { letters, art }) {
    const ids = new Int32Array(w * h);
    label(art.map((v) => 1 - v), w, h, ids);
    const mine = new Set();
    for (let p = 0; p < ids.length; p++) if (letters[p]) mine.add(ids[p]);
    return Uint8Array.from(ids, (id) => (id && mine.has(id) ? 1 : 0));
  }

  /** Where the ground shows as it is, as a mask: `gap` pixels from letters and drawing, because JPEG pictures carry shadows of them. Less where there is little room. */
  function bareGround({ w, h, thick }, { d, trace, toLetter, toArt }, land, even) {
    const known = new Uint8Array(w * h);
    const all = land ? land.reduce((sum, v) => sum + v, 0) : known.length;
    let [n, gap] = [0, 0];
    for (const [far, wide] of [[8, 0.2], [5, 0.1], [2, 0.04]]) {
      [n, gap] = [0, far];
      for (let p = 0; p < known.length; p++) { known[p] = (even ? even[p] > Math.max(5, thick * wide) : land[p] && d[p] < trace && toArt[p] > far) && toLetter[p] > far ? 1 : 0; n += known[p]; }
      if (n > all * 0.06) break;
    }
    return { known, gap, n };
  }

  /* ---------- Safety: would drawing be lost? ---------- */

  const SPOT = 3; // side of the squares in which the patch is compared with the page
  const SEEN = 9.5; // grey levels that show on an even ground
  const PLAIN = 14.5; // grey levels that catch the eye

  /**
   * What the letters do to the ground around them, by distance: a soft edge, or a glow. It fades. What
   * does not fade is no part of the letters, and then the answer is 0 for all distances.
   */
  function glowOf(squares, reach) {
    const by = Array.from({ length: Math.ceil(reach) + 1 }, () => []);
    squares.forEach(({ far, off }) => by[far | 0].push(off));
    const mid = by.map((list) => (list.length > 5 ? middle(list) : null));
    const first = mid.find((v) => v !== null) || 0;
    const sign = Math.sign(first);
    let now = Math.abs(first);
    let fades = false;
    const all = mid.map((v) => { if (v !== null) { now = Math.min(now, Math.max(0, v * sign)); fades = fades || now <= 3; } return now * sign; });
    return fades ? all : all.fill(0);
  }

  /**
   * Whether something of the drawing would go with the letters, or part of the letters would stay. The best
   * witness for what lies below them is what can be seen between them and close around them: there the patch
   * is compared with the page, in small squares. That gives away soft shading, stains, hatching, fine patterns
   * and faint lines, which are no drawing for separate() because they hardly stand out from the ground.
   */
  function spoils(win, is) {
    const { w, h, px, thick } = win;
    const { letters, art, strong, areas, home, toLetter, d, trace, noise } = is;
    const total = w * h;
    // Letters that have grown together with dark drawing cannot be cut out cleanly.
    const lines = within(win, 0);
    let [ink, left] = [0, 0];
    for (let p = 0; p < total; p++) { ink += letters[p]; if (lines[p] && strong[p] && art[p]) left++; }
    if (is.merged > 0.015 ? left > ink * 0.03 : is.own < 0.93 && left > ink * 0.08) return true;

    const land = landOf(win, is);
    const { known, gap, n } = bareGround(win, is, land);
    if (!n) return true; // nothing to go by
    // Thin lines on the ground do not part it. The outline of a bubble does.
    const room = clamp(thick * 0.12, 3, 8);
    const toLand = away(land, w, h);
    const inLand = away(Uint8Array.from(toLand, (v) => (v > room ? 1 : 0)), w, h);
    const toInk = away(Uint8Array.from(strong, (v, p) => (v && letters[p] ? 1 : 0)), w, h);
    const reach = gap + 14;
    const [l, t, r, b] = spanOf(letters, w, h);
    const squares = [];
    for (let y = Math.max(0, t - SPOT); y + SPOT <= Math.min(h, b + SPOT + 1); y += SPOT) {
      for (let x = Math.max(0, l - SPOT); x + SPOT <= Math.min(w, r + SPOT + 1); x += SPOT) {
        const own = Array.from({ length: SPOT * SPOT }, (_, i) => (y + ((i / SPOT) | 0)) * w + x + (i % SPOT));
        if (own.some((p) => strong[p] || inLand[p] <= room || toInk[p] < 2)) continue;
        const far = own.reduce((sum, p) => sum + toInk[p], 0) / own.length;
        if (far <= reach) squares.push({ own, far, light: own.reduce((sum, p) => sum + light(px, p * 4), 0) / own.length });
      }
    }
    const tones = squares.map((s) => s.light);
    for (let p = 0; p < total; p += 5) if (known[p]) tones.push(light(px, p * 4));
    if (middle(tones, 0.99) - middle(tones, 0.01) < SEEN) return false; // an even ground has nothing to lose

    // How many pixels stand out from the ground, by their distance from the letters. Their soft edge and their glow end
    // where that becomes rare. When it does not, or when there is more of it further away, they stand on fine drawing.
    const [all, marks] = [new Uint32Array(24), new Uint32Array(24)];
    const least = Math.max(trace, noise * 4 + 6); // the grain of the paper does not count
    for (let p = 0; p < total; p++) if (areas[p] === home && toInk[p] > 0 && toInk[p] <= 24) { const i = Math.ceil(toInk[p]) - 1; all[i]++; if (d[p] >= least) marks[i]++; }
    const share = Array.from(all, (v, i) => (v < 12 ? 0 : marks[i] / v));
    const edge = share.findIndex((v, i) => i > 1 && v < 0.12);
    if (edge < 0 || edge > Math.max(5, Math.min(12, thick * 0.2))) return true;
    const haze = share.slice(edge + 1, edge + 7).reduce((sum, v) => sum + v, 0) / 6;
    const rim = within(win, 3);
    let crumbs = 0; // pieces of a glow that the patch would leave behind
    for (let p = 0; p < total; p++) if (art[p] && !strong[p] && rim[p] && toInk[p] <= edge + 1) crumbs++;
    if (haze > 0.18 || crumbs > ink * 0.025) return true;

    const fill = smooth(px, known, w, h);
    squares.forEach((s) => {
      const off = s.own.map((p) => light(px, p * 4) - (fill[p * 3] * 77 + fill[p * 3 + 1] * 150 + fill[p * 3 + 2] * 29) / 256);
      s.off = off.reduce((sum, v) => sum + v, 0) / off.length;
      s.rough = Math.sqrt(off.reduce((sum, v) => sum + (v - s.off) ** 2, 0) / off.length);
    });
    const glow = glowOf(squares, reach);
    const near = squares.filter(({ far }) => far > edge + 0.6 && far <= edge + gap + 1);
    if (near.length < 12) return false; // nothing can be seen between the letters
    const part = (test) => near.filter(test).length / near.length;
    const [seen, plain] = [SEEN, PLAIN].map((v) => part((s) => Math.abs(s.off - glow[s.far | 0]) > v));
    const { ends, first } = endsAt(art, toLetter, clamp(thick * 0.3, 6, 24), w, h);
    return seen + plain > 0.57 // stains, soft shading
      || (seen > 0.2 && (haze > 0.1 || part((s) => s.rough > 8.5) > 0.25)) // hatching, fine patterns
      || (first < 2.4 && ends * plain > 0.58); // faint lines that would be cut off
  }

  /* ---------- What the letters look like ---------- */

  const HIGH = /[\p{Lu}\p{N}bdfhklt!?'"\u2018-\u201F]/u; // signs as high as capitals
  const DEEP = /[gjpqy]/; // signs that reach below their line

  /** Which part of the size of a font the ink of a line is high, or a column wide. */
  function shareOf(text) {
    if (/[\u3400-\u9FFF]/.test(text)) return 0.92;
    if (/[\u3041-\u30FF\uAC00-\uD7AF]/.test(text)) return 0.87;
    if (MP.words.ARABIC.test(text)) return 0.98;
    return /\p{L}|\p{N}/u.test(text) ? (HIGH.test(text) ? 0.71 : 0.52) + (DEEP.test(text) ? 0.21 : 0) : 0.9;
  }

  /**
   * The size of the lettering, as the size of a font: from how high its ink is in most of its
   * lines. Lines often stand so close that one reaches into the next, so each mark counts for
   * the line that its middle lies in.
   */
  function sizeOf({ w, h, lines, thick }, letters) {
    const main = lines.filter((l) => !l.ruby);
    const across = (l, x, y) => { const [u, v, c, n] = [x - l.cx, y - l.cy, Math.cos(l.a), Math.sin(l.a)]; return l.tall ? [u * c + v * n, (v * c - u * n) / l.h] : [v * c - u * n, (u * c + v * n) / l.w]; };
    const ids = new Int32Array(w * h);
    const home = label(letters, w, h, ids).map((m) => {
      const [x, y] = [(m.x0 + m.x1) / 2, (m.y0 + m.y1) / 2];
      const [best] = main.map((l) => { const [off, along] = across(l, x, y); return { l, off: Math.abs(off) / l.thick, along: Math.abs(along) }; }).filter((q) => q.off < 0.6 && q.along < 0.56).sort((i, j) => i.off - j.off);
      return best ? best.l : null;
    });
    const ink = new Map(main.map((l) => [l, []]));
    ids.forEach((id, p) => { if (id && home[id - 1]) ink.get(home[id - 1]).push(across(home[id - 1], p % w, (p / w) | 0)[0]); });
    const sizes = main.map((l) => {
      const list = ink.get(l);
      const text = l.text || '';
      return { size: list.length > 9 ? (middle(list, 0.998) - middle(list, 0.002) + 1) / shareOf(text) : l.thick * 0.85, weight: text.replace(/[^\p{L}\p{N}]/gu, '').length + 0.1 };
    }).sort((i, j) => i.size - j.size);
    const half = sizes.reduce((n, q) => n + q.weight, 0) / 2;
    let sum = 0;
    const found = sizes.find((q) => { sum += q.weight; return sum >= half; });
    return clamp(found ? found.size : thick * 0.85, thick * 0.45, thick * 1.1);
  }

  /** The middle colour of some pixels, as #rrggbb. Empty when there are too few. */
  function colourOf(px, at) {
    if (at.length < 6) return '';
    const some = at.filter((_, i) => i % Math.ceil(at.length / 4000) === 0);
    return `#${[0, 1, 2].map((i) => Math.round(middle(some.map((p) => px[p * 4 + i]))).toString(16).padStart(2, '0')).join('')}`;
  }

  /** The colour of the letters and of the ground right beside them. */
  function coloursOf({ px }, { d, trace, letters, toLetter, toArt }) {
    const deep = middle(d.filter((_, p) => letters[p]), 0.6); // edges are softer than the middle of a stroke
    const [ink, paper] = [[], []];
    for (let p = 0; p < letters.length; p++) if (letters[p] ? d[p] >= deep : toLetter[p] > 2 && toLetter[p] < 9 && toArt[p] > 2 && d[p] < trace) (letters[p] ? ink : paper).push(p);
    return { ink: colourOf(px, ink), paper: colourOf(px, paper) };
  }

  /**
   * The place of leaning letters: a rectangle that leans with them, in page pixels, and stays within
   * their upright box. In a box that was made larger by hand (`roomy`) it is as large as that allows.
   */
  function leaning({ x0, y0, w, lines }, letters, angle, box, roomy) {
    const [c, n] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)];
    let [l, t, r, b] = [FAR, FAR, -FAR, -FAR];
    const add = (x, y) => { const [u, v] = [x * c + y * n, y * c - x * n]; l = Math.min(l, u); r = Math.max(r, u); t = Math.min(t, v); b = Math.max(b, v); };
    if (letters) letters.forEach((on, p) => { if (on) add((p % w) + 0.5, ((p / w) | 0) + 0.5); });
    else lines.forEach((q) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([i, j]) => { const [u, v] = [(i * q.w) / 2, (j * q.h) / 2]; add(q.cx + u * Math.cos(q.a) - v * Math.sin(q.a), q.cy + u * Math.sin(q.a) + v * Math.cos(q.a)); }));
    const [u, v, W, H] = [(l + r) / 2, (t + b) / 2, r - l + PAD * 2, b - t + PAD * 2];
    if (roomy) {
      const [C, N] = [Math.abs(c), Math.abs(n)];
      const same = Math.min(box.w / (W * C + H * N), box.h / (W * N + H * C)); // the same shape, larger
      const [bw, bh] = [(box.w * C - box.h * N) / (C * C - N * N), (box.h * C - box.w * N) / (C * C - N * N)]; // or one that touches all four sides
      const [rw, rh] = bw > W * 0.6 && bh > H * 0.6 && bw * bh > W * H * same * same ? [bw, bh] : [W * same, H * same];
      return { x: box.x + (box.w - rw) / 2, y: box.y + (box.h - rh) / 2, w: rw, h: rh };
    }
    const [cx, cy] = [u * c - v * n + x0, u * n + v * c + y0];
    // None of its corners may lie outside of the upright box.
    const k = Math.min(1, ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].flatMap(([i, j]) => {
      const [dx, dy] = [(i * W * c - j * H * n) / 2, (i * W * n + j * H * c) / 2];
      return [(dx > 0 ? box.x + box.w - cx : cx - box.x) / Math.abs(dx), (dy > 0 ? box.y + box.h - cy : cy - box.y) / Math.abs(dy)];
    }));
    return { x: cx - (W * k) / 2, y: cy - (H * k) / 2, w: W * k, h: H * k };
  }

  /** The drawing that reaches into a box, like the outline of a narrow bubble: for every pixel of the box whether it is `open`, far enough from that. Null when there is none. */
  function wallsOf({ x0, y0, w, h, thick }, { art, dots }, box) {
    const ids = new Int32Array(w * h);
    const least = Math.max(4, thick * (dots < DOTS ? 0.12 : 0.35)); // specks and the dots of screen tone are no obstacle
    const marks = label(art, w, h, ids).map((m) => Math.max(m.x1 - m.x0, m.y1 - m.y0) + 1 > least);
    const mask = new Uint8Array(box.w * box.h);
    let any = false;
    for (let y = 0; y < box.h; y++) for (let x = 0; x < box.w; x++) { const id = ids[(y + box.y - y0) * w + x + box.x - x0]; if (id && marks[id - 1]) { mask[y * box.w + x] = 1; any = true; } }
    return any ? { x: box.x, y: box.y, w: box.w, h: box.h, open: Uint8Array.from(away(mask, box.w, box.h), (v) => (v > AWAY ? 1 : 0)) } : null;
  }

  /* ---------- Boxes ---------- */

  const linesOf = (b) => b.lines.map(line);

  function look(sheet, b) {
    const lines = linesOf(b);
    const win = cut(sheet, lines, habit(lines).thick);
    return { win, is: separate(win) };
  }

  /**
   * For a box that is erased against the advice: here the letters have to go, whatever that
   * does to the drawing. All marks in the lines count as letters, only the dots of screen
   * tone do not. Where much is left that is as thick as they are, it is grown together with
   * the drawing: then its thick strokes go, what they enclose, and what is loose without them.
   */
  function insist(win, is) {
    const { w, h, thick } = win;
    const total = w * h;
    const inside = within(win, Math.max(2, thick * 0.08));
    const ink = Uint8Array.from(is.letters, (v, p) => (v || is.art[p] ? 1 : 0));
    const letters = Uint8Array.from(is.letters);
    const takeLoose = () => {
      const { labels, list } = marksOf(ink.map((v, p) => (v && !letters[p] ? 1 : 0)), inside, inside, win);
      for (let p = 0; p < total; p++) if (labels[p]) { const m = list[labels[p] - 1]; if (m.inside >= m.area * 0.85 && (is.dots < DOTS || m.long > thick * 0.3)) letters[p] = 1; }
    };
    takeLoose();
    win.lines.forEach((l) => {
      const own = within({ w, h, lines: [l] }, 0);
      let [mine, all] = [0, 0];
      for (let p = 0; p < total; p++) if (own[p] && ink[p]) { all++; mine += letters[p]; }
      if (!all || mine > all * 0.7) return;
      const depth = away(ink.map((v) => 1 - v), w, h);
      const most = middle(depth.filter((v, p) => v && own[p] && !letters[p]), 0.9);
      const some = mine > all * 0.25; // enough letters to know how thick they are
      if (some && (most < is.stroke * 0.3 || most > is.stroke * 1.2)) return;
      const deep = Math.max(1.5, Math.min(most * 0.6, some ? is.stroke * 0.3 : most));
      const thickOnes = away(depth.map((v, p) => (own[p] && v >= deep ? 1 : 0)), w, h);
      for (let p = 0; p < total; p++) if (own[p] && ink[p] && thickOnes[p] <= deep + 0.5) letters[p] = 1;
      const areas = new Int32Array(total);
      const lands = label(letters.map((v) => 1 - v), w, h, areas);
      const out = new Set();
      for (let p = 0; p < total; p++) if (areas[p] && !own[p]) out.add(areas[p]);
      for (let p = 0; p < total; p++) if (areas[p] && !out.has(areas[p]) && lands[areas[p] - 1].area < thick * thick) letters[p] = 1;
      takeLoose();
    });
    const art = ink.map((v, p) => (v && !letters[p] ? 1 : 0));
    return { ...is, letters, art, toLetter: away(letters, w, h), toArt: away(art, w, h) };
  }

  /** For every pixel how far it is, in the even area it belongs to, from the middle of that area to its edge. On a line it is 0. */
  function evenAreas({ px, w, h }) {
    const even = Uint8Array.from({ length: w * h }, (_, p) => {
      const x = p % w;
      const y = (p / w) | 0;
      if (x < 2 || y < 2 || x > w - 3 || y > h - 3) return 0;
      return [-2, 2, -2 * w, 2 * w].every((by) => [0, 1, 2].every((i) => Math.abs(px[(p + by) * 4 + i] - px[p * 4 + i]) < 14)) ? 1 : 0;
    });
    const depth = away(even.map((v) => 1 - v), w, h);
    const ids = new Int32Array(w * h);
    const deep = label(even, w, h, ids).map(() => 0);
    ids.forEach((id, p) => { if (id) deep[id - 1] = Math.max(deep[id - 1], depth[p]); });
    return Float32Array.from(ids, (id) => (id ? deep[id - 1] : 0));
  }

  /** The bounds of a mask in page pixels, with some room around it. Null when it is empty. */
  function tight({ x0, y0, w, h }, mask, sheet) {
    const [l, t, r, b] = spanOf(mask, w, h);
    if (r < 0) return null;
    const x = Math.max(0, x0 + l - PAD);
    const y = Math.max(0, y0 + t - PAD);
    return { x, y, w: Math.min(sheet.w, x0 + r + 1 + PAD) - x, h: Math.min(sheet.h, y0 + b + 1 + PAD) - y };
  }

  /** The box around the letters. When they are not safe to tell from the drawing, the lines have a say in it. */
  function placeOf(win, mask, sheet, safe) {
    const own = tight(win, mask, sheet);
    if (safe && own) return own;
    const b = bounds(win.lines);
    const more = own ? win.thick * 0.15 : 0;
    const [x0, y0, x1, y1] = [b.x0 + win.x0, b.y0 + win.y0, b.x1 + win.x0, b.y1 + win.y0];
    const x = Math.max(0, Math.floor(own ? clamp(own.x, x0 - more, x0) : x0));
    const y = Math.max(0, Math.floor(own ? clamp(own.y, y0 - more, y0) : y0));
    return { x, y, w: Math.min(sheet.w, Math.ceil(own ? clamp(own.x + own.w, x1, x1 + more) : x1)) - x, h: Math.min(sheet.h, Math.ceil(own ? clamp(own.y + own.h, y1, y1 + more) : y1)) - y };
  }

  /** Edges that the visitor has set (`b.own`) stay where they are, as long as they do not cut into the letters. */
  function held({ own }, place) {
    if (!own) return place;
    const [x, y] = [Math.min(own.x, place.x), Math.min(own.y, place.y)];
    return { x, y, w: Math.max(own.x + own.w, place.x + place.w) - x, h: Math.max(own.y + own.h, place.y + place.h) - y };
  }

  /** All that was found out about a box: its place, its ground, and what the letters look like, for the translation. */
  function note(sheet, b, win, is, found) {
    const { safe } = found;
    const text = held(b, found.text);
    let walls = null;
    if (safe) {
      const wide = b.own ? cut(sheet, linesOf(b), win.thick, text) : win; // a larger box may reach out of the window
      const all = b.own ? separate(wide) : is;
      walls = all && wallsOf(wide, all, text);
    }
    return {
      ...found, ...coloursOf(win, is), text, size: safe ? sizeOf(win, is.letters) : win.thick * 0.85, hollow: is.hollow,
      lean: b.angle ? leaning(win, safe ? is.letters : null, b.angle, text, !!b.own) : null, walls,
    };
  }

  /* ---------- Smaller copies of large pages ---------- */

  const times = ({ x, y, w, h }, k) => ({ x: x * k, y: y * k, w: w * k, h: h * k });

  /** A box as it lies on a smaller copy of the page. */
  const reduced = (b, k) => ({ ...b, text: times(b.text, k), own: b.own && times(b.own, k), lines: b.lines.map((l) => ({ ...l, cx: l.cx * k, cy: l.cy * k, w: l.w * k, h: l.h * k })) });

  /** What was found out on a smaller copy, in pixels of the page. */
  function onPage({ text, lean, size, ...is }, { k, page }) {
    const [x, y] = [Math.floor(text.x / k + EDGE), Math.floor(text.y / k + EDGE)];
    const [r, b] = [Math.min(page.w, Math.ceil((text.x + text.w) / k - EDGE)), Math.min(page.h, Math.ceil((text.y + text.h) / k - EDGE))];
    return { ...is, text: { x, y, w: r - x, h: b - y }, lean: lean && times(lean, 1 / k), size: size / k };
  }

  /** The pixels of the page itself that a window on its smaller copy shows. */
  function sameOn(whole, { x0, y0, w, h }, k) {
    const [x, y] = [Math.floor(x0 / k), Math.floor(y0 / k)];
    const [W, H] = [Math.min(whole.w, Math.ceil((x0 + w) / k)) - x, Math.min(whole.h, Math.ceil((y0 + h) / k)) - y];
    return { x, y, w: W, h: H, px: whole.ctx.getImageData(x, y, W, H).data };
  }

  /**
   * Whether the smaller copy of a page does not tell enough about what is around the letters. Fine screen tone and
   * hatching look like plain grey there, and thin lines fade. Both are compared in small squares: a few of them
   * that have lost much of their contrast are enough, and so is much drawing, even if the copy shows it.
   */
  function hides(win, { toLetter }, k, whole) {
    const { x0, y0, w, h, px } = win;
    const full = sameOn(whole, win, k);
    const wide = Math.ceil(w / PIECE);
    const list = Array.from({ length: wide * Math.ceil(h / PIECE) }, () => [0, 0, 0, 0, 0]); // pixels, then sum and sum of squares, for the page and for its copy
    for (let Y = 0; Y < full.h; Y++) {
      const y = Math.floor((full.y + Y + 0.5) * k) - y0;
      if (y < 0 || y >= h) continue;
      for (let X = 0; X < full.w; X++) {
        const x = Math.floor((full.x + X + 0.5) * k) - x0;
        const p = y * w + x;
        if (x < 0 || x >= w || toLetter[p] <= 3 || toLetter[p] > AROUND) continue;
        const sum = list[((y / PIECE) | 0) * wide + ((x / PIECE) | 0)];
        const [one, two] = [light(full.px, (Y * full.w + X) * 4), light(px, p * 4)];
        sum[0]++;
        sum[1] += one;
        sum[2] += one * one;
        sum[3] += two;
        sum[4] += two * two;
      }
    }
    const contrast = (n, sum, squares) => Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2));
    const told = list.filter(([n]) => n >= (PIECE * PIECE) / (k * k) / 3).map(([n, a, b, c, d]) => [contrast(n, a, b), contrast(n, c, d)]);
    const drawn = told.filter(([page]) => page > GRAIN);
    return drawn.length > told.length * 0.25 || drawn.filter(([page, copy]) => copy < page * 0.7).length > told.length * 0.02;
  }

  /**
   * A patch that was made on a smaller copy, for the page itself. Its colours and edges are soft, so
   * they can be enlarged. What the copy did not show, the finest grain, comes from bare places of the page.
   */
  function enlarge(win, { cover, tint, art, spots }, k, whole, box) {
    const { x0, y0, w, h, px } = win;
    const ground = new Float32Array(w * h * 3);
    for (let p = 0; p < w * h; p++) for (let i = 0; i < 3; i++) ground[p * 3 + i] = tint(p, i);
    const full = sameOn(whole, win, k);
    /** Where a pixel of the page lies on the copy: the four pixels around it, and how much each of them counts. */
    const near = (X, Y) => {
      const [u, v] = [clamp((X + 0.5) * k - 0.5 - x0, 0, w - 1), clamp((Y + 0.5) * k - 0.5 - y0, 0, h - 1)];
      const [l, t] = [u | 0, v | 0];
      const [a, b] = [u - l, v - t];
      const [r, d] = [l < w - 1 ? 1 : 0, t < h - 1 ? w : 0];
      const p = t * w + l;
      return { p, r, d, lt: (1 - a) * (1 - b), rt: a * (1 - b), ld: (1 - a) * b, rd: a * b, mid: p + (a >= 0.5 ? r : 0) + (b >= 0.5 ? d : 0) };
    };
    const mix = (list, { p, r, d, lt, rt, ld, rd }, n, i) => list[p * n + i] * lt + list[(p + r) * n + i] * rt + list[(p + d) * n + i] * ld + list[(p + r + d) * n + i] * rd;
    // Some squares of bare paper: what the page has there and the copy has not.
    const S = Math.max(2, Math.floor(T / k) - 1);
    const roll = dice();
    let grain = !spots ? [] : Array.from({ length: Math.min(48, spots.length) }, () => {
      const [x, y] = spots[roll(spots.length)].map((v, i) => Math.ceil((v + [x0, y0][i]) / k));
      return Float32Array.from({ length: S * S * 3 }, (_, j) => { const [X, Y, i] = [x + (((j / 3) | 0) % S), y + ((j / 3 / S) | 0), j % 3]; return full.px[((Y - full.y) * full.w + X - full.x) * 4 + i] - mix(px, near(X, Y), 4, i); });
    });
    if (grain.length && middle(grain.flatMap((g) => Array.from(g.filter((_, j) => j % 7 === 0), Math.abs)), 0.6) < 0.8) grain = [];
    const tiles = new Map();
    const out = new ImageData(box.w, box.h);
    for (let y = 0; y < box.h; y++) {
      for (let x = 0; x < box.w; x++) {
        const at = near(box.x + x, box.y + y);
        const a = mix(cover, at, 1, 0);
        if (a < 0.004 || art[at.mid]) continue;
        const key = ((y / S) | 0) * box.w + ((x / S) | 0);
        if (grain.length && !tiles.has(key)) tiles.set(key, grain[roll(grain.length)]);
        const own = grain.length ? tiles.get(key) : null;
        const q = (y * box.w + x) * 4;
        for (let i = 0; i < 3; i++) out.data[q + i] = mix(ground, at, 3, i) + (own ? own[((y % S) * S + (x % S)) * 3 + i] : 0);
        out.data[q + 3] = Math.round(a * 255);
      }
    }
    return out;
  }

  MP.heal = {
    sheet: sheetOf,

    /**
     * Looks at a box before anything is changed. Answers with the tight place of its letters (`text`), what lies
     * behind them (`ground`), whether they can go without a trace (`safe`), what they look like, and the size `k`
     * of the sheet that told all this. With `whole`, the page itself, the sheet is a smaller copy of it: then the
     * answer is null when the page has to be looked at instead. In a `hurry` nothing is tried that takes long:
     * lettering that would need it counts as not safe for the time being (`rushed`).
     */
    study(sheet, box, whole, hurry) {
      const { k } = sheet;
      const b = k < 1 ? reduced(box, k) : box;
      const { win, is } = look(sheet, b);
      if (!is) return whole ? null : { ground: '', safe: false, text: box.own || box.text, k }; // no letters stand out here
      const told = (found) => { const all = note(sheet, b, win, is, found); return { ...(k < 1 ? onPage(all, sheet) : all), k }; };
      const plain = is.dots < DOTS && (is.air >= AIR || (is.ends < 2 && is.marks < 4));
      if (plain) {
        const clear = is.merged < 0.1 && is.stuck < 0.01 && is.rubs < 0.15 && is.own > 0.85 && is.split < 0.08 && is.even > 0.35 && !(is.crossing > 0.02 && is.first < 3);
        // Lines that end at the letters went on below them. That is no loss where a glow had cut
        // them before, or where only few of them come close and none was mixed up with a letter.
        const glow = is.first > 2.4 && is.unsure < 0.01 && is.own > 0.95;
        const few = is.merged < 0.015 ? is.ends < 2 || (is.ends < 4 && is.rubs < 0.03 && is.unsure < 0.01 && is.own > 0.9) : !is.ends;
        const good = clear && (glow || few);
        const safe = good && !(whole && hides(win, is, k, whole)) && !spoils(win, is);
        if (whole && !safe && !hurry) return null;
        return told({ text: placeOf(win, is.letters, sheet, safe), ground: safe || !good ? 'plain' : 'art', safe, rushed: !!whole && !safe });
      }
      if (hurry) return told({ text: placeOf(win, is.letters, sheet, false), ground: 'art', safe: false, rushed: true });
      if (whole) return null;
      const mask = holeOf(win, is);
      const made = is.own > 0.4 && is.merged < 0.02 && weave(win, mask, is.art);
      const safe = !!made && made.miss < 0.5 && made.alien < 0.2 && is.even > 0.35 && !made.lost && made.bad < 0.015;
      return told({ text: placeOf(win, safe ? mask : is.letters, sheet, safe), ground: safe ? 'tone' : 'art', safe });
    },

    /**
     * How far lettering may reach to the left and to the right of the middle of a frame inside
     * the box, without running into the drawing: a pair of places for each of some strips from
     * top to bottom. Null when nothing is in the way.
     */
    free({ text, walls, k = 1 }, { x, y, w, h, rotation }) {
      if (!walls) return null;
      const [c, n] = [Math.cos((rotation * Math.PI) / 180), Math.sin((rotation * Math.PI) / 180)];
      const [cx, cy] = [x + w / 2 - text.x, y + h / 2 - text.y];
      const [ox, oy] = [text.x * k - walls.x, text.y * k - walls.y]; // on a smaller copy a box does not begin at a whole pixel
      const open = (u, v) => { const [i, j] = [Math.floor((cx + u * c - v * n) * k + ox), Math.floor((cy + u * n + v * c) * k + oy)]; return i < 0 || j < 0 || i >= walls.w || j >= walls.h || walls.open[j * walls.w + i] === 1; };
      const count = clamp(Math.round(h / 5), 4, 48);
      const strips = Array.from({ length: count }, () => [0, w]);
      const step = 1 / k;
      for (let v = step / 2; v < h; v += step) {
        const strip = strips[Math.min(count - 1, Math.floor((v / h) * count))];
        for (const side of [-1, 1]) {
          let u = 0;
          while (u < w / 2 && open(u * side, v - h / 2)) u += step;
          if (side < 0) strip[0] = Math.max(strip[0], w / 2 - u); else strip[1] = Math.min(strip[1], w / 2 + u);
        }
      }
      return strips.some(([l, r]) => l > 0.5 || r < w - 0.5) ? strips.map((s) => s.map(Math.round)) : null;
    },

    /**
     * Paints the patch of a box: a see-through canvas as large as the box. The sheet is the one that the box
     * was judged on. If that is a smaller copy, `whole` is the page itself. Null when there is nothing to go by.
     */
    patch(sheet, b, whole) {
      const { k } = sheet;
      const { text: box, ...on } = k < 1 ? reduced(b, k) : b;
      const { win, is: found } = look(sheet, on);
      if (!found) return null;
      const is = b.safe ? found : insist(win, found);
      const { w, h, px, x0, y0 } = win;
      const { letters, toLetter, toArt } = is;
      const paint = (data, x, y) => { const c = MP.canvas(b.text.w, b.text.h); c.getContext('2d').putImageData(data, x, y); return c; };
      const out = new ImageData(w, h);
      const rimOf = (x, y) => Math.min(x + x0 - box.x, y + y0 - box.y, box.x + box.w - 1 - x - x0, box.y + box.h - 1 - y - y0) + 1; // steps to the edge of the box
      const mask = holeOf(win, is);
      const made = b.ground !== 'plain' && (b.safe || is.dots >= DOTS) && (weave(win, mask, is.art) || weave(win, mask, is.art, true));
      if (made) {
        for (let p = 0; p < w * h; p++) if (mask[p] && made.from[p] >= 0 && rimOf(p % w, (p / w) | 0) >= 1) { for (let i = 0; i < 3; i++) out.data[p * 4 + i] = px[made.from[p] * 4 + i]; out.data[p * 4 + 3] = 255; }
        return paint(out, x0 - box.x, y0 - box.y);
      }
      // Against the advice, any even area will do that is wider than the strokes nearby.
      const even = !b.safe && evenAreas(win);
      const { known, n } = bareGround(win, is, even ? null : landOf(win, is), even);
      if (!n) return null; // nothing to go by
      const fill = smooth(px, known, w, h);
      const spots = bareOf(win, known);
      const grain = grainOf(win, known, spots);
      const tint = (p, i) => fill[p * 3 + i] + (grain ? grain(p % w, (p / w) | 0, i) : 0);
      const cover = new Float32Array(w * h); // how much of each pixel goes
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          const rim = rimOf(x, y);
          if (rim < 1 || is.art[p]) continue;
          // Letters go whole. The ground between them is only evened out, softly towards the edge and the drawing.
          const a = letters[p] || toLetter[p] <= 1.5 ? 1 : clamp(rim / 4, 0, 1) * clamp((toArt[p] - 1) / 3, 0, 1) * clamp((SHADE + 3 - toLetter[p]) / 3, 0, 1);
          if (a && (grain || toLetter[p] <= 6 || [0, 1, 2].some((i) => Math.abs(px[p * 4 + i] - fill[p * 3 + i]) >= 1.5))) cover[p] = a;
        }
      }
      if (k < 1) return paint(enlarge(win, { cover, tint, art: is.art, spots }, k, whole, b.text), 0, 0);
      for (let p = 0; p < w * h; p++) if (cover[p]) { for (let i = 0; i < 3; i++) out.data[p * 4 + i] = tint(p, i); out.data[p * 4 + 3] = Math.round(cover[p] * 255); }
      return paint(out, x0 - box.x, y0 - box.y);
    },
  };
});
