// A world from content/worlds as the mission board's picture (TB-4): drawn once at build time by
// the simulator's drawWorld(), the robot at its start, 480 px wide.
import { buildWorld, Sim } from '../../../../packages/sim/src/index';
import { drawWorld } from '../code/world-draw';
import { SvgCanvas } from './svg-canvas';

export const PICTURE_WIDTH = 480;

export function worldPicture(spec: unknown): string {
  const world = buildWorld(spec);
  const sim = new Sim(world);
  const scale = PICTURE_WIDTH / world.width;
  const svg = new SvgCanvas(PICTURE_WIDTH, Math.round(world.height * scale));
  drawWorld(svg as unknown as CanvasRenderingContext2D, sim, { scale, trail: null, grid: null });
  return svg.toSvg();
}
