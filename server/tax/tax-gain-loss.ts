/**
 * Overview "Tax details": stores the parsed summary of the uploaded Schwab Realized Gain/Loss CSV.
 *
 * The CSV is parsed on the server with the same pure parser the client uses, and only the summary
 * (three sums + counts), the file name and the upload time are kept, in the single-row
 * tax_gain_loss table. Nothing here reads or writes trades, marks or positions.
 */
import type { Context } from 'hono';
import { query } from '../db.js';
import { TaxCsvError, parseSchwabGainLossCsv, type TaxGainLossSummary } from './schwab-gain-loss.js';

export interface StoredTaxDetails {
  fileName: string;
  uploadedAt: string;
  summary: TaxGainLossSummary;
}

const MAX_CSV_CHARS = 5_000_000;

async function ensureTable(): Promise<void> {
  // Normally created by the schema migration (v5); this keeps the endpoint working if a DB was
  // initialised before the version bump reached it.
  await query(
    `CREATE TABLE IF NOT EXISTS tax_gain_loss (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      file_name TEXT NOT NULL,
      uploaded_at TEXT NOT NULL,
      summary TEXT NOT NULL
    )`,
  );
}

export async function readTaxDetails(): Promise<StoredTaxDetails | null> {
  await ensureTable();
  const res = await query<{ file_name: string; uploaded_at: string; summary: string }>(
    `SELECT file_name, uploaded_at, summary FROM tax_gain_loss WHERE id = 1`,
  );
  const row = res.rows[0];
  if (!row) return null;
  try {
    return {
      fileName: row.file_name,
      uploadedAt: row.uploaded_at,
      summary: JSON.parse(row.summary) as TaxGainLossSummary,
    };
  } catch {
    return null;
  }
}

export async function getTaxDetailsHandler(c: Context) {
  try {
    return c.json({ details: await readTaxDetails() });
  } catch (err) {
    console.error('[TaxDetails] GET failed:', err);
    return c.json({ error: String(err) }, 500);
  }
}

export async function putTaxDetailsHandler(c: Context) {
  let body: { csvText?: unknown; fileName?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ error: 'Invalid JSON body' }, 400);
  }
  const csvText = typeof body.csvText === 'string' ? body.csvText : '';
  const fileName =
    typeof body.fileName === 'string' && body.fileName.trim() ? body.fileName.trim().slice(0, 255) : 'upload.csv';
  if (!csvText.trim()) return c.json({ error: 'csvText is required' }, 400);
  if (csvText.length > MAX_CSV_CHARS) return c.json({ error: 'File is too large' }, 413);

  let summary: TaxGainLossSummary;
  try {
    summary = parseSchwabGainLossCsv(csvText);
  } catch (err) {
    if (err instanceof TaxCsvError) return c.json({ error: err.message }, 400);
    throw err;
  }
  if (summary.lotCount === 0) {
    return c.json({ error: 'No lot rows found in this file. Previous tax details were kept.' }, 400);
  }

  try {
    await ensureTable();
    const uploadedAt = new Date().toISOString();
    await query(
      `INSERT INTO tax_gain_loss (id, file_name, uploaded_at, summary) VALUES (1, $1, $2, $3)
       ON CONFLICT (id) DO UPDATE SET file_name = EXCLUDED.file_name, uploaded_at = EXCLUDED.uploaded_at, summary = EXCLUDED.summary`,
      [fileName, uploadedAt, JSON.stringify(summary)],
    );
    return c.json({ details: { fileName, uploadedAt, summary } });
  } catch (err) {
    console.error('[TaxDetails] PUT failed:', err);
    return c.json({ error: String(err) }, 500);
  }
}

export async function deleteTaxDetailsHandler(c: Context) {
  try {
    await ensureTable();
    await query(`DELETE FROM tax_gain_loss WHERE id = 1`);
    return c.json({ details: null });
  } catch (err) {
    console.error('[TaxDetails] DELETE failed:', err);
    return c.json({ error: String(err) }, 500);
  }
}
