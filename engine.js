/* Schach-Regelwerk und Suchmaschine. Läuft im Fenster, im Web Worker und in Node. */
(function (root) {
'use strict';
const P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6;
const CHARS = ' pnbrqk';
const KN = [-33, -31, -18, -14, 14, 18, 31, 33];
const DIAG = [-17, -15, 15, 17];
const ORTH = [-16, -1, 1, 16];
const ALL = DIAG.concat(ORTH);
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const F_EP = 1, F_CASTLE = 2, F_DOUBLE = 4;

let seed = 1804289383;
const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; };
const zp = [], ze = [], zc = [];
for (let i = 0; i < 13 * 128; i++) zp.push([rnd(), rnd()]);
for (let i = 0; i < 128; i++) ze.push([rnd(), rnd()]);
for (let i = 0; i < 16; i++) zc.push([rnd(), rnd()]);
const zs = [rnd(), rnd()];

const CASTLE_MASK = new Array(128).fill(15);
CASTLE_MASK[0] = 13; CASTLE_MASK[4] = 12; CASTLE_MASK[7] = 14;
CASTLE_MASK[112] = 7; CASTLE_MASK[116] = 3; CASTLE_MASK[119] = 11;

// Index: rank*16 + file, a1 = 0
const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
const sqIndex = n => (n.charCodeAt(1) - 49) * 16 + (n.charCodeAt(0) - 97);
const uci = m => sqName(m.from) + sqName(m.to) + (m.promo ? CHARS[m.promo] : '');

class Position {
  constructor(fen) { this.load(fen || START); }
  load(fen) {
    const [pl, turn, cast, ep, half, full] = fen.split(/\s+/);
    this.b = new Int8Array(128);
    this.kings = [0, 0];
    let r = 7, f = 0;
    for (const c of pl) {
      if (c === '/') { r--; f = 0; }
      else if (c >= '1' && c <= '8') f += +c;
      else {
        const t = CHARS.indexOf(c.toLowerCase());
        const col = c === c.toLowerCase() ? -1 : 1;
        this.b[r * 16 + f] = t * col;
        if (t === K) this.kings[col > 0 ? 0 : 1] = r * 16 + f;
        f++;
      }
    }
    this.turn = turn === 'b' ? -1 : 1;
    this.castle = 0;
    if (cast && cast.includes('K')) this.castle |= 1;
    if (cast && cast.includes('Q')) this.castle |= 2;
    if (cast && cast.includes('k')) this.castle |= 4;
    if (cast && cast.includes('q')) this.castle |= 8;
    this.ep = ep && ep !== '-' ? sqIndex(ep) : -1;
    this.half = +half || 0;
    this.full = +full || 1;
    this.stack = [];
    this.h1 = 0; this.h2 = 0;
    for (let s = 0; s < 128; s++) if (!(s & 0x88) && this.b[s]) this.xorPiece(this.b[s], s);
    this.h1 ^= zc[this.castle][0]; this.h2 ^= zc[this.castle][1];
    if (this.ep >= 0) { this.h1 ^= ze[this.ep][0]; this.h2 ^= ze[this.ep][1]; }
    if (this.turn < 0) { this.h1 ^= zs[0]; this.h2 ^= zs[1]; }
  }
  xorPiece(p, s) { const z = zp[(p + 6) * 128 + s]; this.h1 ^= z[0]; this.h2 ^= z[1]; }
  key() { return (this.h1 >>> 0) * 2097152 + ((this.h2 >>> 0) & 2097151); }
  fen() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) { out += e; e = 0; }
        out += p > 0 ? CHARS[p].toUpperCase() : CHARS[-p];
      }
      if (e) out += e;
      if (r) out += '/';
    }
    const c = (this.castle & 1 ? 'K' : '') + (this.castle & 2 ? 'Q' : '') + (this.castle & 4 ? 'k' : '') + (this.castle & 8 ? 'q' : '');
    return `${out} ${this.turn > 0 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
  }
  attacked(s, by) {
    const b = this.b;
    for (const d of by > 0 ? [-15, -17] : [15, 17]) { const t = s + d; if (!(t & 0x88) && b[t] === P * by) return true; }
    for (const d of KN) { const t = s + d; if (!(t & 0x88) && b[t] === N * by) return true; }
    for (const d of ALL) { const t = s + d; if (!(t & 0x88) && b[t] === K * by) return true; }
    for (const d of DIAG) for (let t = s + d; !(t & 0x88); t += d) if (b[t]) { if (b[t] === B * by || b[t] === Q * by) return true; break; }
    for (const d of ORTH) for (let t = s + d; !(t & 0x88); t += d) if (b[t]) { if (b[t] === R * by || b[t] === Q * by) return true; break; }
    return false;
  }
  inCheck(side) { side = side || this.turn; return this.attacked(this.kings[side > 0 ? 0 : 1], -side); }
  pseudo(capturesOnly) {
    const b = this.b, us = this.turn, out = [];
    const add = (from, to, flags, promo) => out.push({ from, to, flags: flags || 0, promo: promo || 0, piece: b[from], cap: flags & F_EP ? -us * P : b[to] });
    for (let s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      const p = b[s];
      if (p * us <= 0) continue;
      const t = p * us;
      if (t === P) {
        const fwd = 16 * us, last = us > 0 ? 7 : 0, first = us > 0 ? 1 : 6;
        const push = (to, flags) => {
          if ((to >> 4) === last) for (const pr of [Q, R, B, N]) add(s, to, flags, pr);
          else add(s, to, flags);
        };
        const one = s + fwd;
        if (!(one & 0x88) && !b[one] && (!capturesOnly || (one >> 4) === last)) {
          push(one, 0);
          if ((s >> 4) === first && !b[one + fwd] && !capturesOnly) add(s, one + fwd, F_DOUBLE);
        }
        for (const d of [fwd - 1, fwd + 1]) {
          const to = s + d;
          if (to & 0x88) continue;
          if (b[to] * us < 0) push(to, 0);
          else if (to === this.ep) add(s, to, F_EP);
        }
      } else if (t === N || t === K) {
        for (const d of t === N ? KN : ALL) {
          const to = s + d;
          if (to & 0x88) continue;
          if (b[to] * us < 0 || (!b[to] && !capturesOnly)) add(s, to);
        }
        if (t === K && !capturesOnly) {
          const home = us > 0 ? 4 : 116, bit = us > 0 ? 1 : 4;
          if (s === home && !this.attacked(home, -us)) {
            if (this.castle & bit && b[home + 3] === R * us && !b[home + 1] && !b[home + 2] && !this.attacked(home + 1, -us)) add(s, home + 2, F_CASTLE);
            if (this.castle & (bit << 1) && b[home - 4] === R * us && !b[home - 1] && !b[home - 2] && !b[home - 3] && !this.attacked(home - 1, -us)) add(s, home - 2, F_CASTLE);
          }
        }
      } else {
        for (const d of t === B ? DIAG : t === R ? ORTH : ALL)
          for (let to = s + d; !(to & 0x88); to += d) {
            if (!b[to]) { if (!capturesOnly) add(s, to); continue; }
            if (b[to] * us < 0) add(s, to);
            break;
          }
      }
    }
    return out;
  }
  make(m) {
    const b = this.b, us = this.turn;
    this.stack.push({ m, castle: this.castle, ep: this.ep, half: this.half, h1: this.h1, h2: this.h2 });
    this.h1 ^= zc[this.castle][0]; this.h2 ^= zc[this.castle][1];
    if (this.ep >= 0) { this.h1 ^= ze[this.ep][0]; this.h2 ^= ze[this.ep][1]; }
    this.xorPiece(m.piece, m.from);
    b[m.from] = 0;
    if (m.cap) {
      const cs = m.flags & F_EP ? m.to - 16 * us : m.to;
      this.xorPiece(m.cap, cs);
      b[cs] = 0;
    }
    const placed = m.promo ? m.promo * us : m.piece;
    b[m.to] = placed;
    this.xorPiece(placed, m.to);
    if (m.piece * us === K) this.kings[us > 0 ? 0 : 1] = m.to;
    if (m.flags & F_CASTLE) {
      const rf = m.to > m.from ? m.from + 3 : m.from - 4, rt = m.to > m.from ? m.from + 1 : m.from - 1;
      this.xorPiece(b[rf], rf); this.xorPiece(b[rf], rt);
      b[rt] = b[rf]; b[rf] = 0;
    }
    this.castle &= CASTLE_MASK[m.from] & CASTLE_MASK[m.to];
    this.ep = -1;
    if (m.flags & F_DOUBLE) {
      const e = m.from + 16 * us;
      if (b[m.to - 1] === -us * P && !((m.to - 1) & 0x88) || !((m.to + 1) & 0x88) && b[m.to + 1] === -us * P) this.ep = e;
    }
    this.half = m.cap || m.piece * us === P ? 0 : this.half + 1;
    if (us < 0) this.full++;
    this.turn = -us;
    this.h1 ^= zc[this.castle][0]; this.h2 ^= zc[this.castle][1];
    if (this.ep >= 0) { this.h1 ^= ze[this.ep][0]; this.h2 ^= ze[this.ep][1]; }
    this.h1 ^= zs[0]; this.h2 ^= zs[1];
  }
  unmake() {
    const u = this.stack.pop(), m = u.m, b = this.b;
    this.turn = -this.turn;
    const us = this.turn;
    b[m.from] = m.piece;
    b[m.to] = 0;
    if (m.cap) b[m.flags & F_EP ? m.to - 16 * us : m.to] = m.cap;
    if (m.piece * us === K) this.kings[us > 0 ? 0 : 1] = m.from;
    if (m.flags & F_CASTLE) {
      const rf = m.to > m.from ? m.from + 3 : m.from - 4, rt = m.to > m.from ? m.from + 1 : m.from - 1;
      b[rf] = b[rt]; b[rt] = 0;
    }
    if (us < 0) this.full--;
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.h1 = u.h1; this.h2 = u.h2;
  }
  legal() {
    const us = this.turn;
    return this.pseudo(false).filter(m => { this.make(m); const ok = !this.inCheck(us); this.unmake(); return ok; });
  }
  find(u) { return this.legal().find(m => uci(m) === u) || null; }
  repetitions() {
    let n = 1;
    for (let i = this.stack.length - 1; i >= 0; i--) if (this.stack[i].h1 === this.h1 && this.stack[i].h2 === this.h2) n++;
    return n;
  }
  insufficient() {
    let minor = 0;
    for (let s = 0; s < 128; s++) {
      if (s & 0x88) continue;
      const t = Math.abs(this.b[s]);
      if (t === P || t === R || t === Q) return false;
      if (t === N || t === B) minor++;
    }
    return minor <= 1;
  }
  status() {
    if (!this.legal().length) return this.inCheck() ? 'mate' : 'stalemate';
    if (this.half >= 100) return 'fifty';
    if (this.repetitions() >= 3) return 'repetition';
    if (this.insufficient()) return 'material';
    return this.inCheck() ? 'check' : 'play';
  }
  /* Deutsche Notation, vor dem Ausführen des Zuges aufrufen */
  san(m) {
    const L = ['', '', 'S', 'L', 'T', 'D', 'K'];
    const t = Math.abs(m.piece);
    let s;
    if (m.flags & F_CASTLE) s = m.to > m.from ? 'O-O' : 'O-O-O';
    else {
      s = L[t];
      if (t !== P) {
        const amb = this.legal().filter(o => o.to === m.to && o.from !== m.from && o.piece === m.piece);
        if (amb.length) s += !amb.some(o => (o.from & 7) === (m.from & 7)) ? sqName(m.from)[0] : !amb.some(o => (o.from >> 4) === (m.from >> 4)) ? sqName(m.from)[1] : sqName(m.from);
      } else if (m.cap) s += sqName(m.from)[0];
      if (m.cap) s += 'x';
      s += sqName(m.to);
      if (m.promo) s += '=' + L[m.promo];
    }
    this.make(m);
    if (this.inCheck()) s += this.legal().length ? '+' : '#';
    this.unmake();
    return s;
  }
}

/* ---------- Bewertung ---------- */
const VAL = [0, 100, 320, 332, 500, 935, 0];
// Tabellen aus Sicht von Weiß, erste Zeile = 8. Reihe
const PST = {
  1: [0,0,0,0,0,0,0,0, 60,60,60,60,60,60,60,60, 15,15,25,35,35,25,15,15, 5,5,12,28,28,12,5,5, 0,0,5,24,24,0,0,0, 5,-4,-8,4,4,-8,-4,5, 5,10,10,-22,-22,10,10,5, 0,0,0,0,0,0,0,0],
  2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,12,0,0,0,0,12,-10, -20,-10,-12,-10,-10,-12,-10,-20],
  4: [0,0,0,0,0,0,0,0, 10,15,15,15,15,15,15,10, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,2,8,8,4,0,0],
  5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 15,15,-5,-10,-10,-5,15,15, 20,35,10,0,0,10,35,20]
};
const KING_END = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];

function evaluate(pos) {
  const b = pos.b;
  let score = 0, phase = 0, wb = 0, bb = 0;
  const pawns = [[], []];
  for (let s = 0; s < 120; s++) {
    if (s & 0x88) { s += 7; continue; }
    const p = b[s];
    if (!p) continue;
    const t = p > 0 ? p : -p, f = s & 7, r = s >> 4;
    if (t === P) pawns[p > 0 ? 0 : 1].push(s);
    if (t === B) p > 0 ? wb++ : bb++;
    phase += t === N || t === B ? 1 : t === R ? 2 : t === Q ? 4 : 0;
    if (t !== K) score += (p > 0 ? 1 : -1) * (VAL[t] + PST[t][(p > 0 ? 7 - r : r) * 8 + f]);
  }
  const mg = Math.min(phase, 24) / 24;
  for (let c = 0; c < 2; c++) {
    const sign = c ? -1 : 1, k = pos.kings[c];
    const i = (c ? k >> 4 : 7 - (k >> 4)) * 8 + (k & 7);
    score += sign * (PST[6][i] * mg + KING_END[i] * (1 - mg));
    const files = [0, 0, 0, 0, 0, 0, 0, 0];
    for (const s of pawns[c]) files[s & 7]++;
    for (const s of pawns[c]) {
      const f = s & 7, r = s >> 4;
      if (files[f] > 1) score -= sign * 10;
      if (!files[f - 1] && !files[f + 1]) score -= sign * 12;
      const passed = !pawns[1 - c].some(o => Math.abs((o & 7) - f) <= 1 && (c ? (o >> 4) < r : (o >> 4) > r));
      if (passed) { const adv = c ? 6 - r : r - 1; score += sign * (8 + adv * adv * (3 + 3 * (1 - mg))); }
    }
    // Im Endspiel den blanken König an den Rand treiben
    if (mg < 0.35) {
      const own = score * sign;
      if (own > 300) {
        const o = pos.kings[1 - c];
        const centre = Math.max(3 - (o & 7), (o & 7) - 4) + Math.max(3 - (o >> 4), (o >> 4) - 4);
        const dist = Math.abs((o & 7) - (k & 7)) + Math.abs((o >> 4) - (k >> 4));
        score += sign * (centre * 12 + (14 - dist) * 5);
      }
    }
  }
  if (wb > 1) score += 30;
  if (bb > 1) score -= 30;
  return Math.round(score) * pos.turn;
}

/* ---------- Suche ---------- */
const MATE = 100000;
class Searcher {
  constructor(pos) { this.pos = pos; this.tt = new Map(); this.killers = []; this.nodes = 0; this.deadline = Infinity; }
  tick() { if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw 'time'; }
  order(moves, best, ply) {
    const k = this.killers[ply] || [];
    for (const m of moves) {
      const u = m.from | (m.to << 8) | (m.promo << 16);
      m.u = u;
      m.o = u === best ? 1e7 : m.cap ? 1e6 + VAL[Math.abs(m.cap)] * 10 - Math.abs(m.piece) : m.promo ? 9e5 + m.promo : u === k[0] ? 8e5 : u === k[1] ? 7e5 : 0;
    }
    return moves.sort((a, b) => b.o - a.o);
  }
  quiesce(alpha, beta) {
    this.tick();
    const pos = this.pos;
    const stand = evaluate(pos);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    const us = pos.turn;
    for (const m of this.order(pos.pseudo(true), 0, 99)) {
      if (!m.promo && stand + VAL[Math.abs(m.cap)] + 150 < alpha) continue;
      pos.make(m);
      if (pos.inCheck(us)) { pos.unmake(); continue; }
      const v = -this.quiesce(-beta, -alpha);
      pos.unmake();
      if (v >= beta) return beta;
      if (v > alpha) alpha = v;
    }
    return alpha;
  }
  search(depth, alpha, beta, ply, canNull) {
    this.tick();
    const pos = this.pos;
    if (ply && (pos.half >= 100 || pos.repetitions() >= 2 || pos.insufficient())) return 0;
    const check = pos.inCheck();
    if (check && ply < 30) depth++;
    if (depth <= 0) return this.quiesce(alpha, beta);
    const key = pos.key(), e = this.tt.get(key);
    let best = 0;
    if (e) {
      best = e.m;
      if (ply && e.d >= depth && Math.abs(e.v) < MATE - 500) {
        if (e.f === 0) return e.v;
        if (e.f === 1 && e.v >= beta) return e.v;
        if (e.f === 2 && e.v <= alpha) return e.v;
      }
    }
    if (canNull && !check && depth >= 3 && Math.abs(beta) < MATE - 500 && this.hasPieces()) {
      this.makeNull();
      const v = -this.search(depth - 3, -beta, -beta + 1, ply + 1, false);
      this.unmakeNull();
      if (v >= beta) return beta;
    }
    const us = pos.turn, a0 = alpha;
    let count = 0, bv = -Infinity, bm = 0;
    for (const m of this.order(pos.pseudo(false), best, ply)) {
      pos.make(m);
      if (pos.inCheck(us)) { pos.unmake(); continue; }
      count++;
      let v;
      if (count === 1) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        const red = depth >= 3 && count > 4 && !m.cap && !m.promo && !check ? 1 : 0;
        v = -this.search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (v > alpha && (red || v < beta)) v = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (v > bv) { bv = v; bm = m.u; }
      if (v > alpha) alpha = v;
      if (alpha >= beta) {
        if (!m.cap) { const k = this.killers[ply] || (this.killers[ply] = [0, 0]); if (k[0] !== m.u) { k[1] = k[0]; k[0] = m.u; } }
        break;
      }
    }
    if (!count) return check ? -MATE + ply : 0;
    if (this.tt.size > 400000) this.tt.clear();
    this.tt.set(key, { d: depth, v: bv, m: bm, f: bv >= beta ? 1 : bv > a0 ? 0 : 2 });
    return bv;
  }
  hasPieces() {
    const b = this.pos.b, us = this.pos.turn;
    for (let s = 0; s < 120; s++) if (!(s & 0x88) && b[s] * us > 1 && b[s] * us < K) return true;
    return false;
  }
  makeNull() {
    const p = this.pos;
    p.stack.push({ m: null, castle: p.castle, ep: p.ep, half: p.half, h1: p.h1, h2: p.h2 });
    if (p.ep >= 0) { p.h1 ^= ze[p.ep][0]; p.h2 ^= ze[p.ep][1]; }
    p.ep = -1; p.turn = -p.turn; p.h1 ^= zs[0]; p.h2 ^= zs[1]; p.half = 0;
  }
  unmakeNull() {
    const p = this.pos, u = p.stack.pop();
    p.turn = -p.turn; p.ep = u.ep; p.half = u.half; p.h1 = u.h1; p.h2 = u.h2;
  }
  /* Iterative Vertiefung; liefert alle Wurzelzüge mit Wert, bester zuerst */
  root(maxDepth, ms, exact) {
    const pos = this.pos, base = pos.stack.length;
    const start = Date.now();
    this.deadline = Infinity;
    let moves = pos.legal().map(m => ({ m, v: 0 }));
    let done = 0;
    for (let d = 1; d <= maxDepth; d++) {
      if (d > 1) this.deadline = start + ms;
      let alpha = -Infinity;
      const next = [];
      try {
        for (const e of moves) {
          pos.make(e.m);
          let v;
          if (exact) v = -this.search(d - 1, -Infinity, Infinity, 1, true);
          else if (!next.length) v = -this.search(d - 1, -Infinity, Infinity, 1, true);
          else {
            v = -this.search(d - 1, -alpha - 1, -alpha, 1, true);
            if (v > alpha) v = -this.search(d - 1, -Infinity, -alpha, 1, true);
            else v = -Infinity;
          }
          pos.unmake();
          next.push({ m: e.m, v });
          if (v > alpha) alpha = v;
        }
      } catch (err) {
        if (err !== 'time') throw err;
        while (pos.stack.length > base) { const top = pos.stack[pos.stack.length - 1]; top.m ? pos.unmake() : this.unmakeNull(); }
        break;
      }
      next.sort((a, b) => b.v - a.v);
      moves = next;
      done = d;
      if (moves.length < 2 || moves[0].v > MATE - 500) break;
      if (ms !== Infinity && Date.now() - start > ms * 0.5) break;
    }
    this.depth = done;
    return moves;
  }
}

/* Erzwingt die Seite am Zug Matt in höchstens n eigenen Zügen? */
function canMate(pos, n) {
  for (const m of pos.legal()) if (matesWithin(pos, m, n)) return m;
  return null;
}
function matesWithin(pos, m, n) {
  pos.make(m);
  const replies = pos.legal();
  let ok;
  if (!replies.length) ok = pos.inCheck();
  else if (n <= 1) ok = false;
  else ok = replies.every(r => { pos.make(r); const x = canMate(pos, n - 1); pos.unmake(); return !!x; });
  pos.unmake();
  return ok;
}
/* Zäheste Verteidigung gegen ein Matt in n */
function bestDefence(pos, n) {
  const replies = pos.legal();
  let best = replies[0], bestLen = -1;
  for (const r of replies) {
    pos.make(r);
    let len = 1;
    while (len < n && !canMate(pos, len)) len++;
    pos.unmake();
    const score = len * 1000 + (r.cap ? VAL[Math.abs(r.cap)] : 0);
    if (score > bestLen) { bestLen = score; best = r; }
  }
  return best;
}

/* ---------- Spielstärken ---------- */
const LEVELS = [
  { depth: 1, ms: Infinity, noise: 130, random: 0.22 },
  { depth: 2, ms: Infinity, noise: 55, random: 0.04 },
  { depth: 4, ms: 3500, noise: 14, random: 0 },
  { depth: 40, ms: 4000, noise: 0, random: 0, book: true }
];
const BOOK = [
  'e2e4 e7e5 g1f3 b8c6 f1b5 a7a6 b5a4 g8f6 e1g1 f8e7',
  'e2e4 e7e5 g1f3 b8c6 f1c4 f8c5 c2c3 g8f6 d2d3',
  'e2e4 c7c5 g1f3 d7d6 d2d4 c5d4 f3d4 g8f6 b1c3 a7a6',
  'e2e4 c7c5 g1f3 b8c6 d2d4 c5d4 f3d4 g8f6 b1c3',
  'e2e4 e7e6 d2d4 d7d5 b1c3 g8f6 c1g5 f8e7',
  'e2e4 c7c6 d2d4 d7d5 b1c3 d5e4 c3e4 c8f5',
  'd2d4 d7d5 c2c4 e7e6 b1c3 g8f6 c1g5 f8e7 e2e3',
  'd2d4 d7d5 c2c4 c7c6 g1f3 g8f6 b1c3 d5c4 a2a4',
  'd2d4 g8f6 c2c4 g7g6 b1c3 f8g7 e2e4 d7d6 g1f3 e8g8',
  'd2d4 g8f6 c2c4 e7e6 b1c3 f8b4 e2e3 e8g8',
  'c2c4 e7e5 b1c3 g8f6 g2g3 d7d5 c4d5 f6d5',
  'g1f3 d7d5 g2g3 g8f6 f1g2 e7e6 e1g1 f8e7'
].map(l => l.split(' '));

function chooseMove(pos, level, history) {
  const L = LEVELS[level];
  if (L.book && history) {
    const options = BOOK.filter(l => l.length > history.length && history.every((u, i) => l[i] === u));
    if (options.length) {
      const m = pos.find(options[Math.floor(Math.random() * options.length)][history.length]);
      if (m) return m;
    }
  }
  const legal = pos.legal();
  if (!legal.length) return null;
  if (Math.random() < L.random) return legal[Math.floor(Math.random() * legal.length)];
  const res = new Searcher(pos).root(L.depth, L.ms, L.noise > 0);
  if (!L.noise) return res[0].m;
  let best = null, bv = -Infinity;
  for (const e of res) {
    const v = e.v + (Math.random() - 0.5) * 2 * L.noise;
    if (v > bv) { bv = v; best = e.m; }
  }
  return best;
}

/* Trainerurteil zu einem gespielten Zug */
function judge(pos, played) {
  const s = new Searcher(pos);
  const best = s.root(4, 1100, false)[0];
  const bestSan = pos.san(best.m);
  if (uci(best.m) === played) return { loss: 0, best: bestSan, bestUci: played };
  const m = pos.find(played);
  pos.make(m);
  s.deadline = Infinity;
  const v = -s.search(Math.max(s.depth - 1, 1), -Infinity, Infinity, 1, true);
  pos.unmake();
  const clamp = x => Math.max(-1500, Math.min(1500, x));
  return { loss: Math.max(0, clamp(best.v) - clamp(v)), best: bestSan, bestUci: uci(best.m) };
}

const api = { Position, Searcher, evaluate, canMate, matesWithin, bestDefence, chooseMove, judge, uci, sqName, sqIndex, START, LEVELS, F_EP, F_CASTLE, MATE };
root.Chess = api;
if (typeof module !== 'undefined') module.exports = api;

if (typeof importScripts === 'function') {
  root.onmessage = e => {
    const d = e.data;
    const pos = new Position(d.start);
    const hist = [];
    const apply = u => { pos.make(pos.find(u)); hist.push(u); };
    const moves = d.moves || [];
    if (d.type === 'judge') {
      moves.slice(0, -1).forEach(apply);
      root.postMessage({ id: d.id, result: judge(pos, moves[moves.length - 1]) });
    } else if (d.type === 'hint') {
      moves.forEach(apply);
      const best = new Searcher(pos).root(30, 1500, false)[0];
      root.postMessage({ id: d.id, result: uci(best.m) });
    } else {
      moves.forEach(apply);
      const m = chooseMove(pos, d.level, d.start === START ? hist : null);
      root.postMessage({ id: d.id, result: m && uci(m) });
    }
  };
}
})(typeof self !== 'undefined' ? self : globalThis);
