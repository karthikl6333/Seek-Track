import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import { Hono } from 'hono';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setD1Database } from '../db.js';
import { __resetSchemaStateForTests, ensureSchema } from '../db-d1.js';
import { __resetIsolateCacheForTests } from '../core/isolate-cache.js';
import { registerApi } from '../routes/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const sample = readFileSync(join(here, '..', '..', 'fixtures', 'schwab-realized-gain-loss-sample.csv'), 'utf8');
const ENV = { AUTH_PASSWORD: 'secret-pw', AUTH_USER: 'admin' };
const AUTH = { Authorization: 'Basic ' + btoa('admin:secret-pw') };

let SQL: Awaited<ReturnType<typeof initSqlJs>>;
let sqlite: Database;

function runOne(sql: string, params: unknown[]) {
  const stmt = sqlite.prepare(sql);
  try {
    stmt.bind(params as SqlValue[]);
    const results: Record<string, unknown>[] = [];
    while (stmt.step()) results.push(stmt.getAsObject());
    return { results, meta: { changes: sqlite.getRowsModified() } };
  } finally {
    stmt.free();
  }
}

function makeFakeD1() {
  const prepare = (sql: string) => {
    const make = (params: unknown[]) => ({
      sql,
      params,
      bind: (...p: unknown[]) => make(p),
      all: async () => runOne(sql, params),
      run: async () => runOne(sql, params),
    });
    return make([]);
  };
  return {
    prepare,
    batch: async (stmts: Array<{ sql: string; params: unknown[] }>) => {
      sqlite.run('BEGIN');
      try {
        const out = stmts.map((s) => runOne(s.sql, s.params));
        sqlite.run('COMMIT');
        return out;
      } catch (e) {
        sqlite.run('ROLLBACK');
        throw e;
      }
    },
  };
}

function makeApp() {
  const app = new Hono();
  registerApi(app);
  return app;
}

const req = (method: string, body?: unknown, auth = true) =>
  makeApp().request(
    '/api/tax-details',
    {
      method,
      headers: { ...(auth ? AUTH : {}), ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    },
    ENV,
  );

const tradesSnapshot = () => JSON.stringify(sqlite.exec('SELECT * FROM trades ORDER BY id'));

beforeAll(async () => {
  SQL = await initSqlJs();
});

beforeEach(async () => {
  sqlite = new SQL.Database();
  __resetIsolateCacheForTests();
  __resetSchemaStateForTests();
  setD1Database(makeFakeD1() as never);
  await ensureSchema();
  sqlite.run(
    "INSERT INTO trades (id, row_hash, date, action, symbol, quantity, price, imported_at) VALUES ('t1', 'h1', '2026-11-20', 'Buy', 'NVDA', 10, 150, '2026-11-20T00:00:00Z')",
  );
});

afterEach(() => sqlite.close());

describe('tax details API', () => {
  it('schema v5 migration creates tax_gain_loss', () => {
    const tables = (sqlite.exec("SELECT name FROM sqlite_master WHERE type = 'table'")[0]?.values ?? [])
      .flat()
      .map(String);
    expect(tables).toContain('tax_gain_loss');
  });

  it('requires auth for GET, PUT and DELETE', async () => {
    for (const m of ['GET', 'PUT', 'DELETE']) {
      const res = await req(m, m === 'PUT' ? { csvText: sample } : undefined, false);
      expect(res.status).toBe(401);
    }
  });

  it('starts empty, stores the parsed summary with file name and upload time, and survives a re-read', async () => {
    expect(await (await req('GET')).json()).toEqual({ details: null });
    const before = tradesSnapshot();

    const put = await req('PUT', { csvText: sample, fileName: 'schwab-gain-loss.csv' });
    expect(put.status).toBe(200);
    const saved = (await put.json()) as { details: { fileName: string; uploadedAt: string; summary: Record<string, number> } };
    expect(saved.details.fileName).toBe('schwab-gain-loss.csv');
    expect(Number.isNaN(Date.parse(saved.details.uploadedAt))).toBe(false);
    expect(saved.details.summary).toMatchObject({ shortTerm: -472.5, longTerm: 90, disallowedLoss: 375, lotCount: 6 });

    const got = (await (await req('GET')).json()) as typeof saved;
    expect(got.details).toEqual(saved.details);
    expect(tradesSnapshot()).toBe(before);
  });

  it('replace overwrites the single stored summary; clear removes it', async () => {
    await req('PUT', { csvText: sample, fileName: 'a.csv' });
    const replacement = 'Symbol,Gain/Loss ($),Term,Disallowed Loss\nAAA,10.00,Long Term,\n';
    await req('PUT', { csvText: replacement, fileName: 'b.csv' });
    expect(sqlite.exec('SELECT COUNT(*) FROM tax_gain_loss')[0].values[0][0]).toBe(1);
    const got = (await (await req('GET')).json()) as { details: { fileName: string; summary: { longTerm: number } } };
    expect(got.details.fileName).toBe('b.csv');
    expect(got.details.summary.longTerm).toBe(10);

    const del = await req('DELETE');
    expect(del.status).toBe(200);
    expect(await (await req('GET')).json()).toEqual({ details: null });
  });

  it('rejects a non gain/loss file with 400 and keeps the previous summary', async () => {
    await req('PUT', { csvText: sample, fileName: 'a.csv' });
    const bad = await req('PUT', { csvText: 'Date,Action,Symbol,Quantity,Price\n01/02/2026,Buy,AAA,1,10', fileName: 'trades.csv' });
    expect(bad.status).toBe(400);
    const got = (await (await req('GET')).json()) as { details: { fileName: string } };
    expect(got.details.fileName).toBe('a.csv');
    expect((await req('PUT', {})).status).toBe(400);
  });

  it('server parser copy matches src/lib/taxGainLoss.ts', () => {
    const strip = (s: string) => s.replace(/\n\n\/\/ NOTE: this file is a copy[\s\S]*$/, '\n');
    const client = readFileSync(join(here, '..', '..', 'src', 'lib', 'taxGainLoss.ts'), 'utf8');
    const server = readFileSync(join(here, 'schwab-gain-loss.ts'), 'utf8');
    expect(strip(server)).toBe(client);
  });
});
