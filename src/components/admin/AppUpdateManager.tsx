import React, { useEffect, useState } from 'react';
import type {
  AppVersionInfo,
  UpdateApplyResult,
  UpdateChannelConfig,
  UpdateCheckResult,
} from '../../../shared/types';
import { RefreshCw, PackageCheck, HardDrive, ShieldCheck, Settings2, CheckCircle2, AlertTriangle } from 'lucide-react';

export const AppUpdateManager: React.FC = () => {
  const [versionInfo, setVersionInfo] = useState<AppVersionInfo | null>(null);
  const [config, setConfig] = useState<UpdateChannelConfig>({
    sourceWorkspaceDir: '',
    remoteManifestUrl: '',
    gitBranch: 'main',
    autoBackupDb: true,
  });
  const [checkResult, setCheckResult] = useState<UpdateCheckResult | null>(null);
  const [applyResult, setApplyResult] = useState<UpdateApplyResult | null>(null);
  const [gitPull, setGitPull] = useState(false);
  const [loading, setLoading] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = async () => {
    try {
      const res = await fetch('/api/admin/update/status');
      if (!res.ok) return;
      const data = await res.json();
      if (data.versionInfo) setVersionInfo(data.versionInfo);
      if (data.config) setConfig(data.config);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    void loadStatus();
  }, []);

  const handleCheckUpdate = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/update/check', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || '检查更新失败');
      setCheckResult(data);
      setMessage(data.summary);
    } catch (err: any) {
      setError(err?.message || '检查更新失败');
    } finally {
      setLoading(false);
    }
  };

  const handleApplyUpdate = async () => {
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/update/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ gitPull }),
      });
      const data = (await res.json()) as UpdateApplyResult & { message?: string };
      if (!res.ok || !data.success) throw new Error(data.message || '执行热更新失败');
      setApplyResult(data);
      setMessage(data.message);
      await loadStatus();
    } catch (err: any) {
      setError(err?.message || '执行热更新失败');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch('/api/admin/update/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || '保存配置失败');
      if (data.config) setConfig(data.config);
      if (data.versionInfo) setVersionInfo(data.versionInfo);
      setMessage('更新渠道配置已保存');
    } catch (err: any) {
      setError(err?.message || '保存配置失败');
    } finally {
      setSavingConfig(false);
    }
  };

  return (
    <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-5 shadow-xl space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-500/20 pb-3">
        <div className="flex items-center space-x-2.5">
          <div className="p-2 rounded-xl bg-cyan-500/15 border border-cyan-400/30 text-cyan-300">
            <PackageCheck className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-stadium-chalk flex items-center gap-2">
              <span>独立 EXE 封装版本与热更新渠道</span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-mono text-[11px]">
                v{versionInfo?.version ?? '0.1.0'} ({versionInfo?.gitCommit ?? 'local'})
              </span>
            </h2>
            <p className="text-[11px] text-slate-400">
              支持 Git/源码工作区同步、离线更新包 (updates/*.zip) 与远端 Manifest，自动备份并保护 SQLite 对局数据
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={handleCheckUpdate}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/40 font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>检查更新</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={handleApplyUpdate}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold flex items-center gap-1.5 transition-colors shadow disabled:opacity-50"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>一键热更新</span>
          </button>
        </div>
      </div>
      {versionInfo && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-stadium-night/70 p-3 rounded-xl border border-slate-800">
          <div>
            <span className="text-slate-400 block mb-0.5">运行模式</span>
            <span className="font-semibold text-amber-300 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5" />
              {versionInfo.runtimeMode === 'exe_portable' ? '独立 EXE 封装桌面端' : '本地工程运行模式'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">构建时间 & 提交</span>
            <span className="font-mono text-slate-200">{versionInfo.buildTime.slice(0, 19).replace('T', ' ')} · {versionInfo.gitCommit}</span>
          </div>
          <div>
            <span className="text-slate-400 block mb-0.5">隔离端口矩阵</span>
            <span className="font-mono text-emerald-300">
              主端口 :{versionInfo.ports.main}
              {versionInfo.ports.stageIsolated ? ` | 投屏 :${versionInfo.ports.stageIsolated} | 后台 :${versionInfo.ports.adminIsolated}` : ''}
            </span>
          </div>
        </div>
      )}

      {message && (
        <div className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold">{message}</div>
            {checkResult && checkResult.details.length > 0 && (
              <ul className="list-disc list-inside text-[11px] text-emerald-300/80">
                {checkResult.details.map((d, idx) => <li key={idx}>{d}</li>)}
              </ul>
            )}
            {applyResult?.backupDbPath && (
              <div className="text-[11px] font-mono text-amber-300">数据库安全备份: {applyResult.backupDbPath}</div>
            )}
          </div>
        </div>
      )}

      {error && (
        <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-rose-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSaveConfig} className="pt-2 border-t border-emerald-500/15 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-300 flex items-center gap-1.5">
            <Settings2 className="w-3.5 h-3.5 text-amber-400" />
            <span>更新渠道源配置</span>
          </span>
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input type="checkbox" checked={gitPull} onChange={(e) => setGitPull(e.target.checked)} className="rounded" />
            <span>热更新时尝试执行 git pull</span>
          </label>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">本地/Git 源码工作区路径 (用于源码热同步)</label>
            <input
              type="text"
              value={config.sourceWorkspaceDir}
              onChange={(e) => setConfig({ ...config, sourceWorkspaceDir: e.target.value })}
              placeholder="例如 /path/to/football-lineup-sandbox"
              className="w-full px-3 py-1.5 rounded-lg bg-stadium-night border border-slate-700 text-slate-200 font-mono text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">远端更新 Manifest URL (可选，留空优先使用本地/离线包)</label>
            <input
              type="text"
              value={config.remoteManifestUrl}
              onChange={(e) => setConfig({ ...config, remoteManifestUrl: e.target.value })}
              placeholder="https://example.com/football-sandbox/version.json"
              className="w-full px-3 py-1.5 rounded-lg bg-stadium-night border border-slate-700 text-slate-200 font-mono text-xs"
            />
          </div>
        </div>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={config.autoBackupDb}
              onChange={(e) => setConfig({ ...config, autoBackupDb: e.target.checked })}
              className="rounded"
            />
            <span>更新前自动备份 sandbox.sqlite 至 server/data/backups/</span>
          </label>
          <button
            type="submit"
            disabled={savingConfig}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 font-semibold transition-colors"
          >
            {savingConfig ? '保存中...' : '保存渠道配置'}
          </button>
        </div>
      </form>
    </div>
  );
};
