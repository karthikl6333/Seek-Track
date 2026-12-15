import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TaxCsvError, normalizeHeader, parseMoney, parseSchwabGainLossCsv } from './taxGainLoss';

const sample = readFileSync(join(__dirname, '..', '..', 'fixtures', 'schwab-realized-gain-loss-sample.csv'), 'utf8');

describe('parseMoney', () => {
  it.each([
    ['$1,234.56', 1234.56],
    ['-$1,234.56', -1234.56],
    ['($1,234.56)', -1234.56],
    ['$(1,234.56)', null], // not a Schwab format; unparseable -> null rather than a wrong number
    ['-1234.56', -1234.56],
    ['$-12.00', -12],
    ['1234', 1234],
    ['0.5', 0.5],
    ['', null],
    ['--', null],
    ['N/A', null],
    [undefined, null],
    ['abc', null],
  ])('%s -> %s', (input, expected) => {
    expect(parseMoney(input as string | undefined)).toBe(expected);
  });
});

describe('normalizeHeader', () => {
  it('is case / space / punctuation tolerant', () => {
    expect(normalizeHeader(' Gain/Loss  ($) ')).toBe('gain/loss($)');
    expect(normalizeHeader('Wash Sale?')).toBe('wash sale');
    expect(normalizeHeader('SHORT TERM GAIN/LOSS')).toBe('short term gain/loss');
  });
});

describe('parseSchwabGainLossCsv', () => {
  it('sums the synthetic Schwab lot-details export and excludes the Total row', () => {
    const r = parseSchwabGainLossCsv(sample);
    expect(r.shortTerm).toBe(-472.5);
    expect(r.longTerm).toBe(90);
    expect(r.disallowedLoss).toBe(375);
    expect(r.net).toBe(-382.5);
    expect(r.lotCount).toBe(6);
    expect(r.skippedTotalRows).toBe(1);
    expect(r.unclassifiedCount).toBe(0);
  });

  it('handles CRLF line endings and a BOM', () => {
    const r = parseSchwabGainLossCsv('\uFEFF' + sample.replace(/\n/g, '\r\n'));
    expect([r.shortTerm, r.longTerm, r.disallowedLoss, r.lotCount]).toEqual([-472.5, 90, 375, 6]);
  });

  it('works with unquoted values and no title line', () => {
    const text = [
      'Symbol,Name,Gain/Loss ($),Long Term Gain/Loss,Short Term Gain/Loss,Term,Disallowed Loss',
      'AAA,AAA INC,-100.00,,-100.00,Short Term,25.00',
      'BBB,BBB INC,"1,000.00","1,000.00",,Long Term,',
      'Total,,,"1,000.00",-100.00,,25.00',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(-100);
    expect(r.longTerm).toBe(1000);
    expect(r.disallowedLoss).toBe(25);
    expect(r.lotCount).toBe(2);
  });

  it('detects columns by header name regardless of order or header casing/spacing', () => {
    const text = [
      '"Realized Gain/Loss"',
      'disallowed  loss,TERM,short-term gain/loss,Long-Term Gain/Loss,symbol',
      '"$10.00",Short Term,"-$40.00",,XYZ',
      ',Long Term,,"$15.00",XYZ',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(-40);
    expect(r.longTerm).toBe(15);
    expect(r.disallowedLoss).toBe(10);
  });

  it('classifies Gain/Loss ($) by the Term column when split columns are absent', () => {
    const text = [
      '"Symbol","Name","Closed Date","Quantity","Proceeds","Cost Basis (CB)","Gain/Loss ($)","Term","Wash Sale?","Disallowed Loss"',
      '"AAA","A","01/02/2026","1","$10.00","$12.00","($2.00)","Short Term","Yes","$2.00"',
      '"BBB","B","01/03/2026","1","$20.00","$15.00","$5.00","Long Term","No",""',
      '"CCC","C","01/04/2026","1","$20.00","$15.00","$3.00","Long","No",""',
      '"DDD","D","01/05/2026","1","$20.00","$25.00","-$5.00","Short","No",""',
      '"Total","","","","$70.00","$67.00","$1.00","","","$2.00"',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(-7);
    expect(r.longTerm).toBe(8);
    expect(r.disallowedLoss).toBe(2);
    expect(r.lotCount).toBe(4);
  });

  it('reports disallowed loss as a positive amount even if the file shows it negative', () => {
    const text = [
      'Symbol,Gain/Loss ($),Term,Disallowed Loss',
      'AAA,-50.00,Short Term,-30.00',
      'BBB,-20.00,Short Term,($20.00)',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.disallowedLoss).toBe(50);
    expect(r.warnings.some((w) => /positive/.test(w))).toBe(true);
  });

  it('skips totals rows labelled Totals / Grand Total and trailing disclosure lines', () => {
    const text = [
      'Symbol,Gain/Loss ($),Short Term Gain/Loss,Long Term Gain/Loss,Disallowed Loss',
      'AAA,10.00,10.00,,',
      'Totals,10.00,10.00,,',
      'Grand Total,10.00,10.00,,',
      '"Values may not reflect all activity. See disclosures."',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(10);
    expect(r.lotCount).toBe(1);
    expect(r.skippedTotalRows).toBe(2);
  });

  it('counts lots with no term classification separately', () => {
    const text = ['Symbol,Gain/Loss ($),Term', 'AAA,10.00,Short Term', 'BBB,5.00,'].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(10);
    expect(r.unclassifiedCount).toBe(1);
    expect(r.lotCount).toBe(2);
  });

  it('warns when there is no Disallowed Loss column', () => {
    const r = parseSchwabGainLossCsv('Symbol,Gain/Loss ($),Term\nAAA,10.00,Short Term');
    expect(r.disallowedLoss).toBe(0);
    expect(r.warnings.some((w) => /Disallowed/.test(w))).toBe(true);
  });

  it('handles quoted fields containing commas and escaped quotes', () => {
    const text = [
      'Symbol,Name,Gain/Loss ($),Term',
      'AAA,"FOO, BAR ""INC""",10.00,Short Term',
    ].join('\n');
    const r = parseSchwabGainLossCsv(text);
    expect(r.shortTerm).toBe(10);
    expect(r.lotCount).toBe(1);
  });

  it('rejects files that are not a realized gain/loss export', () => {
    expect(() => parseSchwabGainLossCsv('')).toThrow(TaxCsvError);
    expect(() =>
      parseSchwabGainLossCsv('Date,Action,Symbol,Quantity,Price\n01/02/2026,Buy,AAA,1,10'),
    ).toThrow(/header/i);
    expect(() => parseSchwabGainLossCsv('Symbol,Name,Quantity\nAAA,A,1')).toThrow(TaxCsvError);
  });
});
