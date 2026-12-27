/* Spielablauf, Übungen und Oberfläche */
import { initAudio, play, setSound, setMusic } from './sound.js';

const C = window.Chess;
const $ = id => document.getElementById(id);
const LEVEL_NAMES = ['Anfänger', 'Fortgeschritten', 'Vereinsspieler', 'Profi'];
const LEVEL_TEXT = [
  'Macht Fehler und übersieht vieles. Zum Kennenlernen.',
  'Denkt einen Zug voraus und nimmt, was du stehen lässt.',
  'Rechnet Taktiken mehrere Züge tief.',
  'Volle Rechenzeit mit Eröffnungsbuch.'
];

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('schach.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('schach.' + k, JSON.stringify(v)); } catch { /* ohne Speicher spielbar */ } }
};
const cfg = Object.assign({ mode: 'game', level: 0, color: 'w', coach: true, sound: true, music: true, gfx: 'auto' }, store.get('cfg', {}));
const solved = new Set(store.get('solved', []));

/* ---------- Ansicht: 3D, sparsames 3D oder flaches Brett ---------- */
const mobile = matchMedia('(pointer: coarse)').matches;
async function createScene() {
  const stage = $('stage');
  if (cfg.gfx !== '2d') {
    try {
      const timeout = new Promise((_, no) => setTimeout(() => no(new Error('Die 3D-Bibliothek lädt zu langsam')), 25000));
      const { Scene } = await Promise.race([import('./scene.js'), timeout]);
      const lite = cfg.gfx === 'lite' || (cfg.gfx === 'auto' && mobile);
      return { scene: new Scene(stage, { lite, onLost: () => downgrade(lite) }) };
    } catch (e) {
      console.warn(e);
      stage.textContent = '';
      const why = /webgl|context/i.test(e.message) ? 'Dein Browser stellt gerade kein WebGL bereit' : `3D ließ sich nicht laden (${e.message})`;
      return { scene: await flat(stage), why: `${why}. Du spielst auf dem 2D-Brett.` };
    }
  }
  return { scene: await flat(stage) };
}
async function flat(stage) {
  const { Scene2D } = await import('./scene2d.js');
  return new Scene2D(stage);
}
// Grafikspeicher verloren: eine Stufe sparsamer neu laden (die Partie ist gespeichert)
function downgrade(wasLite) {
  cfg.gfx = wasLite ? '2d' : 'lite';
  store.set('cfg', cfg);
  location.reload();
}
const { scene, why } = await createScene();
$('loading').remove();
let game = null;        // { mode, pos, start, moves, sans, human, level, scen, left, over, busy }
let worker = null, pending = null, seq = 0;

/* ---------- Rechenkern im Hintergrund ---------- */
function ask(msg) {
  if (!worker) spawn();
  const id = ++seq;
  return new Promise(resolve => { pending = { id, resolve }; worker.postMessage({ ...msg, id }); });
}
function spawn() {
  const done = result => { if (pending) { const p = pending; pending = null; p.resolve(result); } };
  const fallback = () => ({
    postMessage(d) {
      setTimeout(() => {
        const pos = new C.Position(d.start), hist = [];
        const moves = d.type === 'judge' ? d.moves.slice(0, -1) : d.moves;
        for (const u of moves) { pos.make(pos.find(u)); hist.push(u); }
        let r;
        if (d.type === 'judge') r = C.judge(pos, d.moves[d.moves.length - 1]);
        else if (d.type === 'hint') r = C.uci(new C.Searcher(pos).root(30, 1200, false)[0].m);
        else { const m = C.chooseMove(pos, d.level, d.start === C.START ? hist : null); r = m && C.uci(m); }
        if (pending && pending.id === d.id) done(r);
      }, 60);
    },
    terminate() {}
  });
  try {
    worker = new Worker('engine.js');
    worker.onmessage = e => { if (pending && pending.id === e.data.id) done(e.data.result); };
    worker.onerror = e => {
      e.preventDefault();
      worker = fallback();
      if (pending) worker.postMessage(pending.msg);
    };
    const post = worker.postMessage.bind(worker);
    worker.postMessage = m => { if (pending) pending.msg = m; post(m); };
  } catch { worker = fallback(); }
}
function abort() {
  if (pending && worker) { worker.terminate(); worker = null; }
  pending = null;
}

/* ---------- Anzeige ---------- */
function say(text, tone = '') {
  const el = $('status');
  el.textContent = text; el.dataset.tone = tone;
}
function coach(text, tone = '') {
  const el = $('coach');
  el.textContent = text || ''; el.dataset.tone = tone;
}
function thinking(v) { $('thinking').hidden = !v; }
function renderMoves() {
  const g = game;
  if (!g || g.mode !== 'game') { $('moves').textContent = g && g.scen ? g.scen.goal : ''; return; }
  let out = '';
  g.sans.forEach((s, i) => { out += (i % 2 ? '' : `${i / 2 + 1}. `) + s + ' '; });
  $('moves').textContent = out || 'Noch kein Zug';
  $('moves').scrollLeft = 1e6;
}
function renderButtons() {
  const g = game, mine = g && !g.busy && !g.over && g.pos.turn === g.human;
  $('btn-undo').hidden = !g || g.mode !== 'game';
  $('btn-next').hidden = !g || g.mode !== 'train';
  $('btn-retry').hidden = !g || g.mode !== 'train';
  $('btn-hint').disabled = !mine;
  $('btn-undo').disabled = !g || g.busy || !g.moves.length || (g.moves.length === 1 && g.human < 0);
}
function setEnabled() {
  scene.enabled = !!game && !game.busy && !game.over && game.pos.turn === game.human && $('menu').hidden;
  renderButtons();
}
function save() {
  if (game && game.mode === 'game') store.set('game', game.over ? null : { moves: game.moves, human: game.human, level: game.level });
}

/* ---------- Ablauf ---------- */
async function newGame(opts) {
  abort();
  const human = opts.human;
  const g = game = { mode: 'game', pos: new C.Position(), start: C.START, moves: [], sans: [], human, level: opts.level, busy: true, over: false };
  for (const u of opts.moves || []) {
    const m = g.pos.find(u);
    if (!m) break;
    g.sans.push(g.pos.san(m)); g.pos.make(m); g.moves.push(u);
  }
  await begin(g, `Partie · ${LEVEL_NAMES[g.level]}`);
}
async function startScenario(i) {
  abort();
  const s = window.SCENARIOS[i];
  const pos = new C.Position(s.fen);
  const g = game = { mode: 'train', pos, start: s.fen, moves: [], sans: [], human: pos.turn, level: s.level, scen: s, index: i, left: s.mate || 1, busy: true, over: false };
  await begin(g, s.title);
}
async function begin(g, title) {
  $('menu').hidden = true;
  $('promo').hidden = true;
  scene.idle = false; scene.enabled = false;
  $('title').textContent = title;
  coach(''); thinking(false);
  say(g.human > 0 ? 'Du führst Weiß' : 'Du führst Schwarz');
  renderMoves(); renderButtons();
  scene.setPosition(g.pos.b, !g.moves.length);
  play('start');
  const turning = scene.rotateTo(g.human < 0);
  if ((g.human < 0) !== (Math.abs(scene.board.rotation.y - Math.PI) < 0.01)) play('rotate');
  await turning;
  await wait(g.moves.length ? 100 : 1600);
  if (g !== game) return;
  g.busy = false;
  next(g);
}
const wait = ms => new Promise(r => setTimeout(r, ms));

function next(g) {
  if (g !== game) return;
  const st = g.pos.status();
  scene.showCheck(st === 'check' || st === 'mate' ? g.pos.kings[g.pos.turn > 0 ? 0 : 1] : null);
  if (g.mode === 'game' && st !== 'play' && st !== 'check') return finish(g, st);
  if (g.pos.turn === g.human) {
    if (g.mode === 'train') say(g.scen.mate > 1 ? `Dein Zug · Matt in ${g.left}` : 'Dein Zug');
    else say(st === 'check' ? 'Schach! Schütze deinen König' : 'Dein Zug', st === 'check' ? 'bad' : '');
    setEnabled();
  } else computerMove(g);
}

async function computerMove(g) {
  g.busy = true; setEnabled(); thinking(true);
  say('Der Gegner überlegt');
  const t0 = Date.now();
  const u = await ask({ type: 'move', start: g.start, moves: g.moves, level: g.level });
  await wait(Math.max(0, 600 - (Date.now() - t0)));
  if (g !== game) return;
  thinking(false);
  await perform(g, g.pos.find(u));
  if (g !== game) return;
  g.busy = false; save(); next(g);
}

async function perform(g, m) {
  const san = g.pos.san(m);
  g.sans.push(san); g.moves.push(C.uci(m));
  g.pos.make(m);
  play('lift');
  renderMoves();
  await scene.animateMove(m, () => {
    play(m.cap ? 'capture' : m.flags & C.F_CASTLE ? 'castle' : 'move');
    if (m.promo) play('promote');
    if (san.endsWith('+')) play('check');
  });
  if (g !== game) return;
  scene.showLast(m.from, m.to);
}

async function humanMove(g, m) {
  g.busy = true; setEnabled(); coach('');
  if (g.mode === 'train') return trainMove(g, m);
  const before = g.moves.slice();
  await perform(g, m);
  if (g !== game) return;
  save();
  const st = g.pos.status();
  if (cfg.coach && st !== 'mate') {
    say('Dein Trainer prüft den Zug'); thinking(true);
    const r = await ask({ type: 'judge', start: g.start, moves: before.concat(C.uci(m)) });
    if (g !== game) return;
    thinking(false);
    if (r.loss >= 250) { coach(`Grober Fehler. Stärker war ${r.best}. Mit „Zurück“ versuchst du es neu.`, 'bad'); play('bad'); }
    else if (r.loss >= 100) coach(`Ungenau. Besser war ${r.best}.`, 'warn');
    else if (r.bestUci === C.uci(m)) coach('Ausgezeichnet, das war der beste Zug.', 'good');
    else coach('Solider Zug.', 'good');
  }
  g.busy = false;
  next(g);
}

async function trainMove(g, m) {
  const s = g.scen, u = C.uci(m);
  const right = s.mate ? C.matesWithin(g.pos, m, g.left) : s.sol.includes(u);
  await perform(g, m);
  if (g !== game) return;
  if (!right) {
    play('bad'); say('Das war noch nicht die Lösung', 'bad');
    coach(s.hint, 'warn');
    await wait(1100);
    if (g !== game) return;
    g.pos.unmake(); g.moves.pop(); g.sans.pop();
    scene.setPosition(g.pos.b, false);
    g.busy = false; next(g);
    return;
  }
  const st = g.pos.status();
  if (!s.mate || st === 'mate') {
    g.over = true; g.busy = false; thinking(false);
    solved.add(g.index); store.set('solved', [...solved]);
    say('Gemeistert!', 'good'); coach(st === 'mate' ? 'Schachmatt.' : 'Genau dieser Zug.', 'good');
    setEnabled();
    if (st === 'mate') {
      await scene.topple(g.pos.kings[g.pos.turn > 0 ? 0 : 1]);
    }
    if (g !== game) return;
    play('victory'); scene.celebrate(g.human);
    return;
  }
  play('good'); coach('Richtig. Führe den Angriff zu Ende.', 'good');
  g.left--;
  await wait(500);
  if (g !== game) return;
  const reply = C.bestDefence(g.pos, g.left);
  await perform(g, reply);
  if (g !== game) return;
  g.busy = false; next(g);
}

async function finish(g, st) {
  g.over = true; g.busy = false; save(); setEnabled(); thinking(false);
  if (st === 'mate') {
    const won = g.pos.turn !== g.human;
    say(won ? 'Schachmatt. Du hast gesiegt!' : 'Schachmatt. Der Gegner siegt.', won ? 'good' : 'bad');
    await scene.topple(g.pos.kings[g.pos.turn > 0 ? 0 : 1]);
    if (g !== game) return;
    play(won ? 'victory' : 'defeat'); scene.celebrate(-g.pos.turn);
  } else {
    const why = { stalemate: 'Patt', fifty: '50-Züge-Regel', repetition: 'dreifache Stellungswiederholung', material: 'zu wenig Material' }[st];
    say(`Remis: ${why}`, 'warn'); play('check');
  }
}

/* ---------- Eingabe ---------- */
// Nur ziehbare Figuren: so verdeckt z. B. der eingesperrte König keinen Bauern hinter sich
scene.canSelect = sq => sq != null && !!game && game.pos.b[sq] * game.human > 0 && game.pos.legal().some(m => m.from === sq);
scene.onTap = (hit, kind) => {
  const g = game;
  if (!g || g.busy || g.over) return;
  const sel = scene.selected ? scene.selected.userData.square : null;
  if (sel != null) {
    const legal = g.pos.legal().filter(m => m.from === sel);
    for (const sq of [hit.piece, hit.ground]) {
      const options = legal.filter(m => m.to === sq);
      if (options.length) return options[0].promo ? choosePromotion(g, options) : humanMove(g, options[0]);
    }
  }
  if (kind === 'drop') return;
  const own = [hit.piece, hit.ground].find(scene.canSelect);
  if (own == null || (kind === 'tap' && own === sel)) return scene.deselect();
  const targets = g.pos.legal().filter(m => m.from === own).map(m => ({ to: m.to, capture: !!m.cap }));
  scene.select(own, targets); play('select');
};
function choosePromotion(g, options) {
  scene.enabled = false;
  $('promo').hidden = false;
  $('promo').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    $('promo').hidden = true;
    if (g === game) humanMove(g, options.find(m => m.promo === +b.dataset.p));
  };
}

$('btn-hint').onclick = async () => {
  const g = game;
  if (!g || g.busy || g.over) return;
  g.busy = true; scene.deselect(); setEnabled(); thinking(true);
  let u;
  if (g.mode === 'train') {
    u = g.scen.mate ? C.uci(C.canMate(g.pos, g.left)) : g.scen.sol[0];
    coach(g.scen.hint, 'warn');
  } else {
    u = await ask({ type: 'hint', start: g.start, moves: g.moves });
    if (g === game) coach(`Vorschlag: ${g.pos.san(g.pos.find(u))}`, 'good');
  }
  if (g !== game) return;
  thinking(false); g.busy = false; setEnabled();
  const m = g.pos.find(u);
  scene.showHint(m.from, m.to); play('select');
};
$('btn-undo').onclick = () => {
  const g = game;
  if (!g || g.busy || !g.moves.length) return;
  do { g.pos.unmake(); g.moves.pop(); g.sans.pop(); } while (g.moves.length && g.pos.turn !== g.human);
  g.over = false;
  scene.setPosition(g.pos.b, false);
  coach(''); renderMoves(); save(); play('move'); next(g);
};
$('btn-retry').onclick = () => game && startScenario(game.index);
$('btn-next').onclick = () => game && startScenario((game.index + 1) % window.SCENARIOS.length);
$('btn-menu').onclick = () => openMenu();

/* ---------- Menü ---------- */
function openMenu() {
  $('menu').hidden = false;
  scene.idle = true; scene.enabled = false;
  renderMenu();
}
function renderMenu() {
  for (const b of document.querySelectorAll('[data-set]')) {
    const [k, v] = b.dataset.set.split(':');
    b.setAttribute('aria-pressed', String(String(cfg[k]) === v));
  }
  $('game-options').hidden = cfg.mode !== 'game';
  $('btn-start').hidden = cfg.mode !== 'game';
  $('train-options').hidden = cfg.mode !== 'train';
  $('level-text').textContent = LEVEL_TEXT[cfg.level];
  $('btn-close').hidden = !game;
  const saved = store.get('game', null);
  $('btn-resume').hidden = !(cfg.mode === 'game' && saved && saved.moves.length && !(game && game.mode === 'game' && !game.over));
  const list = $('scen-list');
  list.textContent = '';
  window.SCENARIOS.forEach((s, i) => {
    if (s.level !== cfg.level) return;
    const b = document.createElement('button');
    b.className = 'scen' + (solved.has(i) ? ' done' : '');
    b.innerHTML = '<strong></strong><span></span>';
    b.firstChild.textContent = s.title + (solved.has(i) ? ' ✓' : '');
    b.lastChild.textContent = s.goal;
    b.onclick = () => startScenario(i);
    list.appendChild(b);
  });
  $('progress').textContent = `${solved.size} von ${window.SCENARIOS.length} Übungen gemeistert`;
}
$('menu').addEventListener('click', e => {
  const b = e.target.closest('[data-set]');
  if (!b) return;
  const [k, v] = b.dataset.set.split(':');
  if (k === 'gfx' && cfg.gfx === v) return;
  cfg[k] = k === 'level' ? +v : v;
  store.set('cfg', cfg); renderMenu(); play('select');
  if (k === 'gfx') location.reload();
});
$('btn-start').onclick = () => {
  const human = cfg.color === 'r' ? (Math.random() < 0.5 ? 1 : -1) : cfg.color === 'w' ? 1 : -1;
  newGame({ human, level: cfg.level });
};
$('btn-resume').onclick = () => { const s = store.get('game'); newGame(s); };
$('btn-close').onclick = () => { $('menu').hidden = true; scene.idle = false; setEnabled(); };

function toggle(id, key, apply) {
  const b = $(id);
  const paint = () => b.setAttribute('aria-pressed', String(cfg[key]));
  b.onclick = () => { cfg[key] = !cfg[key]; store.set('cfg', cfg); paint(); apply(cfg[key]); };
  paint(); apply(cfg[key]);
}
toggle('btn-sound', 'sound', setSound);
toggle('btn-music', 'music', setMusic);
toggle('btn-coach', 'coach', v => { if (!v) coach(''); });
// Browser erlauben Ton erst nach einer Berührung
addEventListener('pointerdown', initAudio, { capture: true });

openMenu();
if (why) coach(why, 'warn');
// Stellung über Neuladen der Seite hinweg behalten
window.claude?.hot?.snapshot(() => ({ live: game && game.mode === 'game' && !game.over, index: game && game.mode === 'train' ? game.index : null }));
const restore = d => {
  if (d && d.live && store.get('game')) newGame(store.get('game'));
  else if (d && d.index != null) startScenario(d.index);
};
window.claude?.hot?.ready ? window.claude.hot.ready(restore) : restore(window.claude?.hot?.data);
window.__trainer = { scene, get game() { return game; } };
