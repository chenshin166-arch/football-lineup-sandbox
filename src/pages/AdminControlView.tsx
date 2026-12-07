import React, { useEffect, useState } from 'react';
import { useMatchStore } from '../store/useMatchStore';
import { Stage1PreviewCard } from '../components/admin/Stage1PreviewCard';
import { SuperstarManager } from '../components/admin/SuperstarManager';
import { TagPoolManager } from '../components/admin/TagPoolManager';
import { LlmConfigForm } from '../components/admin/LlmConfigForm';
import { AppUpdateManager } from '../components/admin/AppUpdateManager';
import { MatchHistoryModal } from '../components/MatchHistoryModal';
import {
  Radio,
  Wifi,
  WifiOff,
  Flame,
  Crown,
  Tags,
  Bot,
  Layers,
  AlertCircle,
  X,
  ExternalLink,
  History,
  Monitor,
  RefreshCw,
} from 'lucide-react';

export const AdminControlView: React.FC = () => {
  const { adminState, matchHistory, fetchHistory, connected, connectSse, error, clearError } = useMatchStore();
  const [activeTab, setActiveTab] = useState<'all' | 'stage1' | 'superstars' | 'tags' | 'llm' | 'update'>('all');
  const [historyOpen, setHistoryOpen] = useState(false);
  const isIsolatedAdminPort =
    typeof window !== 'undefined' && window.location.port === '6188';

  useEffect(() => {
    const cleanup = connectSse('admin');
    void fetchHistory();
    return cleanup;
  }, [connectSse, fetchHistory]);

  const status = adminState?.status ?? 'DRAFTING';
  const statusConfig = {
    DRAFTING: { step: 1, label: '选人布阵阶段', color: 'bg-amber-500/15 text-amber-300 border-amber-400/40' },
    STAGE1_READY: { step: 2, label: '第一阶段赛果就绪', color: 'bg-cyan-500/15 text-cyan-300 border-cyan-400/40' },
    STAGE2_PLAYING: { step: 3, label: '第二阶段正赛播放中', color: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50 animate-pulse' },
    FINISHED: { step: 4, label: '终场战报已产生', color: 'bg-rose-500/20 text-rose-200 border-rose-400/40' },
  }[status];

  const workflowSteps = [
    { step: 1, key: 'DRAFTING', label: '① 选人布阵', desc: '选人组队与攻防站位' },
    { step: 2, key: 'STAGE1_READY', label: '② 暗箱推演与微调', desc: 'VAR 推演与比分裁定' },
    { step: 3, key: 'STAGE2_PLAYING', label: '③ 大屏实况播报', desc: '主舞台高光剧本推演' },
    { step: 4, key: 'FINISHED', label: '④ 终场结算更迭', desc: '赛后评分与连胜更新' },
  ];

  return (
    <div className="min-h-screen bg-stadium-night text-stadium-chalk stadium-grid-overlay flex flex-col justify-between selection:bg-champ-gold selection:text-stadium-night">
      {/* 顶部主导航栏 */}
      <header className="relative overflow-hidden border-b border-emerald-500/25 bg-stadium-panel/95 sticky top-0 z-30">
        <img
          src="/illustrations/stadium-hero.svg"
          alt="夜赛球场全景导播背景"
          width={1600}
          height={400}
          loading="eager"
          className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
        />
        <div className="relative z-10 max-w-7xl mx-auto px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center space-x-3">
            <img
              src="/illustrations/broadcast-mic.svg"
              alt="VAR赛事导播台徽标"
              width={56}
              height={36}
              loading="eager"
              className="rounded-lg border border-amber-400/40 shadow-md flex-shrink-0"
            />
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-base sm:text-lg font-display font-black text-stadium-chalk tracking-wide">
                  VAR 赛事导播与战术控制中心
                </h1>
                <span className="text-xs px-2 py-0.5 rounded bg-rose-950/90 text-rose-200 border border-rose-500/50 font-mono font-bold">
                  VAR DIRECTOR
                </span>
                <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-500/50 font-mono font-bold flex items-center gap-1">
                  <Monitor className="w-3 h-3" />
                  <span>{isIsolatedAdminPort ? 'EXE 独立后台端口 (:6188)' : '独立导播后台'}</span>
                </span>
              </div>
              <p className="text-xs text-emerald-200/70 hidden sm:block">
                Windows 独立 EXE 封装桌面端 · 主舞台投屏 (:6187 / :3187) 与导播后台 (:6188 / :3187/admin) 视图与数据流严格隔离
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {/* SSE 连接状态 */}
            <div
              className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-full border ${
                connected
                  ? 'bg-emerald-950/40 text-emerald-300 border-emerald-800/60'
                  : 'bg-rose-950/40 text-rose-300 border-rose-800/60 animate-pulse'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              <span className="text-[11px] font-medium">{connected ? 'SSE 已连接' : '连接重试中'}</span>
            </div>

            {/* 对局阶段徽章 */}
            <div className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold ${statusConfig.color}`}>
              <span>阶段: {statusConfig.label}</span>
            </div>

            {/* 历史对局存档按钮 */}
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 font-bold transition-colors shadow"
              title="查看与管理历史对局存档表、一键生成赛后战报长图"
            >
              <History className="w-3.5 h-3.5" />
              <span>历史对局 ({matchHistory.length})</span>
            </button>

            <a
              href={isIsolatedAdminPort ? `${window.location.protocol}//${window.location.hostname}:6187/` : '/'}
              target="_blank"
              rel="noreferrer"
              className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-slate-950 font-bold transition-colors shadow"
              title="在新窗口打开主舞台投屏端"
            >
              <span>{isIsolatedAdminPort ? '打开主舞台 (:6187)' : '打开主舞台'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </header>

      {/* 全局错误提示条 */}
      {error && (
        <div className="bg-rose-900/40 border-b border-rose-700/60 px-4 py-2">
          <div className="max-w-7xl mx-auto flex items-center justify-between text-xs text-rose-200">
            <div className="flex items-center space-x-2">
              <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              aria-label="关闭错误提示"
              className="p-1 text-rose-300 hover:text-white transition-colors"
              title="关闭错误提示"
            >
              <X className="w-3.5 h-3.5" />
              <span className="sr-only">关闭错误提示</span>
            </button>
          </div>
        </div>
      )}

      {/* 主工作区 */}
      <main className="max-w-7xl mx-auto w-full px-4 py-6 space-y-6 flex-1">
        {/* 对阵简要看板条 */}
        {adminState && (
          <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-4 shadow-xl space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-rose-950/50 border border-amber-500/40">
                  <img
                    src="/illustrations/trophy-champion.svg"
                    alt="擂主金杯"
                    width={24}
                    height={24}
                    loading="lazy"
                    className="w-6 h-6"
                  />
                  <span className="text-amber-200/80">主场擂主:</span>
                  <span className="font-bold text-amber-300 text-sm">{adminState.championName || '待定'}</span>
                {adminState.championStreak > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/25 text-amber-200 font-bold flex items-center space-x-1 border border-amber-400/40 tabular-nums">
                    <Flame className="w-3 h-3 text-amber-400 fill-amber-400" />
                    <span>{adminState.championStreak}连胜</span>
                  </span>
                )}
                </div>
                <span className="font-display font-black text-sm text-emerald-400 px-1">VS</span>
                <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-cyan-950/50 border border-cyan-500/40">
                  <img
                    src="/illustrations/crest-challenger.svg"
                    alt="挑战者战盾"
                    width={24}
                    height={24}
                    loading="lazy"
                    className="w-6 h-6"
                  />
                  <span className="text-cyan-200/80">客场挑战者:</span>
                  <span className="font-bold text-cyan-300 text-sm">{adminState.challengerName || '待定'}</span>
                </div>
              </div>

              {/* 切换视图 Tab */}
              <div className="flex flex-wrap items-center gap-1 bg-stadium-night p-1.5 rounded-xl border border-emerald-500/25">
              <button
                type="button"
                onClick={() => setActiveTab('all')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'all' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>综合面板</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('stage1')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'stage1' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Radio className="w-3 h-3" />
                <span>赛况推演</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('superstars')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'superstars' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Crown className="w-3 h-3" />
                <span>超巨名单</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tags')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'tags' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Tags className="w-3 h-3" />
                <span>词条池</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('llm')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'llm' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <Bot className="w-3 h-3" />
                <span>模型接口</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('update')}
                className={`px-3 py-1.5 rounded-lg text-xs transition-colors flex items-center space-x-1.5 ${
                  activeTab === 'update' ? 'bg-amber-500 text-slate-950 font-bold shadow' : 'text-slate-300 hover:text-white'
                }`}
              >
                <RefreshCw className="w-3 h-3" />
                <span>版本与更新</span>
              </button>
              </div>
            </div>

            {/* 4 步赛事工作流状态条 */}
            <div className="pt-3 border-t border-emerald-500/20">
              <div className="text-[11px] font-semibold text-slate-400 mb-2 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-stadium-chalk">
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-400" />
                  <span>赛事导播工作流全景链路</span>
                </span>
                <span className="font-mono text-emerald-400/90 text-[10px]">
                  当前进度: 步骤 {statusConfig.step}/4 · {statusConfig.label}
                </span>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {workflowSteps.map((s) => {
                  const isCurrent = s.step === statusConfig.step;
                  const isPassed = s.step < statusConfig.step;
                  return (
                    <div
                      key={s.step}
                      className={`relative p-2.5 rounded-xl border transition-all duration-150 flex flex-col justify-between ${
                        isCurrent
                          ? 'bg-gradient-to-br from-amber-500/20 via-amber-950/40 to-slate-900 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/50'
                          : isPassed
                          ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200/80'
                          : 'bg-stadium-night/70 border-slate-800 text-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <span className={`font-bold text-xs ${isCurrent ? 'text-amber-300' : isPassed ? 'text-emerald-300' : 'text-slate-400'}`}>
                          {s.label}
                        </span>
                        {isCurrent && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500 text-slate-950 uppercase tracking-wider animate-pulse">
                            进行中
                          </span>
                        )}
                        {isPassed && <span className="text-[10px] font-mono font-bold text-emerald-400">✓ 已就绪</span>}
                        {!isCurrent && !isPassed && <span className="text-[10px] font-mono text-slate-600">待推进</span>}
                      </div>
                      <div className={`text-[10px] leading-tight ${isCurrent ? 'text-slate-200' : isPassed ? 'text-slate-400' : 'text-slate-600'}`}>
                        {s.desc}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* 内容区域 */}
        <div className="space-y-6">
          {(activeTab === 'all' || activeTab === 'stage1') && (
            <section>
              <Stage1PreviewCard />
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'superstars' || activeTab === 'tags') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {(activeTab === 'all' || activeTab === 'superstars') && (
                <section>
                  <SuperstarManager />
                </section>
              )}
              {(activeTab === 'all' || activeTab === 'tags') && (
                <section>
                  <TagPoolManager />
                </section>
              )}
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'llm') && (
            <section>
              <LlmConfigForm />
            </section>
          )}

          {(activeTab === 'all' || activeTab === 'update') && (
            <section>
              <AppUpdateManager />
            </section>
          )}
        </div>
      </main>

      {/* 底部信息 */}
      <footer className="max-w-7xl mx-auto w-full px-4 py-4 border-t border-emerald-500/20 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
        <span>足球连麦阵容大比拼模拟沙盒 · VAR 赛事导播与战术控制中心</span>
        <span className="font-mono text-emerald-400/80">STAGE / ADMIN 严格数据流隔离保护已开启</span>
      </footer>

      {/* 历史对局存档管理弹窗 */}
      <MatchHistoryModal
        isOpen={historyOpen}
        onClose={() => setHistoryOpen(false)}
        isAdmin={true}
      />
    </div>
  );
};

export default AdminControlView;
