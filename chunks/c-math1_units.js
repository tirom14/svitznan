'use strict';
chunkBegin();
{
/* src/courses/math1_units.js */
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

/* src/levels/math1_units_21.js */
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

}
chunkEnd();
