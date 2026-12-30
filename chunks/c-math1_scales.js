'use strict';
chunkBegin();
{
/* src/courses/math1_scales.js */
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

/* src/levels/math1_scales_21.js */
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

}
chunkEnd();
