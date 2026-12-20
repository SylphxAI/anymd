import { signalStorage } from './consent';

export const exportDedupeKey = signalStorage + '.exported-docs';
export const defaultExportDedupeTtlMs = 7 * 86_400_000;
export const defaultExportDedupeMaxDocs = 64;

export type ExportDedupePolicy = {
  ttlMs?: number;
  maxDocs?: number;
};

export type ExportDedupeClaim = {
  receipt: string;
};

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

type ExportDedupeRecord = {
  v: 1;
  salt: string;
  docs: Record<string, number>;
};

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;
const HEX_32 = /^[0-9a-f]{32}$/;
const encoder = new TextEncoder();

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function fnv1a64Hex(input: string): string {
  let hash = FNV_OFFSET;
  const bytes = encoder.encode(input);
  for (let i = 0; i < bytes.length; i++) {
    hash ^= BigInt(bytes[i]);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, '0');
}

function randomSalt(): string {
  const bytes = new Uint8Array(16);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function stripConverterFrontMatter(normalized: string): string {
  const lines = normalized.split('\n');
  if (lines[0]?.trim() !== '---') return normalized;
  const keys = new Set<string>();
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trim() === '---' && keys.size > 0) {
      if (!keys.has('source') && !keys.has('format')) return normalized;
      const body = lines.slice(i + 1).join('\n').trim();
      if (body) return body;
      return lines.slice(1, i).filter((line) => !/^source:[ \t]*/i.test(line)).join('\n').trim();
    }
    const field = /^([\w-]+):[ \t]*(.*)$/.exec(lines[i]);
    if (!field) break;
    keys.add(field[1].toLowerCase());
  }
  return normalized;
}

export function normalizeExportMarkdown(markdown: string): string {
  return stripConverterFrontMatter(markdown.replace(/\r\n?/g, '\n').trim());
}

export function saltedDocumentReceipt(salt: string, normalizedMarkdown: string): string {
  const laneA = fnv1a64Hex('lane1:' + salt + '\u0000' + normalizedMarkdown);
  const laneB = fnv1a64Hex('lane2:' + salt + '\u0000' + normalizedMarkdown);
  return laneA + laneB;
}

function parseRecord(raw: string | null): ExportDedupeRecord | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const candidate = parsed as Record<string, unknown>;
    if (candidate.v !== 1 || typeof candidate.salt !== 'string' || !HEX_32.test(candidate.salt)) return null;
    if (!candidate.docs || typeof candidate.docs !== 'object') return null;
    const docs: Record<string, number> = {};
    for (const [key, value] of Object.entries(candidate.docs as Record<string, unknown>)) {
      if (HEX_32.test(key) && typeof value === 'number' && Number.isFinite(value)) docs[key] = value;
    }
    return { v: 1, salt: candidate.salt, docs };
  } catch {
    return null;
  }
}

function pruneDocs(docs: Record<string, number>, nowMs: number, ttlMs: number, maxDocs: number): Record<string, number> {
  const entries = Object.entries(docs).filter(([, ts]) => nowMs - ts < ttlMs);
  entries.sort((a, b) => a[1] - b[1]);
  const trimmed = entries.length > maxDocs ? entries.slice(entries.length - maxDocs) : entries;
  return Object.fromEntries(trimmed);
}

export function clearExportDedupe(storage?: StorageLike | null): void {
  const target = storage === undefined ? defaultStorage() : storage;
  if (!target) return;
  try {
    target.removeItem(exportDedupeKey);
  } catch {
    /* storage errors never block consent revocation */
  }
}

// Local salted receipt deduplication for consented local-file exports.
// Never writes before consent, never stores plaintext or filenames, and clears on revocation.
export function claimLocalDocExport(
  markdown: string,
  nowMs: number,
  allowed: boolean,
  options?: ExportDedupePolicy & { storage?: StorageLike | null },
): ExportDedupeClaim | null {
  if (!allowed || !Number.isFinite(nowMs)) return null;
  const normalized = normalizeExportMarkdown(markdown);
  if (!normalized) return null;
  const storage = options && 'storage' in options ? options.storage : defaultStorage();
  if (!storage) return null;
  const ttlMs = options?.ttlMs && options.ttlMs > 0 ? options.ttlMs : defaultExportDedupeTtlMs;
  const maxDocs = options?.maxDocs && options.maxDocs > 0 ? Math.floor(options.maxDocs) : defaultExportDedupeMaxDocs;
  let raw: string | null = null;
  try {
    raw = storage.getItem(exportDedupeKey);
  } catch {
    return null;
  }
  const existing = parseRecord(raw);
  const salt = existing ? existing.salt : randomSalt();
  const activeDocs = pruneDocs(existing ? existing.docs : {}, nowMs, ttlMs, maxDocs);
  const receipt = saltedDocumentReceipt(salt, normalized);
  if (receipt in activeDocs) return null;
  activeDocs[receipt] = nowMs;
  const nextDocs = pruneDocs(activeDocs, nowMs, ttlMs, maxDocs);
  try {
    storage.setItem(exportDedupeKey, JSON.stringify({ v: 1, salt, docs: nextDocs }));
  } catch {
    return null;
  }
  return { receipt };
}
