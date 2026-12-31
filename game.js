'use strict';


const APP_VERSION = '0.4.1';

/* Спільні допоміжні функції та візуальні помічники для генераторів завдань.
   Складність задає число t від 0 до 1: t = (підрівень − 1 + номер завдання / 10) / 20. */
/* ---------- Загальні допоміжні функції ---------- */
const $ = (id) => document.getElementById(id);
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
const pick = (arr) => arr[rnd(0, arr.length - 1)];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = rnd(0, i);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* Вибір з вагами: [[вага, значення], ...] */
function weighted(list) {
  let total = 0;
  for (const x of list) total += Math.max(0, x[0]);
  let r = Math.random() * total;
  for (const x of list) {
    if (x[0] <= 0) continue;
    r -= x[0];
    if (r < 0) return x[1];
  }
  return list.find((x) => x[0] > 0)[1];
}

/* Українська множина: 1 яблуко, 2 яблука, 5 яблук */
function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/* ---------- Візуальні помічники ---------- */
const FRUITS = ['🍎', '🍐', '🍓', '🍪', '🧸', '🚗', '🐟', '⚽', '⭐', '🎈'];

function items(n, emoji, crossed) {
  let s = '';
  for (let i = 0; i < n; i++) {
    s += `<span class="item${i >= n - (crossed || 0) ? ' crossed' : ''}">${emoji}</span>`;
  }
  return s;
}
const group = (n, emoji, crossed) => `<div class="group">${items(n, emoji, crossed)}</div>`;
const op = (s) => `<span class="op-sign">${s}</span>`;
const qMark = '<span class="op-sign cmp-q">?</span>';
const coin = (v) => `<span class="coin"><b>${v}</b><small>грн</small></span>`;

/* Блоки по 10 (для десятків) */
const bundles = (n, crossed) => '<div class="group">' +
  Array.from({ length: n }, (_, i) =>
    `<span class="ten-block${i >= n - (crossed || 0) ? ' crossed' : ''}">10</span>`).join('') + '</div>';

/* Числовий рядок: показує числа, а потрібне замінює на «?» */
function numline(vals, hole) {
  return '<div class="numline">' + vals.map((v) =>
    v === hole ? '<span class="nl-cell nl-q">?</span>' : `<span class="nl-cell">${v}</span>`).join('') + '</div>';
}

/* Варіанти відповідей-чисел (завжди унікальні, в межах lo..hi) */
function numOptions(correct, o) {
  o = o || {};
  const count = o.count || 4;
  const lo = o.lo === undefined ? 0 : o.lo;
  let hi = o.hi === undefined ? 100 : o.hi;
  hi = Math.max(hi, lo + count - 1, correct);
  const unit = o.unit ? ' ' + o.unit : '';
  const set = new Set([correct]);
  const pool = shuffle([correct - 1, correct + 1, correct - 2, correct + 2, correct + 3, correct - 3, correct + 10, correct - 10])
    .filter((v) => v >= lo && v <= hi && v !== correct);
  for (const v of pool) { if (set.size >= count) break; set.add(v); }
  let guard = 0;
  while (set.size < count && guard++ < 80) set.add(rnd(lo, hi));
  return [...set].sort((a, b) => a - b).map((v) => ({ label: v + unit, value: String(v) }));
}

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

/* ==========================================================
   ПРОФІЛІ ГРАВЦІВ (без сервера) — шар даних.
   Кілька дітей на одному пристрої: кожен має СВІЙ прогрес, нагороди, помічника й друзів.
   • Перший профіль 'p1' використовує старі ключі (math-owl-v1 …) — наявний прогрес нікуди не переїжджає.
   • Інші профілі — ті самі ключі з суфіксом: math-owl-v1-p2, math-owl-friends-p2 …
   • У пам'яті завжди лише ОДИН профіль (поточний); перемикання = збереження й перезавантаження сторінки.
   • Реєстр профілів: ключ 'math-owl-profiles' = { v:1, cur:'p1', pin:'', list:[{id,name,ava,at}] }.
   ДЛЯ СЕРВЕРА НА МАЙБУТНЄ: увесь доступ до сховища — через kvGet/kvSet/kvDel (замінюються в одному місці),
   а гра сповіщає про зміни подіями Hooks: 'state:saved' {profile, json}, 'profile:changed', 'profiles:changed'.
   Див. ARCHITECTURE.md → «Профілі гравців і батьки».
   ========================================================== */
const PROFILES_KEY = 'math-owl-profiles';
const PROFILES_MAX = 8;
const PROFILE_BASES = ['math-owl-v1', 'math-owl-friends', 'math-owl-greet'];   // дані, що належать профілю
const PROFILE_AVATARS = ['🦉', '🦊', '🐱', '🐻', '🐼', '🐸', '🐲', '🤖', '🦄', '🚀', '🎨', '⚽'];

/* єдина точка доступу до сховища (тут пізніше можна підключити сервер) */
function kvGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function kvSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }
function kvDel(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } }

const PROF = { store: null };
const profClean = (t) => String(t || '').replace(/[\u0000-\u001f<>&"'`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 14);
const PROF_ID_RE = /^p[0-9]{1,3}$/;

function profStore() {
  if (PROF.store) return PROF.store;
  let s = null;
  try { s = JSON.parse(kvGet(PROFILES_KEY)); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  const seen = new Set();
  let list = Array.isArray(s.list) ? s.list : [];
  list = list.filter((p) => p && typeof p.id === 'string' && PROF_ID_RE.test(p.id) && !seen.has(p.id) && seen.add(p.id))
    .slice(0, PROFILES_MAX)
    .map((p) => ({ id: p.id, name: profClean(p.name), ava: PROFILE_AVATARS.includes(p.ava) ? p.ava : PROFILE_AVATARS[0], at: Number(p.at) || 0 }));
  if (!list.length) list = [{ id: 'p1', name: '', ava: PROFILE_AVATARS[0], at: 0 }];
  const cur = list.some((p) => p.id === s.cur) ? s.cur : list[0].id;
  PROF.store = { v: 1, cur, pin: /^[0-9a-f]{1,8}$/.test(s.pin || '') ? s.pin : '', list };
  return PROF.store;
}
function profSave() { kvSet(PROFILES_KEY, JSON.stringify(profStore())); }

const profCurrent = () => profStore().cur;
const profById = (id) => profStore().list.find((p) => p.id === id) || null;
function profName(p) {
  if (p.name) return p.name;
  return p.id === 'p1' ? 'Гравець' : 'Гравець ' + p.id.slice(1);
}
/* ключ сховища для профілю: p1 — старі ключі, інші — з суфіксом */
function profKey(base, id) {
  const i = id || profCurrent();
  return i === 'p1' ? base : base + '-' + i;
}

function pinHash(s) {
  let h = 5381; const t = 'sova:' + s;
  for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0;
  return h.toString(16);
}
const profHasPin = () => !!profStore().pin;
const profCheckPin = (s) => profStore().pin === pinHash(String(s));
function profSetPin(s) { profStore().pin = s ? pinHash(String(s)) : ''; profSave(); }

function profNewId() {
  const nums = profStore().list.map((p) => parseInt(p.id.slice(1), 10));
  let n = Math.max.apply(null, nums.concat([1])) + 1;
  while (n < 1000 && profById('p' + n)) n++;
  return 'p' + n;
}

/* створює профіль (без перемикання); повертає id або '' якщо ліміт */
function profCreate(name, ava) {
  const st = profStore();
  if (st.list.length >= PROFILES_MAX) return '';
  const id = profNewId();
  const nm = profClean(name);
  st.list.push({ id, name: nm, ava: PROFILE_AVATARS.includes(ava) ? ava : PROFILE_AVATARS[0], at: Date.now() });
  profSave();
  if (nm) kvSet(profKey('math-owl-friends', id), JSON.stringify({ nick: nm }));     // прізвисько для друзів = ім'я
  if (typeof Hooks !== 'undefined') Hooks.emit('profiles:changed', { list: st.list.map((p) => p.id) });
  return id;
}

function profUpdate(id, patch) {
  const p = profById(id);
  if (!p) return false;
  if (patch.name !== undefined) p.name = profClean(patch.name);
  if (patch.ava !== undefined && PROFILE_AVATARS.includes(patch.ava)) p.ava = patch.ava;
  profSave();
  if (typeof Hooks !== 'undefined') Hooks.emit('profiles:changed', { list: profStore().list.map((x) => x.id) });
  return true;
}

function profReload() {
  try { sessionStorage.setItem('math-owl-asked', '1'); } catch (e) { /* ignore */ }
  location.replace(location.pathname + location.search);       // без #f=… з попереднього посилання
}

/* перемикання: зберегти поточного, записати вибір, перезавантажити (стан цілком читається наново) */
function profSwitch(id) {
  const st = profStore();
  if (!profById(id) || id === st.cur) return false;
  try { if (typeof saveState === 'function') saveState(); } catch (e) { /* ignore */ }
  const from = st.cur;
  st.cur = id;
  profSave();
  if (typeof Hooks !== 'undefined') Hooks.emit('profile:changed', { from, to: id });
  profReload();
  return true;
}

/* видалення профілю разом з усім його прогресом; останній профіль видалити не можна */
function profDelete(id) {
  const st = profStore();
  if (!profById(id) || st.list.length < 2) return false;
  PROFILE_BASES.forEach((b) => kvDel(profKey(b, id)));
  st.list = st.list.filter((p) => p.id !== id);
  const wasCur = st.cur === id;
  if (wasCur) st.cur = st.list[0].id;
  profSave();
  if (typeof Hooks !== 'undefined') Hooks.emit('profiles:changed', { list: st.list.map((p) => p.id), deleted: id });
  if (wasCur) profReload();
  return true;
}

/* коротка довідка про профіль для батьків — читає збереження, не завантажуючи гру в пам'ять */
function profSummary(id) {
  const raw = kvGet(profKey('math-owl-v1', id));
  const out = { has: false, stars: 0, done: 0, three: 0, badges: 0, streak: 0, last: '', owned: 0, character: '' };
  if (!raw) return out;
  try {
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object') return out;
    out.has = true;
    Object.keys(s.prog || {}).forEach((c) => {
      const p = s.prog[c] || {};
      Object.keys(p).forEach((k) => { if (p[k] > 0) { out.done++; out.stars += Math.min(3, Number(p[k]) || 0); if (p[k] === 3) out.three++; } });
    });
    out.badges = Object.keys(s.badges || {}).length;
    out.streak = (s.streak && Number(s.streak.days)) || 0;
    out.last = (s.streak && typeof s.streak.last === 'string') ? s.streak.last.slice(0, 10) : '';
    out.owned = Array.isArray(s.owned) ? s.owned.length : 0;
    out.character = typeof s.character === 'string' ? s.character.slice(0, 20) : '';
  } catch (e) { /* пошкоджене збереження — показуємо порожню довідку */ }
  return out;
}

/* ---------- Копія всієї родини одним файлом ---------- */
function familyExport() {
  const st = profStore();
  const saves = {};
  st.list.forEach((p) => {
    const e = {};
    PROFILE_BASES.forEach((b) => { const v = kvGet(profKey(b, p.id)); if (v) e[b] = v; });
    saves[p.id] = e;
  });
  return JSON.stringify({ app: 'math-owl-family', v: 1, profiles: st.list, saves });
}

/* імпорт ДОДАЄ профілі як нові (існуючі не чіпає); повертає кількість доданих або -1 */
function familyImport(text) {
  let d;
  try { d = JSON.parse(text); } catch (e) { return -1; }
  if (!d || d.app !== 'math-owl-family' || !Array.isArray(d.profiles) || !d.saves || typeof d.saves !== 'object') return -1;
  let added = 0;
  d.profiles.slice(0, PROFILES_MAX).forEach((p) => {
    if (!p || typeof p.id !== 'string' || !PROF_ID_RE.test(p.id)) return;
    const id = profCreate(p.name, p.ava);
    if (!id) return;
    const e = d.saves[p.id] || {};
    PROFILE_BASES.forEach((b) => {
      if (typeof e[b] !== 'string') return;
      try { JSON.parse(e[b]); } catch (x) { return; }
      if (e[b].length < 2e6) kvSet(profKey(b, id), e[b]);
    });
    added++;
  });
  return added;
}

/* Банк запитань — для предметів, де завдання не обчислюються (мова, природознавство, англійська, історія, хобі).
   Замість коду генератора вчитель/автор пише ТАБЛИЦЮ рядків; гра сама добирає запитання за складністю.

   Рядок:   Запитання | правильна | хибна1; хибна2; хибна3 | підказка | рівень | малюнок | звук
   • хибні: можна лишити порожнім → завдання «впиши відповідь» (input); або «*» → гра сама візьме
     хибні з інших правильних відповідей тієї ж групи (@group). Зручно для слів і перекладів.
   • правильних може бути кілька через «/» (для input): кіт/кішка — прийметься будь-яка.
   • підказка, рівень (1–3, типово 1), малюнок, звук — необов'язкові; хвіст рядка можна обрізати.
   • малюнок: емодзі, <svg…> АБО файл/адреса (cat.png, https://…/cat.webp) — файл береться з папки media/;
     звук: файл (cat.mp3) — див. core/media.js. Варіанти-картинки: «img:cat.png=кіт» у правильній чи хибних.
   • Роздільник «|» АБО табуляція — тож рядки можна вставляти просто з Google Sheets / Excel.
   • Службові рядки: «# коментар»; «@level 2» — рівень для рядків нижче; «@group тварини» — група для «*».
   Рівень задає, коли запитання з'являється: рівень 1 — на початку розділу, 3 — наприкінці.

   Використання (розділ повністю):
     registerQuestionBank({ id:'english1-animals', grade:1, subject:'english', title:'Тварини', icon:'🐱', bank:`…таблиця…` });
   Розмір (subs) гра рахує сама: стільки підрівнів, щоб запитання не повторювались (кожен по tasksPerSub=10 завдань).
   Лише генератор (наприклад для lazy-файлу):   provideTasks('<id>', questionBank(`…таблиця…`));
   Також приймає масив рядків-об'єктів: [{q, a, wrong:[…], hint, level, visual, group}]. */

function parseBank(src) {
  if (Array.isArray(src)) return src.map((r) => Object.assign({ level: 1 }, r));
  const rows = [];
  let level = 1, group = '';
  String(src).split('\n').forEach((raw, ln) => {
    const line = raw.trim();
    if (!line || line.charAt(0) === '#') return;
    const dir = /^@(level|group)\s*(.*)$/.exec(line);
    if (dir) {
      if (dir[1] === 'level') level = parseInt(dir[2], 10) || 1; else group = dir[2].trim();
      return;
    }
    const p = (line.indexOf('|') >= 0 ? line.split('|') : line.split('\t')).map((s) => s.trim());
    if (p.length < 2 || !p[0] || !p[1]) { console.warn(`questionBank: рядок ${ln + 1} пропущено (потрібно «питання | відповідь»)`); return; }
    const wrongRaw = p[2] || '';
    rows.push({
      q: p[0],
      a: p[1],
      wrong: wrongRaw === '*' ? '*' : wrongRaw.split(';').map((s) => s.trim()).filter(Boolean),
      hint: p[3] || '',
      level: parseInt(p[4], 10) || level,
      visual: p[5] || '',
      audio: p[6] || '',
      group
    });
  });
  return rows;
}

function bankProblems(rows) {
  const bad = [];
  const seenQ = new Set();
  const groups = {};
  rows.forEach((r) => { if (r.group) (groups[r.group] = groups[r.group] || []).push(r); });
  rows.forEach((r, i) => {
    const at = `«${String(r.q).slice(0, 30)}» (№${i + 1})`;
    if (!r.q || !r.a) { bad.push(`${at}: порожнє питання або відповідь`); return; }
    if (seenQ.has(r.q)) bad.push(`${at}: питання повторюється`);
    seenQ.add(r.q);
    if (r.wrong === '*' && String(r.a).indexOf('img:') === 0) bad.push(`${at}: «*» не працює з варіантами-картинками`);
    if (r.wrong === '*') {
      const g = groups[r.group] || [];
      if (!r.group) bad.push(`${at}: «*» потребує @group`);
      else if (g.length < 3) bad.push(`${at}: у групі «${r.group}» менше 3 відповідей для «*»`);
    } else if (Array.isArray(r.wrong) && r.wrong.indexOf(String(r.a).split('/')[0].trim()) >= 0) {
      bad.push(`${at}: правильна відповідь є серед хибних`);
    }
  });
  return bad;
}

function questionBank(src) {
  const rows = parseBank(src);
  bankProblems(rows).forEach((m) => console.warn('questionBank: ' + m));
  if (!rows.length) { console.error('questionBank: порожній банк'); return () => ({ key: 'empty', text: '—', options: [{ label: '—', value: 'x' }], correct: 'x', hintText: '—' }); }
  const maxLevel = Math.max.apply(null, rows.map((r) => r.level));
  const byGroup = {};
  rows.forEach((r) => { if (r.group) (byGroup[r.group] = byGroup[r.group] || []).push(r); });
  let used = new Set();       // що вже видавали в цьому колі — щоб не повторювати, поки є нове

  function build(r) {
    const accepted = String(r.a).split('/').map((s) => s.trim()).filter(Boolean);
    const main = accepted[0];
    const base = { key: 'q:' + r.q, text: r.q };
    /* малюнок: файл (cat.png / https://…) → image; емодзі або <svg…> → visual як раніше */
    if (r.visual) {
      if (MEDIA_IMG_RE.test(r.visual) && r.visual.indexOf('<') < 0) base.image = r.visual; else base.visual = r.visual;
    }
    if (r.image) base.image = r.image;
    if (r.alt) base.imageAlt = r.alt;
    if (r.audio) base.audio = r.audio;
    if (r.audioAuto === false) base.audioAuto = false;
    /* варіант «img:cat.png» або «img:cat.png=кіт» — кнопка-картинка */
    const optOf = (v) => {
      const m = /^img:([^=]+)(?:=(.*))?$/.exec(v);
      return m ? { label: (m[2] || '').trim(), value: v, image: m[1].trim() } : { label: v, value: v };
    };
    let wrong = r.wrong;
    if (wrong === '*') {
      const pool = shuffle(byGroup[r.group].filter((x) => x !== r && String(x.a).split('/')[0].trim() !== main));
      wrong = [];
      pool.forEach((x) => { const v = String(x.a).split('/')[0].trim(); if (wrong.length < 3 && wrong.indexOf(v) < 0) wrong.push(v); });
    }
    const numeric = /^-?\d+([.,]\d+)?$/.test(main);
    if (!wrong || !wrong.length) {
      return Object.assign(base, {
        type: 'input', answers: accepted, numeric,
        hintText: r.hint || (numeric ? 'Порахуй спокійно 🙂' : `Починається на «${main.charAt(0)}»`)
      });
    }
    wrong = wrong.slice(0, 3);
    return Object.assign(base, {
      options: shuffle([main].concat(wrong)).map(optOf),
      correct: main,
      hintText: r.hint || 'Подумай ще разок — ти близько 🙂'
    });
  }

  return function bankTask(t) {
    let free = rows.filter((r) => !used.has(r));
    if (!free.length) { used = new Set(); free = rows; }
    const target = 1 + clamp(t, 0, 1) * (maxLevel - 1);
    const r = weighted(free.map((x) => [Math.exp(-Math.abs(x.level - target) * 2), x]));
    used.add(r);
    return build(r);
  };
}

function registerQuestionBank(def) {
  const rows = parseBank(def && def.bank);
  const per = (def && def.tasksPerSub) || DEFAULT_TASKS;
  const d = Object.assign({}, def);
  delete d.bank;
  d.task = questionBank(rows);
  if (d.subs === undefined) d.subs = clamp(Math.floor(rows.length / per), 1, 60);
  if (rows.length < per * 3) console.warn(`registerQuestionBank(${def && def.id}): лише ${rows.length} запитань — мало для розділу; бажано від ${per * 3}`);
  return registerCourse(d);
}

/* ==========================================================
   РЕЄСТР ВМІСТУ ГРИ

   Усе, що є в грі, — це дерево вузлів будь-якої глибини:
     Початок
      ├─ 🏫 Школа ─ 1 клас ─ 🔢 Математика ─ [розділи-країни]
      ├─ 🎨 Хобі  ─ ♟️ Шахи ─ тема ─ підтема ─ [розділи]
      └─ 🎈 Для цікавості …
   Листок дерева — «розділ» (course): 20 підрівнів × 10 завдань.
   Усе інше — «групи» (area, клас, предмет, напрям, тема, підтема…).

   Нове додається окремими файлами й не вимагає змін у ядрі:
     src/catalog/*.js     — групи (registerNode)
     src/courses/*.js     — розділи (registerCourse)
     src/characters/*.js  — персонажі-помічники (registerCharacter)
     src/extras/*.js      — досягнення, вікові групи, інтеграції

   ПРАВИЛА СУМІСНОСТІ (щоб ніколи не втрачати прогрес):
   • id вузла, розділу, аксесуара, персонажа, значка — назавжди.
     Не перейменовувати й не видаляти; ховати через hidden: true.
   • Нове тільки додається. Збереження читається з усіма версіями.
   ========================================================== */

/* ---------- Предмети (довідник назв для шкільних класів) ---------- */
const SUBJECTS = {};
const SUBJECT_LIST = [];
function registerSubject(def) {
  if (!def || !def.id) { console.error('registerSubject: потрібен id'); return; }
  if (SUBJECTS[def.id]) { Object.assign(SUBJECTS[def.id], def); return; }
  SUBJECTS[def.id] = Object.assign({ title: def.id, icon: '📘', intro: [], tips: [] }, def);
  SUBJECT_LIST.push(def.id);
}
[
  { id: 'math',      title: 'Математика',        icon: '🔢' },
  { id: 'ukrainian', title: 'Українська мова',   icon: '📖' },
  { id: 'english',   title: 'Англійська мова',   icon: '🔤' },
  { id: 'logic',     title: 'Логіка',            icon: '🧩' },
  { id: 'nature',    title: 'Я і довкілля',      icon: '🌿' },
  { id: 'geography', title: 'Географія',         icon: '🌍' },
  { id: 'biology',   title: 'Біологія',          icon: '🧬' },
  { id: 'physics',   title: 'Фізика',            icon: '⚛️' },
  { id: 'chemistry', title: 'Хімія',             icon: '🧪' },
  { id: 'history',   title: 'Історія',           icon: '🏛️' },
  { id: 'literature',title: 'Література',        icon: '📚' },
  { id: 'informatics', title: 'Інформатика',     icon: '💻' },
  { id: 'art',       title: 'Мистецтво',         icon: '🎨' },
  { id: 'music',     title: 'Музика',            icon: '🎵' },
  { id: 'finance',   title: 'Фінансова грамотність', icon: '💰' }
].forEach(registerSubject);

/* ==========================================================
   ДЕРЕВО ВУЗЛІВ
   ========================================================== */
const ROOT_ID = 'root';
const NODES = {};
const NODE_LIST = [];
const COURSES = [];           // лише листки-розділи, у порядку реєстрації
const COURSE_COLORS = ['green', 'orange', 'brand', 'purple', 'pink', 'teal', 'red'];
const ID_PATTERN = /^[a-z0-9_-]+$/i;

function addNode(n) {
  n.seq = NODE_LIST.length;
  NODES[n.id] = n;
  NODE_LIST.push(n);
}
addNode({ id: ROOT_ID, kind: 'group', title: 'Початок', icon: '🏠', color: 'brand', desc: '', parent: null, order: 0 });

/* Група: { id, parent, title, icon, color, desc, order, hidden,
            wallet: true   — тут починається окремий «гаманець» (клас, хобі…),
            grade: 1..12   — для вузлів класів (потрібен для вікової групи),
            items: [ … аксесуари ] } */
function registerNode(def) {
  const bad = (m) => { console.error(`registerNode(${def && def.id}): ${m}`); return false; };
  if (!def || typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) return bad('потрібен id (латиниця)');
  if (NODES[def.id]) return bad('такий id уже є');
  if (def && def.parent === 'hobby' && def.wallet === undefined) def = Object.assign({}, def, { wallet: true });   // кожне хобі — свій гаманець
  addNode(Object.assign({ kind: 'group', parent: ROOT_ID, icon: '📁', color: 'brand', desc: '', order: 0, hidden: false, items: [] }, def, { kind: 'group' }));
  return true;
}

/* ---------- Модулі класу: «Школа › N клас › Модуль › Предмет…» ----------
   Модуль — група всередині класу (напр. «Мови», «Природнича освіта», «Модуль 1»). Предмети й розділи лежать у ньому.
   registerModule({ id:'mova', title:'Мови', icon:'🗣️', color:'purple', order:1, grade: 5 | grades:[5,6] })
   Далі: registerCourse({ grade:5, module:'mova', subject:'ukr', term:1, … })  — предмет у модулі
         registerCourse({ grade:5, module:'mova', … })                       — розділ прямо в модулі (без предмета)
   Модуль без grade/grades описується один раз і створюється в класі, коли там з'являється перший розділ із module. */
const MODULE_DEFS = {};
const moduleNodeId = (grade, module) => `school-${grade}-m-${module}`;
function registerModule(def) {
  if (!def || typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) { console.error('registerModule: потрібен id (латиниця)'); return false; }
  MODULE_DEFS[def.id] = Object.assign({ title: def.id, icon: '🧩', color: 'brand', order: 50, desc: '' }, MODULE_DEFS[def.id], def);
  const gs = def.grades || (def.grade ? [def.grade] : []);
  gs.forEach((g) => {
    if (!(Number.isInteger(g) && g >= 1 && g <= 12)) { console.error(`registerModule(${def.id}): клас має бути 1–12`); return; }
    ensureSchoolNodes(g, null, null, def.id);
  });
  return true;
}

/* Шкільні вузли створюються самі: grade + subject → «Школа › N клас › Предмет» (за потреби ще й модуль і півріччя) */
function ensureSchoolNodes(grade, subject, term, module) {
  if (!NODES.school) registerNode({ id: 'school', title: 'Школа', icon: '🏫', color: 'brand', order: 1, desc: 'Шкільні предмети' });
  const gid = `school-${grade}`;
  if (!NODES[gid]) registerNode({ id: gid, parent: 'school', title: `${grade} клас`, icon: '🎒', color: 'brand', order: grade, grade, wallet: true });
  let base = gid;
  if (module) {
    base = moduleNodeId(grade, module);
    if (!NODES[base]) {
      const md = MODULE_DEFS[module] || { title: module, icon: '🧩', color: 'brand', order: 50, desc: '' };
      registerNode({ id: base, parent: gid, title: md.title, icon: md.icon, color: md.color, order: md.order, desc: md.desc, module });
    }
  }
  if (!subject) return base;
  const sid = `${base}-${subject}`;
  if (!NODES[sid]) {
    if (!SUBJECTS[subject]) registerSubject({ id: subject, title: subject });
    const sj = SUBJECTS[subject];
    registerNode({ id: sid, parent: base, title: sj.title, icon: sj.icon, color: 'brand', order: SUBJECT_LIST.indexOf(subject), subject, desc: '' });
  }
  if (!term) return sid;
  /* півріччя: school-N-предмет-tK (1 півріччя, 2 півріччя…) — звичайні групи, гаманець лишається в класі */
  const tid = `${sid}-t${term}`;
  if (!NODES[tid]) registerNode({ id: tid, parent: sid, title: `${term} півріччя`, icon: TERM_ICONS[term - 1] || '📘', color: 'brand', order: 100 + term, term, desc: '' });
  return tid;
}

/* ---------- Півріччя: 2-ге (3-тє…) відкривається, коли в попередньому набрано TERM_UNLOCK_PCT % зірок ---------- */
const TERM_ICONS = ['🍂', '🌸'];
const TERM_UNLOCK_PCT = 70;           // свій відсоток для вузла: registerNode({ …, unlockPct: 60 })
/* ---------- Градація (рівні складності) всередині будь-якої теми, найчастіше хобі ----------
   registerTiers('chess', [{ title:'Початківець', icon:'🌱' }, { title:'Любитель', icon:'🌿' }, …], { unlockPct: 60 })  — необов'язково (назви, замок)
   registerCourse({ id:'chess-pawns', parent:'chess', tier: 1, … })   — розділ потрапляє у «Початківець»; tier: 2 — у наступний тощо.
   Без registerTiers беруться типові назви (🌱 Початковий, 🌿 Середній, 🌳 Просунутий, 🏆 Майстер). Замок за відсотком зірок — лише якщо
   задано unlockPct (за замовчуванням усі ступені відкриті). Тема без tier працює як раніше. Ступінь — звичайна група: усередині можна вкладати що завгодно. */
const TIER_DEFAULTS = [['🌱', 'Початковий'], ['🌿', 'Середній'], ['🌳', 'Просунутий'], ['🏆', 'Майстер'], ['🚀', 'Експерт'], ['👑', 'Легенда']];
const TIER_MAX = 6;
const TIER_DEFS = {};
function registerTiers(parentId, tiers, opt) {
  if (!Array.isArray(tiers) || !tiers.length || tiers.length > TIER_MAX) { console.error(`registerTiers(${parentId}): потрібен масив від 1 до ${TIER_MAX} ступенів`); return false; }
  TIER_DEFS[parentId] = { tiers, unlockPct: opt && opt.unlockPct };
  tiers.forEach((_, i) => ensureTierNode(parentId, i + 1));
  return true;
}
function ensureTierNode(parentId, n) {
  const id = `${parentId}-t${n}`;
  if (NODES[id]) return id;
  const d = TIER_DEFS[parentId], t = (d && d.tiers[n - 1]) || {};
  const df = TIER_DEFAULTS[n - 1] || ['📘', `Рівень ${n}`];
  const pct = n > 1 ? (t.unlockPct !== undefined ? t.unlockPct : (d && d.unlockPct)) : undefined;
  registerNode(Object.assign({ id, parent: parentId, title: t.title || df[1], icon: t.icon || df[0], color: t.color || 'brand', order: 100 + n, desc: t.desc || '', term: n, tier: true }, pct ? { unlockPct: pct } : {}));
  return id;
}

const termPrevId = (n) => (n && n.term > 1 ? n.id.replace(/-t\d+$/, `-t${n.term - 1}`) : null);

/* Стан замка вузла-півріччя: { locked, pct, need, left, prev } (locked=false — відкрито або замка нема) */
function termLock(id) {
  const n = NODES[id];
  const prev = termPrevId(n);
  if (!prev || !NODES[prev] || G.unlocked[id]) return { locked: false };
  const max = scopeMax(prev);
  if (!max) return { locked: false };                       // у попередньому півріччі ще немає розділів
  const need = n.unlockPct || (n.tier ? 0 : TERM_UNLOCK_PCT);   // ступені градації без unlockPct не замикаються
  if (!need) return { locked: false };
  const stars = scopeStars(prev);
  const pct = Math.floor(100 * stars / max);
  if (pct >= need) return { locked: false, reached: true };
  return { locked: true, pct, need, left: Math.ceil(need * max / 100) - stars, prev };
}

/* Найвищий закритий вузол на шляху до id (або null) */
function lockedAncestor(id) {
  return ancestorsOf(id).find((a) => a.term && termLock(a.id).locked) || null;
}

/* Запам'ятовує відкриті півріччя (щоб вони не закривалися, коли в майбутньому додадуть нові розділи) */
function refreshTermUnlocks() {
  const fresh = [];
  NODE_LIST.forEach((n) => {
    if (!n.term || n.term < 2 || G.unlocked[n.id]) return;
    const l = termLock(n.id);
    if (l.reached) { G.unlocked[n.id] = true; fresh.push(n); }
  });
  return fresh;
}

/* Розділ (листок): { id, parent | (grade + subject [+ term: 1|2 — півріччя]), title, icon, color, desc, order,
     intro: [], tips: [],  task: (t) => завдання,  items: [], hidden } */
/* Режим «шматка»: chunks/c-*.js виконує оригінальний файл розділу; його registerCourse/extendCourse
   лише ДОДАЮТЬ завдання до вже відомого опису (описи згенеровано в game.js — tools/split-courses.js) */
let CHUNK_MODE = false;
let chunkSeq = {};
function chunkBegin() { CHUNK_MODE = true; chunkSeq = {}; }
function chunkEnd() { CHUNK_MODE = false; chunkSeq = {}; }

function registerCourse(def) {
  if (CHUNK_MODE && def && NODES[def.id] && NODES[def.id].kind === 'course') {
    if (typeof def.task !== 'function') { console.error(`chunk ${def.id}: у файлі розділу немає task`); return false; }
    NODES[def.id].task = def.task;
    return true;
  }
  const bad = (m) => { console.error(`registerCourse(${def && def.id}): ${m}`); return false; };
  if (!def || typeof def.id !== 'string' || !ID_PATTERN.test(def.id)) return bad('потрібен id (латиниця)');
  if (NODES[def.id]) return bad('такий id уже є');
  if (typeof def.task !== 'function' && !def.lazy) return bad('потрібна функція task(t) або lazy (файл із завданнями)');
  if (!def.title) return bad('потрібен title');
  let parent = def.parent;
  if (!parent) {
    if (!(Number.isInteger(def.grade) && def.grade >= 1 && def.grade <= 12 && (def.subject || def.module))) return bad('потрібен parent або grade (1–12) + subject (і/або module)');
    if (def.term !== undefined && !(Number.isInteger(def.term) && def.term >= 1 && def.term <= 4)) return bad('term має бути 1 або 2 (можна до 4)');
    if (def.term !== undefined && !def.subject) return bad('term потрібен разом із subject');
    parent = ensureSchoolNodes(def.grade, def.subject, def.term, def.module);
  } else {
    if (def.term !== undefined || def.module !== undefined) console.warn(`registerCourse(${def.id}): term і module працюють лише разом із grade + subject — ігнорую`);
    if (def.tier !== undefined) {
      if (!(Number.isInteger(def.tier) && def.tier >= 1 && def.tier <= TIER_MAX)) return bad(`tier має бути цілим від 1 до ${TIER_MAX}`);
      parent = ensureTierNode(parent, def.tier);
    }
  }
  if (parent === 'hobby' && def.wallet === undefined) def = Object.assign({}, def, { wallet: true });
  const c = Object.assign({ icon: '⭐', color: 'brand', desc: '', intro: [], tips: [], items: [], hidden: false, order: 0 }, def, { kind: 'course', parent });
  /* розмір розділу: за замовчуванням 20×10, але кожен розділ може мати свої числа */
  ['subs', 'tasksPerSub', 'seenCap'].forEach((k) => {
    if (c[k] !== undefined && !(Number.isInteger(c[k]) && c[k] >= 1)) { console.warn(`registerCourse(${c.id}): ${k} має бути цілим ≥ 1 — беру типове`); delete c[k]; }
  });
  delete c.tier;
  delete c.module;                        // модуль — вузол-група над розділом (або над предметом)
  delete c.term;                          // півріччя — це вузол-група над розділом, сам розділ його не має
  if (c.needStep !== undefined && !(typeof c.needStep === 'number' && c.needStep >= 0)) { console.warn(`registerCourse(${c.id}): needStep має бути числом ≥ 0 — беру типове`); delete c.needStep; }
  if (c.needStep > MAX_NEED_STEP) { console.warn(`registerCourse(${c.id}): needStep ${c.needStep} недосяжний (за рівень максимум 3⭐) — зменшую до ${MAX_NEED_STEP}`); c.needStep = MAX_NEED_STEP; }
  c.baseSubs = c.subs || DEFAULT_SUBS;   // перша частина (її складність не змінюється, коли додають нові рівні)
  c.subs = c.baseSubs;
  c.more = [];
  addNode(c);
  COURSES.push(c);
  return true;
}

/* ---------- Нові рівні до наявного розділу (файли src/levels/*.js) ----------
   extendCourse('id', { subs: 20, task: (t) => завдання, items: [ … ] })
   Додає підрівні ПІСЛЯ наявних: t знову росте від 0 до 1, старі підрівні й прогрес не змінюються.
   Можна викликати кілька разів (ще +20, ще +10…). Звання рахуються від першої частини, тому не знижуються. */
function extendCourse(id, part) {
  const c = NODES[id];
  if (CHUNK_MODE && c && c.kind === 'course' && part && typeof part.task === 'function') {
    const k = chunkSeq[id] || 0;                 // k-та частина (порядок збігається з описом у game.js)
    if (!c.more[k]) { console.error(`chunk ${id}: у файлі більше частин, ніж в описі`); return false; }
    c.more[k].task = part.task;
    chunkSeq[id] = k + 1;
    return true;
  }
  if (c && c.kind === 'course' && part && part.lazy && Number.isInteger(part.subs) && part.subs >= 1) {   // опис частини; завдання прийдуть із chunk
    c.more.push({ subs: part.subs, task: null });
    c.subs += part.subs;
    c.items = c.items.concat(part.items || []);
    return true;
  }
  if (!c || c.kind !== 'course' || !part || !(Number.isInteger(part.subs) && part.subs >= 1) || typeof part.task !== 'function') {
    console.error(`extendCourse(${id}): потрібен наявний розділ, subs ≥ 1 і task(t)`);
    return false;
  }
  c.more.push({ subs: part.subs, task: part.task });
  c.subs += part.subs;
  c.items = c.items.concat(part.items || []);
  return true;
}

/* ---------- Розмір розділу (без жорстких лімітів) ---------- */
const DEFAULT_SUBS = 20;          // підрівнів у розділі (можна свій: subs:50)
const DEFAULT_TASKS = 10;         // завдань у підрівні (можна свій: tasksPerSub:15)
const DEFAULT_SEEN_CAP = 160;     // скільки останніх завдань пам'ятаємо (можна свій: seenCap:400)
const MAX_NEED_STEP = 3;          // більше 3 неможливо: за підрівень дають максимум 3⭐ — рівні стали б недосяжні
const DEFAULT_NEED_STEP = 1.5;    // скільки зірок на підрівень потрібно, щоб відкривати далі (needStep)
const subsOf = (id) => (NODES[id] && NODES[id].subs) || DEFAULT_SUBS;
const tasksOf = (id) => (NODES[id] && NODES[id].tasksPerSub) || DEFAULT_TASKS;
const seenCapOf = (id) => (NODES[id] && NODES[id].seenCap) || DEFAULT_SEEN_CAP;
/* Скільки зірочок у розділі треба, щоб відкрити підрівень k */
const subNeed = (id, k) => {
  const step = NODES[id] && typeof NODES[id].needStep === 'number' ? NODES[id].needStep : DEFAULT_NEED_STEP;
  return k <= 1 ? 0 : Math.floor((k - 1) * step);
};

/* ---------- Ліниве завантаження завдань ----------
   Розділ може не містити task(), а мати lazy:true (файл chunks/<id>.js) або lazy:'шлях/до/файлу.js'.
   Файл-«шматок» викликає provideTasks('<id>', функціяЗавдань). Гра підвантажує його, коли дитина
   натискає на підрівень. Метадані розділу (назва, ціна аксесуарів) лишаються в основному файлі. */
const CHUNK_DIR = 'chunks/';
const chunkLoads = {};
function provideTasks(id, fn) {
  if (NODES[id] && NODES[id].kind === 'course' && typeof fn === 'function') NODES[id].task = fn;
  else console.error(`provideTasks(${id}): невідомий розділ або не функція`);
}
function loadCourse(id) {
  const n = NODES[id];
  if (!n || typeof n.task === 'function') return Promise.resolve(true);
  if (!n.lazy) return Promise.reject(new Error('немає завдань: ' + id));
  if (chunkLoads[id]) return chunkLoads[id];
  const src = typeof n.lazy === 'string' ? n.lazy : CHUNK_DIR + id + '.js';
  chunkLoads[id] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => (typeof n.task === 'function' ? resolve(true) : (delete chunkLoads[id], reject(new Error('файл не передав завдань: ' + src))));
    s.onerror = () => { delete chunkLoads[id]; reject(new Error('не вдалося завантажити ' + src)); };
    document.head.appendChild(s);
  });
  return chunkLoads[id];
}

/* ---------- Малюнки аксесуарів: завантажуються лише коли потрібні ----------
   Аксесуар може мати svg прямо в описі (малий) АБО окремий файл src/art/<id>.js:
   provideArt('<id>', `<path …/>`);   (build.sh копіює їх у art/). Підвантажується <script>-ом, тож працює і з file://. */
const ART_DIR = 'art/';
const ITEM_ART = {};
const artLoads = {};
function provideArt(id, svg) { ITEM_ART[id] = svg; }
const ART_FAILED = {};
const SLOT_SPOT = { head: [100, 30], face: [100, 92], eyes: [100, 88], neck: [100, 142], back: [100, 175] };
/* Запасний малюнок, якщо файл art/<id>.js не знайдено: емодзі аксесуара на місці його слота (одяг усе одно видно) */
function fallbackArt(it) {
  const [x, y] = SLOT_SPOT[it.slot] || [100, 120];
  return `<text x="${x}" y="${y}" font-size="54" text-anchor="middle" dominant-baseline="middle">${it.icon}</text>`;
}
/* Підгонка одягу під помічника: [зсув X, зсув Y, масштаб] від «якоря» слота */
const SLOT_ANCHOR = { head: [100, 40], face: [100, 84], ears: [100, 90], neck: [100, 138], back: [100, 130] };
function fitTransform(slot, f) {
  const a = SLOT_ANCHOR[slot] || [100, 120];
  return `translate(${f[0]} ${f[1]}) translate(${a[0]} ${a[1]}) scale(${f[2]}) translate(${-a[0]} ${-a[1]})`;
}
/* Повна підгонка аксесуара на помічнику: спершу за слотом (slotTransforms), потім точково за предметом (itemFit) */
function accTransform(def, it) {
  const s = (def.slotTransforms || {})[it.slot] || '';
  const f = (def.itemFit || {})[it.id];
  return (s + ' ' + (f ? fitTransform(it.slot, f) : '')).trim();
}
const artOf = (it) => it.svg || ITEM_ART[it.id] || (ART_FAILED[it.id] ? fallbackArt(it) : '');
function ensureItemArt(ids) {
  return Promise.all(ids.map((id) => {
    const it = ITEM_BY_ID[id];
    if (!it || artOf(it)) return true;
    if (artLoads[id]) return artLoads[id];
    artLoads[id] = new Promise((resolve) => {
      const sc = document.createElement('script');
      sc.src = ART_DIR + id + '.js';
      sc.onload = () => resolve(true);
      sc.onerror = () => {
        delete artLoads[id]; ART_FAILED[id] = true;
        console.error('Немає малюнка аксесуара: ' + sc.src);
        if (!ART_FAILED._said && typeof say === 'function') { ART_FAILED._said = true; say('Не знайшов малюнки одягу. Поклади папку art поруч з index.html.'); }
        resolve(false);
      };
      document.head.appendChild(sc);
    });
    return artLoads[id];
  }));
}
/* Перевірка (у консолі): await checkArt() → список аксесуарів без малюнка */
function checkArt() { return ensureItemArt(ALL_ITEMS).then(() => ITEMS.filter((it) => !artOf(it)).map((it) => it.id)); }

/* ---------- Зв'язки дерева (будуються в finalizeRegistry) ---------- */
function rebuildTree() {
  NODE_LIST.forEach((n) => { n.children = []; });
  NODE_LIST.forEach((n) => {
    if (n.id === ROOT_ID) return;
    const p = NODES[n.parent];
    if (!p || p.kind !== 'group') { console.error(`Вузол ${n.id}: батька «${n.parent}» не знайдено`); return; }
    p.children.push(n);
  });
  NODE_LIST.forEach((n) => n.children.sort((a, b) => (a.order || 0) - (b.order || 0) || a.seq - b.seq));
}

/* Чи є в гілці хоч один відкритий розділ */
function hasContent(n) {
  if (n.hidden) return false;
  if (n.kind === 'course') return true;
  return n.children.some(hasContent);
}
const childrenOf = (id) => (NODES[id] ? NODES[id].children.filter(hasContent) : []);
function ancestorsOf(id) {                    // [root, …, вузол]
  const out = [];
  for (let n = NODES[id], guard = 0; n && guard < 50; n = NODES[n.parent], guard++) out.unshift(n);
  return out;
}
function coursesUnder(id) {
  const n = NODES[id];
  if (!n) return [];
  if (n.kind === 'course') return n.hidden ? [] : [n];
  return n.children.reduce((a, c) => a.concat(coursesUnder(c.id)), []);
}
const courseTitle = (id) => (NODES[id] ? `${NODES[id].icon} ${NODES[id].title}` : id);

/* Репліки помічника: розділ → предмет → загальні */
function courseLines(id, kind, fallback) {
  const c = NODES[id];
  if (c && c[kind] && c[kind].length) return c[kind];
  const s = c && c.subject && SUBJECTS[c.subject];
  if (s && s[kind] && s[kind].length) return s[kind];
  const up = c && NODES[c.parent];
  if (up && up.subject && SUBJECTS[up.subject] && SUBJECTS[up.subject][kind] && SUBJECTS[up.subject][kind].length) return SUBJECTS[up.subject][kind];
  return fallback;
}

/* ==========================================================
   ВІКОВІ ГРУПИ: валюта, звання, видимість нагород.
   match: { grades: [1,2,3,4] } або { nodes: ['hobby-chess'] }
   ========================================================== */
const BANDS = [];
function registerBand(def) {
  if (!def || !def.id) { console.error('registerBand: потрібен id'); return; }
  BANDS.push(Object.assign({
    title: def.id, currency: { icon: '⭐', name: 'зірочки' }, match: {}, ranks: [],
    fallback: false
  }, def));
}
registerBand({
  id: 'junior', title: 'Молодші класи (1–4)', match: { grades: [1, 2, 3, 4] },
  currency: { icon: '⭐', name: 'зірочки' },
  ranks: [{ pct: 0, title: 'Малюк-дослідник' }, { pct: 8, title: 'Допитливий' }, { pct: 25, title: 'Знавець' }, { pct: 55, title: 'Майстер' }, { pct: 85, title: 'Чемпіон' }]
});
registerBand({
  id: 'middle', title: 'Середні класи (5–8)', match: { grades: [5, 6, 7, 8] },
  currency: { icon: '💎', name: 'кристали' },
  ranks: [{ pct: 0, title: 'Новачок' }, { pct: 8, title: 'Шукач' }, { pct: 25, title: 'Знавець' }, { pct: 55, title: 'Експерт' }, { pct: 85, title: 'Легенда' }]
});
registerBand({
  id: 'senior', title: 'Старші класи (9–12)', match: { grades: [9, 10, 11, 12] },
  currency: { icon: '🏅', name: 'бали' },
  ranks: [{ pct: 0, title: 'Початківець' }, { pct: 8, title: 'Практик' }, { pct: 25, title: 'Спеціаліст' }, { pct: 55, title: 'Експерт' }, { pct: 85, title: 'Майстер' }]
});
registerBand({
  id: 'free', title: 'Хобі та цікавинки', fallback: true,
  currency: { icon: '🎈', name: 'бонуси' },
  ranks: [{ pct: 0, title: 'Мандрівник' }, { pct: 8, title: 'Дослідник' }, { pct: 25, title: 'Знавець' }, { pct: 55, title: 'Майстер' }, { pct: 85, title: 'Гуру' }]
});

function bandOf(id) {
  const chain = ancestorsOf(id);
  const b = BANDS.find((band) => !band.fallback && chain.some((n) =>
    (band.match.nodes && band.match.nodes.includes(n.id)) || (band.match.grades && band.match.grades.includes(n.grade))));
  return b || BANDS.find((x) => x.fallback) || BANDS[0];
}

/* ==========================================================
   ГАМАНЦІ: нагороди накопичуються окремо для кожного класу/хобі
   (найближчий предок із wallet: true).
   ========================================================== */
function walletNodeOf(id) {
  const chain = ancestorsOf(id);
  for (let i = chain.length - 1; i >= 0; i--) if (chain[i].wallet) return chain[i].id;
  return ROOT_ID;
}
const currencyOf = (walletId) => bandOf(walletId).currency;

/* ==========================================================
   АКСЕСУАРИ
   item: { id, slot, icon, name, price, need, line, svg?, scope?, wallet?, bands? }
   scope — вузол дерева (розділ, предмет, клас…) або 'all': звідки рахуються зірочки для відкриття.
   ========================================================== */
const ITEMS = [];
const ITEM_BY_ID = {};
const SLOTS = {};
let ALL_ITEMS = [];

/* ==========================================================
   ПЕРСОНАЖІ-ПОМІЧНИКИ
   { id, name: {nom,gen,dat,acc,ins}, icon, svg, slotTransforms, voice, stages, bands }
   Малюнок будується на спільній сітці 200×250 (очі ~ y82, шия ~ y134),
   тому аксесуари підходять усім персонажам.
   ========================================================== */
const CHARACTERS = [];
const CHARACTER_BY_ID = {};
function registerCharacter(def) {
  if (!def || !ID_PATTERN.test(def.id || '')) { console.error('registerCharacter: поганий id', def && def.id); return; }
  /* файл помічника, що прийшов окремим chunks/h-<id>.js: дописуємо важке (малюнок, одяг, голос) до наявного опису */
  if (CHUNK_MODE && CHARACTER_BY_ID[def.id]) {
    const ex = CHARACTER_BY_ID[def.id];
    ['svg', 'slotTransforms', 'itemFit', 'voice'].forEach((k) => { if (def[k] !== undefined) ex[k] = def[k]; });
    ex.loaded = true;
    return;
  }
  if (CHARACTER_BY_ID[def.id]) { console.error('registerCharacter: повторний id', def.id); return; }
  const ch = Object.assign({ icon: '🙂', slotTransforms: {}, voice: {}, svg: '', loaded: !def.lazy, stages: [{ at: 0, id: 'base', title: def.name ? def.name.nom : def.id, scale: 1 }], bands: null }, def);
  ch.stages.sort((a, b) => a.at - b.at);
  CHARACTERS.push(ch);
  CHARACTERS.sort((a, b) => (a.order || 99) - (b.order || 99));      // порядок у виборі помічника
  CHARACTER_BY_ID[ch.id] = ch;
}

/* Помічник вантажиться, лише коли потрібен: поточний — на старті, інші — коли дитина обирає їх у магазині
   або відкриває картку друга з таким помічником. Опис (ім'я, іконка, ступені) завжди в game.js. */
const charLoads = {};
function ensureCharacter(id) {
  const ch = CHARACTER_BY_ID[id];
  if (!ch || ch.loaded) return Promise.resolve(true);
  if (charLoads[id]) return charLoads[id];
  charLoads[id] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = ch.lazy;
    s.onload = () => (ch.loaded ? resolve(true) : (delete charLoads[id], reject(new Error('файл не передав помічника: ' + ch.lazy))));
    s.onerror = () => { delete charLoads[id]; reject(new Error('не вдалося завантажити ' + ch.lazy)); };
    document.head.appendChild(s);
  });
  return charLoads[id];
}

/* ==========================================================
   ДОСЯГНЕННЯ (значки): { id, title, icon, desc, check(S) → boolean, reward? }
   ========================================================== */
const ACHIEVEMENTS = [];
function registerAchievement(def) {
  if (!def || !ID_PATTERN.test(def.id || '') || ACHIEVEMENTS.some((a) => a.id === def.id)) { console.error('registerAchievement: поганий або повторний id', def && def.id); return; }
  ACHIEVEMENTS.push(Object.assign({ icon: '🏅', desc: '', check: () => false }, def));
}

/* ==========================================================
   ПОДІЇ (хуки) — точки підключення зовнішніх джерел.
   Події: 'sublevel:done', 'course:started', 'badge:earned', 'item:bought',
          'streak:updated', 'character:changed', 'stage:changed'.
   За замовчуванням нічого зовнішнього не викликається: гра працює офлайн.
   ========================================================== */
const Hooks = {
  list: {},
  on(evt, fn) { (this.list[evt] = this.list[evt] || []).push(fn); },
  emit(evt, data) {
    (this.list[evt] || []).forEach((fn) => {
      try { const r = fn(data); if (r && r.catch) r.catch(() => {}); } catch (e) { /* зовнішній код не повинен ламати гру */ }
    });
  }
};
const INTEGRATIONS = [];
/* { id, on: { 'sublevel:done': (data) => … }, message: (ctx) => string | Promise<string> | null } */
function registerIntegration(def) {
  if (!def || !def.id) return;
  INTEGRATIONS.push(def);
  Object.keys(def.on || {}).forEach((evt) => Hooks.on(evt, def.on[evt]));
}
/* Повідомлення від зовнішнього джерела (напр., від батьків): перше непорожнє */
async function externalMessage(ctx) {
  for (const it of INTEGRATIONS) {
    if (typeof it.message !== 'function') continue;
    try { const m = await it.message(ctx); if (m) return String(m); } catch (e) { /* ігноруємо */ }
  }
  return null;
}

/* ==========================================================
   ФІНАЛІЗАЦІЯ (викликається один раз перед стартом)
   ========================================================== */
function finalizeRegistry() {
  rebuildTree();
  ITEMS.length = 0;
  NODE_LIST.forEach((n) => {
    (n.items || []).forEach((it) => {
      if (ITEMS.some((x) => x.id === it.id)) { console.error('Дублікат аксесуара: ' + it.id); return; }
      ITEMS.push(Object.assign({ scope: n.id, need: 0, price: 10, slot: 'head', icon: '🎁', name: it.id, line: '' }, it));
    });
  });
  Object.keys(ITEM_BY_ID).forEach((k) => delete ITEM_BY_ID[k]);
  Object.keys(SLOTS).forEach((k) => delete SLOTS[k]);
  ITEMS.forEach((it) => {
    ITEM_BY_ID[it.id] = it;
    (SLOTS[it.slot] = SLOTS[it.slot] || []).push(it.id);
  });
  ALL_ITEMS = ITEMS.map((it) => it.id);
}

/* ---------- Підрахунки по дереву ---------- */
function scopeCourses(scope) {
  if (scope === 'all') return COURSES.filter((c) => !c.hidden);
  return coursesUnder(scope);
}
const scopeStars = (scope) => scopeCourses(scope).reduce((s, c) => s + levelStars(c.id), 0);
const scopeMax = (scope) => scopeCourses(scope).reduce((s, c) => s + subsOf(c.id) * 3, 0);
function scopeTitle(scope) {
  if (scope === 'all') return '🌟 Усі розділи';
  return NODES[scope] ? courseTitle(scope) : scope;
}

/* Підсумок за вузлом: зірки, максимум, пройдено підрівнів, зароблено нагород */
function nodeStats(id) {
  const cs = scopeCourses(id);
  let stars = 0, done = 0, earned = 0, max = 0, total = 0, rankMax = 0;
  cs.forEach((c) => {
    max += subsOf(c.id) * 3;
    total += subsOf(c.id);
    rankMax += c.baseSubs * 3;
    stars += levelStars(c.id);
    done += Object.keys(progOf(c.id)).filter((k) => G.prog[c.id][k] > 0).length;
    earned += G.earned[c.id] || 0;
  });
  return { stars, max, rankMax, done, total, earned, courses: cs.length };
}

/* ---------- Вибір завдання без повторів ---------- */
function makeTask(courseId, sub, i, seen) {
  const c = NODES[courseId];
  let start = 0, len = c.baseSubs, maker = c.task;
  for (const part of c.more) {          // у якій частині розділу цей підрівень
    if (sub <= start + len) break;
    start += len; len = part.subs; maker = part.task;
  }
  const t = clamp((sub - 1 - start + i / tasksOf(courseId)) / len, 0, 0.999);
  if (typeof maker !== 'function') throw new Error('завдання розділу ще не завантажено');
  let task, tries = 0;
  do { task = maker(t); tries++; } while (seen.has(task.key) && tries < 80);
  task.repeat = seen.has(task.key);
  seen.delete(task.key);
  seen.add(task.key);
  return task;
}

/* ---------- Бонуси: жарти та міні-ігри ----------
   registerJokes([{k:'joke'|'fact'|'riddle…', t:'…', only?:'owl'}]) — НОВІ лише в кінець списку.
   registerBonusGame({id, order, title, hint, run(root, api)}) — гра в окремому файлі src/bonus/games/.
   title/hint можуть містити {nom}{gen}{acc}{ins} — форми імені помічника. order не змінювати. */
const JOKES = [];
function registerJokes(list) { list.forEach((j) => JOKES.push(j)); }
const BONUS_GAMES = [];
const BONUS_GAME_BY_ID = {};
function registerBonusGame(def) {
  if (BONUS_GAME_BY_ID[def.id]) { console.error('Дублікат гри: ' + def.id); return; }
  BONUS_GAME_BY_ID[def.id] = def;
  BONUS_GAMES.push(def);
  BONUS_GAMES.sort((a, b) => (a.order || 0) - (b.order || 0));
}

/* ---------- Привітання головної сторінки (див. src/home/greetings.js) ---------- */
const GREETINGS = {};
function registerGreetings(group, lines) { (GREETINGS[group] = GREETINGS[group] || []).push(...lines); }

/* ---------- Типи завдань ----------
   Тип = «як виглядає відповідь». За замовчуванням 'choice' (кнопки). Новий тип (поле вводу,
   шахова дошка, перетягування…) додається файлом у src/tasktypes/ і НЕ чіпає ядро.
   registerTaskType(id, {
     render(box, task, ctx)      — малює відповідь у box; на відповідь дитини викликає ctx.submit(value, el)
     check(task, value) → bool   — (необов'язково) перевірка; типово String(value) === String(task.correct)
     wrong(box, task, tries, el) — (необов'язково) що показати після помилки (без слова «Помилка»)
     correct(box, task, el)      — (необов'язково) позначити правильну відповідь
     lock(box)                   — (необов'язково) заблокувати введення
     validate(task) → [рядки]    — (необов'язково) перевірка завдання у validateCourses
   } */
const TASK_TYPES = {};
function registerTaskType(id, def) {
  if (TASK_TYPES[id]) { console.error('Дублікат типу завдання: ' + id); return; }
  TASK_TYPES[id] = def;
}
const taskTypeOf = (t) => TASK_TYPES[t.type || 'choice'];

/* ---------- Перевірки (у консолі браузера: validateCourses(10), validateCatalog()) ---------- */
function validateCatalog() {
  const p = [];
  NODE_LIST.forEach((n) => {
    if (n.id !== ROOT_ID && !(NODES[n.parent] && NODES[n.parent].kind === 'group')) p.push(`${n.id}: немає батьківської групи «${n.parent}»`);
    if (n.kind === 'group' && n.id !== ROOT_ID && !n.children.length && !n.hidden && !n.placeholder) p.push(`${n.id}: порожня група`);
    if (n.color && !COURSE_COLORS.includes(n.color)) p.push(`${n.id}: невідомий колір ${n.color}`);
    if (n.kind === 'course' && n.needStep > 2) p.push(`${n.id}: needStep ${n.needStep} — майже кожен рівень треба проходити на 3⭐ (рекомендовано ≤ 2)`);
    if (n.term > 1 && !NODES[termPrevId(n)]) p.push(`${n.id}: немає попереднього ${n.tier ? 'ступеня' : 'півріччя'} ${termPrevId(n)} — розділ буде відкритий одразу`);
  });
  ITEMS.forEach((it) => {
    if (it.scope !== 'all' && !NODES[it.scope]) p.push(`аксесуар ${it.id}: невідомий scope ${it.scope}`);
  });
  return p;
}

/* Для lazy-розділів спершу: await loadAllCourses() */
function loadAllCourses() { return Promise.all(COURSES.map((c) => loadCourse(c.id))); }

function validateCourses(runs) {
  const problems = [];
  COURSES.forEach((c) => {
    if (typeof c.task !== 'function') { problems.push(`${c.id}: завдання не завантажено (lazy) — спершу await loadAllCourses()`); return; }
    for (let r = 0; r < (runs || 1); r++) {
      const seen = new Set();
      for (let sub = 1; sub <= subsOf(c.id); sub++) {
        for (let i = 0; i < tasksOf(c.id); i++) {
          let t;
          try { t = makeTask(c.id, sub, i, seen); } catch (e) { problems.push(`${c.id} ${sub}/${i}: ${e.message}`); continue; }
          if (!t.text || !t.key || !t.hintText) problems.push(`${c.id} ${sub}/${i}: немає text/key/hintText`);
          const ty = taskTypeOf(t);
          if (!ty) { problems.push(`${c.id} ${sub}/${i}: невідомий тип завдання «${t.type}»`); continue; }
          if (ty.validate) ty.validate(t).forEach((m) => problems.push(`${c.id} ${sub}/${i}: ${m}`));
          if (t.repeat) problems.push(`${c.id} ${sub}/${i}: повтор завдання`);
          mediaProblemsOf(t).forEach((m) => problems.push(`${c.id} ${sub}/${i}: ${m}`));
        }
      }
    }
  });
  return problems;
}

/* ---------- Ефекти «привернути увагу» (2-га сходинка реакції на балування) ----------
   registerAttention('id', function (ctx) {...}, ['коментар помічника', ...])
   ctx: { icon (емодзі помічника), fx (шар для ефектів) }. Коментарі підходять САМЕ до цього ефекту (можна {nom}/{gen}…).
   Новий ефект = один виклик у src/attention/; ядро (core/attention.js) бере випадковий і не повторює попередній поспіль. */
const ATTENTION = {};
const ATTENTION_LINES = {};
function registerAttention(id, run, lines) {
  if (!ID_PATTERN.test(id || '') || typeof run !== 'function' || ATTENTION[id]) { console.error('registerAttention: поганий або повторний id', id); return; }
  ATTENTION[id] = run;
  ATTENTION_LINES[id] = Array.isArray(lines) ? lines : [];
}

/* ==========================================================
   ВЕРХНІ РОЗДІЛИ ДЕРЕВА (області). Порожні області в грі не показуються.
   «Школа» створюється автоматично, коли з'являється розділ з grade + subject.
   Хобі та цікавинки: у групу 'hobby' (або 'extra') додавайте скільки завгодно тем, а в кожну — скільки
   завгодно підтем будь-якої глибини; назви й id довільні. Кожна тема 1-го рівня під 'hobby' отримує
   свій гаманець автоматично (wallet:false — вимкнути). Файли можна класти в підпапки: src/catalog/<будь-що>/*.js.
     registerNode({ id: 'моя-тема',   parent: 'hobby',    title: '…', icon: '…', color: 'purple' });
     registerNode({ id: 'моя-підтема', parent: 'моя-тема', title: '…', icon: '…' });   // і так далі вглиб
     registerCourse({ id: 'мій-розділ', parent: 'моя-підтема', title: '…', task: …, subs: 20, tasksPerSub: 10 });
   ========================================================== */
registerNode({ id: 'hobby', placeholder: true, title: 'Хобі', icon: '🎨', color: 'pink', order: 2, desc: 'Те, що подобається' });
registerNode({ id: 'extra', placeholder: true, title: 'Для цікавості', icon: '🎈', color: 'teal', order: 3, desc: 'Поза шкільною програмою', wallet: true });

/* ЗГЕНЕРОВАНО tools/split-courses.js: описи розділів; завдання — у chunks/c-*.js (підвантажуються за потреби) */

/* опис: src/courses/english1/animals.js → chunks/c-english1-animals.js */
registerCourse({"id":"english1-animals","grade":1,"subject":"english","order":1,"title":"Тварини","icon":"🐱","color":"teal","desc":"Слова про тварин","intro":["Hello! Сьогодні вчимо слова про тварин."],"tips":["Слова легко вивчити, якщо їх повторювати."],"subs":4,"lazy":"chunks/c-english1-animals.js?v=0.4.1"});

/* опис: src/courses/english1/numbers.js → chunks/c-english1-numbers.js */
registerCourse({"id":"english1-numbers","grade":1,"subject":"english","order":2,"title":"Числа","icon":"🔢","color":"orange","desc":"Числа від 1 до 10","intro":["One, two, three! Рахуємо англійською."],"tips":["Рахуй на пальцях — так легше запам’ятати."],"subs":3,"lazy":"chunks/c-english1-numbers.js?v=0.4.1"});

/* опис: src/courses/math1_castle.js → chunks/c-math1_castle.js */
registerCourse({"id":"math1-castle","grade":1,"subject":"math","order":4,"title":"Геометричний замок","icon":"🏰","color":"purple","desc":"Фігури і форми","intro":["Круг — він і в Африці круг.","У замку все гарне, а найбільше кути.","Фігури! Скажи ж, цікаво?"],"tips":["У квадрата сторони однакові. Бо він справедливий.","Куля котиться. Куб — ні. Тому й куб.","Трикутник має три кути. Це не секрет."],"items":[{"id":"hat","slot":"head","icon":"🎉","name":"Капелюшок","price":5,"need":0,"line":"Свято! Невідомо чиє, але свято."},{"id":"jester","slot":"head","icon":"🤡","name":"Ковпак блазня","price":22,"need":8,"line":"Дзень-дзелень! Королю — гарного дня."},{"id":"crown","slot":"head","icon":"👑","name":"Корона","price":40,"need":15,"line":"Ваша Совість… тобто Високість!"},{"id":"helmet","slot":"head","icon":"🛡️","name":"Лицарський шолом","price":55,"need":22,"line":"Ніхто не страшний, коли ти в шоломі."},{"id":"wizard","slot":"head","icon":"🧙","name":"Чарівний капелюх","price":85,"need":38,"line":"Абракадабра! Дві цукерки — і п’ять."},{"id":"bigcrown","slot":"head","icon":"🏆","name":"Велика корона","price":120,"need":52,"line":"Тепер я королева лісу, замку й кухні."}],"lazy":"chunks/c-math1_castle.js?v=0.4.1"});

/* опис: src/courses/math1_forest.js → chunks/c-math1_forest.js */
registerCourse({"id":"math1-forest","grade":1,"subject":"math","order":1,"title":"Числовий ліс","icon":"🌳","color":"green","desc":"Додаємо і віднімаємо","intro":["Рахуємо! Хто ж за нас порахує?","Горішки самі себе не порахують.","Ліс шумить, а ми лічимо."],"tips":["Не вмієш — рахуй на пальцях. Пальці — то арифмометр.","Стрибай через десяток, як через калюжу.","Додавання: було трохи, стало більше."],"items":[{"id":"leaf","slot":"back","icon":"🍃","name":"Листяні крильця","price":8,"need":0,"line":"Тепер я лісова. Майже фея."},{"id":"satchel","slot":"back","icon":"👜","name":"Сумка з горішками","price":20,"need":8,"line":"Горішки — на чорний день. День сьогодні світлий."},{"id":"butterfly","slot":"back","icon":"🦋","name":"Крила-метелика","price":50,"need":22,"line":"Я метелик! Правда, важкий."},{"id":"fairy","slot":"back","icon":"🧚","name":"Чарівні крила","price":100,"need":42,"line":"Оце так розкіш. Прямо в казку!"}],"lazy":"chunks/c-math1_forest.js?v=0.4.1"});

/* опис: src/courses/math1_scales.js → chunks/c-math1_scales.js */
registerCourse({"id":"math1-scales","grade":1,"subject":"math","order":2,"title":"Терези порівняння","icon":"⚖️","color":"orange","desc":"Більше, менше чи рівно?","intro":["Терези не брешуть. Майже ніколи.","Що більше — те більше. Така ось філософія.","Порівнюємо! Люди це люблять."],"tips":["Рахуй спочатку, порівнюй потім. Так мудріше.","Дзьоб дивиться на більше число. Знак теж.","Знак «=» — це коли все чесно."],"items":[{"id":"glasses","slot":"face","icon":"🕶️","name":"Окуляри","price":10,"need":0,"line":"Тепер я ще розумніша. Хоч куди!"},{"id":"stargl","slot":"face","icon":"🤩","name":"Зоряні окуляри","price":18,"need":6,"line":"Бачу зірки. Не від болю — від краси."},{"id":"mustache","slot":"face","icon":"🥸","name":"Вуса","price":30,"need":14,"line":"Серйозна сова з вусами. Бояться всі."},{"id":"monocle","slot":"face","icon":"🧐","name":"Монокль","price":55,"need":26,"line":"Дивлюсь на тебе з великою повагою."},{"id":"shades","slot":"face","icon":"😎","name":"Круті окуляри","price":90,"need":45,"line":"Ніч — а я в окулярах. Круто ж!"},{"id":"headphones","slot":"ears","icon":"🎧","name":"Навушники","price":25,"need":10,"line":"Слухаю музику терезів: туп-туп."}],"lazy":"chunks/c-math1_scales.js?v=0.4.1"});

/* опис: src/courses/math1_units.js → chunks/c-math1_units.js */
registerCourse({"id":"math1-units","grade":1,"subject":"math","order":3,"title":"Країна величин","icon":"📏","color":"brand","desc":"Сантиметри, кілограми, гривні","intro":["Міряємо все, що не втекло.","Гривня до гривні — буде касочка.","Сантиметр — штука серйозна."],"tips":["У метрі — сто сантиметрів. Нічого не вигадую.","Гривня тихо рахує, а копійка — ще тихіше.","Дециметр — це десять сантиметрів. Запиши на лобі."],"items":[{"id":"bowtie","slot":"neck","icon":"🎀","name":"Метелик","price":15,"need":0,"line":"Оце я на прийомі! Подавайте горішки."},{"id":"scarf","slot":"neck","icon":"🧣","name":"Шарфик","price":20,"need":5,"line":"Тепло, як у бабусі на печі."},{"id":"tie","slot":"neck","icon":"👔","name":"Краватка","price":28,"need":12,"line":"Тепер я при посаді. При якій — не скажу."},{"id":"tape","slot":"neck","icon":"📏","name":"Метр на шиї","price":48,"need":24,"line":"Міряю все підряд. Навіть тебе."},{"id":"coins","slot":"neck","icon":"🪙","name":"Гривневе намисто","price":70,"need":36,"line":"Багата, як сова в казці!"},{"id":"medal","slot":"neck","icon":"🥇","name":"Золота медаль","price":110,"need":50,"line":"Медаль! Ну, давно пора."}],"lazy":"chunks/c-math1_units.js?v=0.4.1"});

/* опис: src/courses/ukrainian1/syllables.js → chunks/c-ukrainian1-syllables.js */
registerCourse({"id":"ukrainian1-sounds","grade":1,"subject":"ukrainian","order":1,"title":"Склади й букви","icon":"🔤","color":"purple","desc":"Склади, перша буква, голосні й приголосні","intro":["Слухай слова уважно — і лічи склади!"],"tips":["Скільки голосних у слові — стільки й складів."],"subs":4,"lazy":"chunks/c-ukrainian1-syllables.js?v=0.4.1"});

/* опис: src/levels/math1_castle_21.js → chunks/c-math1_castle.js */
extendCourse("math1-castle", {"subs":20,"items":[{"id":"pirate","slot":"head","icon":"🏴‍☠️","name":"Капітанський капелюх","price":70,"need":66,"line":"Йо-хо-хо і пляшка молока!"},{"id":"unicorn","slot":"head","icon":"🦄","name":"Ріг єдинорога","price":100,"need":84,"line":"Я єдиноріг. Не сперечайся."},{"id":"astro","slot":"head","icon":"👨‍🚀","name":"Шолом космонавта","price":150,"need":102,"line":"Космос! Уроки видно згори."}],"lazy":true});

/* опис: src/levels/math1_forest_21.js → chunks/c-math1_forest.js */
extendCourse("math1-forest", {"subs":20,"items":[{"id":"cape","slot":"back","icon":"🦸","name":"Плащ героя","price":70,"need":66,"line":"Плащ є. Подвиги — потім."},{"id":"jetpack","slot":"back","icon":"🚀","name":"Ранець-ракета","price":100,"need":84,"line":"Поїхали! Тільки недалеко."},{"id":"dragonwings","slot":"back","icon":"🐉","name":"Крила дракона","price":150,"need":102,"line":"Я дракон. Вогню не буде."}],"lazy":true});

/* опис: src/levels/math1_scales_21.js → chunks/c-math1_scales.js */
extendCourse("math1-scales", {"subs":20,"items":[{"id":"heartgl","slot":"face","icon":"😍","name":"Окуляри-сердечка","price":70,"need":66,"line":"Дивлюсь на числа з любов’ю."},{"id":"earmuffs","slot":"ears","icon":"🧸","name":"Пухнасті навушники","price":100,"need":84,"line":"Тепло вухам. Мудрість не мерзне."},{"id":"mask","slot":"face","icon":"🎭","name":"Золота маска","price":150,"need":102,"line":"Хто це? Ніхто не вгадає."}],"lazy":true});

/* опис: src/levels/math1_units_21.js → chunks/c-math1_units.js */
extendCourse("math1-units", {"subs":20,"items":[{"id":"bell","slot":"neck","icon":"🔔","name":"Дзвіночок","price":70,"need":66,"line":"Дзень! Перерва оголошена."},{"id":"garland","slot":"neck","icon":"🌸","name":"Віночок на шиї","price":100,"need":84,"line":"Пахне літом і відмінними оцінками."},{"id":"gemneck","slot":"neck","icon":"💎","name":"Кристал мудрості","price":150,"need":102,"line":"Сяю. Від знань, звісно."}],"lazy":true});

/* Спільне для нових помічників: однакова сітка 200×250 (очі ~y82, шия ~y134, лапки y217), тому весь одяг пасує всім.
   makeStages(назви×5, [колір1, колір2]) — п'ять ступенів дорослішання (за зірками 0/40/150/400/800) із коштовністю на грудях. */
function makeStages(prefix, titles, gem) {
  const at = [0, 40, 150, 400, 800], sc = [0.82, 0.88, 0.94, 1.0, 1.04];
  const d1 = `<path d="M88 150 l12 -14 l12 14 l-12 14 Z" fill="${gem[0]}" stroke="${gem[1]}" stroke-width="3"/>`;
  const d2 = d1 + `<circle cx="100" cy="150" r="4" fill="#FFD54F"/>`;
  const d3 = `<path d="M80 144 l20 -20 l20 20 l-20 20 Z" fill="${gem[0]}" stroke="${gem[1]}" stroke-width="3"/><circle cx="100" cy="144" r="5" fill="#FFD54F"/>`;
  const extra = [null, null, d1, d2, d3];
  return titles.map((title, i) => Object.assign({ at: at[i], id: prefix + i, title, scale: sc[i] }, extra[i] ? { extra: extra[i] } : {}));
}

/* Підгонка одягу під помічника. Малюнки аксесуарів зроблені під Сову; для кожного помічника задаємо
   [зсув X, зсув Y, масштаб] по слотах: head (капелюхи), face (окуляри, вуса), ears (навушники), neck (краватки), back (крила, плащі).
   Масштаб рахується від «якоря» слота (SLOT_ANCHOR у registry.js). Точково під один предмет: itemFit: { astro: [0, 2, 0.9] }. Приклад: slotFit({ head: [0, 8, 0.9], face: [0, -10, 0.85] }) */
function slotFit(fit) {
  const out = {};
  Object.keys(fit).forEach((slot) => { out[slot] = fitTransform(slot, fit[slot]); });
  return out;
}

/* ЗГЕНЕРОВАНО tools/split-characters.js: описи помічників; малюнок, голос і привітання — у chunks/h-*.js */

/* опис: src/characters/bear.js → chunks/h-bear.js */
registerCharacter({"id":"bear","icon":"🐻","order":4,"swatch":"#D9A15B","name":{"nom":"Ведмежатко","gen":"Ведмежатка","dat":"Ведмежатку","acc":"Ведмежатко","ins":"Ведмежатком"},"stages":[{"at":0,"id":"bear0","title":"Ведмежатко","scale":0.82},{"at":40,"id":"bear1","title":"Молодий ведмідь","scale":0.88},{"at":150,"id":"bear2","title":"Ведмідь-силач","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/>"},{"at":400,"id":"bear3","title":"Мудрий ведмідь","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"bear4","title":"Ведмідь-герой","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-bear.js?v=0.4.1"});

/* опис: src/characters/cat.js → chunks/h-cat.js */
registerCharacter({"id":"cat","icon":"🐱","order":3,"swatch":"#9AA7B8","name":{"nom":"Кошеня","gen":"Кошеняти","dat":"Кошеняті","acc":"Кошеня","ins":"Кошеням"},"stages":[{"at":0,"id":"cat0","title":"Кошеня","scale":0.82},{"at":40,"id":"cat1","title":"Котик-вусань","scale":0.88},{"at":150,"id":"cat2","title":"Кіт-шукач","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#F4A6B7\" stroke=\"#C2185B\" stroke-width=\"3\"/>"},{"at":400,"id":"cat3","title":"Кіт-мудрець","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#F4A6B7\" stroke=\"#C2185B\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"cat4","title":"Кіт-легенда","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#F4A6B7\" stroke=\"#C2185B\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-cat.js?v=0.4.1"});

/* опис: src/characters/dragon.js → chunks/h-dragon.js */
registerCharacter({"id":"dragon","icon":"🐉","order":7,"swatch":"#8E6BEA","name":{"nom":"Дракончик","gen":"Дракончика","dat":"Дракончику","acc":"Дракончика","ins":"Дракончиком"},"stages":[{"at":0,"id":"dragon0","title":"Дракончик","scale":0.82},{"at":40,"id":"dragon1","title":"Молодий дракон","scale":0.88},{"at":150,"id":"dragon2","title":"Дракон-лицар","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FF8A65\" stroke=\"#D84315\" stroke-width=\"3\"/>"},{"at":400,"id":"dragon3","title":"Мудрий дракон","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FF8A65\" stroke=\"#D84315\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"dragon4","title":"Дракон-легенда","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#FF8A65\" stroke=\"#D84315\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-dragon.js?v=0.4.1"});

/* опис: src/characters/fox.js → chunks/h-fox.js */
registerCharacter({"id":"fox","icon":"🦊","order":2,"swatch":"#F08A3C","name":{"nom":"Лисеня","gen":"Лисеняти","dat":"Лисеняті","acc":"Лисеня","ins":"Лисеням"},"stages":[{"at":0,"id":"cub","title":"Лисеня","scale":0.82},{"at":40,"id":"young","title":"Молодий лис","scale":0.88},{"at":150,"id":"clever","title":"Хитрий лис","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#80CBC4\" stroke=\"#00897B\" stroke-width=\"3\"/>"},{"at":400,"id":"master","title":"Лис-мандрівник","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#80CBC4\" stroke=\"#00897B\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"legend","title":"Лис-легенда","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#80CBC4\" stroke=\"#00897B\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-fox.js?v=0.4.1"});

/* опис: src/characters/frog.js → chunks/h-frog.js */
registerCharacter({"id":"frog","icon":"🐸","order":6,"swatch":"#6BBF59","name":{"nom":"Жабеня","gen":"Жабеняти","dat":"Жабеняті","acc":"Жабеня","ins":"Жабеням"},"stages":[{"at":0,"id":"frog0","title":"Жабеня","scale":0.82},{"at":40,"id":"frog1","title":"Юна жаба","scale":0.88},{"at":150,"id":"frog2","title":"Жаба-мандрівниця","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFF176\" stroke=\"#F9A825\" stroke-width=\"3\"/>"},{"at":400,"id":"frog3","title":"Мудра жаба","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFF176\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"frog4","title":"Королівна жаб","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#FFF176\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-frog.js?v=0.4.1"});

/* опис: src/characters/owl.js → chunks/h-owl.js */
registerCharacter({"id":"owl","icon":"🦉","order":1,"swatch":"#A86F45","name":{"nom":"Сова","gen":"Сови","dat":"Сові","acc":"Сову","ins":"Совою"},"stages":[{"at":0,"id":"owlet","title":"Совеня","scale":0.82},{"at":40,"id":"young","title":"Молода сова","scale":0.88},{"at":150,"id":"student","title":"Сова-студентка","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/>"},{"at":400,"id":"wise","title":"Мудра Сова","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#E53935\"/>"},{"at":800,"id":"prof","title":"Сова-професорка","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#FFD54F\" stroke=\"#F9A825\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#E53935\"/>"}],"lazy":"chunks/h-owl.js?v=0.4.1"});

/* опис: src/characters/panda.js → chunks/h-panda.js */
registerCharacter({"id":"panda","icon":"🐼","order":5,"swatch":"#55606e","name":{"nom":"Панда","gen":"Панди","dat":"Панді","acc":"Панду","ins":"Пандою"},"stages":[{"at":0,"id":"panda0","title":"Пандочка","scale":0.82},{"at":40,"id":"panda1","title":"Молода панда","scale":0.88},{"at":150,"id":"panda2","title":"Панда-майстер","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#A5D6A7\" stroke=\"#388E3C\" stroke-width=\"3\"/>"},{"at":400,"id":"panda3","title":"Панда-мудрець","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#A5D6A7\" stroke=\"#388E3C\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"panda4","title":"Панда-легенда","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#A5D6A7\" stroke=\"#388E3C\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-panda.js?v=0.4.1"});

/* опис: src/characters/robot.js → chunks/h-robot.js */
registerCharacter({"id":"robot","icon":"🤖","order":8,"swatch":"#90A4AE","name":{"nom":"Робот","gen":"Робота","dat":"Роботу","acc":"Робота","ins":"Роботом"},"stages":[{"at":0,"id":"robot0","title":"Робо-малюк","scale":0.82},{"at":40,"id":"robot1","title":"Робот-помічник","scale":0.88},{"at":150,"id":"robot2","title":"Робот-інженер","scale":0.94,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#4FC3F7\" stroke=\"#0277BD\" stroke-width=\"3\"/>"},{"at":400,"id":"robot3","title":"Робот-майстер","scale":1,"extra":"<path d=\"M88 150 l12 -14 l12 14 l-12 14 Z\" fill=\"#4FC3F7\" stroke=\"#0277BD\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"150\" r=\"4\" fill=\"#FFD54F\"/>"},{"at":800,"id":"robot4","title":"Суперробот","scale":1.04,"extra":"<path d=\"M80 144 l20 -20 l20 20 l-20 20 Z\" fill=\"#4FC3F7\" stroke=\"#0277BD\" stroke-width=\"3\"/><circle cx=\"100\" cy=\"144\" r=\"5\" fill=\"#FFD54F\"/>"}],"lazy":"chunks/h-robot.js?v=0.4.1"});

/* ==========================================================
   ДОСЯГНЕННЯ (значки). S = playerStats():
   { totalStars, done, three, started, bestCourse, streak, owned }
   Щоб додати значок — додайте registerAchievement({...}); id не змінюємо.
   ========================================================== */
registerAchievement({ id: 'first-step',  icon: '🌱', title: 'Перший крок',      desc: 'Пройди перший підрівень',        check: (S) => S.done >= 1 });
registerAchievement({ id: 'ten-levels',  icon: '🔟', title: 'Десятка',          desc: 'Пройди 10 підрівнів',            check: (S) => S.done >= 10 });
registerAchievement({ id: 'fifty-levels',icon: '🚀', title: 'Не зупинити!',     desc: 'Пройди 50 підрівнів',            check: (S) => S.done >= 50 });
registerAchievement({ id: 'three-stars', icon: '🌟', title: 'Три зірки',        desc: 'Отримай 3 ⭐ за підрівень',      check: (S) => S.three >= 1 });
registerAchievement({ id: 'star-ten',    icon: '✨', title: 'Зоряна десятка',   desc: 'Збери 10 ⭐ за рівні',           check: (S) => S.totalStars >= 10 });
registerAchievement({ id: 'star-hundred',icon: '🌠', title: 'Сотня зірок',      desc: 'Збери 100 ⭐ за рівні',          check: (S) => S.totalStars >= 100 });
registerAchievement({ id: 'streak-3',    icon: '🔥', title: 'Три дні поспіль',  desc: 'Грай 3 дні поспіль',             check: (S) => S.streak >= 3 });
registerAchievement({ id: 'streak-7',    icon: '🏆', title: 'Тиждень з грою',   desc: 'Грай 7 днів поспіль',            check: (S) => S.streak >= 7 });
registerAchievement({ id: 'shopper',     icon: '🛍️', title: 'Перша покупка',    desc: 'Купи свій перший аксесуар',     check: (S) => S.owned >= 1 });
registerAchievement({ id: 'explorer',    icon: '🧭', title: 'Дослідник',        desc: 'Спробуй 3 різні розділи',        check: (S) => S.started >= 3 });

provideArt('astro', `<circle cx="100" cy="80" r="80" fill="#B3E5FC" fill-opacity=".18" stroke="#90A4AE" stroke-width="7"/><path d="M42 52 Q56 24 86 14" stroke="#fff" stroke-width="8" fill="none" stroke-linecap="round"/><line x1="100" y1="0" x2="100" y2="-14" stroke="#90A4AE" stroke-width="5"/><circle cx="100" cy="-18" r="7" fill="#E53935"/>`);

provideArt('bell', `<path d="M46 138 Q100 164 154 138" stroke="#8D6E63" stroke-width="7" fill="none"/><path d="M84 180 Q84 150 100 150 Q116 150 116 180 L122 188 L78 188 Z" fill="#FFCA28" stroke="#FF8F00" stroke-width="3"/><circle cx="100" cy="193" r="6" fill="#8D6E63"/>`);

provideArt('bigcrown', `<g transform="translate(0,-12)"><path d="M60 50 Q60 10 100 6 Q140 10 140 50 Z" fill="#C62828"/><path d="M56 52 L54 22 L74 38 L86 6 L100 34 L114 6 L126 38 L146 22 L144 52 Z" fill="#FFC107" stroke="#FF8F00" stroke-width="4" stroke-linejoin="round"/><rect x="54" y="46" width="92" height="12" rx="6" fill="#fff" stroke="#E0E0E0" stroke-width="2"/><circle cx="76" cy="52" r="2.5" fill="#333"/><circle cx="100" cy="52" r="2.5" fill="#333"/><circle cx="124" cy="52" r="2.5" fill="#333"/><circle cx="54" cy="20" r="5" fill="#fff"/><circle cx="86" cy="4" r="5" fill="#fff"/><circle cx="114" cy="4" r="5" fill="#fff"/><circle cx="146" cy="20" r="5" fill="#fff"/><circle cx="100" cy="30" r="6" fill="#E53935"/></g>`);

provideArt('bowtie', `<polygon points="100,142 70,126 70,158" fill="#AB47BC"/><polygon points="100,142 130,126 130,158" fill="#AB47BC"/><circle cx="100" cy="142" r="8" fill="#7B1FA2"/>`);

provideArt('butterfly', `<ellipse cx="18" cy="112" rx="15" ry="28" fill="#FF7043" stroke="#E64A19" stroke-width="3" transform="rotate(-18 18 112)"/><ellipse cx="22" cy="164" rx="12" ry="20" fill="#FFCA28" stroke="#F9A825" stroke-width="3" transform="rotate(14 22 164)"/><circle cx="18" cy="106" r="5" fill="#fff"/><circle cx="22" cy="164" r="4" fill="#fff"/><ellipse cx="182" cy="112" rx="15" ry="28" fill="#FF7043" stroke="#E64A19" stroke-width="3" transform="rotate(18 182 112)"/><ellipse cx="178" cy="164" rx="12" ry="20" fill="#FFCA28" stroke="#F9A825" stroke-width="3" transform="rotate(-14 178 164)"/><circle cx="182" cy="106" r="5" fill="#fff"/><circle cx="178" cy="164" r="4" fill="#fff"/>`);

provideArt('cape', `<path d="M48 120 Q4 150 8 214 L40 200 L52 168 Z" fill="#E53935" stroke="#B71C1C" stroke-width="3"/><path d="M152 120 Q196 150 192 214 L160 200 L148 168 Z" fill="#E53935" stroke="#B71C1C" stroke-width="3"/>`);

provideArt('coins', `<circle cx="44" cy="138" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="44" cy="138" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="63" cy="149" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="63" cy="149" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="81" cy="155" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="81" cy="155" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="100" cy="157" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="100" cy="157" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="119" cy="155" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="119" cy="155" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="137" cy="149" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="137" cy="149" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/><circle cx="156" cy="138" r="10" fill="#FFC107" stroke="#FF8F00" stroke-width="3"/><circle cx="156" cy="138" r="4" fill="none" stroke="#FF8F00" stroke-width="2"/>`);

provideArt('crown', `<polygon points="66,48 70,10 88,30 100,4 112,30 130,10 134,48" fill="#FFD54F" stroke="#F9A825" stroke-width="4" stroke-linejoin="round"/><circle cx="100" cy="34" r="5" fill="#E53935"/><circle cx="80" cy="38" r="4" fill="#42A5F5"/><circle cx="120" cy="38" r="4" fill="#66BB6A"/>`);

provideArt('dragonwings', `<path d="M46 118 L2 44 L6 96 L0 104 L14 122 L4 140 L30 138 L26 160 L50 148 Z" fill="#26A69A" stroke="#00695C" stroke-width="4" stroke-linejoin="round"/><path d="M154 118 L198 44 L194 96 L200 104 L186 122 L196 140 L170 138 L174 160 L150 148 Z" fill="#26A69A" stroke="#00695C" stroke-width="4" stroke-linejoin="round"/>`);

provideArt('earmuffs', `<path d="M32 82 Q32 24 100 24 Q168 24 168 82" fill="none" stroke="#EC407A" stroke-width="7"/><circle cx="32" cy="88" r="21" fill="#F8BBD0" stroke="#EC407A" stroke-width="4" stroke-dasharray="3 4"/><circle cx="168" cy="88" r="21" fill="#F8BBD0" stroke="#EC407A" stroke-width="4" stroke-dasharray="3 4"/>`);

provideArt('fairy', `<path d="M44 104 Q0 70 4 10 Q38 30 52 92 Z" fill="#B39DDB" fill-opacity=".8" stroke="#7E57C2" stroke-width="3"/><path d="M42 124 Q4 130 6 172 Q36 162 48 136 Z" fill="#81D4FA" fill-opacity=".8" stroke="#29B6F6" stroke-width="3"/><path d="M156 104 Q200 70 196 10 Q162 30 148 92 Z" fill="#B39DDB" fill-opacity=".8" stroke="#7E57C2" stroke-width="3"/><path d="M158 124 Q196 130 194 172 Q164 162 152 136 Z" fill="#81D4FA" fill-opacity=".8" stroke="#29B6F6" stroke-width="3"/><polygon points="20,37 22,43 29,43 24,47 25,53 20,50 15,53 16,47 11,43 18,43" fill="#FFF59D"/><polygon points="180,37 182,43 189,43 184,47 185,53 180,50 175,53 176,47 171,43 178,43" fill="#FFF59D"/><polygon points="18,143 20,148 25,148 21,151 22,156 18,153 14,156 15,151 11,148 16,148" fill="#fff"/><polygon points="182,143 184,148 189,148 185,151 186,156 182,153 178,156 179,151 175,148 180,148" fill="#fff"/>`);

provideArt('garland', `<path d="M44 138 Q100 176 156 138" stroke="#43A047" stroke-width="6" fill="none"/><circle cx="50" cy="141" r="11" fill="#F06292"/><circle cx="74" cy="153" r="11" fill="#FFD54F"/><circle cx="100" cy="158" r="12" fill="#BA68C8"/><circle cx="126" cy="153" r="11" fill="#4FC3F7"/><circle cx="150" cy="141" r="11" fill="#FF8A65"/><circle cx="100" cy="158" r="4" fill="#fff"/><circle cx="74" cy="153" r="4" fill="#fff"/><circle cx="126" cy="153" r="4" fill="#fff"/>`);

provideArt('gemneck', `<path d="M62 132 L100 168 L138 132" stroke="#B0BEC5" stroke-width="5" fill="none"/><polygon points="84,170 92,160 108,160 116,170 100,198" fill="#4DD0E1" stroke="#00838F" stroke-width="3" stroke-linejoin="round"/><path d="M84 170 L116 170 M92 160 L100 198 L108 160" stroke="#fff" stroke-width="2" fill="none" opacity=".8"/>`);

provideArt('glasses', `<circle cx="70" cy="82" r="30" fill="none" stroke="#222" stroke-width="5"/><circle cx="130" cy="82" r="30" fill="none" stroke="#222" stroke-width="5"/><path d="M40 78 L28 70 M160 78 L172 70" stroke="#222" stroke-width="5" stroke-linecap="round"/>`);

provideArt('hat', `<polygon points="68,46 100,-14 132,46" fill="#EC407A"/><path d="M80 24 L120 24 M74 36 L126 36" stroke="#FFEB3B" stroke-width="5"/><circle cx="100" cy="-14" r="9" fill="#FFEB3B"/>`);

provideArt('headphones', `<path d="M32 84 Q32 22 100 22 Q168 22 168 84" fill="none" stroke="#3949AB" stroke-width="9" stroke-linecap="round"/><rect x="22" y="70" width="20" height="38" rx="9" fill="#5C6BC0"/><rect x="158" y="70" width="20" height="38" rx="9" fill="#5C6BC0"/>`);

provideArt('heartgl', `<path d="M70 108 Q30 84 42 64 Q56 48 70 66 Q84 48 98 64 Q110 84 70 108 Z" fill="#F48FB1" fill-opacity=".45" stroke="#E91E63" stroke-width="5"/><path d="M130 108 Q90 84 102 64 Q116 48 130 66 Q144 48 158 64 Q170 84 130 108 Z" fill="#F48FB1" fill-opacity=".45" stroke="#E91E63" stroke-width="5"/>`);

provideArt('helmet', `<g transform="translate(0,-4)"><path d="M62 56 Q62 6 100 6 Q138 6 138 56 Z" fill="#B0BEC5" stroke="#78909C" stroke-width="4"/><rect x="58" y="50" width="84" height="10" rx="5" fill="#90A4AE" stroke="#78909C" stroke-width="3"/><path d="M100 8 L100 50" stroke="#78909C" stroke-width="4"/><path d="M100 6 Q90 -20 120 -18 Q106 -6 110 8 Z" fill="#E53935"/></g>`);

provideArt('jester', `<path d="M70 52 Q38 22 36 -8 Q66 8 92 42 Z" fill="#E53935"/><path d="M130 52 Q162 22 164 -8 Q134 8 108 42 Z" fill="#FFC107"/><path d="M80 52 Q100 -6 120 52 Z" fill="#7E57C2"/><rect x="66" y="44" width="68" height="10" rx="5" fill="#3949AB"/><circle cx="36" cy="-8" r="8" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><circle cx="164" cy="-8" r="8" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/><circle cx="100" cy="0" r="8" fill="#FFD54F" stroke="#F9A825" stroke-width="2"/>`);

provideArt('jetpack', `<rect x="8" y="104" width="30" height="76" rx="14" fill="#B0BEC5" stroke="#546E7A" stroke-width="3"/><rect x="162" y="104" width="30" height="76" rx="14" fill="#B0BEC5" stroke="#546E7A" stroke-width="3"/><path d="M12 180 L23 214 L34 180 Z" fill="#FF9800"/><path d="M166 180 L177 214 L188 180 Z" fill="#FF9800"/><circle cx="23" cy="128" r="7" fill="#4FC3F7"/><circle cx="177" cy="128" r="7" fill="#4FC3F7"/>`);

provideArt('leaf', `<path d="M36 112 Q2 92 3 148 Q22 152 38 138 Z" fill="#66BB6A" stroke="#388E3C" stroke-width="3"/><path d="M34 124 Q16 128 6 142" stroke="#388E3C" stroke-width="3" fill="none"/><path d="M164 112 Q198 92 197 148 Q178 152 162 138 Z" fill="#66BB6A" stroke="#388E3C" stroke-width="3"/><path d="M166 124 Q184 128 194 142" stroke="#388E3C" stroke-width="3" fill="none"/>`);

provideArt('mask', `<path fill-rule="evenodd" d="M36 70 Q70 42 100 68 Q130 42 164 70 Q164 112 128 110 Q108 108 100 94 Q92 108 72 110 Q36 112 36 70 Z M52 82 a18 17 0 1 0 36 0 a18 17 0 1 0 -36 0 Z M112 82 a18 17 0 1 0 36 0 a18 17 0 1 0 -36 0 Z" fill="#FFCA28" stroke="#FF8F00" stroke-width="3"/>`);

provideArt('medal', `<path d="M72 132 L100 172 L128 132" stroke="#E53935" stroke-width="10" fill="none" stroke-linejoin="round"/><circle cx="100" cy="182" r="18" fill="#FFD54F" stroke="#F9A825" stroke-width="4"/><text x="100" y="190" text-anchor="middle" font-size="22" font-weight="900" fill="#F57F17" font-family="sans-serif">1</text>`);

provideArt('monocle', `<circle cx="130" cy="82" r="31" fill="#B3E5FC" fill-opacity=".3" stroke="#C9A227" stroke-width="5"/><path d="M150 104 Q176 134 160 176" stroke="#C9A227" stroke-width="3" fill="none"/>`);

provideArt('mustache', `<path d="M100 104 Q84 92 62 104 Q70 122 92 112 Q98 110 100 108 Q102 110 108 112 Q130 122 138 104 Q116 92 100 104 Z" fill="#4E342E"/>`);

provideArt('pirate', `<path d="M46 50 Q50 2 100 2 Q150 2 154 50 Q100 30 46 50 Z" fill="#37474F" stroke="#FFD54F" stroke-width="4"/><circle cx="100" cy="22" r="9" fill="#fff"/><path d="M86 30 L114 40 M114 30 L86 40" stroke="#fff" stroke-width="4" stroke-linecap="round"/>`);

provideArt('satchel', `<path d="M66 108 L150 196" stroke="#6D4C41" stroke-width="7" stroke-linecap="round"/><rect x="126" y="176" width="42" height="34" rx="8" fill="#8D6E63" stroke="#5D4037" stroke-width="4"/><path d="M126 186 Q147 202 168 186" fill="none" stroke="#5D4037" stroke-width="4"/><circle cx="147" cy="196" r="4" fill="#FFD54F"/>`);

provideArt('scarf', `<path d="M44 136 Q100 164 156 136 L160 156 Q100 186 40 156 Z" fill="#E53935"/><path d="M122 164 L144 160 L150 206 L126 202 Z" fill="#C62828"/><path d="M60 146 l4 12 M82 152 l4 12 M104 154 l4 12 M126 150 l4 12" stroke="#FFCDD2" stroke-width="3" stroke-linecap="round"/>`);

provideArt('shades', `<ellipse cx="70" cy="84" rx="31" ry="24" fill="#212121"/><ellipse cx="130" cy="84" rx="31" ry="24" fill="#212121"/><path d="M99 80 L101 80" stroke="#212121" stroke-width="6"/><path d="M40 78 L28 70 M160 78 L172 70" stroke="#212121" stroke-width="5" stroke-linecap="round"/><path d="M52 74 L64 66 M112 74 L124 66" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".7"/>`);

provideArt('stargl', `<polygon points="70,48 79,69 102,71 85,87 90,110 70,98 50,110 55,87 38,71 61,69" fill="#FFF59D" fill-opacity=".45" stroke="#FFB300" stroke-width="5" stroke-linejoin="round"/><polygon points="130,48 139,69 162,71 145,87 150,110 130,98 110,110 115,87 98,71 121,69" fill="#FFF59D" fill-opacity=".45" stroke="#FFB300" stroke-width="5" stroke-linejoin="round"/>`);

provideArt('tape', `<path d="M42 138 Q100 170 158 138 L158 152 Q100 186 42 152 Z" fill="#FFEE58" stroke="#F9A825" stroke-width="3"/><path d="M44 145 Q100 178 156 145" stroke="#5D4037" stroke-width="7" fill="none" stroke-dasharray="2 9"/><path d="M126 170 L142 168 L148 210 L132 212 Z" fill="#FFEE58" stroke="#F9A825" stroke-width="3"/>`);

provideArt('tie', `<polygon points="90,136 110,136 104,148 96,148" fill="#1565C0"/><path d="M96 148 L104 148 L114 196 L100 210 L86 196 Z" fill="#1E88E5"/><path d="M92 164 L108 170 M90 180 L110 186" stroke="#fff" stroke-width="3" stroke-linecap="round"/>`);

provideArt('unicorn', `<polygon points="88,48 100,-18 112,48" fill="#FFF59D" stroke="#FFB300" stroke-width="3" stroke-linejoin="round"/><path d="M92 30 L108 22 M94 16 L105 10 M96 4 L103 0" stroke="#FFB300" stroke-width="3"/><circle cx="80" cy="48" r="9" fill="#F48FB1"/><circle cx="120" cy="48" r="9" fill="#81D4FA"/>`);

provideArt('wizard', `<path d="M64 50 Q92 20 96 -16 Q122 12 138 50 Z" fill="#3949AB"/><ellipse cx="100" cy="50" rx="50" ry="9" fill="#283593"/><path d="M70 42 Q100 52 132 42" stroke="#FFD54F" stroke-width="5" fill="none"/><polygon points="100,14 102,19 108,20 103,23 105,28 100,26 95,28 97,23 92,20 98,19" fill="#FFEB3B"/><polygon points="114,30 116,34 120,34 117,37 118,41 114,39 110,41 111,37 108,34 112,34" fill="#FFEB3B"/><polygon points="88,31 89,34 93,34 90,37 91,40 88,38 85,40 86,37 83,34 87,34" fill="#FFEB3B"/>`);

/* Тип завдання «choice» — кнопки з варіантами (типовий).
   task: { options:[{value,label|html}], correct } */
(function () {
  registerTaskType('choice', {
    render(box, t, ctx) {
      /* Один розмір шрифту для всіх кнопок завдання — за найдовшим підписом */
      const maxLen = Math.max(...t.options.map((o) => (o.label ? o.label.length : 0)));
      const sizeClass = maxLen > 8 ? 'tiny-text' : maxLen > 4 ? 'small-text' : '';
      box.classList.toggle('two', t.options.length <= 2);
      t.options.forEach((opt) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'answer-btn';
        if (opt.image) {
          b.classList.add('img-opt');
          b.appendChild(mediaImg(opt.image, '', 'opt-img'));
          if (opt.label) { const sp = document.createElement('span'); sp.className = 'opt-cap'; sp.textContent = opt.label; b.appendChild(sp); }
        } else if (opt.html) {
          b.innerHTML = opt.html;
        } else {
          b.textContent = opt.label;
          if (sizeClass) b.classList.add(sizeClass);
        }
        b.dataset.value = opt.value;
        b.addEventListener('click', () => { if (!b.disabled) ctx.submit(opt.value, b); });
        box.appendChild(b);
      });
    },
    wrong(box, t, tries, btn) {
      btn.classList.add('hint');
      btn.disabled = true;
      if (tries >= 3) {                     // Сова прибирає одну зайву відповідь
        const extra = [...box.querySelectorAll('button')].filter(
          (b) => !b.disabled && String(b.dataset.value) !== String(t.correct));
        if (extra.length > 1) { extra[0].disabled = true; extra[0].classList.add('hint'); }
      }
    },
    correct(box, t, btn) { btn.classList.add('correct'); },
    lock(box) { box.querySelectorAll('button').forEach((b) => { b.disabled = true; }); },
    validate(t) {
      const p = [];
      if (!Array.isArray(t.options) || !t.options.length) return ['немає options'];
      const vals = t.options.map((o) => String(o.value));
      if (!vals.includes(String(t.correct))) p.push('правильної відповіді немає серед варіантів');
      if (new Set(vals).size !== vals.length) p.push('варіанти повторюються');
      return p;
    },
  });
})();

/* Тип завдання «input» — дитина вписує відповідь (число або слово).
   task: { type:'input', answers:['12','дванадцять'], numeric:true, placeholder:'?' , text, hintText, key }
   Кома/крапка, регістр, зайві пробіли не мають значення. Слова «Помилка» немає:
   після невдачі — м'яка підказка («Забагато» / «Замало»), на 3-й спробі — перша літера/цифра. */
(function () {
  const norm = (v) => String(v).trim().toLowerCase().replace(/\s+/g, ' ').replace(',', '.').replace(/ё/g, 'е');
  const numOf = (v) => { const n = parseFloat(norm(v)); return isNaN(n) ? null : n; };

  registerTaskType('input', {
    render(box, t, ctx) {
      box.classList.add('input-mode');
      const inp = document.createElement('input');
      inp.type = 'text';
      inp.className = 'answer-input';
      inp.autocomplete = 'off';
      inp.maxLength = 24;
      inp.placeholder = t.placeholder || '?';
      if (t.numeric) inp.inputMode = 'decimal';
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'answer-btn answer-go';
      go.textContent = 'Відповісти ✔';
      const send = () => {
        if (inp.disabled || !inp.value.trim()) { inp.focus(); return; }
        ctx.submit(inp.value, inp);
      };
      go.addEventListener('click', send);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
      inp.addEventListener('input', () => inp.classList.remove('hint'));
      box.appendChild(inp);
      box.appendChild(go);
      setTimeout(() => { try { inp.focus(); } catch (e) { /* ignore */ } }, 50);
    },
    check(t, value) {
      const v = norm(value);
      return t.answers.some((a) => norm(a) === v);
    },
    wrong(box, t, tries, inp) {
      inp.classList.add('hint');
      const hint = $('hint-text');
      let own = '';
      const n = numOf(inp.value), want = numOf(t.answers[0]);
      if (t.numeric && n !== null && want !== null) own = n > want ? 'Забагато 🙂' : 'Замало 🙂';
      if (tries >= 3) {
        const first = String(t.answers[0]).trim().charAt(0);
        own = (own ? own + ' ' : '') + 'Починається на «' + first + '»';
      }
      if (own) { hint.textContent = own; hint.dataset.own = '1'; }
      inp.select();
    },
    correct(box, t, inp) { inp.classList.add('correct'); },
    lock(box) { box.querySelectorAll('input,button').forEach((b) => { b.disabled = true; }); },
    validate(t) {
      if (!Array.isArray(t.answers) || !t.answers.length) return ['немає answers'];
      return [];
    },
  });
})();

/* ЕФЕКТИ «ПРИВЕРНУТИ УВАГУ» (2-га сходинка). Кожен — окремий виклик registerAttention(id, run, [коментарі]).
   Новий ефект = ще один виклик тут або новий файл у src/attention/; анімації — у style.css (.fx-*).
   При «зменшеному русі» ядро показує лише коментар, без ефекту. */
(() => {
  const flag = (el, cls, ms) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
  const overlay = (cls, html, ms, c) => { const e = document.createElement('div'); e.className = cls; if (html) e.innerHTML = html; c.fx.appendChild(e); setTimeout(() => e.remove(), ms); return e; };

  registerAttention('shake', () => flag($('app'), 'fx-shake', 800), [
    'Земле-трус! Це не я — це твої кліки!', 'Ой, все затрусилось! Навіть кнопки перелякались.', 'Бр-р-р! Так {nom} теж уміє трясти.']);
  registerAttention('tilt', () => flag($('app'), 'fx-tilt', 1300), [
    'Ой, екран похилився! Тримай його рівненько.', 'Це від швидких кліків усе перекосилось!', 'Крен на лівий борт! Вирівнюємось?']);
  registerAttention('jelly', () => flag($('app'), 'fx-jelly', 1000), [
    'Кнопки стали желейні! Вони так тремтять від твоїх кліків.', 'Бульк-бульк! Усе розм’якло, як желе.', 'Желейні кнопки просять не тиснути так швидко.']);
  registerAttention('spin', () => document.querySelectorAll('svg.char').forEach((s) => flag(s, 'fx-spin', 900)), [
    'Ой, у мене закрутилась голова!', 'Вихор від твоїх кліків закрутив мене!', 'Крутимось-вертимось! Але зараз — повільніше, добре?']);
  registerAttention('rain', (c) => {
    for (let i = 0; i < 16; i++) {
      const e = document.createElement('span');
      e.className = 'fx-fall';
      e.textContent = i % 4 === 0 ? '✨' : c.icon;
      e.style.left = rnd(2, 94) + 'vw';
      e.style.animationDelay = (Math.random() * 0.6).toFixed(2) + 's';
      e.style.fontSize = rnd(26, 46) + 'px';
      c.fx.appendChild(e);
      setTimeout(() => e.remove(), 2600);
    }
  }, ['Дощ із помічників! Кліки накликали хмару.', 'Злива! Бачиш, що від швидких кліків буває?', 'Парасольку б нам. Або повільніші кліки.']);
  registerAttention('peek', (c) => overlay('fx-peek', c.icon, 1600, c), [
    'Ку-ку! Це я зазираю, чи ти ще тут.', 'Гей! Я тут! Подивись на мене, а не на кнопки.', 'Визираю: хто це так стукає по екрану?']);
  registerAttention('sleep', (c) => overlay('fx-sleep', '<span>💤</span><span>💤</span><span>💤</span>', 1800, c), [
    'Екран заснув від втоми. Тихо-тихо...', 'Зззз... Навіть екран хоче перепочити.', 'Світло вимкнено! Прокидаємось — і граємо повільніше.']);
  registerAttention('wave', () => flag($('app'), 'fx-wave', 1800), [
    'Ой, екран попливсь, наче в мультику!', 'Це кліки так розхитали картинку. Ху-у-уп!', 'Все попливло! Хапайся за завдання.']);
  registerAttention('crack', (c) => overlay('fx-crack', '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M52 0 L47 22 L58 40 L44 58 L55 78 L48 100 M47 22 L26 30 L12 52 M58 40 L80 34 L100 46 M44 58 L22 72 L8 100 M55 78 L76 84 L90 100 M26 30 L18 8" fill="none" stroke="#fff" stroke-width=".9" stroke-linejoin="round"/><path d="M52 0 L47 22 L58 40 L44 58 L55 78 L48 100" fill="none" stroke="#9fd4ff" stroke-width=".35"/></svg>', 1900, c), [
    'Ой! Екран тріснув! (Жартую. Майже.)', 'Трісь! Це від швидких кліків... не бійся, то жарт.', 'Тр-р-р-ііісь! Добре, що це лише малюнок.']);
})();

/* Жарти та факти. ПОРЯДОК НЕ МІНЯТИ і нічого не видаляти: у збереженні лежать номери побачених.
   Нові — додавайте в КІНЕЦЬ (або окремим файлом з registerJokes([...])). only:'owl' — лише для Сови. */
(() => {
  registerJokes([
    { k: 'joke', t: '— Чому Сова не боїться темряви? — Бо вночі вона бачить найкраще!', only: 'owl' },
    { k: 'joke', t: 'Кіт сидить біля комп’ютера. — Що ти робиш? — Ловлю мишку!' },
    { k: 'joke', t: '— Чому слон має великі вуха? — Щоб чути, як мишка просить: «Не наступи!»' },
    { k: 'joke', t: '— Чому ведмідь узимку спить? — Бо йому сниться літній мед!' },
    { k: 'joke', t: '— Що каже Сова, коли їй дарують подарунок? — У-у-у, дякую!', only: 'owl' },
    { k: 'joke', t: '— Чому равлик такий повільний? — Бо несе весь свій дім на спині!' },
    { k: 'joke', t: '— Чому жабка добре стрибає? — Бо вчиться: раз, два, три — стриб!' },
    { k: 'joke', t: '— Хто в лісі найрозумніший? — Сова! Вона завжди каже: «У-у-умно!»', only: 'owl' },
    { k: 'joke', t: 'Рибка питає маму: — Чому вода мокра? — Бо вона не вміє сушитися!' },
    { k: 'joke', t: '— Що робить годинник, коли втомився? — Каже: «Час відпочити!»' },
    { k: 'joke', t: '— Чому курка перейшла дорогу? — Щоб потрапити на інший бік!' },
    { k: 'joke', t: 'Пінгвін скаржиться: — У мене завжди холодні ніжки! — Так ти ж стоїш на льоду!' },
    { k: 'joke', t: '— Мамо, а де мої окуляри? — На носі! — Ой, дякую! А я вже півгодини шукаю!' },
    { k: 'joke', t: 'Зайчик рахує: три морквини та ще дві — це п’ять! Ням-ням, чудова математика!' },
    { k: 'joke', t: '— Чому слоненя не вміє літати? — Бо ще не навчилося махати вухами!' },
  
    { k: 'riddle', q: 'Чотири однакові сторони й чотири кути. Хто це?', a: 'Квадрат!', ok: ['квадрат'], h: 'Усі сторони рівні, як у віконця.' },
    { k: 'riddle', q: 'Три кути і три сторони. Хто це?', a: 'Трикутник!', ok: ['трикутник'], h: 'Схожий на дах будиночка.' },
    { k: 'riddle', q: 'Кутів немає, а котиться. Що це?', a: 'Куля! Наприклад, м’яч.', ok: ['куля', 'мяч', 'кулька'], h: 'Котиться, як м’ячик.' },
    { k: 'riddle', q: 'Скільки лапок у двох котиків?', a: 'Вісім!', ok: ['8', 'вісім'], h: 'У одного котика чотири лапки. Додай ще чотири.', n: 8 },
    { k: 'riddle', q: 'Скільки вушок у трьох мишок?', a: 'Шість!', ok: ['6', 'шість'], h: 'У мишки два вушка. Рахуй по два: 2, 4…', n: 6 },
    { k: 'riddle', q: 'Скільки пальчиків на двох руках?', a: 'Десять!', ok: ['10', 'десять'], h: 'На одній руці п’ять пальчиків.', n: 10 },
    { k: 'riddle', q: 'Без рук, без ніг, а ворота відчиняє. Хто це?', a: 'Вітер!', ok: ['вітер', 'вітерець'], h: 'Він дме й шумить у деревах.' },
    { k: 'riddle', q: 'Зверху зелений, всередині червоний і солодкий. Що це?', a: 'Кавун!', ok: ['кавун'], h: 'Великий, смугастий, з кісточками.' },
    { k: 'riddle', q: 'Влітку сірий, а взимку білий. Хто це?', a: 'Заєць!', ok: ['заєць', 'зайця', 'зайчик'], h: 'Довговухий, любить моркву.' },
    { k: 'riddle', q: 'Що має стрілки, але не вміє стріляти?', a: 'Годинник!', ok: ['годинник'], h: 'Показує, котра година.' },
    { k: 'riddle', q: 'Хто носить будиночок на спині?', a: 'Равлик!', ok: ['равлик', 'слимак'], h: 'Повільний і лишає блискучий слід.' },
    { k: 'riddle', q: 'Жовтий, кислий і росте на дереві. Що це?', a: 'Лимон!', ok: ['лимон'], h: 'Дуже кислий, але до чаю смачний.' },
    { k: 'riddle', q: 'Хто в лісі любить мед і довго спить узимку?', a: 'Ведмідь!', ok: ['ведмідь', 'ведмед', 'ведмедик'], h: 'Великий, клишоногий, любить малину.' },
    { k: 'riddle', q: 'Скільки ніжок у двох курочок?', a: 'Чотири!', ok: ['4', 'чотири'], h: 'У курочки дві ніжки. Додай ще дві.', n: 4 },
    { k: 'riddle', q: 'Сидить дід у сто шуб одягнений. Хто його роздягає, той сльози проливає. Що це?', a: 'Цибуля!', ok: ['цибуля', 'цибулина'], h: 'Від неї плачуть, а в борщі смачна.' },
  
    { k: 'fact', t: 'Сова може повернути голову майже на 270 градусів!', only: 'owl' },
    { k: 'fact', t: 'Сови літають майже безшумно. Тихо-тихо!', only: 'owl' },
    { k: 'fact', t: 'Є сови завбільшки з горобця!', only: 'owl' },
    { k: 'fact', t: 'Сови полюють уночі, а вдень відпочивають.', only: 'owl' },
    { k: 'fact', t: 'У жирафа довга шия, а кісточок у ній сім — як у людини!' },
    { k: 'fact', t: 'У восьминога вісім «рук». Порахуй: раз, два… вісім!' },
    { k: 'fact', t: 'Метелики відчувають смак лапками!' },
    { k: 'fact', t: 'Мурашка може нести вантаж, важчий за неї саму!' },
    { k: 'fact', t: 'Бджілки танцюють, щоб показати, де квіточки.' },
    { k: 'fact', t: 'У павука вісім лапок, а в комахи — шість.' },
    { k: 'fact', t: 'Деякі сонечка мають сім цяточок.' },
    { k: 'fact', t: 'Слон хоботом і п’є воду, і обіймає друзів!' },
    { k: 'fact', t: 'Совам не потрібні окуляри, але мені вони личать!', only: 'owl' },
    { k: 'fact', t: 'Очі в сови не крутяться. Тому вона крутить головою!', only: 'owl' },
  ]);
})();

/* Репліки помічника, коли дитина «розбушувалась» (багато швидких клацань). Жартівливо, без докорів.
   calm — перший раз; calm2 — якщо знову за хвилину. Для свого помічника: registerGreetings('calm_<id>', [...]) у його файлі.
   У тексті можна {nom}/{gen}/{dat}/{acc}/{ins} — ім'я помічника у відмінку. */
registerGreetings('calm', [
  'Ой-ой! Хтось клікає швидше за мою тінь!',
  'Тихіше, тихіше! Кнопки вже запаморочились.',
  'Це що, барабани? Давай краще зіграємо в завдання!',
  'Стоп-кадр! Вдих... видих... І вперед!',
  'Кнопки просили передати: вони не втікають!',
  'Ого, яка енергія! Направимо її на зірочки?',
  'Ай, лоскотно! Я такого темпу не потягну.',
  'Давай домовимось: одне натискання — одна думка.',
  'Ви чули? То екран зітхнув. Він теж хоче відпочити.'
]);
registerGreetings('calm2', [
  'Ну все, тепер я теж вмію трусити!',
  'Екран сказав «ай» двічі. Помиримось на завданні?',
  'Ще трохи — і кнопки пустяться навтьоки!',
  'Я так не граю! А от завдання — граю залюбки.',
  'Давай змагатись: хто швидше правильно відповість, а не клікне?',
  'Хвилинка тиші, а потім — рекорд зірочок!'
]);

/* 3-тя сходинка: помічник просить розв'язати одне з щойно пройдених завдань */
registerGreetings('calm3', [
  'Допоможи, будь ласка! Розв’яжи оце завдання — воно тобі вже знайоме.',
  'Це завдання мене спантеличило. Допоможеш?',
  'Давай разом пригадаємо? Ось завдання, яке тобі вже знайоме.',
  'Сильні пальці — сильна голова! Покажи, як ти це вмієш.'
]);
/* 4-та сходинка: жартівлива вікторина з різних уроків */
registerGreetings('calm4', [
  'Оголошується вікторина! Тільки питання — зате з усіх куточків гри!',
  'Без кнопок-барабанів: ось кілька питань із різних уроків. Готовий?',
  'Допитлива хвилинка! Питання летять зі всіх уроків одразу.',
  'Ну що ж, серйозні питання тобі. Але жартівливо!'
]);
registerGreetings('calmQ', [
  'Оце так! Наступне питання вже стукає в двері.',
  'Дуже добре! Тепер уроки перемішались ще більше.',
  'Пальці працюють, голова теж. Мені подобається!',
  'Хоп! Ще одне — і ми майже в фіналі.',
  'Красиво! Далі!'
]);
registerGreetings('calmEnd', [
  'Вікторину пройдено! Тепер кліки знову можна на швидкість — але з думкою.',
  'Браво! Енергії стало більше, а кнопки — спокійніші.',
  'Ось це справжня сила! А тепер — гра.'
]);

/* ==========================================================
   ПРИВІТАННЯ НА ГОЛОВНІЙ СТОРІНЦІ (тон: добра народна іронія, для дітей 7–9 років).
   Групи: any (завжди) · first (перший візит) · morning/day/evening/night (час доби) · weekend · winter · streak (кілька днів поспіль)
          owl, fox (лише для цього помічника — id персонажа) · tap (дотик до героя) · tapMany (забагато дотиків)
          idle (дитина задумалась) · mood_good/mood_ok/mood_sleepy (відповіді на «Як настрій?») · go (кнопка «Поїхали»)
   НОВІ рядки додавайте в потрібну групу (або новим файлом: registerGreetings('any', [...])).
   Правила: до 11 слів; без шкідливих порад; нейтрально щодо статі дитини; помічник-«нейтральний» не говорить про себе в минулому часі.
   ========================================================== */
(() => {
  registerGreetings('any', [
    'Здрастуйте! А ми вас якраз чекали. Ну, майже.',
    'О, хтось прийшов навчатись! Який несподіваний поворот.',
    'Привіт! Мозок уже розігрівається? Мій — ще ні.',
    'Ну що, світе знань, ось і ми.',
    'Сьогодні гарний день, щоб стати трохи розумнішим.',
    'Привіт! Я тут сиджу й нікому не заважаю.',
    'Ой, гості! А в мене навіть чаю нема.',
    'Давай так: ти вчишся, а я морально підтримую.',
    'Привіт-привіт! Знання самі себе не вивчать.',
    'Тихо-тихо... Чуєш? То мозок радіє тобі.',
    'Хто вчиться — той молодець. Це наукові факти.',
    'Ти якраз вчасно! Нудьга вже збирала валізи.',
    'Привіт! Тут безкоштовні зірочки. Тільки треба трохи подумати.',
    'Давай сьогодні зробимо щось корисне. Або смішне. Або обидва!',
    'Привіт, привіт! Ну, або «здоров», як кому більше пасує.',
    'Наче нічого не сталося, а ти вже тут. Класно!',
    'Привіт! Завдання не кусаються. Це перевірено.',
    'Сьогодні в меню: цифри, літери й гарний настрій.',
    'Усе гаразд: зірки на місці, ти — теж.',
    'Ну, з чого почнемо? Тільки не з пилососа.',
    'Привіт! Мозок у тебе чудовий. Це видно по очах.',
    'Ласкаво просимо! Вхід вільний, вихід — після зірочки.',
    'Знаєш, що найсмішніше? Ти вже майже все вмієш.',
    'Подумати — це як потягнутись, тільки для голови.',
    'Привіт! Сьогодні без поспіху. Хіба що зірочки втечуть.',
    'Ось і ти! А ми з зірочками вже заскучали.',
    'Навчання — це гра, у якій виграють усі. От вигадка!',
    'Бачу, ти в формі. Форма називається «пригоди чекають».',
    'Тссс... Тут таємно роздають розум. Заходь!',
    'Привіт! Сьогодні помилок не буде. Будуть лише спроби.',
    'Ну привіт, мандрівне диво зі світу знань!',
    'Хто тут у нас такий цікавий? Ага, це ти!',
    'Ой, як приємно! Аж щось всередині заграло.',
    'Привіт! Гадаю, сьогодні станеться щось добре.',
    'Не будемо поспішати. Усі завдання однаково нікуди не втечуть.',
    'Моя улюблена частина дня — коли ти приходиш.',
    'Ну що, пошукаємо пригод? Вони тут, за кнопкою.',
    'Вітаю! Світ знань відчинено. Просто заходь.',
    'Мозок: увімкнено. Посмішка: перевіряю... Є!',
    'Кажуть, розумні діти ростуть швидше. Перевіримо?',
    'Ти знаєш, що ти молодець? Тепер знаєш.',
    'Ну, поїхали вже кудись, чи так і будемо вітатись?',
    'Добре, що ти тут. Без тебе було б тихо й сумно.',
    'Сьогодні ми вчимось і навіть не помічаємо цього.',
    'Тут усе просто: подумати — і зірочка твоя. Красота!',
    'Привіт! Кажуть, якщо усміхнутись — цифри стають добрішими.',
    'Ти вмієш більше, ніж думаєш. Це точно.',
    'Агов! Світ знань на лінії. Чуєш мене?',
    'Привіт! Я тут чергую біля зірочок.',
    'Круто, що завтра ти знатимеш більше, ніж учора.',
    'Привіт-привіт! Тримай свою порцію гарного настрою.',
    'Чудо — це коли раптом розумієш. Зловимо його?',
    'Ну що, пограємось у розумників?',
    'Привіт! Тут є хитрість: помилятись можна скільки завгодно.',
    'Ого, хто завітав! Щойно про тебе згадували.',
    'Мій секрет: я дуже люблю, коли хтось приходить.',
    'Скажу по секрету: розуму в тебе більше, ніж здається тобі самому.',
    'Привіт! Хмари десь там, а в нас — зірочки.',
    'Тут завжди є місце ще для однієї гарної ідеї.',
    'Ну здрастуйте, мої любі цифри й літери! І ти теж, звісно.',
    'Знання в рюкзаку не важать. Бери скільки влізе!',
    'Привіт! Сьогодні виграє той, хто не здається. Тобто ми.',
    'Вітаю тихенько: сусіди сплять. Але щиро!',
    'Ця гра працює від усмішки. Перевір — вона вже працює.',
    'Усе складне колись було складним. А потім ти навчився.'
  ]);

  registerGreetings('first', [
    'Привіт! Я твій помічник. Ми щойно познайомились, і це чудово.',
    'О! Новий друг у світі знань! Ласкаво просимо.',
    'Привіт! Тут можна вчитись, грати й збирати зірочки.',
    'Здрастуй! Не бійся: тут усе добре і без двійок.',
    'Я тут уже давно, а ти — вперше. Ходімо покажу!'
  ]);

  registerGreetings('morning', [
    'Доброго ранку! Сонце вже на роботі. А ми?',
    'Ранок! Мозок ще позіхає, але ми його розбудимо.',
    'Привіт, рання пташко! Червячків не пропоную.',
    'З добрим ранком! Сніданок з’їдено? Тоді в бій.',
    'Вранці все запам’ятовується легше. Як ранкова каша!',
    'Ще й роса не висохла, а ти вже тут!',
    'Доброго ранку! Зарядимо голову, як телефон.',
    'Ранок добрий! Потягнись, позіхни — і до справ.',
    'Світанок, чай, зірочки. Що ще треба для щастя?',
    'Ранкові розумники — найкращі розумники. Це відомо.'
  ]);
  registerGreetings('day', [
    'Добрий день! Чудовий час для невеличкої пригоди.',
    'День у розпалі, і ти теж. Привіт!',
    'Знання — як борщ: треба потроху і щодня.',
    'Добридень! Сонце світить, мозок працює — красота.',
    'Денна зміна розумників розпочалась! Зірочки вже вишикувались.',
    'Домашка не вовк — у ліс не втече. Але тут цікавіше!',
    'Привіт! Вдень думається так само добре, як і вранці.',
    'Добрий день! Тут якраз вільне місце для розумника.',
    'Перерва? Проведімо її з користю й сміхом.',
    'Привіт! День ще довгий, а знань — іще довший.'
  ]);
  registerGreetings('evening', [
    'Добрий вечір! Зірочки вже вийшли. І ми теж.',
    'Вечір — час, коли можна ще трішки подумати.',
    'День був довгий, а ти ще й тут. Оце витримка!',
    'Добрий вечір! Без хвилювань. Тут тихо й затишно.',
    'Вечір настав. Розкажеш, що цікавого було сьогодні?',
    'Ага, вечірня зміна розумників! Заходь.',
    'Привіт! Трошки погуляємо по знаннях — і відпочивати.',
    'Місяць у вікні, ми — у грі. Гарний вечір.',
    'Надворі смеркає. То чого б не повчитись?',
    'Добрий вечір! Цікаве завдання — як казка на ніч.'
  ]);
  registerGreetings('night', [
    'Ого, вже так пізно! Тільки ненадовго, гаразд?',
    'Ніч надворі. Може, вже спати? Ну, одне завдання.',
    'Привіт, нічне диво! Але ліжко чекає.',
    'Зірки вже сплять. Давай і ми скоро.',
    'Тссс. Усі сплять, а ми тихенько граємось.',
    'Пізно вже! Один рівень — і до подушки.',
    'Мозку теж треба відпочивати. Швиденько — і спати.',
    'Майже добраніч. Але «привіт» ще можна!',
    'Вночі навіть цифри позіхають. Не будемо їх муштрувати.',
    'Світло у вікні, а подушка скучає. Це неправильно!'
  ]);

  registerGreetings('weekend', [
    'Вихідний! Навчання у вихідні — це майже таємна пригода.',
    'Субота-неділя, а ти тут! Поважаю.',
    'У вихідні можна довше. Але й погуляти не забудь.',
    'Сьогодні вихідний. Тому — лише з задоволенням!',
    'У вихідні навіть зірочки лінуються. А ми — ні!',
    'Вихідний день, веселий настрій. Поїхали?'
  ]);

  registerGreetings('winter', [
    'Надворі зима, а тут тепло й затишно.',
    'Сніжинки за вікном, зірочки — тут. Усе чудово.',
    'Взимку мозок любить гарячий чай і цікаві завдання.',
    'Мороз надворі, а ми гріємось знаннями.',
    'Сніжок — це замерзла вода. А знання — справжня магія.',
    'Закутайся тепліше, а думай — як завжди, гарячою головою.',
    'Зимові вечори створені для цікавих завдань.',
    'Ух, холодно! Хутко зігріємось цікавими завданнями.'
  ]);

  registerGreetings('streak', [
    'Ти граєш уже кілька днів поспіль! Оце характер.',
    'Знову ти! Мені подобається, що ти не пропадаєш.',
    'Дні йдуть, а ти все вчишся. Так тримати!',
    'Серія днів росте, як квасоля. Гарно!',
    'Ти приходиш щодня. Це вже традиція!',
    'Вчора тут, сьогодні тут. Постійність — суперсила!',
    'Кілька днів поспіль! Навіть годинник дивується.'
  ]);


  /* ----- дотик до героя ----- */
  registerGreetings('tap', [
    'Ой! Це було несподівано.',
    'Лоскотно! Але приємно.',
    'Так, це справді я. Можна ще раз.',
    'Привіт ще раз! Двічі привітатись — на щастя.',
    'Клац! І я вже усміхаюсь.',
    'Дякую за увагу. Я її люблю.',
    'Знаєш, що таке дружба? Оце воно й є.',
    'Тебе цікавить моя персона? Мені лестить.',
    'Тут могла бути підказка, але є усмішка!',
    'Тут усе працює. Особливо настрій.',
    'Тиць-тиць! А я стрибаю.',
    'Це секретна кнопка щастя. Вона працює.',
    'Можна ще тицьнути — ліміту на усмішки нема.',
    'Подобається? Мені теж! Тицьни ще.',
    'Мій секрет: я люблю, коли мене тицяють.',
    'Бах! Усе гаразд. Це я так радію.',
    'Круто! Ти вмієш розсмішити навіть мене.',
    'Іноді просто потицяти — теж корисно. Для настрою.',
    'Один тиць — привіт. Два тиці — друзі.',
    'Тут можна просто бути. Це теж уміння.',
    'Записую: сьогодні мене тицяли. Подобається!',
    'Ой, я ледь не чхнуло! Але вже ні.',
    'Мене розсмішити — це як зірочку заробити!',
    'А якщо тицьнути вдруге — станеться диво? Ні. Але приємно.',
    'Тут хтось дуже допитливий. Дзеркало, чи що?',
    'Привіт! Я з тобою. Завжди тут, на головній.',
    'Ха! Знову ти. Мені так подобається.',
    'От би всі так вітались — тицьком.',
    'Тиць від тебе — і день вже вдався.',
    'Не бійся, я не зламаюсь. Горішок міцний!'
  ]);
  registerGreetings('tapMany', [
    'Ха-ха! Годі-годі, бо засміюся на весь ліс!',
    'Ого, скільки тицьків! Це рекорд? Здається, так.',
    'Може, ходімо вже грати? Там цікавіше. Ну, майже.',
    'Голова обертом! Давай краще до справи?',
    'Ти тицяєш — я радію. Але зірочки чекають!',
    'Так можна й до ранку. Але спершу — завдання?',
    'Ой-ой-ой! Усе, здаюсь! Ходімо вже.',
    'У тебе талант до тицяння. Давай ще й до завдань?'
  ]);

  registerGreetings('idle', [
    'Ти ще тут? Я теж. Дивимось одне на одного.',
    'Може, обираємо? Зірочки вже зачекались.',
    'Не поспішай. Але й не засинай!',
    'Є велика кнопка. Вона дуже хоче, щоб її натиснули.',
    'Давай думати: сьогодні що цікавіше — школа чи хобі?',
    'Я нікуди не поспішаю. Тільки зірочки трохи нервують.',
    'Задуматись — це нормально. Думка — теж робота.',
    'Тихенько чекаю. Вмію це робити з гордістю.'
  ]);

  registerGreetings('mood_good', [
    'Чудово! З таким настроєм і гори звернемо.',
    'Оце так! Дозволь мені теж трошки порадіти.',
    'Супер! Тоді вперед, без зупинок.',
    'Настрій вищий за ялинку. Приємно!',
    'Усмішка запасена — можна ділитись.',
    'Радію разом з тобою! Це безкоштовно.',
    'Чудово! Тримай ще одну усмішку — від мене.',
    'Ну це майже свято. Тоді — гайда!'
  ]);
  registerGreetings('mood_ok', [
    'Нормально — теж добре. Тихо і спокійно.',
    'Звичайний день — чудовий час для звичайних див.',
    'Гаразд. Може, розвеселимось завданнями?',
    'Нормально — значить, усе гаразд. Це вже щось.',
    'Добре, що все спокійно. Спокій — теж суперсила.',
    'Буває. А далі буде краще!',
    'Ну й добре. Покажемо, на що здатен звичайний день.',
    'Нормально — це золота середина. Там усі зірочки.'
  ]);
  registerGreetings('mood_sleepy', [
    'Ой, сонечко! Зробимо щось ніжне й нескладне.',
    'Позіхнути — не соромно. Позіхни — і вперед.',
    'Тоді по-тихенькому. Одне завдання — і чай.',
    'Сон — друг мозку. Але трошки бадьорості не завадить.',
    'Склянка води — і вперед? Або одне легеньке завдання.',
    'Розумію, я теж люблю подрімати. Але не зараз!',
    'Щоб прокинутись, треба усміхнутись. Спробуй!',
    'Сонні — найкращі мислителі. Усі знають.'
  ]);

  registerGreetings('go', [
    'Поїхали! Тримайся за щось м’яке.',
    'Вперед! Куди — вирішиш ти.',
    'Ходімо вибирати пригоду!',
    'Гайда! Тут на тебе чекають класи й хобі.',
    'Світ знань не чекає. Ну, чекає, але недовго.',
    'Ага, вибір! Обирай з розумом і з усмішкою.',
    'Запускаємо мотори! Тихо, пошепки.',
    'Дорога вільна, вибір твій. Приємного шляху!',
    'Тримай курс на зірочки!',
    'Ну, з зірочками в серці — вперед!'
  ]);
})();

/* ==========================================================
   ЗАПРОШЕННЯ ДРУЗІВ: репліки помічника біля «віх» та підписи до повідомлення, яке дитина надсилає другові.
   Групи: nudge (помічник пропонує похвалитись) · pitch (запрошення тих, хто ще не грає) ·
          hook_joke / hook_riddle / hook_fact беруться з банку жартів, загадок і фактів (src/bonus/jokes.js).
   Додавати нові рядки: registerGreetings('pitch', [...]) тощо.
   ========================================================== */
(() => {
  registerGreetings('nudge', [
    'Оце здобуток! Покажемо друзям?',
    'Є чим пишатись. Розкажи друзям — хай заздрять по-доброму!',
    'Такий успіх — і без свідків? Давай похвалимось.',
    'Друзі мають про це знати. Натисни «Похвалитись».',
    'Гарна новина! Надішлемо її комусь із друзів?',
    'Хтось із друзів ще не грає. Саме час запросити!'
  ]);
  registerGreetings('nudgeHome', [
    'Давно не хвалились друзям. Може, час?',
    'Друзі не знають, який ти молодець. Виправимо?',
    'Поділись героєм із другом — буде змагання!',
    'Покличемо когось пограти разом?'
  ]);
  registerGreetings('pitch', [
    'Тут зірочки, герої й загадки — нудьгувати ніколи.',
    'Граємо, вчимось і збираємо зірочки. Приєднуйся!',
    'Це не урок, це пригода з цифрами й літерами.',
    'У грі можна переодягати героя. Теж корисна навичка!',
    'Спробуй — гру можна пройти ще й мозком, а не лише кнопками.',
    'Зірочки безкоштовні. Тільки думати треба.',
    'Тут знання схожі на гру. Підозріло приємно!',
    'Я вже тут. А ти чого ще за дверима?'
  ]);
  registerGreetings('hookIntro', [
    'Для розминки',
    'Щоб не нудьгувати',
    'Перевір себе',
    'Маленький подарунок',
    'Від мене для тебе'
  ]);
})();

const MODULE_SRC = { social: 'chunks/m-social.js?v=0.4.1', bonus: 'chunks/m-bonus.js?v=0.4.1' };

/* ==========================================================
   МОДУЛІ, ЩО ВАНТАЖАТЬСЯ ПРИ ПЕРШОМУ ВІДКРИТТІ.
   Рідкісні екрани не їдуть у game.js, а лежать у chunks/m-<назва>.js (склад модуля — у build.sh):
     • social — «Успіхи», друзі, гравці/батьки, запрошення (core/status|friends|family|invite.js);
     • bonus  — бонус-вікно: загадки, голос, 6 ігор (src/bonus/* крім jokes.js).
   Дитина натиснула кнопку → модуль підвантажується (десятки мілісекунд) → дія виконується.
   Модуль, який потрібен одразу (посилання друга #f=…, кілька гравців), вантажиться на старті.
   Нову можливість із власним вікном роблять так: файли в модуль (build.sh) + рядок у LAZY_TRIGGERS.
   ========================================================== */
const modLoads = {};
const modDone = {};
function modLoaded(name) { return !!modDone[name]; }
function loadModule(name) {
  if (modDone[name]) return Promise.resolve(true);
  if (modLoads[name]) return modLoads[name];
  const src = (typeof MODULE_SRC !== 'undefined' && MODULE_SRC[name]) || '';
  if (!src) return Promise.reject(new Error('невідомий модуль ' + name));
  modLoads[name] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => { modDone[name] = true; resolve(true); };
    s.onerror = () => { delete modLoads[name]; reject(new Error('не вдалося завантажити ' + src)); };
    document.head.appendChild(s);
  });
  return modLoads[name];
}

/* виклик функції з модуля social. Якщо модуля ще немає — НЕ вантажимо (щоб головна була легкою) і повертаємо fallback;
   модуль підвантажується, коли дитина починає рівень (play.js → startSub) або натискає його кнопки */
function socialCall(fn, arg, fallback) {
  if (modLoaded('social') && typeof window[fn] === 'function') return window[fn](arg);
  return fallback;
}

/* кнопка меню в шапці: «🦉 Оля ▾» (потрібна одразу, тому не в модулі) */
function renderMeBtn() {
  const b = $('btn-me');
  if (!b) return;
  const p = profById(profCurrent());
  b.textContent = p.ava + ' ';
  const sp = document.createElement('span');
  sp.id = 'me-name'; sp.textContent = profName(p);
  b.appendChild(sp);
  b.appendChild(document.createTextNode(' ▾'));
  b.setAttribute('aria-label', `Меню гравця: ${profName(p)}`);
}

/* кнопки, що відкривають social: перший клік вантажить модуль, запускає його init-и і повторює клік */
const LAZY_TRIGGERS = ['btn-status', 'btn-me', 'home-share'];
function initSocial() {
  renderMeBtn();
  let started = false;
  const boot = () => {
    if (started) return started;
    started = loadModule('social').then(() => { initStatus(); initFriends(); initInvite(); initFamily(); });
    return started;
  };
  window.addEventListener('hashchange', () => { if (/^#f=/.test(location.hash) && !started) boot(); });   // посилання друга відкрили у вже відкритій грі
  const needNow = /^#f=/.test(location.hash) || profStore().list.length > 1;   // посилання друга або спільний пристрій
  if (needNow) { boot(); return; }
  LAZY_TRIGGERS.forEach((id) => {
    const el = $(id);
    if (!el) return;
    const first = (e) => {
      if (started) return;
      e.stopImmediatePropagation(); e.preventDefault();
      LAZY_TRIGGERS.forEach((x) => $(x) && $(x).removeEventListener('click', first, true));
      boot().then(() => el.click()).catch(() => say('Не вдалося завантажити. Перевір інтернет і спробуй ще раз.'));
    };
    el.addEventListener('click', first, true);
  });
}

/* ==========================================================
   СТАН ГРАВЦЯ: прогрес, гаманці, персонаж, значки; збереження.
   Формат збереження v4 (localStorage 'math-owl-v1', ключ не змінюємо):
   { v, nav, character, wornBy, prog, seen, wallet, earned, earnedExtra, spent,
     owned, jokesSeen, streak, badges, unlocked, soundOn, sinceExport }
   Старі формати (v1, v2, v3) читаються і переносяться автоматично.
   ========================================================== */

/* Розмір розділу (підрівні, завдання, пам'ять) задається в registry.js: subsOf / tasksOf / seenCapOf */
const storeKey = () => profKey('math-owl-v1');      // перший профіль — старий ключ, інші — з суфіксом (lib/profiles.js)
const STATE_VERSION = 4;

const G = {
  prog: {},          // prog[id розділу][підрівень] = найкращий рейтинг 1–3
  seen: {},          // seen[id розділу] = історія завдань
  wallet: {},        // wallet[id гаманця] = баланс (гаманець = клас або хобі)
  earned: {},        // earned[id розділу] = скільки нагород зароблено за весь час
  earnedExtra: {},   // earnedExtra[id гаманця] = зароблене до появи обліку по розділах
  spent: {},         // spent[id гаманця] = витрачено в магазині
  nav: ROOT_ID,      // який вузол дерева зараз показано
  character: 'owl',  // обраний помічник
  wornBy: {},        // wornBy[id персонажа] = одягнені аксесуари
  looks: {},         // looks[id персонажа] = номер кольорового вигляду (0–2)
  owned: [],         // куплені аксесуари (спільні для всіх персонажів)
  jokesSeen: [],
  streak: { days: 0, last: '' },
  badges: {},        // badges[id] = дата отримання
  unlocked: {},      // unlocked[id вузла-півріччя] = true (відкрите назавжди)
  soundOn: true,
  sinceExport: 0,
  /* лише на час сесії */
  level: '', sub: 0, index: 0, task: null, tries: 0, firstTry: 0, earnedNow: 0,
  busy: false, bonusDone: false, nextOpen: false,
  run: 0,            // номер «заходу» в підрівень: змінюється при старті й виході, щоб старі таймери нічого не робили
  loading: false     // іде підвантаження розділу (lazy)
};
/* G.worn — одягнене на ПОТОЧНОМУ персонажі */
Object.defineProperty(G, 'worn', {
  get() { return (this.wornBy[this.character] = this.wornBy[this.character] || []); },
  set(v) { this.wornBy[this.character] = v; },
  enumerable: false
});

const progOf = (lv) => (G.prog[lv] = G.prog[lv] || {});

function levelStars(lv) {
  const p = G.prog[lv] || {};
  return Object.keys(p).reduce((s, k) => s + (p[k] || 0), 0);
}

function isUnlocked(lv, k) {
  if (k <= 1) return true;
  return (progOf(lv)[k - 1] || 0) >= 1 && levelStars(lv) >= subNeed(lv, k);
}

/* ---------- Історія завдань ---------- */
const seenSets = {};
function seenSet(lv) {
  if (!seenSets[lv]) seenSets[lv] = new Set(G.seen[lv] || []);
  return seenSets[lv];
}
function syncSeen(lv) {
  const s = seenSet(lv);
  while (s.size > seenCapOf(lv)) s.delete(s.values().next().value);
  G.seen[lv] = [...s];
}

/* ==========================================================
   ГАМАНЦІ (кожен клас / хобі — окремий)
   ========================================================== */
const walletBalance = (wid) => G.wallet[wid] || 0;
const totalStars = () => scopeStars('all');

/* Зараховує нагороду в гаманець розділу, у якому грає дитина */
function creditReward(n, courseId) {
  const wid = walletNodeOf(courseId);
  G.wallet[wid] = walletBalance(wid) + n;
  G.earned[courseId] = (G.earned[courseId] || 0) + n;
  return wid;
}
function spendReward(wid, n) {
  G.wallet[wid] = walletBalance(wid) - n;
  G.spent[wid] = (G.spent[wid] || 0) + n;
}

/* Гаманець, який показуємо у верхній панелі: за поточним екраном */
function contextWalletId() {
  const id = G.level && NODES[G.level] ? G.level : G.nav;
  return walletNodeOf(NODES[id] ? id : ROOT_ID);
}

/* ==========================================================
   ПЕРСОНАЖ І ДОРОСЛІШАННЯ
   ========================================================== */
function stageFor(def, stars) {
  let st = def.stages[0];
  def.stages.forEach((s) => { if (stars >= s.at) st = s; });
  return st;
}
function nextStageFor(def, stars) {
  return def.stages.find((s) => s.at > stars) || null;
}

/* ==========================================================
   СЕРІЯ ДНІВ
   ========================================================== */
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function touchStreak() {
  const now = new Date();
  const today = dayKey(now);
  if (G.streak.last === today) return false;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  G.streak.days = G.streak.last === dayKey(y) ? G.streak.days + 1 : 1;
  G.streak.last = today;
  Hooks.emit('streak:updated', { days: G.streak.days });
  return true;
}

/* ==========================================================
   ДОСЯГНЕННЯ
   ========================================================== */
function playerStats() {
  let done = 0, three = 0, started = 0, best = 0;
  COURSES.forEach((c) => {
    const p = G.prog[c.id] || {};
    const ks = Object.keys(p).filter((k) => p[k] > 0);
    if (ks.length) started++;
    done += ks.length;
    three += ks.filter((k) => p[k] === 3).length;
    best = Math.max(best, levelStars(c.id));
  });
  return { totalStars: totalStars(), done, three, started, bestCourse: best, streak: G.streak.days, owned: G.owned.length };
}
/* Повертає список нових значків */
function checkAchievements() {
  const S = playerStats();
  const fresh = [];
  ACHIEVEMENTS.forEach((a) => {
    if (G.badges[a.id]) return;
    let ok = false;
    try { ok = !!a.check(S); } catch (e) { ok = false; }
    if (ok) { G.badges[a.id] = dayKey(new Date()); fresh.push(a); Hooks.emit('badge:earned', { id: a.id }); }
  });
  return fresh;
}

/* ==========================================================
   ЗБЕРЕЖЕННЯ
   ========================================================== */
const LEGACY_COURSES = { 1: 'math1-forest', 2: 'math1-scales', 3: 'math1-units', 4: 'math1-castle' };
const ID_RE = /^[a-z0-9_-]{1,60}$/i;
const LEGACY_WALLET = 'school-1';   // усі старі розділи були з математики 1 класу

function snapshot() {
  return {
    v: STATE_VERSION, app: 'math-owl',
    nav: G.nav, character: G.character, wornBy: G.wornBy, looks: G.looks,
    prog: G.prog, seen: G.seen,
    wallet: G.wallet, earned: G.earned, earnedExtra: G.earnedExtra, spent: G.spent,
    owned: G.owned, jokesSeen: G.jokesSeen, streak: G.streak, badges: G.badges, unlocked: G.unlocked,
    soundOn: G.soundOn, sinceExport: G.sinceExport
  };
}

function resetProgress() {
  ['prog', 'seen', 'wallet', 'earned', 'earnedExtra', 'spent', 'wornBy', 'looks', 'badges', 'unlocked'].forEach((k) => { G[k] = {}; });
  G.owned = []; G.jokesSeen = []; G.streak = { days: 0, last: '' }; G.sinceExport = 0;
  G.nav = ROOT_ID; G.character = 'owl';
  Object.keys(seenSets).forEach((k) => delete seenSets[k]);
}

function loadState() {
  try {
    const raw = kvGet(storeKey());
    if (!raw) return;
    applyState(JSON.parse(raw));
  } catch (e) { /* localStorage недоступний або дані пошкоджені — граємо з нуля */ }
}

/* Заповнює G із збережених даних. Невідомі id (з новіших версій) НЕ стираємо. */
function applyState(s) {
  try {
    if (!s || typeof s !== 'object') throw new Error('bad');
    const ver = Number(s.v) || 1;
    const cid = (k) => (LEGACY_COURSES[k] || (ID_RE.test(String(k)) ? String(k) : null));
    const nonNeg = (x) => (Number.isFinite(x) && x >= 0 ? Math.floor(x) : 0);
    const mapNum = (src, dst, keyFn) => {
      if (!src || typeof src !== 'object') return;
      Object.keys(src).forEach((k) => { const id = keyFn(k); if (id) dst[id] = Math.max(dst[id] || 0, nonNeg(src[k])); });
    };

    if (Number.isFinite(s.sinceExport) && s.sinceExport >= 0) G.sinceExport = Math.floor(s.sinceExport);

    /* прогрес по розділах */
    const mergeProg = (id, src) => {
      if (!id || !src || typeof src !== 'object') return;
      Object.keys(src).forEach((k) => {
        const kk = Number(k), r = clamp(Math.floor(Number(src[k]) || 0), 0, 3);
        if (Number.isInteger(kk) && kk >= 1 && r > 0) progOf(id)[kk] = Math.max(progOf(id)[kk] || 0, r);
      });
    };
    if (s.prog && typeof s.prog === 'object') Object.keys(s.prog).forEach((k) => mergeProg(cid(k), s.prog[k]));
    else if (s.best && typeof s.best === 'object') Object.keys(s.best).forEach((k) => mergeProg(cid(k), { 1: s.best[k] }));
    if (s.seen && typeof s.seen === 'object') {
      Object.keys(s.seen).forEach((k) => {
        const id = cid(k);
        if (id && Array.isArray(s.seen[k])) G.seen[id] = s.seen[k].filter((x) => typeof x === 'string').slice(-seenCapOf(id));
      });
    }

    /* гаманці */
    if (ver >= 4) {
      mapNum(s.wallet, G.wallet, (k) => (ID_RE.test(k) ? k : null));
      mapNum(s.earned, G.earned, (k) => (ID_RE.test(k) ? k : null));
      mapNum(s.earnedExtra, G.earnedExtra, (k) => (ID_RE.test(k) ? k : null));
      mapNum(s.spent, G.spent, (k) => (ID_RE.test(k) ? k : null));
    } else {
      /* v1–v3: одна загальна кількість зірочок → гаманець «1 клас» */
      const bal = nonNeg(s.stars);
      G.wallet[LEGACY_WALLET] = Math.max(G.wallet[LEGACY_WALLET] || 0, bal);
      const spentEst = (Array.isArray(s.owned) ? s.owned : []).reduce((t, k) => t + ((ITEM_BY_ID[k] && ITEM_BY_ID[k].price) || 0), 0);
      G.spent[LEGACY_WALLET] = Math.max(G.spent[LEGACY_WALLET] || 0, spentEst);
      G.earnedExtra[LEGACY_WALLET] = Math.max(G.earnedExtra[LEGACY_WALLET] || 0, bal + spentEst);
    }

    /* куплене та одягнене */
    if (Array.isArray(s.owned)) G.owned = [...new Set(s.owned.filter((k) => typeof k === 'string' && ID_RE.test(k)))];
    const wearOf = (list) => {
      const used = {};
      return (Array.isArray(list) ? list : []).filter((k) => {
        if (!G.owned.includes(k) || !ITEM_BY_ID[k]) return false;
        const sl = ITEM_BY_ID[k].slot;
        if (used[sl]) return false;
        used[sl] = true;
        return true;
      });
    };
    if (ver >= 4 && s.wornBy && typeof s.wornBy === 'object') {
      Object.keys(s.wornBy).forEach((ch) => { if (ID_RE.test(ch)) G.wornBy[ch] = wearOf(s.wornBy[ch]); });
    } else if (Array.isArray(s.worn)) {
      G.wornBy.owl = wearOf(s.worn);
    }

    if (s.looks && typeof s.looks === 'object') {
      Object.keys(s.looks).forEach((ch) => { const v = Number(s.looks[ch]); if (ID_RE.test(ch) && v >= 1 && v <= 2) G.looks[ch] = v | 0; });
    }
    if (typeof s.character === 'string' && CHARACTER_BY_ID[s.character]) G.character = s.character;
    if (typeof s.nav === 'string' && NODES[s.nav]) G.nav = s.nav;
    else if (ver < 4 && Number.isInteger(s.grade) && NODES['school-' + s.grade]) G.nav = 'school-' + s.grade;

    if (Array.isArray(s.jokesSeen)) G.jokesSeen = s.jokesSeen.filter((i) => Number.isInteger(i) && i >= 0 && i < JOKES.length);
    if (s.streak && typeof s.streak === 'object') {
      G.streak = { days: nonNeg(s.streak.days), last: /^\d{4}-\d{2}-\d{2}$/.test(String(s.streak.last)) ? String(s.streak.last) : '' };
    }
    if (s.badges && typeof s.badges === 'object') {
      Object.keys(s.badges).forEach((k) => { if (ID_RE.test(k)) G.badges[k] = String(s.badges[k]).slice(0, 10); });
    }
    if (s.unlocked && typeof s.unlocked === 'object') {
      Object.keys(s.unlocked).forEach((k) => { if (ID_RE.test(k) && s.unlocked[k]) G.unlocked[k] = true; });
    }
    if (typeof s.soundOn === 'boolean') G.soundOn = s.soundOn;
  } catch (e) { /* дані пошкоджені — граємо з того, що вдалося прочитати */ }
}

function saveState() {
  try {
    const json = JSON.stringify(snapshot());
    kvSet(storeKey(), json);
    Hooks.emit('state:saved', { profile: profCurrent(), json });      // для майбутньої синхронізації з сервером
  } catch (e) { /* приватний режим тощо */ }
}

/* ==========================================================
   ЗБЕРЕЖЕННЯ ПРОГРЕСУ У ФАЙЛ
   ========================================================== */
function exportProgress() {
  const data = JSON.stringify(snapshot());
  const d = new Date();
  const name = `sova-progress-${dayKey(d)}.json`;
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  G.sinceExport = 0;
  saveState();
  $('win-save').hidden = true;
  $('progress-msg').classList.remove('bad');
  $('progress-msg').textContent = `✅ Збережено у файл «${name}». Покладіть його в надійне місце.`;
  say(lineOf(['Збережено! Тепер усе надійно.', 'Готово! Прогрес у безпеці.']));
}

function importProgress(file) {
  const msg = $('progress-msg');
  if (!file) return;
  const r = new FileReader();
  r.onload = () => {
    try {
      const s = JSON.parse(String(r.result));
      if (!s || ![1, 2, 3, 4].includes(Number(s.v)) || !s.prog || !Array.isArray(s.owned)) throw new Error('format');
      resetProgress();
      applyState(s);
      saveState();
      refreshCharacter();
      applyWorn(); updateStarsUI(false); renderNav(); renderShop();
      msg.classList.remove('bad');
      msg.textContent = '✅ Прогрес завантажено!';
      say(lineOf(['О, усе на місці!', 'Прогрес повернувся додому!']));
    } catch (e) {
      msg.classList.add('bad'); msg.textContent = '⚠️ Це не схоже на файл прогресу з цієї гри.';
    }
  };
  r.onerror = () => { msg.classList.add('bad'); msg.textContent = '⚠️ Не вдалося прочитати файл.'; };
  r.readAsText(file);
}

function openProgress() { SFX.click(); $('progress-msg').textContent = ''; $('progress-msg').classList.remove('bad'); openModal('modal-progress'); }

function initProgressUI() {
  $('btn-win-save').addEventListener('click', openProgress);
  /* Примусове оновлення: прибирає кеш гри (прогрес НЕ чіпає) і перезавантажує сторінку */
  $('btn-refresh').addEventListener('click', forceUpdate);
  $('btn-export').addEventListener('click', () => { SFX.click(); exportProgress(); });
  $('btn-import').addEventListener('click', () => { SFX.click(); $('file-import').click(); });
  $('file-import').addEventListener('change', (e) => { importProgress(e.target.files[0]); e.target.value = ''; });
}

/* Примусове оновлення: прибирає кеш гри (прогрес НЕ чіпає) і перезавантажує сторінку. Кнопки: «Мій прогрес» і меню «Гравець» */
async function forceUpdate() {
  SFX.click();
  try {
    if (navigator.serviceWorker) (await navigator.serviceWorker.getRegistrations()).forEach((r) => r.unregister());
    if (window.caches) (await caches.keys()).forEach((k) => caches.delete(k));
  } catch (e) { /* без кешу теж працює */ }
  setTimeout(() => location.reload(), 300);
}

/* ==========================================================
   ЗВУКИ (Web Audio API, без зовнішніх файлів)
   ========================================================== */
let audioCtx = null;

function getCtx() {
  if (!G.soundOn) return null;
  try {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  } catch (e) {
    return null;
  }
}

function tone(freq, delay, dur, type, vol) {
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type || 'sine';
  osc.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

const SFX = {
  click()   { tone(520, 0, 0.08, 'triangle', 0.12); },
  correct() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.09, 0.28, 'sine', 0.2)); },
  soft()    { tone(392, 0, 0.18, 'sine', 0.13); tone(330, 0.16, 0.3, 'sine', 0.11); },
  coin()    { tone(988, 0, 0.09, 'square', 0.06); tone(1319, 0.09, 0.24, 'square', 0.06); },
  win()     { [523.25, 659.25, 783.99, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * 0.12, 0.32, 'triangle', 0.2)); },
  boing()   { tone(300, 0, 0.12, 'sine', 0.15); tone(450, 0.1, 0.14, 'sine', 0.14); tone(260, 0.22, 0.2, 'sine', 0.12); },
  buy()     { [659.25, 880, 1174.7].forEach((f, i) => tone(f, i * 0.08, 0.25, 'sine', 0.18)); }
};


/* ==========================================================
   КАРТИНКИ ТА ЗВУК У ЗАВДАННЯХ — з файлів поруч із грою або із зовнішнього сайту.
   Поля завдання (усі необов'язкові; вбудовані SVG/емодзі у visual працюють як раніше):
     image:'cat.png'  imageAlt:'кіт'     — картинка під питанням
     audio:'cat.mp3'  audioAuto:false    — звук (за замовчуванням грає сам і є кнопка 🔊 «ще раз»)
     options:[{value, image:'cat.png', label:'кіт'}]  — варіанти-картинки
   Адреса: «cat.png» → береться з папки media/ (MEDIA_BASE), «/шлях», «https://…» — як є.
   Інше (javascript:, data: тощо) не приймається. Немає файлу — гра не ламається: замість картинки
   показується alt (або нічого), кнопка 🔊 ховається. Звук поважає вимикач звуку гри.
   Свій хостинг файлів: setMediaBase('https://cdn.мій-сайт/media/').
   Перевірка, що всі файли існують: у консолі  checkMedia().then(console.log) → [] означає «усе гаразд».
   ========================================================== */
let MEDIA_BASE = 'media/';
function setMediaBase(b) { MEDIA_BASE = String(b || ''); if (MEDIA_BASE && !/\/$/.test(MEDIA_BASE)) MEDIA_BASE += '/'; }

const MEDIA_IMG_RE = /\.(png|jpe?g|gif|webp|avif|svg)(\?[^\s]*)?$/i;
const MEDIA_SND_RE = /\.(mp3|ogg|oga|wav|m4a|aac|webm)(\?[^\s]*)?$/i;

/* повертає безпечну адресу або '' */
function mediaUrl(src) {
  const s = String(src || '').trim();
  if (!s || s.length > 500 || /[\s"'<>\\]/.test(s)) return '';
  if (/^https?:\/\//i.test(s)) return s;
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.indexOf('//') === 0 || s.indexOf('..') >= 0) return '';
  return s.charAt(0) === '/' ? s : MEDIA_BASE + s;
}

function mediaImg(src, alt, cls) {
  const img = document.createElement('img');
  img.className = cls || 'task-img';
  img.alt = alt || '';
  img.decoding = 'async';
  img.draggable = false;
  const url = mediaUrl(src);
  if (!url) { img.hidden = true; return img; }
  img.addEventListener('error', () => {
    img.hidden = true;
    if (alt) { const sp = document.createElement('span'); sp.className = 'img-alt'; sp.textContent = alt; img.parentNode && img.parentNode.insertBefore(sp, img); }
  });
  img.src = url;
  return img;
}

let mediaAudio = null;
function stopTaskAudio() {
  if (mediaAudio) { try { mediaAudio.pause(); } catch (e) { /* ignore */ } mediaAudio = null; }
}
function playTaskAudio(url) {
  if (!G.soundOn) return;
  stopTaskAudio();
  try {
    const a = new Audio(url);
    mediaAudio = a;
    const p = a.play();
    if (p && p.catch) p.catch(() => { /* браузер не дозволив автозвук — дитина натисне 🔊 */ });
  } catch (e) { /* ignore */ }
}

/* малює картинку й кнопку звуку для завдання t у #task-media */
function renderTaskMedia(t, target) {
  stopTaskAudio();
  const box = target || $('task-media');
  box.innerHTML = '';
  if (t.image) {
    const img = mediaImg(t.image, t.imageAlt);
    box.appendChild(img);
  }
  const url = t.audio ? mediaUrl(t.audio) : '';
  if (url) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'snd-btn';
    b.textContent = '🔊';
    b.setAttribute('aria-label', 'Послухати');
    b.addEventListener('click', () => { G.soundOn ? playTaskAudio(url) : (b.classList.add('muted')); });
    const probe = new Audio();
    probe.addEventListener('error', () => { b.hidden = true; });
    probe.preload = 'metadata';
    probe.src = url;
    box.appendChild(b);
    if (t.audioAuto !== false) setTimeout(() => playTaskAudio(url), 350);
  }
  box.hidden = !box.firstChild;
}

/* ---------- Перевірка наявності файлів (консоль) ---------- */
function mediaProblemsOf(t) {
  const p = [];
  if (t.image && !mediaUrl(t.image)) p.push('image: недопустима адреса «' + t.image + '»');
  if (t.audio && !mediaUrl(t.audio)) p.push('audio: недопустима адреса «' + t.audio + '»');
  (t.options || []).forEach((o) => { if (o.image && !mediaUrl(o.image)) p.push('options.image: недопустима адреса «' + o.image + '»'); });
  return p;
}
function checkMedia(runs) {
  const refs = new Map();
  COURSES.forEach((c) => {
    if (typeof c.task !== 'function') return;
    const seen = new Set();
    for (let r = 0; r < (runs || 3); r++) for (let s = 1; s <= subsOf(c.id); s++) for (let i = 0; i < tasksOf(c.id); i++) {
      const t = makeTask(c.id, s, i, seen);
      if (t.image) refs.set(t.image, ['img', c.id]);
      if (t.audio) refs.set(t.audio, ['snd', c.id]);
      (t.options || []).forEach((o) => { if (o.image) refs.set(o.image, ['img', c.id]); });
    }
  });
  const jobs = [...refs].map(([src, [kind, cid]]) => new Promise((res) => {
    const url = mediaUrl(src);
    if (!url) { res(`${cid}: недопустима адреса «${src}»`); return; }
    const el = kind === 'img' ? new Image() : new Audio();
    const done = (m) => res(m);
    el.addEventListener(kind === 'img' ? 'load' : 'loadedmetadata', () => done(null));
    el.addEventListener('error', () => done(`${cid}: файл не знайдено або не відтворюється — ${url}`));
    setTimeout(() => done(`${cid}: немає відповіді — ${url}`), 8000);
    el.src = url;
  }));
  return Promise.all(jobs).then((l) => l.filter(Boolean));
}

/* ==========================================================
   ГОЛОС ПОМІЧНИКА.
   VOICE — «поточні» репліки: загальні (нейтральні) ← репліки персонажа ← репліки стадії.
   Рядки можуть містити {nom} {gen} {dat} {acc} {ins} — ім'я помічника у відмінках.
   ========================================================== */

const VOICE = {};

const GENERIC_VOICE = {
  hello: ['Привіт! Я {nom}. Граємо?', 'О, ти прийшов! Починаємо?', 'Привіт! Обирай розділ — і вперед.'],
  praise: ['Правильно!', 'Молодець!', 'Чудово! Так тримати!', 'Класно!', 'Ти розумник!', 'Супер! Ще одне!', 'Влучно!', 'Так і є!'],
  wrong1: ['Майже! Глянь на підказку.', 'Нічого, спробуй ще раз!', 'Ти близько. Подумай ще.', 'Не поспішай. Ти зможеш!'],
  wrong2: ['Прочитай підказку уважно — вона допоможе.', 'Спробуй ще раз, не здавайся!', 'Подумай ще трохи.'],
  wrong3: ['Одну зайву відповідь прибрано. Далі сам!', 'Одну неправильну відповідь забрано. Вибирай!'],
  hintAsk: ['Ось підказка!', 'Дивись уважно — тут є підказка.', 'Підказка — це нормально. Користуйся!'],
  nudge: ['Я тут. Не поспішай.', 'Подумай не поспішаючи.', 'Можна натиснути підказку.', 'Тримаю кулаки!'],
  intro: ['Почнемо? Я поруч.', 'Ну що, вперед!', 'Думай не поспішаючи.'],
  riddleWrong: ['Не зовсім. Спробуй ще!', 'Ні, але ти молодець, що пробуєш!', 'Майже! Подумай ще.'],
  winLine: ['Рівень пройдено!', 'Чудова робота!', 'Ти зробив це!'],
  bonusBack: ['Гарна гра! Що далі?', 'Розім’ялись. Продовжуємо?'],
  mapBack: ['Обирай, куди підемо.', 'Куди далі? Обирай!'],
  subsBack: ['Обери рівень.', 'Який рівень проходимо?'],
  shopIn: ['Ласкаво просимо до крамнички!', 'Подивись, що тут є.'],
  shopLocked: (n, place) => `Спершу збери ще ${n} ⭐ у «${place}».`,
  shopPoor: (n, cur) => `Ще ${n} ${cur || '⭐'} — і це буде твоє.`,
  unwear: ['Гаразд, знімаю.', 'Знімаю. Можна одягнути знову.'],
  rewear: ['Гарно виглядає!', 'Це мені личить.'],
  owlTap: ['Привіт! Я тут.', 'Хочеш підказку? Вона є внизу.', 'Ти молодець, що вчишся!', 'Сьогодні гарний день для зірочок.'],
  owlTapMany: ['Лоскотно! Давай краще вчитись.', 'Ха-ха, ще раз тицьнеш — засміюся!'],
  levelTips: ['Думай не поспішаючи.', 'Підказка завжди поруч — тицьни кнопку.', 'Спробуй ще раз, якщо не вийшло.'],
  grow: ['Я вже підріс! Це завдяки тобі.', 'Дякую, що вчишся зі мною — я дорослішаю!'],
  streak: ['Ти граєш кілька днів поспіль! Так тримати!']
};

/* ---------- Поточний помічник ---------- */
const CHAR = { id: '', def: null, stage: null };

const cn = (s) => String(s).replace(/\{(nom|gen|dat|acc|ins)\}/g, (m, k) => (CHAR.def ? CHAR.def.name[k] : ''));

function rebuildVoice() {
  Object.keys(VOICE).forEach((k) => delete VOICE[k]);
  const merged = Object.assign({}, GENERIC_VOICE, CHAR.def ? CHAR.def.voice : {}, CHAR.stage && CHAR.stage.voice ? CHAR.stage.voice : {});
  Object.keys(merged).forEach((k) => { VOICE[k] = merged[k]; });
}

/* Репліка з шаблонами імені */
const lineOf = (arr) => cn(pick(arr));

/* ==========================================================
   КОНФЕТТІ ТА ЗІРОЧКИ
   ========================================================== */
const CONFETTI_COLORS = ['#ff7043', '#ffca28', '#66bb6a', '#42a5f5', '#ab47bc', '#ec407a'];
const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function celebrate(fromEl, big) {
  const m = $('mascot-btn');
  m.classList.remove('cheer');
  void m.offsetWidth;
  m.classList.add('cheer');
  setTimeout(() => m.classList.remove('cheer'), 800);

  if (reduceMotion()) return;
  const layer = $('confetti-layer');
  const count = big ? 110 : 36;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = 'confetti-piece';
    p.style.left = rnd(0, 100) + 'vw';
    p.style.setProperty('--c', pick(CONFETTI_COLORS));
    p.style.setProperty('--x', rnd(-120, 120) + 'px');
    p.style.setProperty('--r', rnd(300, 900) + 'deg');
    p.style.setProperty('--d', (1.3 + Math.random() * 1.2).toFixed(2) + 's');
    p.style.animationDelay = (Math.random() * 0.25).toFixed(2) + 's';
    layer.appendChild(p);
    setTimeout(() => p.remove(), 3000);
  }
}

function flyStar(fromEl, n, icon) {
  if (reduceMotion()) return;
  const layer = $('confetti-layer');
  const target = $('stars-badge').getBoundingClientRect();
  let sx = window.innerWidth / 2, sy = window.innerHeight / 2;
  if (fromEl) {
    const r = fromEl.getBoundingClientRect();
    sx = r.left + r.width / 2;
    sy = r.top + r.height / 2;
  }
  const tx = target.left + target.width / 2;
  const ty = target.top + target.height / 2;
  const count = clamp(n || 1, 1, 3);
  for (let i = 0; i < count; i++) {
    const s = document.createElement('span');
    s.className = 'star-fly';
    s.textContent = icon || '⭐';
    s.style.left = (sx - 20 + i * 24) + 'px';
    s.style.top = (sy - 20) + 'px';
    s.style.setProperty('--tx', (tx - sx) + 'px');
    s.style.setProperty('--ty', (ty - sy) + 'px');
    s.style.animationDelay = (i * 0.12) + 's';
    layer.appendChild(s);
    setTimeout(() => s.remove(), 1200 + i * 120);
  }
}


/* ==========================================================
   «БАЛУВАННЯ»: коли дитина швидко й безладно клацає, помічник реагує СХОДИНКАМИ (кожне нове спрацювання — вищий рівень):
     1) велика репліка в стилі головної сторінки (жартома, без докорів);
     2) ефект на екрані (тряска, хиткий екран, тріснуте скло…) + коментар САМЕ до цього ефекту — src/attention/effects.js;
     3) просить розв'язати одне з щойно пройдених завдань (core/attention_quiz.js);
     4) жартівлива вікторина: лише питання з різних уроків, зокрема й майбутніх (core/attention_quiz.js).
   Поріг: ≥ CLICKS клацань за WINDOW мс (≈3,5 клацання/с протягом майже 3 с). Пауза між спрацюваннями — PAUSE.
   Якщо 10 хвилин спокою — рівень скидається. Поля вводу й вікно вікторини не рахуються.
   ========================================================== */
const ATT = { CLICKS: 10, WINDOW: 2875, PAUSE: 14000, FORGET: 600000, stamps: [], lastRun: 0, level: 0, lastFx: '', bag: [], busy: false, recent: [] };

function attentionLayer() {
  let l = document.getElementById('fx-layer');
  if (!l) { l = document.createElement('div'); l.id = 'fx-layer'; l.setAttribute('aria-hidden', 'true'); document.body.appendChild(l); }
  return l;
}

function pickAttention(skip) {
  if (!ATT.bag.length) ATT.bag = Object.keys(ATTENTION).sort(() => Math.random() - 0.5);       // «мішок»: усі ефекти по черзі, без повторів поспіль
  let id = ATT.bag.pop();
  if (id === skip && ATT.bag.length) id = ATT.bag.pop();
  return id;
}

/* репліка з груп привітань; свої репліки помічника (група <група>_<id>) показуються вдвічі частіше */
function calmLine(group, fallback) {
  const own = GREETINGS[group + '_' + (CHAR.id || '')] || [];
  const pool = (GREETINGS[group] || []).concat(own, own);
  return pool.length ? cn(pick(pool)) : fallback;
}
const calmIcon = () => (CHAR.def ? CHAR.def.icon : '🦉');

function showCalmBubble(text, big) {
  let b = document.getElementById('calm-pop');
  if (!b) {
    b = document.createElement('div');
    b.id = 'calm-pop';
    b.setAttribute('role', 'status');
    b.addEventListener('click', () => { b.classList.remove('show'); });
    document.body.appendChild(b);
  }
  b.className = big ? 'big' : '';
  b.innerHTML = '';
  const i = document.createElement('span'); i.className = 'calm-ico'; i.textContent = calmIcon();
  const t = document.createElement('span'); t.className = 'calm-txt'; t.textContent = text;
  b.append(i, t);
  void b.offsetWidth; b.classList.add('show');
  clearTimeout(showCalmBubble.t);
  showCalmBubble.t = setTimeout(() => b.classList.remove('show'), big ? 7000 : 5000);
}

/* сходинка 1 */
function attStepWords() {
  showCalmBubble(calmLine('calm', 'Ой! Давай трохи повільніше?'), true);
  SFX.boing();
}

/* сходинка 2 */
function attStepEffect() {
  const id = pickAttention(ATT.lastFx);
  ATT.lastFx = id;
  const lines = ATTENTION_LINES[id] || [];
  showCalmBubble(lines.length ? cn(pick(lines)) : calmLine('calm2', 'Ой!'), true);
  SFX.boing();
  if (!reduceMotion() && ATTENTION[id]) ATTENTION[id]({ icon: calmIcon(), fx: attentionLayer() });
}

function playfulAttention() {
  const now = Date.now();
  if (now - ATT.lastRun > ATT.FORGET) ATT.level = 0;
  ATT.lastRun = now;
  ATT.level = Math.min(ATT.level + 1, 4);
  Hooks.emit('attention:shown', { level: ATT.level });
  if (ATT.level === 1) attStepWords();
  else if (ATT.level === 2) attStepEffect();
  else if (ATT.level === 3) attStepRetry();
  else attStepQuiz();
}

function initAttention() {
  /* останні розв'язані завдання — для сходинки 3 */
  Hooks.on('task:done', (d) => {
    if (!d || !d.task) return;
    ATT.recent.push({ course: d.course, sub: d.sub, task: Object.assign({}, d.task) });
    if (ATT.recent.length > 6) ATT.recent.shift();
  });
  document.addEventListener('pointerdown', (e) => {
    if (ATT.busy) return;
    const t = e.target;
    if (t && t.closest && t.closest('input, textarea, #calm-pop, #calm-quiz')) return;
    const now = Date.now();
    ATT.stamps.push(now);
    while (ATT.stamps.length && now - ATT.stamps[0] > ATT.WINDOW) ATT.stamps.shift();
    if (ATT.stamps.length >= ATT.CLICKS && now - ATT.lastRun > ATT.PAUSE) {
      ATT.stamps = [];
      playfulAttention();
    }
  }, true);
}

/* ==========================================================
   СХОДИНКИ 3 І 4 «БАЛУВАННЯ»: вікно з завданнями поверх гри (без впливу на зірки, історію й прогрес).
     • attStepRetry — одне з останніх завдань, які дитина вже розв'язала;
     • attStepQuiz  — 5 питань із РІЗНИХ розділів. Розділи беруться з реєстру (COURSES) у момент виклику, тож нові уроки
       потрапляють у вікторину самі; код розділу підвантажується на вимогу (loadCourse). Спершу розділи, де дитина вже грала.
   Завдання малюються тим самим типом, що й у грі (registerTaskType.render), помилка = м'яка підказка й нова спроба.
   ========================================================== */
const QUIZ_LEN = 5;

function attPickTasks(n) {
  const all = COURSES.filter((c) => !c.hidden && !c.placeholder && (typeof c.task === 'function' || c.lazy));
  const played = all.filter((c) => levelStars(c.id) > 0).sort(() => Math.random() - 0.5);
  const rest = all.filter((c) => !played.includes(c)).sort(() => Math.random() - 0.5);
  const order = played.concat(rest);
  const list = [];
  for (let i = 0; list.length < n && order.length; i++) list.push(order[i % order.length]);
  /* підрівень — серед відкритих (лише перші 3, щоб питання були доречні) */
  return list.map((c) => {
    const open = []; for (let k = 1; k <= Math.min(3, subsOf(c.id)); k++) if (isUnlocked(c.id, k)) open.push(k);
    return { course: c.id, sub: pick(open.length ? open : [1]), idx: rnd(0, tasksOf(c.id) - 1) };
  });
}

function attBuildTask(spec) {
  return loadCourse(spec.course).then(() => ({ course: spec.course, sub: spec.sub, task: makeTask(spec.course, spec.sub, spec.idx, new Set()) }));
}

/* сходинка 3 */
function attStepRetry() {
  const pool = ATT.recent.length > 1 ? ATT.recent.slice(0, -1) : ATT.recent;     // не саме останнє
  if (!pool.length) { attStepQuiz(1); return; }                                   // нічого не пройдено — одне питання з уроків
  attQuizOpen({ say: calmLine('calm3', 'Допоможи мені розв’язати це завдання!'), items: [pick(pool)], kind: 'retry' });
}

/* сходинка 4 */
function attStepQuiz(n) {
  const specs = attPickTasks(n || QUIZ_LEN);
  if (!specs.length) { attStepEffect(); return; }
  Promise.all(specs.map(attBuildTask)).then((items) => attQuizOpen({ say: calmLine('calm4', 'Вікторина! Тільки питання.'), items, kind: 'quiz' }))
    .catch(() => attStepEffect());                                                // розділ не завантажився — просто ефект
}

function attQuizOpen(opts) {
  if (ATT.busy) return;
  ATT.busy = true;
  const items = opts.items;
  let idx = 0, tries = 0, locked = false;
  const root = document.createElement('div');
  root.id = 'calm-quiz'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
  root.innerHTML = '<div class="cq-card"><div class="cq-head"><span class="cq-ico"></span><div class="home-bubble cq-bubble"></div></div>' +
    '<div class="progress cq-prog"></div><p class="task-text cq-text"></p><div class="task-visual cq-visual" aria-hidden="true"></div><div class="task-media cq-media" hidden></div>' +
    '<div class="answers cq-answers"></div><p class="hint-text cq-hint"></p><button type="button" class="mini-btn cq-skip">⏭ Пізніше</button></div>';
  document.body.appendChild(root);
  const q = (s) => root.querySelector(s);
  q('.cq-ico').textContent = calmIcon();
  const speak = (t) => { const b = q('.cq-bubble'); b.textContent = t; b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); };
  const close = (done) => {
    stopTaskAudio();
    root.remove(); ATT.busy = false; ATT.stamps = [];
    if (done) { ATT.level = 0; showCalmBubble(opts.kind === 'quiz' ? calmLine('calmEnd', 'Браво!') : cn(lineOf(VOICE.praise)), true); celebrate(null, true); SFX.win(); }
  };
  q('.cq-skip').hidden = true;
  q('.cq-skip').addEventListener('click', () => close(false));
  speak(opts.say);

  const show = () => {
    const it = items[idx], t = it.task, ty = taskTypeOf(t);
    tries = 0; locked = false;
    q('.cq-prog').innerHTML = items.map((_, i) => `<span class="dot${i < idx ? ' done' : i === idx ? ' current' : ''}"></span>`).join('');
    q('.cq-prog').hidden = items.length < 2;
    q('.cq-text').textContent = t.text;
    q('.cq-visual').innerHTML = t.visual || '';
    renderTaskMedia(t, q('.cq-media'));
    q('.cq-hint').textContent = '';
    const box = q('.cq-answers');
    box.innerHTML = ''; box.className = 'answers cq-answers';
    if (!ty) { console.error('Невідомий тип завдання: ' + t.type); next(); return; }
    ty.render(box, t, { submit: (value, el) => {
      if (locked) return;
      const ok = ty.check ? ty.check(t, value) : String(value) === String(t.correct);
      if (ok) {
        locked = true;
        if (ty.correct) ty.correct(box, t, el);
        if (ty.lock) ty.lock(box);
        SFX.correct(); celebrate(el, false);
        setTimeout(next, 1100);
        if (idx + 1 < items.length) speak(calmLine('calmQ', 'Чудово!'));
      } else {
        tries++; SFX.soft();
        if (ty.wrong) ty.wrong(box, t, tries, el);
        q('.cq-hint').textContent = t.hintText || '';
        speak(cn(lineOf(tries >= 3 ? VOICE.wrong3 : tries === 1 ? VOICE.wrong1 : VOICE.wrong2)));
      }
    } });
    if (idx >= 1) q('.cq-skip').hidden = false;
  };
  const next = () => { idx++; if (idx >= items.length) close(true); else show(); };
  show();
}

/* ==========================================================
   ТЕМИ ОФОРМЛЕННЯ. Перемикач — ряд іконок у меню гравця (верхній правий кут).
   Нова тема: додайте блок :root[data-theme="id"] у style.css і рядок у THEMES.
   Вибір зберігається окремо від прогресу (ключ math-owl-theme) — це налаштування пристрою.
   ========================================================== */
const THEMES = [
  { id: 'light',  icon: '☀️', title: 'Світла',  color: '#2f6fed' },
  { id: 'night',  icon: '🌙', title: 'Нічна',   color: '#141a33' },
  { id: 'forest', icon: '🌲', title: 'Лісова',  color: '#16251f' }
];
let themeId = 'light';

function applyTheme(id, announce) {
  const th = THEMES.find((t) => t.id === id) || THEMES[0];
  themeId = th.id;
  if (th.id === 'light') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', th.id);
  try { localStorage.setItem('math-owl-theme', th.id); } catch (e) { /* приватний режим */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', th.color);
  document.querySelectorAll('[data-theme-id]').forEach((b) => {
    const on = b.dataset.themeId === th.id;
    b.setAttribute('aria-pressed', String(on));
    b.classList.toggle('on', on);
  });
  Hooks.emit('theme:changed', { id: th.id });
}

/* ряд іконок-тем для меню гравця (core/family.js) */
function themePickerRow() {
  const row = document.createElement('div');
  row.className = 'dd-themes';
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', 'Колір сайту');
  THEMES.forEach((t) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'theme-dot' + (t.id === themeId ? ' on' : '');
    b.dataset.themeId = t.id;
    b.textContent = t.icon;
    b.title = t.title;
    b.setAttribute('aria-label', 'Тема: ' + t.title);
    b.setAttribute('aria-pressed', String(t.id === themeId));
    b.addEventListener('click', () => { SFX.click(); applyTheme(t.id, true); });
    row.appendChild(b);
  });
  return row;
}

function initTheme() {
  let saved = 'light';
  try { saved = localStorage.getItem('math-owl-theme') || 'light'; } catch (e) { /* ignore */ }
  applyTheme(saved, false);
}

/* ==========================================================
   ІНТЕРФЕЙС: екрани, вікна, верхня панель, персонаж на екрані
   ========================================================== */
function say(text) {
  const b = $('mascot-bubble');
  if (b) b.textContent = cn(text);
}

function showScreen(name) {
  if (name === 'map') renderNav();
  if (name === 'home') renderHome();
  else stopHomeIdle();
  document.body.classList.toggle('on-home', name === 'home');
  ['home', 'map', 'subs', 'game'].forEach((n) => $('screen-' + n).classList.toggle('active', n === name));
  window.scrollTo(0, 0);
}

function openModal(id) { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }

const starsText = (n) => '★'.repeat(n) + '☆'.repeat(3 - n);

/* Верхня панель: гаманець того класу/хобі, де зараз дитина */
function updateStarsUI(bump) {
  const wid = contextWalletId();
  let icon, val, label;
  if (wid === ROOT_ID) {
    icon = '🌟';
    val = Object.keys(G.wallet).reduce((s, k) => s + walletBalance(k), 0);
    label = 'Усі мої нагороди';
  } else {
    icon = currencyOf(wid).icon;
    val = walletBalance(wid);
    label = `${NODES[wid].title}: ${currencyOf(wid).name}`;
  }
  $('stars-icon').textContent = icon;
  $('stars-count').textContent = val;
  $('stars-badge').title = label;
  if (bump) {
    const badge = $('stars-badge');
    badge.classList.remove('bump');
    void badge.offsetWidth;
    badge.classList.add('bump');
  }
}

/* ---------- Персонаж на екрані ---------- */
const SVG_NS = 'http://www.w3.org/2000/svg';
function parseSvg(markup) {
  const tmp = new DOMParser().parseFromString(`<svg xmlns="${SVG_NS}">${markup}</svg>`, 'image/svg+xml');
  return [...tmp.documentElement.childNodes].map((n) => document.importNode(n, true));
}

/* Складає малюнок: тіло персонажа + прикраса стадії; аксесуари додає applyWorn() — лише вдягнені, малюнки з art/ */
function buildCharacterArt() {
  const root = document.getElementById('char-art');
  if (!root || !CHAR.def) return;
  root.innerHTML = '';
  const sc = (CHAR.stage && CHAR.stage.scale) || 1;
  root.setAttribute('transform', `translate(100 222) scale(${sc}) translate(-100 -222)`);
  const body = document.createElementNS(SVG_NS, 'g');
  const look = G.looks[CHAR.def.id] || 0;
  if (look) body.setAttribute('filter', `url(#look${look})`);
  parseSvg(CHAR.def.svg).forEach((n) => body.appendChild(n));
  root.appendChild(body);
  if (CHAR.stage && CHAR.stage.extra) {
    const ex = document.createElementNS(SVG_NS, 'g');
    ex.setAttribute('class', 'char-extra');
    parseSvg(CHAR.stage.extra).forEach((n) => ex.appendChild(n));
    root.appendChild(ex);
  }
}

/* ---------- Герої на екранах = КОПІЇ малюнка помічника ----------
   Раніше кожен екран показував <use href="#char-art">: різні браузери (Chromium, Firefox, Safari) по-різному
   оновлюють такі «живі» посилання, і одяг міг не збігатися з розміром помічника. Тепер кожен екран отримує
   власну копію готового малюнка (як у друзів), яка оновлюється при будь-якій зміні #char-art. */
const HEROES = new Set();
let heroSyncQueued = false;
function adoptHeroes(root) {
  (root || document).querySelectorAll('use[href="#char-art"]').forEach((u) => {
    const svg = u.parentNode;
    u.remove();
    if (svg) HEROES.add(svg);
  });
  queueHeroSync();
}
function syncHeroes() {
  heroSyncQueued = false;
  const src = document.getElementById('char-art');
  if (!src) return;
  HEROES.forEach((svg) => {
    if (!svg.isConnected) { HEROES.delete(svg); return; }
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const copy = src.cloneNode(true);
    copy.removeAttribute('id');
    svg.appendChild(copy);
  });
}
function queueHeroSync() {
  if (heroSyncQueued) return;
  heroSyncQueued = true;
  (window.requestAnimationFrame || setTimeout)(syncHeroes);
}
function initHeroes() {
  adoptHeroes(document);
  const src = document.getElementById('char-art');
  if (src && window.MutationObserver) new MutationObserver(queueHeroSync).observe(src, { childList: true, subtree: true, attributes: true });
}

/* Малюнок одного аксесуара додається на персонажа лише коли його вдягнено */
function addAccessory(it) {
  const root = document.getElementById('char-art');
  if (!root || !CHAR.def || root.querySelector('.acc-' + it.id) || !artOf(it)) return;
  const g = document.createElementNS(SVG_NS, 'g');
  g.setAttribute('class', 'acc acc-' + it.id);
  const tr = accTransform(CHAR.def, it);
  if (tr) g.setAttribute('transform', tr);
  parseSvg(artOf(it)).forEach((n) => g.appendChild(n));
  root.appendChild(g);
}

function applyWorn() {
  const show = () => {
    G.worn.forEach((k) => { if (ITEM_BY_ID[k]) addAccessory(ITEM_BY_ID[k]); });
    document.querySelectorAll('#char-art .acc').forEach((g) => {
      const k = [...g.classList].find((c) => c.startsWith('acc-')).slice(4);
      g.classList.toggle('on', G.worn.includes(k));
    });
  };
  show();
  const miss = G.worn.filter((k) => ITEM_BY_ID[k] && !artOf(ITEM_BY_ID[k]));
  if (miss.length) ensureItemArt(miss).then(show);
}

/* Тексти з ім'ям помічника: <… data-tpl="Підказка від {gen}"> */
function applyTemplates() {
  document.querySelectorAll('[data-tpl]').forEach((e) => { e.textContent = cn(e.dataset.tpl); });
  document.querySelectorAll('[data-tpl-label]').forEach((e) => { e.setAttribute('aria-label', cn(e.dataset.tplLabel)); });
}

function refreshCharacter(announce) {
  const def = CHARACTER_BY_ID[G.character] || CHARACTERS[0];
  G.character = def.id;
  /* малюнок і голос помічника лежать в окремому файлі: якщо ще не підвантажений — довантажуємо й повторюємо */
  if (!def.loaded) {
    ensureCharacter(def.id).catch((e) => console.warn(e.message)).then(() => { def.loaded = def.loaded || 'failed'; if (G.character === def.id) refreshCharacter(announce); });
    return;
  }
  const prev = CHAR.def && CHAR.def.id === def.id && CHAR.stage ? CHAR.stage.id : null;
  CHAR.id = def.id;
  CHAR.def = def;
  CHAR.stage = stageFor(def, totalStars());
  rebuildVoice();
  buildCharacterArt();
  applyWorn();
  applyTemplates();
  if (announce && prev && prev !== CHAR.stage.id) say(lineOf(VOICE.grow));
}

function switchLook(i) {
  if (G.looks[G.character] === i || (i === 0 && !G.looks[G.character])) return;
  if (i) G.looks[G.character] = i; else delete G.looks[G.character];
  saveState();
  refreshCharacter(false);
}

function switchCharacter(id) {
  if (!CHARACTER_BY_ID[id] || id === G.character) return;
  if (!CHARACTER_BY_ID[id].loaded) { ensureCharacter(id).catch((e) => console.warn(e.message)).then(() => { CHARACTER_BY_ID[id].loaded = CHARACTER_BY_ID[id].loaded || 'failed'; switchCharacter(id); }); return; }
  G.character = id;
  saveState();
  refreshCharacter(false);
  Hooks.emit('character:changed', { id });
  say(lineOf(VOICE.hello));
  renderShop();
}

/* ==========================================================
   ВИПАДАЮЧІ МЕНЮ. Правило інтерфейсу: однакові за змістом пункти, яких багато, збираємо в одне меню.
   • ddBind(кнопка, панель, onOpen) — звичайне меню (верхнє меню гравця);
   • renderPicker(контейнер, пункти, вибраний, onPick) — вибір одного з багатьох: до 3 пунктів — кнопки-«чіпи»,
     більше — одна кнопка «Сова ▾», що розгортає список (помічники, гаманці класів/хобі тощо).
   Закривається кліком поза меню, Esc або вибором пункту. Усе керується з клавіатури (Tab/Enter/Esc).
   ========================================================== */
const DD = { open: null };

function ddClose() {
  if (!DD.open) return;
  DD.open.panel.hidden = true;
  DD.open.btn.setAttribute('aria-expanded', 'false');
  DD.open = null;
}
function ddToggle(btn, panel, onOpen) {
  if (DD.open && DD.open.btn === btn) { ddClose(); return; }
  ddClose();
  if (onOpen) onOpen();
  panel.hidden = false;
  if (getComputedStyle(panel).position === 'fixed') panel.style.top = Math.round(btn.getBoundingClientRect().bottom + 8) + 'px';   // на вузьких екранах меню на всю ширину під кнопкою
  btn.setAttribute('aria-expanded', 'true');
  DD.open = { btn, panel };
}
function ddBind(btn, panel, onOpen) {
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.addEventListener('click', (e) => { e.stopPropagation(); SFX.click(); ddToggle(btn, panel, onOpen); });
}

/* items: [{id, label}]; opt.maxChips — скільки пунктів ще показувати кнопками (типово 3) */
function renderPicker(box, items, selId, onPick, opt) {
  box.innerHTML = '';
  const max = (opt && opt.maxChips) || 3;
  const chip = (it, extra) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'grade-chip' + (it.id === selId ? ' on' : '') + (extra || '');
    b.textContent = it.label;
    return b;
  };
  if (items.length <= max) {
    items.forEach((it) => { const b = chip(it); b.addEventListener('click', () => { SFX.click(); onPick(it.id); }); box.appendChild(b); });
    return;
  }
  const cur = items.find((it) => it.id === selId) || items[0];
  const wrap = document.createElement('div');
  wrap.className = 'dd inline';
  const btn = chip({ id: cur.id, label: cur.label + ' ▾' }, ' dd-btn');
  btn.classList.add('on');
  const panel = document.createElement('div');
  panel.className = 'dd-panel dd-grid';
  panel.hidden = true;
  items.forEach((it) => {
    const b = chip(it);
    b.addEventListener('click', () => { ddClose(); SFX.click(); onPick(it.id); });
    panel.appendChild(b);
  });
  ddBind(btn, panel);
  wrap.appendChild(btn);
  wrap.appendChild(panel);
  box.appendChild(wrap);
}

function initDropdowns() {
  document.addEventListener('click', (e) => { if (DD.open && !DD.open.panel.contains(e.target)) ddClose(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && DD.open) { const b = DD.open.btn; ddClose(); b.focus(); } });
}

/* ==========================================================
   НАВІГАЦІЯ ПО ДЕРЕВУ: хлібні крихти, картки груп і розділів.
   Правило простоти: якщо на рівні лише один варіант — його пропускаємо,
   тож дитина не клікає по порожніх проміжних екранах.
   ========================================================== */

/* Вузол, який справді показуємо (проходимо наскрізь ланцюжки з одним варіантом) */
function resolveView(id) {
  let n = NODES[id] && NODES[id].kind === 'group' ? NODES[id] : NODES[ROOT_ID];
  for (let guard = 0; guard < 40; guard++) {
    const ch = childrenOf(n.id);
    if (ch.length === 1 && ch[0].kind === 'group') n = ch[0]; else break;
  }
  return n.id;
}

/* Найближчий вищий рівень, де є з чого обирати (для кнопки «Назад») */
function choiceAncestor(id) {
  const chain = ancestorsOf(id).slice(0, -1).reverse();
  return chain.find((a) => childrenOf(a.id).length >= 2) || null;
}

/* «Школа › 1 клас › Математика» */
function pathText(id, includeSelf) {
  const chain = ancestorsOf(id).filter((n) => n.id !== ROOT_ID);
  if (!includeSelf) chain.pop();
  return chain.map((n) => `${n.icon} ${n.title}`).join('  ›  ');
}

function renderCrumbs(node) {
  const box = $('crumbs');
  box.innerHTML = '';
  const chain = ancestorsOf(node.id);
  chain.forEach((n, i) => {
    if (n.id === ROOT_ID && childrenOf(ROOT_ID).length < 2) return;     // «Початок» не потрібен, якщо вибору нема
    const last = i === chain.length - 1;
    const clickable = !last && childrenOf(n.id).length >= 2;
    const el = document.createElement(clickable ? 'button' : 'span');
    el.className = 'crumb' + (last ? ' here' : '') + (clickable ? ' link' : '');
    el.textContent = n.id === ROOT_ID ? '🏠' : `${n.icon} ${n.title}`;
    if (clickable) { el.type = 'button'; el.addEventListener('click', () => goNav(n.id)); }
    if (box.childElementCount) {
      const sep = document.createElement('span');
      sep.className = 'crumb-sep'; sep.textContent = '›'; sep.setAttribute('aria-hidden', 'true');
      box.appendChild(sep);
    }
    box.appendChild(el);
  });
  box.hidden = box.childElementCount === 0;
}

function goNav(id) {
  SFX.click();
  G.nav = id;
  saveState();
  renderNav();
  window.scrollTo(0, 0);
}

function renderNav() {
  G.nav = resolveView(G.nav);
  const lockedUp = lockedAncestor(G.nav);          // збережений шлях міг вести в ще закрите півріччя
  if (lockedUp) G.nav = resolveView(lockedUp.parent);
  const node = NODES[G.nav];
  renderCrumbs(node);

  const back = choiceAncestor(node.id);
  const bb = $('nav-back');
  bb.hidden = !back;
  if (back) { bb.dataset.to = back.id; bb.textContent = `⬅️ ${back.id === ROOT_ID ? 'На початок' : back.title}`; }

  $('nav-title').textContent = node.id === ROOT_ID ? 'Куди підемо?' : `${node.icon} ${node.title}`;
  const kids = childrenOf(node.id);
  $('nav-sub').textContent = kids.every((k) => k.kind === 'course') ? 'Обери розділ' : 'Обери, що вивчати';

  const map = $('map');
  map.innerHTML = '';
  kids.forEach((c) => {
    const st = nodeStats(c.id);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = `location c-${COURSE_COLORS.includes(c.color) ? c.color : 'brand'}` + (c.kind === 'group' ? ' group' : '');
    card.dataset.node = c.id;
    card.innerHTML = '<span class="loc-badge"></span><span class="loc-body"><span class="loc-name"></span>' +
      '<span class="loc-desc"></span><span class="loc-bar"><i></i></span><span class="loc-stars"></span></span>' +
      `<span class="loc-go">${c.kind === 'group' ? 'Відкрити ▶' : 'Грати ▶'}</span>`;
    card.querySelector('.loc-badge').textContent = c.icon;
    card.querySelector('.loc-name').textContent = c.title;
    card.querySelector('.loc-desc').textContent = c.desc || '';
    card.querySelector('.loc-bar i').style.width = (st.max ? Math.round(100 * st.stars / st.max) : 0) + '%';
    const lock = c.term ? termLock(c.id) : { locked: false };
    if (lock.locked) {
      card.classList.add('sealed');
      card.dataset.lock = termLockText(c, lock);
      card.querySelector('.loc-go').textContent = '🔒';
      card.querySelector('.loc-bar i').style.width = lock.pct + '%';
      card.querySelector('.loc-stars').textContent = `🔒 ${lock.pct}% з ${lock.need}% у «${NODES[lock.prev].title}»`;
    } else card.querySelector('.loc-stars').textContent = c.kind === 'course'
      ? `⭐ ${st.stars} / ${st.max}  ·  рівень ${Math.min(st.done + 1, st.total)} з ${st.total}`
      : `⭐ ${st.stars} / ${st.max}  ·  розділів: ${st.courses}`;
    if (lock.locked) card.querySelector('.loc-bar i').style.width = Math.min(100, Math.round(100 * lock.pct / lock.need)) + '%';
    map.appendChild(card);
  });
  updateStarsUI(false);
}

function termLockText(n, l) {
  return `Спершу набери ${l.need}% зірок у «${NODES[l.prev].title}» (зараз ${l.pct}%). Лишилось ще ${l.left} ⭐ — і «${n.title}» відкриється!`;
}

function initNav() {
  $('map').addEventListener('click', (e) => {
    const card = e.target.closest('.location');
    if (!card) return;
    const n = NODES[card.dataset.node];
    if (card.classList.contains('sealed')) {
      SFX.soft();
      say(card.dataset.lock);
      card.classList.remove('hint'); void card.offsetWidth; card.classList.add('hint');
      return;
    }
    SFX.click();
    if (n.kind === 'group') { G.nav = n.id; saveState(); renderNav(); window.scrollTo(0, 0); say(lineOf(VOICE.mapBack)); }
    else openSubs(n.id);
  });
  $('nav-back').addEventListener('click', () => goNav($('nav-back').dataset.to));
}

/* ==========================================================
   ГОЛОВНА СТОРІНКА: помічник вітається (багато різних привітань, що не повторюються поспіль),
   дитина може торкнутись героя, обрати настрій або натиснути «Поїхали» — далі вибір класу чи хобі.
   Дані привітань — src/home/greetings.js
   ========================================================== */
const homeKey = () => profKey('math-owl-greet');
const HOME = { taps: 0, idleTimer: null, idleCount: 0, store: null };

function homeStore() {
  if (HOME.store) return HOME.store;
  let s = null;
  try { s = JSON.parse(kvGet(homeKey())); } catch (e) { s = null; }
  if (!s || typeof s !== 'object') s = {};
  if (!s.recent || typeof s.recent !== 'object') s.recent = {};
  if (!Number.isInteger(s.visits)) s.visits = 0;
  HOME.store = s;
  return s;
}
function homeSave() { kvSet(homeKey(), JSON.stringify(HOME.store)); }

const textHash = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h; };

/* Обирає рядок, якого не було серед останніх показаних у цій групі (пам'ять переживає перезапуск) */
function freshLine(group, pool) {
  if (!pool.length) return '';
  const st = homeStore();
  const keep = Math.max(1, Math.min(60, Math.floor(pool.length * 0.7)));
  let recent = st.recent[group] || [];
  let cand = pool.filter((t) => !recent.includes(textHash(t)));
  if (!cand.length) { recent = []; cand = pool; }
  const t = pick(cand);
  recent.push(textHash(t));
  st.recent[group] = recent.slice(-keep);
  homeSave();
  return t;
}

function timeBand(d) {
  const h = d.getHours();
  return h >= 5 && h < 11 ? 'morning' : h < 17 && h >= 11 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'night';
}

/* Склад «казана» привітань: загальні + доби + свій помічник + (за нагоди) вихідні, зима, серія днів */
function greetingPool() {
  const now = new Date();
  const g = (k) => GREETINGS[k] || [];
  let pool = g('any').concat(g(timeBand(now)), g(CHAR.id));
  const wd = now.getDay(), mo = now.getMonth();
  if (wd === 0 || wd === 6) pool = pool.concat(g('weekend'));
  if (mo === 11 || mo <= 1) pool = pool.concat(g('winter'));
  if (G.streak && G.streak.days >= 2) pool = pool.concat(g('streak'));
  return pool;
}

function homeSay(text, anim) {
  const b = $('home-bubble');
  b.textContent = cn(text);
  b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop');
  if (anim) {
    const c = $('home-char');
    c.classList.remove('cheer'); void c.offsetWidth; c.classList.add('cheer');
  }
}

function renderHome() {
  const st = homeStore();
  const first = st.visits === 0;
  homeSay(first && GREETINGS.first ? freshLine('first', GREETINGS.first) : freshLine('greet', greetingPool()), true);
  const nudge = socialCall('homeShareNudge', undefined, '');
  /* серія 3/7/14/30 днів — єдиний випадок, коли головній потрібен модуль social одразу: підвантажуємо й показуємо підказку */
  if (!modLoaded('social') && G.streak && [3, 7, 14, 30].includes(G.streak.days)) {
    loadModule('social').then(() => { const n = socialCall('homeShareNudge', undefined, ''); if (n) homeSay(n, true); }).catch(() => { /* без підказки теж ок */ });
  }
  if (nudge) homeSay(nudge, true);
  st.visits++; homeSave();
  HOME.taps = 0; HOME.idleCount = 0;
  buildHomeQuick();
  armHomeIdle();
}

/* Швидкий вибір: кнопки для груп верхнього рівня (Школа, Хобі, Для цікавості…) — з'являються самі, коли додаються нові */
function buildHomeQuick() {
  const box = $('home-quick');
  box.innerHTML = '';
  const groups = childrenOf(ROOT_ID).filter((n) => n.kind === 'group');
  box.hidden = groups.length < 2;                         // один напрямок — окремі кнопки зайві
  groups.forEach((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'quick-btn';
    b.textContent = `${n.icon} ${n.title}`;
    b.addEventListener('click', () => { SFX.click(); openFrom(n.id); });
    box.appendChild(b);
  });
}

function openFrom(id) {
  G.nav = id;
  saveState();
  showScreen('map');
  say(freshLine('go', GREETINGS.go || []));
}

function stopHomeIdle() { clearTimeout(HOME.idleTimer); HOME.idleTimer = null; }
function armHomeIdle() {
  stopHomeIdle();
  if (HOME.idleCount >= 2) return;                       // нагадуємо не більше двох разів — без наполегливості
  HOME.idleTimer = setTimeout(() => {
    if (!$('screen-home').classList.contains('active')) return;
    HOME.idleCount++;
    homeSay(freshLine('idle', GREETINGS.idle || []), true);
    armHomeIdle();
  }, 24000);
}

function initHome() {
  $('home-char').addEventListener('click', () => {
    SFX.click();
    HOME.taps++;
    const many = HOME.taps >= 6 && HOME.taps % 2 === 0;
    homeSay(many ? freshLine('tapMany', GREETINGS.tapMany) : freshLine('tap', GREETINGS.tap), true);
    if (HOME.taps % 3 === 0) celebrate($('home-char'), false);   // конфеті — не на кожен дотик
    armHomeIdle();
  });
  document.querySelectorAll('.mood-btn').forEach((b) => b.addEventListener('click', () => {
    SFX.click();
    homeSay(freshLine('mood_' + b.dataset.mood, GREETINGS['mood_' + b.dataset.mood] || []), b.dataset.mood !== 'sleepy');
    document.querySelectorAll('.mood-btn').forEach((x) => x.classList.toggle('chosen', x === b));
    armHomeIdle();
  }));
  $('home-go').addEventListener('click', () => { SFX.click(); openFrom(ROOT_ID); });
  const logo = $('logo-home');
  const goHome = () => { SFX.click(); leaveGame(); showScreen('home'); };
  logo.addEventListener('click', goHome);
  logo.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); goHome(); } });
}

/* ==========================================================
   ХІД ГРИ: підрівні, завдання, перевірка відповідей, завершення
   ========================================================== */

/* ---------- Екран підрівнів ---------- */
function addReward(n, fromEl) {
  const wid = creditReward(n, G.level);
  updateStarsUI(true);
  flyStar(fromEl, n, currencyOf(wid).icon);
  saveState();
}

function openSubs(lv) {
  G.level = lv;
  G.nav = NODES[lv].parent;
  saveState();
  renderSubs();
  showScreen('subs');
  loadCourse(lv).catch(() => { /* помилку покаже startSub, коли дитина натисне рівень */ });   // завдання підвантажуються, поки дитина обирає рівень
  say(lineOf(courseLines(lv, 'intro', VOICE.intro)));
}

function lockedMessage(lv, k) {
  if ((progOf(lv)[k - 1] || 0) < 1) return `Спершу пройди рівень ${k - 1}!`;
  const need = subNeed(lv, k) - levelStars(lv);
  return `Збери ще ${need} ⭐ — і рівень ${k} відкриється!`;
}

function renderSubs() {
  const lv = G.level;
  $('subs-title').textContent = courseTitle(lv);
  $('subs-crumbs').textContent = pathText(lv, true);
  updateStarsUI(false);
  $('subs-stars').textContent = `⭐ ${levelStars(lv)} / ${subsOf(lv) * 3}`;
  const grid = $('sub-grid');
  grid.innerHTML = '';
  let firstLocked = 0;
  for (let k = 1; k <= subsOf(lv); k++) {
    const open = isUnlocked(lv, k);
    const r = progOf(lv)[k] || 0;
    if (!open && !firstLocked) firstLocked = k;
    if (k === NODES[lv].baseSubs + 1) {
      const sep = document.createElement('h3');
      sep.className = 'sub-sep';
      sep.textContent = '🚀 Складніші рівні';
      grid.appendChild(sep);
    }
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sub-tile' + (open ? '' : ' locked') + (r ? ' done' : (open ? ' next' : ''));
    b.dataset.sub = k;
    b.setAttribute('aria-label', open ? `Рівень ${k}` : `Рівень ${k} закритий`);
    b.innerHTML = `<span class="sub-num">${k}</span><span class="sub-stars">${open ? starsText(r) : '🔒'}</span>`;
    b.addEventListener('click', () => {
      if (open) { SFX.click(); startSub(lv, k); }
      else {
        SFX.soft();
        say(lockedMessage(lv, k));
        b.classList.remove('hint'); void b.offsetWidth; b.classList.add('hint');
      }
    });
    grid.appendChild(b);
  }
  $('subs-info').textContent = firstLocked
    ? `Далі: рівень ${firstLocked}. ${lockedMessage(lv, firstLocked)}`
    : 'Усі рівні відкрито! Збирай зірочки на кожному.';
}

/* ---------- Підрівень ---------- */
/* Вихід з гри (кнопка «Назад» тощо): старі таймери більше нічого не показують */
function leaveGame() {
  G.run++;
  G.busy = false;
  clearTimeout(nudgeTimer);
}

function startSub(lv, k) {
  /* якщо завдання розділу в окремому файлі (lazy) — спершу підвантажуємо (повторні кліки ігноруємо) */
  if (typeof NODES[lv].task !== 'function') {
    if (G.loading) return;
    G.loading = true;
    say('Зараз усе підготую…');
    loadCourse(lv)
      .then(() => { G.loading = false; startSub(lv, k); })
      .catch(() => { G.loading = false; say('Не вдалося завантажити розділ. Перевір інтернет і спробуй ще раз.'); });
    return;
  }
  G.run++;
  G.level = lv;
  G.sub = k;
  G.index = 0;
  G.firstTry = 0;
  G.earnedNow = 0;
  if (touchStreak()) { saveState(); }
  Hooks.emit('course:started', { course: lv, sub: k });
  loadModule('bonus').catch(() => { /* помилку покаже startBonus */ });   // бонус і соціальна частина підвантажуються, поки дитина грає
  loadModule('social').catch(() => { /* без них гра працює */ });
  $('game-title').textContent = `${courseTitle(lv)} · ${k}`;
  buildProgress();
  showScreen('game');
  say(lineOf(courseLines(lv, 'intro', VOICE.intro)));
  renderTask();
}

function buildProgress() {
  const box = $('progress');
  box.innerHTML = '';
  for (let i = 0; i < tasksOf(G.level); i++) {
    const d = document.createElement('span');
    d.className = 'dot';
    box.appendChild(d);
  }
}

function updateProgress() {
  [...$('progress').children].forEach((d, i) => {
    d.classList.toggle('done', i < G.index);
    d.classList.toggle('current', i === G.index);
  });
}

function renderTask() {
  const t = makeTask(G.level, G.sub, G.index, seenSet(G.level));
  syncSeen(G.level);
  G.task = t;
  G.tries = 0;
  G.busy = false;

  $('task-text').textContent = t.text;
  $('task-visual').innerHTML = t.visual || '';
  renderTaskMedia(t);
  $('hint-text').textContent = '';

  const box = $('answers');
  box.innerHTML = '';
  box.className = 'answers';
  const ty = taskTypeOf(t);
  if (!ty) { console.error('Невідомий тип завдання: ' + t.type); return; }
  ty.render(box, t, { submit: onAnswer });
  updateProgress();
  armNudge();
}

/* Єдина точка відповіді для будь-якого типу завдання */
function onAnswer(value, el) {
  if (G.busy || !G.task) return;
  const ty = taskTypeOf(G.task);
  const ok = ty.check ? ty.check(G.task, value) : String(value) === String(G.task.correct);
  if (ok) handleCorrect(el); else handleWrong(el);
}

/* М'яка допомога: без слова «Помилка», з підказкою і новою спробою */
function handleWrong(el) {
  G.tries++;
  SFX.soft();
  const t = G.task;
  const ty = taskTypeOf(t);
  if (ty.wrong) ty.wrong($('answers'), t, G.tries, el);
  if (t.hintVisual) {
    $('task-visual').innerHTML = t.hintReplace
      ? t.hintVisual
      : (t.visual || '') + `<div class="hint-visual">${t.hintVisual}</div>`;
  }
  /* тип може сам задати текст підказки (наприклад «Забагато») — інакше підказка завдання */
  if (!$('hint-text').dataset.own) $('hint-text').textContent = t.hintText || '';
  delete $('hint-text').dataset.own;
  say(lineOf(G.tries >= 3 ? VOICE.wrong3 : G.tries === 1 ? VOICE.wrong1 : VOICE.wrong2));
  armNudge();
}

/* Підказка за бажанням: без штрафів і без «помилки» */
function askHint() {
  if (G.busy || !G.task) return;
  SFX.click();
  const t = G.task;
  if (t.hintVisual && !$('task-visual').querySelector('.hint-visual') && !t.hintReplace) {
    $('task-visual').innerHTML = (t.visual || '') + `<div class="hint-visual">${t.hintVisual}</div>`;
  } else if (t.hintVisual && t.hintReplace) {
    $('task-visual').innerHTML = t.hintVisual;
  }
  $('hint-text').textContent = t.hintText || '';
  say(lineOf(VOICE.hintAsk));
  armNudge();
}

/* Якщо дитина замислилась — Сова ніжно нагадує (без таймерів на екрані) */
let nudgeTimer = null;
function armNudge() {
  clearTimeout(nudgeTimer);
  nudgeTimer = setTimeout(() => {
    if ($('screen-game').classList.contains('active') && !G.busy) {
      say(lineOf(VOICE.nudge));
      const m = $('mascot-btn');
      m.classList.remove('cheer'); void m.offsetWidth; m.classList.add('cheer');
    }
  }, 28000);
}

function handleCorrect(btn) {
  G.busy = true;
  const ty = taskTypeOf(G.task);
  if (ty.correct) ty.correct($('answers'), G.task, btn);
  if (ty.lock) ty.lock($('answers'));
  $('hint-text').textContent = '';

  if (G.tries === 0) G.firstTry++;
  Hooks.emit('task:done', { course: G.level, sub: G.sub, task: G.task });
  SFX.correct();
  setTimeout(() => SFX.coin(), 380);
  say(lineOf(VOICE.praise));
  celebrate(btn, false);
  addReward(1, btn);
  G.earnedNow += 1;
  G.index++;
  updateProgress();

  const run = G.run;
  setTimeout(() => {
    if (run !== G.run) return;            // дитина вже вийшла з рівня — нічого не показуємо
    if (G.index >= tasksOf(G.level)) finishSub();
    else renderTask();
  }, 1500);
}

/* 3★ — не менше 80% завдань з першої спроби, 2★ — не менше 50% (для 10 завдань: 8 і 5) */
const levelRating = (firstTry, total) => {
  const r = firstTry / (total || 10);
  return r >= 0.8 ? 3 : r >= 0.5 ? 2 : 1;
};

function finishSub() {
  const lv = G.level, k = G.sub;
  const rating = levelRating(G.firstTry, tasksOf(lv));
  const wasOpen = k < subsOf(lv) ? isUnlocked(lv, k + 1) : false;
  const starsBefore = totalStars(), prevBest = progOf(lv)[k] || 0;

  G.earnedNow += rating;
  addReward(rating, null);
  if (rating > (progOf(lv)[k] || 0)) G.prog[lv][k] = rating;
  const nowOpen = k < subsOf(lv) ? isUnlocked(lv, k + 1) : false;
  G.nextOpen = nowOpen;
  G.bonusDone = false;
  G.sinceExport++;
  saveState();
  renderNav();
  const wid = walletNodeOf(lv);
  $('win-cur').textContent = currencyOf(wid).icon;
  const prevStage = CHAR.stage ? CHAR.stage.id : '';
  const fresh = checkAchievements();
  const opened = refreshTermUnlocks();
  refreshCharacter(false);
  const grew = CHAR.stage && prevStage && CHAR.stage.id !== prevStage;
  saveState();
  Hooks.emit('sublevel:done', { course: lv, sub: k, rating, wallet: wid });
  if (grew) Hooks.emit('stage:changed', { stage: CHAR.stage.id });

  $('win-rating').textContent = starsText(rating);
  $('win-stars').textContent = G.earnedNow;
  let note;
  if (k === subsOf(lv)) note = 'Ти пройшов усі рівні цього розділу! 🎉';
  else if (!wasOpen && nowOpen) note = `🔓 Відкрито рівень ${k + 1}!`;
  else if (nowOpen) note = `Рівень ${k + 1} чекає на тебе!`;
  else note = `Збери ще ${subNeed(lv, k + 1) - levelStars(lv)} ⭐ — і рівень ${k + 1} відкриється. Зіграй ще раз!`;
  opened.forEach((n) => { note += ` 🔓 Відкрито «${n.title}» (${NODES[n.parent].title})!`; Hooks.emit('term:unlocked', { id: n.id }); });
  if (grew) note += ` 🌱 ${cn('{nom}')} підріс: тепер «${CHAR.stage.title}»!`;
  if (fresh.length) note += ' 🏅 Новий значок: ' + fresh.map((a) => a.icon + ' ' + a.title).join(', ') + '!';
  if (G.streak.days >= 2) note += ` 🔥 Днів поспіль: ${G.streak.days}.`;
  $('win-note').textContent = note;
  $('win-save').hidden = G.sinceExport < 5;
  socialCall('offerWinShare', { grew, fresh, opened, course: lv, sectionDone: k === subsOf(lv) && !prevBest, starsBefore, starsNow: totalStars(), newLevel: !wasOpen && nowOpen ? k + 1 : 0 });
  refreshWinButtons();

  SFX.win();
  say(grew ? lineOf(VOICE.grow) : lineOf(VOICE.winLine));
  externalMessage({ event: 'sublevel:done', course: lv, sub: k, rating }).then((m) => { if (m) say(m); });
  celebrate(null, true);
  openModal('modal-win');
}

function refreshWinButtons() {
  $('btn-win-bonus').hidden = G.bonusDone;
  $('btn-win-next').hidden = !(G.bonusDone && G.nextOpen && G.sub < subsOf(G.level));
  $('btn-win-again').hidden = !G.bonusDone;
  $('btn-win-map').hidden = !G.bonusDone;
}

function startBonus() {
  closeModal('modal-win');
  /* бонус-вікно — модуль (core/lazy.js); зазвичай уже завантажене, поки дитина грала рівень */
  loadModule('bonus').then(() => Bonus.run(G.level, G.sub, (reward) => {
    if (reward > 0) { G.earnedNow += reward; addReward(reward, null); $('win-stars').textContent = G.earnedNow; }
    G.bonusDone = true;
    refreshWinButtons();
    openModal('modal-win');
    say(lineOf(VOICE.bonusBack));
  })).catch(() => {
    G.bonusDone = true;
    refreshWinButtons();
    openModal('modal-win');
    say('Бонус не завантажився. Спробуй ще раз пізніше!');
  });
}

/* ==========================================================
   МАГАЗИН АКСЕСУАРІВ
   • нагороди беруться з гаманця вибраного класу/хобі (вгорі — вкладки);
   • аксесуари відкриваються за ⭐ у своїй гілці дерева (розділ, предмет, клас…);
   • речі одягаються на поточного персонажа; кожен персонаж має власну шафу.
   ========================================================== */

const slotOf = (item) => (ITEM_BY_ID[item] ? ITEM_BY_ID[item].slot : '?' + item);

/* Один аксесуар на слот; слоти різних розділів не перетинаються */
function wear(item) {
  const slot = slotOf(item);
  G.worn = G.worn.filter((k) => slotOf(k) !== slot);
  G.worn.push(item);
}

const itemUnlocked = (it) => scopeStars(it.scope) >= it.need;
const itemWallet = (it) => it.wallet || walletNodeOf(it.scope);

let shopWalletId = null;

/* Які гаманці мають що продати (і чи відповідає вікова група) */
function shopWallets() {
  const ws = [];
  ITEMS.forEach((it) => {
    if (!scopeCourses(it.scope).length) return;
    const w = itemWallet(it);
    if (w !== ROOT_ID && !ws.includes(w) && NODES[w]) ws.push(w);
  });
  return ws.sort((a, b) => NODES[a].seq - NODES[b].seq);
}

const shopItemVisible = (it, w) => {
  const iw = itemWallet(it);
  if (iw !== w && iw !== ROOT_ID) return false;
  if (!scopeCourses(it.scope).length) return false;
  return !it.bands || it.bands.includes(bandOf(w).id);
};

function buildShop() {
  const ws = shopWallets();
  if (!shopWalletId || !ws.includes(shopWalletId)) {
    const ctx = contextWalletId();
    shopWalletId = ws.includes(ctx) ? ctx : ws[0];
  }
  /* вкладки гаманців */
  const bar = $('shop-grades');
  renderPicker(bar, ws.map((w) => ({ id: w, label: `${NODES[w].icon} ${NODES[w].title}` })), shopWalletId,
    (w) => { shopWalletId = w; buildShop(); renderShop(); });
  bar.hidden = ws.length < 2;
  /* вибір персонажа */
  const cb = $('shop-chars');
  renderPicker(cb, CHARACTERS.map((c) => ({ id: c.id, label: `${c.icon} ${c.name.nom}` })), G.character,
    (id) => { switchCharacter(id); buildShop(); renderShop(); });
  cb.hidden = CHARACTERS.length < 2;
  const lb = $('shop-looks');
  lb.innerHTML = '';
  const cur = G.looks[G.character] || 0;
  [0, 1, 2].forEach((i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'look-dot' + (i === cur ? ' on' : '');
    b.style.background = CHAR.def.swatch || '#a86f45';
    b.style.filter = i ? `hue-rotate(${i === 1 ? 130 : 235}deg)` : 'none';
    b.setAttribute('aria-label', 'Колір ' + (i + 1));
    b.addEventListener('click', () => { SFX.click(); switchLook(i); buildShop(); renderShop(); });
    lb.appendChild(b);
  });

  const grid = $('shop-grid');
  grid.innerHTML = '';
  const scopes = [];
  ITEMS.forEach((it) => { if (shopItemVisible(it, shopWalletId) && !scopes.includes(it.scope)) scopes.push(it.scope); });
  const order = (sc) => (NODES[sc] ? NODES[sc].seq : 1e9);
  scopes.sort((x, y) => order(x) - order(y));
  scopes.forEach((sc) => {
    const head = document.createElement('h3');
    head.className = 'shop-sec';
    head.dataset.scope = sc;
    grid.appendChild(head);
    ITEMS.filter((it) => it.scope === sc && shopItemVisible(it, shopWalletId))
      .sort((x, y) => x.need - y.need || x.price - y.price)
      .forEach((it) => {
        const card = document.createElement('article');
        card.className = 'shop-item';
        card.dataset.item = it.id;
        card.innerHTML = '<div class="shop-icon"></div><div class="shop-name"></div>' +
          '<div class="shop-need"></div><button class="buy-btn" type="button"></button>';
        card.querySelector('.shop-icon').textContent = it.icon;
        card.querySelector('.shop-name').textContent = it.name;
        card.querySelector('.buy-btn').addEventListener('click', () => onShopClick(card));
        grid.appendChild(card);
      });
  });
}

function renderShop() {
  if (!$('shop-grid')) return;
  const cur = currencyOf(shopWalletId || ROOT_ID);
  $('shop-cur').textContent = cur.icon;
  $('shop-stars').textContent = walletBalance(shopWalletId);
  document.querySelectorAll('.shop-sec').forEach((h) => {
    h.textContent = `${scopeTitle(h.dataset.scope)} · ⭐ ${scopeStars(h.dataset.scope)} / ${scopeMax(h.dataset.scope)}`;
  });
  document.querySelectorAll('.shop-item').forEach((card) => {
    const it = ITEM_BY_ID[card.dataset.item];
    const btn = card.querySelector('.buy-btn');
    const owned = G.owned.includes(it.id);
    const worn = G.worn.includes(it.id);
    const open = itemUnlocked(it);

    card.classList.toggle('owned', owned);
    card.classList.toggle('equipped', worn);
    card.classList.toggle('sealed', !owned && !open);
    btn.classList.remove('locked', 'wear', 'sealed');
    card.querySelector('.shop-need').textContent =
      !owned && !open ? `Відкриється: ⭐ ${it.need} у цьому розділі` : '';

    if (!owned) {
      if (!open) {
        btn.textContent = `🔒 ${it.price} ${cur.icon}`;
        btn.classList.add('sealed');
      } else {
        btn.textContent = `${cur.icon} ${it.price}`;
        if (walletBalance(shopWalletId) < it.price) btn.classList.add('locked');
      }
    } else if (worn) {
      btn.textContent = 'Зняти';
    } else {
      btn.textContent = 'Одягнути';
      btn.classList.add('wear');
    }
  });
}

function onShopClick(card) {
  const it = ITEM_BY_ID[card.dataset.item];
  const item = it.id;
  const btn = card.querySelector('.buy-btn');
  const wid = itemWallet(it) === ROOT_ID ? shopWalletId : itemWallet(it);
  const cur = currencyOf(wid);
  const shake = () => { btn.classList.remove('hint'); void btn.offsetWidth; btn.classList.add('hint'); };

  if (!G.owned.includes(item)) {
    if (!itemUnlocked(it)) {
      say(VOICE.shopLocked(it.need - scopeStars(it.scope), NODES[it.scope] ? NODES[it.scope].title : 'розділі'));
      SFX.soft(); shake();
      return;
    }
    if (walletBalance(wid) < it.price) {
      say(VOICE.shopPoor(it.price - walletBalance(wid), cur.icon));
      SFX.soft(); shake();
      return;
    }
    spendReward(wid, it.price);
    G.owned.push(item);
    wear(item);
    SFX.buy();
    say(it.line || lineOf(VOICE.rewear));
    celebrate(btn, true);
    Hooks.emit('item:bought', { id: item, wallet: wid });
    checkAchievements();
  } else if (G.worn.includes(item)) {
    G.worn = G.worn.filter((k) => k !== item);
    SFX.click();
    say(lineOf(VOICE.unwear));
  } else {
    wear(item);
    SFX.click();
    say(it.line || lineOf(VOICE.rewear));
  }

  applyWorn();
  updateStarsUI(false);
  renderShop();
  saveState();
}

function initShop() {
  buildShop();
  applyWorn();
  $('btn-shop').addEventListener('click', () => {
    SFX.click();
    shopWalletId = null;
    buildShop();
    renderShop();
    openModal('modal-shop');
    say(lineOf(VOICE.shopIn));
  });
}

/* ==========================================================
   ПОДІЇ ТА ЗАПУСК
   ========================================================== */
function bindEvents() {
  initNav();

  $('btn-subs-back').addEventListener('click', () => {
    SFX.click();
    G.level = '';
    showScreen('map');
    say(lineOf(VOICE.mapBack));
  });

  $('btn-back').addEventListener('click', () => {
    SFX.click();
    leaveGame();
    renderSubs();
    showScreen('subs');
    say(lineOf(VOICE.subsBack));
  });

  $('btn-win-bonus').addEventListener('click', () => { SFX.click(); startBonus(); });

  $('btn-win-next').addEventListener('click', () => {
    SFX.click();
    closeModal('modal-win');
    startSub(G.level, G.sub + 1);
  });

  $('btn-win-map').addEventListener('click', () => {
    SFX.click();
    closeModal('modal-win');
    renderSubs();
    showScreen('subs');
    say(lineOf(VOICE.subsBack));
  });

  $('btn-win-again').addEventListener('click', () => {
    SFX.click();
    closeModal('modal-win');
    startSub(G.level, G.sub);
  });

  $('bonus-next').addEventListener('click', () => { SFX.click(); Bonus.close(false); });
  $('bonus-skip').addEventListener('click', () => { SFX.click(); Bonus.close(true); });
  $('bonus-more').addEventListener('click', () => Bonus.onMore());

  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m && (m.id === 'modal-shop' || m.id === 'modal-status')) closeModal(m.id);
    });
    m.querySelectorAll('[data-close]').forEach((b) => {
      b.addEventListener('click', () => closeModal(m.id));
    });
  });

  $('btn-sound').addEventListener('click', () => {
    G.soundOn = !G.soundOn;
    $('btn-sound').setAttribute('aria-pressed', String(G.soundOn));
    $('btn-sound').textContent = G.soundOn ? '🔊' : '🔇';
    if (G.soundOn) SFX.click();
    saveState();
  });

  let taps = 0;
  $('mascot-btn').addEventListener('click', () => {
    SFX.click();
    taps++;
    if (taps % 7 === 0) say(lineOf(VOICE.owlTapMany));
    else if ($('screen-game').classList.contains('active') && taps % 2 === 0) say(lineOf(courseLines(G.level, 'tips', VOICE.levelTips)));
    else say(lineOf(VOICE.owlTap));
    celebrate(null, false);
  });
  $('btn-hint').addEventListener('click', askHint);
}

function init() {
  finalizeRegistry();
  loadState();
  refreshTermUnlocks();
  initHeroes();
  /* поточний помічник вантажиться до першого малювання (кілька КБ); решта — коли їх оберуть */
  const cur = CHARACTER_BY_ID[G.character] || CHARACTERS[0];
  ensureCharacter(cur.id).catch((e) => console.warn(e.message)).then(() => { cur.loaded = cur.loaded || 'failed'; boot(); });
}

function boot() {
  refreshCharacter(false);
  bindEvents();
  initShop();
  initProgressUI();
  initTheme();
  initDropdowns();
  initHome();
  initAttention();
  initSocial();                 // друзі, гравці, «Успіхи», запрошення — модуль social, вантажиться при першому відкритті (core/lazy.js)
  showScreen('home');
  $('btn-sound').setAttribute('aria-pressed', String(G.soundOn));
  $('btn-sound').textContent = G.soundOn ? '🔊' : '🔇';
}

init();
