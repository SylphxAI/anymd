// Server request context only. Never accept assignment fields from checkout
// JSON, form fields or a fresh manifest lookup that can differ from the offer.
export function liveOpsMetadata(locals: unknown, allowed: boolean) {
  const served = (locals as { servedLiveOps?: { subjectId?: unknown; manifestVersion?: unknown } } | undefined)?.servedLiveOps;
  if (!allowed || !served) return {};
  const { subjectId, manifestVersion } = served;
  if (typeof subjectId !== "string" || !subjectId.trim() ||
      typeof manifestVersion !== "string" || !manifestVersion.trim()) return {};
  return { liveops_product_slug: "anymd", liveops_subject_id: subjectId, liveops_manifest_version: manifestVersion };
}
