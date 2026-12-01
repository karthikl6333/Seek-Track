import { describe, expect, it, vi } from 'vitest';

vi.mock('../db.js', () => ({ query: vi.fn(async () => ({ rows: [], rowCount: 0 })) }));

const { mergeDefaultSettings } = await import('./settings.js');

describe('mergeDefaultSettings', () => {
  it('adds the ANT family to older saved settings without dropping existing rows', () => {
    const merged = mergeDefaultSettings({
      pairs: [{ etf: 'SNDQ', underlying: 'SNDK', factor: -2, theme: 'SNDK family' }],
      themes: [
        { id: 'sndk', name: 'SNDK family', symbols: ['SNDK', 'SNDQ'] },
        { id: 'mu', name: 'MU family', symbols: ['MU', 'MULL'] },
      ],
      hiddenSymbols: ['xyz'],
    });

    const antq = merged.pairs.find((p) => p.etf === 'ANTQ');
    expect(antq).toMatchObject({ underlying: 'ANT', factor: -2, theme: 'ANT family' });
    expect(merged.pairs.find((p) => p.etf === 'SNDQ')).toMatchObject({ underlying: 'SNDK' });

    const antTheme = merged.themes.find((t) => t.id === 'ant' || t.name === 'ANT family');
    expect(antTheme?.symbols).toEqual(
      expect.arrayContaining(['ANT', 'ANTQ', 'ANTC']),
    );
    const mu = merged.themes.find((t) => t.id === 'mu');
    expect(mu?.symbols).toEqual(expect.arrayContaining(['MU', 'MULL', 'MUZ']));
    expect(merged.hiddenSymbols).toEqual(['XYZ']);
  });

  it('does not overwrite a user pair for the same ETF', () => {
    const merged = mergeDefaultSettings({
      pairs: [{ etf: 'ANTQ', underlying: 'CUSTOM', factor: -1, theme: 'Custom' }],
      themes: [{ id: 'ant', name: 'ANT family', symbols: ['ANTQ'] }],
    });
    expect(merged.pairs.filter((p) => p.etf === 'ANTQ')).toHaveLength(1);
    expect(merged.pairs.find((p) => p.etf === 'ANTQ')).toMatchObject({
      underlying: 'CUSTOM',
      factor: -1,
      theme: 'Custom',
    });
    expect(merged.themes.find((t) => t.id === 'ant')?.symbols).toEqual(
      expect.arrayContaining(['ANTQ', 'ANT', 'ANTC']),
    );
  });

  it('returns defaults when settings are empty', () => {
    const merged = mergeDefaultSettings({});
    expect(merged.pairs.some((p) => p.etf === 'ANTQ' && p.underlying === 'ANT')).toBe(true);
    expect(merged.themes.some((t) => t.name === 'ANT family')).toBe(true);
  });
});
