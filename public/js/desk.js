/*
 * desk.js: the step between reading a page and changing anything on it.
 *
 * Every text that was found is shown twice: as a numbered box on the page, and as a card beside it. The visitor ticks
 * what to translate and corrects what was read. A box can be moved, pulled larger or smaller, deleted, or drawn around
 * a text that was missed, and what lies inside of it is read again. After the translation the cards hold that as well,
 * and a correction shows on the page at once.
 *
 * MP.desk.open(chapter, tools, changed) begins with the first page. `tools` are the readers for MP.pipeline, and
 * `changed()` is called after every change. A page whose boxes have changed is not `done` any more.
 */
(function (MP) {
  'use strict';

  const { $, $$, t, esc, clamp } = MP;
  const KINDS = ['say', 'note', 'text', 'fx'];
  const LEAST = 0.012; // the smallest side of a box, as a part of the width of the page
  const [paper, layer, cards, drawer] = ['#paper', '#boxes', '#texts', '#draw'].map((sel) => $(sel));

  let chapter = null;
  let tools = {};
  let changed = () => {};
  let at = 0; // the page on show
  let current = ''; // id of the selected box
  let view = 'raw'; // or 'done'
  let busy = false; // a box is being read
  let pull = null; // what the pointer holds: { way, b, from, rect, id, now }
  let keyed = null; // a box on its way by arrow keys: { b, rect }

  const page = () => chapter.pages[at];
  const boxOf = (id) => page().boxes.find((b) => b.id === id);
  const part = (v, all) => `${(v / all) * 100}%`;
  const place = ({ x, y, w, h }) => `left:${part(x, page().w)};top:${part(y, page().h)};width:${part(w, page().w)};height:${part(h, page().h)}`;

  /* ---------- Showing a page ---------- */

  const outline = (b, i) => `<button class="box" type="button" data-id="${b.id}" style="${place(b.text)}" aria-label="${esc(t('box', { n: i + 1, text: b.src || '…' }))}"><b>${i + 1}</b></button>`;
  const field = (name, label, text, hint = '') => `<textarea data-set="${name}" rows="2" dir="auto" spellcheck="false" aria-label="${label}" placeholder="${hint}">${esc(text)}</textarea>`;
  const card = (b, i) => `<li class="text" data-id="${b.id}">
      <label class="tick"><input type="checkbox" data-set="on" aria-label="${t('tick', { n: i + 1 })}"><b>${i + 1}</b></label>
      <img src="${b.crop}" alt="">
      ${field('src', t('text', { n: i + 1 }), b.src, t('type'))}
      ${MP.pipeline.told(b) ? field('told', t('told', { n: i + 1 }), b.out.text) : ''}
      <small>${!b.safe ? t('unsafe') : b.sure < 0.75 ? t('check') : ''}</small>
      <div><select data-set="kind">${KINDS.map((k) => `<option value="${k}"${k === b.kind ? ' selected' : ''}>${t(`kind.${k}`)}</option>`).join('')}</select>
        <label class="tick"><input type="checkbox" data-set="over"> ${t('over')}</label>
        <button class="link" type="button" data-drop aria-label="${t('remove', { n: i + 1 })}">${t('delete')}</button></div></li>`;

  function draw() {
    const { boxes } = page();
    layer.innerHTML = boxes.map(outline).join('');
    cards.innerHTML = boxes.map(card).join('') || `<li class="empty">${t('noText')}</li>`;
    $('#at').textContent = `${at + 1} / ${chapter.pages.length}`;
    $('#previous').disabled = !at;
    $('#next').disabled = at === chapter.pages.length - 1;
    mark();
  }

  /** Brings ticks, colours and the selection up to date. The cards stay, and with them whatever is being typed. */
  function mark() {
    [...$$('.box', layer), ...$$('.text', cards)].forEach((el) => {
      const b = boxOf(el.dataset.id);
      el.classList.toggle('is-off', !b.on);
      el.classList.toggle('is-current', b.id === current);
      if (el.matches('.box')) return;
      $('[data-set="on"]', el).checked = b.on;
      Object.assign($('[data-set="over"]', el), { checked: b.over, disabled: !!b.stuck });
    });
    paper.classList.toggle('is-done', view === 'done');
    $$('#view button').forEach((b) => { b.setAttribute('aria-pressed', String(b.value === view)); if (b.value === 'done') b.disabled = !page().done; });
    changed();
  }

  let ticket = 0;
  /** Paints the page. While it is being painted the last one stays, and only the newest counts. */
  async function paint() {
    const mine = ++ticket;
    const fresh = await MP.chapter.draw(chapter, page(), { width: 1400, raw: view === 'raw' });
    if (mine === ticket) $('canvas', paper).replaceWith(fresh);
  }

  function look(to) {
    view = to === 'done' && page().done ? 'done' : 'raw';
    mark();
    return paint();
  }

  function turn(to) {
    at = clamp(to, 0, chapter.pages.length - 1);
    current = '';
    paper.style.aspectRatio = `${page().w} / ${page().h}`;
    draw();
    return look(view);
  }

  function select(id, from) {
    current = id;
    mark();
    const el = id && $(`[data-id="${id}"]`, from === 'card' ? layer : cards);
    if (el) el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  /** The boxes of this page are not what was translated any more. Afterwards comes mark(), or draw() for other boxes. */
  function touch() {
    Object.assign(page(), { done: false, layers: [], clean: null });
    if (view === 'done') { view = 'raw'; paint(); }
  }

  /* ---------- Cards ---------- */

  const idOf = (e) => (e.target.closest('.text') || { dataset: {} }).dataset.id;

  async function correct(b, text) {
    b.out = { text: MP.plain(text), by: 'own' };
    const on = page();
    await MP.pipeline.typeset(on, chapter.tgt);
    changed(true);
    if (on === page() && view === 'done') paint();
  }
  let later = 0;
  cards.addEventListener('input', (e) => {
    const b = boxOf(idOf(e));
    const { set } = e.target.dataset;
    if (set === 'told') { clearTimeout(later); later = setTimeout(() => correct(b, e.target.value), 350); return; }
    if (set === 'src') MP.pipeline.setText(b, e.target.value.trim(), tools.src);
    if (set === 'kind') Object.assign(b, { kind: e.target.value, picked: true });
    if (set === 'on' || set === 'over') b[set] = e.target.checked;
    touch();
    mark();
  });
  cards.addEventListener('focusin', (e) => { const id = idOf(e); if (id && id !== current) select(id, 'card'); });
  cards.addEventListener('click', (e) => {
    if (e.target.closest('[data-drop]')) drop(boxOf(idOf(e)));
    else if (idOf(e) && !e.target.closest('label')) select(idOf(e), 'card');
  });

  function drop(b) {
    if (busy) return;
    page().boxes = page().boxes.filter((o) => o !== b);
    touch();
    draw();
  }

  /* ---------- Changing boxes ---------- */

  /** Reads what lies in a new place. Meanwhile nothing else can be moved. */
  async function reading(work) {
    if (busy) return;
    busy = true;
    paper.classList.add('is-busy');
    try {
      const box = await work();
      touch();
      draw();
      select(box.id);
    } catch (e) {
      console.error('[MangaPeak] could not read the box', e);
      MP.toast(t('boxFailed'), 'error');
      draw();
    } finally {
      busy = false;
      paper.classList.remove('is-busy');
      frame(null);
    }
  }
  const add = (rect) => reading(() => MP.pipeline.addBox(page(), rect, tools));
  const reshape = (b, rect) => reading(async () => { await MP.pipeline.reshape(page(), b, rect, tools); return b; });

  /** Shows where a box is being pulled to. */
  function frame(rect) {
    let el = $('.draft', paper);
    if (!rect) { if (el) el.remove(); return; }
    if (!el) { el = MP.html('<i class="draft"></i>'); paper.append(el); }
    el.style.cssText = place(rect);
  }

  const drawing = () => drawer.getAttribute('aria-pressed') === 'true';
  function arm(on) {
    drawer.setAttribute('aria-pressed', String(on));
    paper.classList.toggle('is-drawing', on);
  }
  drawer.addEventListener('click', (e) => {
    if (busy) return;
    if (view === 'done') look('raw');
    if (e.detail) { arm(!drawing()); return; }
    // Pressed with the keyboard: a box in the middle of what can be seen. Arrows move it from there.
    const { w, h } = page();
    const { top, height } = paper.getBoundingClientRect();
    add({ x: w * 0.35, y: clamp((innerHeight / 2 - top) / height, 0.1, 0.85) * h, w: w * 0.3, h: w * 0.12 });
  });

  /** The place of a pointer on the page. */
  function spot(e) {
    const r = paper.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1) * page().w, clamp((e.clientY - r.top) / r.height, 0, 1) * page().h];
  }
  const holds = ({ x, y, w, h }, [px, py], more = 0) => px >= x - more && px <= x + w + more && py >= y - more && py <= y + h + more;
  /** The box below a point: the smallest that holds it. */
  const hit = (point) => page().boxes.filter((b) => holds(b.text, point)).sort((a, b) => a.text.w * a.text.h - b.text.w * b.text.h)[0];

  /** Which part of the selected box is held: a side like 'n', a corner like 'nw', the whole of it ('move'), or nothing. */
  function gripAt(point, finger) {
    const b = boxOf(current);
    const reach = ((finger ? 20 : 8) * page().w) / paper.offsetWidth;
    if (!b || !holds(b.text, point, reach)) return '';
    const { x, y, w, h } = b.text;
    const side = (p, from, size, names) => { const deep = Math.min(reach, size / 4); return p < from + deep ? names[0] : p > from + size - deep ? names[1] : ''; };
    return side(point[1], y, h, 'ns') + side(point[0], x, w, 'we') || 'move';
  }

  /** The rectangle that a pull has led to. */
  function pulled({ way, from, rect }, [x, y]) {
    const { w: W, h: H } = page();
    if (way === 'draw') return { x: Math.min(x, from[0]), y: Math.min(y, from[1]), w: Math.abs(x - from[0]), h: Math.abs(y - from[1]) };
    const [dx, dy] = [x - from[0], y - from[1]];
    if (way === 'move') return { ...rect, x: clamp(rect.x + dx, 0, W - rect.w), y: clamp(rect.y + dy, 0, H - rect.h) };
    let [l, u, r, b] = [rect.x, rect.y, rect.x + rect.w, rect.y + rect.h];
    if (way.includes('w')) l = clamp(l + dx, 0, r - W * LEAST);
    if (way.includes('e')) r = clamp(r + dx, l + W * LEAST, W);
    if (way.includes('n')) u = clamp(u + dy, 0, b - W * LEAST);
    if (way.includes('s')) b = clamp(b + dy, u + W * LEAST, H);
    return { x: l, y: u, w: r - l, h: b - u };
  }

  // A mouse moves the box it is on, and draws a new one from empty ground. A finger scrolls the page, unless it is on
  // the selected box or the button for drawing was pressed.
  paper.addEventListener('pointerdown', (e) => {
    if (busy || view === 'done' || e.button || !e.isPrimary) return;
    const finger = e.pointerType !== 'mouse';
    const from = spot(e);
    const grip = drawing() ? '' : gripAt(from, finger);
    const b = grip ? boxOf(current) : drawing() ? null : hit(from);
    if (finger && !grip && !drawing()) return;
    pull = { way: grip || (b ? 'move' : 'draw'), b, from, rect: b && b.text, id: e.pointerId, start: [e.clientX, e.clientY], now: null };
  });
  addEventListener('pointermove', (e) => {
    if (!pull || e.pointerId !== pull.id) return;
    if (!pull.now && Math.hypot(e.clientX - pull.start[0], e.clientY - pull.start[1]) < 5) return;
    pull.now = pulled(pull, spot(e));
    frame(pull.now);
  });
  function release(e) {
    if (!pull || e.pointerId !== pull.id) return;
    const { way, b, now } = pull;
    pull = null;
    if (!now) return; // a click, see below
    if (e.type === 'pointerup' && way !== 'draw') reshape(b, now);
    else if (e.type === 'pointerup' && Math.min(now.w, now.h) > page().w * LEAST) { arm(false); add(now); } else frame(null);
  }
  addEventListener('pointerup', release);
  addEventListener('pointercancel', release);
  paper.addEventListener('click', (e) => { if (!busy) select((e.detail ? hit(spot(e)) : boxOf(e.target.dataset.id) || {})?.id || ''); });

  // Keyboard: arrows move a box, with Shift they change its size, Enter reads it, Delete takes it away.
  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  function land() {
    const it = keyed;
    keyed = null;
    if (it) reshape(it.b, it.rect);
  }
  layer.addEventListener('keydown', (e) => {
    const b = boxOf(e.target.dataset.id);
    if (!b || busy || view === 'done') return;
    const way = ARROWS[e.key];
    if (way) {
      const { w, h } = page();
      const r = keyed ? keyed.rect : b.text;
      const [dx, dy] = way.map((v) => v * w * 0.01);
      const rect = e.shiftKey ? { ...r, w: clamp(r.w + dx, w * LEAST, w - r.x), h: clamp(r.h + dy, w * LEAST, h - r.y) } : { ...r, x: clamp(r.x + dx, 0, w - r.w), y: clamp(r.y + dy, 0, h - r.h) };
      keyed = { b, rect };
      frame(rect);
    } else if (e.key === 'Enter' && keyed) land();
    else if (e.key === 'Escape' && keyed) { keyed = null; frame(null); } else if (e.key === 'Delete') { keyed = null; frame(null); drop(b); } else return;
    e.preventDefault();
  });
  layer.addEventListener('focusout', land);

  $('#previous').addEventListener('click', () => { if (!busy) turn(at - 1); });
  $('#next').addEventListener('click', () => { if (!busy) turn(at + 1); });
  $('#view').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) look(b.value); });

  MP.desk = {
    open(what, readers, tell) {
      [chapter, tools, changed] = [what, readers, tell];
      view = 'raw';
      $('.pager').hidden = chapter.pages.length < 2;
      return turn(0);
    },
    /** Shows this page anew after all pages were translated. */
    refresh() { draw(); return look('done'); },
    busy: () => busy,
  };
})((window.MP = window.MP || {}));
