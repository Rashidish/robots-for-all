import type { PageGuide } from '../../../../packages/ui/src/guide';

/**
 * The Junior picture guide as the page hands it over (guides GD-c5): the guide, plus its two brand
 * icons drawn at build time, so the page doesn't ship every brand icon (Junior page budget).
 */
export type JuniorPageGuide = PageGuide & { icons: { point: string; next: string } };
