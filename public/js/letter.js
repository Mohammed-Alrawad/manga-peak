/*
 * letter.js: sets a translation into the place of the original lettering.
 *
 * MP.letter(box, text, lang) makes the layer for a box that js/heal.js has looked at. The layer
 * is the tight box itself, and js/typeset.js keeps every pixel of the translation inside of it. The translation begins as large as the original letters were and gets smaller
 * only when it does not fit. It takes over their colour and their lean, and stands in the
 * middle, or at the right edge where the original lines began at the same edge as well.
 *
 * An outline is only drawn where the ground is not plain: over screen tone, over a drawing,
 * and over original letters that stay.
 */
(function (MP) {
  'use strict';

  const { clamp } = MP;
  const INK = '#111217';
  const PAPER = '#ffffff';
  const CJK = ['ja', 'zh', 'ko'];

  /* ---------- Colours ---------- */

  const parts = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  /** How bright a colour looks, from 0 to 1. */
  const glow = (hex) => { const [r, g, b] = parts(hex).map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return r * 0.2126 + g * 0.7152 + b * 0.0722; };
  const contrast = (a, b) => { const [m, n] = [glow(a), glow(b)].sort((x, y) => y - x); return (m + 0.05) / (n + 0.05); };
  const against = (hex) => (glow(hex) > 0.35 ? INK : PAPER);
  /** The black and the white of a scan are never quite that. */
  const tidy = (hex) => { const v = parts(hex); return Math.max(...v) < 80 ? INK : Math.min(...v) > 215 ? PAPER : hex; };

  /** The colour of the translation and of its outline, with the width of that. */
  function coloursOf(b) {
    const ink = tidy(b.ink || b.color);
    if (b.over) { const color = against(against(ink)); return { color, stroke: against(color), strokeW: clamp(b.size * 0.14, 2, 12) }; }
    if (b.ground === 'plain' || !b.ground) {
      const paper = b.paper || against(ink);
      return { color: contrast(ink, paper) < 3 ? against(paper) : ink, stroke: against(ink), strokeW: 0 };
    }
    const edge = clamp(b.size * 0.08, 1.5, 5);
    // Outlined letters have the colour of the paper inside.
    return b.hollow && b.paper && contrast(ink, b.paper) > 3 ? { color: tidy(b.paper), stroke: ink, strokeW: edge } : { color: ink, stroke: against(ink), strokeW: edge };
  }

  /* ---------- Place ---------- */

  const spread = (list) => Math.max(...list) - Math.min(...list);

  /** Whether the original lines begin at one edge and end at different places. In a bubble, and for a sound, that does not matter: there the middle looks right. */
  function flush(b) {
    const rows = b.lines.filter((l) => !l.ruby);
    if (!(b.kind === 'note' || (b.kind === 'text' && !b.closed)) || b.tall || b.angle || rows.filter((l) => l.w > l.h * 1.5).length < 2) return false;
    const [left, right] = [rows.map((l) => l.cx - l.w / 2), rows.map((l) => l.cx + l.w / 2)];
    const [start, end] = rows.some((l) => MP.words.ARABIC.test(l.text || '')) ? [right, left] : [left, right];
    return spread(start) < b.thick * 0.4 && spread(end) > b.thick * 0.9;
  }

  MP.letter = function (b, text, lang) {
    const sound = b.kind === 'fx';
    const { x, y, w, h } = b.lean || b.text;
    const layer = {
      x, y, w, h, rotation: b.angle || 0, text, font: MP.fontFor(lang), weight: sound && lang === 'ar' ? 900 : 700,
      max: b.size, lineHeight: lang === 'ar' ? 1.3 : CJK.includes(lang) ? 1.22 : 1.15,
      align: flush(b) ? (lang === 'ar' ? 'right' : 'left') : 'center', ...coloursOf(b),
    };
    const set = (l) => { const walls = MP.heal.free(b, l); return walls ? { ...l, walls } : l; };
    const upright = set(layer);
    if (h < w * 1.5) return upright;
    // A single column of Japanese is too narrow for a word in Arabic. There the line runs down the column: its first letter is at the top.
    const turned = set({ ...layer, x: x + (w - h) / 2, y: y + (h - w) / 2, w: h, h: w, rotation: layer.rotation + (lang === 'ar' ? -90 : 90) });
    const [one, two] = [upright, turned].map((l) => MP.typeset.place(l).size);
    const few = text.trim().split(/\s+/).length < 3; // a whole sentence is easier to read small than on its side
    return one < b.size * (few ? 0.62 : 0.42) && two > one * 1.65 ? turned : upright;
  };
})((window.MP = window.MP || {}));
