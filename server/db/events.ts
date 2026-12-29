import { QUERY_BUILTIN_GROUP_BY_COLUMNS, QUERY_PROP_KEY_REGEX } from '../../shared/schemas.ts';
import type {
  CustomEventRank,
  EventDetailItem,
  OverviewSparklinePoint,
  Project,
  ProjectHealthStatus,
  ProjectOverviewItem,
  ProjectQueryResponse,
  ProjectQueryRow,
  ProjectRetentionResponse,
  ProjectStatsResponse,
  ProjectsOverviewResponse,
  RankedItem,
  RetentionCohortRow,
  StatsRange,
  StatsSummary,
  TrendPoint,
  UserTimelineResponse,
  VerifyProjectIngestResponse,
  VerifyProjectRecentEvent,
} from '../../shared/types.ts';
import { classifyReferer } from '../utils/telemetry.ts';
import { getDb } from './client.ts';

const ONLINE_WINDOW_MS = 5 * 60_000;
const STALE_PROJECT_MS = 7 * 86_400_000;

export interface InsertEventRow {
  project_id: number;
  event_name: string;
  client_id: string;
  user_id: string | null;
  platform: string;
  app_version: string | null;
  os: string | null;
  browser: string | null;
  country: string;
  url: string | null;
  referer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  arch: string | null;
  device_type: string | null;
  duration_ms: number | null;
  session_id: string | null;
  props: string;
  created_at: number;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function computeDeltaPct(current: number, previous: number): number | null {
  if (previous === 0) {
    return current === 0 ? 0 : null;
  }
  return round1(((current - previous) / previous) * 100);
}

function formatUtcDateKey(ms: number): string {
  const d = new Date(ms);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function parsePropsJson(raw: string | null): Record<string, unknown> {
  if (!raw) return {};
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      return obj as Record<string, unknown>;
    }
  } catch {
    // Ignore malformed JSON
  }
  return {};
}

export function insertEventsBatch(rows: InsertEventRow[]): void {
  if (rows.length === 0) {
    return;
  }
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO events (
       project_id, event_name, client_id, user_id, platform, app_version,
       os, browser, country, url, referer,
       utm_source, utm_medium, utm_campaign, arch, device_type, duration_ms, session_id,
       props, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction((items: InsertEventRow[]) => {
    for (const row of items) {
      stmt.run(
        row.project_id,
        row.event_name,
        row.client_id,
        row.user_id,
        row.platform,
        row.app_version,
        row.os,
        row.browser,
        row.country,
        row.url,
        row.referer,
        row.utm_source,
        row.utm_medium,
        row.utm_campaign,
        row.arch,
        row.device_type,
        row.duration_ms,
        row.session_id,
        row.props,
        row.created_at
      );
    }
  });
  tx(rows);
}

export function getRangeWindow(
  range: StatsRange,
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): {
  sinceMs: number;
  untilMs: number;
  prevSinceMs: number;
  prevUntilMs: number;
  tzOffsetMs: number;
  bucketMode: 'hour' | 'day';
  slots: { key: string; label: string }[];
} {
  const tzOffsetMs = tzOffsetMinutes * 60_000;
  const shiftedNowMs = nowMs + tzOffsetMs;
  const slots: { key: string; label: string }[] = [];

  const todayStartShifted = new Date(shiftedNowMs);
  todayStartShifted.setUTCHours(0, 0, 0, 0);
  const todayStartShiftedMs = todayStartShifted.getTime();

  if (range === 'today') {
    const startShiftedMs = todayStartShiftedMs;
    for (let i = 0; i < 24; i++) {
      const d = new Date(startShiftedMs + i * 3_600_000);
      const key = `${formatUtcDateKey(d.getTime())} ${String(d.getUTCHours()).padStart(2, '0')}`;
      slots.push({ key, label: `${String(d.getUTCHours()).padStart(2, '0')}:00` });
    }
    const sinceMs = startShiftedMs - tzOffsetMs;
    const untilMs = sinceMs + 86_400_000;
    return {
      sinceMs,
      untilMs,
      prevSinceMs: sinceMs - 86_400_000,
      prevUntilMs: sinceMs,
      tzOffsetMs,
      bucketMode: 'hour',
      slots,
    };
  }

  if (range === 'yesterday') {
    const startShiftedMs = todayStartShiftedMs - 86_400_000;
    for (let i = 0; i < 24; i++) {
      const d = new Date(startShiftedMs + i * 3_600_000);
      const key = `${formatUtcDateKey(d.getTime())} ${String(d.getUTCHours()).padStart(2, '0')}`;
      slots.push({ key, label: `${String(d.getUTCHours()).padStart(2, '0')}:00` });
    }
    const sinceMs = startShiftedMs - tzOffsetMs;
    const untilMs = sinceMs + 86_400_000;
    return {
      sinceMs,
      untilMs,
      prevSinceMs: sinceMs - 86_400_000,
      prevUntilMs: sinceMs,
      tzOffsetMs,
      bucketMode: 'hour',
      slots,
    };
  }

  if (range === '24h') {
    const endHour = new Date(shiftedNowMs);
    endHour.setUTCMinutes(0, 0, 0);
    const startShiftedMs = endHour.getTime() - 23 * 3_600_000;
    for (let i = 0; i < 24; i++) {
      const d = new Date(startShiftedMs + i * 3_600_000);
      const hh = String(d.getUTCHours()).padStart(2, '0');
      slots.push({
        key: `${formatUtcDateKey(d.getTime())} ${hh}`,
        label: `${hh}:00`,
      });
    }
    const sinceMs = startShiftedMs - tzOffsetMs;
    const untilMs = endHour.getTime() + 3_600_000 - tzOffsetMs;
    return {
      sinceMs,
      untilMs,
      prevSinceMs: sinceMs - 24 * 3_600_000,
      prevUntilMs: sinceMs,
      tzOffsetMs,
      bucketMode: 'hour',
      slots,
    };
  }

  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  const startShiftedMs = todayStartShiftedMs - (days - 1) * 86_400_000;
  for (let i = 0; i < days; i++) {
    const d = new Date(startShiftedMs + i * 86_400_000);
    const key = formatUtcDateKey(d.getTime());
    const mm = d.getUTCMonth() + 1;
    const dd = d.getUTCDate();
    slots.push({
      key,
      label: `${mm}/${dd}`,
    });
  }
  const sinceMs = startShiftedMs - tzOffsetMs;
  const untilMs = todayStartShiftedMs + 86_400_000 - tzOffsetMs;
  return {
    sinceMs,
    untilMs,
    prevSinceMs: sinceMs - days * 86_400_000,
    prevUntilMs: sinceMs,
    tzOffsetMs,
    bucketMode: 'day',
    slots,
  };
}

function querySummaryWindow(projectId: number, sinceMs: number, untilMs: number): StatsSummary {
  const row = getDb()
    .prepare(
      `SELECT
         COUNT(DISTINCT client_id) AS uv,
         SUM(CASE WHEN event_name != '$pageleave' THEN 1 ELSE 0 END) AS pv,
         SUM(CASE WHEN event_name NOT LIKE '$%' THEN 1 ELSE 0 END) AS custom_events,
         COUNT(DISTINCT CASE WHEN user_id IS NOT NULL AND user_id != '' THEN user_id END) AS identified_users
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?`
    )
    .get(projectId, sinceMs, untilMs) as {
    uv: number;
    pv: number | null;
    custom_events: number | null;
    identified_users: number;
  };

  return {
    uv: row.uv ?? 0,
    pv: row.pv ?? 0,
    customEvents: row.custom_events ?? 0,
    identifiedUsers: row.identified_users ?? 0,
  };
}

export function queryProjectStats(
  projectId: number,
  range: StatsRange,
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): ProjectStatsResponse {
  const db = getDb();
  const { sinceMs, untilMs, prevSinceMs, prevUntilMs, tzOffsetMs, bucketMode, slots } =
    getRangeWindow(range, tzOffsetMinutes, nowMs);

  const summary = querySummaryWindow(projectId, sinceMs, untilMs);
  const previousSummary = querySummaryWindow(projectId, prevSinceMs, prevUntilMs);

  const onlineRow = db
    .prepare(
      `SELECT COUNT(DISTINCT client_id) AS online_now
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at <= ?`
    )
    .get(projectId, nowMs - ONLINE_WINDOW_MS, nowMs + 60_000) as { online_now: number };

  const bounceRow = db
    .prepare(
      `SELECT
         COUNT(*) AS total_sessions,
         SUM(CASE WHEN event_count <= 1 THEN 1 ELSE 0 END) AS bounced_sessions
       FROM (
         SELECT
           COALESCE(NULLIF(session_id, ''), client_id) AS sid,
           COUNT(*) AS event_count
         FROM events
         WHERE project_id = ? AND created_at >= ? AND created_at < ? AND event_name != '$pageleave'
         GROUP BY sid
       )`
    )
    .get(projectId, sinceMs, untilMs) as {
    total_sessions: number;
    bounced_sessions: number | null;
  };
  const bounceRate =
    bounceRow.total_sessions > 0
      ? round1(((bounceRow.bounced_sessions ?? 0) / bounceRow.total_sessions) * 100)
      : 0;

  const durationRow = db
    .prepare(
      `SELECT AVG(duration_ms) AS avg_duration_ms
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND duration_ms IS NOT NULL AND duration_ms > 0`
    )
    .get(projectId, sinceMs, untilMs) as { avg_duration_ms: number | null };
  const avgDurationMs =
    durationRow.avg_duration_ms !== null ? Math.round(durationRow.avg_duration_ms) : 0;

  const strftimeFormat = bucketMode === 'hour' ? '%Y-%m-%d %H' : '%Y-%m-%d';
  const trendRows = db
    .prepare(
      `SELECT
         strftime('${strftimeFormat}', (created_at + ?) / 1000, 'unixepoch') AS bucket,
         COUNT(DISTINCT client_id) AS uv,
         SUM(CASE WHEN event_name != '$pageleave' THEN 1 ELSE 0 END) AS pv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
       GROUP BY bucket
       ORDER BY bucket ASC`
    )
    .all(tzOffsetMs, projectId, sinceMs, untilMs) as {
    bucket: string;
    uv: number;
    pv: number | null;
  }[];

  const trendMap = new Map(trendRows.map((row) => [row.bucket, row]));
  const trend: TrendPoint[] = slots.map((slot) => {
    const hit = trendMap.get(slot.key);
    return {
      bucket: slot.key,
      label: slot.label,
      uv: hit?.uv ?? 0,
      pv: hit?.pv ?? 0,
    };
  });

  const topPages = db
    .prepare(
      `SELECT url AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND url IS NOT NULL AND url != ''
       GROUP BY url
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const topReferers = db
    .prepare(
      `SELECT referer AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND referer IS NOT NULL AND referer != ''
       GROUP BY referer
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  // Referer smart categories (exact distinct UV per category)
  const refererClientRows = db
    .prepare(
      `SELECT COALESCE(NULLIF(referer, ''), '') AS referer, client_id, COUNT(*) AS cnt
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY referer, client_id`
    )
    .all(projectId, sinceMs, untilMs) as Array<{
    referer: string;
    client_id: string;
    cnt: number;
  }>;

  const categoryAgg = new Map<string, { count: number; clients: Set<string> }>();
  for (const row of refererClientRows) {
    const cat = classifyReferer(row.referer || null);
    let bucket = categoryAgg.get(cat);
    if (!bucket) {
      bucket = { count: 0, clients: new Set<string>() };
      categoryAgg.set(cat, bucket);
    }
    bucket.count += row.cnt;
    bucket.clients.add(row.client_id);
  }
  const refererCategories: RankedItem[] = Array.from(categoryAgg.entries())
    .map(([name, agg]) => ({ name, count: agg.count, uv: agg.clients.size }))
    .sort((a, b) => b.count - a.count);

  const utmSources = db
    .prepare(
      `SELECT utm_source AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND utm_source IS NOT NULL AND utm_source != ''
       GROUP BY utm_source
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const utmCampaigns = db
    .prepare(
      `SELECT utm_campaign AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND utm_campaign IS NOT NULL AND utm_campaign != ''
       GROUP BY utm_campaign
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const osBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(os, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const browserBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(browser, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const platformBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(platform, ''), 'web') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const versionBreakdown = db
    .prepare(
      `SELECT app_version AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND app_version IS NOT NULL AND app_version != ''
       GROUP BY app_version
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const deviceTypes = db
    .prepare(
      `SELECT COALESCE(NULLIF(device_type, ''), 'other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const countries = db
    .prepare(
      `SELECT COALESCE(NULLIF(country, ''), 'Unknown') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
       GROUP BY name
       ORDER BY count DESC
       LIMIT 15`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const architectures = db
    .prepare(
      `SELECT arch AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND event_name != '$pageleave'
         AND arch IS NOT NULL AND arch != ''
       GROUP BY arch
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const errorPages = db
    .prepare(
      `SELECT
         COALESCE(NULLIF(url, ''), event_name) AS name,
         COUNT(*) AS count,
         COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ?
         AND (
           event_name IN ('$error', '$404', 'error', '404')
           OR event_name LIKE '%_error'
           OR event_name LIKE '%_failed'
         )
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs, untilMs) as RankedItem[];

  const customEvents = db
    .prepare(
      `SELECT
         event_name,
         COUNT(*) AS count,
         COUNT(DISTINCT client_id) AS uv,
         MAX(created_at) AS last_seen
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at < ? AND event_name NOT LIKE '$%'
       GROUP BY event_name
       ORDER BY count DESC
       LIMIT 30`
    )
    .all(projectId, sinceMs, untilMs) as CustomEventRank[];

  return {
    range,
    summary,
    previous_summary: previousSummary,
    online_now: onlineRow.online_now ?? 0,
    bounce_rate: bounceRate,
    avg_duration_ms: avgDurationMs,
    trend,
    topPages,
    topReferers,
    referer_categories: refererCategories,
    utm_sources: utmSources,
    utm_campaigns: utmCampaigns,
    osBreakdown,
    browserBreakdown,
    platformBreakdown,
    versionBreakdown,
    device_types: deviceTypes,
    countries,
    architectures,
    error_pages: errorPages,
    customEvents,
  };
}

export function queryProjectsOverview(
  projects: Project[],
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): ProjectsOverviewResponse {
  if (projects.length === 0) {
    return { items: [], generated_at: nowMs };
  }

  const db = getDb();
  const tzOffsetMs = tzOffsetMinutes * 60_000;
  const shiftedNowMs = nowMs + tzOffsetMs;
  const todayStartShifted = new Date(shiftedNowMs);
  todayStartShifted.setUTCHours(0, 0, 0, 0);
  const todayStartShiftedMs = todayStartShifted.getTime();

  const dates7d: string[] = [];
  const start7dShiftedMs = todayStartShiftedMs - 6 * 86_400_000;
  for (let i = 0; i < 7; i++) {
    dates7d.push(formatUtcDateKey(start7dShiftedMs + i * 86_400_000));
  }
  const todayKey = dates7d[6];
  const yesterdayKey = dates7d[5];
  const since7dMs = start7dShiftedMs - tzOffsetMs;
  const untilMs = todayStartShiftedMs + 86_400_000 - tzOffsetMs;

  const projectIds = projects.map((p) => p.id);
  const placeholders = projectIds.map(() => '?').join(', ');

  const dailyRows = db
    .prepare(
      `SELECT
         project_id,
         strftime('%Y-%m-%d', (created_at + ?) / 1000, 'unixepoch') AS day_key,
         COUNT(DISTINCT client_id) AS uv,
         SUM(CASE WHEN event_name != '$pageleave' THEN 1 ELSE 0 END) AS pv
       FROM events
       WHERE project_id IN (${placeholders}) AND created_at >= ? AND created_at < ?
       GROUP BY project_id, day_key`
    )
    .all(tzOffsetMs, ...projectIds, since7dMs, untilMs) as Array<{
    project_id: number;
    day_key: string;
    uv: number;
    pv: number | null;
  }>;

  const dailyMap = new Map<number, Map<string, { uv: number; pv: number }>>();
  for (const row of dailyRows) {
    let projMap = dailyMap.get(row.project_id);
    if (!projMap) {
      projMap = new Map();
      dailyMap.set(row.project_id, projMap);
    }
    projMap.set(row.day_key, { uv: row.uv ?? 0, pv: row.pv ?? 0 });
  }

  const onlineRows = db
    .prepare(
      `SELECT project_id, COUNT(DISTINCT client_id) AS online_5m
       FROM events
       WHERE project_id IN (${placeholders}) AND created_at >= ? AND created_at <= ?
       GROUP BY project_id`
    )
    .all(...projectIds, nowMs - ONLINE_WINDOW_MS, nowMs + 60_000) as Array<{
    project_id: number;
    online_5m: number;
  }>;
  const onlineMap = new Map(onlineRows.map((r) => [r.project_id, r.online_5m]));

  // Fallback MAX(created_at) for projects migrated from V1 whose last_event_at wasn't backfilled yet
  const lastEventRows = db
    .prepare(
      `SELECT project_id, MAX(created_at) AS last_event_at
       FROM events
       WHERE project_id IN (${placeholders})
       GROUP BY project_id`
    )
    .all(...projectIds) as Array<{ project_id: number; last_event_at: number | null }>;
  const lastEventMap = new Map(lastEventRows.map((r) => [r.project_id, r.last_event_at]));

  const items: ProjectOverviewItem[] = projects.map((project) => {
    const projDays = dailyMap.get(project.id);
    const sparkline7d: OverviewSparklinePoint[] = dates7d.map((date) => {
      const hit = projDays?.get(date);
      return { date, uv: hit?.uv ?? 0, pv: hit?.pv ?? 0 };
    });

    const todayStats = projDays?.get(todayKey) ?? { uv: 0, pv: 0 };
    const yesterdayStats = projDays?.get(yesterdayKey) ?? { uv: 0, pv: 0 };
    const lastEventAt = project.last_event_at ?? lastEventMap.get(project.id) ?? null;

    let health: ProjectHealthStatus;
    if (project.status === 'suspended') {
      health = 'suspended';
    } else if (lastEventAt === null) {
      health = 'never';
    } else if (nowMs - lastEventAt > STALE_PROJECT_MS) {
      health = 'stale';
    } else {
      health = 'active';
    }

    return {
      project: { ...project, last_event_at: lastEventAt },
      today_uv: todayStats.uv,
      today_pv: todayStats.pv,
      yesterday_uv: yesterdayStats.uv,
      yesterday_pv: yesterdayStats.pv,
      uv_delta_pct: computeDeltaPct(todayStats.uv, yesterdayStats.uv),
      pv_delta_pct: computeDeltaPct(todayStats.pv, yesterdayStats.pv),
      sparkline_7d: sparkline7d,
      online_5m: onlineMap.get(project.id) ?? 0,
      last_event_at: lastEventAt,
      health,
    };
  });

  return { items, generated_at: nowMs };
}

export function queryProjectVerify(
  projectId: number,
  windowMinutes = 15,
  eventName?: string,
  nowMs = Date.now()
): VerifyProjectIngestResponse {
  const clampedWindow = Math.max(1, Math.min(1440, Math.trunc(windowMinutes)));
  const sinceMs = nowMs - clampedWindow * 60_000;
  const db = getDb();

  const whereClause = eventName
    ? `project_id = ? AND created_at >= ? AND event_name = ?`
    : `project_id = ? AND created_at >= ?`;
  const params = eventName ? [projectId, sinceMs, eventName] : [projectId, sinceMs];

  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS event_count, MAX(created_at) AS last_event_at
       FROM events
       WHERE ${whereClause}`
    )
    .get(...params) as { event_count: number; last_event_at: number | null };

  const recentEvents = db
    .prepare(
      `SELECT event_name, platform, url, app_version, created_at
       FROM events
       WHERE ${whereClause}
       ORDER BY created_at DESC
       LIMIT 10`
    )
    .all(...params) as VerifyProjectRecentEvent[];

  return {
    project_id: projectId,
    verified: countRow.event_count > 0,
    window_minutes: clampedWindow,
    event_count: countRow.event_count,
    last_event_at: countRow.last_event_at ?? null,
    recent_events: recentEvents,
  };
}

const BUILTIN_COLUMN_SQL: Record<string, string> = Object.fromEntries(
  QUERY_BUILTIN_GROUP_BY_COLUMNS.map((col) => [col, col])
);

function resolveSafePropJsonPath(propKey: string): string {
  if (!QUERY_PROP_KEY_REGEX.test(propKey)) {
    throw new Error(`Unsafe prop key: ${propKey}`);
  }
  return `$.${propKey}`;
}

export function queryProjectGeneric(
  projectId: number,
  params: {
    event_name?: string;
    range: StatsRange;
    tz: number;
    group_by?: string;
    metrics: string[];
    limit: number;
  },
  nowMs = Date.now()
): ProjectQueryResponse {
  const { sinceMs, untilMs } = getRangeWindow(params.range, params.tz, nowMs);

  // Defense-in-depth validation before building any SQL expression
  let groupExpr: string | null = null;
  if (params.group_by) {
    if (Object.hasOwn(BUILTIN_COLUMN_SQL, params.group_by)) {
      groupExpr = `COALESCE(NULLIF(CAST(${BUILTIN_COLUMN_SQL[params.group_by]} AS TEXT), ''), '(none)')`;
    } else if (params.group_by.startsWith('props.')) {
      const safePath = resolveSafePropJsonPath(params.group_by.slice(6));
      groupExpr = `COALESCE(NULLIF(CAST(json_extract(props, '${safePath}') AS TEXT), ''), '(none)')`;
    } else {
      throw new Error(`Invalid group_by: ${params.group_by}`);
    }
  }

  const metricSelects: string[] = [];
  params.metrics.forEach((metric, index) => {
    const alias = `m_${index}`;
    if (metric === 'count') {
      metricSelects.push(`COUNT(*) AS ${alias}`);
    } else if (metric === 'unique_users') {
      metricSelects.push(`COUNT(DISTINCT COALESCE(NULLIF(user_id, ''), client_id)) AS ${alias}`);
    } else if (metric.startsWith('sum:props.') || metric.startsWith('avg:props.')) {
      const fn = metric.startsWith('sum:') ? 'SUM' : 'AVG';
      const safePath = resolveSafePropJsonPath(metric.slice(10));
      const numericExpr = `CASE
        WHEN typeof(json_extract(props, '${safePath}')) IN ('integer', 'real')
          THEN CAST(json_extract(props, '${safePath}') AS REAL)
        ELSE NULL
      END`;
      metricSelects.push(`COALESCE(${fn}(${numericExpr}), 0) AS ${alias}`);
    } else {
      throw new Error(`Invalid metric: ${metric}`);
    }
  });

  const whereParts = ['project_id = ?', 'created_at >= ?', 'created_at < ?'];
  const sqlParams: Array<string | number> = [projectId, sinceMs, untilMs];
  if (params.event_name) {
    whereParts.push('event_name = ?');
    sqlParams.push(params.event_name);
  }

  const sql = groupExpr
    ? `SELECT ${groupExpr} AS group_key, ${metricSelects.join(', ')}
       FROM events
       WHERE ${whereParts.join(' AND ')}
       GROUP BY group_key
       ORDER BY m_0 DESC
       LIMIT ?`
    : `SELECT NULL AS group_key, ${metricSelects.join(', ')}
       FROM events
       WHERE ${whereParts.join(' AND ')}`;

  if (groupExpr) {
    sqlParams.push(params.limit);
  }

  const rawRows = getDb()
    .prepare(sql)
    .all(...sqlParams) as Array<Record<string, unknown>>;

  const rows: ProjectQueryRow[] = rawRows.map((raw) => {
    const values: Record<string, number> = {};
    params.metrics.forEach((metric, index) => {
      const rawVal = Number(raw[`m_${index}`] ?? 0);
      values[metric] = Number.isFinite(rawVal) ? Math.round(rawVal * 1000) / 1000 : 0;
    });
    return {
      group: raw.group_key === null || raw.group_key === undefined ? null : String(raw.group_key),
      values,
    };
  });

  return {
    project_id: projectId,
    range: params.range,
    event_name: params.event_name ?? null,
    group_by: params.group_by ?? null,
    metrics: params.metrics,
    rows,
  };
}

export function queryProjectRetention(
  projectId: number,
  days: 7 | 14 | 30 = 14,
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): ProjectRetentionResponse {
  const db = getDb();
  const tzOffsetMs = tzOffsetMinutes * 60_000;
  const shiftedNowMs = nowMs + tzOffsetMs;
  const todayStartShifted = new Date(shiftedNowMs);
  todayStartShifted.setUTCHours(0, 0, 0, 0);
  const todayStartShiftedMs = todayStartShifted.getTime();
  const todayEndMs = todayStartShiftedMs + 86_400_000 - tzOffsetMs;

  const activeRow = db
    .prepare(
      `SELECT
         COUNT(DISTINCT CASE WHEN created_at >= ? THEN COALESCE(NULLIF(user_id, ''), client_id) END) AS dau,
         COUNT(DISTINCT CASE WHEN created_at >= ? THEN COALESCE(NULLIF(user_id, ''), client_id) END) AS wau,
         COUNT(DISTINCT CASE WHEN created_at >= ? THEN COALESCE(NULLIF(user_id, ''), client_id) END) AS mau
       FROM events
       WHERE project_id = ? AND created_at >= ? AND created_at <= ?`
    )
    .get(
      nowMs - 86_400_000,
      nowMs - 7 * 86_400_000,
      nowMs - 30 * 86_400_000,
      projectId,
      nowMs - 30 * 86_400_000,
      nowMs + 60_000
    ) as { dau: number; wau: number; mau: number };

  const dau = activeRow.dau ?? 0;
  const wau = activeRow.wau ?? 0;
  const mau = activeRow.mau ?? 0;
  const stickiness = mau > 0 ? round1((dau / mau) * 100) : 0;

  // Fetch distinct (actor, local_day) pairs across project history up to today
  const activityRows = db
    .prepare(
      `SELECT DISTINCT
         COALESCE(NULLIF(user_id, ''), client_id) AS actor_id,
         strftime('%Y-%m-%d', (created_at + ?) / 1000, 'unixepoch') AS active_day
       FROM events
       WHERE project_id = ? AND created_at < ?`
    )
    .all(tzOffsetMs, projectId, todayEndMs) as Array<{
    actor_id: string;
    active_day: string;
  }>;

  const actorFirstDay = new Map<string, string>();
  const actorDays = new Map<string, Set<string>>();

  for (const row of activityRows) {
    let daySet = actorDays.get(row.actor_id);
    if (!daySet) {
      daySet = new Set<string>();
      actorDays.set(row.actor_id, daySet);
    }
    daySet.add(row.active_day);

    const prevFirst = actorFirstDay.get(row.actor_id);
    if (!prevFirst || row.active_day < prevFirst) {
      actorFirstDay.set(row.actor_id, row.active_day);
    }
  }

  const cohortActorsByDate = new Map<string, string[]>();
  for (const [actorId, firstDay] of actorFirstDay.entries()) {
    let list = cohortActorsByDate.get(firstDay);
    if (!list) {
      list = [];
      cohortActorsByDate.set(firstDay, list);
    }
    list.push(actorId);
  }

  const todayKey = formatUtcDateKey(todayStartShiftedMs);
  const cohorts: RetentionCohortRow[] = [];

  let day1Num = 0;
  let day1Den = 0;
  let day7Num = 0;
  let day7Den = 0;
  let day30Num = 0;
  let day30Den = 0;

  // Include `days + 1` calendar days [today - days .. today] so day7/day30 are measurable on the oldest cohort
  for (let offsetFromToday = days; offsetFromToday >= 0; offsetFromToday--) {
    const cohortShiftedMs = todayStartShiftedMs - offsetFromToday * 86_400_000;
    const cohortDate = formatUtcDateKey(cohortShiftedMs);
    const actors = cohortActorsByDate.get(cohortDate) ?? [];
    const cohortSize = actors.length;

    const computeOffsetRetention = (
      dayOffset: number
    ): { pct: number | null; retained: number } => {
      const targetShiftedMs = cohortShiftedMs + dayOffset * 86_400_000;
      const targetKey = formatUtcDateKey(targetShiftedMs);
      if (targetKey > todayKey) {
        return { pct: null, retained: 0 };
      }
      if (cohortSize === 0) {
        return { pct: 0, retained: 0 };
      }
      let retained = 0;
      for (const actorId of actors) {
        if (actorDays.get(actorId)?.has(targetKey)) {
          retained += 1;
        }
      }
      return { pct: round1((retained / cohortSize) * 100), retained };
    };

    const d1 = computeOffsetRetention(1);
    const d7 = computeOffsetRetention(7);
    const d30 = computeOffsetRetention(30);

    if (cohortSize > 0) {
      if (d1.pct !== null) {
        day1Num += d1.retained;
        day1Den += cohortSize;
      }
      if (d7.pct !== null) {
        day7Num += d7.retained;
        day7Den += cohortSize;
      }
      if (d30.pct !== null) {
        day30Num += d30.retained;
        day30Den += cohortSize;
      }
    }

    const maxSeriesDays = Math.min(days, 14);
    const dailySeries: Array<number | null> = [];
    for (let d = 0; d <= maxSeriesDays; d++) {
      dailySeries.push(computeOffsetRetention(d).pct);
    }

    cohorts.push({
      cohort_date: cohortDate,
      cohort_size: cohortSize,
      day1: cohortSize > 0 ? d1.pct : null,
      day7: cohortSize > 0 ? d7.pct : null,
      day30: cohortSize > 0 ? d30.pct : null,
      days: dailySeries,
    });
  }

  return {
    days,
    dau,
    wau,
    mau,
    stickiness,
    summary: {
      day1: day1Den > 0 ? round1((day1Num / day1Den) * 100) : null,
      day7: day7Den > 0 ? round1((day7Num / day7Den) * 100) : null,
      day30: day30Den > 0 ? round1((day30Num / day30Den) * 100) : null,
    },
    cohorts,
  };
}

export function queryRecentCustomEventDetails(
  projectId: number,
  eventName: string,
  limit = 20
): EventDetailItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, event_name, client_id, user_id, platform, app_version, os, browser, country, url, referer,
              utm_source, utm_medium, utm_campaign, arch, device_type, duration_ms, session_id,
              props, created_at
       FROM events
       WHERE project_id = ? AND event_name = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(projectId, eventName, limit) as Array<
    Omit<EventDetailItem, 'props'> & { props: string | null }
  >;

  return rows.map((row) => ({
    ...row,
    props: parsePropsJson(row.props),
  }));
}

export function queryUserTimeline(
  projectId: number,
  userId: string,
  limit = 50
): UserTimelineResponse {
  const clampedLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const db = getDb();

  const countRow = db
    .prepare(`SELECT COUNT(*) AS total FROM events WHERE project_id = ? AND user_id = ?`)
    .get(projectId, userId) as { total: number };

  const rows = db
    .prepare(
      `SELECT * FROM (
         SELECT id, event_name, client_id, user_id, platform, app_version, os, browser, country, url, referer,
                utm_source, utm_medium, utm_campaign, arch, device_type, duration_ms, session_id,
                props, created_at
         FROM events
         WHERE project_id = ? AND user_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT ?
       )
       ORDER BY created_at ASC, id ASC`
    )
    .all(projectId, userId, clampedLimit) as Array<
    Omit<EventDetailItem, 'props'> & { props: string | null }
  >;

  return {
    project_id: projectId,
    user_id: userId,
    total: countRow.total ?? 0,
    events: rows.map((row) => ({
      ...row,
      props: parsePropsJson(row.props),
    })),
  };
}
