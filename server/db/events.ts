import type {
  CustomEventRank,
  EventDetailItem,
  ProjectStatsResponse,
  RankedItem,
  StatsRange,
  TrendPoint,
} from '../../shared/types.ts';
import { getDb } from './client.ts';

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
  props: string;
  created_at: number;
}

export function insertEventsBatch(rows: InsertEventRow[]): void {
  if (rows.length === 0) {
    return;
  }
  const db = getDb();
  const stmt = db.prepare(
    `INSERT INTO events (
       project_id, event_name, client_id, user_id, platform, app_version,
       os, browser, country, url, referer, props, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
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
        row.props,
        row.created_at
      );
    }
  });
  tx(rows);
}

function getRangeWindow(
  range: StatsRange,
  tzOffsetMinutes = 0,
  nowMs = Date.now()
): {
  sinceMs: number;
  tzOffsetMs: number;
  bucketMode: 'hour' | 'day';
  slots: { key: string; label: string }[];
} {
  const tzOffsetMs = tzOffsetMinutes * 60_000;
  const shiftedNowMs = nowMs + tzOffsetMs;
  const slots: { key: string; label: string }[] = [];

  if (range === '24h') {
    const endHour = new Date(shiftedNowMs);
    endHour.setUTCMinutes(0, 0, 0);
    const startShiftedMs = endHour.getTime() - 23 * 3_600_000;
    for (let i = 0; i < 24; i++) {
      const d = new Date(startShiftedMs + i * 3_600_000);
      const yyyy = d.getUTCFullYear();
      const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
      const dd = String(d.getUTCDate()).padStart(2, '0');
      const hh = String(d.getUTCHours()).padStart(2, '0');
      slots.push({
        key: `${yyyy}-${mm}-${dd} ${hh}`,
        label: `${hh}:00`,
      });
    }
    return { sinceMs: startShiftedMs - tzOffsetMs, tzOffsetMs, bucketMode: 'hour', slots };
  }

  const days = range === '7d' ? 7 : 30;
  const endDay = new Date(shiftedNowMs);
  endDay.setUTCHours(0, 0, 0, 0);
  const startShiftedMs = endDay.getTime() - (days - 1) * 86_400_000;
  for (let i = 0; i < days; i++) {
    const d = new Date(startShiftedMs + i * 86_400_000);
    const yyyy = d.getUTCFullYear();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(d.getUTCDate()).padStart(2, '0');
    slots.push({
      key: `${yyyy}-${mm}-${dd}`,
      label: `${Number(mm)}/${Number(dd)}`,
    });
  }
  return { sinceMs: startShiftedMs - tzOffsetMs, tzOffsetMs, bucketMode: 'day', slots };
}

export function queryProjectStats(
  projectId: number,
  range: StatsRange,
  tzOffsetMinutes = 0
): ProjectStatsResponse {
  const db = getDb();
  const { sinceMs, tzOffsetMs, bucketMode, slots } = getRangeWindow(range, tzOffsetMinutes);

  const summaryRow = db
    .prepare(
      `SELECT
         COUNT(DISTINCT client_id) AS uv,
         COUNT(*) AS pv,
         SUM(CASE WHEN event_name NOT LIKE '$%' THEN 1 ELSE 0 END) AS custom_events,
         COUNT(DISTINCT CASE WHEN user_id IS NOT NULL AND user_id != '' THEN user_id END) AS identified_users
       FROM events
       WHERE project_id = ? AND created_at >= ?`
    )
    .get(projectId, sinceMs) as {
    uv: number;
    pv: number;
    custom_events: number | null;
    identified_users: number;
  };

  const strftimeFormat = bucketMode === 'hour' ? '%Y-%m-%d %H' : '%Y-%m-%d';
  const trendRows = db
    .prepare(
      `SELECT
         strftime('${strftimeFormat}', (created_at + ?) / 1000, 'unixepoch') AS bucket,
         COUNT(DISTINCT client_id) AS uv,
         COUNT(*) AS pv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY bucket
       ORDER BY bucket ASC`
    )
    .all(tzOffsetMs, projectId, sinceMs) as { bucket: string; uv: number; pv: number }[];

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
       WHERE project_id = ? AND created_at >= ? AND url IS NOT NULL AND url != ''
       GROUP BY url
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const topReferers = db
    .prepare(
      `SELECT referer AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND referer IS NOT NULL AND referer != ''
       GROUP BY referer
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const osBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(os, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const browserBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(browser, ''), 'Other') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const platformBreakdown = db
    .prepare(
      `SELECT COALESCE(NULLIF(platform, ''), 'web') AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ?
       GROUP BY name
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const versionBreakdown = db
    .prepare(
      `SELECT app_version AS name, COUNT(*) AS count, COUNT(DISTINCT client_id) AS uv
       FROM events
       WHERE project_id = ? AND created_at >= ? AND app_version IS NOT NULL AND app_version != ''
       GROUP BY app_version
       ORDER BY count DESC
       LIMIT 10`
    )
    .all(projectId, sinceMs) as RankedItem[];

  const customEvents = db
    .prepare(
      `SELECT
         event_name,
         COUNT(*) AS count,
         COUNT(DISTINCT client_id) AS uv,
         MAX(created_at) AS last_seen
       FROM events
       WHERE project_id = ? AND created_at >= ? AND event_name NOT LIKE '$%'
       GROUP BY event_name
       ORDER BY count DESC
       LIMIT 30`
    )
    .all(projectId, sinceMs) as CustomEventRank[];

  return {
    range,
    summary: {
      uv: summaryRow.uv ?? 0,
      pv: summaryRow.pv ?? 0,
      customEvents: summaryRow.custom_events ?? 0,
      identifiedUsers: summaryRow.identified_users ?? 0,
    },
    trend,
    topPages,
    topReferers,
    osBreakdown,
    browserBreakdown,
    platformBreakdown,
    versionBreakdown,
    customEvents,
  };
}

export function queryRecentCustomEventDetails(
  projectId: number,
  eventName: string,
  limit = 20
): EventDetailItem[] {
  const rows = getDb()
    .prepare(
      `SELECT id, event_name, client_id, user_id, platform, app_version, os, browser, country, url, referer, props, created_at
       FROM events
       WHERE project_id = ? AND event_name = ?
       ORDER BY created_at DESC
       LIMIT ?`
    )
    .all(projectId, eventName, limit) as Array<
    Omit<EventDetailItem, 'props'> & { props: string | null }
  >;

  return rows.map((row) => {
    let parsed: Record<string, unknown> = {};
    if (row.props) {
      try {
        const obj = JSON.parse(row.props);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
          parsed = obj as Record<string, unknown>;
        }
      } catch {
        parsed = {};
      }
    }
    return {
      ...row,
      props: parsed,
    };
  });
}
