export type UserRole = 'admin' | 'member';

export type ProjectType = 'web' | 'saas' | 'desktop';

export type ProjectStatus = 'active' | 'suspended';

export type EventPlatform = 'web' | 'desktop' | 'cli' | 'server';

export type StatsRange = '24h' | '7d' | '30d';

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
  created_at: number;
}

export interface PublicProjectInfo {
  name: string;
  type: ProjectType;
  status: ProjectStatus;
  created_at: number;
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
  props: Record<string, unknown>;
  created_at: number;
}

export interface ProjectStatsResponse {
  range: StatsRange;
  summary: StatsSummary;
  trend: TrendPoint[];
  topPages: RankedItem[];
  topReferers: RankedItem[];
  osBreakdown: RankedItem[];
  browserBreakdown: RankedItem[];
  platformBreakdown: RankedItem[];
  versionBreakdown: RankedItem[];
  customEvents: CustomEventRank[];
}

export interface PublicShareResponse {
  project: PublicProjectInfo;
  stats: ProjectStatsResponse;
}

export interface SystemSettingsResponse {
  allow_registration: boolean;
}
