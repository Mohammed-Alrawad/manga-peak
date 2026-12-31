/*
 * detect.js: turns a page into text boxes. js/heal.js then draws each of them tightly around
 * its letters, and takes these off the page.
 *
 * Two sources are joined, so that nothing on the page is passed over:
 *   1. lines found by the trained finder of js/reader.js, wherever they are:
 *      bubbles, narration, handwriting, sounds drawn over the art;
 *   2. plain closed areas with small marks inside, found by the image analysis
 *      below. It also works alone when the trained finder cannot be loaded.
 *
 * Line: { cx, cy, w, h, a, tall, thick, x0, y0, x1, y1, ruby }, a rectangle turned
 * by `a` radians, its upright bounds, and whether it is a small reading aid.
 *
 * Box: { id, kind, x, y, w, h, text, lines, tall, thick, angle, color, closed, guess,
 * hand }. `kind` is 'say' (speech bubble), 'note' (narration in a frame), 'text' (anywhere
 * else) or 'fx' (a drawn sound). `text` is the place of the original lettering, which is
 * also the place of the translation. x, y, w, h is the bubble or the frame around it, and
 * `hand` the rectangle drawn by the visitor, if any, all in page pixels. `closed` texts
 * stand on plain paper with lines around it, as in two bubbles that have grown together.
 *
 * This runs in the background worker of js/bench.js, so it uses nothing of the page.
 */
window.MP.part(function (MP) {
  'use strict';

  const { clamp } = MP;
  const WIDTH = 1100; // width used for the analysis, in pixels
  const INK = '#111217';
  const PAPER = '#ffffff';

  /** The pixels of a page at another size. `sheet` is made by MP.heal.sheet, W and H are the size of the page. */
  function pixelsOf({ ctx, k }, W, H, w, h) {
    const small = MP.canvas(w, h).getContext('2d', { willReadFrequently: true });
    small.drawImage(ctx.canvas, 0, 0, W * k, H * k, 0, 0, w, h);
    return small.getImageData(0, 0, w, h).data;
  }

  /* ---------- Plain areas of the page ---------- */

  /** Labels connected pixels where mask[i] === 1. Returns [{ id, area, x0, y0, x1, y1 }]. */
  function label(mask, w, h, labels) {
    const stack = new Int32Array(w * h);
    const out = [];
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || labels[s]) continue;
      const id = out.length + 1;
      const box = { id, area: 0, x0: w, y0: h, x1: 0, y1: 0 };
      let top = 0;
      stack[top++] = s;
      labels[s] = id;
      while (top) {
        const p = stack[--top];
        const x = p % w;
        const y = (p / w) | 0;
        box.area++;
        if (x < box.x0) box.x0 = x;
        if (x > box.x1) box.x1 = x;
        if (y < box.y0) box.y0 = y;
        if (y > box.y1) box.y1 = y;
        if (x && mask[p - 1] && !labels[p - 1]) { labels[p - 1] = id; stack[top++] = p - 1; }
        if (x < w - 1 && mask[p + 1] && !labels[p + 1]) { labels[p + 1] = id; stack[top++] = p + 1; }
        if (y && mask[p - w] && !labels[p - w]) { labels[p - w] = id; stack[top++] = p - w; }
        if (y < h - 1 && mask[p + w] && !labels[p + w]) { labels[p + w] = id; stack[top++] = p + w; }
      }
      out.push(box);
    }
    return out;
  }

  /** Brightness and the plain light and dark areas of a page, at working size (`k` = working / page pixels). */
  function survey(source, W, H) {
    const k = Math.min(1, WIDTH / W, Math.sqrt(6e6 / (W * H)));
    const w = Math.round(W * k);
    const h = Math.round(H * k);
    const px = pixelsOf(source, W, H, w, h);
    const total = w * h;
    const tone = new Uint8Array(total);
    const light = new Uint8Array(total);
    const dark = new Uint8Array(total);
    for (let i = 0, p = 0; p < total; i += 4, p++) {
      const lo = Math.min(px[i], px[i + 1], px[i + 2]);
      const hi = Math.max(px[i], px[i + 1], px[i + 2]);
      tone[p] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
      light[p] = lo > 214 && hi - lo < 34 ? 1 : 0;
      dark[p] = hi < 96 ? 1 : 0;
    }
    const sheet = Math.min(total, w * w * 1.45); // a long strip counts as several pages
    const layers = [light, dark].map((mask, night) => {
      const labels = new Int32Array(total);
      const most = sheet * (night ? 0.08 : 0.17);
      const areas = label(mask, w, h, labels);
      areas.forEach((a) => {
        const edge = a.x0 < 2 || a.y0 < 2 || a.x1 > w - 3 || a.y1 > h - 3;
        Object.assign(a, { night: !!night, labels, closed: !edge && (a.x1 - a.x0) * (a.y1 - a.y0) < most });
      });
      return { labels, areas };
    });
    return { k, w, h, px, tone, layers, sheet };
  }

  /** Parts of a window that do not belong to its plain area: lettering, outlines, drawings. */
  function marksIn(s, area, win) {
    const bw = win.x1 - win.x0 + 1;
    const bh = win.y1 - win.y0 + 1;
    const other = new Uint8Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) other[y * bw + x] = area.labels[(y + win.y0) * s.w + x + win.x0] === area.id ? 0 : 1;
    const labels = new Int32Array(bw * bh);
    const all = label(other, bw, bh, labels);
    all.forEach((m) => { m.inner = m.x0 > 0 && m.y0 > 0 && m.x1 < bw - 1 && m.y1 < bh - 1; m.peak = area.night ? 0 : 255; });
    for (let i = 0; i < labels.length; i++) {
      if (!labels[i]) continue;
      const m = all[labels[i] - 1];
      const v = s.tone[(((i / bw) | 0) + win.y0) * s.w + (i % bw) + win.x0];
      if (area.night ? v > m.peak : v < m.peak) m.peak = v;
    }
    // Lettering is strongly contrasted. Screen tone and shading are not.
    all.forEach((m) => { m.ink = m.area > 3 && (area.night ? m.peak > 190 : m.peak < 110); });
    return { bw, bh, labels, all };
  }

  /** Clips page bounds to a window in working pixels, inside an area if one is given. */
  function windowOf(s, b, pad, area) {
    const lim = area && area.closed ? area : { x0: 0, y0: 0, x1: s.w - 1, y1: s.h - 1 };
    return {
      x0: clamp(Math.floor((b.x0 - pad) * s.k), lim.x0, lim.x1), y0: clamp(Math.floor((b.y0 - pad) * s.k), lim.y0, lim.y1),
      x1: clamp(Math.ceil((b.x1 + pad) * s.k), lim.x0, lim.x1), y1: clamp(Math.ceil((b.y1 + pad) * s.k), lim.y0, lim.y1),
    };
  }

  /* ---------- Lines ---------- */

  const wide = (b) => b.x1 - b.x0;
  const high = (b) => b.y1 - b.y0;
  const shareX = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const shareY = (a, b) => Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const gapX = (a, b) => Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1); // negative when they overlap
  const gapY = (a, b) => Math.max(a.y0, b.y0) - Math.min(a.y1, b.y1);
  const bounds = (list) => ({ x0: Math.min(...list.map((l) => l.x0)), y0: Math.min(...list.map((l) => l.y0)), x1: Math.max(...list.map((l) => l.x1)), y1: Math.max(...list.map((l) => l.y1)) });

  /** Completes a turned rectangle to a line. */
  function line({ cx, cy, w, h, a = 0, ...rest }) {
    const c = Math.abs(Math.cos(a));
    const s = Math.abs(Math.sin(a));
    const bw = (w * c + h * s) / 2;
    const bh = (w * s + h * c) / 2;
    return { ...rest, cx, cy, w, h, a, tall: h / w >= 1.5, thick: Math.min(w, h), x0: cx - bw, y0: cy - bh, x1: cx + bw, y1: cy + bh };
  }
  const upright = (b, rest) => line({ cx: (b.x0 + b.x1) / 2, cy: (b.y0 + b.y1) / 2, w: wide(b), h: high(b), ...rest });
  MP.lineOf = ({ x, y, w, h }) => upright({ x0: x, y0: y, x1: x + w, y1: y + h });

  /** Whether screen tone surrounds a line: many small dots of about the same size. Lettering over it often has a plain glow. */
  function onTone(s, area, l) {
    const { all } = marksIn(s, area, windowOf(s, l, l.thick * 0.5));
    const dots = all.filter((m) => m.inner && Math.max(wide(m), high(m)) + 1 < Math.max(4, l.thick * s.k * 0.2));
    return dots.length > 12 && dots.length > (Math.max(l.w, l.h) / l.thick + 1) * 9;
  }

  /** The plain area a line lies on, judged by the points just outside its rectangle. `near` keeps the area that most of them lie on, even if these are few. */
  function areaOf(s, l) {
    const c = Math.cos(l.a);
    const n = Math.sin(l.a);
    const hw = l.w / 2 + 1.5 / s.k;
    const hh = l.h / 2 + 1.5 / s.k;
    const votes = new Map();
    const POINTS = 64;
    for (let i = 0; i < POINTS; i++) {
      const t = (i / POINTS) * 4;
      const side = t | 0;
      const r = (t - side) * 2 - 1;
      const [u, v] = [[r * hw, -hh], [hw, r * hh], [-r * hw, hh], [-hw, -r * hh]][side];
      const x = Math.round((l.cx + u * c - v * n) * s.k);
      const y = Math.round((l.cy + u * n + v * c) * s.k);
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      s.layers.forEach(({ labels, areas }) => { const id = labels[y * s.w + x]; if (id) votes.set(areas[id - 1], (votes.get(areas[id - 1]) || 0) + 1); });
    }
    const [best, count] = [...votes].sort((a, b) => b[1] - a[1])[0] || [null, 0];
    l.near = best && !onTone(s, best, l) ? best : null;
    return count > POINTS * 0.5 ? l.near : null;
  }

  /** Finds the area of a line. The finder draws a letter that stands alone too small, so its ink tells how large it is. */
  function settleIn(s, l) {
    l.area = areaOf(s, l);
    const area = l.area || l.near;
    if (!area || l.a || !LONE.test(l.text || '')) return;
    const long = Math.max(l.w, l.h);
    const win = windowOf(s, l, long, area);
    const marks = marksIn(s, area, win).all.filter((m) => m.inner && m.ink)
      .map((m) => ({ x0: (m.x0 + win.x0) / s.k, y0: (m.y0 + win.y0) / s.k, x1: (m.x1 + win.x0 + 1) / s.k, y1: (m.y1 + win.y0 + 1) / s.k }))
      .filter((m) => shareX(m, l) > 0 && shareY(m, l) > 0);
    if (!marks.length) return;
    const ink = bounds(marks);
    const size = Math.max(wide(ink), high(ink));
    if (size > long * 1.5) return; // it touches something else
    const pad = size * 0.35; // the finder's lines have a margin like this
    Object.assign(l, upright(bounds([l, { x0: ink.x0 - pad, y0: ink.y0 - pad, x1: ink.x1 + pad, y1: ink.y1 + pad }])));
    l.area = areaOf(s, l);
  }

  /** Where lines stand close, the points around one of them fall on the letters of the others. Such a line lies on the same area as they do. */
  function settleAreas(lines) {
    const home = (l) => lines.some((b) => b.area === l.near && together({ ...l, area: l.near }, b));
    for (let l = {}; l;) {
      l = lines.find((x) => !x.area && x.near && home(x));
      if (l) l.area = l.near;
    }
  }

  const LONE = /^[\p{Script=Latin}1|]$/u; // a letter alone on its line
  const countOf = (l) => (l.text || '').replace(/[^\p{L}\p{N}]/gu, '').length;
  // Single signs that any reader sees in drawings.
  const STRAY = /^[\p{Script=Latin}\p{N}しくへつのノ一二三十川口ロ日目品〇○|]$/u;

  /** Whether two lines belong to the same piece of writing. */
  function together(a, b) {
    if (a.ruby || b.ruby) return a.ruby === b || b.ruby === a;
    // "I" alone on its line is narrow, but as high as the rows around it.
    const size = (l, o) => (!o.tall && LONE.test(l.text || '') ? Math.max(l.w, l.h) : l.thick);
    const [m, n] = [size(a, b), size(b, a)];
    const big = Math.max(m, n);
    const small = Math.min(m, n);
    const slim = m < n ? a : b;
    const marks = [a, b].some((l) => l.text && !countOf(l)); // a line of dots is thin
    // One or two signs are often narrower than the rest of the writing. A doubtful one has to fit in all the better.
    const most = [a, b].some((l) => l.text && l.sure < 0.9 && STRAY.test(l.text.trim())) ? 1.25 : a.area && slim.text && countOf(slim) < 3 ? 1.9 : 1.55;
    if (Math.abs(a.a - b.a) > 0.22 || (big > small * most && !marks)) return false;
    if (a.area !== b.area) return a.tall && b.tall && gapX(a, b) < 0 && shareY(a, b) > 0.8 * Math.min(high(a), high(b)); // columns over art that touch
    // A title is larger than the text below it: such lines must be close to belong together.
    const reach = small * (big > small * 1.3 && !marks ? 0.4 : a.area ? 0.95 : 0.75);
    const beside = gapX(a, b) < reach && shareY(a, b) > 0.35 * Math.min(high(a), high(b));
    const below = gapY(a, b) < reach && shareX(a, b) > 0.45 * Math.min(wide(a), wide(b));
    return beside || below;
  }

  /** Small readings printed to the right of a column or above a row point to their big line. */
  function markRuby(lines) {
    const kana = (l) => !l.text || /^[\u3041-\u30FF\s]+$/.test(l.text);
    const han = (l) => !!l.text && /[\u3400-\u9FFF]/.test(l.text);
    lines.forEach((l) => {
      l.ruby = kana(l) && lines.find((b) => b !== l && b.area === l.area && l.thick < b.thick * (l.text && han(b) && b.tall && l.cx > b.cx ? 0.8 : 0.62) && (b.tall
        ? gapX(l, b) < b.thick * 0.3 && shareY(l, b) > high(l) * 0.7
        : gapY(l, b) < b.thick * 0.35 && shareX(l, b) > wide(l) * 0.7 && high(l) < b.thick * 0.75)) || null;
    });
    lines.forEach((l) => { if (l.ruby && l.ruby.ruby) l.ruby = null; });
  }

  /** Sorts items into sets; `same(a, b)` says which pairs belong together. */
  function cluster(items, same) {
    const home = items.map((_, i) => i);
    const root = (i) => { while (home[i] !== i) i = home[i]; return i; };
    items.forEach((a, i) => { for (let j = 0; j < i; j++) if (root(i) !== root(j) && same(a, items[j])) home[root(i)] = root(j); });
    const sets = new Map();
    items.forEach((a, i) => { const r = root(i); if (!sets.has(r)) sets.set(r, []); sets.get(r).push(a); });
    return [...sets.values()];
  }

  /** Typical thickness of a group, and whether it is written in columns. */
  function habit(lines) {
    const main = lines.filter((l) => !l.ruby);
    const list = (main.length ? main : lines).map((l) => [l.thick, Math.max(l.w, l.h)]).sort((a, b) => a[0] - b[0]);
    const half = list.reduce((n, l) => n + l[1], 0) / 2;
    let sum = 0;
    const [thick] = list.find((l) => { sum += l[1]; return sum >= half; });
    const way = main.reduce((n, l) => n + (Math.max(l.w, l.h) > l.thick * 1.3 ? (l.tall ? 1 : -1) * Math.max(l.w, l.h) : 0), 0);
    return { thick, tall: way > 0 };
  }

  /** Joins marks whose shadows on one axis touch: columns (axis x) or rows (axis y). */
  function strips(marks, [c0, c1], slack) {
    const out = [];
    [...marks].sort((a, b) => a[c0] - b[c0]).forEach((m) => {
      const last = out[out.length - 1];
      if (last && m[c0] <= last[c1] + slack) { last.items.push(m); last[c1] = Math.max(last[c1], m[c1]); } else out.push({ [c0]: m[c0], [c1]: m[c1], items: [m] });
    });
    return out.map((s) => ({ ...bounds(s.items), items: s.items }));
  }

  /** The page seen at an angle, so that leaning lines lie straight. `to` gives the bounds of a line in there, `back` makes a line of bounds. */
  function leaned(a) {
    const [c, n] = [Math.cos(a), Math.sin(a)];
    return {
      at: (x, y) => [x * c + y * n, y * c - x * n],
      to(l) {
        const flat = line({ cx: l.cx * c + l.cy * n, cy: l.cy * c - l.cx * n, w: l.w, h: l.h, a: l.a - a });
        return { x0: flat.x0, y0: flat.y0, x1: flat.x1, y1: flat.y1 };
      },
      back(b, rest) {
        const [u, v] = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
        return line({ cx: u * c - v * n, cy: u * n + v * c, w: wide(b), h: high(b), a, ...rest });
      },
    };
  }

  /**
   * Places where one more line would fit into a group: between two that stand far apart and, inside of
   * `rect`, above the first and below the last. The finder misses a row now and then.
   */
  function gaps(group, rect) {
    const main = group.filter((l) => !l.ruby);
    if (!main.length) return [];
    const { thick, tall } = habit(group);
    const lean = main.reduce((n, l) => n + l.a, 0) / main.length;
    if (Math.abs(lean) > 0.6 || main.some((l) => Math.abs(l.a - lean) > 0.12)) return [];
    const { to, back } = leaned(lean);
    const [c0, c1, a0, a1] = tall ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
    const rows = strips(main.map(to), [c0, c1], thick * -0.5);
    const mid = (r) => (r[c0] + r[c1]) / 2;
    const steps = rows.slice(1).map((r, i) => mid(r) - mid(rows[i])).sort((m, n) => m - n);
    const step = clamp(steps.length > 1 ? steps[(steps.length - 1) >> 1] : 0, thick * 0.8, thick * 1.2); // from one line to the next
    const out = [];
    const add = (at, by, near) => out.push(back({ [c0]: at - by / 2, [c1]: at + by / 2, [a0]: Math.min(...near.map((r) => r[a0])), [a1]: Math.max(...near.map((r) => r[a1])) }, { area: main[0].area || null, ruby: null, between: true }));
    rows.slice(1).forEach((r, i) => {
      const way = mid(r) - mid(rows[i]);
      const n = Math.round(way / step);
      for (let k = 1; k < n; k++) add(mid(rows[i]) + (way * k) / n, Math.min(thick, (way / n) * 1.15), [rows[i], r]);
    });
    if (rect) {
      const all = to(MP.lineOf(rect));
      const [first, last] = [rows[0], rows[rows.length - 1]];
      for (let at = mid(first) - step; at - step * 0.4 > all[c0]; at -= step) add(at, Math.min(thick, step * 1.15), [first]);
      for (let at = mid(last) + step; at + step * 0.4 < all[c1]; at += step) add(at, Math.min(thick, step * 1.15), [last]);
    }
    return out;
  }

  /** Whether the middle of a line lies in such a place. */
  const within = (l, place) => l.cx > place.x0 && l.cx < place.x1 && l.cy > place.y0 && l.cy < place.y1;

  /** Whether such a place holds a line indeed. */
  const filled = (l, lines) => l.sure >= 0.8 && countOf(l) > 1 && !lines.some((o) => o !== l && o.text === l.text && gapX(l, o) < 0 && gapY(l, o) < 0);

  /**
   * Looks for ink the finder missed around a group on plain paper: stretches lines
   * over their own punctuation and over letters they cut in two, and adds columns or
   * rows nobody reported. `claimed` holds the lines of all groups, so that no ink is
   * taken twice.
   */
  function complete(s, group, claimed) {
    const { area } = group[0];
    const main = group.filter((l) => !l.ruby);
    const lean = group.some((l) => Math.abs(l.a) > 0.12) ? main.reduce((n, l) => n + l.a, 0) / main.length : 0;
    const between = () => gaps(group).filter((l) => !claimed.some((o) => within(o, l)));
    if (!area) return [...group, ...between()];
    if (Math.abs(lean) > 0.6 || (lean && main.some((l) => Math.abs(l.a - lean) > 0.12))) return group;
    const { thick, tall } = habit(group);
    const latin = !tall && main.some((l) => /[a-z]{2}/i.test(l.text));
    if (latin) main.forEach((l) => { if (/^[l|]$/.test(l.text)) l.text = 'I'; });
    const { at, to, back } = leaned(lean);
    const win = windowOf(s, bounds(group), thick * 2.2, area);
    const { all, bw, labels } = marksIn(s, area, win);
    // The bounds of the marks on the page, or in the leaning frame.
    const own = all.map(({ x0, y0, x1, y1 }) => (lean ? { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 } : { x0: (x0 + win.x0) / s.k, y0: (y0 + win.y0) / s.k, x1: (x1 + win.x0 + 1) / s.k, y1: (y1 + win.y0 + 1) / s.k }));
    if (lean) labels.forEach((id, p) => {
      if (!id) return;
      const m = own[id - 1];
      const [u, v] = at(((p % bw) + win.x0 + 0.5) / s.k, (((p / bw) | 0) + win.y0 + 0.5) / s.k);
      const r = 0.5 / s.k;
      if (u - r < m.x0) m.x0 = u - r;
      if (u + r > m.x1) m.x1 = u + r;
      if (v - r < m.y0) m.y0 = v - r;
      if (v + r > m.y1) m.y1 = v + r;
    });
    const inside = (m, l) => shareX(m, l) * shareY(m, l) > 0.4 * wide(m) * high(m);
    // Letters that touch are one long mark along their line.
    const marks = own.filter((m, i) => all[i].inner && all[i].ink && wide(m) < thick * (tall ? 1.7 : 12) && high(m) < thick * (tall ? 12 : 1.7));
    const taken = claimed.map(to);
    let free = marks.filter((m) => !taken.some((l) => inside(m, l)));

    const [c0, c1, a0, a1] = tall ? ['x0', 'x1', 'y0', 'y1'] : ['y0', 'y1', 'x0', 'x1'];
    const share = tall ? shareX : shareY;
    const gap = tall ? gapY : gapX;
    // Marks right before or after a line, in the same column: the line's own punctuation or a missed letter.
    const lines = group.map((l) => ({ ruby: l.ruby, ...to(l) }));
    lines.filter((l) => !l.ruby).forEach((l) => marks.filter((m) => inside(m, l) && share(m, l) > 0.7 * (m[c1] - m[c0])).forEach((m) => {
      if (m[a0] > l[a0] - 1 && m[a1] < l[a1] + 1) return;
      l[a0] = Math.min(l[a0], m[a0] - 2);
      l[a1] = Math.max(l[a1], m[a1] + 2);
      l.longer = l.cut = true;
    }));
    for (let again = true; again;) {
      again = false;
      for (const l of lines) {
        if (l.ruby) continue;
        const m = free.find((f) => share(f, l) > 0.7 * (f[c1] - f[c0]) && gap(f, l) < thick * 0.75);
        if (!m) continue;
        l.cut = l.cut || gap(m, l) < -1;
        l[a0] = Math.min(l[a0], m[a0] - 2);
        l[a1] = Math.max(l[a1], m[a1] + 2);
        free = free.filter((f) => f !== m && !inside(f, l));
        l.longer = true;
        again = true;
      }
    }
    const stretched = lines.map((l, i) => (l.longer ? back(l, { area, ruby: l.ruby, was: group[i], cut: l.cut }) : group[i]));
    // What is left: whole missed lines, and small readings that only need erasing.
    const pad = Math.max(3, thick * 0.12); // the finder's lines have a margin like this
    // Around small letters that margin is wide, so a missed line is compared with the ink of the others.
    const inks = lines.filter((l) => !l.ruby).map((l) => marks.filter((m) => inside(m, l))).filter((list) => list.length).map((list) => { const o = bounds(list); return o[c1] - o[c0]; }).sort((m, n) => m - n);
    const usual = inks[inks.length >> 1] || thick;
    const least = Math.min(thick * 0.55, usual * 0.7);
    // "I" may stand alone on its line: a mark as high as the letters of the others, right above or below them.
    const alone = (r) => latin && Math.abs((r.y1 - r.y0) / usual - 1) < 0.25 && r.x1 - r.x0 > usual * 0.1 && lines.some((l) => !l.ruby && r.x0 > l.x0 && r.x1 < l.x1 && gapY(l, r) < usual);
    let rows = strips(free, [c0, c1], 0).filter((r) => r[c1] - r[c0] > least && r[c1] - r[c0] < thick * 1.7 && (r[a1] - r[a0] > thick * 0.55 || alone(r)));
    for (let next = rows; next.length;) {
      next = rows.filter((r) => lines.some((l) => gapX(l, r) < thick * 1.4 && gapY(l, r) < thick * 1.4));
      rows = rows.filter((r) => !next.includes(r));
      next.forEach((r) => {
        const l = { x0: r.x0 - pad, y0: r.y0 - pad, x1: r.x1 + pad, y1: r.y1 + pad };
        stretched.push(back(l, { area, ruby: null, alone: r[a1] - r[a0] <= thick * 0.55 }));
        lines.push(l);
      });
    }
    // Rows that lean a little cover each other here, and with them one that was missed in between. Reading will tell.
    if (!lean && main.some((l) => Math.abs(l.a) > 0.04)) stretched.push(...between());
    claimed.push(...stretched);
    return stretched;
  }

  /** After reading: whether a stretched line got better, and whether an added one is lettering at all. */
  function settle(l) {
    if (l.alone) return /^[Il1|!?]$/.test(l.text) ? Object.assign(l, { text: l.text.replace(/[l1|]/, 'I'), sure: Math.max(l.sure, 0.8) }) : null;
    if (!l.was) return l.text && l.sure >= (l.text.length > 1 ? 0.7 : 0.9) && !/^[\p{N}\p{P}\p{S}一二三川口日oOcCDIl]?$/u.test(l.text) ? l : null;
    if (l.cut && l.text.length >= l.was.text.length && l.sure >= 0.7) return l; // now its last letter is whole
    const more = l.text.startsWith(l.was.text) && l.text.slice(l.was.text.length); // what the longer line adds
    return l.sure >= l.was.sure || (more && l.sure >= (/[\p{L}\p{N}]/u.test(more) ? 0.9 : l.was.sure - 0.1)) ? l : l.was;
  }

  /** Writing in a closed plain area, judged from its marks alone. Null when they look like a drawing. */
  function writing(s, area) {
    const bw = wide(area) + 1;
    const bh = high(area) + 1;
    if (bw < s.w * 0.05 || bh < 20 || area.area < s.sheet * 0.0012 || bw / bh > 7 || bh / bw > (area.night ? 1 : 5)) return null;
    const { all } = marksIn(s, area, area);
    const holes = all.filter((m) => m.inner);
    const ink = holes.filter((m) => m.ink);
    if (ink.length < 3 || ink.length > 260 || holes.length - ink.length > ink.length * 1.5 + 6) return null;
    const sum = ink.reduce((n, m) => n + m.area, 0);
    const solid = (area.area + holes.reduce((n, m) => n + m.area, 0)) / (bw * bh);
    const cover = sum / (area.area + sum);
    if (cover < 0.02 || cover > 0.5 || solid < (area.night ? 0.93 : 0.52)) return null;
    // One or two dominant marks mean eyes or an object, not lettering.
    const sizes = ink.map((m) => m.area).sort((a, b) => b - a);
    if (ink.some((m) => wide(m) / bw > 0.5 || high(m) / bh > 0.62) || sizes[0] > sum * 0.62 || (ink.length > 3 && sizes[0] + sizes[1] > sum * 0.78)) return null;
    const t = bounds(ink);
    // Lettering sits near the middle and leaves a margin.
    if (Math.abs((t.x0 + t.x1) / 2 / bw - 0.5) > 0.2 || Math.abs((t.y0 + t.y1) / 2 / bh - 0.5) > 0.24 || t.x0 < bw * 0.02 || t.x1 > bw * 0.98) return null;

    // Columns are further apart than the letters inside them; so are rows.
    const cols = strips(ink, ['x0', 'x1'], 1);
    const rows = strips(ink, ['y0', 'y1'], 1);
    const spaces = (list, a, b) => list.slice(1).reduce((n, r, i) => n + r[a] - list[i][b], 0) / Math.max(1, list.length - 1);
    const tall = cols.length > 1 && (rows.length < 2 || spaces(cols, 'x0', 'x1') >= spaces(rows, 'y0', 'y1')) ? true : rows.length < 2 ? false : cols.length < 2;
    return (tall ? cols : rows).map((r) => upright({ x0: (r.x0 + area.x0) / s.k - 3, y0: (r.y0 + area.y0) / s.k - 3, x1: (r.x1 + area.x0 + 1) / s.k + 3, y1: (r.y1 + area.y0 + 1) / s.k + 3 }, { area, ruby: null }));
  }

  /* ---------- Lines to boxes ---------- */

  /**
   * The body of a closed area without its tail, in page pixels, and its shape. The
   * shape is empty when there is much besides the text `at`: then it is no bubble.
   */
  function bodyOf(s, area, at) {
    const { labels, all } = marksIn(s, area, area);
    const bw = wide(area) + 1;
    const bh = high(area) + 1;
    const rows = new Float32Array(bh);
    const cols = new Float32Array(bw);
    const text = { x0: at.x0 * s.k - area.x0 - 3, y0: at.y0 * s.k - area.y0 - 3, x1: at.x1 * s.k - area.x0 + 3, y1: at.y1 * s.k - area.y0 + 3 };
    const own = all.map((m) => m.inner && (m.area < 20 || (gapX(m, text) < 0 && gapY(m, text) < 0)));
    const paper = (x, y) => { const m = labels[y * bw + x]; return !m || own[m - 1]; };
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) if (paper(x, y)) { rows[y]++; cols[x]++; }
    const span = (list, most = Math.max(...list) * 0.36) => [list.findIndex((v) => v >= most), list.length - 1 - [...list].reverse().findIndex((v) => v >= most)];
    const [y0, y1] = span(rows);
    const [x0, x1] = span(cols);
    let full = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (paper(x, y)) full++;
    const solid = full / ((x1 - x0 + 1) * (y1 - y0 + 1));
    return { x0: (area.x0 + x0) / s.k, y0: (area.y0 + y0) / s.k, x1: (area.x0 + x1 + 1) / s.k, y1: (area.y0 + y1 + 1) / s.k, solid, shape: solid > 0.94 ? 'rect' : solid > 0.8 ? 'ellipse' : solid > 0.66 ? 'burst' : '' };
  }

  /** Whether letters drawn over art are light: compares their rectangle with its surroundings. */
  function isLight(s, lines) {
    const share = (b, skip) => {
      let hit = 0;
      let n = 0;
      for (let y = Math.max(0, b.y0 * s.k | 0); y < Math.min(s.h, b.y1 * s.k); y++) {
        for (let x = Math.max(0, b.x0 * s.k | 0); x < Math.min(s.w, b.x1 * s.k); x++) {
          if (skip && x > skip.x0 * s.k && x < skip.x1 * s.k && y > skip.y0 * s.k && y < skip.y1 * s.k) continue;
          n++;
          if (s.tone[y * s.w + x] > 205) hit++;
        }
      }
      return n ? hit / n : 0;
    };
    const b = bounds(lines);
    const pad = Math.max(6, lines[0].thick * 0.4);
    const around = share({ x0: b.x0 - pad, y0: b.y0 - pad, x1: b.x1 + pad, y1: b.y1 + pad }, b);
    return around < 0.35 && share(b) > around + 0.12;
  }

  const rect = (b) => ({ x: b.x0, y: b.y0, w: wide(b), h: high(b) });

  /** Makes one box of a group of lines. `others` are the bounds of the other groups. */
  function boxOf(s, lines, others) {
    const { thick, tall } = habit(lines);
    const { area } = lines[0];
    const main = lines.filter((l) => !l.ruby);
    const at = bounds(lines);
    const body = area && area.closed && !others.some((o) => o.area === area) && bodyOf(s, area, at);
    // Lettering sits near the middle of a bubble and fills a good part of it. A gap between drawings is no bubble.
    const off = (p0, p1, q0, q1) => Math.abs((p0 + p1) / 2 - (q0 + q1) / 2) / (q1 - q0);
    const bubble = body && body.shape && off(at.x0, at.x1, body.x0, body.x1) < 0.22 && off(at.y0, at.y1, body.y0, body.y1) < 0.22 && wide(at) * high(at) > wide(body) * high(body) * 0.13;
    const turned = main.reduce((n, l) => n + l.a, 0) / main.length;
    const angle = Math.abs(turned) > 0.07 ? (turned * 180) / Math.PI : 0;
    const box = { id: MP.uid(), text: rect(at), lines: lines.map(({ cx, cy, w, h, a, ruby, text, sure, said }) => ({ cx, cy, w, h, a, ruby: !!ruby, text, sure, said })), thick, tall, angle, ...rect(at) };
    if (bubble) return { ...box, kind: body.shape === 'rect' ? 'note' : 'say', ...rect(bounds([body, at])), color: area.night ? PAPER : INK };
    const light = area ? area.night : isLight(s, main);
    return { ...box, kind: 'text', closed: !!area && area.closed, color: light ? PAPER : INK };
  }

  /**
   * Finds every piece of writing on a page. `sheet` is made by MP.heal.sheet, W and H are
   * the size of the page, `found` the lines of the trained finder, or null without it.
   * Lines with `doubt` could hardly be read: each of them stays a box of its own.
   * `read(lines)` reads the lines that are added or stretched here.
   */
  MP.detect = async function (sheet, W, H, found, read) {
    const s = survey(sheet, W, H);
    const all = (found || []).map(line);
    all.forEach((l) => settleIn(s, l));
    let lines = all.filter((l) => !l.doubt);
    settleAreas(lines);
    markRuby(lines);
    let groups = cluster(lines, together);
    // A line that is as wide as its frame seems to lie on other ground than those above and below it. Its place tells that it belongs to them.
    const strays = groups.flatMap((g) => gaps(g).flatMap((place) => lines.filter((l) => !g.includes(l) && !l.ruby && within(l, place)).map((l) => [l, g[0].area])));
    if (strays.length) { strays.forEach(([l, area]) => { l.area = area; }); groups = cluster(lines, together); }
    const claimed = [...lines];
    groups = groups.map((g) => complete(s, g, claimed));
    if (read) {
      const fresh = new Set(groups.flat().filter((l) => l.text === undefined));
      await read([...fresh]);
      // New lines may connect what looked separate before, so the groups are made again.
      lines = groups.flatMap((g) => g.map((l) => (!fresh.has(l) ? l : l.between ? filled(l, g) && l : settle(l)))).filter(Boolean);
      markRuby(lines);
      groups = cluster(lines, together);
    }
    const overlap = (a, b) => (gapX(a, b) < 0 && gapY(a, b) < 0 ? shareX(a, b) * shareY(a, b) / Math.min(wide(a) * high(a), wide(b) * high(b)) : 0);
    const add = (g, more) => { const at = bounds(g); if (!groups.some((o) => overlap(at, bounds(o)) > 0.3)) groups.push(Object.assign(g, more)); };
    // Plain closed areas that look like bubbles although the finder saw nothing in them.
    const taken = new Set(lines.map((l) => l.area));
    s.layers.forEach(({ areas }) => areas.filter((a) => a.closed && !taken.has(a)).forEach((a) => {
      const g = writing(s, a);
      if (g) add(g, { guess: !!found });
    }));
    if (read) await read(groups.filter((g) => g.guess).flat());
    all.filter((l) => l.doubt).forEach((l) => add([l], { doubt: true }));
    const places = groups.map((g) => ({ ...bounds(g), area: g[0].area }));
    return groups.map((g, i) => ({ ...boxOf(s, g, places.filter((_, n) => n !== i)), guess: !!g.guess, doubt: !!g.doubt }));
  };

  /** Makes the box for a rectangle the visitor has drawn. `found` are the lines inside it, if any. */
  MP.detectIn = function (sheet, W, H, drawn, found) {
    const s = survey(sheet, W, H);
    const lines = (found.length ? found : [MP.lineOf(drawn)]).map(line);
    lines.forEach((l) => settleIn(s, l));
    const { area } = lines[0];
    lines.forEach((l) => { l.area = area; });
    markRuby(lines);
    return boxOf(s, lines, []);
  };

  MP.shapes = { label, line, habit, bounds, together, gaps, filled };
});
