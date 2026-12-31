/*
 * library.js: the shelf with the chapters of this browser.
 */
(async function (MP) {
  'use strict';

  const { $, t, esc } = MP;
  const shelf = $('#shelf');

  const book = ({ id, title, number, pages }) => MP.html(`<li class="card book">
      <a href="read.php?id=${encodeURIComponent(id)}"><img alt=""><b dir="auto">${esc(title)}</b></a>
      <small>${t('chapter', { n: number })} · ${t('pages', { n: pages.length })}</small>
      <div><button class="link" type="button" data-zip>${t('zip')}</button><button class="link" type="button" data-drop>${t('delete')}</button></div></li>`);

  const chapters = await MP.store.list().catch(() => { MP.toast(t('store.fail'), 'error'); return []; });
  $('#empty').hidden = !!chapters.length;
  for (const chapter of chapters) {
    const el = book(chapter);
    shelf.append(el);
    MP.store.getImage(chapter.id, 'cover', 'cover').then((blob) => { if (blob) $('img', el).src = URL.createObjectURL(blob); });
    $('[data-zip]', el).addEventListener('click', async (e) => {
      const button = e.currentTarget;
      button.disabled = true;
      try { await MP.chapter.zip(chapter, (n, total) => { button.textContent = t('zipping', { n, total }); }); } catch (err) { console.error(err); MP.toast(t('failed'), 'error'); }
      button.textContent = t('zip');
      button.disabled = false;
    });
    $('[data-drop]', el).addEventListener('click', async () => {
      if (!window.confirm(t('sure', { title: chapter.title, n: chapter.number }))) return;
      await MP.store.remove(chapter.id);
      el.remove();
      $('#empty').hidden = !!shelf.children.length;
    });
  }
})((window.MP = window.MP || {}));
