import React, { useState, useEffect } from 'react';
import StageView from './pages/StageView';
import AdminControlView from './pages/AdminControlView';

declare global {
  interface Window {
    __SANDBOX_ROLE__?: 'stage' | 'admin' | 'all';
  }
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, AppErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[AppErrorBoundary] UI render error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-stadium-night text-stadium-chalk stadium-grid-overlay flex flex-col items-center justify-center p-6 text-center">
          <div className="bg-stadium-panel border border-amber-500/40 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="text-amber-400 font-bold text-base">⚠️ 赛场视图渲染恢复提示</div>
            <p className="text-xs text-slate-300 font-mono break-all bg-slate-950/80 p-3 rounded-lg border border-slate-800">
              {this.state.errorMessage || '检测到瞬时状态渲染异常'}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
              }}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition-colors"
            >
              立即恢复赛场画面
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}

const NotFoundView: React.FC = () => {
  return (
    <main className="min-h-screen bg-stadium-night text-stadium-chalk stadium-grid-overlay flex flex-col items-center justify-center p-6 text-center">
      <div className="relative bg-stadium-panel border border-emerald-500/30 rounded-2xl p-8 max-w-lg w-full shadow-2xl overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-champ-gold via-emerald-500 to-chall-cyan" />
        <div className="flex justify-center mb-4">
          <img
            src="/illustrations/tactical-board.svg"
            alt="足球战术板越位提示插图"
            width={200}
            height={120}
            loading="eager"
            className="rounded-lg border border-emerald-500/30 shadow-md"
          />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-300 text-xs font-mono mb-3">
          <span>🟨 VAR 边裁举旗</span>
          <span>OFFSIDE / 404</span>
        </div>
        <h1 className="text-2xl font-display font-black tracking-wide text-stadium-chalk mb-2">
          当前位置处于球场边线之外
        </h1>
        <p className="text-slate-300 text-sm mb-6 leading-relaxed">
          您访问的战术通道未注册。本系统仅开放主舞台直播沙盘与 VAR 导播控制后台两个核心赛场通道。
        </p>
        <div className="flex flex-col sm:flex-row gap-3">
          <a
            href="/"
            className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold text-sm transition-colors shadow-lg"
          >
            返回主舞台直播沙盘 (/)
          </a>
        </div>
      </div>
    </main>
  );
};

export const App: React.FC = () => {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const sandboxRole = typeof window !== 'undefined' ? window.__SANDBOX_ROLE__ : undefined;
  const isAdminView =
    sandboxRole === 'admin' ||
    (sandboxRole !== 'stage' && (pathname === '/admin' || pathname === '/admin/'));
  const isStageView =
    sandboxRole === 'stage' ||
    (sandboxRole !== 'admin' && (pathname === '/' || pathname === ''));

  useEffect(() => {
    if (isAdminView) {
      document.title = '【导播独立后台 - 勿投屏】VAR 赛事控制中心';
    } else if (isStageView) {
      document.title = '【OBS主舞台投屏】足球连麦阵容大比拼沙盘';
    } else {
      document.title = '足球连麦阵容大比拼模拟沙盒';
    }
  }, [isAdminView, isStageView]);

  useEffect(() => {
    const handlePopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  if (isAdminView) {
    return (
      <AppErrorBoundary>
        <AdminControlView />
      </AppErrorBoundary>
    );
  }

  if (isStageView) {
    return (
      <AppErrorBoundary>
        <StageView />
      </AppErrorBoundary>
    );
  }

  return <NotFoundView />;
};

export default App;
