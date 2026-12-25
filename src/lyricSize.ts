// How large the words of a song are drawn. On its own, so the settings reader
// can use it without importing the store.
import { tr } from "./i18n";

export const LYRIC_SIZES = [
  ["small", tr("Small")],
  ["normal", tr("Normal")],
  ["large", tr("Large")],
] as const;
export type LyricSize = (typeof LYRIC_SIZES)[number][0];
export const LYRIC_SCALE: Record<LyricSize, number> = { small: 0.82, normal: 1, large: 1.3 };
