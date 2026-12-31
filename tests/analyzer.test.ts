import assert from 'node:assert/strict';
import test from 'node:test';
import {
  inspectRawFile,
  parseCsvRaw,
  parseFlexibleDate,
  runFullAnalysis,
} from '../server/analyzer.ts';

test('parseFlexibleDate handles DD-MM-YYYY and ISO formats', () => {
  assert.equal(parseFlexibleDate('31-05-2019'), '2019-05-31');
  assert.equal(parseFlexibleDate('2020-04-30'), '2020-04-30');
  assert.equal(parseFlexibleDate('20200301'), '2020-03-01');
  assert.equal(parseFlexibleDate(''), null);
});

test('inspectRawFile detects stray spaces, duplicates, and short horizon', () => {
  const csv = [
    'Region, Date, Estimated Unemployment Rate (%)',
    'Assam, 31-05-2019, 4.2',
    'Assam, 31-05-2019, 4.2',
    'Assam, 30-06-2019, 5.1',
  ].join('\n');

  const parsed = parseCsvRaw('sample.csv', csv, Buffer.byteLength(csv));
  const report = inspectRawFile(parsed);

  assert.equal(report.rowCount, 3);
  assert.equal(report.duplicateRowsRaw, 1);
  assert.ok(report.strayWhitespaceHeaderCount >= 1);
  assert.ok(report.strayWhitespaceCellCount >= 1);
  assert.equal(report.dateRange.spansTwoFullYears, false);
});

test('runFullAnalysis computes pre vs post lockdown metrics accurately', () => {
  const csv = [
    'Region, Date, Area, Estimated Unemployment Rate (%), Estimated Employed',
    'Delhi, 31-01-2020, Urban, 10.0, 500000',
    'Delhi, 29-02-2020, Urban, 12.0, 480000',
    'Delhi, 30-04-2020, Urban, 28.0, 350000',
    'Kerala, 30-04-2020, Rural, 20.0, 400000',
  ].join('\n');

  const parsed = parseCsvRaw('india.csv', csv, Buffer.byteLength(csv));
  const analysis = runFullAnalysis([parsed]);

  assert.equal(analysis.rowsAfterCleaning, 4);
  assert.equal(analysis.preLockdown.recordCount, 2);
  assert.equal(analysis.postLockdown.recordCount, 2);
  assert.ok((analysis.postLockdown.meanRate ?? 0) > (analysis.preLockdown.meanRate ?? 0));
});