import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteTaxDetails, loadTaxDetails, saveTaxDetailsCsv, type TaxDetailsRecord } from '../../api/client';
import { fmtMoney, pnlClass } from '../../lib/format';
import { TaxCsvError, parseSchwabGainLossCsv } from '../../lib/taxGainLoss';

function formatUploadedAt(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (
    d.toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }) + ' IST'
  );
}

/**
 * Overview "Tax details" tile (replaces Plan vs price). Upload a Schwab Realized Gain/Loss CSV and
 * see short-term gain/loss, long-term gain/loss and total wash-sale disallowed loss.
 * The summary is saved server-side (D1, behind auth) so it survives reloads and follows the user
 * across devices. Uploading never touches the trades ledger or positions.
 */
export function TaxDetails() {
  const [record, setRecord] = useState<TaxDetailsRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    loadTaxDetails()
      .then((d) => {
        if (!cancelled) setRecord(d);
      })
      .catch((err) => {
        if (!cancelled) setError(`Could not load saved tax details: ${String(err?.message ?? err)}`);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const onFile = useCallback(async (file: File | null) => {
    if (!file) return;
    setError(null);
    setConfirmClear(false);
    setBusy(true);
    try {
      const text = await file.text();
      // Validate locally first for a fast, specific error message.
      const local = parseSchwabGainLossCsv(text);
      if (local.lotCount === 0) {
        throw new TaxCsvError('No lot rows found in this file.');
      }
      const saved = await saveTaxDetailsCsv(text, file.name);
      setRecord(saved);
    } catch (err) {
      setError(String((err as Error)?.message ?? err));
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  }, []);

  const onClear = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      await deleteTaxDetails();
      setRecord(null);
      setConfirmClear(false);
    } catch (err) {
      setError(`Could not clear: ${String((err as Error)?.message ?? err)}`);
    } finally {
      setBusy(false);
    }
  }, []);

  const s = record?.summary;

  return (
    <div className="card tax-details" data-testid="tax-details">
      <div className="tax-details-head">
        <h3>Tax details</h3>
        {record && (
          <div className="tax-details-actions">
            <button type="button" className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>
              Replace
            </button>
            {confirmClear ? (
              <>
                <button type="button" className="btn small danger" disabled={busy} onClick={() => void onClear()}>
                  Confirm clear
                </button>
                <button type="button" className="btn small" disabled={busy} onClick={() => setConfirmClear(false)}>
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" className="btn small" disabled={busy} onClick={() => setConfirmClear(true)}>
                Clear
              </button>
            )}
          </div>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept=".csv,text/csv"
        className="tax-details-file"
        aria-label="Upload Schwab realized gain/loss CSV"
        disabled={busy}
        onChange={(e) => void onFile(e.target.files?.[0] ?? null)}
      />

      {loading ? (
        <p className="muted tax-details-empty">Loading…</p>
      ) : s ? (
        <>
          <dl className="tax-details-grid">
            <div className="tax-details-row">
              <dt>Short-term gain/loss</dt>
              <dd className={pnlClass(s.shortTerm)}>{fmtMoney(s.shortTerm)}</dd>
            </div>
            <div className="tax-details-row">
              <dt>Long-term gain/loss</dt>
              <dd className={pnlClass(s.longTerm)}>{fmtMoney(s.longTerm)}</dd>
            </div>
            <div className="tax-details-row">
              <dt>Disallowed loss (wash sale)</dt>
              <dd className="mono">{fmtMoney(Math.abs(s.disallowedLoss))}</dd>
            </div>
          </dl>
          <div className="tax-details-meta muted">
            Net {fmtMoney(s.net)} · {s.lotCount} lot{s.lotCount === 1 ? '' : 's'}
            {s.skippedTotalRows > 0 ? ' · Total row excluded' : ''}
          </div>
          <div className="tax-details-meta muted" title={record?.fileName}>
            {record?.fileName} · uploaded {record ? formatUploadedAt(record.uploadedAt) : ''}
          </div>
          {s.warnings?.length > 0 && (
            <ul className="tax-details-warnings muted">
              {s.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="tax-details-empty">
          <p className="muted" style={{ marginTop: 0 }}>
            Upload your Schwab Realized Gain/Loss CSV (lot details) to see short-term gain/loss,
            long-term gain/loss and disallowed loss.
          </p>
          <button type="button" className="btn small" disabled={busy} onClick={() => fileRef.current?.click()}>
            {busy ? 'Reading…' : 'Upload CSV'}
          </button>
        </div>
      )}

      {busy && s && <p className="muted tax-details-meta">Saving…</p>}
      {error && (
        <p className="tax-details-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
