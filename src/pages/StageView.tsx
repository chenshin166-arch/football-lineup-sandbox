import React, { useState, useEffect, useRef } from 'react';
import type { TeamSide } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { HeaderScoreboard } from '../components/HeaderScoreboard';
import { MatchStartPanel } from '../components/MatchStartPanel';
import { PitchSandbox } from '../components/PitchSandbox';
import { TacticsSelector } from '../components/TacticsSelector';
import { TagRouletteModal } from '../components/TagRouletteModal';
import { LiveCommentaryModal } from '../components/LiveCommentaryModal';
import { MatchHistoryModal } from '../components/MatchHistoryModal';
import { SuperstarRevealModal } from '../components/SuperstarRevealModal';

export const StageView: React.FC = () => {
  const publicState = useMatchStore((s) => s.publicState);
  const connected = useMatchStore((s) => s.connected);
  const connectSse = useMatchStore((s) => s.connectSse);
  const matchHistory = useMatchStore((s) => s.matchHistory);
  const fetchHistory = useMatchStore((s) => s.fetchHistory);
  const fetchState = useMatchStore((s) => s.fetchState);
  const newlyAddedPlayer = useMatchStore((s) => s.superstarRevealPlayer);
  const dismissSuperstarReveal = useMatchStore((s) => s.dismissSuperstarReveal);
  const error = useMatchStore((s) => s.error);

  const [activeTab, setActiveTab] = useState<'BOTH' | 'CHAMPION' | 'CHALLENGER'>('BOTH');
  const [isDouyinMode, setIsDouyinMode] = useState<boolean>(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [rouletteState, setRouletteState] = useState<{
    isOpen: boolean;
    side: TeamSide;
    isRedeem: boolean;
    initialSlotIndex?: number;
  }>({
    isOpen: false,
    side: 'CHAMPION',
    isRedeem: false,
    initialSlotIndex: undefined,
  });
  const [commentaryOpen, setCommentaryOpen] = useState(false);
  const lastOpenedMatchRef = useRef<string | null>(null);

  const isSimulating = Boolean(publicState?.isSimulatingStage1 || publicState?.isSimulatingStage2);
  const isEditable = !isSimulating && (publicState?.status === 'DRAFTING' || publicState?.status === 'STAGE1_READY');

  // 挂载时连接 SSE
  useEffect(() => {
    const disconnect = connectSse('stage');
    void fetchHistory();
    return () => disconnect();
  }, [connectSse, fetchHistory]);

  const narrativeKey = publicState?.stage2Narrative
    ? (() => {
        const { fullTimeSummary: _fullTimeSummary, ...rest } = publicState.stage2Narrative;
        return JSON.stringify(rest);
      })()
    : null;

  // 当进入 STAGE2_PLAYING 时自动弹出实况大屏并关闭选人弹窗（依赖内容标识防止重复触发）
  useEffect(() => {
    if (publicState?.status === 'STAGE2_PLAYING') {
      if (narrativeKey && lastOpenedMatchRef.current !== narrativeKey) {
        lastOpenedMatchRef.current = narrativeKey;
        setCommentaryOpen(true);
        setRouletteState((prev) => ({ ...prev, isOpen: false }));
      }
    } else {
      lastOpenedMatchRef.current = null;
    }
  }, [publicState?.status, narrativeKey]);

  const handleOpenRoulette = (side: TeamSide, isRedeem = false, slotIndex?: number) => {
    if (!isEditable) return;
    setRouletteState({ isOpen: true, side, isRedeem, initialSlotIndex: slotIndex });
  };

  if (!publicState) {
    return (
      <div className="min-h-screen bg-stadium-night text-stadium-chalk stadium-grid-overlay flex items-center justify-center p-6">
        <div className="bg-stadium-panel border border-emerald-500/30 rounded-2xl p-8 flex flex-col items-center gap-4 shadow-2xl max-w-md w-full text-center">
          <img
            src="/illustrations/roulette-wheel.svg"
            alt="足球战术沙盘加载转盘"
            width={80}
            height={80}
            loading="eager"
            className="animate-spin"
          />
          <div className="space-y-1">
            <h1 className="text-base font-display font-bold text-stadium-chalk tracking-wide">
              正在接入欧冠夜赛级战术推演主舞台
            </h1>
            <p className="text-xs font-mono text-emerald-300/80">
              同步 25+1 格攻防阵型沙盘与球探词条池数据流...
            </p>
          </div>
          {error && (
            <div role="alert" className="text-xs text-rose-300 bg-rose-950/60 border border-rose-500/30 rounded-lg p-2 max-w-xs break-words">
              {error}
            </div>
          )}
          <button
            type="button"
            onClick={() => void fetchState('stage')}
            className="px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-colors flex items-center gap-1.5 shadow-md active:scale-95"
          >
            <span>🔄 重新连接 / 重试</span>
          </button>
        </div>
      </div>
    );
  }

  const { championTeam, challengerTeam } = publicState;
  const champCount = championTeam.players.length;
  const challCount = challengerTeam.players.length;

  return (
    <div className="min-h-screen bg-[#030705] text-stadium-chalk stadium-grid-overlay flex flex-col items-center selection:bg-champ-gold selection:text-stadium-night">
      <div
        className={`w-full min-h-screen bg-stadium-night flex flex-col justify-between transition-all duration-200 ${
          isDouyinMode
            ? 'max-w-[460px] sm:border-x sm:border-emerald-500/25 douyin-stage-frame'
            : 'max-w-7xl'
        }`}
      >
        {/* 抖音直播间顶部精简状态信号栏 */}
        <div className="px-2.5 py-1.5 bg-slate-950/95 border-b border-emerald-500/20 flex items-center justify-between gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 font-bold shrink-0">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
                }`}
              />
              <span>{connected ? '抖音连麦LIVE' : '重连中'}</span>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-amber-300 font-mono text-[10px] shrink-0">
              ⭐超巨≤{publicState.superstarLimit}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300/90 font-mono text-[10px] truncate">
              🎯{publicState.enabledTags.length}词条
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="text-[11px] font-bold text-amber-200 hover:text-slate-950 hover:bg-amber-400 transition-colors border border-amber-500/40 bg-amber-950/40 rounded-lg px-2 py-0.5 flex items-center gap-1"
              title="查看历史对局存档表与导出赛后战报长图"
            >
              <span>📜</span>
              <span>战报</span>
              {matchHistory.length > 0 && (
                <span className="px-1 rounded-full bg-amber-500/30 text-amber-200 font-mono text-[9px]">
                  {matchHistory.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setIsDouyinMode((prev) => !prev)}
              className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-lg border border-emerald-500/30 bg-slate-900 hover:bg-slate-800 text-emerald-300 transition-colors"
              title="切换手机抖音竖屏直播画面 (9:16) 与桌面宽屏模式 (16:9)"
            >
              {isDouyinMode ? '📱竖屏9:16' : '🖥️宽屏16:9'}
            </button>
          </div>
        </div>

      {/* 顶部主舞台记分牌 */}
      <HeaderScoreboard
        isDouyinMode={isDouyinMode}
        onOpenRoulette={handleOpenRoulette}
        onOpenCommentary={() => setCommentaryOpen(true)}
      />

      {/* 抖音直播三段式阵型视角切换条 */}
      <section
        aria-label="主舞台视角与赛场遥测控制栏"
        className="w-full px-2.5 pt-2 pb-1"
      >
        <div className="grid grid-cols-3 gap-1.5 bg-stadium-panel/95 p-1 rounded-xl border border-emerald-500/25 shadow-lg">
          <button
            type="button"
            onClick={() => setActiveTab('CHAMPION')}
            className={`px-2 py-1.5 rounded-lg text-xs font-black transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'CHAMPION'
                ? 'bg-gradient-to-r from-rose-600/80 to-amber-500/80 text-white border border-amber-300/60 shadow'
                : 'text-slate-300 hover:text-amber-200 hover:bg-stadium-elevated'
            }`}
          >
            <span>🔴 擂主阵型</span>
            <span className="text-[10px] font-mono opacity-90">({champCount}/11)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('BOTH')}
            className={`px-2 py-1.5 rounded-lg text-xs font-black transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'BOTH'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-slate-300 hover:text-white hover:bg-stadium-elevated'
            }`}
          >
            <span>⚔️</span>
            <span>{isDouyinMode ? '双阵PK同屏' : '双沙盘全览'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('CHALLENGER')}
            className={`px-2 py-1.5 rounded-lg text-xs font-black transition-colors flex items-center justify-center gap-1 ${
              activeTab === 'CHALLENGER'
                ? 'bg-gradient-to-r from-cyan-600/80 to-blue-600/80 text-white border border-cyan-300/60 shadow'
                : 'text-slate-300 hover:text-cyan-200 hover:bg-stadium-elevated'
            }`}
          >
            <span>🔵 挑战者阵型</span>
            <span className="text-[10px] font-mono opacity-90">({challCount}/11)</span>
          </button>
        </div>
      </section>

    {/* 主舞台开赛检查与推演面板（始终可见） */}
    <MatchStartPanel
      publicState={publicState}
      connected={connected}
      onOpenCommentary={() => setCommentaryOpen(true)}
    />

      {/* 主舞台内容区：双阵营沙盘与战术库 */}
    <main className="w-full p-2.5 flex-1 relative">
      {!isEditable && (
        <div className="mb-2 px-3 py-1.5 rounded-lg bg-slate-900/90 border border-slate-700/60 text-slate-300 text-[11px] flex items-center justify-between">
          <span className="flex items-center gap-1">
            <span>🔒</span>
            <span>沙盘已锁定为只读状态（{isSimulating ? '比赛推演中' : publicState.status === 'STAGE2_PLAYING' ? '正赛进行中' : '已完赛'}）</span>
          </span>
          <span className="text-[10px] font-mono text-emerald-400/90">阵型战术受保护</span>
        </div>
      )}
      <fieldset disabled={!isEditable} aria-disabled={!isEditable} className="border-0 p-0 m-0 min-w-0 w-full">
        <div
          className={`grid grid-cols-1 gap-3 ${
            !isDouyinMode && activeTab === 'BOTH' ? 'lg:grid-cols-2 gap-5' : ''
        } ${!isEditable ? 'pointer-events-none select-none opacity-90' : ''}`}
        >
          {/* 左侧：擂主沙盘 */}
          {(activeTab === 'BOTH' || activeTab === 'CHAMPION') && (
            <div className="space-y-2.5">
              <PitchSandbox
                side="CHAMPION"
                team={championTeam}
                compact={isDouyinMode && activeTab === 'BOTH'}
                isDouyinMode={isDouyinMode}
                onOpenRoulette={() => handleOpenRoulette('CHAMPION')}
                onPlayerClick={(player) => handleOpenRoulette('CHAMPION', false, player.slotIndex)}
              />
              <TacticsSelector
                side="CHAMPION"
                team={championTeam}
                compact={isDouyinMode && activeTab === 'BOTH'}
                isDouyinMode={isDouyinMode}
              />
            </div>
          )}

          {/* 右侧：挑战者沙盘 */}
          {(activeTab === 'BOTH' || activeTab === 'CHALLENGER') && (
            <div className="space-y-2.5">
              <PitchSandbox
                side="CHALLENGER"
                team={challengerTeam}
                compact={isDouyinMode && activeTab === 'BOTH'}
                isDouyinMode={isDouyinMode}
                onOpenRoulette={() => handleOpenRoulette('CHALLENGER')}
                onPlayerClick={(player) => handleOpenRoulette('CHALLENGER', false, player.slotIndex)}
              />
              <TacticsSelector
                side="CHALLENGER"
                team={challengerTeam}
                compact={isDouyinMode && activeTab === 'BOTH'}
                isDouyinMode={isDouyinMode}
              />
            </div>
          )}
        </div>
      </fieldset>
      </main>

      {/* 底部信息栏 */}
      <footer className="w-full px-3 py-2 text-[10px] text-slate-400 border-t border-emerald-500/20 flex items-center justify-between gap-2">
        <span className="truncate">📱 抖音足球连麦 PK 竖屏直播专版</span>
        <span className="font-mono text-emerald-400/80 shrink-0">25+1 格双阵型战术沙盘</span>
      </footer>
      </div>

      {/* 词条抽取转盘弹窗 */}
      <TagRouletteModal
        key={`${rouletteState.side}-${rouletteState.isRedeem ? 'redeem' : 'normal'}-${rouletteState.initialSlotIndex ?? 'none'}`}
        isOpen={rouletteState.isOpen}
        side={rouletteState.side}
        isRedeem={rouletteState.isRedeem}
        initialSlotIndex={rouletteState.initialSlotIndex}
        isDouyinMode={isDouyinMode}
        onClose={() => setRouletteState((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* 正赛解说实况全屏弹窗 */}
      <LiveCommentaryModal
        isOpen={commentaryOpen}
        isDouyinMode={isDouyinMode}
        onClose={() => setCommentaryOpen(false)}
      />

      {/* 历史对局存档与战报长图弹窗 */}
      <MatchHistoryModal
        isOpen={historyOpen}
        isDouyinMode={isDouyinMode}
        onClose={() => setHistoryOpen(false)}
        isAdmin={false}
      />

      {/* 超级巨星出场合成视频全屏弹窗 */}
      {newlyAddedPlayer && (
        <SuperstarRevealModal
          player={newlyAddedPlayer}
          onClose={dismissSuperstarReveal}
        />
      )}
    </div>
  );
};

export default StageView;
