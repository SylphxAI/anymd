export type OfferArm = 'control' | 'value_proof' | 'holdout';
export type LiveOpsConfig = { baseUrl: string; serverKey: string; signingSalt: string };
const knob = 'pricing.offerEmphasis';
const layer = 'pricing-offer';
const kind = 'discrete_variant';

type Assignment = { layer_id: string; kind: string; arm_key: string; value: string; payload: object };
type Result = {
  accepted?: boolean; excluded?: boolean; in_holdout: boolean; assignments: Record<string, Assignment>;
  manifest_version?: number; product_slug?: string; currency?: string; list_price_parity_locked?: boolean;
};
type Manifest = {
  product_slug: string; currency?: string; list_price_parity_locked: boolean; manifest_version: number;
  delivery_mode: string; global_holdout: { workspace_id: string };
  layers: { layer_id: string; knobs: { knob_id: string; kind: string; arms: { arm_key: string }[] }[] }[];
};

// Only the server runtime with the private official SDK installed can experiment.
// Public/local builds without it must still support ordinary pricing and checkout.
export type Growth = {
  generateIdempotencyKey(): string;
  liveops: {
    fetchSignedManifest(salt: string): Promise<{ manifest: Manifest }>;
    verifyManifestSignature(salt: string, value: unknown, signature: string): Promise<boolean>;
    recordFunnelEvent(event: Record<string, unknown>): Promise<Result>;
  };
  operations: { evaluate_subject(input: { body: object }): Promise<Result & { signature: string }> };
};

export async function growthClient(config: LiveOpsConfig): Promise<Growth> {
  const sdk = '@sylphxai/growth/client';
  const { GrowthClient, generateIdempotencyKey } = await import(/* @vite-ignore */ sdk);
  const client = new GrowthClient({
    baseUrl: config.baseUrl, liveopsServerKey: config.serverKey, timeoutMs: 750,
    fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, redirect: 'error', cache: 'no-store' }),
  });
  return { liveops: client.liveops, operations: client.operations, generateIdempotencyKey };
}

function emphasis(result: Result) {
  const a = result.assignments?.[knob];
  if (a?.layer_id !== layer || a.kind !== kind || a.value !== a.arm_key ||
      !a.payload || typeof a.payload !== 'object' || Array.isArray(a.payload) || Object.keys(a.payload).length) return;
  if (a.arm_key === 'control' || a.arm_key === 'value_proof') return a.arm_key;
}

export async function decideOffer(client: Growth, salt: string, subjectId: string) {
  const { manifest } = await client.liveops.fetchSignedManifest(salt);
  const version = manifest.manifest_version;
  const workspace = manifest.global_holdout.workspace_id;
  const offer = manifest.layers.find(l => l.layer_id === layer)?.knobs.find(k => k.knob_id === knob);
  if (manifest.product_slug !== 'anymd' || manifest.delivery_mode !== 'signed_cache' ||
      manifest.list_price_parity_locked !== true || (manifest.currency !== undefined && manifest.currency !== 'USD') ||
      !Number.isInteger(version) || version < 1 || version > 999999999 || !workspace || offer?.kind !== kind) return;

  // Growth alone evaluates the subject, including permanent holdout and exclusions.
  const body = {
    workspace_id: workspace, product_slug: 'anymd', manifest_version: version, subject_id: subjectId,
    nonce: client.generateIdempotencyKey(), region: null, locale: null, channel: null, event_attributes: null,
  };
  const { signature, ...decision } = await client.operations.evaluate_subject({ body });
  if (!await client.liveops.verifyManifestSignature(salt, ['growth.liveops.subject.v1', body, decision], signature) ||
      decision.product_slug !== 'anymd' || decision.manifest_version !== version || decision.list_price_parity_locked !== true ||
      (decision.currency !== undefined && decision.currency !== 'USD') || decision.excluded !== false ||
      decision.accepted === false || typeof decision.in_holdout !== 'boolean') return;
  const arm = decision.in_holdout ? 'holdout' : emphasis(decision);
  if (!arm || (arm !== 'holdout' && !offer.arms.some(a => a.arm_key === arm))) return;
  return { arm, manifestVersion: version } as const;
}

export async function confirmExposure(client: Growth, subject: { subjectId: string; manifestVersion: number; arm: OfferArm }, id: string) {
  const event = await client.liveops.recordFunnelEvent({
    subject_id: subject.subjectId, manifest_version: subject.manifestVersion, event_type: 'pricing_view',
    surface: 'pricing', idempotency_key: 'pricing_offer:' + id, metadata: { currency: 'USD' },
  });
  return event.accepted === true && !event.excluded && event.in_holdout === false &&
    (event.manifest_version === undefined || event.manifest_version === subject.manifestVersion) && emphasis(event) === subject.arm;
}
