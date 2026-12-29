import React, { lazy, Suspense, useEffect, useState } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { AuthUser, Project, StatsRange } from '../../shared/types';
import { AuthScreen } from '../components/AuthScreen';
import { ConsoleHeader } from '../components/ConsoleHeader';
import { CreateProjectModal } from '../components/CreateProjectModal';
import { DashboardContent } from '../components/DashboardContent';
import { OverviewWall } from '../components/OverviewWall';
import { ProjectActionBar } from '../components/ProjectActionBar';
import { ProjectSettingsModal } from '../components/ProjectSettingsModal';
import { ShareModal } from '../components/ShareModal';
import { Sidebar } from '../components/Sidebar';
import { SystemSettingsModal } from '../components/SystemSettingsModal';
import { useTheme } from '../hooks/useTheme';
import {
  ApiError,
  getAuthStatus,
  getAuthToken,
  getMe,
  getProjectEventDetails,
  getProjectsOverview,
  getProjectStats,
  listProjects,
  setAuthToken,
} from '../lib/api';

const IntegrationModal = lazy(() =>
  import('../components/IntegrationModal').then((m) => ({ default: m.IntegrationModal }))
);

const EventDetailDrawer = lazy(() =>
  import('../components/EventDetailDrawer').then((m) => ({ default: m.EventDetailDrawer }))
);

const UserTimelineDrawer = lazy(() =>
  import('../components/dashboard/UserTimelineDrawer').then((m) => ({
    default: m.UserTimelineDrawer,
  }))
);

export function ConsolePage() {
  const { isDark, toggleTheme } = useTheme();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const search = useSearch({ from: '/' });

  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getAuthToken()));
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [systemSettingsOpen, setSystemSettingsOpen] = useState(false);
  const [integrationOpen, setIntegrationOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [selectedEventName, setSelectedEventName] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);

  const range: StatsRange = search.range ?? '7d';

  const authStatusQuery = useQuery({
    queryKey: ['auth-status'],
    queryFn: ({ signal }) => getAuthStatus(signal),
    retry: false,
  });

  const meQuery = useQuery({
    queryKey: ['auth-me'],
    queryFn: ({ signal }) => getMe(signal),
    enabled: hasToken,
    retry: false,
  });

  const currentUser = hasToken ? (meQuery.data?.user ?? null) : null;

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: ({ signal }) => listProjects(signal),
    enabled: Boolean(currentUser),
  });

  const projects = projectsQuery.data?.projects ?? [];
  const selectedProjectId =
    search.project && projects.some((p) => p.id === search.project) ? search.project : null;

  const activeProject = projects.find((p) => p.id === selectedProjectId) ?? null;

  const overviewQuery = useQuery({
    queryKey: ['projects-overview'],
    queryFn: ({ signal }) => getProjectsOverview(signal),
    enabled: Boolean(currentUser && selectedProjectId === null),
    placeholderData: keepPreviousData,
  });

  const statsQuery = useQuery({
    queryKey: ['project-stats', selectedProjectId, range],
    queryFn: ({ signal }) => getProjectStats(selectedProjectId!, range, signal),
    enabled: Boolean(currentUser && selectedProjectId),
    placeholderData: keepPreviousData,
  });

  const eventDetailsQuery = useQuery({
    queryKey: ['project-event-details', selectedProjectId, selectedEventName],
    queryFn: ({ signal }) => getProjectEventDetails(selectedProjectId!, selectedEventName!, signal),
    enabled: Boolean(currentUser && selectedProjectId && selectedEventName),
  });

  useEffect(() => {
    const unauthorized = [
      meQuery.error,
      projectsQuery.error,
      overviewQuery.error,
      statsQuery.error,
      eventDetailsQuery.error,
    ].some((err) => err instanceof ApiError && err.status === 401);

    if (unauthorized) {
      setAuthToken(null);
      setHasToken(false);
      setSelectedEventName(null);
      setSelectedUserId(null);
      queryClient.clear();
    }
  }, [
    meQuery.error,
    projectsQuery.error,
    overviewQuery.error,
    statsQuery.error,
    eventDetailsQuery.error,
    queryClient,
  ]);

  function selectProject(id: number | null) {
    setSelectedEventName(null);
    setSelectedUserId(null);
    navigate({
      to: '/',
      search: (prev) => ({
        ...prev,
        project: id ?? undefined,
      }),
      replace: true,
    });
  }

  function selectRange(nextRange: StatsRange) {
    navigate({
      to: '/',
      search: (prev) => ({
        ...prev,
        range: nextRange,
      }),
      replace: true,
    });
  }

  function handleAuthenticated(token: string, user: AuthUser) {
    setAuthToken(token);
    setHasToken(true);
    queryClient.setQueryData(['auth-me'], { user });
    queryClient.invalidateQueries({ queryKey: ['auth-status'] });
  }

  function handleLogout() {
    setAuthToken(null);
    setHasToken(false);
    setSelectedEventName(null);
    setSelectedUserId(null);
    setCreateProjectOpen(false);
    setSystemSettingsOpen(false);
    setIntegrationOpen(false);
    setProjectSettingsOpen(false);
    setShareModalOpen(false);
    queryClient.clear();
    navigate({ to: '/', search: {}, replace: true });
    queryClient.invalidateQueries({ queryKey: ['auth-status'] });
  }

  function handleProjectUpdated(updated: Project) {
    queryClient.setQueryData<{ projects: Project[] }>(['projects'], (prev) =>
      prev ? { projects: prev.projects.map((p) => (p.id === updated.id ? updated : p)) } : prev
    );
    queryClient.invalidateQueries({ queryKey: ['projects-overview'] });
  }

  function handleProjectCreated(created: Project) {
    queryClient.setQueryData<{ projects: Project[] }>(['projects'], (prev) => ({
      projects: [created, ...(prev?.projects ?? [])],
    }));
    queryClient.invalidateQueries({ queryKey: ['projects-overview'] });
    selectProject(created.id);
  }

  function handleProjectDeleted(deletedId: number) {
    const nextList = projects.filter((p) => p.id !== deletedId);
    queryClient.setQueryData<{ projects: Project[] }>(['projects'], { projects: nextList });
    queryClient.invalidateQueries({ queryKey: ['projects-overview'] });
    if (selectedProjectId === deletedId) {
      selectProject(null);
    }
  }

  const connectionError =
    authStatusQuery.error ||
    (hasToken &&
    meQuery.error &&
    !(meQuery.error instanceof ApiError && meQuery.error.status === 401)
      ? meQuery.error
      : null);

  if (
    authStatusQuery.isPending ||
    (hasToken && meQuery.isPending) ||
    (connectionError && !currentUser)
  ) {
    const message =
      connectionError instanceof ApiError
        ? connectionError.message
        : connectionError
          ? '无法连接到 LitePulse 后端服务'
          : null;

    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-6">
        {message ? (
          <Card className="max-w-md w-full">
            <CardContent className="py-6 text-center flex flex-col items-center gap-4">
              <p className="text-sm text-destructive">{message}</p>
              <Button
                onClick={() => {
                  authStatusQuery.refetch();
                  if (hasToken) meQuery.refetch();
                }}
                className="cursor-pointer"
              >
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

  if (!currentUser && authStatusQuery.data) {
    return (
      <AuthScreen
        authStatus={authStatusQuery.data}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  if (!currentUser) {
    return null;
  }

  const overviewError = overviewQuery.error
    ? overviewQuery.error instanceof ApiError
      ? overviewQuery.error.message
      : '项目总览加载失败'
    : null;

  const statsError = statsQuery.error
    ? statsQuery.error instanceof ApiError
      ? statsQuery.error.message
      : '统计数据加载失败'
    : null;

  const eventDetailsError = eventDetailsQuery.error
    ? eventDetailsQuery.error instanceof ApiError
      ? eventDetailsQuery.error.message
      : '读取事件明细失败'
    : null;

  return (
    <div className="min-h-screen bg-background text-foreground flex">
      <Sidebar
        projects={projects}
        selectedProjectId={selectedProjectId}
        currentUser={currentUser}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectProject={selectProject}
        onOpenCreateProject={() => setCreateProjectOpen(true)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <ConsoleHeader
          projectName={activeProject?.name ?? '全部项目总览'}
          currentUser={currentUser}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onOpenSystemSettings={() => setSystemSettingsOpen(true)}
          onLogout={handleLogout}
        />

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col gap-6">
          {projectsQuery.isPending && projects.length === 0 ? (
            <div className="py-20 text-center text-sm text-muted-foreground">
              正在加载项目列表...
            </div>
          ) : projectsQuery.isError && projects.length === 0 ? (
            <Card className="max-w-lg mx-auto mt-10">
              <CardContent className="py-8 text-center flex flex-col items-center gap-4">
                <p className="text-sm text-destructive">
                  {projectsQuery.error instanceof ApiError
                    ? projectsQuery.error.message
                    : '项目列表加载失败，请稍后重试'}
                </p>
                <Button onClick={() => projectsQuery.refetch()} className="cursor-pointer">
                  重新加载
                </Button>
              </CardContent>
            </Card>
          ) : projects.length === 0 ? (
            <Card className="max-w-lg mx-auto mt-10">
              <CardContent className="py-10 text-center flex flex-col items-center gap-3">
                <h1 className="text-lg font-semibold text-foreground">创建你的第一个统计项目</h1>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  支持个人博客（网站）、商业付费应用（SaaS）以及桌面软件 / CLI 工具（桌面与
                  CLI），开箱即用。
                </p>
                <Button
                  size="lg"
                  onClick={() => setCreateProjectOpen(true)}
                  className="mt-3 cursor-pointer"
                >
                  <Plus />
                  <span>新建项目</span>
                </Button>
              </CardContent>
            </Card>
          ) : !activeProject ? (
            <OverviewWall
              items={overviewQuery.data?.items ?? []}
              loading={overviewQuery.isPending}
              refreshing={overviewQuery.isFetching}
              error={overviewError}
              onRefresh={() => overviewQuery.refetch()}
              onSelectProject={(id) => selectProject(id)}
              onOpenCreateProject={() => setCreateProjectOpen(true)}
            />
          ) : (
            <>
              <ProjectActionBar
                project={activeProject}
                range={range}
                refreshing={statsQuery.isFetching}
                onSelectRange={selectRange}
                onRefresh={() => {
                  statsQuery.refetch();
                  queryClient.invalidateQueries({
                    queryKey: ['project-funnel-report', activeProject.id],
                  });
                  queryClient.invalidateQueries({
                    queryKey: ['project-retention', activeProject.id],
                  });
                }}
                onOpenShare={() => setShareModalOpen(true)}
                onOpenIntegration={() => setIntegrationOpen(true)}
                onOpenSettings={() => setProjectSettingsOpen(true)}
              />

              {statsError && (
                <Alert variant="destructive">
                  <AlertDescription>{statsError}</AlertDescription>
                </Alert>
              )}

              <DashboardContent
                projectId={activeProject.id}
                stats={statsQuery.data ?? null}
                loading={statsQuery.isPending}
                onSelectCustomEvent={(name) => setSelectedEventName(name)}
                onOpenUserTimeline={() => setSelectedUserId('')}
                onOpenIntegration={() => setIntegrationOpen(true)}
              />
            </>
          )}
        </main>
      </div>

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
          {integrationOpen && (
            <Suspense fallback={null}>
              <IntegrationModal
                open={integrationOpen}
                project={activeProject}
                onClose={() => setIntegrationOpen(false)}
                onSimulated={() => {
                  queryClient.invalidateQueries({ queryKey: ['project-stats', activeProject.id] });
                  queryClient.invalidateQueries({
                    queryKey: ['project-event-details', activeProject.id],
                  });
                  queryClient.invalidateQueries({
                    queryKey: ['project-retention', activeProject.id],
                  });
                  queryClient.invalidateQueries({
                    queryKey: ['project-funnel-report', activeProject.id],
                  });
                  queryClient.invalidateQueries({ queryKey: ['projects-overview'] });
                }}
              />
            </Suspense>
          )}

          <ProjectSettingsModal
            open={projectSettingsOpen}
            project={activeProject}
            onClose={() => setProjectSettingsOpen(false)}
            onUpdated={handleProjectUpdated}
            onClearedEvents={() => {
              queryClient.invalidateQueries({ queryKey: ['project-stats', activeProject.id] });
              queryClient.invalidateQueries({
                queryKey: ['project-event-details', activeProject.id],
              });
              queryClient.invalidateQueries({
                queryKey: ['project-retention', activeProject.id],
              });
              queryClient.invalidateQueries({
                queryKey: ['project-funnel-report', activeProject.id],
              });
              queryClient.invalidateQueries({ queryKey: ['projects-overview'] });
            }}
            onDeleted={handleProjectDeleted}
          />

          <ShareModal
            open={shareModalOpen}
            project={activeProject}
            onClose={() => setShareModalOpen(false)}
            onUpdated={handleProjectUpdated}
            onPreviewShare={(token) => {
              navigate({
                to: '/share/$shareToken',
                params: { shareToken: token },
                search: { range },
              });
            }}
          />
        </>
      )}

      {selectedEventName && (
        <Suspense fallback={null}>
          <EventDetailDrawer
            eventName={selectedEventName}
            events={eventDetailsQuery.data?.events ?? []}
            loading={eventDetailsQuery.isPending}
            error={eventDetailsError}
            onSelectUserId={(uid) => {
              setSelectedEventName(null);
              setSelectedUserId(uid);
            }}
            onClose={() => setSelectedEventName(null)}
          />
        </Suspense>
      )}

      {selectedUserId !== null && activeProject && (
        <Suspense fallback={null}>
          <UserTimelineDrawer
            projectId={activeProject.id}
            userId={selectedUserId}
            onSelectUserId={(uid) => setSelectedUserId(uid)}
            onClose={() => setSelectedUserId(null)}
          />
        </Suspense>
      )}
    </div>
  );
}
