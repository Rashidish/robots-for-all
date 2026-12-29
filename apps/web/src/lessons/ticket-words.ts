// Words for lesson tickets (all pages revamp APR-13, APR-14): the level's name and the five PRIMM
// steps, through i18n.
import { m } from '../i18n';
import type { Level } from './levels';

export function levelName(level: Level): string {
  return {
    explorer: m.level_explorer_name,
    builder: m.level_builder_name,
    maker: m.level_maker_name,
    innovator: m.level_innovator_name,
    entrepreneur: m.level_entrepreneur_name
  }[level]();
}

export const primmSteps = (): string[] => [
  m.primm_predict(),
  m.primm_run(),
  m.primm_investigate(),
  m.primm_modify(),
  m.primm_make()
];
