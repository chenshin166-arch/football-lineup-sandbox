import React, { useState } from 'react';
import type { TeamSide } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';

interface HeaderScoreboardProps {
  onOpenRoulette: (side: TeamSide, isRedeem?: boolean) => void;
  onOpenCommentary: () => void;
  isDouyinMode?: boolean;
}

export const HeaderScoreboard: React.FC<HeaderScoreboardProps> = ({
  onOpenRoulette,
  onOpenCommentary,
  isDouyinMode = true,
}) => {
  const publicState = useMatchStore((s) => s.publicState);
  const updateTeamLayout = useMatchStore((s) => s.updateTeamLayout);
  const skipRedeemDraw = useMatchStore((s) => s.skipRedeemDraw);

  const [editingChampion, setEditingChampion] = useState(false);
  const [championNameInput, setChampionNameInput] = useState('');
  const [editingChallenger, setEditingChallenger] = useState(false);
  const [challengerNameInput, setChallengerNameInput] = useState('');

  if (!publicState) return null;

  const {
    championTeam,
    challengerTeam,
    championStreak,
    championRedeemDraws,
    superstarLimit,
    status,
    isSimulatingStage1,
  } = publicState;

  const champCount = championTeam.players.length;
  const lineupLocked = publicState.isSimulatingStage1 || publicState.isSimulatingStage2 ||
    (status !== 'DRAFTING' && status !== 'STAGE1_READY');
  const champSuperstars = championTeam.players.filter((p) => p.isSuperstar).length;
  const champSuperOver = champSuperstars > superstarLimit;

  const challCount = challengerTeam.players.length;
  const challSuperstars = challengerTeam.players.filter((p) => p.isSuperstar).length;
  const challSuperOver = challSuperstars > superstarLimit;

  const challCategoryRerolls = publicState.rerollQuotas?.challenger?.categoryRerollsLeft ?? 10;
  const challPlayerRerolls = publicState.rerollQuotas?.challenger?.playerRerollsLeft ?? 10;
  const champCategoryRerolls = publicState.rerollQuotas?.champion?.categoryRerollsLeft ?? 10;
  const champPlayerRerolls = publicState.rerollQuotas?.champion?.playerRerollsLeft ?? 10;

  const handleSaveChampionName = () => {
    if (!lineupLocked && championNameInput.trim()) {
      void updateTeamLayout({ side: 'CHAMPION', managerName: championNameInput.trim() });
    }
    setEditingChampion(false);
  };

  const handleSaveChallengerName = () => {
    if (!lineupLocked && challengerNameInput.trim()) {
      void updateTeamLayout({ side: 'CHALLENGER', managerName: challengerNameInput.trim() });
    }
    setEditingChallenger(false);
  };

  const renderDouyinRow1 = () => (
    <div className="flex items-center justify-between gap-1.5">
      {/* 擂主对阵简标 */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500/20 via-rose-500/20 to-amber-900/40 flex items-center justify-center p-1 shadow border border-amber-400/50 shrink-0">
          <img src="/illustrations/trophy-champion.svg" alt="擂主奖杯" width={24} height={24} loading="eager" className="w-full h-full object-contain drop-shadow" />
        </div>
        <div className="min-w-0 flex items-center gap-1 flex-wrap">
          {editingChampion ? (
            <div className="flex items-center gap-1">
              <input autoFocus aria-label="输入擂主昵称" value={championNameInput} onChange={(e) => setChampionNameInput(e.target.value)} onBlur={handleSaveChampionName} onKeyDown={(e) => { if (e.key === 'Enter') handleSaveChampionName(); if (e.key === 'Escape') setEditingChampion(false); }} className="bg-slate-900 border border-amber-500/60 rounded px-1.5 py-0.5 text-xs font-bold text-amber-300 w-20 focus-visible:ring-1 focus-visible:ring-amber-400" />
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleSaveChampionName} className="text-[10px] bg-amber-500 text-slate-950 font-bold px-1.5 py-0.5 rounded">保存</button>
            </div>
          ) : (
            <button type="button" disabled={lineupLocked} onClick={() => { setChampionNameInput(championTeam.managerName); setEditingChampion(true); }} className="text-xs sm:text-sm font-black tracking-wide text-amber-300 hover:text-amber-200 flex items-center gap-0.5 group truncate max-w-[85px] sm:max-w-[120px]">
              <span className="truncate">{championTeam.managerName}</span>
              <span className="text-[10px] text-amber-500/60 group-hover:text-amber-400">✏️</span>
            </button>
          )}
          <span className="px-1.5 py-0.2 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 text-[10px] font-black shrink-0 flex items-center gap-0.5 shadow-sm">
            <span>🔥</span>{championStreak}连胜
          </span>
        </div>
      </div>

      {/* 中央 VS 与状态 */}
      <div className="flex flex-col items-center justify-center shrink-0 px-1 text-center">
        <div className="flex items-center gap-1">
          <span className="text-[10px] font-black font-mono tracking-wider text-amber-400">CHAMP</span>
          <span className="text-sm font-black italic tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-rose-400 to-cyan-400 drop-shadow">VS</span>
          <span className="text-[10px] font-black font-mono tracking-wider text-cyan-400">CHALL</span>
        </div>
        <div className="text-[9px] font-mono px-2 py-0.2 rounded-full bg-slate-950/90 border border-slate-800 text-slate-300 mt-0.5 flex items-center gap-1 shrink-0">
          <span className={`w-1.5 h-1.5 rounded-full ${status === 'STAGE2_PLAYING' ? 'bg-rose-500 animate-ping' : status === 'STAGE1_READY' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
          <span>{status === 'DRAFTING' ? '选人组阵' : status === 'STAGE1_READY' ? '推演就绪' : status === 'STAGE2_PLAYING' ? '正赛实况' : '比赛完赛'}</span>
        </div>
        {(status === 'STAGE2_PLAYING' || status === 'FINISHED') && (
          <button type="button" onClick={onOpenCommentary} className="mt-1 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 text-[10px] font-black shadow-md transition-transform active:scale-95 animate-pulse flex items-center gap-1">
            <span>📺</span><span>{status === 'STAGE2_PLAYING' ? '观战正赛' : '战报评分'}</span>
          </button>
        )}
      </div>

      {/* 挑战者对阵简标 */}
      <div className="flex items-center justify-end gap-1.5 min-w-0 flex-1 text-right">
        <div className="min-w-0 flex items-center justify-end gap-1 flex-wrap">
          <span className="px-1.5 py-0.2 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-[10px] font-bold shrink-0">挑战者</span>
          {editingChallenger ? (
            <div className="flex items-center gap-1">
              <input autoFocus aria-label="输入挑战者昵称" value={challengerNameInput} onChange={(e) => setChallengerNameInput(e.target.value)} onBlur={handleSaveChallengerName} onKeyDown={(e) => { if (e.key === 'Enter') handleSaveChallengerName(); if (e.key === 'Escape') setEditingChallenger(false); }} className="bg-slate-900 border border-cyan-500/60 rounded px-1.5 py-0.5 text-xs font-bold text-cyan-300 w-20 focus-visible:ring-1 focus-visible:ring-cyan-400" />
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleSaveChallengerName} className="text-[10px] bg-cyan-500 text-slate-950 font-bold px-1.5 py-0.5 rounded">保存</button>
            </div>
          ) : (
            <button type="button" disabled={lineupLocked} onClick={() => { setChallengerNameInput(challengerTeam.managerName); setEditingChallenger(true); }} className="text-xs sm:text-sm font-black tracking-wide text-cyan-300 hover:text-cyan-200 flex items-center gap-0.5 group truncate max-w-[85px] sm:max-w-[120px]">
              <span className="text-[10px] text-cyan-500/60 group-hover:text-cyan-400">✏️</span>
              <span className="truncate">{challengerTeam.managerName}</span>
            </button>
          )}
        </div>
        <div className="w-8 h-8 rounded-lg bg-gradient-to-bl from-cyan-500/20 via-blue-500/20 to-cyan-900/40 flex items-center justify-center p-1 shadow border border-cyan-400/50 shrink-0">
          <img src="/illustrations/crest-challenger.svg" alt="挑战者队徽" width={24} height={24} loading="eager" className="w-full h-full object-contain drop-shadow" />
        </div>
      </div>
    </div>
  );

  const renderDouyinRow2 = () => (
    <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-2">
      {/* 擂主进度条与计数 */}
      <div className="flex-1 flex flex-col gap-0.5 min-w-0">
        <div className="flex items-center justify-between text-[10px] font-mono leading-none">
          <span className="text-amber-200/80">阵容: {champCount}/11</span>
          <span className={`font-bold ${champSuperOver ? 'text-rose-400 animate-pulse' : 'text-amber-300'}`}>
            超巨: {champSuperstars}/{superstarLimit}{champSuperOver ? ' (超)' : ''}
          </span>
        </div>
        <div className="grid grid-cols-11 gap-0.5">
          {Array.from({ length: 11 }).map((_, idx) => {
            const p = championTeam.players.find((pl) => pl.slotIndex === idx);
            const isFilled = Boolean(p);
            const isSuper = Boolean(p?.isSuperstar);
            return (
              <div key={idx} title={p ? `#${idx + 1} ${p.canonicalName}${isSuper ? ' ★超巨' : ''}` : `#${idx + 1} 待入阵`} className={`h-2 rounded-xs border transition-all duration-200 ${isSuper ? 'bg-gradient-to-r from-amber-400 to-yellow-300 border-amber-300 shadow-[0_0_6px_rgba(245,158,11,0.8)] animate-pulse' : isFilled ? 'bg-gradient-to-r from-rose-500 to-amber-500 border-rose-400 shadow-[0_0_4px_rgba(244,63,94,0.5)]' : 'bg-slate-900/90 border-slate-800/80'}`} />
            );
          })}
        </div>
      </div>

      {/* 对撞中心标 */}
      <div className="shrink-0 flex items-center justify-center px-0.5 text-xs font-black text-amber-400/80 select-none">⚔️</div>

      {/* 挑战者进度条与计数 */}
      <div className="flex-1 flex flex-col gap-0.5 min-w-0 text-right">
        <div className="flex items-center justify-between text-[10px] font-mono leading-none">
          <span className={`font-bold ${challSuperOver ? 'text-rose-400 animate-pulse' : 'text-cyan-300'}`}>
            {challSuperOver ? '(超) ' : ''}超巨: {challSuperstars}/{superstarLimit}
          </span>
          <span className="text-cyan-200/80">阵容: {challCount}/11</span>
        </div>
        <div className="grid grid-cols-11 gap-0.5">
          {Array.from({ length: 11 }).map((_, idx) => {
            const p = challengerTeam.players.find((pl) => pl.slotIndex === idx);
            const isFilled = Boolean(p);
            const isSuper = Boolean(p?.isSuperstar);
            return (
              <div key={idx} title={p ? `#${idx + 1} ${p.canonicalName}${isSuper ? ' ★超巨' : ''}` : `#${idx + 1} 待入阵`} className={`h-2 rounded-xs border transition-all duration-200 ${isSuper ? 'bg-gradient-to-r from-amber-400 to-yellow-300 border-amber-300 shadow-[0_0_6px_rgba(245,158,11,0.8)] animate-pulse' : isFilled ? 'bg-gradient-to-r from-cyan-500 to-blue-500 border-cyan-400 shadow-[0_0_4px_rgba(6,182,212,0.5)]' : 'bg-slate-900/90 border-slate-800/80'}`} />
            );
          })}
        </div>
      </div>
    </div>
  );

  const renderDouyinRow3 = () => (
    <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 flex items-center justify-between gap-1.5 flex-wrap">
      {/* 擂主操作区 */}
      <div className="flex items-center gap-1.5 flex-wrap flex-1 min-w-0">
        <button type="button" disabled={lineupLocked} onClick={() => onOpenRoulette('CHAMPION', false)} className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-[11px] font-bold transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed">🎲 选人</button>
        <div className="flex items-center gap-1 text-[10px] font-mono shrink-0">
          <span className={`px-1.5 py-0.2 rounded border font-semibold tracking-tight transition-colors ${champCategoryRerolls < 0 ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/60 shadow-[0_0_8px_rgba(244,63,94,0.4)]' : champCategoryRerolls === 0 ? 'bg-amber-950/50 border-amber-500/50 text-amber-300' : 'bg-amber-950/40 border-amber-500/40 text-amber-300'}`} title="擂主分类重 Roll 剩余次数">类:{champCategoryRerolls}</span>
          <span className={`px-1.5 py-0.2 rounded border font-semibold tracking-tight transition-colors ${champPlayerRerolls < 0 ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/60 shadow-[0_0_8px_rgba(244,63,94,0.4)]' : champPlayerRerolls === 0 ? 'bg-amber-950/50 border-amber-500/50 text-amber-300' : 'bg-amber-950/40 border-amber-500/40 text-amber-300'}`} title="擂主球员重 Roll 剩余次数">人:{champPlayerRerolls}</span>
        </div>
        {championRedeemDraws > 0 && (
          <div className="flex items-center gap-1 bg-rose-500/15 border border-rose-500/40 px-1.5 py-0.2 rounded-md shrink-0">
            <span className="text-[10px] text-rose-300 font-bold">换人({championRedeemDraws})</span>
            <button type="button" disabled={lineupLocked} onClick={() => onOpenRoulette('CHAMPION', true)} className="px-1.5 py-0.2 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10px] font-bold shadow disabled:opacity-40 disabled:cursor-not-allowed">换人</button>
            <button type="button" disabled={lineupLocked} onClick={() => void skipRedeemDraw()} className="px-1 py-0.2 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px]">跳过</button>
          </div>
        )}
      </div>

      {/* 挑战者操作区 */}
      <div className="flex items-center justify-end gap-1.5 flex-wrap flex-1 min-w-0 text-right">
        <div className="flex items-center gap-1 text-[10px] font-mono shrink-0">
          <span className={`px-1.5 py-0.2 rounded border font-semibold tracking-tight transition-colors ${challCategoryRerolls < 0 ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/60 shadow-[0_0_8px_rgba(244,63,94,0.4)]' : challCategoryRerolls === 0 ? 'bg-amber-950/50 border-amber-500/50 text-amber-300' : 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'}`} title="挑战者分类重 Roll 剩余次数">类:{challCategoryRerolls}</span>
          <span className={`px-1.5 py-0.2 rounded border font-semibold tracking-tight transition-colors ${challPlayerRerolls < 0 ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/60 shadow-[0_0_8px_rgba(244,63,94,0.4)]' : challPlayerRerolls === 0 ? 'bg-amber-950/50 border-amber-500/50 text-amber-300' : 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'}`} title="挑战者球员重 Roll 剩余次数">人:{challPlayerRerolls}</span>
        </div>
        <button type="button" disabled={lineupLocked} onClick={() => onOpenRoulette('CHALLENGER', false)} className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 text-[11px] font-bold transition-colors shrink-0 disabled:opacity-40 disabled:cursor-not-allowed">🎲 选人</button>
      </div>
    </div>
  );

  return (
    <header className={`relative overflow-hidden bg-slate-950/95 border-b border-slate-800/80 shadow-2xl backdrop-blur-xl ${isDouyinMode ? 'px-2.5 py-2' : 'px-4 py-3'} select-none`}>
      {/* 欧冠夜赛球场全景底图 */}
      <div className="absolute inset-0 pointer-events-none opacity-20 overflow-hidden">
        <img
          src="/illustrations/stadium-hero.svg"
          alt="欧冠夜赛球场全景"
          width={1600}
          height={400}
          loading="eager"
          className="w-full h-full object-cover object-center filter brightness-95"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/40 via-slate-950/70 to-slate-950" />
      </div>

      {/* 战术分析师暗箱推演动效条 */}
      {isSimulatingStage1 && (
        <div className={`relative z-10 ${isDouyinMode ? 'mb-1.5 px-2.5 py-1 text-[11px]' : 'mb-2.5 px-4 py-2 text-xs'} rounded-lg bg-gradient-to-r from-amber-500/20 via-rose-500/20 to-amber-500/20 border border-amber-500/40 text-amber-200 font-semibold flex items-center justify-center gap-2 animate-pulse shadow-lg`}>
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
          <span>⚡ 战术分析师正在后台暗箱推演中…… 双方攻防对抗与胜负走势正在深度计算</span>
        </div>
      )}

      {isDouyinMode ? (
        <div className="relative z-10 w-full max-w-7xl mx-auto flex flex-col gap-0.5">
          {renderDouyinRow1()}
          {renderDouyinRow2()}
          {renderDouyinRow3()}
        </div>
      ) : (
      <div className="relative z-10 max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
        {/* 左侧：擂主区（红金主题） */}
        <div className="flex-1 w-full flex items-center gap-3 bg-gradient-to-r from-rose-950/70 via-amber-950/40 to-slate-950/70 border border-amber-500/40 rounded-xl p-3 shadow-inner">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-amber-500/20 via-rose-500/20 to-amber-900/40 flex items-center justify-center p-1.5 shadow-lg border border-amber-400/50 flex-shrink-0">
            <img
              src="/illustrations/trophy-champion.svg"
              alt="擂主冠军奖杯"
              width={48}
              height={48}
              loading="eager"
              className="w-full h-full object-contain drop-shadow-[0_0_8px_rgba(245,158,11,0.5)]"
            />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              {editingChampion ? (
                <div className="flex items-center gap-1">
                  <input
                    id="champion-name-input"
                    type="text"
                   autoFocus
                    value={championNameInput}
                    onChange={(e) => setChampionNameInput(e.target.value)}
                   onBlur={handleSaveChampionName}
                   onKeyDown={(e) => {
                     if (e.key === 'Enter') handleSaveChampionName();
                     if (e.key === 'Escape') setEditingChampion(false);
                   }}
                    placeholder="输入擂主昵称"
                    aria-label="输入擂主昵称"
                    className="bg-slate-900 border border-amber-500/60 rounded px-2 py-0.5 text-sm font-bold text-amber-300 w-28 focus-visible:ring-2 focus-visible:ring-amber-400"
                  />
                  <button
                    type="button"
                   onMouseDown={(e) => e.preventDefault()}
                    onClick={handleSaveChampionName}
                    className="text-xs bg-amber-500 text-slate-950 font-bold px-1.5 py-0.5 rounded hover:bg-amber-400 transition-colors"
                  >
                    保存
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setChampionNameInput(championTeam.managerName);
                    setEditingChampion(true);
                  }}
                  title="点击修改昵称"
                  disabled={lineupLocked}
                  className="text-base font-black tracking-wide text-amber-300 hover:text-amber-200 flex items-center gap-1 group transition-colors"
                >
                  <span className="truncate max-w-[120px]">{championTeam.managerName}</span>
                  <span className="text-[10px] text-amber-500/60 group-hover:text-amber-400">✏️</span>
                </button>
              )}

              {/* 连胜徽章 */}
              <span className="px-2 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-rose-500 text-slate-950 text-xs font-black tracking-wider flex items-center gap-0.5 shadow-sm">
                <span>🔥</span> {championStreak} 连胜
              </span>

              {/* 人数与超巨计数 */}
              <div className="flex items-center gap-1.5 text-xs">
                <span className="bg-slate-900/80 px-2 py-0.5 rounded border border-slate-700/60 font-mono text-slate-300">
                  阵容: {champCount}/11
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-mono font-bold ${
                    champSuperOver
                      ? 'bg-rose-950/80 border-rose-500 text-rose-300 ring-1 ring-rose-500/60'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  }`}
                >
                  超巨: {champSuperstars}/{superstarLimit} {champSuperOver ? '超限' : ''}
                </span>
              </div>
            </div>

            {/* 擂主胜场换人状态与操作 */}
            <div className="mt-2 flex items-center gap-2 flex-wrap">
              <button
                type="button"
                disabled={lineupLocked}
                onClick={() => onOpenRoulette('CHAMPION', false)}
                className="px-2.5 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/50 text-amber-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                🎲 抽取词条选人
              </button>

              <div className="flex items-center gap-1.5 text-xs font-mono">
                <span
                  className={`px-2 py-0.5 rounded border font-semibold tracking-tight transition-colors ${
                    champCategoryRerolls < 0
                      ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/50 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                      : champCategoryRerolls === 0
                      ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  }`}
                  title="擂主分类重 Roll 剩余次数"
                >
                  分类重Roll: {champCategoryRerolls}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold tracking-tight transition-colors ${
                    champPlayerRerolls < 0
                      ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/50 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                      : champPlayerRerolls === 0
                      ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  }`}
                  title="擂主球员重 Roll 剩余次数"
                >
                  球员重Roll: {champPlayerRerolls}
                </span>
              </div>

              {championRedeemDraws > 0 && (
                <div className="flex items-center gap-1.5 bg-rose-500/10 border border-rose-500/40 px-2 py-0.5 rounded-lg">
                  <span className="text-[11px] text-rose-300 font-bold">
                    胜场换人({championRedeemDraws}次)
                  </span>
                  <button
                    type="button"
                    disabled={lineupLocked}
                    onClick={() => onOpenRoulette('CHAMPION', true)}
                    className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold shadow transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    换人抽取
                  </button>
                  <button
                    type="button"
                    onClick={() => void skipRedeemDraw()}
                    disabled={lineupLocked}
                    className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] transition-colors"
                  >
                    跳过
                  </button>
                </div>
              )}
            </div>

           {/* 擂主 11 格可视化集结进度条 */}
           <div className="mt-2.5 pt-2 border-t border-amber-500/20 flex items-center gap-2">
             <span className="text-[10px] font-mono text-amber-200/70 shrink-0">
               集结进度:
             </span>
             <div className="grid grid-cols-11 gap-1 flex-1">
               {Array.from({ length: 11 }).map((_, idx) => {
                 const p = championTeam.players.find((pl) => pl.slotIndex === idx);
                 const isFilled = Boolean(p);
                 const isSuper = Boolean(p?.isSuperstar);
                 return (
                   <div
                     key={idx}
                     title={p ? `#${idx + 1} ${p.canonicalName}${isSuper ? ' ★超级巨星' : ''}` : `#${idx + 1} 待入阵`}
                     className={`h-2 rounded-sm border transition-all duration-200 ${
                       isSuper
                         ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 border-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.8)] ring-1 ring-amber-300/80 animate-pulse'
                         : isFilled
                         ? 'bg-gradient-to-r from-rose-500 to-amber-500 border-rose-400 shadow-[0_0_5px_rgba(244,63,94,0.5)]'
                         : 'bg-slate-900/90 border-slate-800/80'
                     }`}
                   />
                 );
               })}
             </div>
             <span className="text-[10px] font-mono text-amber-300/90 font-bold shrink-0">
               {champCount}/11
             </span>
           </div>
          </div>
        </div>

        {/* 中央：欧冠电视转播记分牌 (Broadcast Scorebug) */}
        <div className="flex flex-col items-center justify-center px-4 py-2 rounded-xl bg-slate-900/80 border border-slate-700/60 shadow-xl backdrop-blur-md flex-shrink-0 min-w-[200px]">
          <div className="flex items-center gap-2 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] font-mono tracking-widest uppercase text-slate-400 font-bold">
              CHAMPIONS ARENA
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs font-black font-mono tracking-wider text-amber-400">CHAMP</span>
            <div className="text-lg font-black italic tracking-widest text-transparent bg-clip-text bg-gradient-to-r from-amber-400 via-rose-400 to-cyan-400 drop-shadow">
              VS
            </div>
            <span className="text-xs font-black font-mono tracking-wider text-cyan-400">CHALL</span>
          </div>
          <div className="text-[10px] tracking-wider font-mono px-2.5 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-slate-300 mt-1 flex items-center gap-1.5">
            <span className={`w-1.5 h-1.5 rounded-full ${status === 'STAGE2_PLAYING' ? 'bg-rose-500 animate-ping' : status === 'STAGE1_READY' ? 'bg-amber-400' : 'bg-emerald-400'}`} />
            <span>
              {status === 'DRAFTING' && '📝 选人组阵阶段'}
              {status === 'STAGE1_READY' && '⚡ 战术推演就绪'}
              {status === 'STAGE2_PLAYING' && '🔴 正赛实况进行中'}
              {status === 'FINISHED' && '🏆 比赛已完赛'}
            </span>
          </div>

          {(status === 'STAGE2_PLAYING' || status === 'FINISHED') && (
            <button
              type="button"
              onClick={onOpenCommentary}
              className="mt-2 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 text-xs font-black shadow-lg shadow-emerald-500/20 transition-transform hover:scale-105 active:scale-95 animate-pulse flex items-center gap-1.5"
            >
              <span>📺</span>
              <span>{status === 'STAGE2_PLAYING' ? '观战正赛实况' : '查看终场战报与评分'}</span>
            </button>
          )}
        </div>

        {/* 右侧：挑战者区（深蓝/青色主题） */}
        <div className="flex-1 w-full flex items-center gap-3 bg-gradient-to-l from-cyan-950/70 via-blue-950/40 to-slate-950/70 border border-cyan-500/40 rounded-xl p-3 shadow-inner">
          <div className="flex-1 min-w-0 text-right">
            <div className="flex items-center justify-end gap-2 flex-wrap">
              {/* 人数与超巨计数 */}
              <div className="flex items-center gap-1.5 text-xs">
                <span
                  className={`px-2 py-0.5 rounded border font-mono font-bold ${
                    challSuperOver
                      ? 'bg-rose-950/80 border-rose-500 text-rose-300 ring-1 ring-rose-500/60'
                      : 'bg-cyan-950/40 border-cyan-500/40 text-cyan-300'
                  }`}
                >
                  超巨: {challSuperstars}/{superstarLimit} {challSuperOver ? '超限' : ''}
                </span>
                <span className="bg-slate-900/80 px-2 py-0.5 rounded border border-slate-700/60 font-mono text-slate-300">
                  阵容: {challCount}/11
                </span>
              </div>

              {/* 挑战者昵称 */}
              {editingChallenger ? (
                <div className="flex items-center gap-1">
                  <input
                    id="challenger-name-input"
                    type="text"
                   autoFocus
                    value={challengerNameInput}
                    onChange={(e) => setChallengerNameInput(e.target.value)}
                   onBlur={handleSaveChallengerName}
                   onKeyDown={(e) => {
                     if (e.key === 'Enter') handleSaveChallengerName();
                     if (e.key === 'Escape') setEditingChallenger(false);
                   }}
                    placeholder="输入挑战者昵称"
                    aria-label="输入挑战者昵称"
                    className="bg-slate-900 border border-cyan-500/60 rounded px-2 py-0.5 text-sm font-bold text-cyan-300 w-28 focus-visible:ring-2 focus-visible:ring-cyan-400"
                  />
                  <button
                    type="button"
                   onMouseDown={(e) => e.preventDefault()}
                    onClick={handleSaveChallengerName}
                    className="text-xs bg-cyan-500 text-slate-950 font-bold px-1.5 py-0.5 rounded hover:bg-cyan-400 transition-colors"
                  >
                    保存
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setChallengerNameInput(challengerTeam.managerName);
                    setEditingChallenger(true);
                  }}
                  title="点击修改昵称"
                  disabled={lineupLocked}
                  className="text-base font-black tracking-wide text-cyan-300 hover:text-cyan-200 flex items-center gap-1 group transition-colors"
                >
                  <span className="text-[10px] text-cyan-500/60 group-hover:text-cyan-400">✏️</span>
                  <span className="truncate max-w-[120px]">{challengerTeam.managerName}</span>
                </button>
              )}

              <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-300 text-xs font-bold">
                挑战者
              </span>
            </div>

            {/* 挑战者选人操作 */}
            <div className="mt-2 flex items-center justify-end gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-mono">
                <span
                  className={`px-2 py-0.5 rounded border font-semibold tracking-tight transition-colors ${
                    challCategoryRerolls < 0
                      ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/50 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                      : challCategoryRerolls === 0
                      ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                      : 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                  }`}
                  title="挑战者分类重 Roll 剩余次数（小于0为透支）"
                >
                  分类重Roll: {challCategoryRerolls}
                </span>
                <span
                  className={`px-2 py-0.5 rounded border font-semibold tracking-tight transition-colors ${
                    challPlayerRerolls < 0
                      ? 'bg-rose-950/90 border-rose-500 text-rose-200 ring-1 ring-rose-500/50 shadow-[0_0_10px_rgba(244,63,94,0.35)]'
                      : challPlayerRerolls === 0
                      ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                      : 'bg-cyan-950/50 border-cyan-500/40 text-cyan-300'
                  }`}
                  title="挑战者球员重 Roll 剩余次数（小于0为透支）"
                >
                  球员重Roll: {challPlayerRerolls}
                </span>
              </div>
              <button
                type="button"
                disabled={lineupLocked}
                onClick={() => onOpenRoulette('CHALLENGER', false)}
                className="px-2.5 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/50 text-cyan-200 text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                🎲 抽取词条选人
              </button>
            </div>

           {/* 挑战者 11 格可视化集结进度条 */}
           <div className="mt-2.5 pt-2 border-t border-cyan-500/20 flex items-center justify-end gap-2">
             <span className="text-[10px] font-mono text-cyan-300/90 font-bold shrink-0">
               {challCount}/11
             </span>
             <div className="grid grid-cols-11 gap-1 flex-1">
               {Array.from({ length: 11 }).map((_, idx) => {
                 const p = challengerTeam.players.find((pl) => pl.slotIndex === idx);
                 const isFilled = Boolean(p);
                 const isSuper = Boolean(p?.isSuperstar);
                 return (
                   <div
                     key={idx}
                     title={p ? `#${idx + 1} ${p.canonicalName}${isSuper ? ' ★超级巨星' : ''}` : `#${idx + 1} 待入阵`}
                     className={`h-2 rounded-sm border transition-all duration-200 ${
                       isSuper
                         ? 'bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 border-amber-300 shadow-[0_0_8px_rgba(245,158,11,0.8)] ring-1 ring-amber-300/80 animate-pulse'
                         : isFilled
                         ? 'bg-gradient-to-r from-cyan-500 to-blue-500 border-cyan-400 shadow-[0_0_5px_rgba(6,182,212,0.5)]'
                         : 'bg-slate-900/90 border-slate-800/80'
                     }`}
                   />
                 );
               })}
             </div>
             <span className="text-[10px] font-mono text-cyan-200/70 shrink-0">
               :集结进度
             </span>
           </div>
          </div>

          <div className="w-14 h-14 rounded-xl bg-gradient-to-bl from-cyan-500/20 via-blue-500/20 to-cyan-900/40 flex items-center justify-center p-1.5 shadow-lg border border-cyan-400/50 flex-shrink-0">
            <img
              src="/illustrations/crest-challenger.svg"
              alt="挑战者战队队徽"
              width={48}
              height={48}
              loading="eager"
              className="w-full h-full object-contain drop-shadow-[0_0_8px_rgba(6,182,212,0.5)]"
            />
          </div>
        </div>
      </div>
      )}
    </header>
  );
};

