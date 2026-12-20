export type ExporterTier = 'oss' | 'pro';

export type ExportSignalRecord = {
  eventName: string;
  eventId?: string;
  exportReceipt?: string;
  anonymousId?: string;
  tier: ExporterTier;
  timestampMs: number;
  consented: boolean;
  sourceKind?: 'local_file' | 'sample';
  isSelfTest?: boolean;
  offline?: boolean;
  consentRevokedAtMs?: number;
};

export type DailyProSettlementInput = {
  dayUtc: string;
  grossSettlementCents?: number | null;
  refundsAndChargebacksCents?: number | null;
  paymentFeesCents?: number | null;
  variableCostCents?: number | null;
};

export type DailyProSettlementResult = {
  dayUtc: string;
  status: 'measured' | 'unavailable';
  grossSettlementCents: number | null;
  refundsAndChargebacksCents: number | null;
  paymentFeesCents: number | null;
  variableCostCents: number | null;
  netContributionCents: number | null;
  missingFields: string[];
};

export type ReturningExporterPolicy = {
  windowMs?: number;
  minCohortSize?: number;
};

export const defaultReturningExporterPolicy = {
  windowMs: 7 * 86_400_000,
  minCohortSize: 1,
} as const;

export type CohortSummary = {
  cohortWeek: string;
  tier: ExporterTier;
  firstExporters: number;
  matureExporters: number;
  immatureExporters: number;
  returningExporters: number;
  returningRate: number | null;
  status: 'measured' | 'unavailable';
  reason: 'cohort_not_mature' | 'below_min_cohort_size' | null;
};

export type TierTotalSummary = {
  tier: ExporterTier;
  firstExporters: number;
  matureExporters: number;
  immatureExporters: number;
  returningExporters: number;
  returningRate: number | null;
  status: 'measured' | 'unavailable';
  reason: 'cohort_not_mature' | 'below_min_cohort_size' | null;
};

export type ExcludedCounts = {
  downloadOnly: number;
  nonExportEvent: number;
  sample: number;
  selfTest: number;
  unconsentedOrOffline: number;
  postRevocation: number;
  invalidOrFutureTimestamp: number;
  missingIdentityOrReceipt: number;
  duplicateReceipt: number;
};

export type ReturningExportersReport = {
  asOfMs: number;
  policy: { windowMs: number; minCohortSize: number };
  cohorts: CohortSummary[];
  totalsByTier: Record<ExporterTier, TierTotalSummary>;
  dailyProSettlements: DailyProSettlementResult[];
  excluded: ExcludedCounts;
};

const RECEIPT_PREFIX = 'docs_exported:';

function isFiniteNum(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function extractExportReceipt(record: Pick<ExportSignalRecord, 'eventId' | 'exportReceipt'>): string | null {
  const direct = record.exportReceipt?.trim();
  if (direct) return direct;
  const id = record.eventId?.trim();
  if (id && id.startsWith(RECEIPT_PREFIX)) {
    const suffix = id.slice(RECEIPT_PREFIX.length).trim();
    if (suffix) return suffix;
  }
  return null;
}

export function isoWeekUtc(timestampMs: number): string {
  const date = new Date(timestampMs);
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86_400_000) + 1) / 7);
  return String(utc.getUTCFullYear()) + '-W' + String(weekNo).padStart(2, '0');
}

export function evaluateDailyProSettlements(inputs: readonly DailyProSettlementInput[]): DailyProSettlementResult[] {
  const sorted = [...inputs].sort((a, b) => a.dayUtc.localeCompare(b.dayUtc));
  return sorted.map((row) => {
    const missingFields: string[] = [];
    const gross = isFiniteNum(row.grossSettlementCents) ? row.grossSettlementCents : null;
    if (gross === null) missingFields.push('grossSettlementCents');
    const variable = isFiniteNum(row.variableCostCents) ? row.variableCostCents : null;
    if (variable === null) missingFields.push('variableCostCents');
    const refunds = row.refundsAndChargebacksCents === undefined
      ? 0
      : (isFiniteNum(row.refundsAndChargebacksCents) ? row.refundsAndChargebacksCents : null);
    if (refunds === null) missingFields.push('refundsAndChargebacksCents');
    const fees = row.paymentFeesCents === undefined
      ? 0
      : (isFiniteNum(row.paymentFeesCents) ? row.paymentFeesCents : null);
    if (fees === null) missingFields.push('paymentFeesCents');
    const ready = missingFields.length === 0 && gross !== null && variable !== null && refunds !== null && fees !== null;
    return {
      dayUtc: row.dayUtc,
      status: ready ? 'measured' : 'unavailable',
      grossSettlementCents: gross,
      refundsAndChargebacksCents: refunds,
      paymentFeesCents: fees,
      variableCostCents: variable,
      netContributionCents: ready ? gross - refunds - fees - variable : null,
      missingFields,
    };
  });
}

type ValidExport = {
  anonymousId: string;
  receipt: string;
  tier: ExporterTier;
  timestampMs: number;
};

function classifyRecord(
  record: ExportSignalRecord,
  asOfMs: number,
  excluded: ExcludedCounts,
): ValidExport | null {
  if (record.eventName !== 'docs_exported') {
    if (record.eventName === 'output_downloaded') excluded.downloadOnly++;
    else excluded.nonExportEvent++;
    return null;
  }
  if (record.sourceKind === 'sample') { excluded.sample++; return null; }
  if (record.isSelfTest === true) { excluded.selfTest++; return null; }
  if (!record.consented || record.offline === true) { excluded.unconsentedOrOffline++; return null; }
  if (!isFiniteNum(record.timestampMs) || record.timestampMs > asOfMs) { excluded.invalidOrFutureTimestamp++; return null; }
  if (isFiniteNum(record.consentRevokedAtMs) && record.timestampMs >= record.consentRevokedAtMs) {
    excluded.postRevocation++;
    return null;
  }
  const anonymousId = record.anonymousId?.trim();
  const receipt = extractExportReceipt(record);
  if (!anonymousId || !receipt) { excluded.missingIdentityOrReceipt++; return null; }
  const tier: ExporterTier = record.tier === 'pro' ? 'pro' : 'oss';
  return { anonymousId, receipt, tier, timestampMs: record.timestampMs };
}

function buildRateStatus(matureExporters: number, returningExporters: number, minCohortSize: number) {
  if (matureExporters === 0) return { returningRate: null, status: 'unavailable' as const, reason: 'cohort_not_mature' as const };
  if (matureExporters < minCohortSize) return { returningRate: null, status: 'unavailable' as const, reason: 'below_min_cohort_size' as const };
  return { returningRate: returningExporters / matureExporters, status: 'measured' as const, reason: null };
}

export function evaluateReturningExporters(
  records: readonly ExportSignalRecord[],
  settlements: readonly DailyProSettlementInput[],
  asOfMs: number,
  policy?: ReturningExporterPolicy,
): ReturningExportersReport {
  const windowMs = policy?.windowMs && policy.windowMs > 0 ? policy.windowMs : defaultReturningExporterPolicy.windowMs;
  const minCohortSize = policy?.minCohortSize && policy.minCohortSize > 0 ? Math.floor(policy.minCohortSize) : defaultReturningExporterPolicy.minCohortSize;
  const excluded: ExcludedCounts = {
    downloadOnly: 0, nonExportEvent: 0, sample: 0, selfTest: 0,
    unconsentedOrOffline: 0, postRevocation: 0, invalidOrFutureTimestamp: 0,
    missingIdentityOrReceipt: 0, duplicateReceipt: 0,
  };
  const perDoc = new Map<string, ValidExport>();
  for (const raw of records) {
    const valid = classifyRecord(raw, asOfMs, excluded);
    if (!valid) continue;
    const key = valid.anonymousId + '\u0000' + valid.receipt;
    const existing = perDoc.get(key);
    if (!existing) {
      perDoc.set(key, valid);
    } else {
      excluded.duplicateReceipt++;
      if (valid.timestampMs < existing.timestampMs) perDoc.set(key, valid);
    }
  }
  const byUser = new Map<string, ValidExport[]>();
  for (const item of perDoc.values()) {
    const list = byUser.get(item.anonymousId);
    if (list) list.push(item);
    else byUser.set(item.anonymousId, [item]);
  }
  const buckets = new Map<string, { cohortWeek: string; tier: ExporterTier; firstExporters: number; matureExporters: number; immatureExporters: number; returningExporters: number }>();
  const totals: Record<ExporterTier, { firstExporters: number; matureExporters: number; immatureExporters: number; returningExporters: number }> = {
    oss: { firstExporters: 0, matureExporters: 0, immatureExporters: 0, returningExporters: 0 },
    pro: { firstExporters: 0, matureExporters: 0, immatureExporters: 0, returningExporters: 0 },
  };
  for (const docs of byUser.values()) {
    docs.sort((a, b) => a.timestampMs - b.timestampMs || a.receipt.localeCompare(b.receipt));
    const first = docs[0];
    const cohortWeek = isoWeekUtc(first.timestampMs);
    const bucketKey = cohortWeek + '|' + first.tier;
    let bucket = buckets.get(bucketKey);
    if (!bucket) {
      bucket = { cohortWeek, tier: first.tier, firstExporters: 0, matureExporters: 0, immatureExporters: 0, returningExporters: 0 };
      buckets.set(bucketKey, bucket);
    }
    bucket.firstExporters++;
    totals[first.tier].firstExporters++;
    if (asOfMs - first.timestampMs < windowMs) {
      bucket.immatureExporters++;
      totals[first.tier].immatureExporters++;
      continue;
    }
    bucket.matureExporters++;
    totals[first.tier].matureExporters++;
    const returned = docs.some((doc) => doc.receipt !== first.receipt && doc.timestampMs >= first.timestampMs && doc.timestampMs - first.timestampMs <= windowMs);
    if (returned) {
      bucket.returningExporters++;
      totals[first.tier].returningExporters++;
    }
  }
  const cohorts: CohortSummary[] = [...buckets.values()]
    .sort((a, b) => a.cohortWeek.localeCompare(b.cohortWeek) || a.tier.localeCompare(b.tier))
    .map((b) => ({ ...b, ...buildRateStatus(b.matureExporters, b.returningExporters, minCohortSize) }));
  const totalsByTier: Record<ExporterTier, TierTotalSummary> = {
    oss: { tier: 'oss', ...totals.oss, ...buildRateStatus(totals.oss.matureExporters, totals.oss.returningExporters, minCohortSize) },
    pro: { tier: 'pro', ...totals.pro, ...buildRateStatus(totals.pro.matureExporters, totals.pro.returningExporters, minCohortSize) },
  };
  return {
    asOfMs,
    policy: { windowMs, minCohortSize },
    cohorts,
    totalsByTier,
    dailyProSettlements: evaluateDailyProSettlements(settlements),
    excluded,
  };
}
