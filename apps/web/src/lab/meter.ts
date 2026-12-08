// The lab's meter (electronics lab EL-6): the voltage at any hole of the board, from the solver.
import type { Circuit } from '../../../../packages/circuit/src/model';
import { connections, type Solution } from '../../../../packages/circuit/src/solve';

/**
 * A function giving the voltage at a hole (or a point off the board), measured from the same
 * reference as the solver; null when nothing joins that hole to a part.
 */
export function voltsAt(circuit: Circuit, solution: Solution): (point: string) => number | null {
  const node = connections(circuit);
  const byNode = new Map<number, number>();
  for (const [point, v] of Object.entries(solution.volts)) byNode.set(node(point), v);
  return (point) => byNode.get(node(point)) ?? null;
}
