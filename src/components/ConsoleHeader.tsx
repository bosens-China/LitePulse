import React, { useState } from 'react';
import { LogOut, Menu, Moon, Sliders, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import type { AuthUser } from '../../shared/types';

interface ConsoleHeaderProps {
  projectName: string | null;
  currentUser: AuthUser;
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenMobileSidebar: () => void;
  onOpenSystemSettings: () => void;
  onLogout: () => void;
}

export function ConsoleHeader({
  projectName,
  currentUser,
  isDark,
  onToggleTheme,
  onOpenMobileSidebar,
  onOpenSystemSettings,
  onLogout,
}: ConsoleHeaderProps) {
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);

  return (
    <>
      <header className="sticky top-0 z-30 h-14 px-4 sm:px-6 border-b bg-card/95 backdrop-blur-xs flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Button
            variant="outline"
            size="icon"
            onClick={onOpenMobileSidebar}
            aria-label="打开项目列表"
            title="打开项目列表"
            className="lg:hidden cursor-pointer"
          >
            <Menu />
          </Button>
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-muted-foreground hidden sm:inline whitespace-nowrap">工作区</span>
            <span className="text-border hidden sm:inline" aria-hidden="true">
              /
            </span>
            <span className="font-semibold text-foreground truncate">{projectName ?? '总览'}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="icon"
            onClick={onToggleTheme}
            aria-label={isDark ? '切换到浅色模式' : '切换到深色模式'}
            title={isDark ? '切换到浅色模式' : '切换到深色模式'}
            className="cursor-pointer"
          >
            {isDark ? <Sun /> : <Moon />}
          </Button>

          {currentUser.role === 'admin' && (
            <Button
              variant="outline"
              size="default"
              onClick={onOpenSystemSettings}
              aria-label="系统设置"
              title="系统设置"
              className="cursor-pointer"
            >
              <Sliders />
              <span className="hidden sm:inline">系统设置</span>
            </Button>
          )}

          <Button
            variant="outline"
            size="default"
            onClick={() => setLogoutConfirmOpen(true)}
            aria-label="退出登录"
            title="退出登录"
            className="cursor-pointer"
          >
            <LogOut />
            <span className="hidden sm:inline">退出登录</span>
          </Button>
        </div>
      </header>

      <Dialog open={logoutConfirmOpen} onOpenChange={setLogoutConfirmOpen}>
        <DialogContent className="sm:max-w-sm p-6">
          <DialogHeader>
            <DialogTitle>确认退出登录？</DialogTitle>
            <DialogDescription>
              退出后需要重新输入用户名和密码才能访问管理控制台。
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="-mx-6 -mb-6 mt-2">
            <Button
              variant="outline"
              onClick={() => setLogoutConfirmOpen(false)}
              className="cursor-pointer"
            >
              取消
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setLogoutConfirmOpen(false);
                onLogout();
              }}
              className="cursor-pointer"
            >
              确认退出
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
