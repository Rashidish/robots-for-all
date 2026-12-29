// The names of the gold line-art set (app pages revamp v1.1, docs/design/revamp/art), also the
// values of a lesson's optional `art` field. No imports, so the lesson schema can use it anywhere.
export const LINE_ART_NAMES = ['car', 'mpho', 'follower', 'nugget', 'gears'] as const;
export type LineArtName = (typeof LINE_ART_NAMES)[number];
