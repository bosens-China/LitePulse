import React from 'react';
import { Activity, Globe, Layers, LayoutGrid, Monitor, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import type { AuthUser, Project, ProjectType } from '../../shared/types';
import { projectTypeLabel } from '../lib/format';

interface SidebarProps {
  projects: Project[];
  selectedProjectId: number | null;
  currentUser: AuthUser;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectProject: (id: number | null) => void;
  onOpenCreateProject: () => void;
}

function ProjectTypeIcon({ type }: { type: ProjectType }) {
  switch (type) {
    case 'web':
      return <Globe className="size-4 shrink-0" aria-hidden="true" />;
    case 'saas':
      return <Layers className="size-4 shrink-0" aria-hidden="true" />;
    case 'desktop':
      return <Monitor className="size-4 shrink-0" aria-hidden="true" />;
  }
}

export function Sidebar({
  projects,
  selectedProjectId,
  currentUser,
  mobileOpen,
  onCloseMobile,
  onSelectProject,
  onOpenCreateProject,
}: SidebarProps) {
  const isOverviewSelected = selectedProjectId === null;

  const sidebarBody = (
    <div className="flex flex-col h-full bg-sidebar text-sidebar-foreground border-r border-sidebar-border">
      <div className="h-14 px-4 flex items-center border-b border-sidebar-border shrink-0">
        <div className="flex items-center gap-2.5 whitespace-nowrap">
          <span className="w-7 h-7 rounded-md bg-primary text-primary-foreground flex items-center justify-center">
            <Activity className="size-4" aria-hidden="true" />
          </span>
          <span className="font-semibold text-base tracking-tight">LitePulse</span>
        </div>
      </div>

      {/* Top Overview Wall entry */}
      <div className="px-3 pt-3 pb-1">
        <Button
          variant={isOverviewSelected ? 'secondary' : 'ghost'}
          onClick={() => {
            onSelectProject(null);
            onCloseMobile();
          }}
          aria-current={isOverviewSelected ? 'page' : undefined}
          className="w-full justify-start gap-2.5 px-2.5 py-2 cursor-pointer"
        >
          <LayoutGrid
            className={`size-4 shrink-0 ${isOverviewSelected ? 'text-primary' : 'text-muted-foreground'}`}
            aria-hidden="true"
          />
          <span className="text-sm font-medium">全部项目总览</span>
        </Button>
      </div>

      <div className="px-3 pt-3 pb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground px-2">
          项目列表 ({projects.length})
        </span>
        <Button
          variant="ghost"
          size="xs"
          onClick={() => {
            onCloseMobile();
            onOpenCreateProject();
          }}
          className="text-primary hover:text-primary hover:bg-primary/10 cursor-pointer"
        >
          <Plus />
          <span>新建项目</span>
        </Button>
      </div>

      <nav aria-label="项目列表" className="flex-1 overflow-y-auto px-3 py-1 flex flex-col gap-1">
        {projects.length === 0 ? (
          <div className="px-2 py-6 text-center">
            <p className="text-xs text-muted-foreground leading-relaxed">
              暂无统计项目，点击上方按钮创建第一个项目。
            </p>
          </div>
        ) : (
          projects.map((project) => {
            const isSelected = project.id === selectedProjectId;
            return (
              <Button
                key={project.id}
                variant={isSelected ? 'secondary' : 'ghost'}
                onClick={() => {
                  onSelectProject(project.id);
                  onCloseMobile();
                }}
                aria-current={isSelected ? 'page' : undefined}
                className="w-full h-auto justify-start px-2.5 py-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0 w-full">
                  <span className={isSelected ? 'text-primary' : 'text-muted-foreground'}>
                    <ProjectTypeIcon type={project.type} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium truncate">{project.name}</div>
                    <div className="text-[11px] font-normal text-muted-foreground flex items-center gap-1.5 mt-0.5">
                      <span>{projectTypeLabel(project.type)}</span>
                      {project.status === 'suspended' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-600 dark:text-amber-400 font-medium">
                            已暂停
                          </span>
                        </>
                      )}
                      {project.share_token && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-600 dark:text-emerald-400">已分享</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </Button>
            );
          })
        )}
      </nav>

      <div className="p-4 border-t border-sidebar-border text-xs text-muted-foreground flex flex-col gap-0.5">
        <div className="font-medium text-foreground truncate">{currentUser.username}</div>
        <div>{currentUser.role === 'admin' ? '超级管理员' : '普通成员'} · SQLite 自托管</div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-64 shrink-0 h-screen sticky top-0">{sidebarBody}</aside>

      <Sheet open={mobileOpen} onOpenChange={(next) => !next && onCloseMobile()}>
        <SheetContent side="left" className="w-72 max-w-[82vw] p-0 gap-0">
          <SheetHeader className="sr-only">
            <SheetTitle>项目导航列表</SheetTitle>
          </SheetHeader>
          {sidebarBody}
        </SheetContent>
      </Sheet>
    </>
  );
}
