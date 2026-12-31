/*
 * files.js: the door for uploads. A file comes in only when its name, the type the
 * browser reports and its first bytes all belong to a JPG, PNG, WebP or PDF, and its
 * size is allowed. Everything else (web pages, SVG, scripts, programs, ZIP…) is
 * refused without being opened, with a reason the visitor can understand.
 */
(function (MP) {
  'use strict';

  const starts = (b, sign) => sign.every((x, i) => b[i] === x);
  const word = (b, at) => String.fromCharCode(...b.subarray(at, at + 4));

  const KINDS = [
    { id: 'jpeg', type: 'image/jpeg', name: /\.(jpe?g|jfif)$/i, says: /^image\/p?jpe?g$/, is: (b) => starts(b, [0xff, 0xd8, 0xff]) },
    { id: 'png', type: 'image/png', name: /\.png$/i, says: /^image\/(x-)?png$/, is: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
    { id: 'webp', type: 'image/webp', name: /\.webp$/i, says: /^image\/webp$/, is: (b) => word(b, 0) === 'RIFF' && word(b, 8) === 'WEBP' },
    { id: 'pdf', type: 'application/pdf', name: /\.pdf$/i, says: /^application\/(x-)?pdf$/, is: (b) => starts(b, [0x25, 0x50, 0x44, 0x46, 0x2d]) },
  ];
  const isPdf = (kind) => kind.id === 'pdf';

  /**
   * [width, height] as the header of an image states them. Read before anything is
   * decoded, because a file of a few KB can unfold into gigabytes of pixels.
   */
  function sizeOf(id, b) {
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (id === 'png') return word(b, 12) === 'IHDR' ? [v.getUint32(16), v.getUint32(20)] : null;
    if (id === 'webp') {
      const part = word(b, 12);
      if (part === 'VP8X') return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint32(26, true) >>> 8)];
      if (part === 'VP8L') { const n = v.getUint32(21, true); return [1 + (n & 0x3fff), 1 + ((n >>> 14) & 0x3fff)]; }
      return part === 'VP8 ' ? [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff] : null;
    }
    // JPEG: from marker to marker, until the one that describes the picture.
    for (let i = 2; i + 9 < b.length;) {
      const mark = b[i + 1];
      if (b[i] !== 0xff || mark === 0xff) i++;
      else if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [v.getUint16(i + 7), v.getUint16(i + 5)];
      else i += mark === 0x01 || (mark >= 0xd0 && mark <= 0xd9) ? 2 : 2 + v.getUint16(i + 2);
    }
    return null;
  }

  async function look(file, name) {
    const named = KINDS.find((k) => k.name.test(file.name));
    const said = KINDS.find((k) => k.says.test(file.type.toLowerCase()));
    if (!named || (file.type && !said)) return { why: 'type' }; // some systems report no type at all
    if (!file.size) return { why: 'empty' };
    const mb = isPdf(named) ? MP.CONFIG.maxPdfMB : MP.CONFIG.maxImageMB;
    if (file.size > mb * 1048576) return { why: 'big', mb };
    const head = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    const kind = KINDS.find((k) => k.is(head));
    // A PNG that somebody named .jpg is still a picture. A picture that is really something else is not.
    if (!kind || [named, said].some((k) => k && isPdf(k) !== isPdf(kind))) return { why: 'fake' };
    if (!isPdf(kind)) {
      const size = sizeOf(kind.id, new Uint8Array(await file.arrayBuffer()));
      if (!size || !size[0] || !size[1]) return { why: 'broken' };
      if (size[0] * size[1] > MP.CONFIG.maxPixels) return { why: 'pixels', w: size[0], h: size[1] };
    }
    return { pdf: isPdf(kind), name, blob: file.slice(0, file.size, kind.type) };
  }

  const byName = new Intl.Collator(undefined, { numeric: true });

  MP.files = {
    /**
     * Turns the files somebody has chosen into pages: pictures in the order of their names, then PDF files.
     * `room()` says how many may still come in. `add(page, n, total)` gets one page after the other, with its
     * number when it comes out of a PDF. What stays out is said in a message.
     */
    async read(files, { room, add }) {
      const { t } = MP;
      const refused = [];
      const pdfs = [];
      let extra = 0;
      for (const file of [...files].sort((a, b) => byName.compare(a.name, b.name))) {
        const it = await this.check(file);
        if (it.why) refused.push(it);
        else if (it.pdf) pdfs.push(it);
        else if (room() <= 0) extra++;
        else try { add(await MP.pages.fromImage(it)); } catch (e) { refused.push({ ...it, why: 'broken' }); }
      }
      for (const pdf of pdfs.slice(0, 1)) {
        if (room() <= 0) extra++;
        else {
          try { extra += await MP.pages.fromPdf(pdf, room(), add); } catch (e) {
            MP.toast(t(e.message === 'pdf-offline' ? 'pdf.offline' : e.name === 'PasswordException' ? 'pdf.locked' : 'pdf.bad'), 'error');
          }
        }
      }
      const notes = [refused.length && this.reasons(refused), pdfs.length > 1 && t('pdf.one'), extra && t('file.many', { n: extra, max: MP.CONFIG.maxFiles })].filter(Boolean);
      if (notes.length) MP.toast(notes.join('\n'), 'error');
    },

    /** { pdf, name, blob } of a file that may come in, or { why, name, … } of one that may not. */
    async check(file) {
      const name = MP.plain(file.name, 60);
      try { return { name, ...(await look(file, name)) }; } catch (e) { return { name, why: 'broken' }; }
    },
    /** The reasons in words: the first three files one by one, the others as a number. */
    reasons(refused) {
      const lines = refused.slice(0, 3).map(({ why, ...more }) => MP.t(`file.${why}`, more));
      return [...lines, ...(refused.length > 3 ? [MP.t('file.more', { n: refused.length - 3 })] : [])].join('\n');
    },
  };
})((window.MP = window.MP || {}));
