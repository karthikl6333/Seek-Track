import type { Context } from 'hono';
import { query } from '../db.js';

const DEFAULT_SETTINGS = {
  pairs: [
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
  ],
  themes: [
    { id: 'sndk', name: 'SNDK family', symbols: ['SNDK', 'SNDQ'] },
    { id: 'mu', name: 'MU family', symbols: ['MU', 'MULL', 'MUZ'] },
    { id: 'avgo', name: 'AVGO family', symbols: ['AVGO', 'AVL', 'AVS'] },
    { id: 'pltr', name: 'PLTR family', symbols: ['PLTR', 'PLTZ'] },
    {
      id: 'ant',
      name: 'ANT family',
      symbols: ['ANT', 'ANTC', 'ANTQ', 'AIL', 'ANS', 'ANTO', 'ANTD', 'ANUU', 'ANDD'],
    },
  ],
  hiddenSymbols: [] as string[],
};


type SettingsShape = {
  pairs?: unknown;
  themes?: unknown;
  hiddenSymbols?: unknown;
};

type PairRow = {
  etf: string;
  underlying: string;
  factor: number;
  theme: string;
  optional?: boolean;
};

type ThemeRow = { id: string; name: string; symbols: string[] };

/** Union missing default pairs/themes into stored settings without overwriting user rows. */
export function mergeDefaultSettings(stored: SettingsShape): {
  pairs: PairRow[];
  themes: ThemeRow[];
  hiddenSymbols: string[];
} {
  const storedPairs = Array.isArray(stored.pairs) ? (stored.pairs as PairRow[]) : [];
  const pairs: PairRow[] = storedPairs.map((p) => ({ ...p }));
  const seenEtf = new Set(pairs.map((p) => String(p.etf ?? '').toUpperCase()).filter(Boolean));
  for (const p of DEFAULT_SETTINGS.pairs) {
    if (!seenEtf.has(p.etf.toUpperCase())) {
      pairs.push({ ...p, ...(p.optional ? { optional: true } : {}) });
      seenEtf.add(p.etf.toUpperCase());
    }
  }

  const storedThemes = Array.isArray(stored.themes) ? (stored.themes as ThemeRow[]) : [];
  const themes: ThemeRow[] = storedThemes.map((t) => ({
    ...t,
    symbols: Array.isArray(t.symbols) ? [...t.symbols] : [],
  }));
  const byKey = new Map<string, ThemeRow>();
  for (const t of themes) {
    if (t.id) byKey.set(String(t.id).toLowerCase(), t);
    if (t.name) byKey.set(String(t.name).toLowerCase(), t);
  }
  for (const t of DEFAULT_SETTINGS.themes) {
    const existing = byKey.get(t.id.toLowerCase()) ?? byKey.get(t.name.toLowerCase());
    if (!existing) {
      const copy = { ...t, symbols: [...t.symbols] };
      themes.push(copy);
      byKey.set(t.id.toLowerCase(), copy);
      byKey.set(t.name.toLowerCase(), copy);
      continue;
    }
    const have = new Set(existing.symbols.map((s) => String(s).toUpperCase()));
    for (const s of t.symbols) {
      if (!have.has(s.toUpperCase())) {
        existing.symbols.push(s);
        have.add(s.toUpperCase());
      }
    }
  }

  return {
    pairs,
    themes,
    hiddenSymbols: Array.isArray(stored.hiddenSymbols)
      ? (stored.hiddenSymbols as string[]).map((s) => String(s).toUpperCase())
      : [...DEFAULT_SETTINGS.hiddenSymbols],
  };
}

export async function getSettings(c: Context) {
  const res = await query<{ data: string }>(`SELECT data FROM settings WHERE id = 1`);
  const dataStr = res.rows[0]?.data;
  
  let data: unknown;
  try {
    data = dataStr ? JSON.parse(dataStr) : {};
  } catch {
    data = {};
  }
  
  const obj =
    data && typeof data === 'object' ? (data as SettingsShape) : {};
  return c.json(mergeDefaultSettings(obj));
}

export async function putSettings(c: Context) {
  const body = await c.req.json();
  await query(
    `INSERT INTO settings (id, data) VALUES (1, $1)
     ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data`,
    [JSON.stringify(body)],
  );
  return c.json(body);
}
