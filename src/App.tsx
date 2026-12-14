import React, { useCallback, useEffect, useState } from 'react';
import {
  Code2,
  LogOut,
  Menu,
  Moon,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  Sliders,
  Sun,
} from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type {
  AuthStatusResponse,
  AuthUser,
  EventDetailItem,
  Project,
  ProjectStatsResponse,
  StatsRange,
} from '../shared/types';
import { AuthScreen } from './components/AuthScreen';
import { CreateProjectModal } from './components/CreateProjectModal';
import { DashboardContent } from './components/DashboardContent';
import { EventDetailDrawer } from './components/EventDetailDrawer';
import { IntegrationModal } from './components/IntegrationModal';
import { ProjectSettingsModal } from './components/ProjectSettingsModal';
import { PublicShareView } from './components/PublicShareView';
import { ShareModal } from './components/ShareModal';
import { Sidebar } from './components/Sidebar';
import { SystemSettingsModal } from './components/SystemSettingsModal';
import { api, ApiError, setAuthToken } from './lib/api';
import { projectTypeLabel } from './lib/format';

const RANGES: { value: StatsRange; label: string }[] = [
  { value: '24h', label: '今日' },
  { value: '7d', label: '近 7 天' },
  { value: '30d', label: '近 30 天' },
];

function extractShareTokenFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/share\/([a-zA-Z0-9_-]+)\/?$/);
  return match ? match[1] : null;
}

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('litepulse_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [shareTokenRoute, setShareTokenRoute] = useState<string | null>(() =>
    extractShareTokenFromPath(window.location.pathname)
  );

  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authStatusError, setAuthStatusError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const [projects, setProjects] = useState<Project[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [range, setRange] = useState<StatsRange>('7d');

  const [stats, setStats] = useState<ProjectStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [systemSettingsOpen, setSystemSettingsOpen] = useState(false);
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);

  const [selectedEventName, setSelectedEventName] = useState<string | null>(null);
  const [eventDetails, setEventDetails] = useState<EventDetailItem[]>([]);
  const [eventDetailsLoading, setEventDetailsLoading] = useState(false);
  const [eventDetailsError, setEventDetailsError] = useState<string | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem('litepulse_theme', isDark ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [isDark]);

  useEffect(() => {
    function handlePopState() {
      setShareTokenRoute(extractShareTokenFromPath(window.location.pathname));
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    setAuthStatusError(null);
    try {
      const status = await api.getAuthStatus();
      setAuthStatus(status);
    } catch (err) {
      setAuthStatusError(err instanceof ApiError ? err.message : '无法连接到 LitePulse 后端服务');
    }
  }, []);

  useEffect(() => {
    if (!shareTokenRoute) {
      fetchAuthStatus();
    }
  }, [shareTokenRoute, fetchAuthStatus]);

  const fetchProjects = useCallback(async () => {
    setProjectsLoading(true);
    try {
      const { projects: list } = await api.listProjects();
      setProjects(list);
      setSelectedProjectId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthToken(null);
        setCurrentUser(null);
      }
    } finally {
      setProjectsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (currentUser && !shareTokenRoute) {
      fetchProjects();
    }
  }, [currentUser, shareTokenRoute, fetchProjects]);

  const fetchStats = useCallback(async () => {
    if (!selectedProjectId || !currentUser) {
      setStats(null);
      return;
    }
    setStatsLoading(true);
    setStatsError(null);
    try {
      const data = await api.getProjectStats(selectedProjectId, range);
      setStats(data);
    } catch (err) {
      setStatsError(err instanceof ApiError ? err.message : '统计数据加载失败');
    } finally {
      setStatsLoading(false);
    }
  }, [selectedProjectId, range, currentUser]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  function navigateToShare(token: string) {
    window.history.pushState({}, '', `/share/${token}`);
    setShareTokenRoute(token);
  }

  function navigateToConsole() {
    window.history.pushState({}, '', '/');
    setShareTokenRoute(null);
  }

  function handleAuthenticated(token: string, user: AuthUser) {
    setAuthToken(token);
    setCurrentUser(user);
    fetchAuthStatus();
  }

  function handleLogout() {
    setAuthToken(null);
    setCurrentUser(null);
    setProjects([]);
    setSelectedProjectId(null);
    setStats(null);
    fetchAuthStatus();
  }

  async function handleSelectCustomEvent(eventName: string) {
    if (!selectedProjectId) return;
    setSelectedEventName(eventName);
    setEventDetailsLoading(true);
    setEventDetailsError(null);
    try {
      const res = await api.getProjectEventDetails(selectedProjectId, eventName);
      setEventDetails(res.events);
    } catch (err) {
      setEventDetailsError(err instanceof ApiError ? err.message : '读取事件明细失败');
      setEventDetails([]);
    } finally {
      setEventDetailsLoading(false);
    }
  }

  function handleProjectUpdated(updated: Project) {
    setProjects((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
  }

  function handleProjectCreated(created: Project) {
    setProjects((prev) => [created, ...prev]);
    setSelectedProjectId(created.id);
  }

  function handleProjectDeleted(deletedId: number) {
    setProjects((prev) => {
      const next = prev.filter((p) => p.id !== deletedId);
      setSelectedProjectId((current) => {
        if (current !== deletedId) return current;
        return next.length > 0 ? next[0].id : null;
      });
      return next;
    });
  }

  if (shareTokenRoute) {
    return (
      <PublicShareView
        shareToken={shareTokenRoute}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onBackToConsole={navigateToConsole}
      />
    );
  }

  if (!authStatus) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        {authStatusError ? (
          <Card className="max-w-md w-full">
            <CardContent className="py-6 text-center space-y-4">
              <p className="text-sm text-destructive">{authStatusError}</p>
              <Button onClick={fetchAuthStatus} className="cursor-pointer">
                重试连接
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="text-sm text-muted-foreground">正在连接 LitePulse 服务...</div>
        )}
      </div>
    );
  }

  if (!currentUser) {
    return (
      <AuthScreen
        authStatus={authStatus}
        isDark={isDark}
        onToggleTheme={() => setIsDark((v) => !v)}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <Sidebar
        projects={projects}
        selectedProjectId={selectedProjectId}
        currentUser={currentUser}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectProject={(id) => setSelectedProjectId(id)}
        onOpenCreateProject={() => setCreateProjectOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Utility Bar */}
        <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b bg-card/95 backdrop-blur-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="打开项目列表"
              className="lg:hidden cursor-pointer"
            >
              <Menu />
            </Button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-muted-foreground hidden sm:inline whitespace-nowrap">
                工作区
              </span>
              <span className="text-border hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-foreground truncate">
                {activeProject ? activeProject.name : '总览'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="icon"
              onClick={() => setIsDark((v) => !v)}
              aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
              className="cursor-pointer"
            >
              {isDark ? <Sun /> : <Moon />}
            </Button>

            {currentUser.role === 'admin' && (
              <Button
                variant="outline"
                size="default"
                onClick={() => setSystemSettingsOpen(true)}
                className="cursor-pointer"
              >
                <Sliders />
                <span className="hidden sm:inline">系统设置</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="default"
              onClick={handleLogout}
              className="cursor-pointer"
            >
              <LogOut />
              <span className="hidden sm:inline">退出登录</span>
            </Button>
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
          {projectsLoading && projects.length === 0 ? (
            <div className="py-20 text-center text-sm text-muted-foreground">
              正在加载项目列表...
            </div>
          ) : !activeProject ? (
            <Card className="max-w-lg mx-auto mt-10">
              <CardContent className="py-10 text-center">
                <h1 className="text-lg font-semibold text-foreground">
                  创建你的第一个统计项目
                </h1>
                <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
                  支持个人博客（Web）、商业付费应用（SaaS）以及开源桌面软件/CLI 工具（Desktop），开箱即用。
                </p>
                <Button
                  size="lg"
                  onClick={() => setCreateProjectOpen(true)}
                  className="mt-6 cursor-pointer"
                >
                  <Plus />
                  <span>新建项目</span>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* Project Action Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-xl font-semibold tracking-tight text-foreground truncate">
                      {activeProject.name}
                    </h1>
                    {activeProject.status === 'suspended' && (
                      <span className="text-xs font-medium text-amber-600 dark:text-amber-400">
                        · 已暂停接收 (410 熔断)
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{projectTypeLabel(activeProject.type)} 项目</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{activeProject.app_key}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Tabs value={range} onValueChange={(v) => setRange(v as StatsRange)}>
                    <TabsList aria-label="统计时间范围">
                      {RANGES.map((item) => (
                        <TabsTrigger
                          key={item.value}
                          value={item.value}
                          className="text-xs px-3 cursor-pointer"
                        >
                          {item.label}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>

                  <Button
                    variant="outline"
                    size="icon"
                    onClick={fetchStats}
                    aria-label="刷新统计数据"
                    className="cursor-pointer"
                  >
                    <RefreshCw className={statsLoading ? 'animate-spin' : ''} />
                  </Button>

                  <Button
                    variant="outline"
                    size="default"
                    onClick={() => setShareModalOpen(true)}
                    className="cursor-pointer"
                  >
                    <Share2 />
                    <span>公开分享链接</span>
                  </Button>

                  <Button
                    variant="default"
                    size="default"
                    onClick={() => setIntegrationOpen(true)}
                    className="cursor-pointer"
                  >
                    <Code2 />
                    <span>接入指南与调试</span>
                  </Button>

                  <Button
                    variant="outline"
                    size="default"
                    onClick={() => setProjectSettingsOpen(true)}
                    className="cursor-pointer"
                  >
                    <Settings />
                    <span>项目设置</span>
                  </Button>
                </div>
              </div>

              {statsError && (
                <Alert variant="destructive">
                  <AlertDescription>{statsError}</AlertDescription>
                </Alert>
              )}

              <DashboardContent
                stats={stats}
                loading={statsLoading}
                onSelectCustomEvent={handleSelectCustomEvent}
                onOpenIntegration={() => setIntegrationOpen(true)}
              />
            </>
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <CreateProjectModal
        open={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={handleProjectCreated}
      />

      {currentUser.role === 'admin' && (
        <SystemSettingsModal
          open={systemSettingsOpen}
          currentUser={currentUser}
          onClose={() => setSystemSettingsOpen(false)}
        />
      )}

      {activeProject && (
        <>
          <IntegrationModal
            open={integrationOpen}
            project={activeProject}
            onClose={() => setIntegrationOpen(false)}
            onSimulated={fetchStats}
          />

          <ProjectSettingsModal
            open={projectSettingsOpen}
            project={activeProject}
            onClose={() => setProjectSettingsOpen(false)}
            onUpdated={handleProjectUpdated}
            onClearedEvents={fetchStats}
            onDeleted={handleProjectDeleted}
          />

          <ShareModal
            open={shareModalOpen}
            project={activeProject}
            onClose={() => setShareModalOpen(false)}
            onUpdated={handleProjectUpdated}
            onPreviewShare={navigateToShare}
          />
        </>
      )}

      <EventDetailDrawer
        eventName={selectedEventName}
        events={eventDetails}
        loading={eventDetailsLoading}
        error={eventDetailsError}
        onClose={() => setSelectedEventName(null)}
      />
    </div>
  );
}
