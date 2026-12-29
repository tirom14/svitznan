'use strict';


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
function registerCourse(def) {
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
  if (!def || !ID_PATTERN.test(def.id || '') || CHARACTER_BY_ID[def.id]) { console.error('registerCharacter: поганий або повторний id', def && def.id); return; }
  const ch = Object.assign({ icon: '🙂', slotTransforms: {}, voice: {}, stages: [{ at: 0, id: 'base', title: def.name ? def.name.nom : def.id, scale: 1 }], bands: null }, def);
  ch.stages.sort((a, b) => a.at - b.at);
  CHARACTERS.push(ch);
  CHARACTERS.sort((a, b) => (a.order || 99) - (b.order || 99));      // порядок у виборі помічника
  CHARACTER_BY_ID[ch.id] = ch;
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

/* Англійська 1 клас — Тварини (банк запитань: див. src/templates/qbank_template.js) */
registerQuestionBank({
  id: 'english1-animals', grade: 1, subject: 'english', order: 1,
  title: 'Тварини', icon: '🐱', color: 'teal', desc: 'Слова про тварин',
  intro: ['Hello! Сьогодні вчимо слова про тварин.'],
  tips: ['Слова легко вивчити, якщо їх повторювати.'],
  bank: `
@group animals
Як англійською: 🐱? | cat | * | Муркоче | 1 | 🐱
Як англійською: 🐶? | dog | * | Гавкає | 1 | 🐶
Як англійською: 🐟? | fish | * | Живе у воді | 1 | 🐟
Як англійською: 🐦? | bird | * | Вміє літати | 1 | 🐦
Як англійською: 🐸? | frog | * | Квакає | 1 | 🐸
Як англійською: 🐭? | mouse | * | Маленька, боїться кота | 1 | 🐭
Як англійською: 🐴? | horse | * | Скаче галопом | 2 | 🐴
Як англійською: 🐮? | cow | * | Дає молоко | 2 | 🐮
Як англійською: 🐷? | pig | * | Рохкає | 2 | 🐷
Як англійською: 🐰? | rabbit | * | Має довгі вуха | 2 | 🐰
Як англійською: 🐑? | sheep | * | З неї вовна | 2 | 🐑
Як англійською: 🦆? | duck | * | Кряче | 2 | 🦆
Як англійською: 🐔? | chicken | * | Несе яйця | 2 | 🐔
Як англійською: 🐢? | turtle | * | Має панцир | 2 | 🐢
Як англійською: 🐘? | elephant | * | З великим хоботом | 3 | 🐘
Як англійською: 🦁? | lion | * | Цар звірів | 3 | 🦁
Як англійською: 🐒? | monkey | * | Любить банани | 3 | 🐒
Як англійською: 🦒? | giraffe | * | Дуже довга шия | 3 | 🦒
Як англійською: 🐻? | bear | * | Любить мед | 3 | 🐻
Як англійською: 🐯? | tiger | * | Смугастий | 3 | 🐯
Як англійською: 🐍? | snake | * | Повзає і шипить | 3 | 🐍
Як англійською: 🦋? | butterfly | * | Має барвисті крильця | 3 | 🦋
Як англійською: 🐧? | penguin | * | Живе на льоду | 3 | 🐧
Як англійською: 🐬? | dolphin | * | Розумний, плаває в морі | 3 | 🐬
Як англійською: 🦉? | owl | * | Не спить уночі | 3 | 🦉
Як англійською: 🦊? | fox | * | Руда, хитра | 3 | 🦊
@group uaanimals
Що означає «cat»? | кіт | * | Муркоче | 1
Що означає «dog»? | собака | * | Гавкає | 1
Що означає «fish»? | риба | * | Живе у воді | 1
Що означає «bird»? | птах | * | Вміє літати | 1
Що означає «frog»? | жаба | * | Квакає | 1
Що означає «mouse»? | миша | * | Маленька, боїться кота | 1
Що означає «horse»? | кінь | * | Скаче галопом | 2
Що означає «cow»? | корова | * | Дає молоко | 2
Що означає «pig»? | свиня | * | Рохкає | 2
Що означає «rabbit»? | кролик | * | Має довгі вуха | 2
Що означає «sheep»? | вівця | * | З неї вовна | 2
Що означає «duck»? | качка | * | Кряче | 2
@group
Напиши англійською: кіт | cat |  | Починається на «c» | 3
Напиши англійською: собака | dog |  | Починається на «d» | 3
Напиши англійською: риба | fish |  | Починається на «f» | 3
Напиши англійською: свиня | pig |  | Починається на «p» | 3
Напиши англійською: качка | duck |  | Починається на «d» | 3
Напиши англійською: жаба | frog |  | Починається на «f» | 3
`
});

/* Англійська 1 клас — Числа 1–10 (банк запитань) */
registerQuestionBank({
  id: 'english1-numbers', grade: 1, subject: 'english', order: 2,
  title: 'Числа', icon: '🔢', color: 'orange', desc: 'Числа від 1 до 10',
  intro: ['One, two, three! Рахуємо англійською.'],
  tips: ['Рахуй на пальцях — так легше запам’ятати.'],
  bank: `
@group numwords
Як англійською: 1? | one | * | Порахуй на пальцях: 1 | 1 | 1
Як англійською: 2? | two | * | Порахуй на пальцях: 2 | 1 | 2
Як англійською: 3? | three | * | Порахуй на пальцях: 3 | 1 | 3
Як англійською: 4? | four | * | Порахуй на пальцях: 4 | 1 | 4
Як англійською: 5? | five | * | Порахуй на пальцях: 5 | 1 | 5
Як англійською: 6? | six | * | Порахуй на пальцях: 6 | 2 | 6
Як англійською: 7? | seven | * | Порахуй на пальцях: 7 | 2 | 7
Як англійською: 8? | eight | * | Порахуй на пальцях: 8 | 2 | 8
Як англійською: 9? | nine | * | Порахуй на пальцях: 9 | 2 | 9
Як англійською: 10? | ten | * | Порахуй на пальцях: 10 | 2 | 10
@group digits
Яке це число: «one»? | 1 | * | Порахуй на пальцях | 1
Яке це число: «two»? | 2 | * | Порахуй на пальцях | 1
Яке це число: «three»? | 3 | * | Порахуй на пальцях | 1
Яке це число: «four»? | 4 | * | Порахуй на пальцях | 1
Яке це число: «five»? | 5 | * | Порахуй на пальцях | 1
Яке це число: «six»? | 6 | * | Порахуй на пальцях | 2
Яке це число: «seven»? | 7 | * | Порахуй на пальцях | 2
Яке це число: «eight»? | 8 | * | Порахуй на пальцях | 2
Яке це число: «nine»? | 9 | * | Порахуй на пальцях | 2
Яке це число: «ten»? | 10 | * | Порахуй на пальцях | 2
@group
Напиши англійською число 4 | four |  | Починається на «f» | 3
Напиши англійською число 5 | five |  | Починається на «f» | 3
Напиши англійською число 6 | six |  | Починається на «s» | 3
Напиши англійською число 7 | seven |  | Починається на «s» | 3
Напиши англійською число 8 | eight |  | Починається на «e» | 3
Напиши англійською число 10 | ten |  | Починається на «t» | 3
Напиши англійською число 1 | one |  | Починається на «o» | 3
Напиши англійською число 2 | two |  | Починається на «t» | 3
Напиши англійською число 3 | three |  | Починається на «t» | 3
Напиши англійською число 9 | nine |  | Починається на «n» | 3
`
});

/* ==========================================================
   РІВЕНЬ 4 — «Геометричний замок»
   ========================================================== */
const PALETTES = [
  ['#ff8a65', '#d84315'], ['#64b5f6', '#1565c0'], ['#81c784', '#2e7d32'],
  ['#ffd54f', '#f9a825'], ['#ba68c8', '#7b1fa2'], ['#4dd0e1', '#00838f']
];
/* Постійні кольори для сцен із підрахунком */
const TYPE_COLOR = { triangle: 0, square: 1, rectangle: 2, circle: 3 };

function flatInner(key, o) {
  o = o || {};
  const col = PALETTES[o.col === undefined ? TYPE_COLOR[key] : o.col];
  const st = `fill="${col[0]}" stroke="${col[1]}" stroke-width="4" stroke-linejoin="round"`;
  let body;
  if (key === 'triangle') body = o.right
    ? `<polygon points="14,84 14,16 86,84" ${st}/>`
    : `<polygon points="50,12 90,86 10,86" ${st}/>`;
  else if (key === 'square') body = (o.rot === 45)
    ? `<rect x="26" y="26" width="48" height="48" rx="3" ${st}/>`
    : `<rect x="18" y="18" width="64" height="64" rx="3" ${st}/>`;
  else if (key === 'rectangle') body = `<rect x="6" y="28" width="88" height="44" rx="3" ${st}/>`;
  else body = `<circle cx="50" cy="50" r="38" ${st}/>`;
  const rot = o.rot || 0;
  return rot ? `<g transform="rotate(${rot} 50 50)">${body}</g>` : body;
}

const SOLID_DRAW = {
  cube: '<polygon points="50,8 90,28 50,48 10,28" fill="#90caf9" stroke="#1565c0" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="10,28 50,48 50,92 10,72" fill="#42a5f5" stroke="#1565c0" stroke-width="3" stroke-linejoin="round"/>' +
        '<polygon points="90,28 50,48 50,92 90,72" fill="#1e88e5" stroke="#1565c0" stroke-width="3" stroke-linejoin="round"/>',
  sphere: '<circle cx="50" cy="50" r="38" fill="#ef5350" stroke="#c62828" stroke-width="3"/>' +
          '<ellipse cx="37" cy="34" rx="10" ry="7" fill="#fff" opacity=".55" transform="rotate(-30 37 34)"/>',
  cylinder: '<path d="M18 26 V74 A32 12 0 0 0 82 74 V26 Z" fill="#ba68c8" stroke="#7b1fa2" stroke-width="3" stroke-linejoin="round"/>' +
            '<ellipse cx="50" cy="26" rx="32" ry="12" fill="#e1bee7" stroke="#7b1fa2" stroke-width="3"/>'
};

const SHAPES = {
  triangle:  { name: 'трикутник',   gen: 'трикутника',   hint: 'У нього 3 кути і 3 сторони.',    emoji: '🔺', flat: true,  sides: 3, corners: 3 },
  square:    { name: 'квадрат',     gen: 'квадрата',     hint: 'Усі 4 сторони однакові.',         emoji: '🟦', flat: true,  sides: 4, corners: 4 },
  rectangle: { name: 'прямокутник', gen: 'прямокутника', hint: 'Є 4 кути. Дві сторони довші.',    emoji: '🚪', flat: true,  sides: 4, corners: 4 },
  circle:    { name: 'круг',        gen: 'круга',        hint: 'Він круглий. Кутів немає.',       emoji: '🔵', flat: true,  sides: 0, corners: 0 },
  cube:      { name: 'куб',         gen: 'куба',         hint: 'Як кубик. Усі грані — квадрати.', emoji: '🎲', flat: false },
  sphere:    { name: 'куля',        gen: 'кулі',         hint: 'Круглий, як м’яч.',               emoji: '⚽', flat: false },
  cylinder:  { name: 'циліндр',     gen: 'циліндра',     hint: 'Схожий на банку.',                emoji: '🥫', flat: false }
};
const FLAT = ['triangle', 'square', 'rectangle', 'circle'];
const SOLID = ['cube', 'sphere', 'cylinder'];

/* Випадкове «обличчя» фігури: поворот, колір, вид */
function look(key, c) {
  const o = { col: rnd(0, PALETTES.length - 1) };
  if (key === 'triangle') { if (Math.random() < 0.5) o.rot = 180; if (c && c.t > 0.3 && Math.random() < 0.3) { o.right = true; o.rot = pick([0, 90, 180, 270]); } }
  if (key === 'rectangle' && Math.random() < 0.4) o.rot = 90;
  if (key === 'square' && c && c.t > 0.5 && Math.random() < 0.35) o.rot = 45;
  return o;
}
const lookKey = (o) => `${o.col}${o.rot || 0}${o.right ? 'r' : ''}`;

const HUES = [0, 50, 100, 160, 220, 280];
function svgOf(key, o, cls) {
  const flat = SHAPES[key].flat;
  const inner = flat ? flatInner(key, o) : SOLID_DRAW[key];
  const st = !flat && o && o.hue ? ` style="filter:hue-rotate(${o.hue}deg)"` : '';
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"${st}>${inner}</svg>`;
}
const nameOptions = (keys) => shuffle(keys).map((k) => ({ label: SHAPES[k].name, value: k }));
const bigEmoji = (e) => `<span class="item big">${e}</span>`;

function cIdentFlat(c) {
  const key = pick(FLAT), o = look(key, c);
  return {
    key: `if_${key}_${lookKey(o)}`,
    text: 'Яка це фігура?',
    visual: svgOf(key, o, 'shape'),
    options: nameOptions(FLAT),
    correct: key,
    hintText: SHAPES[key].hint,
    hintVisual: bigEmoji(SHAPES[key].emoji)
  };
}

function cIdentSolid(c) {
  const key = pick(SOLID), hue = pick(HUES);
  return {
    key: `is_${key}_${hue}`,
    text: 'Яка це фігура?',
    visual: svgOf(key, { hue }, 'shape'),
    options: nameOptions(SOLID),
    correct: key,
    hintText: SHAPES[key].hint,
    hintVisual: bigEmoji(SHAPES[key].emoji)
  };
}

function cFind(c) {
  const solid = c.t > 0.3 && Math.random() < 0.35;
  const pool = solid ? SOLID : FLAT;
  const target = pick(pool);
  const opts = shuffle(pool).map((k) => {
    const o = solid ? {} : look(k, c);
    return { html: svgOf(k, o, 'ans-svg'), value: k };
  });
  return {
    key: `fd_${target}_${solid ? 's' : 'f'}_${opts.map((x) => x.value[0]).join('')}`,
    text: `Знайди: ${SHAPES[target].name}.`,
    visual: '',
    options: opts,
    correct: target,
    hintText: SHAPES[target].hint,
    hintVisual: bigEmoji(SHAPES[target].emoji)
  };
}

function cSides(c) {
  const key = pick(FLAT), what = pick(['sides', 'corners']);
  const ans = SHAPES[key][what];
  const o = look(key, c);
  return {
    key: `sc_${key}_${what}_${lookKey(o)}`,
    text: what === 'sides' ? `Скільки сторін у ${SHAPES[key].gen}?` : `Скільки кутів у ${SHAPES[key].gen}?`,
    visual: svgOf(key, o, 'shape'),
    options: [0, 3, 4, 5].map((v) => ({ label: String(v), value: String(v) })),
    correct: String(ans),
    hintText: ans === 0 ? 'У круглої фігури немає кутів.' : 'Показуй пальчиком і рахуй.',
    hintVisual: bigEmoji(SHAPES[key].emoji)
  };
}

/* Предмети, схожі на фігури */
const OBJECTS = [
  ['🕐', 'годинник', 'circle'], ['🍪', 'печиво', 'circle'], ['🌕', 'місяць', 'circle'], ['🎯', 'мішень', 'circle'],
  ['⚠️', 'знак', 'triangle'], ['⛺', 'намет', 'triangle'], ['🍕', 'шматок піци', 'triangle'], ['🎄', 'ялинка', 'triangle'],
  ['🚪', 'двері', 'rectangle'], ['📱', 'телефон', 'rectangle'], ['📺', 'телевізор', 'rectangle'], ['🍫', 'шоколадка', 'rectangle'], ['🧱', 'цегла', 'rectangle'],
  ['🧇', 'вафля', 'square'], ['🪟', 'вікно', 'square'],
  ['🎲', 'кубик', 'cube'], ['🧊', 'крижинка', 'cube'], ['📦', 'коробка', 'cube'], ['🎁', 'подарунок', 'cube'],
  ['⚽', 'м’яч', 'sphere'], ['🍊', 'апельсин', 'sphere'], ['🌍', 'Земля', 'sphere'], ['🎈', 'кулька', 'sphere'], ['🏀', 'баскетбол', 'sphere'],
  ['🥫', 'консерва', 'cylinder'], ['🥁', 'барабан', 'cylinder'], ['🛢️', 'бочка', 'cylinder'], ['🔋', 'батарейка', 'cylinder']
];

function cObject(c) {
  const [e, name, key] = pick(OBJECTS);
  let opts;
  if (c.t < 0.55) opts = SHAPES[key].flat ? FLAT : SOLID;
  else opts = [key].concat(shuffle(FLAT.concat(SOLID).filter((k) => k !== key)).slice(0, 3));
  return {
    key: `ob_${e}`,
    text: 'На яку фігуру схожий предмет?',
    visual: `<div class="obj">${bigEmoji(e)}<small>${name}</small></div>`,
    options: nameOptions(opts),
    correct: key,
    hintText: SHAPES[key].hint,
    hintVisual: svgOf(key, {}, 'shape')
  };
}

function cFlatSolid(c) {
  const wantSolid = Math.random() < 0.5;
  const right = pick(wantSolid ? SOLID : FLAT);
  const wrongPool = wantSolid ? FLAT : SOLID;
  const others = shuffle(wrongPool).slice(0, 3);
  const keys = shuffle([right].concat(others));
  const o = {};
  keys.forEach((k) => { o[k] = SHAPES[k].flat ? look(k, c) : {}; });
  return {
    key: `fs_${wantSolid ? 's' : 'f'}_${keys.join('')}`,
    text: wantSolid ? 'Яка фігура об’ємна?' : 'Яка фігура плоска?',
    visual: '',
    options: keys.map((k) => ({ html: svgOf(k, o[k], 'ans-svg'), value: k })),
    correct: right,
    hintText: wantSolid ? 'Об’ємну можна узяти в руки.' : 'Плоска — як малюнок на папері.',
    hintVisual: bigEmoji(wantSolid ? '🎲' : '📄')
  };
}

function cOdd(c) {
  const solid = c.t > 0.6 && Math.random() < 0.3;
  const pool = solid ? SOLID : FLAT;
  const a = pick(pool);
  const b = pick(pool.filter((k) => k !== a));
  const pos = rnd(0, 3);
  const opts = [], looks = [];
  for (let i = 0; i < 4; i++) {
    const k = i === pos ? b : a;
    const o = solid ? { hue: pick(HUES) } : look(k, c);
    looks.push(solid ? o.hue : lookKey(o));
    opts.push({ html: svgOf(k, o, 'ans-svg'), value: String(i) });
  }
  return {
    key: `od_${a}_${b}_${pos}_${looks.join('-')}`,
    text: 'Яка фігура зайва?',
    visual: '',
    options: opts,
    correct: String(pos),
    hintText: 'Знайди ту, що не схожа на інші.',
    hintVisual: ''
  };
}

/* ----- сцени з підрахунком ----- */
function sceneField(items, numbered) {
  let s = '<svg class="field" viewBox="0 0 340 140" role="img" aria-label="Малюнок з фігурами">';
  let n = 0;
  items.forEach((it) => {
    const inner = SHAPES[it.key].flat ? flatInner(it.key, { col: TYPE_COLOR[it.key], rot: it.rot }) : '';
    s += `<g transform="translate(${it.x} ${it.y}) scale(.5)">${inner}</g>`;
    if (numbered && it.mark) { n++; s += `<text x="${it.x + 25}" y="${it.y + 33}" text-anchor="middle" font-size="22" font-weight="800" fill="#24304a">${n}</text>`; }
  });
  return s + '</svg>';
}

function layout(list) {
  const cols = 6, cw = 56, ch = 66;
  const slots = shuffle(Array.from({ length: cols * 2 }, (_, i) => i)).slice(0, list.length);
  return list.map((key, i) => {
    const s = slots[i];
    return { key, x: (s % cols) * cw + 4 + rnd(-2, 2), y: Math.floor(s / cols) * ch + 4 + rnd(-2, 2), rot: key === 'triangle' && Math.random() < 0.4 ? 180 : 0 };
  });
}

function cCount(c) {
  const target = pick(FLAT);
  const n = clamp(rnd(2, 3 + Math.floor(c.t * 5)), 2, 7);
  const others = rnd(2, 4);
  const list = [];
  for (let i = 0; i < n; i++) list.push(target);
  for (let i = 0; i < others; i++) list.push(pick(FLAT.filter((k) => k !== target)));
  const field = layout(shuffle(list));
  const marked = field.map((it) => Object.assign({}, it, { mark: it.key === target }));
  return {
    key: `ct_${target}_${n}_${field.map((f) => f.x + '.' + f.y).join('')}`,
    text: `Скільки тут: ${SHAPES[target].name === 'круг' ? 'кругів' : SHAPES[target].name === 'трикутник' ? 'трикутників' : SHAPES[target].name === 'квадрат' ? 'квадратів' : 'прямокутників'}?`,
    visual: sceneField(field, false),
    options: numOptions(n, { lo: 1, hi: 9 }),
    correct: String(n),
    hintText: 'Рахуй по одному. Нумерація допоможе.',
    hintVisual: sceneField(marked, true),
    hintReplace: true
  };
}

/* Потяг: вагони — прямокутники, колеса — кола. Будиночки: квадрат + трикутник */
function trainSVG(n) {
  const w = 62, W = 20 + n * (w + 8);
  let s = `<svg class="field" viewBox="0 0 ${Math.max(W, 200)} 110" role="img" aria-label="Потяг">`;
  for (let i = 0; i < n; i++) {
    const x = 10 + i * (w + 8);
    s += `<rect x="${x}" y="20" width="${w}" height="46" rx="4" fill="#81c784" stroke="#2e7d32" stroke-width="3"/>`;
    s += `<rect x="${x + 10}" y="30" width="16" height="14" fill="#e3f2fd" stroke="#1565c0" stroke-width="2"/>`;
    s += `<circle cx="${x + 16}" cy="80" r="11" fill="#ffd54f" stroke="#f9a825" stroke-width="3"/>`;
    s += `<circle cx="${x + w - 16}" cy="80" r="11" fill="#ffd54f" stroke="#f9a825" stroke-width="3"/>`;
    if (i < n - 1) s += `<line x1="${x + w}" y1="56" x2="${x + w + 8}" y2="56" stroke="#546e7a" stroke-width="4"/>`;
  }
  return s + '</svg>';
}

function housesSVG(n) {
  const w = 54, W = 20 + n * (w + 12);
  let s = `<svg class="field" viewBox="0 0 ${Math.max(W, 200)} 110" role="img" aria-label="Будиночки">`;
  for (let i = 0; i < n; i++) {
    const x = 10 + i * (w + 12);
    s += `<rect x="${x}" y="52" width="${w}" height="48" fill="#64b5f6" stroke="#1565c0" stroke-width="3"/>`;
    s += `<polygon points="${x - 4},52 ${x + w / 2},12 ${x + w + 4},52" fill="#ff8a65" stroke="#d84315" stroke-width="3" stroke-linejoin="round"/>`;
    s += `<rect x="${x + w / 2 - 8}" y="70" width="16" height="30" fill="#ffd54f" stroke="#f9a825" stroke-width="2"/>`;
  }
  return s + '</svg>';
}

function cScene(c) {
  const kind = pick(['train', 'houses']);
  const n = rnd(2, 3 + Math.min(3, Math.floor(c.t * 4)));
  if (kind === 'train') {
    const wheels = Math.random() < 0.5;
    const ans = wheels ? n * 2 : n;
    return {
      key: `tr_${n}_${wheels ? 'w' : 'v'}`,
      text: wheels ? 'Скільки кругів-коліс у потяга?' : 'Скільки вагонів-прямокутників?',
      visual: trainSVG(n),
      options: numOptions(ans, { lo: 1, hi: 14 }),
      correct: String(ans),
      hintText: wheels ? 'У кожного вагона 2 колеса.' : 'Рахуй вагони по одному.',
      hintVisual: ''
    };
  }
  const roofs = Math.random() < 0.5;
  return {
    key: `hs_${n}_${roofs ? 'r' : 'q'}`,
    text: roofs ? 'Скільки дахів-трикутників?' : 'Скільки стін-квадратів?',
    visual: housesSVG(n),
    options: numOptions(n, { lo: 1, hi: 9 }),
    correct: String(n),
    hintText: 'Рахуй будиночки по одному.',
    hintVisual: ''
  };
}

/* Продовж ряд */
function cPattern(c) {
  const pool = shuffle(FLAT);
  const A = pool[0], B = pool[1], C = pool[2];
  const kinds = [['AB', [A, B, A, B, A], B]];
  if (c.t >= 0.6) kinds.push(['AAB', [A, A, B, A, A], B]);
  if (c.t >= 0.75) kinds.push(['ABC', [A, B, C, A, B], C]);
  const [name, seq, ans] = pick(kinds);
  const cell = (k) => svgOf(k, { col: TYPE_COLOR[k] }, 'ans-svg');
  const opts = shuffle([ans].concat(FLAT.filter((k) => k !== ans)).slice(0, 3));
  if (!opts.includes(ans)) opts[0] = ans;
  return {
    key: `pt_${name}_${seq.join('')}`,
    text: 'Яка фігура наступна?',
    visual: seq.map(cell).join('') + qMark,
    options: shuffle(opts).map((k) => ({ html: svgOf(k, { col: TYPE_COLOR[k] }, 'ans-svg'), value: k })),
    correct: ans,
    hintText: 'Знайди, що повторюється.',
    hintVisual: ''
  };
}

function castleTask(t) {
  const c = { t };
  const fn = weighted([
    [t < 0.45 ? 4 * (1 - t * 1.6) + 0.3 : 0.8, cIdentFlat],
    [t < 0.12 ? 0 : (t < 0.6 ? 3 : 1.5), cIdentSolid],
    [t < 0.02 ? 0 : (t < 0.55 ? 2 : 1), cFind],
    [t < 0.20 ? 0 : 1.2, cSides],
    [t < 0.07 ? 0 : 2.6, cObject],
    [t < 0.25 ? 0 : 1.8, cFlatSolid],
    [t < 0.38 ? 0 : 2, cOdd],
    [t < 0.32 ? 0 : (t < 0.6 ? 2 : 2.8), cCount],
    [t < 0.50 ? 0 : 2.2, cPattern],
    [t < 0.55 ? 0 : 2.4, cScene]
  ]);
  return fn(c);
}



/* ---------- Реєстрація розділу ---------- */
registerCourse({
  id: 'math1-castle', grade: 1, subject: 'math', order: 4,
  title: 'Геометричний замок', icon: '🏰', color: 'purple', desc: 'Фігури і форми',
  intro: ['Круг — він і в Африці круг.', 'У замку все гарне, а найбільше кути.', 'Фігури! Скажи ж, цікаво?'],
  tips: ['У квадрата сторони однакові. Бо він справедливий.', 'Куля котиться. Куб — ні. Тому й куб.', 'Трикутник має три кути. Це не секрет.'],
  task: castleTask,
  items: [
    { id: 'hat', slot: 'head', icon: '🎉', name: 'Капелюшок',        price: 5,   need: 0,  line: 'Свято! Невідомо чиє, але свято.' },
    { id: 'jester', slot: 'head', icon: '🤡', name: 'Ковпак блазня',    price: 22,  need: 8,  line: 'Дзень-дзелень! Королю — гарного дня.' },
    { id: 'crown', slot: 'head', icon: '👑', name: 'Корона',           price: 40,  need: 15, line: 'Ваша Совість… тобто Високість!' },
    { id: 'helmet', slot: 'head', icon: '🛡️', name: 'Лицарський шолом', price: 55,  need: 22, line: 'Ніхто не страшний, коли ти в шоломі.' },
    { id: 'wizard', slot: 'head', icon: '🧙', name: 'Чарівний капелюх', price: 85,  need: 38, line: 'Абракадабра! Дві цукерки — і п’ять.' },
    { id: 'bigcrown', slot: 'head', icon: '🏆', name: 'Велика корона',    price: 120, need: 52, line: 'Тепер я королева лісу, замку й кухні.' }
  ]
});

/* ==========================================================
   РІВЕНЬ 1 — «Числовий ліс»
   Підрівні 1–7: усе в межах 10 (суми дедалі більші).
   Підрівні 8–11: числа до 20 без переходу через десяток.
   Підрівні 12–20: поступово з переходом через десяток,
   десятки до 100, лічба по 2 і по 5.
   ========================================================== */
const crossAdd = (a, b) => a % 10 !== 0 && (a % 10) + b > 10;
const crossSub = (a, b) => a > 10 && a < 20 && b > a % 10;

function fcfg(t) {
  let max;
  if (t < 0.35) max = 4 + Math.floor(t / 0.35 * 7);
  else if (t < 0.65) max = 10 + Math.floor((t - 0.35) / 0.30 * 11);
  else max = 20;
  max = clamp(max, 4, 20);
  const crossP = t < 0.55 ? 0 : clamp((t - 0.55) / 0.35, 0, 1) * 0.75;
  return { t, max, crossP };
}

function addPair(c, wantCross) {
  let a, b, g = 0;
  do {
    a = rnd(1, c.max - 1);
    b = rnd(1, Math.min(9, c.max - a));
    g++;
  } while (g < 80 && crossAdd(a, b) !== wantCross);
  return [a, b];
}

function subPair(c, wantCross) {
  let a, b, g = 0;
  do {
    a = rnd(2, Math.min(c.max, 19));
    b = rnd(1, Math.min(9, a - 1));
    g++;
  } while (g < 80 && crossSub(a, b) !== wantCross);
  return [a, b];
}

function fAdd(c) {
  const [a, b] = addPair(c, Math.random() < c.crossP);
  const e = pick(FRUITS);
  let hintText;
  if (crossAdd(a, b)) hintText = `${a} і ${10 - a} — це 10. Додай ще ${b - (10 - a)}.`;
  else if (a > 10) hintText = 'Десяток лишається. Додай одиниці.';
  else hintText = 'Порахуй усі предмети разом.';
  return {
    key: `+${a}_${b}`,
    text: `Скільки буде ${a} + ${b}?`,
    visual: '',
    options: numOptions(a + b, { lo: 0, hi: c.max }),
    correct: String(a + b),
    hintText,
    hintVisual: group(a, e) + op('+') + group(b, e)
  };
}

function fSub(c) {
  const [a, b] = subPair(c, Math.random() < c.crossP);
  const e = pick(FRUITS);
  let hintText;
  if (crossSub(a, b)) { const x = a - 10; hintText = `${a} − ${x} = 10. Ще мінус ${b - x}.`; }
  else if (a > 10) hintText = 'Забери одиниці. Десяток не чіпай.';
  else hintText = 'Закреслені забрали. Порахуй решту.';
  return {
    key: `-${a}_${b}`,
    text: `Скільки буде ${a} − ${b}?`,
    visual: '',
    options: numOptions(a - b, { lo: 0, hi: c.max }),
    correct: String(a - b),
    hintText,
    hintVisual: group(a, e, b)
  };
}

/* Сусіди числа: після, перед, між */
function fNext(c) {
  const max = Math.max(c.max, 5);
  const kind = pick(['after', 'before', 'between']);
  let ans, text;
  if (kind === 'after') { const n = rnd(1, max - 1); ans = n + 1; text = `Яке число після ${n}?`; }
  else if (kind === 'before') { const n = rnd(2, max); ans = n - 1; text = `Яке число перед ${n}?`; }
  else { const n = rnd(1, max - 2); ans = n + 1; text = `Яке число між ${n} і ${n + 2}?`; }
  const vals = [];
  for (let v = ans - 2; v <= ans + 2; v++) if (v >= 0) vals.push(v);
  return {
    key: `nx_${kind}_${ans}`,
    text,
    visual: '',
    options: numOptions(ans, { lo: 0, hi: max }),
    correct: String(ans),
    hintText: 'Дивись на числовий рядок.',
    hintVisual: numline(vals, ans)
  };
}

/* Склад числа: 7 — це 3 і скільки? */
function fDecomp(c) {
  const e = pick(FRUITS);
  let n, a;
  if (c.t >= 0.4 && c.max >= 11 && Math.random() < 0.45) { n = rnd(11, Math.min(19, c.max)); a = 10; }
  else { n = rnd(3, Math.min(10, c.max)); a = rnd(1, n - 1); }
  const ans = n - a;
  return {
    key: `dc_${n}_${a}`,
    text: `${n} — це ${a} і скільки?`,
    visual: '',
    options: numOptions(ans, { lo: 0, hi: Math.max(n, 6) }),
    correct: String(ans),
    hintText: `Закреслені — це ${a}. Порахуй решту.`,
    hintVisual: group(n, e, a)
  };
}

/* Пропущений доданок: 3 + ? = 8 */
function fMissAdd(c) {
  const [a, b] = addPair(c, Math.random() < c.crossP);
  const s = a + b, e = pick(FRUITS), swap = Math.random() < 0.5;
  const known = swap ? b : a, ans = swap ? a : b;
  return {
    key: `ma_${a}_${b}_${swap ? 1 : 0}`,
    text: 'Яке число пропущено?',
    visual: swap ? qMark + op(`+ ${b} = ${s}`) : op(`${a} +`) + qMark + op(`= ${s}`),
    options: numOptions(ans, { lo: 0, hi: c.max }),
    correct: String(ans),
    hintText: `Скільки додати, щоб стало ${s}?`,
    hintVisual: group(known, e) + op('→') + group(s, e)
  };
}

/* Пропущене віднімання: 8 − ? = 5  або  ? − 3 = 4 */
function fMissSub(c) {
  const [a, b] = subPair(c, Math.random() < c.crossP);
  const d = a - b, e = pick(FRUITS);
  if (c.t > 0.5 && Math.random() < 0.4) {
    return {
      key: `mm_${a}_${b}`,
      text: 'Яке число пропущено?',
      visual: qMark + op(`− ${b} = ${d}`),
      options: numOptions(a, { lo: 0, hi: c.max }),
      correct: String(a),
      hintText: `Додай ${b} до ${d}.`,
      hintVisual: group(d, e) + op('+') + group(b, e)
    };
  }
  return {
    key: `ms_${a}_${b}`,
    text: 'Яке число пропущено?',
    visual: op(`${a} −`) + qMark + op(`= ${d}`),
    options: numOptions(b, { lo: 0, hi: c.max }),
    correct: String(b),
    hintText: 'Порахуй закреслені.',
    hintVisual: group(a, e, b)
  };
}

/* Задачі з коротким сюжетом */
const NOUNS = [
  { one: 'яблуко', few: 'яблука', many: 'яблук', e: '🍎' },
  { one: 'груша', few: 'груші', many: 'груш', e: '🍐' },
  { one: 'цукерка', few: 'цукерки', many: 'цукерок', e: '🍬' },
  { one: 'кулька', few: 'кульки', many: 'кульок', e: '🎈' },
  { one: 'олівець', few: 'олівці', many: 'олівців', e: '✏️' },
  { one: 'квітка', few: 'квітки', many: 'квіток', e: '🌷' },
  { one: 'зірка', few: 'зірки', many: 'зірок', e: '⭐' },
  { one: 'рибка', few: 'рибки', many: 'рибок', e: '🐟' },
  { one: 'м’яч', few: 'м’ячі', many: 'м’ячів', e: '⚽' },
  { one: 'пташка', few: 'пташки', many: 'пташок', e: '🐦' }
];
const nn = (n, N) => `${n} ${plural(n, N.one, N.few, N.many)}`;

function fStory(c) {
  const N = pick(NOUNS);
  if (Math.random() < 0.5 || c.t < 0.12) {
    const [a, b] = addPair(c, Math.random() < c.crossP);
    const tpl = rnd(0, 2);
    const text = [
      `Було ${nn(a, N)}. Додали ${b}. Скільки стало?`,
      `У Сови ${nn(a, N)}, у Кота ${b}. Скільки разом?`,
      `На столі ${nn(a, N)}. Принесли ще ${b}. Скільки тепер?`
    ][tpl];
    return {
      key: `s+${a}_${b}_${tpl}`,
      text,
      visual: '',
      options: numOptions(a + b, { lo: 0, hi: c.max }),
      correct: String(a + b),
      hintText: 'Додай. Порахуй усе разом.',
      hintVisual: group(a, N.e) + op('+') + group(b, N.e)
    };
  }
  const [a, b] = subPair(c, Math.random() < c.crossP);
  const tpl = rnd(0, 2);
  const text = [
    `Було ${nn(a, N)}. Забрали ${b}. Скільки лишилось?`,
    `У Сови ${nn(a, N)}. Віддала ${b}. Скільки лишилось?`,
    `У коробці ${nn(a, N)}. Узяли ${b}. Скільки лишилось?`
  ][tpl];
  return {
    key: `s-${a}_${b}_${tpl}`,
    text,
    visual: '',
    options: numOptions(a - b, { lo: 0, hi: c.max }),
    correct: String(a - b),
    hintText: 'Забрали — закреслено. Порахуй решту.',
    hintVisual: group(a, N.e, b)
  };
}

/* «На 2 більше» / «на 3 менше» */
function fMore(c) {
  const more = Math.random() < 0.55;
  const b = rnd(1, Math.min(5, c.max - 1));
  const a = more ? rnd(1, c.max - b) : rnd(b + 1, c.max);
  const ans = more ? a + b : a - b;
  const vals = [];
  for (let v = Math.min(a, ans) - 1; v <= Math.max(a, ans) + 1; v++) if (v >= 0) vals.push(v);
  return {
    key: `mo${more ? '+' : '-'}${a}_${b}`,
    text: `Яке число на ${b} ${more ? 'більше' : 'менше'} за ${a}?`,
    visual: '',
    options: numOptions(ans, { lo: 0, hi: c.max }),
    correct: String(ans),
    hintText: `Лічи ${more ? 'вперед' : 'назад'} від ${a}.`,
    hintVisual: numline(vals, ans)
  };
}

/* Вираз із заданим результатом: 3 + 5 або 11 − 3 */
function exprWithResult(r, maxV) {
  const canAdd = r >= 2, canSub = r + 1 <= maxV;
  const useAdd = canAdd && (!canSub || Math.random() < 0.5);
  if (useAdd) { const a = rnd(1, r - 1); return { t: `${a} + ${r - a}`, v: r }; }
  const b = rnd(1, Math.min(9, maxV - r));
  return { t: `${r + b} − ${b}`, v: r };
}

/* «Який приклад дорівнює 8?» */
function fWhich(c) {
  const N = rnd(3, c.max);
  const maxV = Math.min(20, c.max + 2);
  const right = exprWithResult(N, maxV);
  const cands = shuffle([N - 2, N - 1, N + 1, N + 2]).filter((v) => v >= 1);
  const opts = [right];
  for (const r of cands) {
    if (opts.length >= 4) break;
    const x = exprWithResult(r, maxV);
    if (!opts.some((o) => o.t === x.t)) opts.push(x);
  }
  return {
    key: `wh${N}_${right.t}`,
    text: `Який приклад дорівнює ${N}?`,
    visual: '',
    options: shuffle(opts).map((o) => ({ label: o.t, value: o.t })),
    correct: right.t,
    hintText: 'Порахуй кожен приклад по черзі.',
    hintVisual: group(N, pick(FRUITS))
  };
}

/* Послідовності: лічба десятками, по 2, по 5 */
function seqTask(start, step, hole, text, hintText) {
  const seq = [0, 1, 2, 3].map((k) => start + k * step);
  const ans = seq[hole];
  const shown = seq.map((v, k) => (k === hole ? qMark : op(v))).join('');
  const abs = Math.abs(step);
  const pool = shuffle([ans + abs, ans - abs, ans + 1, ans - 1, ans + 2 * abs, ans - 2 * abs])
    .filter((v) => v >= 0 && v !== ans);
  const opts = [ans].concat(pool.slice(0, 3)).sort((a, b) => a - b)
    .map((v) => ({ label: String(v), value: String(v) }));
  return {
    key: `sq${start}_${step}_${hole}`,
    text,
    visual: shown,
    options: opts,
    correct: String(ans),
    hintText,
    hintVisual: op(step > 0 ? `+${abs} &nbsp; +${abs} &nbsp; +${abs}` : `−${abs} &nbsp; −${abs} &nbsp; −${abs}`)
  };
}

function fTens(c) {
  const t = c.t;
  const kind = weighted([
    [3, 'seq'],
    [t < 0.35 ? 0 : 2, 'count'],
    [t < 0.45 ? 0 : 2, 'plus'],
    [t < 0.5 ? 0 : 2.5, 'ones'],
    [t < 0.55 ? 0 : 2.5, 'add'],
    [t < 0.6 ? 0 : 2, 'sub']
  ]);
  if (kind === 'seq') {
    const down = Math.random() < 0.3;
    const start = down ? rnd(5, 9) * 10 : rnd(1, 7) * 10;
    return seqTask(start, down ? -10 : 10, rnd(1, 3), 'Лічимо десятками. Яке число пропущено?',
      down ? 'Щоразу мінус 10.' : 'Щоразу плюс 10.');
  }
  if (kind === 'count') {
    const k = rnd(1, 9);
    return {
      key: `tc${k}`,
      text: `Скільки десятків у ${k * 10}?`,
      visual: '',
      options: numOptions(k, { lo: 1, hi: 10 }),
      correct: String(k),
      hintText: 'У кожному блоці 10. Порахуй блоки.',
      hintVisual: bundles(k)
    };
  }
  if (kind === 'ones') {
    const d = rnd(1, 9), u = rnd(1, 9), n = d * 10 + u;
    const swapped = u * 10 + d;
    const set = new Set([n]);
    if (swapped !== n) set.add(swapped);
    shuffle([n + 1, n - 1, n + 10, n - 10]).forEach((v) => { if (set.size < 4 && v >= 10 && v <= 99) set.add(v); });
    return {
      key: `to${n}`,
      text: `${d} ${plural(d, 'десяток', 'десятки', 'десятків')} і ${u} ${plural(u, 'одиниця', 'одиниці', 'одиниць')}. Яке число?`,
      visual: '',
      options: [...set].sort((a, b) => a - b).map((v) => ({ label: String(v), value: String(v) })),
      correct: String(n),
      hintText: 'Спочатку десятки, потім одиниці.',
      hintVisual: bundles(d) + op('+') + group(u, '🔹')
    };
  }
  if (kind === 'plus') {
    const a = rnd(1, 9) * 10, u = rnd(1, 9);
    return {
      key: `tp${a}_${u}`,
      text: `Скільки буде ${a} + ${u}?`,
      visual: '',
      options: numOptions(a + u, { lo: 10, hi: 99 }),
      correct: String(a + u),
      hintText: 'Десятки лишаються. Додай одиниці.',
      hintVisual: bundles(a / 10) + op('+') + group(u, '🔹')
    };
  }
  if (kind === 'add') {
    const a = rnd(1, 8) * 10, b = rnd(1, (100 - a) / 10) * 10;
    return {
      key: `ta${a}_${b}`,
      text: `Скільки буде ${a} + ${b}?`,
      visual: '',
      options: numOptions(a + b, { lo: 10, hi: 100 }),
      correct: String(a + b),
      hintText: `Додай десятки: ${a / 10} + ${b / 10}.`,
      hintVisual: bundles(a / 10) + op('+') + bundles(b / 10)
    };
  }
  const a = rnd(2, 10) * 10, b = rnd(1, a / 10 - 1) * 10;
  return {
    key: `ts${a}_${b}`,
    text: `Скільки буде ${a} − ${b}?`,
    visual: '',
    options: numOptions(a - b, { lo: 0, hi: 100 }),
    correct: String(a - b),
    hintText: `Відніми десятки: ${a / 10} − ${b / 10}.`,
    hintVisual: bundles(a / 10, b / 10)
  };
}

function fSkip(c) {
  const five = c.t >= 0.6 && Math.random() < 0.45;
  if (five) {
    const start = rnd(1, 6) * 5;
    return seqTask(start, 5, rnd(1, 3), 'Лічимо по 5. Яке число пропущено?', 'Щоразу плюс 5.');
  }
  const start = pick([2, 4, 6, 1, 3, 5, 8]);
  return seqTask(start, 2, rnd(1, 3), 'Лічимо по 2. Яке число пропущено?', 'Щоразу плюс 2.');
}

function forestTask(t) {
  const c = fcfg(t);
  const fn = weighted([
    [4, fAdd],
    [t < 0.04 ? 0 : 4, fSub],
    [3 * clamp(1 - t * 2.2, 0, 1), fNext],
    [t < 0.38 ? 2.2 : 0.8, fDecomp],
    [t < 0.12 ? 0 : 2.4, fMissAdd],
    [t < 0.28 ? 0 : 1.6, fMissSub],
    [t < 0.10 ? 0 : 3, fStory],
    [t < 0.20 ? 0 : 1.4, fMore],
    [t < 0.25 ? 0 : 1.5, fWhich],
    [t < 0.32 ? 0 : clamp((t - 0.3) * 5, 0.5, 3), fTens],
    [t < 0.40 ? 0 : 1.2, fSkip]
  ]);
  return fn(c);
}



/* ---------- Реєстрація розділу ---------- */
registerCourse({
  id: 'math1-forest', grade: 1, subject: 'math', order: 1,
  title: 'Числовий ліс', icon: '🌳', color: 'green', desc: 'Додаємо і віднімаємо',
  intro: ['Рахуємо! Хто ж за нас порахує?', 'Горішки самі себе не порахують.', 'Ліс шумить, а ми лічимо.'],
  tips: ['Не вмієш — рахуй на пальцях. Пальці — то арифмометр.', 'Стрибай через десяток, як через калюжу.', 'Додавання: було трохи, стало більше.'],
  task: forestTask,
  items: [
    { id: 'leaf', slot: 'back', icon: '🍃', name: 'Листяні крильця',  price: 8,   need: 0,  line: 'Тепер я лісова. Майже фея.' },
    { id: 'satchel', slot: 'back', icon: '👜', name: 'Сумка з горішками', price: 20,  need: 8,  line: 'Горішки — на чорний день. День сьогодні світлий.' },
    { id: 'butterfly', slot: 'back', icon: '🦋', name: 'Крила-метелика',   price: 50,  need: 22, line: 'Я метелик! Правда, важкий.' },
    { id: 'fairy', slot: 'back', icon: '🧚', name: 'Чарівні крила',    price: 100, need: 42, line: 'Оце так розкіш. Прямо в казку!' }
  ]
});

/* ==========================================================
   РІВЕНЬ 2 — «Терези порівняння» (>, <, =)
   Числа до 10 → до 20 → до 50 → до 100, потім вирази.
   ========================================================== */
function sMax(t) {
  let m;
  if (t < 0.30) m = 4 + Math.floor(t / 0.30 * 7);
  else if (t < 0.55) m = 10 + Math.floor((t - 0.30) / 0.25 * 11);
  else if (t < 0.80) m = 20 + Math.floor((t - 0.55) / 0.25 * 30);
  else m = 50 + Math.floor((t - 0.80) / 0.20 * 50);
  return clamp(m, 4, 100);
}

const plain = (n) => ({ t: String(n), v: n, isExpr: false });

function badge(n) {
  return `<div class="group">${op(Math.floor(n / 10) + ' дес. ' + (n % 10) + ' од.')}</div>`;
}

function cmpTask(L, R, mode) {
  const vL = L.v, vR = R.v;
  const correct = vL > vR ? '>' : vL < vR ? '<' : '=';
  const e = pick(FRUITS);
  let hintText, hintVisual;
  if (mode === 'big') {
    hintText = 'Спершу порівняй десятки.';
    hintVisual = badge(vL) + qMark + badge(vR);
  } else if (mode === 'expr') {
    const parts = [L, R].filter((x) => x.isExpr).map((x) => `${x.t} = ${x.v}`);
    hintText = `${parts.join('. ')}. Тепер порівняй.`;
    hintVisual = group(vL, e) + qMark + group(vR, e);
  } else {
    hintText = 'Де більше предметів — те число більше.';
    hintVisual = group(vL, e) + qMark + group(vR, e);
  }
  return {
    key: `cmp_${L.t}?${R.t}`,
    text: 'Який знак поставити?',
    visual: op(L.t) + qMark + op(R.t),
    options: [{ label: '<', value: '<' }, { label: '=', value: '=' }, { label: '>', value: '>' }],
    correct,
    hintText,
    hintVisual
  };
}

function sCmp(c) {
  const eq = c.t < 0.04 ? 0.08 : 0.2;
  const lo = c.max > 20 ? 10 : 1;
  const a = rnd(lo, c.max);
  let b;
  const r = Math.random();
  if (r < eq) b = a;
  else if (c.max > 20 && r < 0.6) b = clamp(Math.floor(a / 10) * 10 + rnd(0, 9), lo, c.max);
  else b = rnd(lo, c.max);
  return cmpTask(plain(a), plain(b), c.max > 20 ? 'big' : 'small');
}

/* «Яке число більше / найбільше / менше / найменше?» */
function sPickMax(c) {
  const k = c.t < 0.25 ? 2 : 3;
  const mode = pick(['max', 'min']);
  const lo = c.max > 20 ? 10 : 1;
  const nums = new Set();
  let g = 0;
  while (nums.size < k && g++ < 80) nums.add(rnd(lo, c.max));
  const arr = [...nums];
  const ans = mode === 'max' ? Math.max(...arr) : Math.min(...arr);
  const text = k === 2
    ? (mode === 'max' ? 'Яке число більше?' : 'Яке число менше?')
    : (mode === 'max' ? 'Яке число найбільше?' : 'Яке число найменше?');
  const e = pick(FRUITS);
  const sorted = arr.slice().sort((x, y) => x - y);
  return {
    key: `pm_${mode}_${sorted.join('_')}`,
    text,
    visual: '',
    options: shuffle(arr).map((v) => ({ label: String(v), value: String(v) })),
    correct: String(ans),
    hintText: c.max > 20
      ? 'Спершу порівняй десятки.'
      : (mode === 'max' ? 'Де предметів більше — те число більше.' : 'Де предметів менше — те число менше.'),
    hintVisual: c.max > 20 ? arr.map(badge).join('') : arr.map((v) => group(v, e)).join(op('·'))
  };
}

function rndExpr(maxV) {
  if (Math.random() < 0.5) {
    const a = rnd(1, Math.min(12, maxV - 1)), b = rnd(1, Math.min(9, maxV - a));
    return { t: `${a} + ${b}`, v: a + b, isExpr: true };
  }
  const a = rnd(3, maxV), b = rnd(1, Math.min(9, a - 1));
  return { t: `${a} − ${b}`, v: a - b, isExpr: true };
}

function sCmpExprNum(c) {
  const e = rndExpr(c.t < 0.5 ? 10 : 20);
  const n = clamp(e.v + pick([-2, -1, 0, 0, 1, 2]), 1, 20);
  return Math.random() < 0.5 ? cmpTask(e, plain(n), 'expr') : cmpTask(plain(n), e, 'expr');
}

function sCmpExprExpr(c) {
  const maxV = c.t < 0.6 ? 10 : 20;
  let L, R, g = 0;
  do { L = rndExpr(maxV); R = rndExpr(maxV); }
  while ((Math.abs(L.v - R.v) > 4 || L.t === R.t) && ++g < 60);
  return cmpTask(L, R, 'expr');
}

/* «Яке число підходить?  ? > 7» */
function sFill(c) {
  const max = Math.min(c.max, 30);
  const gt = Math.random() < 0.5;
  const b = rnd(3, Math.max(4, max - 3));
  const valid = (x) => (gt ? x > b : x < b);
  const all = [];
  for (let x = 0; x <= max; x++) all.push(x);
  const right = pick(all.filter(valid));
  const wrong = shuffle(all.filter((x) => !valid(x))).slice(0, 3);
  const flip = Math.random() < 0.5;
  const vis = gt
    ? (flip ? op(`${b} <`) + qMark : qMark + op(`> ${b}`))
    : (flip ? op(`${b} >`) + qMark : qMark + op(`< ${b}`));
  const vals = [];
  for (let v = Math.max(0, b - 3); v <= b + 3; v++) vals.push(v);
  return {
    key: `fl_${gt ? 'gt' : 'lt'}_${b}_${right}`,
    text: 'Яке число підходить?',
    visual: vis,
    options: [right].concat(wrong).sort((x, y) => x - y).map((v) => ({ label: String(v), value: String(v) })),
    correct: String(right),
    hintText: 'Дивись на числовий рядок.',
    hintVisual: numline(vals, -1)
  };
}

function sBetween(c) {
  const a = rnd(1, Math.max(2, c.max - 2));
  const ans = a + 1;
  return {
    key: `bt_${a}`,
    text: `Яке число більше ${a} і менше ${a + 2}?`,
    visual: '',
    options: numOptions(ans, { lo: 0, hi: c.max }),
    correct: String(ans),
    hintText: 'Дивись на числовий рядок.',
    hintVisual: numline([Math.max(0, a - 1), a, ans, a + 2, a + 3], ans)
  };
}

function sDiff(c) {
  const max = Math.min(c.max, 20);
  const a = rnd(3, max), b = rnd(1, a - 1), e = pick(FRUITS);
  return {
    key: `df_${a}_${b}`,
    text: `На скільки ${a} більше за ${b}?`,
    visual: '',
    options: numOptions(a - b, { lo: 0, hi: max }),
    correct: String(a - b),
    hintText: 'Закреслено менше число. Порахуй решту.',
    hintVisual: group(a, e, b)
  };
}

/* Терези з предметами: яка чаша важча? */
function sBalance(c) {
  const max = Math.min(c.max, 10);
  const n1 = rnd(1, max);
  const n2 = Math.random() < 0.15 ? n1 : rnd(1, max);
  const e = pick(FRUITS);
  return {
    key: `bl_${n1}_${n2}`,
    text: 'Яка чаша важча?',
    visual: group(n1, e) + op('⚖️') + group(n2, e),
    options: [{ label: 'ліва', value: 'L' }, { label: 'права', value: 'R' }, { label: 'однаково', value: 'E' }],
    correct: n1 > n2 ? 'L' : n1 < n2 ? 'R' : 'E',
    hintText: 'Де предметів більше — та чаша важча.',
    hintVisual: op(`${n1}`) + qMark + op(`${n2}`)
  };
}

function scalesTask(t) {
  const c = { t, max: sMax(t) };
  const fn = weighted([
    [5, sCmp],
    [t < 0.5 ? 2.5 * (1 - 2 * t) + 0.2 : 0, sBalance],
    [t < 0.08 ? 0 : 2, sPickMax],
    [t < 0.20 ? 0 : 2, sFill],
    [t < 0.30 ? 0 : 3, sCmpExprNum],
    [t < 0.40 ? 0 : 1.2, sBetween],
    [t < 0.50 ? 0 : 3, sCmpExprExpr],
    [t < 0.60 ? 0 : 1.5, sDiff]
  ]);
  return fn(c);
}


/* ---------- Реєстрація розділу ---------- */
registerCourse({
  id: 'math1-scales', grade: 1, subject: 'math', order: 2,
  title: 'Терези порівняння', icon: '⚖️', color: 'orange', desc: 'Більше, менше чи рівно?',
  intro: ['Терези не брешуть. Майже ніколи.', 'Що більше — те більше. Така ось філософія.', 'Порівнюємо! Люди це люблять.'],
  tips: ['Рахуй спочатку, порівнюй потім. Так мудріше.', 'Дзьоб дивиться на більше число. Знак теж.', 'Знак «=» — це коли все чесно.'],
  task: scalesTask,
  items: [
    { id: 'glasses', slot: 'face', icon: '🕶️', name: 'Окуляри',         price: 10,  need: 0,  line: 'Тепер я ще розумніша. Хоч куди!' },
    { id: 'stargl', slot: 'face', icon: '🤩', name: 'Зоряні окуляри',  price: 18,  need: 6,  line: 'Бачу зірки. Не від болю — від краси.' },
    { id: 'mustache', slot: 'face', icon: '🥸', name: 'Вуса',            price: 30,  need: 14, line: 'Серйозна сова з вусами. Бояться всі.' },
    { id: 'monocle', slot: 'face', icon: '🧐', name: 'Монокль',         price: 55,  need: 26, line: 'Дивлюсь на тебе з великою повагою.' },
    { id: 'shades', slot: 'face', icon: '😎', name: 'Круті окуляри',   price: 90,  need: 45, line: 'Ніч — а я в окулярах. Круто ж!' },
    { id: 'headphones', slot: 'ears', icon: '🎧', name: 'Навушники',       price: 25,  need: 10, line: 'Слухаю музику терезів: туп-туп.' }
  ]
});

/* ==========================================================
   РІВЕНЬ 3 — «Країна величин»: см, дм, кг, гривні, копійки
   ========================================================== */
function rulerSVG(a, b, mark) {
  const u = 32, x0 = 18, W = x0 * 2 + u * 10, H = 108;
  let s = `<svg class="wide" viewBox="0 0 ${W} ${H}" role="img" aria-label="Лінійка">`;
  s += `<rect x="${x0 + a * u}" y="8" width="${(b - a) * u}" height="26" rx="6" fill="#ff8a65" stroke="#d84315" stroke-width="3"/>`;
  s += `<rect x="${x0 - 8}" y="46" width="${u * 10 + 16}" height="54" rx="8" fill="#fff3c4" stroke="#f9a825" stroke-width="3"/>`;
  for (let k = 0; k <= 10; k++) {
    const x = x0 + k * u;
    s += `<line x1="${x}" y1="46" x2="${x}" y2="${k % 5 === 0 ? 72 : 64}" stroke="#795548" stroke-width="3"/>`;
    s += `<text x="${x}" y="92" text-anchor="middle" font-size="17" font-weight="700" fill="#5d4037">${k}</text>`;
  }
  if (mark) {
    [a, b].forEach((n) => {
      const x = x0 + n * u;
      s += `<line x1="${x}" y1="34" x2="${x}" y2="46" stroke="#1e88e5" stroke-width="4" stroke-dasharray="4 3"/>`;
      s += `<circle cx="${x}" cy="87" r="13" fill="none" stroke="#1e88e5" stroke-width="3"/>`;
    });
  }
  return s + '</svg>';
}

/* Дві смужки для порівняння довжини */
function barsSVG(n1, n2) {
  const u = 26, x0 = 44, W = x0 + u * 10 + 16;
  let s = `<svg class="wide" viewBox="0 0 ${W} 112" role="img" aria-label="Дві смужки">`;
  [[n1, 12, '1', '#ff8a65', '#d84315'], [n2, 64, '2', '#64b5f6', '#1565c0']].forEach(([n, y, lab, f, st]) => {
    s += `<circle cx="20" cy="${y + 18}" r="15" fill="#fff" stroke="${st}" stroke-width="3"/>`;
    s += `<text x="20" y="${y + 25}" text-anchor="middle" font-size="20" font-weight="800" fill="${st}">${lab}</text>`;
    s += `<rect x="${x0}" y="${y}" width="${n * u}" height="36" rx="8" fill="${f}" stroke="${st}" stroke-width="3"/>`;
  });
  return s + '</svg>';
}

function uRuler(c) {
  const rmax = clamp(4 + Math.floor(c.t / 0.5 * 7), 4, 10);
  const n = rnd(2, rmax);
  return {
    key: `ru${n}`,
    text: 'Скільки сантиметрів?',
    visual: rulerSVG(0, n, false),
    options: numOptions(n, { lo: 1, hi: 10, unit: 'см' }),
    correct: String(n),
    hintText: 'Прочитай число під кінцем смужки.',
    hintVisual: rulerSVG(0, n, true),
    hintReplace: true
  };
}

function uSegment(c) {
  const a = rnd(1, 7), b = rnd(a + 2, 10);
  return {
    key: `sg${a}_${b}`,
    text: 'Яка довжина смужки?',
    visual: rulerSVG(a, b, false),
    options: numOptions(b - a, { lo: 1, hi: 10, unit: 'см' }),
    correct: String(b - a),
    hintText: `Від ${a} до ${b}: ${b} − ${a}.`,
    hintVisual: rulerSVG(a, b, true),
    hintReplace: true
  };
}

function uBars(c) {
  const n1 = rnd(2, 10);
  const n2 = Math.random() < 0.15 ? n1 : rnd(2, 10);
  const longer = Math.random() < 0.7;
  let ans;
  if (n1 === n2) ans = 'E'; else if (longer) ans = n1 > n2 ? '1' : '2'; else ans = n1 < n2 ? '1' : '2';
  return {
    key: `br${n1}_${n2}_${longer ? 'l' : 's'}`,
    text: longer ? 'Яка смужка довша?' : 'Яка смужка коротша?',
    visual: barsSVG(n1, n2),
    options: [{ label: 'перша', value: '1' }, { label: 'друга', value: '2' }, { label: 'однакові', value: 'E' }],
    correct: ans,
    hintText: longer ? 'Довша — та, що йде далі.' : 'Коротша — та, що закінчується раніше.',
    hintVisual: ''
  };
}

function uDm(c) {
  const kinds = ['dm2cm', 'cm2dm', 'one'];
  if (c.t >= 0.7) kinds.push('mix', 'mix');
  const kind = pick(kinds);
  if (kind === 'dm2cm') {
    const n = rnd(1, 5);
    return {
      key: `d2c${n}`, text: `${n} дм — це скільки см?`, visual: op(`${n} дм = ?`),
      options: numOptions(n * 10, { lo: 10, hi: 100, unit: 'см' }), correct: String(n * 10),
      hintText: '1 дм = 10 см.', hintVisual: op('1 дм = 10 см')
    };
  }
  if (kind === 'cm2dm') {
    const n = rnd(2, 6);
    return {
      key: `c2d${n}`, text: `${n * 10} см — це скільки дм?`, visual: op(`${n * 10} см = ?`),
      options: numOptions(n, { lo: 1, hi: 10, unit: 'дм' }), correct: String(n),
      hintText: '10 см = 1 дм.', hintVisual: op('10 см = 1 дм')
    };
  }
  if (kind === 'one') {
    return {
      key: 'dm_one', text: 'Скільки сантиметрів в одному дециметрі?', visual: op('1 дм = ?'),
      options: [1, 10, 20, 100].map((x) => ({ label: x + ' см', value: String(x) })), correct: '10',
      hintText: '1 дм = 10 см.', hintVisual: op('1 дм = 10 см')
    };
  }
  const cmv = rnd(1, 9);
  const total = 10 + cmv;
  return {
    key: `dmx${cmv}`, text: `1 дм ${cmv} см — це скільки см?`, visual: op(`1 дм ${cmv} см = ?`),
    options: numOptions(total, { lo: 11, hi: 30, unit: 'см' }), correct: String(total),
    hintText: '1 дм = 10 см. Додай ще сантиметри.', hintVisual: op(`10 + ${cmv}`)
  };
}

const THINGS = ['олівець', 'гумка', 'стрічка', 'мотузка', 'ручка', 'лінійка', 'паличка'];

function uLenAdd(c) {
  const A = pick(THINGS);
  let B = pick(THINGS);
  while (B === A) B = pick(THINGS);
  const a = rnd(2, 9), b = rnd(2, Math.min(10, 20 - a));
  return {
    key: `la${A}${a}_${B}${b}`,
    text: `${cap(A)} ${a} см, ${B} ${b} см. Скільки разом?`,
    visual: '',
    options: numOptions(a + b, { lo: 2, hi: 20, unit: 'см' }),
    correct: String(a + b),
    hintText: 'Додай довжини.',
    hintVisual: op(`${a} + ${b}`)
  };
}

function uLenDiff(c) {
  const A = pick(THINGS);
  let B = pick(THINGS);
  while (B === A) B = pick(THINGS);
  const b = rnd(2, 9), a = rnd(b + 1, 15);
  return {
    key: `ld${A}${a}_${B}${b}`,
    text: `${cap(A)} ${a} см, ${B} ${b} см. На скільки різниця?`,
    visual: '',
    options: numOptions(a - b, { lo: 1, hi: 15, unit: 'см' }),
    correct: String(a - b),
    hintText: 'Від більшого відніми менше.',
    hintVisual: op(`${a} − ${b}`)
  };
}

/* Що важче / легше */
const HEAVY = [
  ['🐘', '🐄', '🐕', '🐈', '🐁'],
  ['🚌', '🚗', '🚲'],
  ['🍉', '🍎', '🍒']
];

function uHeavy(c) {
  const list = pick(HEAVY);
  let i, j, g = 0;
  do { i = rnd(0, list.length - 1); j = rnd(0, list.length - 1); g++; }
  while ((i === j || (list.length >= 4 && c.t < 0.3 && Math.abs(i - j) < 2)) && g < 50);
  const x = list[i], y = list[j];
  const heavy = Math.random() < 0.6;
  const ans = heavy ? (i < j ? x : y) : (i < j ? y : x);
  return {
    key: `hv${x}${y}${heavy ? 'h' : 'l'}`,
    text: heavy ? 'Що важче?' : 'Що легше?',
    visual: `<span class="item big">${x}</span>${op('чи')}<span class="item big">${y}</span>`,
    options: [x, y].map((v) => ({ label: v, value: v })),
    correct: ans,
    hintText: 'Великий — важчий. Малий — легший.',
    hintVisual: ''
  };
}

const MASS_FOOD = [
  { n: 'Яблука', e: '🍎' }, { n: 'Груші', e: '🍐' },
  { n: 'Картопля', e: '🥔' }, { n: 'Морква', e: '🥕' }, { n: 'Цибуля', e: '🧅' }
];
const weight = (k) => `<span class="weight">${k} кг</span>`;

function uMassAdd(c) {
  const A = pick(MASS_FOOD);
  let B = pick(MASS_FOOD);
  while (B === A) B = pick(MASS_FOOD);
  const a = rnd(1, 9), b = rnd(1, 10);
  return {
    key: `m+${A.e}${a}_${B.e}${b}`,
    text: `${A.n} ${a} кг, ${B.n.toLowerCase()} ${b} кг. Скільки разом?`,
    visual: `<span class="item">${A.e}</span>${weight(a)}${op('+')}<span class="item">${B.e}</span>${weight(b)}`,
    options: numOptions(a + b, { lo: 2, hi: 20, unit: 'кг' }),
    correct: String(a + b),
    hintText: 'Додай вагу разом.',
    hintVisual: op(`${a} + ${b}`)
  };
}

function uMassSub(c) {
  const a = rnd(4, 15), b = rnd(1, a - 1), F = pick(MASS_FOOD);
  return {
    key: `m-${F.e}${a}_${b}`,
    text: `У мішку ${a} кг. Взяли ${b} кг. Скільки лишилось?`,
    visual: `<span class="item">${F.e}</span>${weight(a)}${op('−')}${weight(b)}`,
    options: numOptions(a - b, { lo: 1, hi: 15, unit: 'кг' }),
    correct: String(a - b),
    hintText: 'Від більшого відніми менше.',
    hintVisual: op(`${a} − ${b}`)
  };
}

function uMassRep(c) {
  const m = rnd(2, 4), a = rnd(2, Math.floor(20 / m));
  return {
    key: `mr${m}_${a}`,
    text: `${m} мішки по ${a} кг. Скільки кг всього?`,
    visual: Array.from({ length: m }, () => weight(a)).join(op('+')),
    options: numOptions(m * a, { lo: 4, hi: 20, unit: 'кг' }),
    correct: String(m * a),
    hintText: 'Додай вагу всіх мішків.',
    hintVisual: op(Array.from({ length: m }, () => a).join(' + '))
  };
}

/* Гроші */
const TOYS = [
  { e: '🧸', n: 'ведмедик' }, { e: '🚗', n: 'машинка' }, { e: '⚽', n: 'м’яч' },
  { e: '🎈', n: 'кулька' }, { e: '🥁', n: 'барабан' }, { e: '📕', n: 'книжка' },
  { e: '🪁', n: 'повітряний змій' }, { e: '🍦', n: 'морозиво' }, { e: '🍪', n: 'печиво' }
];
const priceTag = (t, p) => `<span class="price"><span class="item">${t.e}</span><b>${p} грн</b></span>`;
const note = (v) => `<span class="note"><b>${v}</b><small>грн</small></span>`;

function twoToys() {
  const A = pick(TOYS);
  let B = pick(TOYS);
  while (B === A) B = pick(TOYS);
  return [A, B];
}

function uCoins(c) {
  const limit = c.t < 0.55 ? 20 : 30;
  let vals, sum, g = 0;
  do {
    const n = rnd(2, clamp(3 + Math.floor(c.t * 3), 3, 5));
    vals = Array.from({ length: n }, () => pick([1, 2, 5, 10]));
    sum = vals.reduce((x, y) => x + y, 0);
  } while ((sum > limit || sum < 3) && ++g < 80);
  let withNote = false;
  if (c.t >= 0.7 && Math.random() < 0.35 && sum <= 20) { withNote = true; sum += 20; }
  const shown = vals.map(coin).join('') + (withNote ? note(20) : '');
  return {
    key: `cn${vals.join('_')}${withNote ? 'n' : ''}`,
    text: 'Скільки це всього гривень?',
    visual: shown,
    options: numOptions(sum, { lo: 2, hi: limit + 20, unit: 'грн' }),
    correct: String(sum),
    hintText: 'Додавай гроші по одному.',
    hintVisual: op((withNote ? [20].concat(vals) : vals).join(' + '))
  };
}

function uTotal(c) {
  const [A, B] = twoToys();
  const top = c.t < 0.5 ? 10 : 15;
  const a = rnd(1, top - 1), b = rnd(1, top);
  return {
    key: `t$${A.n}${a}_${B.n}${b}`,
    text: `${cap(A.n)} ${a} грн, ${B.n} ${b} грн. Скільки разом?`,
    visual: priceTag(A, a) + op('+') + priceTag(B, b),
    options: numOptions(a + b, { lo: 2, hi: 30, unit: 'грн' }),
    correct: String(a + b),
    hintText: 'Додай ціни.',
    hintVisual: coin(a) + op('+') + coin(b)
  };
}

function uChange(c) {
  const T = pick(TOYS), m = pick(c.t < 0.6 ? [10, 10, 15] : [10, 15, 20]);
  const p = rnd(2, m - 1);
  return {
    key: `c$${T.n}${m}_${p}`,
    text: `У тебе ${m} грн. ${cap(T.n)} — ${p} грн. Скільки решти?`,
    visual: coin(m) + op('−') + priceTag(T, p),
    options: numOptions(m - p, { lo: 1, hi: 20, unit: 'грн' }),
    correct: String(m - p),
    hintText: 'Від грошей відніми ціну.',
    hintVisual: op(`${m} − ${p}`)
  };
}

function uBuy(c) {
  const T = pick(TOYS), h = rnd(2, 12), p = rnd(2, 12);
  return {
    key: `by${T.n}${h}_${p}`,
    text: `Є ${h} грн. ${cap(T.n)} — ${p} грн. Вистачить?`,
    visual: coin(h) + qMark + priceTag(T, p),
    options: [{ label: 'Так', value: 'Y' }, { label: 'Ні', value: 'N' }],
    correct: h >= p ? 'Y' : 'N',
    hintText: `Порівняй: ${h} і ${p}.`,
    hintVisual: op(String(h)) + qMark + op(String(p))
  };
}

function uCheaper(c) {
  const [A, B] = twoToys();
  const p1 = rnd(1, 15);
  let p2 = rnd(1, 15);
  if (p2 === p1) p2 = p1 === 15 ? 14 : p1 + 1;
  const cheaper = Math.random() < 0.6;
  const ans = cheaper ? (p1 < p2 ? A : B) : (p1 < p2 ? B : A);
  return {
    key: `ch${A.n}${p1}_${B.n}${p2}${cheaper ? 'c' : 'd'}`,
    text: cheaper ? 'Що дешевше?' : 'Що дорожче?',
    visual: priceTag(A, p1) + op('чи') + priceTag(B, p2),
    options: [A, B].map((x) => ({ label: x.e, value: x.e })),
    correct: ans.e,
    hintText: `Порівняй ціни: ${p1} і ${p2}.`,
    hintVisual: ''
  };
}

function randCombo(N) {
  for (let g = 0; g < 60; g++) {
    const coins = [];
    let rem = N;
    while (rem > 0 && coins.length < 6) {
      const c = pick([10, 5, 5, 2, 2, 1].filter((x) => x <= rem));
      coins.push(c);
      rem -= c;
    }
    if (rem === 0 && coins.length <= 4) return coins.sort((a, b) => b - a);
  }
  return [N];
}

function uPay(c) {
  const N = rnd(3, 20);
  const right = randCombo(N).join(' + ');
  const opts = [right];
  shuffle([N - 1, N + 1, N - 2, N + 2, N + 3]).forEach((v) => {
    if (opts.length >= 4 || v < 2) return;
    const s = randCombo(v).join(' + ');
    if (!opts.includes(s)) opts.push(s);
  });
  return {
    key: `py${N}_${right}`,
    text: `Чим можна заплатити ${N} грн?`,
    visual: '',
    options: shuffle(opts).map((o) => ({ label: o, value: o })),
    correct: right,
    hintText: `Додай числа. Має вийти ${N}.`,
    hintVisual: op(`${N} грн`)
  };
}

const KOP = [
  { key: 'k1', text: 'Скільки копійок у 1 гривні?', vis: coin(1) + op('=') + qMark + op('коп.'),
    opts: [10, 50, 100, 5].map((v) => [v + ' коп.', String(v)]), ans: '100', hint: '100 копійок — це 1 гривня.' },
  { key: 'k2', text: '50 коп. і 50 коп. — це скільки гривень?', vis: op('50 коп. + 50 коп.') + op('=') + qMark,
    opts: [1, 2, 5, 10].map((v) => [v + ' грн', String(v)]), ans: '1', hint: '100 копійок — це 1 гривня.' },
  { key: 'k3', text: 'Скільки гривень у 100 копійках?', vis: op('100 коп. = ?'),
    opts: [1, 10, 100, 5].map((v) => [v + ' грн', String(v)]), ans: '1', hint: '100 копійок — це 1 гривня.' },
  { key: 'k4', text: '1 грн. Віддали 50 коп. Скільки лишилось?', vis: coin(1) + op('−') + op('50 коп.'),
    opts: [10, 25, 50, 100].map((v) => [v + ' коп.', String(v)]), ans: '50', hint: '1 гривня — це 100 копійок.' },
  { key: 'k5', text: '25 коп. і 25 коп. — це скільки?', vis: op('25 коп. + 25 коп.'),
    opts: [25, 50, 75, 100].map((v) => [v + ' коп.', String(v)]), ans: '50', hint: 'Додай: 25 + 25.' },
  { key: 'k6', text: 'Що більше: 1 гривня чи 50 копійок?', vis: coin(1) + qMark + op('50 коп.'),
    opts: [['1 гривня', 'g'], ['50 копійок', 'k'], ['однаково', 'e']], ans: 'g', hint: '1 гривня — це 100 копійок.' },
  { key: 'k7', text: 'Скільки копійок у 2 гривнях?', vis: coin(2) + op('=') + qMark + op('коп.'),
    opts: [20, 100, 200, 50].map((v) => [v + ' коп.', String(v)]), ans: '200', hint: '1 грн = 100 коп. Дві гривні?' }
];

function uKop(c) {
  const k = pick(KOP);
  return {
    key: k.key,
    text: k.text,
    visual: k.vis,
    options: shuffle(k.opts.map((o) => ({ label: o[0], value: o[1] }))),
    correct: k.ans,
    hintText: k.hint,
    hintVisual: ''
  };
}

function unitsTask(t) {
  const c = { t };
  const fn = weighted([
    [t < 0.5 ? 3 : 1, uRuler],
    [t < 0.32 ? 0 : (t < 0.75 ? 2 : 1.2), uSegment],
    [t < 0.05 ? 0 : 1.6, uBars],
    [t < 0.25 ? 0 : 1.8, uDm],
    [t < 0.40 ? 0 : 1.4, uLenAdd],
    [t < 0.55 ? 0 : 1.0, uLenDiff],
    [t < 0.5 ? 2 : 0.8, uHeavy],
    [t < 0.12 ? 0 : 2.2, uMassAdd],
    [t < 0.20 ? 0 : 1.6, uMassSub],
    [t < 0.60 ? 0 : 1.2, uMassRep],
    [t < 0.08 ? 0 : 2.2, uCoins],
    [t < 0.20 ? 0 : 1.8, uTotal],
    [t < 0.30 ? 0 : 1.8, uChange],
    [t < 0.22 ? 0 : 1.4, uBuy],
    [t < 0.15 ? 0 : 1.2, uCheaper],
    [t < 0.45 ? 0 : 1.4, uPay],
    [t < 0.50 ? 0 : 1.0, uKop]
  ]);
  return fn(c);
}



/* ---------- Реєстрація розділу ---------- */
registerCourse({
  id: 'math1-units', grade: 1, subject: 'math', order: 3,
  title: 'Країна величин', icon: '📏', color: 'brand', desc: 'Сантиметри, кілограми, гривні',
  intro: ['Міряємо все, що не втекло.', 'Гривня до гривні — буде касочка.', 'Сантиметр — штука серйозна.'],
  tips: ['У метрі — сто сантиметрів. Нічого не вигадую.', 'Гривня тихо рахує, а копійка — ще тихіше.', 'Дециметр — це десять сантиметрів. Запиши на лобі.'],
  task: unitsTask,
  items: [
    { id: 'bowtie', slot: 'neck', icon: '🎀', name: 'Метелик',          price: 15,  need: 0,  line: 'Оце я на прийомі! Подавайте горішки.' },
    { id: 'scarf', slot: 'neck', icon: '🧣', name: 'Шарфик',           price: 20,  need: 5,  line: 'Тепло, як у бабусі на печі.' },
    { id: 'tie', slot: 'neck', icon: '👔', name: 'Краватка',         price: 28,  need: 12, line: 'Тепер я при посаді. При якій — не скажу.' },
    { id: 'tape', slot: 'neck', icon: '📏', name: 'Метр на шиї',      price: 48,  need: 24, line: 'Міряю все підряд. Навіть тебе.' },
    { id: 'coins', slot: 'neck', icon: '🪙', name: 'Гривневе намисто', price: 70,  need: 36, line: 'Багата, як сова в казці!' },
    { id: 'medal', slot: 'neck', icon: '🥇', name: 'Золота медаль',    price: 110, need: 50, line: 'Медаль! Ну, давно пора.' }
  ]
});

/* Українська мова 1 клас — Звуки, букви, склади (банк запитань) */
registerQuestionBank({
  id: 'ukrainian1-sounds', grade: 1, subject: 'ukrainian', order: 1,
  title: 'Склади й букви', icon: '🔤', color: 'purple', desc: 'Склади, перша буква, голосні й приголосні',
  intro: ['Слухай слова уважно — і лічи склади!'],
  tips: ['Скільки голосних у слові — стільки й складів.'],
  bank: `
Скільки складів у слові «ліс»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «мак»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «кіт»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «дім»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «сон»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «кущ»? | 1 | 2; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «мама»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «рука»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «вода»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «книга»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «школа»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «сонце»? | 2 | 1; 3 | Скільки голосних, стільки складів | 1
Скільки складів у слові «ластівка»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «малина»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «дорога»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «корова»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «молоко»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «собака»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «метелик»? | 3 | 2; 4 | Скільки голосних, стільки складів | 2
Скільки складів у слові «черепаха»? | 4 | 2; 3 | Скільки голосних, стільки складів | 3
Скільки складів у слові «кукурудза»? | 4 | 2; 3 | Скільки голосних, стільки складів | 3
@group firstletter
З якої букви починається слово «кавун»? | к | м; с; т | Промов слово повільно | 1
З якої букви починається слово «яблуко»? | я | а; ю; л | Промов слово повільно | 1
З якої букви починається слово «сонце»? | с | з; к; ц | Промов слово повільно | 1
З якої букви починається слово «мама»? | м | н; б; л | Промов слово повільно | 1
З якої букви починається слово «риба»? | р | п; т; в | Промов слово повільно | 1
З якої букви починається слово «жук»? | ж | ш; з; щ | Промов слово повільно | 1
З якої букви починається слово «щука»? | щ | ш; ч; ж | Промов слово повільно | 1
З якої букви починається слово «їжак»? | ї | і; й; я | Промов слово повільно | 1
З якої букви починається слово «юшка»? | ю | я; у; е | Промов слово повільно | 1
З якої букви починається слово «гуска»? | г | ґ; к; х | Промов слово повільно | 1
@group
Буква «а» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «о» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «у» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «и» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «і» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «е» — голосна чи приголосна? | голосна | приголосна | Голосні можна проспівати | 2
Буква «б» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
Буква «к» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
Буква «м» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
Буква «р» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
Буква «т» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
Буква «н» — голосна чи приголосна? | приголосна | голосна | Приголосні не проспівати | 2
`
});

/* Геометричний замок: підрівні 21–40 — кути й сторони кількох фігур, палички, довгі ряди, густі сцени */
(() => {
  const MANY = { triangle: 'трикутників', square: 'квадратів', rectangle: 'прямокутників', circle: 'кругів' };
  const ANGLED = ['triangle', 'square', 'rectangle'];
  const draw = (k, cls = 'ans-svg') => svgOf(k, { col: TYPE_COLOR[k] }, cls);
  const row = (k, n) => Array.from({ length: n }, () => draw(k)).join('');
  const q = (key, text, ans, hintText, visual, hi = 30) => ({
    key, text, visual, options: numOptions(ans, { lo: 0, hi }), correct: String(ans), hintText, hintVisual: ''
  });
  function corners() {
    const k = pick(ANGLED), n = rnd(2, 5), what = pick(['кутів', 'сторін']);
    return q(`cn2_${k}_${n}_${what}`, `Скільки всього ${what}?`, n * SHAPES[k].corners, `У кожної фігури по ${SHAPES[k].corners}.`, row(k, n));
  }
  function mix() {
    const a = pick(ANGLED), b = pick(ANGLED), n = rnd(1, 3), m = rnd(1, 2);
    return q(`mx_${a}${n}_${b}${m}`, 'Скільки всього кутів на малюнку?', n * SHAPES[a].corners + m * SHAPES[b].corners,
      'Порахуй кути кожної фігури. Додай.', row(a, n) + row(b, m));
  }
  function sticks() {
    const k = pick(['triangle', 'square']), n = rnd(2, 6), s = SHAPES[k].sides;
    return q(`sk_${k}_${n}`, `Скільки паличок треба на ${n} ${k === 'square' ? plural(n, 'квадрат', 'квадрати', 'квадратів') : plural(n, 'трикутник', 'трикутники', 'трикутників')}?`,
      n * s, `На одну фігуру — ${s} палички.`, draw(k, 'shape'));
  }
  function moreCorners() {
    const k = pick(FLAT), n = rnd(2, 4), j = pick(FLAT.filter((x) => x !== k)), m = rnd(1, 4);
    const a = n * SHAPES[k].corners, b = m * SHAPES[j].corners;
    return { key: `mc_${k}${n}_${j}${m}`, text: 'Де більше кутів?', visual: `<div class="cmp-box">${row(k, n)}</div>${op('чи')}<div class="cmp-box">${row(j, m)}</div>`,
      options: [{ label: 'перша', value: 'L' }, { label: 'друга', value: 'R' }, { label: 'порівну', value: 'E' }],
      correct: a > b ? 'L' : a < b ? 'R' : 'E', hintText: 'Порахуй кути в кожній рамці.', hintVisual: '' };
  }
  function pattern() {
    const [A, B, C] = shuffle(FLAT);
    const [name, unit] = pick([['ABB', [A, B, B]], ['AABB', [A, A, B, B]], ['ABCB', [A, B, C, B]], ['AAB', [A, A, B]]]);
    const len = rnd(5, 6), seq = Array.from({ length: len + 1 }, (_, i) => unit[i % unit.length]);
    const ans = seq.pop();
    return { key: `pt2_${name}_${seq.join('')}`, text: 'Яка фігура наступна?', visual: seq.map((k) => draw(k)).join('') + qMark,
      options: shuffle(FLAT).map((k) => ({ html: draw(k), value: k })), correct: ans, hintText: 'Знайди, що повторюється.', hintVisual: '' };
  }
  function crowd() {
    const target = pick(FLAT), n = rnd(4, 7), list = Array.from({ length: n }, () => target);
    const rest = rnd(3, 5);
    for (let i = 0; i < rest; i++) list.push(pick(FLAT.filter((k) => k !== target)));
    const field = layout(shuffle(list));
    const notT = Math.random() < 0.4, ans = notT ? rest : n;
    return { key: `cr_${notT ? 'n' : ''}${target}_${field.map((f) => f.key[0] + f.x).join('')}`,
      text: notT ? `Скільки фігур — не ${SHAPES[target].name}?` : `Скільки тут ${MANY[target]}?`, visual: sceneField(field, false),
      options: numOptions(ans, { lo: 1, hi: 12 }), correct: String(ans), hintText: 'Рахуй по одному, не поспішай.', hintVisual: '' };
  }
  function more(t) {
    return weighted([
      [3, corners], [t < 0.1 ? 0 : 2.5, sticks], [3, crowd], [t < 0.2 ? 0 : 3, pattern],
      [t < 0.4 ? 0 : 2.5, mix], [t < 0.55 ? 0 : 2, moreCorners]
    ])();
  }
  extendCourse('math1-castle', { subs: 20, task: more, items: [
    { id: 'pirate', slot: 'head', icon: '🏴‍☠️', name: 'Капітанський капелюх', price: 70, need: 66, line: 'Йо-хо-хо і пляшка молока!' },
    { id: 'unicorn', slot: 'head', icon: '🦄', name: 'Ріг єдинорога', price: 100, need: 84, line: 'Я єдиноріг. Не сперечайся.' },
    { id: 'astro', slot: 'head', icon: '👨‍🚀', name: 'Шолом космонавта', price: 150, need: 102, line: 'Космос! Уроки видно згори.' }
  ] });
})();

/* Числовий ліс: підрівні 21–40 — три числа, двоцифрові без переходу через десяток, задачі на 2 дії */
(() => {
  const task = (key, text, ans, hintText, o = {}) => ({
    key, text, visual: o.visual || '', options: numOptions(ans, { lo: 0, hi: o.hi || 100 }),
    correct: String(ans), hintText, hintVisual: o.hintVisual || ''
  });
  function chain(t) {
    const kind = pick(['++', '+-', '--']);
    let a, b, c, ans;
    if (kind === '++') { a = rnd(2, 9); b = rnd(1, 10 - a + 4); c = rnd(1, Math.max(1, Math.min(9, 20 - a - b))); ans = a + b + c; }
    else if (kind === '+-') { a = rnd(3, 12); b = rnd(1, 8); c = rnd(1, Math.min(9, a + b - 1)); ans = a + b - c; }
    else { a = rnd(9, 20); b = rnd(1, 6); c = rnd(1, Math.min(6, a - b)); ans = a - b - c; }
    const s1 = kind === '--' ? '−' : '+', s2 = kind === '++' ? '+' : '−';
    const first = kind === '--' ? a - b : a + b;
    return task(`c3${a}${s1}${b}${s2}${c}`, `Скільки буде ${a} ${s1} ${b} ${s2} ${c}?`, ans, `Спершу ${a} ${s1} ${b} = ${first}.`, { hi: 30 });
  }
  function ones(t) {
    const d = rnd(1, 9) * 10, u = rnd(1, 8);
    if (Math.random() < 0.55) { const b = rnd(1, 9 - u); return task(`u+${d + u}_${b}`, `Скільки буде ${d + u} + ${b}?`, d + u + b, `Додай одиниці: ${u} + ${b}.`, { hintVisual: bundles(d / 10) + group(u, '🔹') + op('+') + group(b, '🔹') }); }
    const b = rnd(1, u);
    return task(`u-${d + u}_${b}`, `Скільки буде ${d + u} − ${b}?`, d + u - b, `Відніми одиниці: ${u} − ${b}.`, { hintVisual: bundles(d / 10) + group(u, '🔹', b) });
  }
  function tens(t) {
    const u = rnd(1, 9), d = rnd(1, 8);
    if (Math.random() < 0.55) { const k = rnd(1, 9 - d); return task(`t+${d}${u}_${k}`, `Скільки буде ${d * 10 + u} + ${k * 10}?`, (d + k) * 10 + u, `Додай десятки: ${d} + ${k}.`); }
    const k = rnd(1, d);
    return task(`t-${d}${u}_${k}`, `Скільки буде ${d * 10 + u} − ${k * 10}?`, (d - k) * 10 + u, `Відніми десятки: ${d} − ${k}.`);
  }
  function pairs(t) {
    const plus = Math.random() < 0.55;
    const a1 = rnd(2, 7), a0 = rnd(2, 7);
    const b1 = plus ? rnd(1, 9 - a1) : rnd(1, a1 - 1), b0 = plus ? rnd(1, 9 - a0) : rnd(1, a0);
    const a = a1 * 10 + a0, b = b1 * 10 + b0, s = plus ? '+' : '−';
    return task(`p${a}${s}${b}`, `Скільки буде ${a} ${s} ${b}?`, plus ? a + b : a - b, `Десятки: ${a1} ${s} ${b1}. Одиниці: ${a0} ${s} ${b0}.`);
  }
  function missing(t) {
    const d = rnd(2, 9) * 10, u = rnd(1, 9), k = rnd(1, 9 - 1) * 10;
    if (Math.random() < 0.5) return task(`mx${d}_${u}`, 'Яке число пропущено?', u, `Від ${d + u} відніми ${d}.`, { visual: op(`${d} +`) + qMark + op(`= ${d + u}`) });
    return task(`my${k}_${u}`, 'Яке число пропущено?', k + u, `Додай: ${u} + ${k}.`, { visual: qMark + op(`− ${k} = ${u}`) });
  }
  function story(t) {
    const N = pick(NOUNS), a = rnd(5, 12), b = rnd(2, 6), c = rnd(1, 5);
    const down = Math.random() < 0.5;
    const ans = down ? a + b - c : a - c + b;
    const text = down ? `Було ${nn(a, N)}. Додали ${b}, забрали ${c}.` : `Було ${nn(a, N)}. Забрали ${c}, додали ${b}.`;
    return task(`st${down ? 'd' : 'u'}${a}_${b}_${c}`, `${text} Скільки?`, ans, down ? `Спершу ${a} + ${b}.` : `Спершу ${a} − ${c}.`, { hi: 30 });
  }
  function more(t) {
    return weighted([
      [t < 0.5 ? 4 : 1.5, chain], [3, ones], [t < 0.15 ? 0 : 3, tens],
      [t < 0.25 ? 0 : 2, story], [t < 0.35 ? 0 : 3.5, pairs], [t < 0.5 ? 0 : 2, missing]
    ])(t);
  }
  extendCourse('math1-forest', { subs: 20, task: more, items: [
    { id: 'cape', slot: 'back', icon: '🦸', name: 'Плащ героя', price: 70, need: 66, line: 'Плащ є. Подвиги — потім.' },
    { id: 'jetpack', slot: 'back', icon: '🚀', name: 'Ранець-ракета', price: 100, need: 84, line: 'Поїхали! Тільки недалеко.' },
    { id: 'dragonwings', slot: 'back', icon: '🐉', name: 'Крила дракона', price: 150, need: 102, line: 'Я дракон. Вогню не буде.' }
  ] });
})();

/* Терези порівняння: підрівні 21–40 — вирази з двоцифровими числами, порядок чисел, знак дії */
(() => {
  const nums = (arr) => arr.map((v) => ({ label: String(v), value: String(v) }));
  const E = (t, v) => ({ t, v, isExpr: true });
  function tensExpr() {
    if (Math.random() < 0.5) { const a = rnd(1, 7), b = rnd(1, 9 - a); return E(`${a * 10} + ${b * 10}`, (a + b) * 10); }
    const a = rnd(3, 10), b = rnd(1, a - 1); return E(`${a * 10} − ${b * 10}`, (a - b) * 10);
  }
  function twoExpr() {
    const d = rnd(1, 9) * 10, u = rnd(1, 8);
    if (Math.random() < 0.5) { const b = rnd(1, 9 - u); return E(`${d + u} + ${b}`, d + u + b); }
    const b = rnd(1, u); return E(`${d + u} − ${b}`, d + u - b);
  }
  function chainExpr() {
    const a = rnd(3, 9), b = rnd(1, 9), c = rnd(1, Math.min(9, a + b - 1));
    return E(`${a} + ${b} − ${c}`, a + b - c);
  }
  const versusNum = (make, step) => () => {
    const e = make(), n = clamp(e.v + pick([-2, -1, 0, 0, 1, 2]) * step, 0, 100);
    return Math.random() < 0.5 ? cmpTask(e, plain(n), 'expr') : cmpTask(plain(n), e, 'expr');
  };
  const versusExpr = () => {
    let L, R, g = 0;
    do { L = twoExpr(); R = Math.random() < 0.5 ? twoExpr() : tensExpr(); } while (L.t === R.t && ++g < 30);
    return cmpTask(L, R, 'expr');
  };
  function extreme() {
    const set = new Set(), base = rnd(1, 9) * 10;
    while (set.size < 4) set.add(Math.random() < 0.6 ? base + rnd(0, 9) : rnd(10, 99));
    const arr = [...set], max = Math.random() < 0.5;
    return { key: `x4_${max ? 'M' : 'm'}_${arr.slice().sort((a, b) => a - b).join('_')}`, text: max ? 'Яке число найбільше?' : 'Яке число найменше?',
      visual: '', options: nums(shuffle(arr)), correct: String(max ? Math.max(...arr) : Math.min(...arr)), hintText: 'Спершу порівняй десятки.', hintVisual: '' };
  }
  function order() {
    const set = new Set();
    while (set.size < 3) set.add(rnd(5, 99));
    const up = [...set].sort((a, b) => a - b), asc = Math.random() < 0.6;
    const right = (asc ? up : up.slice().reverse()).join(', ');
    const other = [[up[1], up[0], up[2]], [up[0], up[2], up[1]], (asc ? up.slice().reverse() : up)].map((x) => x.join(', '));
    return { key: `or_${asc ? 'a' : 'd'}_${up.join('_')}`, text: asc ? 'Де числа від меншого до більшого?' : 'Де числа від більшого до меншого?',
      visual: '', options: shuffle([right].concat(other)).map((v) => ({ label: v, value: v })), correct: right,
      hintText: asc ? 'Почни з найменшого.' : 'Почни з найбільшого.', hintVisual: '' };
  }
  function diff() {
    const a = rnd(2, 9) * 10 + rnd(2, 9), b = Math.random() < 0.5 ? rnd(1, Math.floor(a / 10) - 1) * 10 : rnd(1, a % 10);
    const ans = a - b;
    return { key: `df2_${a}_${b}`, text: `Яке число на ${b} менше за ${a}?`, visual: '', options: numOptions(ans, { lo: 0, hi: 99 }),
      correct: String(ans), hintText: `Від ${a} відніми ${b}.`, hintVisual: '' };
  }
  function sign() {
    const plus = Math.random() < 0.5, a = rnd(2, 15), b = rnd(1, plus ? 9 : a - 1), r = plus ? a + b : a - b;
    return { key: `sg_${a}${plus ? '+' : '-'}${b}`, text: 'Який знак дії пропущено?', visual: op(a) + qMark + op(`${b} = ${r}`),
      options: [{ label: '+', value: '+' }, { label: '−', value: '-' }], correct: plus ? '+' : '-',
      hintText: r > a ? 'Число стало більшим.' : 'Число стало меншим.', hintVisual: '' };
  }
  function more(t) {
    return weighted([
      [t < 0.4 ? 3 : 1, versusNum(tensExpr, 10)], [3, versusNum(twoExpr, 1)], [2.5, extreme],
      [t < 0.15 ? 0 : 2, order], [t < 0.25 ? 0 : 1.5, sign], [t < 0.3 ? 0 : 2, diff],
      [t < 0.35 ? 0 : 2, versusNum(chainExpr, 1)], [t < 0.5 ? 0 : 3, versusExpr]
    ])();
  }
  extendCourse('math1-scales', { subs: 20, task: more, items: [
    { id: 'heartgl', slot: 'face', icon: '😍', name: 'Окуляри-сердечка', price: 70, need: 66, line: 'Дивлюсь на числа з любов’ю.' },
    { id: 'earmuffs', slot: 'ears', icon: '🧸', name: 'Пухнасті навушники', price: 100, need: 84, line: 'Тепло вухам. Мудрість не мерзне.' },
    { id: 'mask', slot: 'face', icon: '🎭', name: 'Золота маска', price: 150, need: 102, line: 'Хто це? Ніхто не вгадає.' }
  ] });
})();

/* Країна величин: підрівні 21–40 — дм і см, літри, три покупки, решта з 50 і 100 грн */
(() => {
  const q = (key, text, ans, unit, hintText, o = {}) => ({
    key, text, visual: o.visual || '', options: numOptions(ans, { lo: 0, hi: o.hi || 100, unit }),
    correct: String(ans), hintText, hintVisual: o.hintVisual || ''
  });
  function toCm() {
    const d = rnd(2, 9), c = rnd(0, 9), n = d * 10 + c;
    return q(`dc${n}`, `${d} дм ${c} см — це скільки см?`, n, 'см', `1 дм = 10 см. ${d} дм = ${d * 10} см.`, { visual: op(`${d} дм ${c} см = ?`) });
  }
  function cmpLen() {
    const d = rnd(1, 9), cm = clamp(d * 10 + pick([-12, -5, -1, 0, 1, 5, 12]), 1, 99);
    const flip = Math.random() < 0.5, l = flip ? `${cm} см` : `${d} дм`, r = flip ? `${d} дм` : `${cm} см`;
    const lv = flip ? cm : d * 10, rv = flip ? d * 10 : cm;
    return { key: `cl${l}_${r}`, text: 'Який знак поставити?', visual: op(l) + qMark + op(r),
      options: ['<', '=', '>'].map((v) => ({ label: v, value: v })), correct: lv > rv ? '>' : lv < rv ? '<' : '=',
      hintText: `${d} дм = ${d * 10} см.`, hintVisual: op('1 дм = 10 см') };
  }
  function litres() {
    const plus = Math.random() < 0.5, a = rnd(5, 20), b = rnd(1, plus ? 10 : a - 1);
    return plus
      ? q(`l+${a}_${b}`, `У бочці ${a} л. Долили ${b} л. Стало?`, a + b, 'л', `${a} + ${b}.`, { visual: op(`🛢️ ${a} л + ${b} л`) })
      : q(`l-${a}_${b}`, `У бідоні ${a} л. Відлили ${b} л. Лишилось?`, a - b, 'л', `${a} − ${b}.`, { visual: op(`🥛 ${a} л − ${b} л`) });
  }
  function three() {
    const list = shuffle(TOYS).slice(0, 3), p = [rnd(2, 9), rnd(1, 6), rnd(1, 5)];
    return q(`3b${list.map((x, i) => x.e + p[i]).join('')}`, 'Скільки коштують три покупки разом?', p[0] + p[1] + p[2], 'грн',
      `Спершу ${p[0]} + ${p[1]}.`, { visual: list.map((x, i) => priceTag(x, p[i])).join(op('+')), hi: 30 });
  }
  function change() {
    const T = pick(TOYS), m = pick([50, 50, 100]), p = Math.random() < 0.6 ? rnd(1, m / 10 - 1) * 10 : rnd(1, m / 5 - 1) * 5;
    return q(`ch2_${T.e}${m}_${p}`, `Є ${m} грн. Ціна ${p} грн. Решта?`, m - p, 'грн', `${m} − ${p}. Рахуй десятками.`,
      { visual: note(m) + op('−') + priceTag(T, p) });
  }
  function twoStep() {
    const a = rnd(2, 8), b = rnd(2, 8), m = pick([20, 20, 30]);
    const [A, B] = twoToys();
    return q(`ts2_${m}_${A.e}${a}_${B.e}${b}`, `Є ${m} грн. Купили два товари. Решта?`, m - a - b, 'грн',
      `Спершу ${a} + ${b} = ${a + b}.`, { visual: note(m) + op('−') + priceTag(A, a) + priceTag(B, b), hi: 30 });
  }
  function mass3() {
    const a = rnd(2, 9), b = rnd(2, 8), c = rnd(1, Math.min(9, a + b - 1)), F = pick(MASS_FOOD);
    return q(`m3${F.e}${a}_${b}_${c}`, `Було ${a} кг і ${b} кг. З’їли ${c} кг.`, a + b - c, 'кг', `${a} + ${b} − ${c}. Скільки лишилось?`,
      { visual: `<span class="item">${F.e}</span>` + weight(a) + op('+') + weight(b) + op('−') + weight(c), hi: 30 });
  }
  function ribbon() {
    const total = rnd(3, 9) * 10 + rnd(0, 9), cut = rnd(1, Math.floor(total / 10) - 1) * 10;
    return q(`rb${total}_${cut}`, `Стрічка ${total} см. Відрізали ${cut} см.`, total - cut, 'см', `${total} − ${cut}. Скільки лишилось?`,
      { visual: op(`🎀 ${total} см − ${cut} см`) });
  }
  function more(t) {
    return weighted([
      [3, toCm], [2.5, litres], [2.5, three], [t < 0.15 ? 0 : 2.5, ribbon], [t < 0.2 ? 0 : 2.5, cmpLen],
      [t < 0.3 ? 0 : 3, change], [t < 0.4 ? 0 : 2.5, mass3], [t < 0.55 ? 0 : 3, twoStep]
    ])();
  }
  extendCourse('math1-units', { subs: 20, task: more, items: [
    { id: 'bell', slot: 'neck', icon: '🔔', name: 'Дзвіночок', price: 70, need: 66, line: 'Дзень! Перерва оголошена.' },
    { id: 'garland', slot: 'neck', icon: '🌸', name: 'Віночок на шиї', price: 100, need: 84, line: 'Пахне літом і відмінними оцінками.' },
    { id: 'gemneck', slot: 'neck', icon: '💎', name: 'Кристал мудрості', price: 150, need: 102, line: 'Сяю. Від знань, звісно.' }
  ] });
})();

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

/* ПОМІЧНИК: Ведмежатко — добре, повільне й медове. */
registerCharacter({
  id: 'bear', icon: '🐻', order: 4, swatch: '#D9A15B',
  name: { nom: 'Ведмежатко', gen: 'Ведмежатка', dat: 'Ведмежатку', acc: 'Ведмежатко', ins: 'Ведмежатком' },
  itemFit: { astro: [0, 0, 0.9] },
  slotTransforms: slotFit({ head: [0, 8, 0.92], face: [0, 0, 0.9], ears: [0, 0, 0.97] }),
  svg: `
    <circle cx="48" cy="38" r="22" fill="#B97F3E"/><circle cx="152" cy="38" r="22" fill="#B97F3E"/>
    <circle cx="48" cy="38" r="11" fill="#F6E3C0"/><circle cx="152" cy="38" r="11" fill="#F6E3C0"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#D9A15B"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#B97F3E"/><path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#B97F3E"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#F6E3C0"/>
    <ellipse cx="100" cy="112" rx="32" ry="24" fill="#F6E3C0"/>
    <circle cx="70" cy="82" r="10" fill="#2b2b3a"/><circle cx="130" cy="82" r="10" fill="#2b2b3a"/>
    <circle cx="73" cy="78" r="3.5" fill="#fff"/><circle cx="133" cy="78" r="3.5" fill="#fff"/>
    <ellipse cx="100" cy="102" rx="12" ry="9" fill="#3E2723"/>
    <path d="M100 111 Q100 124 88 126 M100 111 Q100 124 112 126" stroke="#3E2723" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="48" cy="108" r="8" fill="#FF8A80" opacity=".5"/><circle cx="152" cy="108" r="8" fill="#FF8A80" opacity=".5"/>
    <ellipse cx="72" cy="217" rx="19" ry="8" fill="#B97F3E"/><ellipse cx="128" cy="217" rx="19" ry="8" fill="#B97F3E"/>`,
  stages: makeStages('bear', ['Ведмежатко', 'Молодий ведмідь', 'Ведмідь-силач', 'Мудрий ведмідь', 'Ведмідь-герой'], ['#FFD54F', '#F9A825']),
  voice: {
    hello: ['Ого, привіт! Я саме думав про мед.', 'Привіт-привіт! Сідай, не поспішай.', 'Здоров! Вчимось, а потім — мед.'],
    praise: ['Рррр-правильно!', 'Ух ти! Заслужив медову зірочку!', 'Оце так! Аж лапи сплеснув.', 'Молодчина!'],
    wrong1: ['Хм, не зовсім. Подивись на підказку.', 'Нічого, ведмеді теж не одразу в барліг потрапляють.', 'Ще спроба — медова!'],
    wrong2: ['Подумай повільно. Повільно — не значить погано.', 'Читай підказку. Вона солодка, як мед.'],
    nudge: ['Я тут. Нікуди не поспішаю.', 'Підказка є. Вона лапу не кусає.', 'Тихенько чекаю, не хвилюйся.'],
    owlTap: ['Ррр, привіт!', 'Ой, лоскотно в лапі!', 'Обійми — це теж корисно.'],
    owlTapMany: ['Годі, бо скотимось з гори!', 'Ха-ха, я ж великий, а лоскотний!'],
    grow: ['Я виріс! Ще трохи — і в барліг не влізу.', 'Дякую, що вчишся зі мною!']
  }
});
registerGreetings('bear', ['Привіт! Тут пахне медом. Це точно не від мене.', 'Ррр-привіт! Знання — як мед: чим більше, тим краще.', 'Я трохи сонний, але ради тебе прокинувся!', 'Лапу даю! Тобто — вітаю.', 'Ходімо повільно, але впевнено. По-ведмежому.', 'Барліг теплий, зірки на місці — можна починати.']);

/* ПОМІЧНИК: Кошеня — лагідне, трохи вередливе й дуже вусате. */
registerCharacter({
  id: 'cat', icon: '🐱', order: 3, swatch: '#9AA7B8',
  name: { nom: 'Кошеня', gen: 'Кошеняти', dat: 'Кошеняті', acc: 'Кошеня', ins: 'Кошеням' },
  itemFit: { astro: [0, 0, 0.92] },
  slotTransforms: slotFit({ head: [0, -4, 0.9], face: [0, 2, 0.92] }),
  svg: `
    <path d="M150 190 Q214 200 198 130 Q190 172 150 172 Z" fill="#7B8798"/>
    <path d="M34 62 L42 8 L86 42 Z" fill="#9AA7B8"/><path d="M166 62 L158 8 L114 42 Z" fill="#9AA7B8"/>
    <path d="M46 50 L48 24 L70 40 Z" fill="#F4A6B7"/><path d="M154 50 L152 24 L130 40 Z" fill="#F4A6B7"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#9AA7B8"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#7B8798"/><path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#7B8798"/>
    <path d="M100 40 v20 M86 44 v14 M114 44 v14" stroke="#7B8798" stroke-width="5" stroke-linecap="round"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#F1F4F8"/>
    <circle cx="70" cy="84" r="22" fill="#fff"/><circle cx="130" cy="84" r="22" fill="#fff"/>
    <ellipse cx="72" cy="86" rx="6" ry="14" fill="#2b2b3a"/><ellipse cx="128" cy="86" rx="6" ry="14" fill="#2b2b3a"/>
    <circle cx="75" cy="80" r="3.5" fill="#fff"/><circle cx="131" cy="80" r="3.5" fill="#fff"/>
    <path d="M94 104 L106 104 L100 112 Z" fill="#F4A6B7"/>
    <path d="M100 112 q-8 10 -16 4 M100 112 q8 10 16 4" stroke="#5C6678" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M58 112 L22 104 M58 119 L22 121 M142 112 L178 104 M142 119 L178 121" stroke="#5C6678" stroke-width="3" stroke-linecap="round"/>
    <circle cx="46" cy="112" r="7" fill="#FF8A80" opacity=".45"/><circle cx="154" cy="112" r="7" fill="#FF8A80" opacity=".45"/>
    <ellipse cx="72" cy="217" rx="17" ry="7" fill="#7B8798"/><ellipse cx="128" cy="217" rx="17" ry="7" fill="#7B8798"/>`,
  stages: makeStages('cat', ['Кошеня', 'Котик-вусань', 'Кіт-шукач', 'Кіт-мудрець', 'Кіт-легенда'], ['#F4A6B7', '#C2185B']),
  voice: {
    hello: ['Няв! Привіт. Граємо?', 'О, ти прийшов! А я вже мурчу від нудьги.', 'Привіт! Можна, я посиджу поруч?'],
    praise: ['Мур-мур! Правильно!', 'Оце так! Хвіст сам піднявся.', 'Молодець! Заслужив погладити.', 'Няв-чудово!'],
    wrong1: ['Мяв... майже! Глянь на підказку.', 'Не страшно. Кішки теж промахуються.', 'Ще разочок — і влучиш!'],
    wrong2: ['Придивись уважно. Вуса мені кажуть: ти зможеш.', 'Подумай ще. Я підожду, я вмію.'],
    nudge: ['Мур? Я тут, поруч.', 'Можна підказку. Вона зовсім не кусається.', 'Не поспішай. Я вмію чекати.'],
    owlTap: ['Мур! Лоскотно.', 'Няв! Ще разочок.', 'Гладити — це завжди доречно.'],
    owlTapMany: ['Мррр, годі, бо засну!', 'Ха-ха, вуса лоскочуть!'],
    grow: ['Я виросло! Мур-мур-дякую.', 'Стаю більшим — це завдяки тобі!']
  }
});
registerGreetings('cat', ['Няв! Я сьогодні дуже уважне.', 'Мурчу від радості, що ти прийшов.', 'Хвіст угору — значить, настрій чудовий!', 'Я тут вмощуюсь. Приєднуйся!', 'Вуса кажуть: сьогодні буде вдалий день.', 'Мяв! Це я так вітаюсь. Гарно ж?']);

/* ПОМІЧНИК: Дракончик — сміливий, трохи хвальковитий, вогню не дихає (і слава небесам). */
registerCharacter({
  id: 'dragon', icon: '🐉', order: 7, swatch: '#8E6BEA',
  name: { nom: 'Дракончик', gen: 'Дракончика', dat: 'Дракончику', acc: 'Дракончика', ins: 'Дракончиком' },
  slotTransforms: slotFit({ head: [0, 0, 0.95], face: [0, 0, 0.92] }),
  svg: `
    <path d="M30 120 Q-6 90 4 50 Q26 70 54 96 Z" fill="#6A4FC4"/><path d="M170 120 Q206 90 196 50 Q174 70 146 96 Z" fill="#6A4FC4"/>
    <path d="M150 192 Q216 200 196 144 Q196 178 150 174 Z" fill="#6A4FC4"/><path d="M196 144 l10 -12 l2 20 Z" fill="#FFD54F"/>
    <path d="M58 40 L50 4 L82 32 Z" fill="#FFD54F"/><path d="M142 40 L150 4 L118 32 Z" fill="#FFD54F"/>
    <path d="M84 24 l8 -14 l8 14 l8 -14 l8 14 Z" fill="#FFD54F"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#8E6BEA"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#6A4FC4"/><path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#6A4FC4"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#FFE0B2"/>
    <path d="M70 140 h60 M66 156 h68 M70 172 h60 M78 188 h44" stroke="#F4C58A" stroke-width="4" stroke-linecap="round"/>
    <circle cx="70" cy="82" r="22" fill="#FFF59D"/><circle cx="130" cy="82" r="22" fill="#FFF59D"/>
    <ellipse cx="72" cy="84" rx="6" ry="14" fill="#2b2b3a"/><ellipse cx="128" cy="84" rx="6" ry="14" fill="#2b2b3a"/>
    <circle cx="75" cy="78" r="3.5" fill="#fff"/><circle cx="131" cy="78" r="3.5" fill="#fff"/>
    <ellipse cx="100" cy="108" rx="22" ry="14" fill="#A68AF0"/>
    <circle cx="92" cy="106" r="3" fill="#4527A0"/><circle cx="108" cy="106" r="3" fill="#4527A0"/>
    <path d="M86 118 Q100 128 114 118" stroke="#4527A0" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="46" cy="110" r="8" fill="#FF8A80" opacity=".5"/><circle cx="154" cy="110" r="8" fill="#FF8A80" opacity=".5"/>
    <ellipse cx="72" cy="217" rx="19" ry="8" fill="#6A4FC4"/><ellipse cx="128" cy="217" rx="19" ry="8" fill="#6A4FC4"/>`,
  stages: makeStages('dragon', ['Дракончик', 'Молодий дракон', 'Дракон-лицар', 'Мудрий дракон', 'Дракон-легенда'], ['#FF8A65', '#D84315']),
  voice: {
    hello: ['Привіт! Я Дракончик. Вогню не буде, я перевірив.', 'О, відважний друже прийшов! Починаємо?', 'Здоров! Готовий до пригод?'],
    praise: ['Драконяче «правильно»!', 'Оце вогонь! Ну, образно.', 'Блискуче! Аж луска сяє.', 'Перемога! Крила аж розправились.'],
    wrong1: ['Не вийшло? Дракони теж промахуються.', 'Майже! Глянь на підказку.', 'Ще спроба — і скарб твій!'],
    wrong2: ['Подумай, як справжній лицар.', 'Підказка — це карта до скарбу. Читай!'],
    nudge: ['Я тут охороняю скарб. І тебе.', 'Підказка поруч, друже.', 'Не поспішай. Дракони не поспішають.'],
    owlTap: ['Рррр! Це я так вітаюсь.', 'Лоскотно по лусці!', 'Привіт ще раз!'],
    owlTapMany: ['Годі, бо чхну! Без вогню, але гучно!', 'Ха-ха, я ж не пральна дошка!'],
    grow: ['Я підріс! Крила вже майже сягають неба.', 'Дякую! Разом ми — непереможні.']
  }
});
registerGreetings('dragon', ['Привіт! Вогню немає, зате є знання.', 'Крила розправлені, зірки очікують!', 'Дракони не бояться завдань. Ну, майже.', 'Я охороняю скарб. Скарб — це ти й твоя гра.', 'Лусочки блищать — отже, день буде вдалий!', 'Відважний друже, ласкаво просимо!']);

/* ==========================================================
   ПЕРСОНАЖ: Лисеня. Приклад другого помічника: той самий каркас сітки,
   інший малюнок і м’який нейтральний голос (береться із загальних реплік).
   ========================================================== */
registerCharacter({
  id: 'fox',
  icon: '🦊',
  order: 2,
  swatch: '#F08A3C',
  name: { nom: 'Лисеня', gen: 'Лисеняти', dat: 'Лисеняті', acc: 'Лисеня', ins: 'Лисеням' },
  slotTransforms: slotFit({ head: [0, -2, 0.95], face: [0, 2, 0.88], ears: [0, 0, 0.97] }),
  svg: `
    <path d="M150 190 Q212 196 196 126 Q188 168 148 170 Z" fill="#F08A3C"/>
    <path d="M36 58 L46 8 L88 44 Z" fill="#E8742A"/>
    <path d="M164 58 L154 8 L112 44 Z" fill="#E8742A"/>
    <path d="M48 46 L52 22 L72 40 Z" fill="#5D3A1A"/>
    <path d="M152 46 L148 22 L128 40 Z" fill="#5D3A1A"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#F08A3C"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#D9701F"/>
    <path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#D9701F"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#FFF3E0"/>
    <path d="M40 104 Q100 160 160 104 Q150 70 100 72 Q50 70 40 104 Z" fill="#FFF3E0"/>
    <circle cx="70" cy="84" r="20" fill="#fff"/>
    <circle cx="130" cy="84" r="20" fill="#fff"/>
    <circle cx="72" cy="86" r="10" fill="#2b2b3a"/>
    <circle cx="128" cy="86" r="10" fill="#2b2b3a"/>
    <circle cx="75" cy="82" r="3.5" fill="#fff"/>
    <circle cx="131" cy="82" r="3.5" fill="#fff"/>
    <ellipse cx="100" cy="106" rx="10" ry="8" fill="#3E2723"/>
    <path d="M100 114 Q100 124 88 126 M100 114 Q100 124 112 126" stroke="#3E2723" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="46" cy="112" r="8" fill="#FF8A80" opacity=".5"/>
    <circle cx="154" cy="112" r="8" fill="#FF8A80" opacity=".5"/>
    <ellipse cx="72" cy="217" rx="17" ry="7" fill="#6D4C41"/>
    <ellipse cx="128" cy="217" rx="17" ry="7" fill="#6D4C41"/>`,
  stages: [
    { at: 0,   id: 'cub',    title: 'Лисеня',          scale: 0.82 },
    { at: 40,  id: 'young',  title: 'Молодий лис',     scale: 0.88 },
    { at: 150, id: 'clever', title: 'Хитрий лис',      scale: 0.94,
      extra: '<path d="M88 150 l12 -14 l12 14 l-12 14 Z" fill="#80CBC4" stroke="#00897B" stroke-width="3"/>' },
    { at: 400, id: 'master', title: 'Лис-мандрівник',  scale: 1.0,
      extra: '<path d="M88 150 l12 -14 l12 14 l-12 14 Z" fill="#80CBC4" stroke="#00897B" stroke-width="3"/><circle cx="100" cy="150" r="4" fill="#FFD54F"/>' },
    { at: 800, id: 'legend', title: 'Лис-легенда',     scale: 1.04,
      extra: '<path d="M80 144 l20 -20 l20 20 l-20 20 Z" fill="#80CBC4" stroke="#00897B" stroke-width="3"/><circle cx="100" cy="144" r="5" fill="#FFD54F"/>' }
  ],
  voice: {}
});

/* ПОМІЧНИК: Жабеня — стрибуче, квакуче й веселе. */
registerCharacter({
  id: 'frog', icon: '🐸', order: 6, swatch: '#6BBF59',
  name: { nom: 'Жабеня', gen: 'Жабеняти', dat: 'Жабеняті', acc: 'Жабеня', ins: 'Жабеням' },
  itemFit: { astro: [0, -2, 0.92] },
  slotTransforms: slotFit({ head: [0, 6, 0.9], face: [0, -14, 0.9], ears: [0, -8, 0.97], neck: [0, 2, 1] }),
  svg: `
    <circle cx="66" cy="62" r="30" fill="#6BBF59"/><circle cx="134" cy="62" r="30" fill="#6BBF59"/>
    <ellipse cx="100" cy="128" rx="72" ry="86" fill="#6BBF59"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#4A9A3D"/><path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#4A9A3D"/>
    <ellipse cx="100" cy="160" rx="46" ry="52" fill="#E9F7D8"/>
    <circle cx="62" cy="152" r="6" fill="#4A9A3D"/><circle cx="140" cy="168" r="7" fill="#4A9A3D"/><circle cx="46" cy="176" r="5" fill="#4A9A3D"/>
    <circle cx="68" cy="68" r="22" fill="#fff"/><circle cx="132" cy="68" r="22" fill="#fff"/>
    <circle cx="70" cy="72" r="11" fill="#2b2b3a"/><circle cx="130" cy="72" r="11" fill="#2b2b3a"/>
    <circle cx="74" cy="67" r="4" fill="#fff"/><circle cx="134" cy="67" r="4" fill="#fff"/>
    <circle cx="94" cy="100" r="2.5" fill="#2E6B27"/><circle cx="106" cy="100" r="2.5" fill="#2E6B27"/>
    <path d="M56 110 Q100 142 144 110" stroke="#2E6B27" stroke-width="4" fill="none" stroke-linecap="round"/>
    <circle cx="44" cy="108" r="8" fill="#FF8A80" opacity=".5"/><circle cx="156" cy="108" r="8" fill="#FF8A80" opacity=".5"/>
    <ellipse cx="68" cy="217" rx="24" ry="8" fill="#4A9A3D"/><ellipse cx="132" cy="217" rx="24" ry="8" fill="#4A9A3D"/>`,
  stages: makeStages('frog', ['Жабеня', 'Юна жаба', 'Жаба-мандрівниця', 'Мудра жаба', 'Королівна жаб'], ['#FFF176', '#F9A825']),
  voice: {
    hello: ['Ква! Привіт. Стрибаємо у знання?', 'О, хтось прийшов! А я саме практикую стрибок.', 'Ква-ква! Це я так вітаюсь.'],
    praise: ['Ква-правильно!', 'Оце стрибок! Прямо в ціль.', 'Бульк! Блискуче!', 'Ква, ти геній болота!'],
    wrong1: ['Бульк... майже. Глянь на підказку.', 'Нічого, у воді теж не одразу плаваємо.', 'Стрибни ще раз!'],
    wrong2: ['Придивись уважно. Жаби все помічають.', 'Подумай. Ква-думка — теж думка.'],
    nudge: ['Ква? Я тут.', 'Підказка — як листок латаття: надійна.', 'Не поспішай. Болото нікуди не втече.'],
    owlTap: ['Ква!', 'Бульк! Лоскотно.', 'Стрибаю від радості!'],
    owlTapMany: ['Ква-ква-ква! Годі, бо булькну!', 'Ха-ха, я не кнопка, я жаба!'],
    grow: ['Я виросло! Ква-дякую!', 'Стрибаю вище — це завдяки тобі.']
  }
});
registerGreetings('frog', ['Ква! Сьогодні гарна погода для знань.', 'Бульк! Це я так радію тобі.', 'Привіт! Я вже розім’яло лапки для стрибків.', 'Квакаю — значить, настрій чудовий.', 'Стрибай сюди! Тут цікаво й сухо.', 'Ква-ква! Тобто «здрастуйте».']);

/* ==========================================================
   ПЕРСОНАЖ: Сова-філософ (перший помічник).
   Малюнок на сітці 200×250: очі ~ y82, дзьоб y100–122, шия ~ y134.
   Стадії дорослішання залежать від усіх зібраних зірок (⭐ за рівні).
   ========================================================== */
registerCharacter({
  id: 'owl',
  icon: '🦉',
  order: 1,
  swatch: '#A86F45',
  name: { nom: 'Сова', gen: 'Сови', dat: 'Сові', acc: 'Сову', ins: 'Совою' },
  svg: `
    <path d="M38 52 L52 16 L84 46 Z" fill="#8B5E3C"/>
    <path d="M162 52 L148 16 L116 46 Z" fill="#8B5E3C"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#A86F45"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#8B5E3C"/>
    <path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#8B5E3C"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#F6E3C5"/>
    <path d="M80 140 q6 6 12 0 M108 140 q6 6 12 0 M70 162 q6 6 12 0 M94 164 q6 6 12 0 M118 162 q6 6 12 0 M82 184 q6 6 12 0 M106 184 q6 6 12 0"
    stroke="#D9B98A" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="70" cy="82" r="26" fill="#fff"/>
    <circle cx="130" cy="82" r="26" fill="#fff"/>
    <circle cx="73" cy="85" r="12" fill="#2b2b3a"/>
    <circle cx="127" cy="85" r="12" fill="#2b2b3a"/>
    <circle cx="77" cy="80" r="4" fill="#fff"/>
    <circle cx="131" cy="80" r="4" fill="#fff"/>
    <circle cx="44" cy="110" r="8" fill="#FF8A80" opacity=".55"/>
    <circle cx="156" cy="110" r="8" fill="#FF8A80" opacity=".55"/>
    <path d="M89 100 L111 100 L100 122 Z" fill="#FFA726"/>
    <ellipse cx="72" cy="217" rx="17" ry="7" fill="#FFA726"/>
    <ellipse cx="128" cy="217" rx="17" ry="7" fill="#FFA726"/>`,
  stages: [
    { at: 0,   id: 'owlet',   title: 'Совеня',          scale: 0.82 },
    { at: 40,  id: 'young',   title: 'Молода сова',     scale: 0.88 },
    { at: 150, id: 'student', title: 'Сова-студентка',  scale: 0.94,
       extra: '<path d="M88 150 l12 -14 l12 14 l-12 14 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="3"/>' },
    { at: 400, id: 'wise',    title: 'Мудра Сова',      scale: 1.0,
       extra: '<path d="M88 150 l12 -14 l12 14 l-12 14 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="3"/><circle cx="100" cy="150" r="4" fill="#E53935"/>' },
    { at: 800, id: 'prof',    title: 'Сова-професорка', scale: 1.04,
       extra: '<path d="M80 144 l20 -20 l20 20 l-20 20 Z" fill="#FFD54F" stroke="#F9A825" stroke-width="3"/><circle cx="100" cy="144" r="5" fill="#E53935"/>' }
  ],
  /* Голос: добра народна іронія. Ключі, яких тут немає, беруться із загальних (voice.js) */
  voice: {
  hello: ['Ну здрастуйте. Я Сова. Граємо?', 'О, прийшов! А я вже думала — дощ.', 'Привіт! Рахувати будемо чи філософствувати?'],
  praise: [
    'Ото ж бо! Правильно.', 'Оце голова! Не лише для шапки.', 'Так-так-так. Таки так!',
    'Я навіть не здивувалась. Майже.', 'Ну ви подивіться на нього!', 'Оце діло! Заслужив зернятко.',
    'Розумник. Весь в мене.', 'Бачу-бачу: геній у гнізді!'
  ],
  wrong1: [
    'Ой, лишенько! Глянь на підказку.', 'Та ну, шо ти. Ще разочок!',
    'Не те, але ти ж не здаєшся?', 'Майже! У мене бувало гірше.'
  ],
  wrong2: [
    'Слухай уважно: двічі не кажу. Ну, кажу.', 'Подумай, пташеня. Думати — корисно.',
    'Ото ж не вгадав. Читай підказку!'
  ],
  wrong3: [
    'Ну добре, одну зайву приберу. Для рівноваги.', 'Бач, яка я добра. Одну неправильну забрала.'
  ],
  hintAsk: [
    'Підказка? Прошу. Мудрість — безкоштовно.', 'Ну дивись, воно ж просте.',
    'Тільки нікому не кажи, що я підказала.'
  ],
  nudge: [
    'Ти там живий? Я вмію чекати.', 'Не поспішай. Вічність — довга штука.',
    'Можна й подумати. Це не заборонено.', 'Тицьни підказку — вона не кусається.'
  ],
  intro: ['Почнемо? Я поруч.', 'Ну що, пташеня, вперед!', 'Думай не поспішаючи. Я нікуди не поспішаю.'],
  riddleWrong: ['Хм, не те. Але думаєш ти гарно!', 'Ні-ні. Подумай ще, пташеня.', 'Ой, не вгадав. Бува й гірше!', 'Не-а. Але я не здаюсь, і ти не здавайся.'],
  grow: ['Ого, я виросла! Не кажи мамі — вона сова, вона й так знає.', 'Підросла! Ще трохи — і буду професорка.'],
  streak: ['Ти вчишся кілька днів поспіль? Оце характер!'],
  winLine: ['Ото ж! Рівень пройдено.', 'Нарешті! Я вже ледь не задрімала. Жартую.', 'Красиво зробив. Аж пір’я їжиться.'],
  bonusBack: ['Гарна гра! А тепер — що далі?', 'Ну, розім’ялись. Продовжуємо?'],
  mapBack: ['Обирай розділ. Я не поспішаю.', 'Куди тепер? Усі дороги — до зірочок.'],
  subsBack: ['Обери рівень. Тільки не всі одразу.', 'Рівень обираєш? Мудре діло.'],
  shopIn: ['Заходь до крамнички! Ціни — в зірочках.', 'Тут усе для краси. Для моєї, звісно.'],
  shopLocked: (n, place) => `Спершу збери ще ${n} ⭐ у розділі «${place}». Така арифметика.`,
  shopPoor: (n, cur) => `Ще ${n} ${cur || '⭐'} — і воно твоє. Потерпи.`,
  unwear: ['Гаразд, знімаю. Моди — вони такі.', 'Зняла. Знову гола… в сенсі, без капелюха.'],
  rewear: ['О, знову воно! Ностальгія.', 'Гарно виглядає. Я б сказала — розкішно.'],
  owlTap: [
    'Чого тицяєш? Я ж не кнопка. Ну, трохи кнопка.',
    'Чому сова мудра? Бо мовчить. Але не я.',
    'Три плюс два — п’ять. Це я так, для настрою.',
    'Ніч — не час для сну. Це час для арифметики.',
    'Мама казала: «Рахуй до десяти». Я дорахувала до двадцяти!',
    'Знаєш, що найкраще в математиці? Відповідь одна. Дуже зручно.',
    'Горішок — це їжа. Два горішки — це вже порядок.',
    'Помилки? Ні, не чула. Є лише «ще не вийшло».',
    'Хороший день для зірочок, чи не так?'
  ],
  owlTapMany: ['Усе-усе, зараз полечу! Ні, не полечу.', 'Я ж не дзвінок. Хоча приємно.'],
  levelTips: ['Думай не поспішаючи.', 'Підказка завжди поруч — тицьни кнопку.', 'Помилка — це спроба. Спробуй ще!']
}
});

/* ПОМІЧНИК: Панда — спокійна, смачна й мудра. */
registerCharacter({
  id: 'panda', icon: '🐼', order: 5, swatch: '#55606e',
  name: { nom: 'Панда', gen: 'Панди', dat: 'Панді', acc: 'Панду', ins: 'Пандою' },
  itemFit: { astro: [0, 0, 0.9] },
  slotTransforms: slotFit({ head: [0, 10, 0.92], face: [0, 4, 0.95], ears: [0, 0, 0.97] }),
  svg: `
    <circle cx="48" cy="38" r="22" fill="#2b2b3a"/><circle cx="152" cy="38" r="22" fill="#2b2b3a"/>
    <ellipse cx="100" cy="125" rx="72" ry="88" fill="#fff" stroke="#DADFE6" stroke-width="3"/>
    <path d="M32 118 Q6 160 40 197 Q54 160 48 124 Z" fill="#2b2b3a"/><path d="M168 118 Q194 160 160 197 Q146 160 152 124 Z" fill="#2b2b3a"/>
    <ellipse cx="100" cy="158" rx="46" ry="54" fill="#F4F6F8"/>
    <ellipse cx="70" cy="88" rx="17" ry="23" fill="#2b2b3a" transform="rotate(20 70 88)"/><ellipse cx="130" cy="88" rx="17" ry="23" fill="#2b2b3a" transform="rotate(-20 130 88)"/>
    <circle cx="72" cy="86" r="8" fill="#fff"/><circle cx="128" cy="86" r="8" fill="#fff"/>
    <circle cx="73" cy="87" r="4.5" fill="#2b2b3a"/><circle cx="127" cy="87" r="4.5" fill="#2b2b3a"/>
    <ellipse cx="100" cy="108" rx="10" ry="7" fill="#2b2b3a"/>
    <path d="M100 114 Q100 124 90 126 M100 114 Q100 124 110 126" stroke="#2b2b3a" stroke-width="3" fill="none" stroke-linecap="round"/>
    <circle cx="44" cy="112" r="8" fill="#FF8A80" opacity=".5"/><circle cx="156" cy="112" r="8" fill="#FF8A80" opacity=".5"/>
    <ellipse cx="72" cy="217" rx="19" ry="8" fill="#2b2b3a"/><ellipse cx="128" cy="217" rx="19" ry="8" fill="#2b2b3a"/>`,
  stages: makeStages('panda', ['Пандочка', 'Молода панда', 'Панда-майстер', 'Панда-мудрець', 'Панда-легенда'], ['#A5D6A7', '#388E3C']),
  voice: {
    hello: ['Привіт. Я Панда. Бамбук — потім, спершу знання.', 'О, ти прийшов! Сідай, я саме медитую.', 'Здрастуй! Сьогодні день для тихих перемог.'],
    praise: ['Мудро. Дуже мудро!', 'Чудово! Аж бамбук зашелестів.', 'Так тримати, друже!', 'Гарна відповідь — як свіжий пагін!'],
    wrong1: ['Нічого. Ми нікуди не поспішаємо.', 'Майже. Подивись на підказку.', 'Навіть панди вчаться, дихай глибоко.'],
    wrong2: ['Прочитай ще раз, не поспішаючи.', 'Підказка — твій бамбук. Користуйся!'],
    nudge: ['Я тут, жую свій бамбук.', 'Тихо думай. Це корисно.', 'Підказка поруч, якщо захочеш.'],
    owlTap: ['Привіт! М’яко, але вірно.', 'Гарне вітання!', 'Я посміхаюсь. Помітив?'],
    owlTapMany: ['Годі, бо розсміюсь і покочусь!', 'Ха-ха, я ж пухнаста, не кнопка!'],
    grow: ['Я підросла! Дякую, що вчишся зі мною.', 'Ставлю бамбук за тебе!']
  }
});
registerGreetings('panda', ['Привіт. Сьогодні дихаємо, думаємо, граємо.', 'Бамбук ще росте, а ми вже вчимось!', 'Тихо-тихо. Мудрість любить спокій.', 'Я вмію дуже довго сидіти. Це корисне вміння.', 'Здрастуй! У чорно-білому світі зірочки найяскравіші.', 'Гарний день для невеликих перемог.']);

/* ПОМІЧНИК: Робот — точний, ввічливий і трохи кумедний. Акумулятор заряджений на 100% дружби. */
registerCharacter({
  id: 'robot', icon: '🤖', order: 8, swatch: '#90A4AE',
  name: { nom: 'Робот', gen: 'Робота', dat: 'Роботу', acc: 'Робота', ins: 'Роботом' },
  slotTransforms: slotFit({ head: [0, 6, 0.95], face: [0, 2, 0.9], ears: [0, 2, 0.97], back: [0, 0, 0.95] }),
  svg: `
    <line x1="100" y1="42" x2="100" y2="16" stroke="#546E7A" stroke-width="6" stroke-linecap="round"/><circle cx="100" cy="12" r="9" fill="#EF5350"/><circle cx="97" cy="9" r="3" fill="#fff"/>
    <rect x="20" y="70" width="18" height="34" rx="8" fill="#546E7A"/><rect x="162" y="70" width="18" height="34" rx="8" fill="#546E7A"/>
    <rect x="28" y="38" width="144" height="174" rx="46" fill="#B0BEC5" stroke="#78909C" stroke-width="4"/>
    <path d="M28 130 Q4 160 24 196 Q42 168 40 132 Z" fill="#78909C"/><path d="M172 130 Q196 160 176 196 Q158 168 160 132 Z" fill="#78909C"/>
    <rect x="42" y="54" width="116" height="62" rx="22" fill="#263238"/>
    <circle cx="70" cy="84" r="15" fill="#4FC3F7"/><circle cx="130" cy="84" r="15" fill="#4FC3F7"/>
    <circle cx="75" cy="79" r="5" fill="#fff"/><circle cx="135" cy="79" r="5" fill="#fff"/>
    <path d="M86 102 Q100 112 114 102" stroke="#4FC3F7" stroke-width="4" fill="none" stroke-linecap="round"/>
    <rect x="62" y="132" width="76" height="62" rx="16" fill="#ECEFF1" stroke="#78909C" stroke-width="3"/>
    <circle cx="80" cy="152" r="6" fill="#66BB6A"/><circle cx="100" cy="152" r="6" fill="#FFCA28"/><circle cx="120" cy="152" r="6" fill="#EF5350"/>
    <path d="M76 176 h48" stroke="#90A4AE" stroke-width="5" stroke-linecap="round"/>
    <rect x="52" y="210" width="38" height="12" rx="6" fill="#546E7A"/><rect x="110" y="210" width="38" height="12" rx="6" fill="#546E7A"/>`,
  stages: makeStages('robot', ['Робо-малюк', 'Робот-помічник', 'Робот-інженер', 'Робот-майстер', 'Суперробот'], ['#4FC3F7', '#0277BD']),
  voice: {
    hello: ['Біп-буп! Привіт. Заряд — сто відсотків.', 'Вітаю! Системи в нормі. Граємо?', 'Привіт! Я Робот. Люблю цифри й друзів.'],
    praise: ['Відповідь вірна. Біп!', 'Розрахунок бездоганний!', 'Ідеально! Мої датчики в захваті.', 'Правильно! Запускаю салют... подумки.'],
    wrong1: ['Помилка... тобто спроба! Глянь на підказку.', 'Не збіглось. Але перезавантаження допомагає!', 'Біп. Спробуй ще раз.'],
    wrong2: ['Аналізую: потрібна підказка. Прочитай її!', 'Подумай. Мій процесор вірить у тебе.'],
    nudge: ['Біп? Я тут. Усе добре.', 'Підказка доступна. Тицьни кнопку!', 'Не поспішай. Енергії вдосталь.'],
    owlTap: ['Біп-буп!', 'Лоскотно по датчиках!', 'Привіт ще раз. Працюю на повну.'],
    owlTapMany: ['Увага! Перегрів від веселощів!', 'Ха-ха-біп! Я ж не пульт!'],
    grow: ['Оновлення завершено: я вищий!', 'Дякую, що вчишся зі мною. Моя система в захваті!']
  }
});
registerGreetings('robot', ['Біп-буп! Налаштовуюсь на хорошу погоду.', 'Привіт! Мої розрахунки: сьогодні буде весело.', 'Заряд повний, батарейки — смачні. Починаємо!', 'Увага! Виявлено друга. Радість — максимум.', 'Системи в нормі. Настрій — відмінний.', 'Біп! Це я так вітаюсь. Нормально ж?']);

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

/* Керування бонус-вікном: вибір бонусу (bonusPlan), жарти/загадки, запуск зареєстрованих міні-ігор. */
function nextJoke() {
  /* жарти про сову показуємо лише коли помічник — Сова */
  const fits = (j) => !j.only || j.only === G.character;
  let pool = JOKES.map((_, i) => i).filter((i) => fits(JOKES[i]) && !G.jokesSeen.includes(i));
  if (!pool.length) { G.jokesSeen = []; pool = JOKES.map((_, i) => i).filter((i) => fits(JOKES[i])); }
  const i = pick(pool);
  G.jokesSeen.push(i);
  saveState();
  return JOKES[i];
}

function bonusPlan(level, sub) {
  if (sub % 2 === 1) return { type: 'joke' };
  let h = 0;
  String(level).split('').forEach((ch) => { h = (h * 31 + ch.charCodeAt(0)) % 9973; });
  return { type: 'game', id: BONUS_GAMES[(sub / 2 - 1 + h) % BONUS_GAMES.length].id };
}

/* ---------- Керування бонус-вікном ---------- */
const Bonus = {
  onDone: null,
  finished: false,
  reward: 0,
  timers: [],
  state: {},
  current: null,
  revealed: false,

  later(fn, ms) { this.timers.push(setTimeout(fn, ms)); },
  cleanup() { this.timers.forEach(clearTimeout); this.timers = []; this.state = {}; Voice.stop(); this.ui = null; },

  api() {
    return {
      later: (fn, ms) => this.later(fn, ms),
      say: (t) => { $('bonus-hint').textContent = t; },
      win: (t) => { $('bonus-hint').textContent = t; this.finish(1); }
    };
  },

  run(level, sub, onDone) {
    this.cleanup();
    this.onDone = onDone;
    this.finished = false;
    this.reward = 0;
    $('bonus-hint').textContent = '';
    $('bonus-more').hidden = true;
    $('bonus-next').hidden = true;
    const body = $('bonus-body');
    body.innerHTML = '';
    const plan = bonusPlan(level, sub);
    this.plan = plan;
    openModal('modal-bonus');
    if (plan.type === 'joke') this.showJoke();
    else {
      const info = BONUS_GAME_BY_ID[plan.id];
      $('bonus-title').textContent = cn(info.title);
      $('bonus-hint').textContent = cn(info.hint);
      BONUS_GAME_BY_ID[plan.id].run(body, this.api());
      /* Гра триває не довше ~45 с: без таймера на екрані Сова сама дякує й завершує */
      this.later(() => {
        if (this.finished) return;
        $('bonus-hint').textContent = cn('{nom} дякує! Ти молодець!');
        this.finish(1);
      }, 45000);
    }
  },

  showJoke() {
    const j = nextJoke();
    this.current = j;
    this.revealed = false;
    $('bonus-title').textContent = j.k === 'riddle' ? cn('Загадка від {gen}') : j.k === 'fact' ? 'Цікавий факт' : cn('Жарт від {gen}');
    const body = $('bonus-body');
    body.innerHTML = '<div class="joke"><svg class="char char-joke" viewBox="0 -20 200 250" aria-hidden="true"><use href="#char-art"/></svg>' +
      '<div class="joke-bubble"><p class="joke-text"></p><p class="joke-answer" hidden></p></div></div>';
    adoptHeroes(body);
    body.querySelector('.joke-text').textContent = j.k === 'riddle' ? j.q : j.t;
    const more = $('bonus-more');
    more.hidden = false;
    if (j.k === 'riddle') {
      body.querySelector('.joke-answer').textContent = j.a;
      more.textContent = '💡 Покажи відповідь';
      $('bonus-next').hidden = !this.finished;
      this.buildAnswerUI(body, j);
    } else {
      more.textContent = '🎤 Ще одне';
      this.finish(0);
    }
  },

  /* Поле відповіді: текст або голос; Сова підказує, якщо не вгадав */
  buildAnswerUI(body, j) {
    this.tries = 0;
    const box = el('div', 'riddle-box', `
      <div class="riddle-row">
        <input class="riddle-input" type="text" inputmode="text" autocomplete="off" autocapitalize="off"
               maxlength="40" placeholder="Напиши відповідь…" aria-label="Відповідь">
        <button class="mic-btn" type="button" title="Сказати відповідь голосом" aria-label="Сказати відповідь голосом">🎤 Сказати голосом</button>
        <button class="send-btn" type="button">Відповісти ✔</button>
      </div>
      <p class="riddle-feedback" role="status"></p>`);
    body.appendChild(box);
    const input = box.querySelector('.riddle-input');
    const mic = box.querySelector('.mic-btn');
    const fb = box.querySelector('.riddle-feedback');
    this.ui = { box, input, mic, fb, send: box.querySelector('.send-btn') };

    const submit = (text) => this.checkAnswer(text);
    this.ui.send.addEventListener('click', () => { SFX.click(); submit(input.value); });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(input.value); });

    if (!Voice.supported()) {
      mic.disabled = true;
      mic.title = 'Голос працює в Chrome або Edge';
      fb.textContent = 'Голос тут не працює — напиши відповідь. (Голос є в Chrome та Edge.)';
    } else {
      mic.addEventListener('click', () => {
        if (this.revealed) return;
        SFX.click();
        if (Voice.rec) { Voice.stop(); mic.classList.remove('listening'); return; }
        fb.className = 'riddle-feedback';
        fb.textContent = 'Слухаю тебе… Говори!';
        Voice.listen(
          (alts) => {
            input.value = alts[0];
            const hit = alts.find((a) => riddleCheck(j, a).ok);
            submit(hit || alts[0]);
          },
          (on) => mic.classList.toggle('listening', on),
          (err) => {
            mic.classList.remove('listening');
            fb.className = 'riddle-feedback warn';
            fb.textContent = err === 'not-allowed' || err === 'service-not-allowed'
              ? 'Мікрофон вимкнений. Дозволь його або напиши відповідь.'
              : err === 'no-speech' ? 'Я нічого не почула. Спробуй ще раз!'
              : err === 'network' ? 'Для голосу потрібен інтернет. Напиши відповідь!'
              : err === 'aborted' ? '' : 'Голос не вийшов. Напиши відповідь!';
          }
        );
      });
    }
    setTimeout(() => { if (!this.revealed) input.focus(); }, 100);
  },

  checkAnswer(text) {
    const j = this.current;
    const { fb, input } = this.ui || {};
    if (!j || j.k !== 'riddle' || this.revealed || !fb) return;
    if (!normText(text)) {
      fb.className = 'riddle-feedback warn';
      fb.textContent = 'Напиши або скажи відповідь. Я чекаю.';
      return;
    }
    const r = riddleCheck(j, text);
    if (r.ok) {
      this.revealed = true;
      Voice.stop();
      fb.className = 'riddle-feedback good';
      fb.textContent = pick(VOICE.praise);
      $('bonus-body').querySelector('.joke-answer').hidden = false;
      $('bonus-more').textContent = '🎤 Ще одне';
      input.disabled = true; this.ui.send.disabled = true; this.ui.mic.disabled = true;
      SFX.correct();
      this.finish(1);
      return;
    }
    this.tries++;
    SFX.soft();
    fb.className = 'riddle-feedback warn';
    const first = j.a.trim()[0].toUpperCase();
    if (this.tries >= 4) {
      this.revealed = true;
      fb.className = 'riddle-feedback';
      fb.textContent = 'Ну добре, відповідь — ось. Наступну вгадаєш!';
      $('bonus-body').querySelector('.joke-answer').hidden = false;
      $('bonus-more').textContent = '🎤 Ще одне';
      input.disabled = true; this.ui.send.disabled = true; this.ui.mic.disabled = true;
      this.finish(0);
      return;
    }
    let msg;
    if (r.dir) msg = r.dir === 'less' ? 'Забагато! Порахуй ще раз.' : 'Замало! Порахуй ще раз.';
    else if (r.near) msg = 'Майже! Ти вже близько.';
    else msg = pick(VOICE.riddleWrong);
    if (this.tries === 1) msg += ' Підказка: ' + j.h;
    else if (this.tries >= 3) msg += ` Починається на «${first}».`;
    fb.textContent = msg;
    input.select();
  },

  onMore() {
    if (this.plan && this.plan.type === 'joke') {
      if (this.current && this.current.k === 'riddle' && !this.revealed) {
        this.revealed = true;
        Voice.stop();
        if (this.ui) { this.ui.input.disabled = true; this.ui.send.disabled = true; this.ui.mic.disabled = true; this.ui.fb.textContent = ''; }
        $('bonus-body').querySelector('.joke-answer').hidden = false;
        $('bonus-more').textContent = '🎤 Ще одне';
        SFX.buy();
        celebrate(null, false);
        this.finish(0);
      } else {
        SFX.click();
        this.showJoke();
      }
    }
  },

  finish(reward) {
    if (this.finished) return;
    this.finished = true;
    this.reward = reward;
    $('bonus-next').hidden = false;
    if (reward > 0) { SFX.win(); celebrate(null, true); }
  },

  close(skipped) {
    this.cleanup();
    closeModal('modal-bonus');
    const cb = this.onDone;
    this.onDone = null;
    if (cb) cb(skipped ? 0 : this.reward);
  }
};

/* Міні-гра «Лопни кульки». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameBalloons(root, api) {
  const [s, d] = pick([[1, 1], [1, 1], [2, 2], [5, 5], [10, 10]]);
  const nums = Array.from({ length: 6 }, (_, i) => s + i * d);
  const field = el('div', 'balloon-field');
  root.appendChild(field);
  const colors = ['#ef5350', '#42a5f5', '#66bb6a', '#ffd54f', '#ba68c8', '#ff8a65'];
  let next = 0;
  shuffle(nums).forEach((v, i) => {
    const b = el('button', 'balloon', `<span>${v}</span>`);
    b.type = 'button';
    b.dataset.v = v;
    b.style.setProperty('--bc', colors[i % colors.length]);
    b.style.animationDelay = (i * 0.25) + 's';
    b.addEventListener('click', () => {
      if (b.classList.contains('pop')) return;
      if (v === nums[next]) {
        b.classList.add('pop');
        tone(500 + next * 80, 0, 0.2, 'triangle', 0.2);
        next++;
        if (next === nums.length) api.win('Усі кульки лопнули!');
        else api.say(`Чудово! Далі — ${nums[next]}`);
      } else {
        b.classList.remove('hint'); void b.offsetWidth; b.classList.add('hint');
        SFX.soft();
        api.say(`Спершу ${nums[next]}!`);
      }
    });
    field.appendChild(b);
  });
}

registerBonusGame({ id: 'balloons', order: 5, title: 'Лопни кульки', hint: 'Лопай від меншого до більшого.', run: gameBalloons });
})();

/* Міні-гра «Нагодуй {acc}». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameFeed(root, api) {
  const FOOD = ['🐭', '🐛', '🦗'];
  const JUNK = ['🍕', '🍦', '🧸', '🍭', '🍟', '🍩'];
  const owl = el('div', 'feed-owl', CHAR.def.icon);
  const count = el('div', 'feed-count', 'Нагодовано: 0 / 5');
  const row = el('div', 'feed-row');
  root.appendChild(owl); root.appendChild(count); root.appendChild(row);
  let fed = 0;
  function round() {
    row.innerHTML = '';
    const foods = shuffle(FOOD).slice(0, rnd(1, 2));
    const junk = shuffle(JUNK).slice(0, 4 - foods.length);
    shuffle(foods.concat(junk)).forEach((s) => {
      const b = el('button', 'feed-item', s);
      b.type = 'button';
      b.dataset.food = FOOD.includes(s) ? '1' : '0';
      b.addEventListener('click', () => {
        if (b.dataset.food === '1') {
          fed++;
          tone(600 + fed * 60, 0, 0.18, 'triangle', 0.2);
          count.textContent = `Нагодовано: ${fed} / 5`;
          owl.classList.remove('cheer'); void owl.offsetWidth; owl.classList.add('cheer');
          api.say('Ням-ням!');
          if (fed >= 5) api.win(cn('{nom} наїлася!')); else round();
        } else {
          b.classList.add('hint'); b.disabled = true;
          SFX.soft();
          api.say(cn('Ні-ні, це не для {gen}!'));
        }
      });
      row.appendChild(b);
    });
  }
  round();
}

registerBonusGame({ id: 'feed', order: 2, title: 'Нагодуй {acc}', hint: 'Тицяй на смаколики для {gen}.', run: gameFeed });
})();

/* Міні-гра «Знайди пари». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameMemory(root, api) {
  const syms = shuffle(['🍎', '🐱', '🚗', '🌟', '🐸', '🍓', '🎈', '🐟', '🍄', '🦋']).slice(0, 4);
  const grid = el('div', 'mem-grid');
  root.appendChild(grid);
  let first = null, lock = false, found = 0;
  shuffle(syms.concat(syms)).forEach((s) => {
    const b = el('button', 'mem-card', '❓');
    b.type = 'button';
    b.dataset.sym = s;
    b.addEventListener('click', () => {
      if (lock || b.classList.contains('open') || b.classList.contains('done')) return;
      SFX.click();
      b.classList.add('open');
      b.textContent = s;
      if (!first) { first = b; return; }
      if (first.dataset.sym === s) {
        first.classList.add('done'); b.classList.add('done');
        first = null; found++;
        tone(784, 0, 0.2, 'sine', 0.18);
        api.say(`Знайдено пар: ${found} з 4`);
        if (found === 4) api.win('Усі пари знайдено!');
      } else {
        lock = true;
        const a = first;
        first = null;
        api.later(() => {
          a.classList.remove('open'); a.textContent = '❓';
          b.classList.remove('open'); b.textContent = '❓';
          lock = false;
        }, 900);
      }
    });
    grid.appendChild(b);
  });
}

registerBonusGame({ id: 'memory', order: 1, title: 'Знайди пари', hint: 'Відкривай по дві картки.', run: gameMemory });
})();

/* Міні-гра «Де {nom}?». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameSeek(root, api) {
  const ROUNDS = 3;
  let round = 0;
  function setup() {
    root.innerHTML = '';
    const n = round < 2 ? 3 : 4;
    const hide = rnd(0, n - 1);
    root.appendChild(el('div', 'feed-count', `Раунд ${round + 1} з ${ROUNDS}`));
    const row = el('div', 'seek-row');
    for (let i = 0; i < n; i++) {
      const b = el('button', 'bush', '🌳');
      b.type = 'button';
      b.dataset.hide = i === hide ? '1' : '0';
      b.addEventListener('click', () => {
        if (b.disabled) return;
        if (i === hide) {
          b.textContent = CHAR.def.icon;
          b.classList.add('found');
          tone(784, 0, 0.25, 'sine', 0.2);
          row.querySelectorAll('button').forEach((x) => { x.disabled = true; });
          round++;
          api.say('Знайшов!');
          if (round >= ROUNDS) api.win(cn('Ти знайшов {acc}!'));
          else api.later(setup, 1000);
        } else {
          b.textContent = '🍃';
          b.disabled = true;
          SFX.soft();
          api.say('Тут нікого. Пошукай ще!');
        }
      });
      row.appendChild(b);
    }
    root.appendChild(row);
  }
  setup();
}

registerBonusGame({ id: 'seek', order: 6, title: 'Де {nom}?', hint: 'Знайди {acc} в кущах.', run: gameSeek });
})();

/* Міні-гра «Повтори за {ins}». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameSimon(root, api) {
  const COL = [['#ef5350', 262], ['#42a5f5', 330], ['#66bb6a', 392], ['#ffd54f', 523]];
  const LENS = [3, 4];
  const wrap = el('div', 'simon');
  root.appendChild(wrap);
  const pads = COL.map((c, i) => {
    const b = el('button', 'simon-pad');
    b.type = 'button';
    b.style.setProperty('--pad', c[0]);
    b.dataset.i = i;
    wrap.appendChild(b);
    return b;
  });
  let seq = [], pos = 0, round = 0, accepting = false;
  Bonus.state.simon = () => seq.slice();
  function flash(i) {
    pads[i].classList.add('lit');
    tone(COL[i][1], 0, 0.35, 'sine', 0.2);
    api.later(() => pads[i].classList.remove('lit'), 380);
  }
  function play() {
    accepting = false;
    api.say('Дивись уважно!');
    seq.forEach((v, k) => api.later(() => flash(v), 700 + k * 650));
    api.later(() => { accepting = true; pos = 0; api.say('Тепер ти!'); }, 700 + seq.length * 650);
  }
  function newRound() {
    seq = Array.from({ length: LENS[round] }, () => rnd(0, 3));
    play();
  }
  pads.forEach((p, i) => p.addEventListener('click', () => {
    if (!accepting) return;
    flash(i);
    if (i === seq[pos]) {
      pos++;
      if (pos === seq.length) {
        accepting = false;
        round++;
        if (round >= LENS.length) api.win('Яка пам’ять!');
        else { api.say('Чудово! Ще раз.'); api.later(newRound, 1000); }
      }
    } else {
      accepting = false;
      api.say('Майже! Дивись ще раз.');
      api.later(play, 1000);
    }
  }));
  newRound();
}

registerBonusGame({ id: 'simon', order: 3, title: 'Повтори за {ins}', hint: 'Дивись, слухай і повтори.', run: gameSimon });
})();

/* Міні-гра «Збери зірочки». order — місце в черзі ігор (НЕ МІНЯТИ: від нього залежить, яка гра після якого підрівня). */
(() => {
function gameStars(root, api) {
  const field = el('div', 'star-field');
  const count = el('div', 'feed-count', '⭐ 0 / 8');
  root.appendChild(count); root.appendChild(field);
  let n = 0;
  const slots = shuffle(Array.from({ length: 8 }, (_, i) => i));
  slots.forEach((s, idx) => {
    const b = el('button', 'sky-star', '⭐');
    b.type = 'button';
    b.style.left = (4 + (s % 4) * 24 + rnd(0, 6)) + '%';
    b.style.top = (6 + Math.floor(s / 4) * 46 + rnd(0, 10)) + '%';
    b.style.animationDelay = (idx * 0.2) + 's';
    b.addEventListener('click', () => {
      if (b.classList.contains('gone')) return;
      b.classList.add('gone');
      n++;
      tone(440 + n * 70, 0, 0.22, 'sine', 0.2);
      count.textContent = `⭐ ${n} / 8`;
      if (n === 8) api.win('Усі зірочки зібрано!');
    });
    field.appendChild(b);
  });
}

registerBonusGame({ id: 'stars', order: 4, title: 'Збери зірочки', hint: 'Торкнись усіх зірочок.', run: gameStars });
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

/* Розпізнавання відповіді на загадку (текст або голос): нормалізація, допуск 1 літери, числа словами. */
const NUM_WORDS = { 'нуль': 0, 'один': 1, 'одна': 1, 'два': 2, 'дві': 2, 'три': 3, 'чотири': 4, 'пять': 5, 'шість': 6, 'сім': 7, 'вісім': 8, 'девять': 9, 'десять': 10 };

const normText = (t) => String(t).toLowerCase().replace(/[’'`ʼ]/g, '').replace(/[^a-zа-яіїєґ0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (t) => normText(t).split(' ').filter(Boolean);

function commonPrefix(a, b) { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return i; }

function lev1(a, b) {                     /* чи різняться слова не більш ніж на 1 літеру */
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  const [l, s] = a.length > b.length ? [a, b] : [b, a];
  return l.slice(i + 1) === s.slice(i);
}

function wordMatches(w, ok) {
  if (ok.length <= 2 || /^\d+$/.test(ok)) return w === ok;
  if (commonPrefix(w, ok) >= Math.max(3, ok.length - 2)) return true;
  return ok.length >= 5 && w.length >= 5 && lev1(w, ok);
}

function riddleCheck(riddle, text) {
  const ws = words(text);
  const oks = riddle.ok.map(normText);
  if (ws.some((w) => oks.some((o) => wordMatches(w, o)))) return { ok: true };
  let num = null;
  ws.forEach((w) => { if (/^\d+$/.test(w)) num = Number(w); else if (w in NUM_WORDS) num = NUM_WORDS[w]; });
  if (riddle.n !== undefined && num !== null) return { ok: false, dir: num > riddle.n ? 'less' : 'more' };
  const near = ws.some((w) => oks.some((o) => o.length > 3 && w.length > 2 && commonPrefix(w, o) >= 2));
  return { ok: false, near };
}

/* ---------- Голосове введення (Web Speech API; найкраще в Chrome і Edge) ---------- */
const Voice = {
  rec: null,
  supported() { return !!(window.SpeechRecognition || window.webkitSpeechRecognition); },
  stop() { if (this.rec) { try { this.rec.abort(); } catch (e) { /* нічого */ } this.rec = null; } },
  listen(onText, onState, onError) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    this.stop();
    const r = new Rec();
    this.rec = r;
    r.lang = 'uk-UA';
    r.interimResults = false;
    r.maxAlternatives = 5;
    r.onstart = () => onState(true);
    r.onend = () => { onState(false); if (this.rec === r) this.rec = null; };
    r.onerror = (e) => onError(e.error);
    r.onresult = (e) => {
      const alts = [];
      for (let i = 0; i < e.results[0].length; i++) alts.push(e.results[0][i].transcript);
      onText(alts);
    };
    try { r.start(); } catch (err) { onError('start'); }
    setTimeout(() => { if (this.rec === r) { try { r.stop(); } catch (e) { /* нічого */ } } }, 9000);
  }
};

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

  /* ----- лише для Сови (жіночий рід, філософська іронія) ----- */
  registerGreetings('owl', [
    'О, прийшов! А я вже думала — це вітер.',
    'Привіт! Я тут філософствую. Приєднуйся, але ненадовго.',
    'Знаєш, коли сови сплять? Коли хочуть. Ото ж.',
    'Мудрість — штука проста: менше крику, більше думання.',
    'Привіт! Я сьогодні така мудра, що аж страшно.',
    'Ух-ух! Це я так вітаюсь. Нормально ж?',
    'Бачила вві сні цифри. Вони казали «привіт».',
    'Голова в мене крутиться на всі боки. Це не від математики.',
    'Ну що, мудрішатимемо? Така в нас порода — розумники.',
    'Привіт, пташеня! Ходи сюди, я тебе навчу... дечому.',
    'Знаєш, чому я мудра? Бо вчасно мовчу. Іноді.',
    'Гніздо прибрала, зірочки порахувала. Тепер можна й до справ.',
    'Уночі я читаю, вдень розповідаю. Тому й розумна.',
    'Я Сова. Мені все одно, а тобі — привіт!'
  ]);
  /* ----- лише для Лисеняти ----- */
  registerGreetings('fox', [
    'Привіт! Хвіст — кажуть, найрозумніша частина мене.',
    'Нюх підказує: сьогодні буде багато зірочок.',
    'Розвідую, де найсмачніші завдання!',
    'Лисяча хитрість номер один: думати перед відповіддю.',
    'Хвостом махаю — це я так радію!',
    'Привіт! Мої вуха чули, що ти приходиш.',
    'У лісі кажуть: хто вчиться, той не ховається. Привіт!',
    'Зірочки охороняю, нічого не чіпаю. Чесне лисяче!',
    'Нора в мене затишна, але з тобою цікавіше.',
    'Принюхуюсь до пригод: пахнуть цікаво!',
    'Хитрість — це коли розумний і трохи жартівливий.',
    'Рудий — колір бадьорості. Принаймні, так кажуть у лісі.'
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
  $('btn-refresh').addEventListener('click', async () => {
    SFX.click();
    try {
      if (navigator.serviceWorker) (await navigator.serviceWorker.getRegistrations()).forEach((r) => r.unregister());
      if (window.caches) (await caches.keys()).forEach((k) => caches.delete(k));
    } catch (e) { /* без кешу теж працює */ }
    setTimeout(() => location.reload(), 300);
  });
  $('btn-export').addEventListener('click', () => { SFX.click(); exportProgress(); });
  $('btn-import').addEventListener('click', () => { SFX.click(); $('file-import').click(); });
  $('file-import').addEventListener('change', (e) => { importProgress(e.target.files[0]); e.target.value = ''; });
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
function renderTaskMedia(t) {
  stopTaskAudio();
  const box = $('task-media');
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
  const nudge = homeShareNudge();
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
  offerWinShare({ grew, fresh, opened, course: lv, sectionDone: k === subsOf(lv) && !prevBest, starsBefore, starsNow: totalStars(), newLevel: !wasOpen && nowOpen ? k + 1 : 0 });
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
  Bonus.run(G.level, G.sub, (reward) => {
    if (reward > 0) { G.earnedNow += reward; addReward(reward, null); $('win-stars').textContent = G.earnedNow; }
    G.bonusDone = true;
    refreshWinButtons();
    openModal('modal-win');
    say(lineOf(VOICE.bonusBack));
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

/* кнопка меню в шапці: «🦉 Оля ▾» */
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

/* ---------- Єдине меню гравця: гравці · прогрес · поділитися · для батьків · колір сайту ---------- */
function renderMeMenu() {
  const m = $('menu-me');
  m.innerHTML = '';
  const item = (icon, label, fn, cls) => {
    const b = famText('button', 'dd-item' + (cls ? ' ' + cls : ''), `${icon} ${label}`);
    b.type = 'button';
    b.addEventListener('click', () => { ddClose(); fn(); });
    return b;
  };
  m.appendChild(famText('div', 'dd-title', 'Хто грає'));
  const cur = profCurrent();
  profStore().list.forEach((p) => {
    const sm = profSummary(p.id);
    const b = item(p.ava, `${profName(p)}${sm.has ? ' · ⭐ ' + sm.stars : ''}${p.id === cur ? ' ✓' : ''}`, () => { if (p.id !== cur) profSwitch(p.id); }, p.id === cur ? 'on' : '');
    m.appendChild(b);
  });
  if (profStore().list.length < PROFILES_MAX) m.appendChild(item('➕', 'Новий гравець', () => famOpen('create')));
  m.appendChild(famText('hr', 'dd-sep', ''));
  m.appendChild(item('💾', 'Мій прогрес (зберегти / завантажити)', () => openProgress()));
  const msg = famText('div', 'fr-msg dd-msg', '');
  msg.setAttribute('role', 'status');
  const sh = famText('button', 'dd-item', '📤 Поділитися героєм');
  sh.type = 'button';
  sh.addEventListener('click', (e) => { e.stopPropagation(); shareInvite({ kind: 'manual' }, msg); });
  m.appendChild(sh);
  m.appendChild(msg);
  m.appendChild(item('🔒', 'Для батьків', () => { FAM.unlocked = false; FAM.gate = null; famOpen('gate'); }));
  m.appendChild(famText('hr', 'dd-sep', ''));
  m.appendChild(famText('div', 'dd-title', '🎨 Колір сайту'));
  m.appendChild(themePickerRow());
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
  refreshCharacter(false);
  bindEvents();
  initShop();
  initStatus();
  initFriends();
  initInvite();
  initProgressUI();
  initTheme();
  initDropdowns();
  initHome();
  initFamily();
  showScreen('home');
  $('btn-sound').setAttribute('aria-pressed', String(G.soundOn));
  $('btn-sound').textContent = G.soundOn ? '🔊' : '🔇';
}

init();
