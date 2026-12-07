import React, { useState } from 'react';
import type { TeamConfiguration, TeamSide } from '../../shared/types';
import { ATTACK_TACTIC_OPTIONS, DEFENSE_TACTIC_OPTIONS } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';

interface TacticsSelectorProps {
  side: TeamSide;
  team: TeamConfiguration;
  disabled?: boolean;
  compact?: boolean;
  isDouyinMode?: boolean;
}

export const TacticsSelector: React.FC<TacticsSelectorProps> = ({
  side,
  team,
  disabled = false,
  compact = false,
  isDouyinMode = false,
}) => {
  const [tacticTab, setTacticTab] = useState<'ATTACK' | 'DEFENSE' | 'ALL'>('ATTACK');
  const updateTeamLayout = useMatchStore((s) => s.updateTeamLayout);
  const isChampion = side === 'CHAMPION';
  const accentColor = isChampion ? 'border-amber-500/50 text-amber-300' : 'border-cyan-500/50 text-cyan-300';
  const activeBg = isChampion ? 'bg-amber-500/20 border-amber-400 text-amber-200' : 'bg-cyan-500/20 border-cyan-400 text-cyan-200';

  const handleAttackSelect = (value: typeof team.attackTactic) => {
    if (disabled || team.attackTactic === value) return;
    void updateTeamLayout({ side, attackTactic: value });
  };

  const handleDefenseSelect = (value: typeof team.defenseTactic) => {
    if (disabled || team.defenseTactic === value) return;
    void updateTeamLayout({ side, defenseTactic: value });
  };

  return (
    <div className={`relative overflow-hidden bg-slate-900/95 border border-slate-700/80 shadow-2xl backdrop-blur-md ${compact ? 'rounded-xl p-2.5' : 'rounded-2xl p-4'}`}>
      {/* 战术板顶栏与战术图示 */}
      <div className="flex items-center justify-between mb-2 pb-2 border-b border-slate-800/80 gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399] shrink-0" />
          <div>
            <h3 className="text-sm font-black tracking-wider uppercase text-slate-100 flex items-center gap-2">
              战术策略推演板 · {team.managerName}
            </h3>
            <div className="text-[10px] font-mono text-slate-400 mt-0.5">
              主教练磁性战术面板 · 实时调控攻防机制
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-shrink-0">
          <span className={`text-xs px-2 py-0.5 rounded font-mono border ${accentColor} shadow-sm`}>
            {isChampion ? '擂主皇家红金阵营' : '挑战者电光青蓝阵营'}
          </span>
          <div className={`${compact ? 'w-10 h-7' : 'w-16 h-10 sm:w-20 sm:h-12'} flex-shrink-0`}>
            <img
              src="/illustrations/tactical-board.svg"
              alt="主教练磁性战术板"
              width={120}
              height={72}
              loading="lazy"
              className="w-full h-full object-contain filter drop-shadow"
            />
          </div>
        </div>
      </div>

      {/* 攻防战术页签切换条 (竖屏/compact模式下极大缩减纵向高度) */}
      <div className="flex items-center gap-1.5 mb-2.5 p-1 rounded-xl bg-slate-950/80 border border-slate-800">
        <button
          type="button"
          onClick={() => setTacticTab('ATTACK')}
          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 ${tacticTab === 'ATTACK' ? 'bg-gradient-to-r from-rose-600 to-amber-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
        >
          <span>⚔️ 进攻战术</span>
          <span className="text-[10px] font-mono text-amber-300 truncate max-w-[80px]">
            ({ATTACK_TACTIC_OPTIONS.find((o) => o.value === team.attackTactic)?.label || ''})
          </span>
        </button>
        <button
          type="button"
          onClick={() => setTacticTab('DEFENSE')}
          className={`flex-1 py-1 px-2 rounded-lg text-xs font-bold transition-colors flex items-center justify-center gap-1 ${tacticTab === 'DEFENSE' ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
        >
          <span>🛡️ 防守战术</span>
          <span className="text-[10px] font-mono text-cyan-300 truncate max-w-[80px]">
            ({DEFENSE_TACTIC_OPTIONS.find((o) => o.value === team.defenseTactic)?.label || ''})
          </span>
        </button>
        {!compact && (
          <button
            type="button"
            onClick={() => setTacticTab('ALL')}
            className={`py-1 px-2 rounded-lg text-xs font-bold transition-colors shrink-0 ${tacticTab === 'ALL' ? 'bg-slate-700 text-white shadow-sm' : 'text-slate-400 hover:text-slate-200'}`}
          >
            全部
          </button>
        )}
      </div>

      <div className="space-y-3">
        {/* 进攻战术 */}
        {(tacticTab === 'ATTACK' || tacticTab === 'ALL') && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-rose-400 flex items-center gap-1.5">
              <span>⚔️</span> 进攻核心战术思路
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              已激活：<span className="text-amber-300 font-bold">{ATTACK_TACTIC_OPTIONS.find((o) => o.value === team.attackTactic)?.label}</span>
            </span>
          </div>
          <div className={`grid ${compact ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 sm:grid-cols-3 gap-2'}`}>
            {ATTACK_TACTIC_OPTIONS.map((opt, idx) => {
              const active = team.attackTactic === opt.value;
              const tacticCode = `ATK-0${idx + 1}`;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleAttackSelect(opt.value)}
                  className={`text-left ${compact ? 'p-1.5 rounded-lg' : 'p-2.5 rounded-xl'} border text-xs transition-colors duration-150 relative focus-visible:ring-2 focus-visible:ring-amber-400 ${
                    active
                      ? activeBg + ' ring-1 ring-amber-400/40 shadow-lg'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                  } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-mono text-[9px] font-bold text-slate-400">
                      {tacticCode}
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full transition-colors ${
                        active
                          ? 'bg-emerald-400 shadow-[0_0_8px_#34d399] animate-pulse'
                          : 'bg-slate-600'
                      }`}
                      title={active ? '战术已生效' : '未激活'}
                    />
                  </div>
                  <div className={`font-bold tracking-tight ${compact ? 'text-[11px]' : 'text-[12px]'}`}>{opt.label}</div>
                  <div className={`text-[10px] text-slate-400 line-clamp-1 ${compact ? 'mt-0' : 'mt-0.5'} leading-snug`}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
        )}

        {/* 防守战术 */}
        {(tacticTab === 'DEFENSE' || tacticTab === 'ALL') && (
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-bold text-sky-400 flex items-center gap-1.5">
              <span>🛡️</span> 防守战术组织架构
            </span>
            <span className="text-[11px] text-slate-400 font-mono">
              已激活：<span className="text-cyan-300 font-bold">{DEFENSE_TACTIC_OPTIONS.find((o) => o.value === team.defenseTactic)?.label}</span>
            </span>
          </div>
          <div className={`grid ${compact ? 'grid-cols-3 gap-1.5' : 'grid-cols-2 sm:grid-cols-3 gap-2'}`}>
            {DEFENSE_TACTIC_OPTIONS.map((opt, idx) => {
              const active = team.defenseTactic === opt.value;
              const tacticCode = `DEF-0${idx + 1}`;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleDefenseSelect(opt.value)}
                  className={`text-left ${compact ? 'p-1.5 rounded-lg' : 'p-2.5 rounded-xl'} border text-xs transition-colors duration-150 relative focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                    active
                      ? activeBg + ' ring-1 ring-cyan-400/40 shadow-lg'
                      : 'bg-slate-950/60 border-slate-800/80 text-slate-300 hover:border-slate-700 hover:bg-slate-800/60'
                  } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="font-mono text-[9px] font-bold text-slate-400">
                      {tacticCode}
                    </span>
                    <span
                      className={`w-2 h-2 rounded-full transition-colors ${
                        active
                          ? 'bg-cyan-400 shadow-[0_0_8px_#22d3ee] animate-pulse'
                          : 'bg-slate-600'
                      }`}
                      title={active ? '战术已生效' : '未激活'}
                    />
                  </div>
                  <div className={`font-bold tracking-tight ${compact ? 'text-[11px]' : 'text-[12px]'}`}>{opt.label}</div>
                  <div className={`text-[10px] text-slate-400 line-clamp-1 ${compact ? 'mt-0' : 'mt-0.5'} leading-snug`}>{opt.desc}</div>
                </button>
              );
            })}
          </div>
        </div>
        )}
      </div>
    </div>
  );
};

