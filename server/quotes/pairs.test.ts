import { describe, expect, it, vi } from 'vitest';

vi.mock('../db.js', () => ({ query: vi.fn(async () => ({ rows: [], rowCount: 0 })) }));

const { parseLeverageFromName, guessUnderlying, SEED_PAIRS } = await import('./pairs.js');

describe('parseLeverageFromName', () => {
  it('reads Defiance 2X ANT Short as -2x', () => {
    expect(parseLeverageFromName('Defiance 2X ANT Short Daily ETF')).toEqual({
      factor: -2,
      bull: false,
    });
  });

  it('reads Defiance 2X ANT Long as +2x', () => {
    expect(parseLeverageFromName('Defiance 2X ANT Long Daily ETF')).toEqual({
      factor: 2,
      bull: true,
    });
  });

  it('reads Direxion Daily Anthropic Bear 2X as -2x', () => {
    expect(parseLeverageFromName('Direxion Daily Anthropic Bear 2X ETF')).toEqual({
      factor: -2,
      bull: false,
    });
  });
});

describe('guessUnderlying', () => {
  const cases: Array<[string, string, string]> = [
    ['ANTQ', 'Defiance 2X ANT Short Daily ETF', 'ANT'],
    ['ANTC', 'Defiance 2X ANT Long Daily ETF', 'ANT'],
    ['AIL', 'GraniteShares 2x Long Anthropic Daily ETF', 'ANT'],
    ['ANS', 'GraniteShares 2x Short Anthropic Daily ETF', 'ANT'],
    ['ANTO', 'Direxion Daily Anthropic Bull 2X ETF', 'ANT'],
    ['ANTD', 'Direxion Daily Anthropic Bear 2X ETF', 'ANT'],
    ['ANUU', 'Leverage Shares 2X Long Anthropic Daily ETF', 'ANT'],
    ['ANDD', 'Leverage Shares 2X Short Anthropic Daily ETF', 'ANT'],
    ['DAMD', 'Defiance Daily Target 2X Short AMD ETF', 'AMD'],
    ['SNDQ', 'AXS -2X SNDK Daily ETF', 'SNDK'],
  ];

  it.each(cases)('%s name maps to %s', (etf, name, underlying) => {
    expect(guessUnderlying(name, etf)).toBe(underlying);
  });

  it('does not treat DAILY, SHORT, or ETF as an underlying', () => {
    expect(guessUnderlying('Defiance 2X ANT Short Daily ETF', 'ANTQ')).not.toBe('DAILY');
    expect(guessUnderlying('Defiance 2X ANT Short Daily ETF', 'ANTQ')).not.toBe('SHORT');
    expect(guessUnderlying('Some Short Daily ETF', 'XXXX')).toBeNull();
  });
});

describe('SEED_PAIRS', () => {
  it('classifies ANTQ as the -2x Anthropic (ANT) inverse ETF', () => {
    const antq = SEED_PAIRS.find((p) => p.etf === 'ANTQ');
    expect(antq).toMatchObject({
      etf: 'ANTQ',
      underlying: 'ANT',
      factor: -2,
      theme: 'ANT family',
    });
  });

  it('includes the Defiance +2x counterpart ANTC on ANT', () => {
    expect(SEED_PAIRS.find((p) => p.etf === 'ANTC')).toMatchObject({
      etf: 'ANTC',
      underlying: 'ANT',
      factor: 2,
      theme: 'ANT family',
    });
  });
});
