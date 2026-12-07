import type { AnalysisSummary } from '@rds/sandbox-contracts';

/** Records the native side seeds in every database. Ready-made analyses (presets.ts) replaced them. */
export const defaultModelIds = ['f1-default-teams', 'f1-default-driver-team', 'f1-default-cumulative'] as const;

/** Leaves out seeded records nobody changed. An edited one is the user's work and stays listed; nothing is deleted. */
export async function withoutUntouchedDefaults(items: AnalysisSummary[], load: (id: string) => Promise<unknown>): Promise<AnalysisSummary[]> {
  const keep = await Promise.all(items.map(async (item) => {
    if (!(defaultModelIds as readonly string[]).includes(item.id)) return true;
    try {
      const document = await load(item.id) as { createdAt?: unknown; updatedAt?: unknown } | null;
      return typeof document?.createdAt !== 'string' || document.createdAt !== document.updatedAt;
    } catch { return true; }
  }));
  return items.filter((_, index) => keep[index]);
}
