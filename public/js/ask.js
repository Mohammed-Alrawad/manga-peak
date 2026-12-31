/*
 * ask.js: gets the translations for a page.
 *
 * PHP answers what the names and lines of the reader, the dictionary, the rules and the AI know (src/Api.php). What is
 * left is translated here, by the engine of js/translator.js. These answers go to PHP once more, which puts the names
 * in and gives every line its last touch. So each box gets a text, whatever happens.
 */
(function (MP) {
  'use strict';

  async function post(what, question) {
    const res = await fetch(`api.php?do=${what}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Token': MP.site.token }, body: JSON.stringify(question) });
    if (!res.ok) throw new Error(`server ${res.status}`);
    return res.json();
  }

  MP.ask = {
    /**
     * Promises the translations of some boxes, as [{ text, by }]. `before` are the last lines with their translation,
     * for the AI. `report(part)` tells how much of the engine has arrived, and `trouble(key)` why something else had to do.
     */
    async lines(boxes, { src, tgt, ai, before, report, trouble }) {
      if (!boxes.length) return [];
      const all = boxes.map(({ src: text, kind }) => ({ text, kind }));
      const { lines, ask, trouble: why } = await post('translate', { from: src, to: tgt, ai, before, boxes: all });
      if (why) trouble(`ai.${why}`);
      const open = lines.flatMap((line, i) => (line ? [] : [i]));
      if (!open.length) return lines;

      const answers = {};
      for (const [lang, list] of Object.entries(ask)) {
        try {
          const engine = await MP.translator.open(lang, tgt, (done, total) => report(done / total));
          const out = await engine.run(list);
          answers[lang] = Object.fromEntries(list.map((line, i) => [line, out[i]]));
        } catch (e) {
          console.warn('[MangaPeak] translation engine:', e.message);
          trouble('noEngine');
        }
      }
      const rest = await post('translate', { from: src, to: tgt, boxes: open.map((i) => all[i]), answers });
      open.forEach((i, n) => { lines[i] = rest.lines[n]; });
      return lines;
    },

    /** Lines that the reader has put right by hand, as [[original, translation]]. PHP uses them from now on. */
    remember: (src, tgt, lines) => post('remember', { from: src, to: tgt, lines }),
  };
})((window.MP = window.MP || {}));
