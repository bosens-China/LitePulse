import type {
  FunnelReportResponse,
  FunnelStepReport,
  ProjectFunnel,
  StatsRange,
} from '../../shared/types.ts';
import { getDb } from './client.ts';
import { getRangeWindow } from './events.ts';

interface DbFunnelRow {
  id: number;
  project_id: number;
  name: string;
  steps: string;
  created_at: number;
  updated_at: number;
}

function parseSteps(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0);
    }
  } catch {
    // Ignore malformed JSON
  }
  return [];
}

function mapFunnelRow(row: DbFunnelRow): ProjectFunnel {
  return {
    id: row.id,
    project_id: row.project_id,
    name: row.name,
    steps: parseSteps(row.steps),
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function listProjectFunnels(projectId: number): ProjectFunnel[] {
  const rows = getDb()
    .prepare(
      `SELECT id, project_id, name, steps, created_at, updated_at
       FROM project_funnels
       WHERE project_id = ?
       ORDER BY created_at ASC`
    )
    .all(projectId) as DbFunnelRow[];
  return rows.map(mapFunnelRow);
}

export function findProjectFunnelById(projectId: number, funnelId: number): ProjectFunnel | null {
  const row = getDb()
    .prepare(
      `SELECT id, project_id, name, steps, created_at, updated_at
       FROM project_funnels
       WHERE project_id = ? AND id = ?`
    )
    .get(projectId, funnelId) as DbFunnelRow | undefined;
  return row ? mapFunnelRow(row) : null;
}

export function createProjectFunnel(
  projectId: number,
  params: { name: string; steps: string[] }
): ProjectFunnel {
  const now = Date.now();
  const res = getDb()
    .prepare(
      `INSERT INTO project_funnels (project_id, name, steps, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(projectId, params.name, JSON.stringify(params.steps), now, now);

  return {
    id: Number(res.lastInsertRowid),
    project_id: projectId,
    name: params.name,
    steps: params.steps,
    created_at: now,
    updated_at: now,
  };
}

export function updateProjectFunnel(
  projectId: number,
  funnelId: number,
  patch: { name?: string; steps?: string[] }
): ProjectFunnel | null {
  const existing = findProjectFunnelById(projectId, funnelId);
  if (!existing) return null;

  const nextName = patch.name ?? existing.name;
  const nextSteps = patch.steps ?? existing.steps;
  const updatedAt = Date.now();

  getDb()
    .prepare(
      `UPDATE project_funnels
       SET name = ?, steps = ?, updated_at = ?
       WHERE project_id = ? AND id = ?`
    )
    .run(nextName, JSON.stringify(nextSteps), updatedAt, projectId, funnelId);

  return findProjectFunnelById(projectId, funnelId);
}

export function deleteProjectFunnel(projectId: number, funnelId: number): boolean {
  const res = getDb()
    .prepare(`DELETE FROM project_funnels WHERE project_id = ? AND id = ?`)
    .run(projectId, funnelId);
  return res.changes > 0;
}

export function computeFunnelReport(
  projectId: number,
  funnel: ProjectFunnel,
  range: StatsRange,
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): FunnelReportResponse {
  const stepNames = funnel.steps;
  if (stepNames.length === 0) {
    return {
      funnel,
      range,
      steps: [],
      overall_conversion_rate: 0,
    };
  }

  const { sinceMs, untilMs } = getRangeWindow(range, tzOffsetMinutes, nowMs);
  const uniqueStepNames = Array.from(new Set(stepNames));
  const placeholders = uniqueStepNames.map(() => '?').join(', ');

  const rows = getDb()
    .prepare(
      `SELECT
         COALESCE(NULLIF(user_id, ''), client_id) AS actor_id,
         event_name,
         created_at
       FROM events
       WHERE project_id = ?
         AND created_at >= ?
         AND created_at < ?
         AND event_name IN (${placeholders})
       ORDER BY actor_id ASC, created_at ASC, id ASC`
    )
    .all(projectId, sinceMs, untilMs, ...uniqueStepNames) as Array<{
    actor_id: string;
    event_name: string;
    created_at: number;
  }>;

  const stepCounts = new Array<number>(stepNames.length).fill(0);

  let currentActor: string | null = null;
  let nextExpectedStep = 0;

  const flushActor = (reachedSteps: number) => {
    for (let i = 0; i < reachedSteps; i++) {
      stepCounts[i] += 1;
    }
  };

  for (const row of rows) {
    if (row.actor_id !== currentActor) {
      if (currentActor !== null) {
        flushActor(nextExpectedStep);
      }
      currentActor = row.actor_id;
      nextExpectedStep = 0;
    }

    if (nextExpectedStep < stepNames.length && row.event_name === stepNames[nextExpectedStep]) {
      nextExpectedStep += 1;
    }
  }
  if (currentActor !== null) {
    flushActor(nextExpectedStep);
  }

  const firstStepCount = stepCounts[0] ?? 0;
  const steps: FunnelStepReport[] = stepNames.map((eventName, index) => {
    const count = stepCounts[index] ?? 0;
    const prevCount = index === 0 ? count : (stepCounts[index - 1] ?? 0);
    const conversionRate = firstStepCount > 0 ? round1((count / firstStepCount) * 100) : 0;
    const stepConversionRate =
      index === 0 ? (count > 0 ? 100 : 0) : prevCount > 0 ? round1((count / prevCount) * 100) : 0;
    const dropOffCount = index === 0 ? 0 : Math.max(0, prevCount - count);
    const dropOffRate = index === 0 ? 0 : prevCount > 0 ? round1(100 - stepConversionRate) : 0;

    return {
      step_index: index,
      event_name: eventName,
      count,
      conversion_rate: conversionRate,
      step_conversion_rate: stepConversionRate,
      drop_off_count: dropOffCount,
      drop_off_rate: dropOffRate,
    };
  });

  const lastStepCount = stepCounts[stepCounts.length - 1] ?? 0;
  const overallConversionRate =
    firstStepCount > 0 ? round1((lastStepCount / firstStepCount) * 100) : 0;

  return {
    funnel,
    range,
    steps,
    overall_conversion_rate: overallConversionRate,
  };
}
