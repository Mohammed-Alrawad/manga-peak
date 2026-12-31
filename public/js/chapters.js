/*
 * chapters.js: draws the pages of a chapter, and what is made of them: the cover and the ZIP file.
 * The pages may be on the workbench, or in the library of this browser.
 */
(function (MP) {
  'use strict';

  const canvasOf = (width, height) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(width)), height: Math.max(1, Math.round(height)) });
  const blobOf = (canvas, type, quality) => new Promise((done) => { canvas.toBlob(done, type, quality); });

  MP.chapter = {
    /** Loads the fonts that some pages use, for exactly the letters on them. */
    ready(pages) {
      const layers = pages.flatMap((p) => p.layers || []);
      return MP.fonts.ensure([...new Set(layers.map((l) => l.font))], [...new Set(layers.map((l) => l.text).join(''))].join(''));
    },

    /**
     * A page as a canvas, `width` pixels wide: the picture, over it the layer that takes the lettering off, and on top
     * the translation. With `raw` it is the original.
     */
    async draw(chapter, page, { width = page.w, raw = false } = {}) {
      const blobs = page.blob ? [page.blob, page.clean] : await Promise.all(['raw', 'clean'].map((kind) => MP.store.getImage(chapter.id, page.id, kind)));
      const k = Math.min(1, width / page.w);
      const canvas = canvasOf(page.w * k, page.h * k);
      const ctx = canvas.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      for (const blob of raw ? blobs.slice(0, 1) : blobs) {
        if (!blob) continue;
        const picture = await createImageBitmap(blob);
        ctx.drawImage(picture, 0, 0, canvas.width, canvas.height);
        picture.close();
      }
      if (!raw) {
        ctx.scale(canvas.width / page.w, canvas.height / page.h);
        (page.layers || []).forEach((l) => MP.typeset.draw(ctx, l));
      }
      return canvas;
    },

    /** The finished pages as one file: 001.jpg, 002.jpg … `tell(n, total)` is called before each page. */
    async zip(chapter, tell) {
      await this.ready(chapter.pages);
      const files = [];
      for (const [i, page] of chapter.pages.entries()) {
        tell(i + 1, chapter.pages.length);
        files.push({ name: `${String(i + 1).padStart(3, '0')}.jpg`, blob: await blobOf(await this.draw(chapter, page), 'image/jpeg', 0.92) });
      }
      MP.download(await MP.zip(files), `${MP.fileName(chapter.title)}-${chapter.number}.zip`);
    },

    /** Puts a chapter from the workbench into the library, with a small picture of its first page as the cover. */
    async save(chapter) {
      const { id, pages } = chapter;
      const record = { ...chapter, pages: pages.map(({ id: page, name, w, h, layers }) => ({ id: page, name, w, h, layers: layers || [] })) };
      await MP.store.add(record, async () => {
        for (const page of pages) {
          await MP.store.putImage(id, page.id, 'raw', page.blob);
          if (page.clean) await MP.store.putImage(id, page.id, 'clean', page.clean);
        }
        await this.ready(pages.slice(0, 1));
        const first = await this.draw(chapter, pages[0], { width: 480 });
        const cover = canvasOf(480, 690);
        const k = Math.max(480 / first.width, 690 / first.height);
        cover.getContext('2d').drawImage(first, (480 - first.width * k) / 2, 0, first.width * k, first.height * k);
        await MP.store.putImage(id, 'cover', 'cover', await blobOf(cover, 'image/jpeg', 0.85));
      });
    },
  };
})((window.MP = window.MP || {}));
