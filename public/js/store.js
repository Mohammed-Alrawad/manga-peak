/*
 * store.js: chapters, their pictures and the files of the engines, all in the IndexedDB of this browser.
 * Nothing of this goes to the server.
 *
 * A chapter = { id, title, number, src, tgt, created, pages: [{ id, name, w, h, layers }] }. Layers are what
 * js/letter.js makes: a place, a text and how it looks. The pictures of a page are kept beside it: 'raw' as it was
 * uploaded, and 'clean', the transparent layer that takes the lettering off.
 */
(function (MP) {
  'use strict';

  const LISTS = ['chapters', 'images', 'models'];
  let opened = null;
  const open = () => (opened = opened || new Promise((yes, no) => {
    const ask = indexedDB.open('MangaPeak', 1);
    ask.onupgradeneeded = () => LISTS.forEach((name) => ask.result.createObjectStore(name));
    ask.onsuccess = () => yes(ask.result);
    ask.onerror = () => { opened = null; no(ask.error); };
  }));

  /** Runs one piece of work on a list and resolves to its answer. */
  async function run(name, mode, work) {
    const db = await open();
    return new Promise((yes, no) => {
      const job = db.transaction(name, mode);
      const ask = work(job.objectStore(name));
      job.oncomplete = () => yes(ask.result);
      job.onerror = job.onabort = () => no(job.error);
    });
  }
  const get = (name, key) => run(name, 'readonly', (s) => s.get(key));
  const put = (name, key, value) => run(name, 'readwrite', (s) => s.put(value, key));
  /** The keys of one chapter in the list of pictures all begin with its id. */
  const drop = (id) => Promise.all([run('chapters', 'readwrite', (s) => s.delete(id)), run('images', 'readwrite', (s) => s.delete(IDBKeyRange.bound(`${id}/`, `${id}/\uffff`)))]);

  MP.store = {
    /** All chapters, the newest first. */
    list: async () => (await run('chapters', 'readonly', (s) => s.getAll())).sort((a, b) => b.created.localeCompare(a.created)),
    chapter: (id) => get('chapters', id),
    remove: drop,
    /** Keeps a chapter: `pictures` puts its pictures there, then comes the record. Half a chapter does not stay. */
    async add(chapter, pictures) {
      try {
        await pictures();
        await put('chapters', chapter.id, chapter);
      } catch (e) {
        await drop(chapter.id).catch(() => {});
        MP.toast(MP.t(/quota/i.test(`${e && e.name}`) ? 'store.full' : 'store.fail'), 'error');
        throw e;
      }
    },
    /** `kind`: 'raw', 'clean' or 'cover'. */
    getImage: (id, page, kind) => get('images', `${id}/${page}/${kind}`),
    putImage: (id, page, kind, blob) => put('images', `${id}/${page}/${kind}`, blob),

    /** Files of the engines, by fingerprint. A failure here only means downloading again next time. */
    modelKeys: () => run('models', 'readonly', (s) => s.getAllKeys()).catch(() => []),
    getModel: (sha) => get('models', sha).catch(() => null),
    putModel: (sha, bytes) => put('models', sha, bytes).catch(() => {}),
  };
})((window.MP = window.MP || {}));
