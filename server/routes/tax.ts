import type { Hono } from 'hono';
import {
  deleteTaxDetailsHandler,
  getTaxDetailsHandler,
  putTaxDetailsHandler,
} from '../tax/tax-gain-loss.js';

/** Routes: Overview "Tax details" tile (Schwab realized gain/loss summary). Behind the global auth. */
export function registerTaxRoutes(app: Hono): void {
  app.get('/api/tax-details', getTaxDetailsHandler);
  app.put('/api/tax-details', putTaxDetailsHandler);
  app.delete('/api/tax-details', deleteTaxDetailsHandler);
}
