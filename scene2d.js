/* Flaches Ersatzbrett ohne WebGL, mit derselben Schnittstelle wie scene.js */
const GLYPH = ['', '♟', '♞', '♝', '♜', '♛', '♚'];
const NAMES = ['', 'Bauer', 'Springer', 'Läufer', 'Turm', 'Dame', 'König'];
const wait = ms => new Promise(r => setTimeout(r, ms));
const name = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);

export class Scene2D {
  constructor(stage) {
    this.stage = stage;
    this.enabled = false; this.idle = true; this.selected = null;
    this.onTap = () => {}; this.canSelect = () => false;
    this.board = { rotation: { y: 0 } };
    this.pos = new Array(128).fill(0);
    this.marks = {}; this.last = []; this.check = null; this.fallen = null;
    this.grid = document.createElement('div');
    this.grid.className = 'flat';
    stage.appendChild(this.grid);
    this.grid.addEventListener('click', e => {
      const c = e.target.closest('[data-sq]');
      if (c && this.enabled) this.onTap({ piece: null, ground: +c.dataset.sq }, 'tap');
    });
    new ResizeObserver(() => {
      const size = Math.floor(Math.min(stage.clientWidth, stage.clientHeight) - 8);
      this.grid.style.width = this.grid.style.height = size + 'px';
      this.grid.style.fontSize = size / 10 + 'px';
    }).observe(stage);
  }
  render() {
    const black = this.board.rotation.y > 1;
    this.grid.textContent = '';
    for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
      const r = black ? row : 7 - row, f = black ? 7 - col : col, s = r * 16 + f, p = this.pos[s];
      const c = document.createElement('button');
      c.dataset.sq = s;
      c.className = [(r + f) % 2 ? 'light' : '', this.last.includes(s) ? 'last' : '', this.marks[s] || '', this.check === s ? 'check' : ''].join(' ');
      c.setAttribute('aria-label', name(s) + (p ? ` ${p > 0 ? 'Weiß' : 'Schwarz'} ${NAMES[Math.abs(p)]}` : ''));
      if (p) {
        const i = document.createElement('span');
        // U+FE0E verhindert die Darstellung als Emoji
        i.textContent = GLYPH[Math.abs(p)] + '\uFE0E';
        i.className = (p > 0 ? 'w' : 'b') + (this.fallen === s ? ' fallen' : '');
        c.appendChild(i);
      }
      this.grid.appendChild(c);
    }
  }
  setPosition(b) {
    this.pos = Array.from(b);
    this.marks = {}; this.last = []; this.check = null; this.fallen = null; this.selected = null;
    this.render();
  }
  async rotateTo(black) { this.board.rotation.y = black ? Math.PI : 0; this.render(); }
  select(square, targets) {
    this.selected = { userData: { square } };
    this.marks = { [square]: 'sel' };
    for (const t of targets) this.marks[t.to] = t.capture ? 'take' : 'dot';
    this.render();
  }
  deselect() { this.selected = null; this.marks = {}; this.render(); }
  showLast(from, to) { this.last = [from, to]; this.render(); }
  showHint(from, to) { this.marks = { [from]: 'tip', [to]: 'tip' }; this.render(); }
  showCheck(square) { this.check = square; this.render(); }
  async animateMove(m, onImpact) {
    const p = this.pos, color = Math.sign(m.piece);
    this.marks = {}; this.selected = null; this.check = null;
    if (m.flags & 1) p[m.to - 16 * color] = 0;
    if (m.flags & 2) {
      const right = m.to > m.from, rf = right ? m.from + 3 : m.from - 4;
      p[right ? m.from + 1 : m.from - 1] = p[rf]; p[rf] = 0;
    }
    p[m.to] = m.promo ? m.promo * color : p[m.from];
    p[m.from] = 0;
    this.render();
    onImpact && onImpact();
    await wait(300);
  }
  async topple(square) { this.fallen = square; this.render(); await wait(600); }
  celebrate() {}
  squareToScreen(s) {
    const r = this.grid.querySelector(`[data-sq="${s}"]`).getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  }
}
