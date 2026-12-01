import type { AppSettings, PairDef, ThemeDef } from '../types/index';

/** Seed/cache defaults only — not an exclusive allow-list. Server pair_cache grows via Resolve. */
export const DEFAULT_PAIRS: PairDef[] = [
  { etf: 'SNDQ', underlying: 'SNDK', factor: -2, theme: 'SNDK family' },
  { etf: 'MULL', underlying: 'MU', factor: 2, theme: 'MU family' },
  { etf: 'MUZ', underlying: 'MU', factor: -2, theme: 'MU family' },
  { etf: 'AVL', underlying: 'AVGO', factor: 2, theme: 'AVGO family' },
  { etf: 'AVS', underlying: 'AVGO', factor: -1, theme: 'AVGO family', optional: true },
  { etf: 'PLTZ', underlying: 'PLTR', factor: -2, theme: 'PLTR family' },
  { etf: 'ANTC', underlying: 'ANT', factor: 2, theme: 'ANT family' },
  { etf: 'ANTQ', underlying: 'ANT', factor: -2, theme: 'ANT family' },
  { etf: 'AIL', underlying: 'ANT', factor: 2, theme: 'ANT family' },
  { etf: 'ANS', underlying: 'ANT', factor: -2, theme: 'ANT family' },
  { etf: 'ANTO', underlying: 'ANT', factor: 2, theme: 'ANT family' },
  { etf: 'ANTD', underlying: 'ANT', factor: -2, theme: 'ANT family' },
  { etf: 'ANUU', underlying: 'ANT', factor: 2, theme: 'ANT family' },
  { etf: 'ANDD', underlying: 'ANT', factor: -2, theme: 'ANT family' },
];

export const DEFAULT_THEMES: ThemeDef[] = [
  { id: 'sndk', name: 'SNDK family', symbols: ['SNDK', 'SNDQ'] },
  { id: 'mu', name: 'MU family', symbols: ['MU', 'MULL', 'MUZ'] },
  { id: 'avgo', name: 'AVGO family', symbols: ['AVGO', 'AVL', 'AVS'] },
  { id: 'pltr', name: 'PLTR family', symbols: ['PLTR', 'PLTZ'] },
  {
    id: 'ant',
    name: 'ANT family',
    symbols: ['ANT', 'ANTC', 'ANTQ', 'AIL', 'ANS', 'ANTO', 'ANTD', 'ANUU', 'ANDD'],
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  pairs: DEFAULT_PAIRS,
  themes: DEFAULT_THEMES,
  hiddenSymbols: [],
};

export function themeForSymbol(symbol: string, themes: ThemeDef[]): string {
  const upper = symbol.toUpperCase();
  const found = themes.find((t) => t.symbols.map((s) => s.toUpperCase()).includes(upper));
  return found?.name ?? 'Other';
}

/** ETF % move → implied underlying daily move (approx). */
export function impliedUnderlyingPct(etfPct: number, factor: number): number | null {
  if (factor === 0) return null;
  return etfPct / factor;
}

/** Underlying % move → implied ETF daily move (approx). */
export function impliedEtfPct(underlyingPct: number, factor: number): number {
  return underlyingPct * factor;
}
