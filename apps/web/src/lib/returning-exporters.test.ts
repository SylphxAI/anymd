import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  evaluateDailyProSettlements,
  evaluateReturningExporters,
  isoWeekUtc,
  type ExportSignalRecord,
} from './returning-exporters';

const DAY = 86_400_000;
const WEEK_START = Date.UTC(2026, 11, 7, 10, 0, 0);

test('deduplicates same document across reopens, excludes downloads/samples/self-tests/unconsented/offline/post-revocation', () => {
  const records: ExportSignalRecord[] = [
    { eventName: 'docs_exported', eventId: 'docs_exported:aaaa', anonymousId: 'u1', tier: 'oss', timestampMs: WEEK_START, consented: true, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:aaaa', anonymousId: 'u1', tier: 'oss', timestampMs: WEEK_START + DAY, consented: true, sourceKind: 'local_file' },
    { eventName: 'output_downloaded', eventId: 'dl:1', anonymousId: 'u1', tier: 'oss', timestampMs: WEEK_START + DAY, consented: true, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:bbbb', anonymousId: 'u2', tier: 'oss', timestampMs: WEEK_START, consented: true, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:cccc', anonymousId: 'u2', tier: 'oss', timestampMs: WEEK_START + 2 * DAY, consented: true, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:sample1', anonymousId: 'u3', tier: 'oss', timestampMs: WEEK_START, consented: true, sourceKind: 'sample' },
    { eventName: 'docs_exported', eventId: 'docs_exported:self1', anonymousId: 'u4', tier: 'oss', timestampMs: WEEK_START, consented: true, sourceKind: 'local_file', isSelfTest: true },
    { eventName: 'docs_exported', eventId: 'docs_exported:uncons', anonymousId: 'u5', tier: 'oss', timestampMs: WEEK_START, consented: false, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:off1', anonymousId: 'u6', tier: 'oss', timestampMs: WEEK_START, consented: true, offline: true, sourceKind: 'local_file' },
    { eventName: 'docs_exported', eventId: 'docs_exported:rev1', anonymousId: 'u1', tier: 'oss', timestampMs: WEEK_START + 3 * DAY, consented: true, sourceKind: 'local_file', consentRevokedAtMs: WEEK_START + 2 * DAY },
    { eventName: 'docs_exported', eventId: 'docs_exported:late1', anonymousId: 'u1', tier: 'oss', timestampMs: WEEK_START + 8 * DAY, consented: true, sourceKind: 'local_file' },
  ];
  const report = evaluateReturningExporters(records, [], WEEK_START + 9 * DAY);
  assert.equal(report.cohorts.length, 1);
  assert.equal(report.cohorts[0].cohortWeek, isoWeekUtc(WEEK_START));
  assert.equal(report.cohorts[0].tier, 'oss');
  assert.equal(report.cohorts[0].matureExporters, 2);
  assert.equal(report.cohorts[0].returningExporters, 1);
  assert.equal(report.cohorts[0].returningRate, 0.5);
  assert.equal(report.cohorts[0].status, 'measured');
  assert.equal(report.excluded.duplicateReceipt, 1);
  assert.equal(report.excluded.downloadOnly, 1);
  assert.equal(report.excluded.sample, 1);
  assert.equal(report.excluded.selfTest, 1);
  assert.equal(report.excluded.unconsentedOrOffline, 2);
  assert.equal(report.excluded.postRevocation, 1);
});

test('separates oss and pro cohorts by week and keeps immature cohorts unavailable without extrapolation', () => {
  const records: ExportSignalRecord[] = [
    { eventName: 'docs_exported', eventId: 'docs_exported:p1', anonymousId: 'pro1', tier: 'pro', timestampMs: WEEK_START, consented: true },
    { eventName: 'docs_exported', eventId: 'docs_exported:p2', anonymousId: 'pro1', tier: 'pro', timestampMs: WEEK_START + 6 * DAY, consented: true },
    { eventName: 'docs_exported', eventId: 'docs_exported:o1', anonymousId: 'oss1', tier: 'oss', timestampMs: WEEK_START + 5 * DAY, consented: true },
    { eventName: 'docs_exported', eventId: 'docs_exported:o2', anonymousId: 'oss1', tier: 'oss', timestampMs: WEEK_START + 6 * DAY, consented: true },
  ];
  const asOf = WEEK_START + 7 * DAY;
  const report = evaluateReturningExporters(records, [], asOf);
  assert.equal(report.totalsByTier.pro.status, 'measured');
  assert.equal(report.totalsByTier.pro.matureExporters, 1);
  assert.equal(report.totalsByTier.pro.returningExporters, 1);
  assert.equal(report.totalsByTier.pro.returningRate, 1);
  assert.equal(report.totalsByTier.oss.status, 'unavailable');
  assert.equal(report.totalsByTier.oss.reason, 'cohort_not_mature');
  assert.equal(report.totalsByTier.oss.immatureExporters, 1);
  assert.equal(report.totalsByTier.oss.matureExporters, 0);
  assert.equal(report.totalsByTier.oss.returningRate, null);
});

test('daily Pro settlement computes net contribution only when settlement and variable costs are complete', () => {
  const rows = evaluateDailyProSettlements([
    { dayUtc: '2026-12-19', grossSettlementCents: 4900, refundsAndChargebacksCents: 0, paymentFeesCents: 175, variableCostCents: 425 },
    { dayUtc: '2026-12-20', grossSettlementCents: 4900, paymentFeesCents: 175, variableCostCents: null },
    { dayUtc: '2026-12-21', grossSettlementCents: undefined, variableCostCents: 300 },
  ]);
  assert.equal(rows[0].status, 'measured');
  assert.equal(rows[0].netContributionCents, 4300);
  assert.deepEqual(rows[0].missingFields, []);
  assert.equal(rows[1].status, 'unavailable');
  assert.equal(rows[1].netContributionCents, null);
  assert.deepEqual(rows[1].missingFields, ['variableCostCents']);
  assert.equal(rows[2].status, 'unavailable');
  assert.equal(rows[2].netContributionCents, null);
  assert.deepEqual(rows[2].missingFields, ['grossSettlementCents']);
});
