/*
 * translate.js: runs the workbench: files come in, their pages are read, the visitor checks them (desk.js), they are
 * translated (ask.js, pipeline.js) and end in the library or in a ZIP file.
 */
(function (MP) {
  'use strict';

  const { $, t } = MP;
  const form = $('#files');
  const pages = [];
  let chapter = null; // from the moment on that its pages were read
  let tools = null;
  let saved = false;

  /** Says what is being done, and how far it is: a part from 0 to 1, or nothing when nobody knows. */
  function doing(text, part) {
    $('#work').hidden = !text;
    $('#doing').textContent = text || '';
    if (part === undefined) $('#part').removeAttribute('value'); else $('#part').value = part;
  }

  /* ---------- Files ---------- */

  function thumbs() {
    const list = $('#thumbs');
    list.hidden = !pages.length;
    list.innerHTML = pages.map(({ url }, i) => `<li><img src="${url}" alt="${t('page', { n: i + 1, total: pages.length })}"><button type="button" value="${i}" aria-label="${t('delete')}">×</button></li>`).join('');
    $('#scan').disabled = !pages.length;
  }
  async function take(files) {
    doing(t('opening'));
    await MP.files.read(files, { room: () => MP.CONFIG.maxFiles - pages.length, add: (page) => { pages.push({ ...page, url: URL.createObjectURL(page.blob) }); } });
    doing('');
    thumbs();
  }
  $('#thumbs').addEventListener('click', (e) => {
    if (!e.target.matches('button')) return;
    pages.splice(Number(e.target.value), 1).forEach(({ url }) => URL.revokeObjectURL(url));
    thumbs();
  });
  $('#pick').addEventListener('change', async (e) => { await take(e.target.files); e.target.value = ''; });
  ['dragover', 'dragleave', 'drop'].forEach((name) => $('#drop').addEventListener(name, (e) => {
    e.preventDefault();
    $('#drop').classList.toggle('is-over', name === 'dragover');
    if (name === 'drop') take(e.dataTransfer.files);
  }));
  $('#sample').addEventListener('click', async () => {
    const blob = await (await fetch('images/before.png')).blob();
    if ($('#tgt').value === 'en') $('#tgt').value = 'ar';
    $('#src').value = 'en';
    $('#title').value = $('#title').value || t('sample');
    take([new File([blob], 'sample.png', { type: blob.type })]);
  });

  /* ---------- Reading ---------- */

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const [title, src, tgt] = ['#title', '#src', '#tgt'].map((sel) => $(sel).value.trim());
    if (!title || src === tgt) { MP.toast(t(title ? 'same' : 'noTitle'), 'error'); $(title ? '#tgt' : '#title').focus(); return; }
    form.hidden = true;
    const mb = await MP.reader.missing(src);
    if (mb > 1) doing(t('first', { mb: Math.ceil(mb) }));
    tools = await MP.pipeline.tools(src, (done, total) => doing(t('loading', { part: Math.floor((done / total) * 100) }), done / total));
    if (!tools.reader) MP.toast(t('noReader'), 'error');
    for (const [i, page] of pages.entries()) {
      doing(t('reading', { n: i + 1, total: pages.length }), i / pages.length);
      try { await MP.pipeline.scan(page, tools); } catch (err) {
        console.error('[MangaPeak] page', i + 1, err);
        page.boxes = [];
        MP.toast(t(err.message === 'late' ? 'late' : 'broken', { n: i + 1 }), 'error');
      }
    }
    doing('');
    chapter = { id: MP.uid(), title: MP.plain(title, 80), number: Number($('#number').value) || 1, src, tgt, created: new Date().toISOString(), pages };
    $('#desk').hidden = false;
    MP.toast(t('found', { n: pages.reduce((n, p) => n + p.boxes.length, 0) }));
    MP.desk.open(chapter, tools, changed);
  });

  /* ---------- Translating ---------- */

  const open = () => pages.filter((p) => !p.done && MP.pipeline.chosen(p).length);
  function changed(corrected) {
    const n = open().reduce((sum, p) => sum + MP.pipeline.chosen(p).length, 0);
    const ready = !n && pages.some((p) => p.done);
    $('#go').hidden = ready;
    $('#save').hidden = $('#zip').hidden = !ready;
    $('#go').disabled = !n;
    $('#go').textContent = n ? t('go', { n }) : t('nothing');
    if (n || corrected) saved = false;
  }

  /** Runs some work with all buttons locked. */
  async function locked(work) {
    if (MP.desk.busy()) return;
    $('#desk').inert = true;
    try { await work(); } catch (e) {
      console.error('[MangaPeak]', e);
      MP.toast(t(/^server|fetch/i.test(e.message) ? 'offline' : 'failed'), 'error');
    } finally {
      $('#desk').inert = false;
      doing('');
    }
  }

  $('#go').addEventListener('click', () => locked(async () => {
    const told = new Set(); // what went wrong is said once
    const ask = {
      src: chapter.src, tgt: chapter.tgt, ai: !!$('#ai') && $('#ai').checked,
      report: (part) => { if (part < 1) doing(t('engine', { part: Math.floor(part * 100) }), part); },
      trouble: (key) => { if (!told.has(key)) MP.toast(t(key), 'error'); told.add(key); },
    };
    const list = open();
    try {
      for (const [i, page] of list.entries()) {
        doing(t('translating', { n: i + 1, total: list.length }), i / list.length);
        const before = pages.flatMap(MP.pipeline.chosen).filter((b) => b.out).slice(-8).map((b) => [b.src, b.out.text]);
        const answers = MP.ask.lines(MP.pipeline.open(page), { ...ask, before });
        answers.catch(() => {}); // it is dealt with below
        await MP.pipeline.erase(page);
        await MP.pipeline.rebuild(page);
        await MP.pipeline.translate(page, answers);
        await MP.pipeline.typeset(page, chapter.tgt);
        page.done = true;
      }
      MP.toast(t('done'), 'good');
    } finally {
      MP.pipeline.report(pages);
      await MP.desk.refresh();
    }
  }));

  /* ---------- Keeping it ---------- */

  $('#save').addEventListener('click', () => locked(async () => {
    await MP.chapter.save(chapter);
    saved = true;
    const own = pages.flatMap(MP.pipeline.chosen).filter((b) => b.out && b.out.by === 'own').map((b) => [b.src, b.out.text]);
    if (own.length) await MP.ask.remember(chapter.src, chapter.tgt, own);
    MP.toast(t('saved'), 'good', { label: t('read'), href: `read.php?id=${chapter.id}` });
  }));
  $('#zip').addEventListener('click', () => locked(() => MP.chapter.zip(chapter, (n, total) => doing(t('zipping', { n, total }), n / total))));
  $('#new').addEventListener('click', () => { location.href = 'translate.php'; });
  addEventListener('beforeunload', (e) => { if (chapter && !saved) e.preventDefault(); });
})((window.MP = window.MP || {}));
