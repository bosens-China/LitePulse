export type UserRole = 'admin' | 'member';

export type ProjectType = 'web' | 'saas' | 'desktop';

export type ProjectStatus = 'active' | 'suspended';

export type IntegrationMode = 'script' | 'vite' | 'sdk' | 'http';

export type EventPlatform = 'web' | 'desktop' | 'cli' | 'server';

export type StatsRange = 'today' | 'yesterday' | '24h' | '7d' | '30d' | '90d';

export type AgentTokenScope = 'projects:read' | 'projects:write' | 'stats:read';

export type ProjectHealthStatus = 'active' | 'stale' | 'never' | 'suspended';

export type RefererCategory = 'search' | 'social_community' | 'ai' | 'direct' | 'referral';

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'other';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
  created_at: number;
}

export interface AuthStatusResponse {
  initialized: boolean;
  allowRegistration: boolean;
}

export interface Project {
  id: number;
  user_id: number;
  name: string;
  type: ProjectType;
  app_key: string;
  status: ProjectStatus;
  share_token: string | null;
  repo: string | null;
  homepage: string | null;
  allowed_origins: string[];
  integration_mode: IntegrationMode | null;
  sdk_version: string | null;
  last_event_at: number | null;
  created_at: number;
}

export interface PublicProjectInfo {
  name: string;
  type: ProjectType;
  status: ProjectStatus;
  created_at: number;
}

export interface AgentToken {
  id: number;
  name: string;
  prefix: string;
  scopes: AgentTokenScope[];
  created_at: number;
  last_used_at: number | null;
  revoked_at: number | null;
}

export interface CreateAgentTokenResponse {
  token: AgentToken;
  /** Plaintext token (`lp_pat_...`), returned only once upon creation. */
  secret: string;
}

export interface OverviewSparklinePoint {
  date: string;
  uv: number;
  pv: number;
}

export interface ProjectOverviewItem {
  project: Project;
  today_uv: number;
  today_pv: number;
  yesterday_uv: number;
  yesterday_pv: number;
  /** Period-over-period delta percentage vs yesterday (null if yesterday was 0 and today > 0). */
  uv_delta_pct: number | null;
  /** Period-over-period delta percentage vs yesterday (null if yesterday was 0 and today > 0). */
  pv_delta_pct: number | null;
  sparkline_7d: OverviewSparklinePoint[];
  online_5m: number;
  last_event_at: number | null;
  health: ProjectHealthStatus;
}

export interface ProjectsOverviewResponse {
  items: ProjectOverviewItem[];
  generated_at: number;
}

export interface EnsureProjectResponse {
  project: Project;
  created: boolean;
}

export interface VerifyProjectRecentEvent {
  event_name: string;
  platform: string;
  url: string | null;
  app_version: string | null;
  created_at: number;
}

export interface VerifyProjectIngestResponse {
  project_id: number;
  verified: boolean;
  window_minutes: number;
  event_count: number;
  last_event_at: number | null;
  recent_events: VerifyProjectRecentEvent[];
}

export interface ProjectQueryRow {
  group: string | null;
  values: Record<string, number>;
}

export interface ProjectQueryResponse {
  project_id: number;
  range: StatsRange;
  event_name: string | null;
  group_by: string | null;
  metrics: string[];
  rows: ProjectQueryRow[];
}

export interface StatsSummary {
  uv: number;
  pv: number;
  customEvents: number;
  identifiedUsers: number;
}

export interface TrendPoint {
  bucket: string;
  label: string;
  uv: number;
  pv: number;
}

export interface RankedItem {
  name: string;
  count: number;
  uv: number;
}

export interface CustomEventRank {
  event_name: string;
  count: number;
  uv: number;
  last_seen: number;
}

export interface EventDetailItem {
  id: number;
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
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  arch?: string | null;
  device_type?: string | null;
  duration_ms?: number | null;
  session_id?: string | null;
  props: Record<string, unknown>;
  created_at: number;
}

export interface ProjectStatsResponse {
  range: StatsRange;
  summary: StatsSummary;
  previous_summary: StatsSummary;
  online_now: number;
  bounce_rate: number;
  avg_duration_ms: number;
  trend: TrendPoint[];
  topPages: RankedItem[];
  topReferers: RankedItem[];
  referer_categories: RankedItem[];
  utm_sources: RankedItem[];
  utm_campaigns: RankedItem[];
  osBreakdown: RankedItem[];
  browserBreakdown: RankedItem[];
  platformBreakdown: RankedItem[];
  versionBreakdown: RankedItem[];
  device_types: RankedItem[];
  countries: RankedItem[];
  architectures: RankedItem[];
  error_pages: RankedItem[];
  customEvents: CustomEventRank[];
}

export interface ProjectFunnel {
  id: number;
  project_id: number;
  name: string;
  steps: string[];
  created_at: number;
  updated_at: number;
}

export interface FunnelStepReport {
  step_index: number;
  event_name: string;
  count: number;
  conversion_rate: number;
  step_conversion_rate: number;
  drop_off_count: number;
  drop_off_rate: number;
}

export interface FunnelReportResponse {
  funnel: ProjectFunnel;
  range: StatsRange;
  steps: FunnelStepReport[];
  overall_conversion_rate: number;
}

export interface RetentionCohortRow {
  cohort_date: string;
  cohort_size: number;
  day1: number | null;
  day7: number | null;
  day30: number | null;
  days: Array<number | null>;
}

export interface ProjectRetentionResponse {
  days: 7 | 14 | 30;
  dau: number;
  wau: number;
  mau: number;
  stickiness: number;
  summary: {
    day1: number | null;
    day7: number | null;
    day30: number | null;
  };
  cohorts: RetentionCohortRow[];
}

export interface UserTimelineResponse {
  project_id: number;
  user_id: string;
  total: number;
  events: EventDetailItem[];
}

export interface PublicShareResponse {
  project: PublicProjectInfo;
  stats: ProjectStatsResponse;
}

export interface SystemSettingsResponse {
  allow_registration: boolean;
  retention_days: number;
}
