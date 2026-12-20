import { describe, expect, it } from 'vitest';
import { SvgCanvas } from './svg-canvas';

describe('the SVG recording canvas (TB-4)', () => {
  it('records rectangles, paths and circles in the scaled units', () => {
    const c = new SvgCanvas(100, 50);
    c.save();
    c.scale(0.5);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, 200, 100);
    c.strokeStyle = '#111111';
    c.lineWidth = 4;
    c.setLineDash([8, 6]);
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(100, 50);
    c.stroke();
    c.restore();
    c.globalAlpha = 0.5;
    c.beginPath();
    c.arc(10, 10, 5);
    c.fill();
    const svg = c.toSvg();
    expect(svg).toContain('<rect x="0" y="0" width="100" height="50" fill="#ffffff"/>');
    expect(svg).toContain('d="M0 0L50 25"');
    expect(svg).toContain('stroke-width="2"');
    expect(svg).toContain('stroke-dasharray="4 3"');
    expect(svg).toContain('a5 5 0 1 0 10 0');
    expect(svg).toContain('opacity="0.5"');
  });
});
