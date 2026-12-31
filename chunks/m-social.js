'use strict';

/* ==========================================================
   ДРУЗІ БЕЗ СЕРВЕРА. Гравець ділиться посиланням-карткою свого героя (зірки, ступінь, одяг, значки),
   а друг додає її у вкладку «Друзі» вікна «Успіхи». Картка — знімок на момент пересилання.
   Пам'ять: одна компактна картка ≈ 250–400 байт на друга, максимум FRIENDS_MAX = 35 (≈ 12 КБ).
   Картка = масив: [версія, id, прізвисько, герой, зірки, [одяг], маска значків (base36), [[гаманець, зірки]…], день]
   Значки кодуються за номером в ACHIEVEMENTS (тому новий значок — лише в КІНЕЦЬ списку).
   Окремий ключ localStorage 'math-owl-friends' — збереження гри не змінюється.
   ========================================================== */
const friendsKey = () => profKey('math-owl-friends');
const FRIENDS_MAX = 35;
const FR = { store: null, open: null };

function frLoad() {
  if (FR.store) return FR.store;
  let s = null;
  try { s = JSON.parse(kvGet(friendsKey())); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  if (typeof s.id !== 'string' || s.id.length < 6) s.id = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 5);
  if (typeof s.nick !== 'string') s.nick = '';
  s.f = Array.isArray(s.f) ? s.f.filter((c) => Array.isArray(c) && c[1]).slice(0, FRIENDS_MAX) : [];
  FR.store = s;
  return s;
}
function frSave() { kvSet(friendsKey(), JSON.stringify(FR.store)); }

const frDay = () => Math.floor(Date.now() / 864e5);
const frClean = (t) => String(t || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const frNick = () => frLoad().nick || (CHAR.def ? CHAR.def.name.nom : 'Гравець');

/* ---------- Картка ---------- */
function frMask() {
  let m = 0n;
  ACHIEVEMENTS.forEach((a, i) => { if (G.badges[a.id]) m |= 1n << BigInt(i); });
  return m.toString(36);
}
function frMyCard() {
  const wallets = NODE_LIST.filter((n) => n.wallet && n.id !== ROOT_ID)
    .map((n) => [n.id, nodeStats(n.id).stars]).filter((w) => w[1] > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 4);
  return [1, frLoad().id, frNick(), CHAR.id, totalStars(), G.worn.slice(0, 12), frMask(), wallets, frDay(), G.looks[CHAR.id] || 0];
}

const frB64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const frUnB64 = (b) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
const frEncode = (card) => frB64(JSON.stringify(card));

/* Перевірка чужої картки: усе, що не схоже на правду, відкидаємо */
function frDecode(code) {
  try {
    const c = JSON.parse(frUnB64(code));
    if (!Array.isArray(c) || c[0] !== 1) return null;
    const id = String(c[1] || '').replace(/[^a-z0-9]/g, '').slice(0, 12);
    const stars = Math.max(0, Math.min(99999, parseInt(c[4], 10) || 0));
    if (id.length < 6) return null;
    const worn = (Array.isArray(c[5]) ? c[5] : []).filter((k) => typeof k === 'string' && ITEM_BY_ID[k]).slice(0, 12);
    const mask = /^[0-9a-z]{1,20}$/.test(String(c[6])) ? String(c[6]) : '0';
    const wallets = (Array.isArray(c[7]) ? c[7] : []).filter((w) => Array.isArray(w) && typeof w[0] === 'string' && NODES[w[0]])
      .map((w) => [w[0], Math.max(0, Math.min(99999, parseInt(w[1], 10) || 0))]).slice(0, 4);
    return [1, id, frClean(c[2]) || 'Друг', CHARACTER_BY_ID[c[3]] ? c[3] : (CHARACTER_BY_ID.owl ? 'owl' : CHARACTERS[0].id), stars, worn, mask, wallets, parseInt(c[8], 10) || frDay(), [1, 2].includes(c[9]) ? c[9] : 0];
  } catch (e) { return null; }
}

const frBadges = (card) => {
  let m = 0n; try { m = BigInt.asUintN(64, [...String(card[6])].reduce((a, ch) => a * 36n + BigInt(parseInt(ch, 36)), 0n)); } catch (e) { m = 0n; }
  return ACHIEVEMENTS.filter((a, i) => (m >> BigInt(i)) & 1n);
};
const frStage = (card) => { const def = CHARACTER_BY_ID[card[3]] || CHARACTERS[0]; return { def, stage: stageFor(def, card[4]) }; };
const frLink = (card) => location.href.split('#')[0] + '#f=' + frEncode(card);

/* ---------- Малюнок героя друга (окремий від головного #char-art) ---------- */
function frArt(card, cls) {
  const { def } = frStage(card);
  if (def.loaded) return frArtBuild(card, cls);
  /* помічник друга ще не підвантажений: віддаємо порожній малюнок, а коли файл прийде — наповнюємо його */
  const holder = document.createElementNS(SVG_NS, 'svg');
  holder.setAttribute('viewBox', '0 -20 200 250');
  holder.setAttribute('class', 'char ' + (cls || ''));
  ensureCharacter(def.id).catch((e) => console.warn(e.message)).then(() => { def.loaded = def.loaded || 'failed'; const real = frArtBuild(card, cls); while (real.firstChild) holder.appendChild(real.firstChild); });
  return holder;
}
function frArtBuild(card, cls) {
  const { def, stage } = frStage(card);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 -20 200 250');
  svg.setAttribute('class', 'char ' + (cls || ''));
  const root = document.createElementNS(SVG_NS, 'g');
  const sc = stage.scale || 1;
  root.setAttribute('transform', `translate(100 222) scale(${sc}) translate(-100 -222)`);
  const body = document.createElementNS(SVG_NS, 'g');
  if (card[9]) body.setAttribute('filter', `url(#look${card[9]})`);
  parseSvg(def.svg).forEach((n) => body.appendChild(n));
  root.appendChild(body);
  if (stage.extra) { const ex = document.createElementNS(SVG_NS, 'g'); parseSvg(stage.extra).forEach((n) => ex.appendChild(n)); root.appendChild(ex); }
  svg.appendChild(root);
  const addItems = () => card[5].forEach((k) => {
    const it = ITEM_BY_ID[k];
    if (!it || !artOf(it) || root.querySelector('.acc-' + k)) return;
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('class', 'acc on acc-' + k);
    const tr = accTransform(def, it);
    if (tr) g.setAttribute('transform', tr);
    parseSvg(artOf(it)).forEach((n) => g.appendChild(n));
    root.appendChild(g);
  });
  addItems();
  const miss = card[5].filter((k) => ITEM_BY_ID[k] && !artOf(ITEM_BY_ID[k]));
  if (miss.length) ensureItemArt(miss).then(addItems);    // малюнки одягу підвантажуються лише для друзів, яких відкрили
  return svg;
}

/* ---------- Додавання друга ---------- */
function frAdd(card) {
  const st = frLoad();
  const i = st.f.findIndex((c) => c[1] === card[1]);
  if (i >= 0) { st.f[i] = card; frSave(); return 'updated'; }
  if (st.f.length >= FRIENDS_MAX) return 'full';
  st.f.push(card); frSave(); return 'added';
}

function frAgo(day) {
  const d = frDay() - day;
  return d <= 0 ? 'сьогодні' : d === 1 ? 'вчора' : d < 5 ? `${d} дні тому` : `${d} днів тому`;
}

/* Розділ «Друзі» у вікні «Успіхи» */
function renderFriends(body) {
  const st = frLoad();
  const mine = frMyCard();
  body.appendChild(elx('h3', 'st-h', `👥 Друзі: ${st.f.length} з ${FRIENDS_MAX}`));
  const sec = elx('div', 'fr-box');
  /* рейтинг: я + друзі за зірками */
  const rows = st.f.map((c) => ({ c, me: false })).concat([{ c: mine, me: true }]).sort((a, b) => b.c[4] - a.c[4]);
  const list = elx('div', 'fr-list');
  rows.forEach((r, i) => list.appendChild(frRow(r.c, r.me, i + 1, mine[4])));
  sec.appendChild(list);
  if (!st.f.length) sec.appendChild(elx('div', 'fr-empty', 'Поки що друзів немає. Надішли своє посилання — і попроси надіслати тобі своє!'));
  body.appendChild(sec);
}

/* «Поділитися героєм»: прізвисько + кнопки. У вікні «Успіхи» стоїть унизу, щоб не відволікати від успіхів;
   те саме дублюється в меню гравця (див. family.js → renderMeMenu) */
function renderShareBox(body) {
  const st = frLoad();
  body.appendChild(elx('h3', 'st-h', '📤 Поділитися героєм'));
  const sec = elx('div', 'fr-box');
  const meRow = elx('div', 'fr-me');
  const nick = document.createElement('input');
  nick.className = 'fr-nick'; nick.maxLength = 14; nick.placeholder = 'Моє прізвисько'; nick.value = st.nick;
  nick.setAttribute('aria-label', 'Моє прізвисько');
  nick.addEventListener('change', () => { st.nick = frClean(nick.value); nick.value = st.nick; frSave(); });
  meRow.appendChild(nick);
  meRow.appendChild(elx('div', 'fr-note', 'Пиши прізвисько, а не справжнє ім’я. Друзі побачать лише те, що ти їм надішлеш.'));
  const btns = elx('div', 'fr-btns');
  const share = elx('button', 'mini-btn fr-share', '📤 Поділитися героєм'); share.type = 'button';
  const copy = elx('button', 'mini-btn', '📋 Копіювати посилання'); copy.type = 'button';
  const msg = elx('div', 'fr-msg'); msg.setAttribute('role', 'status');
  share.addEventListener('click', () => { SFX.click(); shareInvite({ kind: 'manual' }, msg); });
  copy.addEventListener('click', () => { SFX.click(); frCopyLink(msg); });
  btns.appendChild(share); btns.appendChild(copy);
  meRow.appendChild(btns); meRow.appendChild(msg);
  sec.appendChild(meRow);
  body.appendChild(sec);
}

/* копіює посилання на мого героя; якщо буфер недоступний — показує посилання для ручного копіювання */
async function frCopyLink(msg) {
  const url = frLink(frMyCard());
  try { await navigator.clipboard.writeText(url); msg.textContent = '✅ Посилання скопійовано!'; return; } catch (e) { /* нижче */ }
  const inp = document.createElement('input'); inp.className = 'fr-link'; inp.readOnly = true; inp.value = url;
  msg.textContent = 'Скопіюй посилання і надішли другові:'; msg.appendChild(inp); inp.focus(); inp.select();
}

function frRow(c, isMe, place, myStars) {
  const { def, stage } = frStage(c);
  const row = elx('div', 'fr-row' + (isMe ? ' me' : ''));
  const head = elx('button', 'fr-head'); head.type = 'button';
  head.appendChild(elx('span', 'fr-place', place === 1 ? '🥇' : place === 2 ? '🥈' : place === 3 ? '🥉' : String(place)));
  head.appendChild(frArt(c, 'fr-mini'));
  const info = elx('span', 'fr-info');
  info.appendChild(elx('span', 'fr-name', `${c[2]}${isMe ? ' (я)' : ''}`));
  info.appendChild(elx('span', 'fr-sub', `${def.icon} ${stage.title} · 🏅 ${frBadges(c).length}`));
  head.appendChild(info);
  const right = elx('span', 'fr-stars', `⭐ ${c[4]}`);
  if (!isMe) {
    const d = c[4] - myStars;
    right.appendChild(elx('small', d > 0 ? 'ahead' : 'behind', d > 0 ? `попереду на ${d}` : d < 0 ? `ти попереду на ${-d}` : 'нарівні'));
  }
  head.appendChild(right);
  row.appendChild(head);

  const det = elx('div', 'fr-det'); det.hidden = FR.open !== c[1];
  head.addEventListener('click', () => { SFX.click(); FR.open = FR.open === c[1] ? null : c[1]; renderStatus(); });
  if (!det.hidden) {
    const big = frArt(c, 'fr-big');
    det.appendChild(big);
    const t = elx('div', 'fr-det-info');
    if (c[7].length) t.appendChild(elx('div', 'fr-line', c[7].map((w) => `${NODES[w[0]].icon} ${NODES[w[0]].title}: ${w[1]} ⭐`).join('  ·  ')));
    const bs = frBadges(c);
    t.appendChild(elx('div', 'fr-line', bs.length ? 'Значки: ' + bs.map((a) => a.icon).join(' ') : 'Значків поки немає'));
    t.appendChild(elx('div', 'fr-line', c[5].length ? 'Одяг: ' + c[5].map((k) => `${ITEM_BY_ID[k].icon} ${ITEM_BY_ID[k].name}`).join(', ') : 'Без аксесуарів'));
    if (!isMe) {
      t.appendChild(elx('div', 'fr-line muted', `Оновлено: ${frAgo(c[8])}. Щоб побачити нові успіхи, попроси друга надіслати посилання ще раз.`));
      const del = elx('button', 'mini-btn fr-del', '🗑 Видалити з друзів'); del.type = 'button';
      let sure = false;
      del.addEventListener('click', () => {
        if (!sure) { sure = true; del.textContent = 'Точно видалити? Натисни ще раз'; return; }
        const st = frLoad(); st.f = st.f.filter((x) => x[1] !== c[1]); frSave(); FR.open = null; SFX.click(); renderStatus();
      });
      t.appendChild(del);
    }
    det.appendChild(t);
  }
  row.appendChild(det);
  return row;
}

/* ---------- Отримання посилання від друга ---------- */
function frHandleHash() {
  const m = /^#f=([A-Za-z0-9_-]+)$/.exec(location.hash || '');
  if (!m) return;
  try { history.replaceState(null, '', location.href.split('#')[0]); } catch (e) { /* ігноруємо */ }
  const card = frDecode(m[1]);
  const box = $('friend-body');
  box.innerHTML = '';
  if (!card) { box.appendChild(elx('p', 'fr-note', 'Це посилання не схоже на картку друга. Попроси надіслати ще раз.')); openModal('modal-friend'); return; }
  const st = frLoad();
  const own = card[1] === st.id;
  const known = st.f.some((c) => c[1] === card[1]);
  const full = !known && st.f.length >= FRIENDS_MAX;
  const { def, stage } = frStage(card);
  box.appendChild(frArt(card, 'fr-big center'));
  box.appendChild(elx('div', 'fr-name big', `${card[2]}`));
  box.appendChild(elx('div', 'fr-sub', `${def.icon} ${stage.title} · ⭐ ${card[4]} · 🏅 ${frBadges(card).length}`));
  const res = elx('div', 'fr-msg');
  const go = elx('button', 'big-btn', own ? 'Це ти! 🙂' : known ? '🔄 Оновити картку' : '➕ Додати в друзі'); go.type = 'button';
  if (own) go.disabled = true;
  if (full) { go.disabled = true; res.textContent = `У тебе вже ${FRIENDS_MAX} друзів. Видали когось у «Успіхи» і відкрий посилання ще раз.`; }
  go.addEventListener('click', () => {
    SFX.click();
    const r = frAdd(card);
    res.textContent = r === 'added' ? '🎉 Тепер ви друзі! Дивись у «Успіхи».' : r === 'updated' ? '✅ Картку оновлено!' : 'Місця немає.';
    go.disabled = true;
    if (r !== 'full') { SFX.correct(); celebrate(null, false); }
  });
  box.appendChild(go);
  box.appendChild(res);
  openModal('modal-friend');
}

function initFriends() {
  frLoad();
  frHandleHash();
  window.addEventListener('hashchange', frHandleHash);
}

/* ==========================================================
   ГРАВЦІ І БАТЬКИ: вікно «Хто грає?» та «Для батьків» (без сервера).
   Дані та перемикання профілів — lib/profiles.js. Тут лише екрани.
   • «Хто грає?» — картки гравців, ➕ новий гравець. Дитина може перемикатись і додавати сама.
   • «Для батьків» — довідка по кожному, перейменування, файл, видалення, PIN, копія всієї родини.
     Вхід: PIN (якщо задано), інакше дорослий приклад. «Забув PIN» — теж через приклад.
   ========================================================== */
const FAM = { view: 'pick', unlocked: false, editId: '', confirmId: '', msg: '', gate: null, pinMode: '' };

const famText = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; e.textContent = text; return e; };
function famBtn(label, cls, fn) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = cls || 'big-btn alt'; b.textContent = label;
  b.addEventListener('click', () => { SFX.click(); fn(); });
  return b;
}
const famDays = (k) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return 'ще не грав(ла)';
  const diff = Math.round((new Date(dayKey(new Date())) - new Date(k)) / 864e5);
  return diff <= 0 ? 'сьогодні' : diff === 1 ? 'вчора' : diff + ' дн. тому';
};

function famOpen(view) {
  FAM.view = view || 'pick';
  FAM.msg = '';
  famRender();
  openModal('modal-family');
}
function famClose() { FAM.unlocked = false; FAM.confirmId = ''; closeModal('modal-family'); renderMeBtn(); }

/* ---------- Єдине меню гравця: гравці · прогрес · поділитися · для батьків · колір сайту ---------- */
function renderMeMenu() {
  const m = $('menu-me');
  m.innerHTML = '';
  m.classList.add('dd-compact');                      // без прокрутки: гравці й дії в дві колонки, див. .dd-compact у style.css
  const item = (icon, label, fn, cls) => {
    const b = famText('button', 'dd-item' + (cls ? ' ' + cls : ''), `${icon} ${label}`);
    b.type = 'button';
    b.addEventListener('click', () => { ddClose(); fn(); });
    return b;
  };
  m.appendChild(famText('div', 'dd-title', 'Хто грає'));
  const cur = profCurrent();
  const players = famText('div', 'dd-two', '');
  profStore().list.forEach((p) => {
    const sm = profSummary(p.id);
    players.appendChild(item(p.ava, `${profName(p)}${sm.has ? ' · ⭐ ' + sm.stars : ''}${p.id === cur ? ' ✓' : ''}`, () => { if (p.id !== cur) profSwitch(p.id); }, p.id === cur ? 'on' : ''));
  });
  if (profStore().list.length < PROFILES_MAX) players.appendChild(item('➕', 'Новий гравець', () => famOpen('create')));
  m.appendChild(players);
  m.appendChild(famText('hr', 'dd-sep', ''));
  const acts = famText('div', 'dd-two', '');
  acts.appendChild(item('💾', 'Мій прогрес', () => openProgress()));
  const sh = famText('button', 'dd-item', '📤 Поділитися');
  sh.type = 'button';
  const msg = famText('div', 'fr-msg dd-msg', '');
  msg.setAttribute('role', 'status');
  sh.addEventListener('click', (e) => { e.stopPropagation(); shareInvite({ kind: 'manual' }, msg); });
  acts.appendChild(sh);
  acts.appendChild(item('🔒', 'Для батьків', () => { FAM.unlocked = false; FAM.gate = null; famOpen('gate'); }));
  acts.appendChild(item('🔄', 'Оновити гру', () => forceUpdate()));
  m.appendChild(acts);
  m.appendChild(msg);
  m.appendChild(famText('hr', 'dd-sep', ''));
  const theme = famText('div', 'dd-theme', '');
  theme.appendChild(famText('span', 'dd-title', '🎨 Колір'));
  theme.appendChild(themePickerRow());
  m.appendChild(theme);
  m.appendChild(famText('div', 'dd-ver', 'Версія гри: ' + APP_VERSION));
}

function famAvatarPicker(selected, onPick) {
  const row = el('div', 'fam-avas');
  row.setAttribute('role', 'radiogroup');
  PROFILE_AVATARS.forEach((a) => {
    const b = famText('button', 'fam-ava' + (a === selected.v ? ' on' : ''), a);
    b.type = 'button';
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(a === selected.v));
    b.addEventListener('click', () => {
      selected.v = a;
      row.querySelectorAll('.fam-ava').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', String(x === b)); });
      if (onPick) onPick(a);
    });
    row.appendChild(b);
  });
  return row;
}

function famRender() {
  const box = $('family-body');
  box.innerHTML = '';
  const title = $('family-title');
  const views = { pick: famPick, create: famCreate, gate: famGate, parent: famParent, edit: famEdit };
  (views[FAM.view] || famPick)(box, title);
  if (FAM.msg) box.appendChild(famText('p', 'fam-msg', FAM.msg));
}

/* ---------- Хто грає? ---------- */
function famPick(box, title) {
  title.textContent = 'Хто грає?';
  const grid = el('div', 'fam-grid');
  const cur = profCurrent();
  profStore().list.forEach((p) => {
    const sm = profSummary(p.id);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'fam-card' + (p.id === cur ? ' on' : '');
    b.appendChild(famText('span', 'fam-card-ava', p.ava));
    b.appendChild(famText('span', 'fam-card-name', profName(p)));
    b.appendChild(famText('span', 'fam-card-sub', sm.has ? `⭐ ${sm.stars}` : 'новий'));
    b.addEventListener('click', () => { SFX.click(); if (p.id === cur) famClose(); else profSwitch(p.id); });
    grid.appendChild(b);
  });
  box.appendChild(grid);
  const row = el('div', 'win-buttons');
  if (profStore().list.length < PROFILES_MAX) row.appendChild(famBtn('➕ Новий гравець', 'big-btn', () => { FAM.view = 'create'; famRender(); }));
  row.appendChild(famBtn('🔒 Для батьків', 'big-btn alt', () => { FAM.view = FAM.unlocked ? 'parent' : 'gate'; FAM.gate = null; famRender(); }));
  box.appendChild(row);
}

/* ---------- Новий гравець ---------- */
function famCreate(box, title) {
  title.textContent = 'Новий гравець';
  const sel = { v: PROFILE_AVATARS[(profStore().list.length) % PROFILE_AVATARS.length] };
  const inp = document.createElement('input');
  inp.className = 'fr-nick fam-name'; inp.maxLength = 14; inp.placeholder = 'Як тебе звати?';
  inp.setAttribute('aria-label', "Ім'я або прізвисько");
  box.appendChild(inp);
  box.appendChild(famText('p', 'fam-hint', 'Обери картинку:'));
  box.appendChild(famAvatarPicker(sel));
  const go = () => {
    const id = profCreate(inp.value, sel.v);
    if (!id) { FAM.msg = 'Місць більше немає 🙂'; famRender(); return; }
    profSwitch(id);
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go(); });
  const row = el('div', 'win-buttons');
  row.appendChild(famBtn('Почати ✔', 'big-btn', go));
  row.appendChild(famBtn('Назад', 'big-btn alt', () => { FAM.view = 'pick'; famRender(); }));
  box.appendChild(row);
  setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 50);
}

/* ---------- Вхід для дорослих ---------- */
function famGate(box, title) {
  title.textContent = 'Для батьків';
  const usePin = profHasPin() && !(FAM.gate && FAM.gate.math);
  if (!usePin) {
    if (!FAM.gate) FAM.gate = { math: true };
    if (!FAM.gate.a) { FAM.gate.a = 12 + Math.floor(Math.random() * 8); FAM.gate.b = 3 + Math.floor(Math.random() * 7); }
  }
  box.appendChild(famText('p', 'fam-hint', usePin ? 'Введіть PIN-код (4 цифри):' : `Дорослий вхід: скільки буде ${FAM.gate.a} × ${FAM.gate.b}?`));
  const inp = document.createElement('input');
  inp.className = 'fr-nick fam-pin'; inp.inputMode = 'numeric'; inp.maxLength = usePin ? 4 : 3; inp.autocomplete = 'off';
  if (usePin) inp.type = 'password';
  box.appendChild(inp);
  const ok = () => {
    const v = inp.value.trim();
    const pass = usePin ? profCheckPin(v) : Number(v) === FAM.gate.a * FAM.gate.b;
    if (pass) {
      FAM.unlocked = true;
      if (!usePin && FAM.gate.reset) { profSetPin(''); FAM.msg = 'PIN скинуто — задайте новий.'; }
      FAM.view = 'parent'; FAM.gate = null;
    } else { FAM.msg = 'Не збігається — спробуйте ще 🙂'; if (!usePin) delete FAM.gate.a; }
    famRender();
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
  const row = el('div', 'win-buttons');
  row.appendChild(famBtn('Увійти', 'big-btn', ok));
  row.appendChild(famBtn('Назад', 'big-btn alt', () => { FAM.view = 'pick'; FAM.gate = null; famRender(); }));
  box.appendChild(row);
  if (usePin) {
    const f = famBtn('Забув PIN', 'mini-btn', () => { FAM.gate = { math: true, reset: true }; famRender(); });
    box.appendChild(f);
  }
  setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 50);
}

/* ---------- Панель батьків ---------- */
function famParent(box, title) {
  title.textContent = 'Для батьків';
  const list = el('div', 'fam-rows');
  profStore().list.forEach((p) => {
    const sm = profSummary(p.id);
    const row = el('div', 'fam-row' + (p.id === profCurrent() ? ' on' : ''));
    row.appendChild(famText('div', 'fam-row-ava', p.ava));
    const info = el('div', 'fam-row-info');
    info.appendChild(famText('div', 'fam-row-name', profName(p) + (p.id === profCurrent() ? ' · зараз грає' : '')));
    info.appendChild(famText('div', 'fam-row-sub', sm.has
      ? `⭐ ${sm.stars} · рівнів пройдено ${sm.done} (на 3⭐: ${sm.three}) · значків ${sm.badges} · серія ${sm.streak} дн. · востаннє: ${famDays(sm.last)}`
      : 'ще не починав(ла)'));
    row.appendChild(info);
    const act = el('div', 'fam-row-act');
    act.appendChild(famBtn('✏️', 'mini-btn', () => { FAM.editId = p.id; FAM.view = 'edit'; famRender(); }));
    act.lastChild.setAttribute('aria-label', 'Змінити ім’я');
    act.appendChild(famBtn('💾', 'mini-btn', () => famSaveFile(p.id)));
    act.lastChild.setAttribute('aria-label', 'Зберегти прогрес у файл');
    if (profStore().list.length > 1) {
      act.appendChild(famBtn('🗑', 'mini-btn', () => { FAM.confirmId = FAM.confirmId === p.id ? '' : p.id; famRender(); }));
      act.lastChild.setAttribute('aria-label', 'Видалити гравця');
    }
    row.appendChild(act);
    list.appendChild(row);
    if (FAM.confirmId === p.id) {
      const c = el('div', 'fam-confirm');
      c.appendChild(famText('span', '', `Видалити «${profName(p)}» разом з усім прогресом? Це не можна скасувати.`));
      c.appendChild(famBtn('Так, видалити', 'mini-btn danger', () => { const id = p.id; FAM.confirmId = ''; profDelete(id); FAM.msg = 'Видалено.'; famRender(); renderMeBtn(); }));
      c.appendChild(famBtn('Ні', 'mini-btn', () => { FAM.confirmId = ''; famRender(); }));
      list.appendChild(c);
    }
  });
  box.appendChild(list);

  /* PIN */
  const pin = el('div', 'fam-pinrow');
  if (FAM.pinMode === 'set') {
    const inp = document.createElement('input');
    inp.className = 'fr-nick fam-pin'; inp.type = 'password'; inp.inputMode = 'numeric'; inp.maxLength = 4; inp.placeholder = '4 цифри';
    const save = () => {
      if (!/^\d{4}$/.test(inp.value)) { FAM.msg = 'PIN — рівно 4 цифри.'; famRender(); return; }
      profSetPin(inp.value); FAM.pinMode = ''; FAM.msg = 'PIN збережено.'; famRender();
    };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    pin.appendChild(inp);
    pin.appendChild(famBtn('Зберегти PIN', 'mini-btn', save));
    pin.appendChild(famBtn('Скасувати', 'mini-btn', () => { FAM.pinMode = ''; famRender(); }));
  } else {
    pin.appendChild(famBtn(profHasPin() ? '🔑 Змінити PIN' : '🔑 Задати PIN', 'mini-btn', () => { FAM.pinMode = 'set'; famRender(); }));
    if (profHasPin()) pin.appendChild(famBtn('Вимкнути PIN', 'mini-btn', () => { profSetPin(''); FAM.msg = 'PIN вимкнено (вхід через приклад).'; famRender(); }));
  }
  box.appendChild(pin);

  /* копія родини */
  const row = el('div', 'win-buttons');
  row.appendChild(famBtn('💾 Зберегти всю родину', 'big-btn', famSaveAll));
  row.appendChild(famBtn('📂 Додати з файлу', 'big-btn alt', () => $('file-family').click()));
  box.appendChild(row);
  box.appendChild(famText('p', 'fam-hint', 'Файл родини додає гравців як нових — наявних не змінює. Дані зберігаються лише в цьому браузері.'));
  box.appendChild(famBtn('⬅️ До гравців', 'mini-btn', () => { FAM.view = 'pick'; famRender(); }));
}

/* ---------- Змінити ім'я / картинку ---------- */
function famEdit(box, title) {
  const p = profById(FAM.editId);
  if (!p) { FAM.view = 'parent'; famRender(); return; }
  title.textContent = 'Змінити гравця';
  const sel = { v: p.ava };
  const inp = document.createElement('input');
  inp.className = 'fr-nick fam-name'; inp.maxLength = 14; inp.value = p.name; inp.placeholder = profName(p);
  inp.setAttribute('aria-label', "Ім'я");
  box.appendChild(inp);
  box.appendChild(famAvatarPicker(sel));
  const save = () => { profUpdate(p.id, { name: inp.value, ava: sel.v }); FAM.view = 'parent'; FAM.msg = 'Збережено.'; famRender(); renderMeBtn(); };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  const row = el('div', 'win-buttons');
  row.appendChild(famBtn('Зберегти ✔', 'big-btn', save));
  row.appendChild(famBtn('Назад', 'big-btn alt', () => { FAM.view = 'parent'; famRender(); }));
  box.appendChild(row);
}

/* ---------- Файли ---------- */
function famDownload(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
function famSaveFile(id) {
  if (id === profCurrent()) saveState();
  const raw = kvGet(profKey('math-owl-v1', id));
  if (!raw) { FAM.msg = 'У цього гравця ще немає прогресу.'; famRender(); return; }
  const p = profById(id);
  famDownload(`sova-${profName(p).replace(/[^\p{L}\p{N}_-]+/gu, '') || id}-${dayKey(new Date())}.json`, raw);
  FAM.msg = 'Файл збережено. Його можна завантажити через «Мій прогрес».'; famRender();
}
function famSaveAll() {
  saveState();
  famDownload(`sova-rodyna-${dayKey(new Date())}.json`, familyExport());
  FAM.msg = 'Копію всієї родини збережено.'; famRender();
}
function famImportFile(file) {
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    const n = familyImport(String(r.result));
    FAM.msg = n < 0 ? '⚠️ Це не файл родини з цієї гри.' : n === 0 ? 'Нічого не додано (немає місця або порожній файл).' : `✅ Додано гравців: ${n}.`;
    famRender();
  };
  r.onerror = () => { FAM.msg = '⚠️ Не вдалося прочитати файл.'; famRender(); };
  r.readAsText(file);
}

function initFamily() {
  ddBind($('btn-me'), $('menu-me'), renderMeMenu);
  $('file-family').addEventListener('change', (e) => { famImportFile(e.target.files[0]); e.target.value = ''; });
  $('modal-family').querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', famClose));
  renderMeBtn();
  /* на спільному пристрої одразу питаємо «Хто грає?» (один раз за відкриття вкладки) */
  let asked = false;
  try { asked = sessionStorage.getItem('math-owl-asked') === '1'; sessionStorage.setItem('math-owl-asked', '1'); } catch (e) { asked = true; }
  if (!asked && profStore().list.length > 1) famOpen('pick');
}

/* ==========================================================
   ПОХВАЛИТИСЬ ДРУЗЯМ. На «віхах» (новий ступінь помічника, значок, пройдений розділ, відкрите півріччя,
   кожні 50 зірок, новий рівень, серія днів) помічник пропонує поділитись. Повідомлення для друга містить:
   успіх + жарт/загадку/цікавинку (щоб захотілось зайти) + запрошення + посилання.
   Не набридаємо: між пропозиціями ≥ 15 хв, не більше 3 на день; «новий рівень» — рідше.
   Стан — у ключі друзів (store.sh = { t: час останньої, d: день, n: кількість за день }).
   ========================================================== */
const SHARE_GAP = 15 * 60 * 1000, SHARE_PER_DAY = 3, SHARE_PLAIN_GAP = 45 * 60 * 1000;
let shareReason = null;

function shareState() {
  const st = frLoad();
  if (!st.sh || typeof st.sh !== 'object') st.sh = { t: 0, d: 0, n: 0 };
  if (st.sh.d !== frDay()) { st.sh.d = frDay(); st.sh.n = 0; }
  return st.sh;
}

/* Чи можна зараз запропонувати поділитись: strong — рідкісна «велика» віха */
function shareAllowed(strong) {
  const sh = shareState();
  if (sh.n >= SHARE_PER_DAY) return false;
  return Date.now() - sh.t >= (strong ? SHARE_GAP : SHARE_PLAIN_GAP);
}
function shareMark() { const sh = shareState(); sh.t = Date.now(); sh.n++; frSave(); }

/* Підпис до віхи — нейтральний щодо статі */
function shareMilestone(r) {
  if (!r) return 'Ось мій герой!';
  switch (r.kind) {
    case 'stage': return `Новий ступінь помічника: «${CHAR.stage.title}»!`;
    case 'badge': return `Новий значок: ${r.icon} ${r.title}!`;
    case 'section': return `Пройдено розділ «${NODES[r.id] ? NODES[r.id].title : ''}»!`;
    case 'term': return `Відкрито «${r.title}»!`;
    case 'stars': return `Вже ${r.n} ⭐!`;
    case 'level': return `Відкрито рівень ${r.n}!`;
    case 'streak': return `Днів поспіль: ${r.n}! 🔥`;
    default: return 'Ось мій герой!';
  }
}

/* Жарт / загадка / цікавинка для друга (без відповіді на загадку — її знайде у грі) */
function shareHook() {
  const pool = JOKES.filter((j) => !j.only || j.only === G.character);
  const used = frLoad().hk || [];
  const fresh = pool.filter((x) => !used.includes(textHash(x.q || x.t)));
  const item = pick(fresh.length ? fresh : pool);
  const st = frLoad();
  st.hk = ((st.hk || []).concat(textHash(item.q || item.t))).slice(-Math.max(1, Math.floor(pool.length * 0.6)));
  frSave();
  const intro = freshLine('hookIntro', GREETINGS.hookIntro);
  if (item.k === 'riddle') return `${intro}. Загадка: ${item.q} (Відгадка — у грі 😉)`;
  if (item.k === 'joke') return `${intro}. Жарт: ${item.t}`;
  return `${intro}. Цікаво: ${item.t}`;
}

/* Усе повідомлення: успіх + жарт + запрошення + посилання */
function inviteText(reason) {
  const card = frMyCard();
  const stg = frStage(card).stage;
  const head = `${CHAR.def.icon} ${frNick()}: ${card[4]} ⭐ · «${stg.title}». ${shareMilestone(reason)}`;
  const pitch = freshLine('pitch', GREETINGS.pitch);
  return `${head}\n\n${shareHook()}\n\n${pitch} Заходь у «Світ знань» і обжени мене: ${frLink(card)}`;
}

/* Надсилання: Web Share або копіювання; якщо буфер недоступний — показати посилання для ручного копіювання */
async function shareInvite(reason, msgEl) {
  const text = inviteText(reason);
  const say2 = (t) => { msgEl.textContent = t; };
  if (navigator.share) {
    try { await navigator.share({ title: 'Світ знань', text }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; }
  }
  try { await navigator.clipboard.writeText(text); say2('✅ Повідомлення скопійовано — встав його в месенджер!'); return true; } catch (e) { /* нижче */ }
  const ta = document.createElement('textarea');
  ta.className = 'fr-link'; ta.readOnly = true; ta.rows = 6; ta.value = text;
  msgEl.textContent = 'Скопіюй повідомлення і надішли другові:';
  msgEl.appendChild(ta); ta.focus(); ta.select();
  return true;
}

/* Яка віха щойно сталась на фініші рівня (або null) */
function detectMilestone(info) {
  if (info.grew) return { kind: 'stage', strong: true };
  if (info.fresh.length) return { kind: 'badge', icon: info.fresh[0].icon, title: info.fresh[0].title, strong: true };
  if (info.sectionDone) return { kind: 'section', id: info.course, strong: true };
  if (info.opened.length) return { kind: 'term', title: info.opened[0].title, strong: true };
  if (Math.floor(info.starsNow / 50) > Math.floor(info.starsBefore / 50)) return { kind: 'stars', n: Math.floor(info.starsNow / 50) * 50, strong: true };
  if (info.newLevel) return { kind: 'level', n: info.newLevel, strong: false };
  return null;
}

/* У вікні перемоги: пропозиція поділитись (якщо можна) */
function offerWinShare(info) {
  const box = $('win-share');
  const m = detectMilestone(info);
  box.hidden = true;
  shareReason = null;
  if (!m || !shareAllowed(m.strong)) return;
  shareReason = m;
  shareMark();
  $('win-share-line').textContent = cn(pick(GREETINGS.nudge));
  $('win-share-msg').textContent = '';
  box.hidden = false;
}

function initInvite() {
  $('btn-win-share').addEventListener('click', () => { SFX.click(); shareInvite(shareReason, $('win-share-msg')); });
  $('home-share').addEventListener('click', () => { SFX.click(); shareInvite(shareReason && shareReason.kind === 'streak' ? shareReason : { kind: 'manual' }, $('home-share-msg')); });
}

/* Головна: після серій 3/7/14/30 днів помічник нагадує про друзів (раз на день) */
function homeShareNudge() {
  const d = G.streak.days, sh = shareState();
  const btn = $('home-share');
  btn.classList.remove('pulse');
  if ([3, 7, 14, 30].includes(d) && sh.sd !== frDay() && shareAllowed(true)) {
    sh.sd = frDay(); shareMark(); btn.classList.add('pulse');
    shareReason = { kind: 'streak', n: d };
    return cn(pick(GREETINGS.nudge));
  }
  return '';
}

/* ==========================================================
   ЕКРАН «УСПІХИ»: помічник, значки, загальний статус по всьому дереву.
   Кожен вузол (клас, предмет, тема…) показує власні ⭐, а гаманці
   (клас/хобі) — ще й баланс, зароблене, витрачене та звання.
   ========================================================== */

function rankOf(walletId, stars, max) {
  const band = bandOf(walletId);
  const pct = max ? (100 * stars) / max : 0;
  let r = band.ranks[0];
  band.ranks.forEach((x) => { if (pct >= x.pct) r = x; });
  return r;
}

function elx(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/* Які гілки розгорнуті (пам'ятаємо, поки гра відкрита): null — ще не вибирали */
let statusOpen = null;

function statusNode(n, openIds) {
  const st = nodeStats(n.id);
  const kids = childrenOf(n.id);
  const box = elx(kids.length ? 'details' : 'div', 'st-node');
  box.dataset.id = n.id;
  if (kids.length && openIds.includes(n.id)) box.open = true;
  if (kids.length) {
    box.addEventListener('toggle', () => {
      if (!statusOpen) statusOpen = new Set();
      if (box.open) statusOpen.add(n.id); else statusOpen.delete(n.id);
    });
  }
  const head = elx(kids.length ? 'summary' : 'div', 'st-head');
  const lk = n.term ? termLock(n.id) : { locked: false };
  head.appendChild(elx('span', 'st-title', `${lk.locked ? '🔒' : n.icon} ${n.title}`));
  const bar = elx('span', 'st-bar'); const fill = elx('i'); fill.style.width = (st.max ? Math.round(100 * st.stars / st.max) : 0) + '%'; bar.appendChild(fill);
  head.appendChild(bar);
  head.appendChild(elx('span', 'st-num', `⭐ ${st.stars} / ${st.max}`));
  box.appendChild(head);

  if (lk.locked) box.appendChild(elx('div', 'st-sub', `Відкриється, коли в «${NODES[lk.prev].title}» буде ${lk.need}% зірок (зараз ${lk.pct}%)`));
  if (n.wallet) {
    const cur = currencyOf(n.id);
    const earned = st.earned + (G.earnedExtra[n.id] || 0);
    const r = rankOf(n.id, st.stars, st.rankMax);
    box.appendChild(elx('div', 'st-wallet',
      `${cur.icon} на рахунку: ${walletBalance(n.id)}  ·  зароблено: ${earned}  ·  витрачено: ${G.spent[n.id] || 0}  ·  звання: «${r.title}»`));
  }
  if (!kids.length) {
    box.appendChild(elx('div', 'st-sub', `Пройдено підрівнів: ${st.done} з ${st.total}`));
  } else {
    const inner = elx('div', 'st-kids');
    kids.forEach((k) => inner.appendChild(statusNode(k, openIds)));
    box.appendChild(inner);
  }
  return box;
}

function renderStatus() {
  const body = $('status-body');
  body.innerHTML = '';

  /* помічник */
  const stars = totalStars();
  const next = nextStageFor(CHAR.def, stars);
  const card = elx('div', 'st-companion');
  const art = document.createElementNS(SVG_NS, 'svg');
  art.setAttribute('viewBox', '0 -20 200 250');
  art.setAttribute('class', 'char st-char');
  card.appendChild(art);
  HEROES.add(art); queueHeroSync();
  const info = elx('div', 'st-info');
  info.appendChild(elx('div', 'st-name', `${CHAR.def.icon} ${CHAR.def.name.nom} — ${CHAR.stage.title}`));
  if (next) {
    const prog = elx('span', 'st-bar big'); const f = elx('i');
    f.style.width = Math.min(100, Math.round(100 * (stars - CHAR.stage.at) / (next.at - CHAR.stage.at))) + '%'; prog.appendChild(f);
    info.appendChild(prog);
    info.appendChild(elx('div', 'st-hint', `Ще ${next.at - stars} ⭐ — і ${cn('{nom}')} стане «${next.title}»`));
  } else {
    info.appendChild(elx('div', 'st-hint', 'Найвищий ступінь дорослішання! 🎓'));
  }
  info.appendChild(elx('div', 'st-streak', G.streak.days ? `🔥 Днів поспіль: ${G.streak.days}` : '🔥 Грай щодня — і серія зросте!'));
  card.appendChild(info);
  body.appendChild(card);

  /* загальне */
  const all = nodeStats('all');
  body.appendChild(elx('h3', 'st-h', 'Усе разом'));
  const totalBox = elx('div', 'st-total');
  totalBox.appendChild(elx('span', 'st-title', `⭐ ${all.stars} / ${all.max}`));
  const tb = elx('span', 'st-bar big'); const tf = elx('i'); tf.style.width = (all.max ? Math.round(100 * all.stars / all.max) : 0) + '%'; tb.appendChild(tf);
  totalBox.appendChild(tb);
  totalBox.appendChild(elx('span', 'st-num', `Підрівнів: ${all.done} / ${all.total}`));
  body.appendChild(totalBox);

  /* дерево */
  const treeHead = elx('div', 'st-treehead');
  treeHead.appendChild(elx('h3', 'st-h', 'За напрямами'));
  const mk = (label, open) => {
    const b = elx('button', 'mini-btn', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      SFX.click();
      body.querySelectorAll('details.st-node').forEach((d) => { d.open = open; });   // подія toggle оновить statusOpen
    });
    return b;
  };
  const tools = elx('div', 'st-tools');
  tools.appendChild(mk('➖ Згорнути все', false));
  tools.appendChild(mk('➕ Розгорнути все', true));
  treeHead.appendChild(tools);
  body.appendChild(treeHead);
  const openIds = statusOpen ? [...statusOpen] : ancestorsOf(G.level && NODES[G.level] ? G.level : G.nav).map((n) => n.id);
  const tree = elx('div', 'st-tree');
  childrenOf(ROOT_ID).forEach((n) => tree.appendChild(statusNode(n, openIds)));
  body.appendChild(tree);

  /* друзі */
  renderFriends(body);

  /* значки */
  const got = ACHIEVEMENTS.filter((a) => G.badges[a.id]).length;
  body.appendChild(elx('h3', 'st-h', `Значки: ${got} з ${ACHIEVEMENTS.length}`));
  const grid = elx('div', 'st-badges');
  ACHIEVEMENTS.forEach((a) => {
    const b = elx('div', 'st-badge' + (G.badges[a.id] ? ' got' : ''));
    b.appendChild(elx('div', 'st-badge-ico', G.badges[a.id] ? a.icon : '🔒'));
    b.appendChild(elx('div', 'st-badge-name', a.title));
    b.appendChild(elx('div', 'st-badge-desc', a.desc));
    grid.appendChild(b);
  });
  body.appendChild(grid);

  /* поділитися героєм — унизу, щоб не відволікати від успіхів */
  renderShareBox(body);
}

function initStatus() {
  $('btn-status').addEventListener('click', () => {
    SFX.click();
    renderStatus();
    openModal('modal-status');
  });
}
