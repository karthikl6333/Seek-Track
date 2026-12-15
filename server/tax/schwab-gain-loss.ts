/**
 * Parser for the Schwab "Realized Gain/Loss" (lot details) CSV export.
 *
 * Pure: takes the file text, returns the three sums the Overview "Tax details" tile shows.
 * Handles the usual Schwab quirks: title line(s) before the header, quoted values, $ signs,
 * thousands commas, negatives as -$1,234.56 / ($1,234.56) / $-1,234.56, blank or "--" cells, and a
 * trailing Total row (excluded from the sums). Columns are found by header name, not position.
 */

export interface TaxGainLossSummary {
  /** Sum of short-term realized gain/loss (signed, $). */
  shortTerm: number;
  /** Sum of long-term realized gain/loss (signed, $). */
  longTerm: number;
  /** Sum of wash-sale disallowed loss, reported as a positive amount ($). */
  disallowedLoss: number;
  /** shortTerm + longTerm. */
  net: number;
  /** Number of lot rows included in the sums. */
  lotCount: number;
  /** Lot rows whose term could not be determined (excluded from short/long). */
  unclassifiedCount: number;
  /** Lot rows skipped because they are Total/summary rows. */
  skippedTotalRows: number;
  /** Column headers as found in the file. */
  columns: string[];
  warnings: string[];
}

export class TaxCsvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TaxCsvError';
  }
}

/** Split CSV text into records (handles quoted fields, escaped quotes, CRLF, quoted newlines, BOM). */
export function parseCsvRecords(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cur);
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur);
    rows.push(row);
  }
  return rows.map((r) => r.map((c) => c.trim()));
}

/** Lower-case, collapse whitespace, drop surrounding punctuation used in Schwab headers. */
export function normalizeHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, '')
    .toLowerCase()
    .replace(/[\s_]+/g, ' ')
    .replace(/\s*([()/])\s*/g, '$1')
    .replace(/[?:*]+$/g, '')
    .trim();
}

/**
 * Parse a money cell. Returns null for blank / "--" / "N/A" / unparseable cells.
 */
export function parseMoney(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  let s = String(raw).trim();
  if (!s || /^(--|-|n\/a|na)$/i.test(s)) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1).trim();
  }
  s = s.replace(/usd/gi, '').replace(/[$,\s]/g, '');
  if (s.startsWith('-')) {
    negative = !negative;
    s = s.slice(1);
  } else if (s.startsWith('+')) {
    s = s.slice(1);
  }
  if (s.endsWith('-')) {
    // trailing minus, occasionally produced by spreadsheet exports
    negative = !negative;
    s = s.slice(0, -1);
  }
  if (!/^\d*\.?\d+$|^\d+\.?\d*$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

type Term = 'short' | 'long' | null;

function termFromText(raw: string | undefined): Term {
  const t = (raw ?? '').toLowerCase();
  if (!t) return null;
  if (/\bshort\b|\bst\b|^s$/.test(t)) return 'short';
  if (/\blong\b|\blt\b|^l$/.test(t)) return 'long';
  return null;
}

interface ColumnMap {
  symbol: number;
  name: number;
  gainLoss: number;
  shortTerm: number;
  longTerm: number;
  term: number;
  disallowed: number;
}

function findColumns(header: string[]): ColumnMap {
  const norm = header.map(normalizeHeader);
  const find = (pred: (h: string) => boolean) => norm.findIndex(pred);
  const isPct = (h: string) => h.includes('%') || h.includes('percent');
  return {
    symbol: find((h) => h === 'symbol' || h === 'ticker'),
    name: find((h) => h === 'name' || h === 'description' || h === 'security name'),
    shortTerm: find(
      (h) => /^(short[- ]?term|st) (gain\/loss|gain|loss)/.test(h) && !isPct(h),
    ),
    longTerm: find(
      (h) => /^(long[- ]?term|lt) (gain\/loss|gain|loss)/.test(h) && !isPct(h),
    ),
    gainLoss: find(
      (h) =>
        /^(total )?(gain\/loss|gain or loss|realized gain\/loss)(\(\$\)|\$)?$/.test(h) &&
        !isPct(h),
    ),
    term: find((h) => h === 'term' || h === 'holding period' || h === 'gain/loss term'),
    disallowed: find(
      (h) =>
        (/disallowed/.test(h) || /wash sale (loss )?(amount|adjustment)/.test(h)) && !isPct(h),
    ),
  };
}

function looksLikeHeader(cells: string[]): boolean {
  const norm = cells.map(normalizeHeader);
  const hasSymbol = norm.some((h) => h === 'symbol' || h === 'ticker');
  const cols = findColumns(cells);
  const hasMoney = cols.gainLoss >= 0 || cols.shortTerm >= 0 || cols.longTerm >= 0 || cols.disallowed >= 0;
  return hasSymbol && hasMoney;
}

function isTotalRow(cells: string[]): boolean {
  return cells.some((c) => /^(grand )?totals?:?$/i.test(c.trim()));
}

function isBlankRow(cells: string[]): boolean {
  return cells.every((c) => c.trim() === '');
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function parseSchwabGainLossCsv(text: string): TaxGainLossSummary {
  if (typeof text !== 'string' || !text.trim()) {
    throw new TaxCsvError('The file is empty.');
  }
  const records = parseCsvRecords(text);
  const headerIdx = records.findIndex(looksLikeHeader);
  if (headerIdx < 0) {
    throw new TaxCsvError(
      'Could not find a Schwab Realized Gain/Loss header (expected columns such as Symbol, Gain/Loss ($), Short Term Gain/Loss, Long Term Gain/Loss, Disallowed Loss).',
    );
  }
  const header = records[headerIdx];
  const cols = findColumns(header);
  const warnings: string[] = [];
  const hasSplit = cols.shortTerm >= 0 || cols.longTerm >= 0;
  if (!hasSplit && cols.gainLoss < 0) {
    throw new TaxCsvError('No Gain/Loss column found (Gain/Loss ($), Short Term Gain/Loss or Long Term Gain/Loss).');
  }
  if (!hasSplit && cols.term < 0) {
    throw new TaxCsvError(
      'No Short/Long Term Gain/Loss columns and no Term column, so lots cannot be split into short-term and long-term.',
    );
  }
  if (cols.disallowed < 0) warnings.push('No Disallowed Loss column found; disallowed loss shown as $0.00.');

  let shortTerm = 0;
  let longTerm = 0;
  let disallowedLoss = 0;
  let lotCount = 0;
  let unclassifiedCount = 0;
  let skippedTotalRows = 0;
  let negativeDisallowed = false;

  for (let i = headerIdx + 1; i < records.length; i++) {
    const cells = records[i];
    if (isBlankRow(cells)) continue;
    if (isTotalRow(cells)) {
      skippedTotalRows++;
      continue;
    }
    const cell = (idx: number) => (idx >= 0 ? cells[idx] : undefined);
    const gl = parseMoney(cell(cols.gainLoss));
    const st = parseMoney(cell(cols.shortTerm));
    const lt = parseMoney(cell(cols.longTerm));
    const dis = parseMoney(cell(cols.disallowed));

    // Footer / disclosure lines (e.g. after the Total row): no numeric amounts at all.
    if (gl == null && st == null && lt == null && dis == null) continue;

    lotCount++;
    if (dis != null) {
      if (dis < 0) negativeDisallowed = true;
      disallowedLoss += Math.abs(dis);
    }

    if (hasSplit) {
      if (st != null || lt != null) {
        shortTerm += st ?? 0;
        longTerm += lt ?? 0;
        continue;
      }
      // Both split cells blank: fall back to Gain/Loss classified by Term.
    }
    if (gl == null) {
      unclassifiedCount++;
      continue;
    }
    let term = termFromText(cell(cols.term));
    if (!term) {
      // Some exports mark the term only in the split columns being present; nothing else to use.
      unclassifiedCount++;
      continue;
    }
    if (term === 'short') shortTerm += gl;
    else longTerm += gl;
  }

  if (lotCount === 0) warnings.push('No lot rows found in the file.');
  if (unclassifiedCount > 0) {
    warnings.push(`${unclassifiedCount} lot(s) had no short/long-term classification and are not in the short/long sums.`);
  }
  if (negativeDisallowed) {
    warnings.push('Disallowed loss values were negative in the file; shown as a positive amount.');
  }

  shortTerm = round2(shortTerm);
  longTerm = round2(longTerm);
  return {
    shortTerm,
    longTerm,
    disallowedLoss: round2(disallowedLoss),
    net: round2(shortTerm + longTerm),
    lotCount,
    unclassifiedCount,
    skippedTotalRows,
    columns: header.filter((h) => h !== ''),
    warnings,
  };
}

// NOTE: this file is a copy of src/lib/taxGainLoss.ts (the server tsconfig only compiles server/).
// server/tax/tax-gain-loss.test.ts fails if the two copies drift apart.
