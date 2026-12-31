/*
 * typeset.js: sets the translation into the place of the original lettering, and paints it.
 *
 * Everything that shows a page uses this: the workbench, the library, the reader and the ZIP files. So a page
 * always looks the same. Whole lines are measured and painted at once, never letter by letter, because Arabic
 * letters change shape when they join.
 */
(function (MP) {
  'use strict';

  const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
  const NO_SPACES = /[\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF]/; // Thai, kana, Han
  const FALLBACK = '"Cairo","Segoe UI","Noto Sans Arabic",Tahoma,sans-serif';

  const probe = document.createElement('canvas').getContext('2d');
  const isRtl = (text) => RTL.test(text);

  function fontString(o, size) {
    return `${o.weight} ${size}px "${o.font}",${FALLBACK}`;
  }

  /** Splits text into unbreakable pieces; `\n` stays as a forced break. */
  function tokenize(text) {
    const out = [];
    String(text).split('\n').forEach((line, i) => {
      if (i) out.push('\n');
      if (NO_SPACES.test(line)) {
        const parts = window.Intl && Intl.Segmenter
          ? [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(line)].map((s) => s.segment)
          : [...line];
        parts.forEach((part) => {
          // Punctuation must never start a line.
          if (out.length && out[out.length - 1] !== '\n' && /^[\s、。，．！？!?…」』）)ー~〜・：；]+$/.test(part)) out[out.length - 1] += part;
          else out.push(part);
        });
      } else {
        line.split(/\s+/).filter(Boolean).forEach((w) => out.push(w));
      }
    });
    return out;
  }

  const ROOM = 2; // pixels between the ink of the translation and the edge of its box
  const STEP = 0.97; // how much smaller the letters get from one try to the next
  const LONGEST = 60; // letters in a word. Longer ones may be broken anywhere.
  const MANY = 200; // words. From here on the lines are simply filled up.
  const LEANS = /^([\p{L}\p{M}]{1,2}|على|إلى|حتى|كل|غير|بعد|قبل|عند|مع|هذا|هذه|ذلك|the|and|for)$/u; // little words belong to the next one: a line should not end with them

  /** Words with their widths and the height of their ink at 100px. `end` marks a break made by hand. Loose signs stay with the word before them. */
  function wordsOf(text, o) {
    const words = [];
    const glue = NO_SPACES.test(text) ? '' : ' ';
    tokenize(text).flatMap((token) => (token.length > LONGEST ? token.match(/.{1,60}/gu) : token)).forEach((token) => {
      const last = words[words.length - 1];
      if (token === '\n') { if (last) last.end = true; } else if (last && !last.end && glue && /^[^\p{L}\p{N}]+$/u.test(token)) last.text += `\u00A0${token}`;
      else words.push({ text: token, end: false });
    });
    probe.font = fontString(o, 100);
    probe.direction = isRtl(text) ? 'rtl' : 'ltr';
    probe.textAlign = 'left';
    words.forEach((w) => { const m = probe.measureText(w.text); Object.assign(w, { w: m.width, up: m.actualBoundingBoxAscent, down: m.actualBoundingBoxDescent }); });
    return { words, glue, gap: glue ? probe.measureText(' ').width : 0 };
  }

  /** Fills up line after line, none longer than `most[i]` (at 100px). Answers with where each line begins, or with null when words are left over. */
  function filled({ words, gap }, most) {
    const from = [];
    let i = 0;
    for (const room of most) {
      if (i === words.length) break;
      from.push(i);
      for (let w = words[i].w; w <= room; w += gap + words[i].w) if (words[i++].end || i === words.length) break;
      if (i === from[from.length - 1]) return null; // not even one word
    }
    return i === words.length ? from : null;
  }

  /** The most even way to set words in `n` lines, none longer than `most[i]` (at 100px). Answers with where each line begins, and how uneven it is. Null when they do not fit. */
  function broken({ words, gap }, n, most) {
    const total = words.length;
    const simple = filled({ words, gap }, most);
    if (!simple || total > MANY) return simple && simple.length === n ? { cost: 0, from: simple } : null;
    const sum = [0];
    words.forEach((w) => sum.push(sum[sum.length - 1] + w.w + gap));
    const mean = (sum[total] - gap * n) / n;
    const middle = most.reduce((a, b) => a + b, 0) / n;
    let row = new Array(total + 1).fill(null);
    row[0] = { cost: 0 };
    for (let i = 0; i < n; i++) {
      // Lines in the middle may be a little longer, as they are in a bubble.
      const wish = (mean * most[i]) / middle * (n > 2 ? 0.94 + 0.12 * Math.sin((Math.PI * (i + 0.5)) / n) : 1);
      const next = new Array(total + 1).fill(null);
      for (let a = 0; a < total; a++) {
        if (!row[a]) continue;
        for (let b = a + 1; b <= total - (n - 1 - i); b++) {
          const w = sum[b] - sum[a] - gap;
          if (w > most[i]) break;
          const last = words[b - 1];
          const cost = row[a].cost + ((w - wish) / mean) ** 2 + (b < total && !last.end && LEANS.test(last.text) ? 0.06 : 0);
          if (!next[b] || cost < next[b].cost) next[b] = { cost, a, before: row[a] };
          if (last.end) break;
        }
      }
      row = next;
    }
    if (!row[total]) return null;
    const from = [];
    for (let at = row[total]; at.before; at = at.before) from.unshift(at.a);
    return { cost: row[total].cost, from };
  }

  /**
   * Sets the text into the box of the layer, so that no part of it, outline included, comes
   * closer to the edge than ROOM pixels. It begins with the size of the original, `max`, and
   * gets smaller step by step. Lines are set closer before that, but the ink of two lines
   * never touches. Where drawing reaches into the box (`walls`), the lines get shorter.
   */
  function snug(L) {
    const { w, h, align = 'center', lineHeight: lead = 1.3 } = L;
    const pad = Math.min(ROOM + (L.strokeW || 0), w * 0.3, h * 0.3);
    const [W, H] = [w - pad * 2, h - pad * 2];
    const text = wordsOf(L.text, L);
    const { words, glue } = text;
    const none = { size: L.max, lines: [], xs: [], step: 0, up: 0, block: 0, pad, y0: h / 2, x: w / 2, width: 0 };
    if (!words.length) return none;
    const least = words.reduce((n, x) => n + (x.end ? 1 : 0), 1); // lines there have to be
    const widest = Math.max(...words.map((x) => x.w));
    const whole = words.reduce((n, x) => n + x.w + text.gap, 0);
    const [top, low] = [Math.max(...words.map((x) => x.up)), Math.max(...words.map((x) => x.down))];
    const own = L.walls;
    /** The free part of the box between two heights, from left to right. */
    const free = (y0, y1) => {
      let [l, r] = [pad, w - pad];
      if (own) for (let i = Math.max(0, Math.floor((y0 / h) * own.length)); i <= Math.min(own.length - 1, Math.floor((y1 / h) * own.length)); i++) { l = Math.max(l, own[i][0] + (L.strokeW || 0)); r = Math.min(r, own[i][1] - (L.strokeW || 0)); }
      return [l, r];
    };
    /** The room for lines at some heights: how long each may be, and where they are lined up. */
    const spans = (bands) => {
      const parts = bands.map(([a, b]) => free(a, b));
      const x = align === 'right' ? Math.min(...parts.map((p) => p[1])) : align === 'left' ? Math.max(...parts.map((p) => p[0])) : w / 2;
      return { x, most: parts.map(([l, r]) => Math.max(0, align === 'right' ? x - l : align === 'left' ? r - x : 2 * Math.min(x - l, r - x))) };
    };
    const at = (size, n, slide) => {
      const k = size / 100;
      const guess = n > 1 ? Math.min(lead * size, (H - (top + low) * k) / (n - 1)) : 0;
      const spare = H - (top + low) * k - guess * (n - 1);
      const from = pad + (Math.max(0, spare) * (1 + slide)) / 2 + top * k;
      const near = spans(Array.from({ length: n }, (_, i) => [from + i * guess - top * k, from + i * guess + low * k]));
      const found = broken(text, n, near.most.map((v) => v / k));
      if (!found) return null;
      const lines = found.from.map((a, i) => words.slice(a, found.from[i + 1]));
      const up = lines.map((l) => Math.max(...l.map((x) => x.up)) * k);
      const down = lines.map((l) => Math.max(...l.map((x) => x.down)) * k);
      const need = Math.max(0, ...down.slice(0, -1).map((v, i) => v + up[i + 1])) + size * 0.09;
      const height = up[0] + down[n - 1];
      if (height + need * (n - 1) > H) return null;
      const step = n > 1 ? Math.min(Math.max(lead * size, need), (H - height) / (n - 1)) : 0;
      const block = height + step * (n - 1);
      const y0 = pad + ((H - block) * (1 + slide)) / 2 + up[0];
      const real = spans(lines.map((_, i) => [y0 + i * step - up[i], y0 + i * step + down[i]]));
      // The ink counts, not the width that a font gives its signs.
      probe.font = fontString(L, 100);
      probe.direction = isRtl(L.text) ? 'rtl' : 'ltr';
      probe.textAlign = 'left';
      const strings = lines.map((l) => l.map((x) => x.text).join(glue));
      const inks = strings.map((t) => { const m = probe.measureText(t); return [-m.actualBoundingBoxLeft * k, m.actualBoundingBoxRight * k]; });
      if (inks.some(([l, r], i) => r - l > real.most[i] + 0.01)) return null;
      const xs = inks.map(([l, r]) => (align === 'right' ? real.x - r : align === 'left' ? real.x - l : real.x - (l + r) / 2));
      const width = Math.max(...inks.map(([l, r]) => r - l));
      return { size, lines: strings, xs, step, up: up[0], block, pad, y0, x: real.x, width, score: found.cost + 0.4 * Math.abs(Math.log((width / block) / (W / H))) + Math.abs(slide) };
    };
    const slides = own ? [0, -0.5, 0.5, -1, 1] : [0];
    const best = (size) => {
      const k = size / 100;
      const fewest = Math.max(least, Math.floor((whole * k) / (W + text.gap * k))); // with fewer lines it cannot fit
      const most = Math.min(words.length, 1 + Math.floor(Math.max(0, H - (top + low) * k) / (size * 0.7)));
      let found = null;
      for (let n = fewest; n <= most; n++) {
        for (const slide of slides) { const is = at(size, n, slide); if (is) { if (!found || is.score < found.score) found = is; break; } }
      }
      return found;
    };
    for (let size = Math.min(L.max, (W / widest) * 100 * 1.02); size > 2; size = Math.min(size * STEP, size - 0.2)) {
      const found = best(size);
      if (found) return found;
    }
    return { ...none, size: 0 }; // no room for it at all
  }

  /** Layouts of late: a page is often drawn again, larger or smaller. */
  const kept = new Map();
  /** Where the lines of a layer go: { size, lines, xs, y0, step, … }, from the corner of its box. */
  function place(L) {
    const key = JSON.stringify(L);
    if (!kept.has(key)) {
      if (kept.size > 300) kept.clear();
      kept.set(key, snug(L));
    }
    return kept.get(key);
  }
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => kept.clear()); // measured with a stand-in

  /** Paints a layer on a page. */
  function draw(ctx, L) {
    const p = place(L);
    ctx.save();
    ctx.translate(L.x + L.w / 2, L.y + L.h / 2);
    if (L.rotation) ctx.rotate((L.rotation * Math.PI) / 180);
    ctx.translate(-L.w / 2, -L.h / 2);
    ctx.font = fontString(L, p.size);
    ctx.direction = isRtl(L.text) ? 'rtl' : 'ltr';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.lineJoin = 'round';
    // All outlines come first, so that none covers the letters of the line above.
    if (L.strokeW) {
      ctx.lineWidth = L.strokeW * 2;
      ctx.strokeStyle = L.stroke;
      p.lines.forEach((line, i) => ctx.strokeText(line, p.xs[i], p.y0 + i * p.step));
    }
    ctx.fillStyle = L.color;
    p.lines.forEach((line, i) => ctx.fillText(line, p.xs[i], p.y0 + i * p.step));
    ctx.restore();
  }

  MP.typeset = { place, draw };
})((window.MP = window.MP || {}));
