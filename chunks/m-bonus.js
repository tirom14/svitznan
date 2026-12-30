'use strict';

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
