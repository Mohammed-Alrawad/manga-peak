/*
 * read.js: shows a chapter, one page below the other. A page is drawn when it comes near the window, and leaves the
 * memory when it is far away again, so that long chapters open as quickly as short ones.
 */
(async function (MP) {
  'use strict';

  const { $, $$, t, esc } = MP;
  const id = new URLSearchParams(location.search).get('id') || '';
  const chapter = await MP.store.chapter(id).catch(() => null);
  if (!chapter) { $('#gone').hidden = false; return; }

  const name = `${chapter.title} · ${t('chapter', { n: chapter.number })}`;
  document.title = name;
  $('#title').textContent = name;
  await MP.chapter.ready(chapter.pages);

  const box = $('#pages');
  chapter.pages.forEach((p, i) => box.append(MP.html(`<figure style="aspect-ratio:${p.w} / ${p.h}" data-i="${i}" role="img" aria-label="${t('page', { n: i + 1, total: chapter.pages.length })}"></figure>`)));

  async function show(el) {
    const raw = $('#raw').checked;
    const canvas = await MP.chapter.draw(chapter, chapter.pages[el.dataset.i], { width: Math.ceil(el.clientWidth * devicePixelRatio), raw });
    if (el.near && raw === $('#raw').checked) el.replaceChildren(canvas);
  }
  const near = new IntersectionObserver((list) => list.forEach(({ target, isIntersecting }) => {
    target.near = isIntersecting;
    if (isIntersecting) show(target); else target.replaceChildren();
  }), { rootMargin: '1500px' });
  $$('figure', box).forEach((el) => near.observe(el));
  $('#raw').addEventListener('change', () => $$('figure', box).forEach((el) => { if (el.near) show(el); }));

  // The chapters before and after this one: those with the same title.
  const same = (c) => c.title.trim().toLowerCase() === chapter.title.trim().toLowerCase();
  const series = (await MP.store.list()).filter(same).sort((a, b) => a.number - b.number);
  const at = series.findIndex((c) => c.id === id);
  const link = (c, label) => (c ? `<a class="btn" href="read.php?id=${encodeURIComponent(c.id)}">${esc(label)} (${c.number})</a>` : '<span></span>');
  $('#turn').innerHTML = link(series[at - 1], t('previousChapter')) + link(series[at + 1], t('nextChapter'));
})((window.MP = window.MP || {}));
