// The Build's mission board pictures (TB-4): the simulator's own drawWorld(), recorded as SVG
// when the site is built, so each published world is drawn exactly as the simulator shows it,
// with no canvas in the reader's browser. Only the parts of the canvas API drawWorld() uses.

const n = (v: number) => String(Math.round(v * 100) / 100);
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

interface State {
  scale: number;
  fillStyle: string;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  lineCap: string;
  lineJoin: string;
  dash: number[];
}

export class SvgCanvas {
  readonly canvas: { width: number; height: number };
  private out: string[] = [];
  private path = '';
  private stack: State[] = [];
  private s: State = {
    scale: 1,
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    globalAlpha: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    dash: []
  };
  font = '';
  textBaseline = 'alphabetic';

  constructor(width: number, height: number) {
    this.canvas = { width, height };
  }

  get fillStyle() {
    return this.s.fillStyle;
  }
  set fillStyle(v: string) {
    this.s.fillStyle = String(v);
  }
  get strokeStyle() {
    return this.s.strokeStyle;
  }
  set strokeStyle(v: string) {
    this.s.strokeStyle = String(v);
  }
  get lineWidth() {
    return this.s.lineWidth;
  }
  set lineWidth(v: number) {
    this.s.lineWidth = v;
  }
  get globalAlpha() {
    return this.s.globalAlpha;
  }
  set globalAlpha(v: number) {
    this.s.globalAlpha = v;
  }
  get lineCap() {
    return this.s.lineCap;
  }
  set lineCap(v: string) {
    this.s.lineCap = v;
  }
  get lineJoin() {
    return this.s.lineJoin;
  }
  set lineJoin(v: string) {
    this.s.lineJoin = v;
  }

  save() {
    this.stack.push({ ...this.s, dash: [...this.s.dash] });
  }
  restore() {
    const top = this.stack.pop();
    if (top) this.s = top;
  }
  scale(x: number) {
    this.s.scale *= x;
  }
  setLineDash(d: number[]) {
    this.s.dash = [...d];
  }
  clearRect() {
    // The picture starts empty.
  }
  /** No tiles at build time: drawWorld() falls back to plain colour. */
  createPattern() {
    return null;
  }

  beginPath() {
    this.path = '';
  }
  moveTo(x: number, y: number) {
    const k = this.s.scale;
    this.path += `M${n(x * k)} ${n(y * k)}`;
  }
  lineTo(x: number, y: number) {
    const k = this.s.scale;
    this.path += `L${n(x * k)} ${n(y * k)}`;
  }
  /** Whole circles only, as drawWorld() draws them. */
  arc(x: number, y: number, r: number) {
    const k = this.s.scale;
    const [cx, cy, rr] = [x * k, y * k, r * k];
    this.path += `M${n(cx - rr)} ${n(cy)}a${n(rr)} ${n(rr)} 0 1 0 ${n(2 * rr)} 0a${n(rr)} ${n(rr)} 0 1 0 ${n(-2 * rr)} 0`;
  }

  private alpha() {
    return this.s.globalAlpha < 1 ? ` opacity="${n(this.s.globalAlpha)}"` : '';
  }
  private strokeAttrs() {
    const k = this.s.scale;
    const dash = this.s.dash.length
      ? ` stroke-dasharray="${this.s.dash.map((d) => n(d * k)).join(' ')}"`
      : '';
    return ` fill="none" stroke="${esc(this.s.strokeStyle)}" stroke-width="${n(this.s.lineWidth * k)}" stroke-linecap="${this.s.lineCap}" stroke-linejoin="${this.s.lineJoin}"${dash}${this.alpha()}`;
  }
  fill() {
    if (this.path)
      this.out.push(`<path d="${this.path}" fill="${esc(this.s.fillStyle)}"${this.alpha()}/>`);
  }
  stroke() {
    if (this.path) this.out.push(`<path d="${this.path}"${this.strokeAttrs()}/>`);
  }
  fillRect(x: number, y: number, w: number, h: number) {
    const k = this.s.scale;
    this.out.push(
      `<rect x="${n(x * k)}" y="${n(y * k)}" width="${n(w * k)}" height="${n(h * k)}" fill="${esc(this.s.fillStyle)}"${this.alpha()}/>`
    );
  }
  strokeRect(x: number, y: number, w: number, h: number) {
    const k = this.s.scale;
    this.out.push(
      `<rect x="${n(x * k)}" y="${n(y * k)}" width="${n(w * k)}" height="${n(h * k)}"${this.strokeAttrs()}/>`
    );
  }
  /** Grid labels are left out of the magazine's pictures. */
  fillText() {}
  strokeText() {}

  /** The finished picture; it carries no words, so screen readers skip it (aria-hidden). */
  toSvg(): string {
    const { width, height } = this.canvas;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" aria-hidden="true">${this.out.join('')}</svg>`;
  }
}
