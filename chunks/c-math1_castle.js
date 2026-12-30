'use strict';
chunkBegin();
{
/* src/courses/math1_castle.js */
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

/* src/levels/math1_castle_21.js */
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

}
chunkEnd();
