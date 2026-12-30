'use strict';
chunkBegin();
{
/* src/courses/math1_forest.js */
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

/* src/levels/math1_forest_21.js */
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

}
chunkEnd();
