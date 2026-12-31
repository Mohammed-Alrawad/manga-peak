/*
 * core.js: small helpers for all scripts of the site. Everything hangs off one global, `MP`.
 */
(function (MP) {
  'use strict';

  /** What PHP tells the scripts: { lang, token, ai, texts }. See views/layout.php. */
  MP.site = JSON.parse(document.getElementById('site').textContent);

  MP.$ = (sel, scope) => (scope || document).querySelector(sel);
  MP.$$ = (sel, scope) => [...(scope || document).querySelectorAll(sel)];
  MP.clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  MP.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  /** A new id: the time, then letters and digits nobody can guess. */
  MP.uid = () => Date.now().toString(36) + [...crypto.getRandomValues(new Uint8Array(10))].map((n) => (n % 36).toString(36)).join('');
  /** Escapes text before it goes into markup. Use it for anything a visitor typed or a page said. */
  MP.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** Text from outside without control characters and marks that hide or reverse letters. It still has to go through MP.esc. */
  MP.plain = (s, max = 600) => [...String(s == null ? '' : s).normalize('NFC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F-\u009F]/g, ' ').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, '')].slice(0, max).join('');
  /** Builds one element from markup. */
  MP.html = (markup) => { const t = document.createElement('template'); t.innerHTML = markup.trim(); return t.content.firstElementChild; };
  /** A text of lang/ in the language of the page, with its {placeholders} filled in. */
  MP.t = (key, vars) => (MP.site.texts[key] || key).replace(/\{(\w+)\}/g, (all, name) => (vars && vars[name] != null ? vars[name] : all));

  /** Says something at the edge of the screen for a while. `link` is { label, href }. */
  MP.toast = function (message, type = 'info', link) {
    const el = MP.html(`<div class="toast is-${type}"><span>${MP.esc(message)}</span>${link ? `<a href="${MP.esc(link.href)}">${MP.esc(link.label)}</a>` : ''}</div>`);
    MP.$('#toasts').append(el);
    setTimeout(() => el.remove(), Math.max(4500, Math.min(12000, message.length * 70)));
  };

  /* ---------- Fonts for drawing on canvas ---------- */

  const sheets = new Map(); // family → promise: did its stylesheet arrive?
  MP.fonts = {
    /** Resolves when the families can draw `sample`, when they failed, or after a short while. Asian fonts arrive in slices, for exactly these signs. */
    ensure(families, sample) {
      const arrive = async (family) => {
        if (!sheets.has(family)) {
          sheets.set(family, new Promise((done) => {
            const href = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${MP.FONTS[family]}&display=swap`;
            const tag = Object.assign(document.createElement('link'), { rel: 'stylesheet', href, onload: () => done(true), onerror: () => done(false) });
            document.head.append(tag);
          }));
        }
        if (await sheets.get(family)) await document.fonts.load(`700 24px "${family}"`, sample).catch(() => {});
      };
      return Promise.race([Promise.all(families.map(arrive)), MP.wait(4000)]);
    },
  };

  /* ---------- Libraries from a CDN ---------- */

  const jobs = {};
  /** Loads one of MP.LIBS, trying one mirror after the other. The browser checks its fingerprint. Resolves to whether it is there. */
  MP.load = function (name) {
    const { file, sri, ready } = MP.LIBS[name];
    const tag = (src) => new Promise((done) => {
      const el = Object.assign(document.createElement('script'), { type: 'module', src, integrity: sri, crossOrigin: 'anonymous', onload: () => done(true), onerror: () => done(false) });
      document.head.append(el);
    });
    jobs[name] = jobs[name] || (async () => {
      for (const base of MP.MIRRORS) if (await tag(base + file)) return !!ready();
      return false;
    })();
    return jobs[name];
  };
})((window.MP = window.MP || {}));
