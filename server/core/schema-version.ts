/**
 * D1 schema version. ensureSchema re-runs the idempotent schema (CREATE ... IF NOT EXISTS + seeds)
 * once per DB whenever the stored schema_meta.version differs from this.
 *
 * RULE: any change to server/schema-d1.sql must bump SCHEMA_VERSION and update SCHEMA_SHA256
 * (CI fails otherwise: server/schema-version.test.ts). Forgetting the bump means existing DBs never
 * get the change (prod incident: #87 added plan_rules but stayed at v2 → "no such table").
 *
 * v1: initial D1 schema
 * v2: read-budget indexes (marks.updated_at, price_alerts(status, symbol), pair_cache.underlying)
 * v3: plan_rules + plan_rule_notifications (+ seeded plan rules)
 * v4: watchlist_quotes.short_name (company name for the Overview watchlist) plus fundamentals columns
 *     shares_outstanding, cap_price, fundamentals_updated_at (market cap, refreshed <= once/24h); added to
 *     existing DBs by ensureColumn in db-d1.ts
 * v5: tax_gain_loss (Overview Tax details tile: parsed Schwab realized gain/loss summary)
 */
export const SCHEMA_VERSION = 5;

/** sha256 of server/schema-d1.sql (LF line endings) at SCHEMA_VERSION. */
export const SCHEMA_SHA256 = '32e86b64e57c99a629811d9e177e96b94f437649b90adfbf5e6573c2b4460989';
