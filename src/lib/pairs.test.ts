import { describe, expect, it } from 'vitest';
import { DEFAULT_PAIRS, DEFAULT_THEMES, themeForSymbol } from './pairs';

describe('ANT family defaults', () => {
  it('maps ANTQ to the ANT family as a -2x inverse ETF', () => {
    const antq = DEFAULT_PAIRS.find((p) => p.etf === 'ANTQ');
    expect(antq).toEqual({ etf: 'ANTQ', underlying: 'ANT', factor: -2, theme: 'ANT family' });
    expect(themeForSymbol('ANTQ', DEFAULT_THEMES)).toBe('ANT family');
    expect(themeForSymbol('ANT', DEFAULT_THEMES)).toBe('ANT family');
    expect(themeForSymbol('ANTC', DEFAULT_THEMES)).toBe('ANT family');
  });

  it('keeps unknown tickers in Other', () => {
    expect(themeForSymbol('ZZZZ', DEFAULT_THEMES)).toBe('Other');
  });
});
