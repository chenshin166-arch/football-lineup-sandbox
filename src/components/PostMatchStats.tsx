import React, { useState, useMemo, useId, KeyboardEvent } from 'react';
import type { PublicMatchFinalReport, MatchTeamStatistics } from '../../shared/types';
import { Trophy, Award, BarChart3, Info } from 'lucide-react';

export interface PostMatchStatsProps {
  championName: string;
  challengerName: string;
  report: PublicMatchFinalReport;
  compact?: boolean;
}

type PeriodKey = 'fullTime' | 'firstHalf' | 'secondHalf' | 'extraTime';

interface StatMetric {
  key: string;
  label: string;
  format: (stats?: MatchTeamStatistics) => string;
  rawValue: (stats?: MatchTeamStatistics) => number;
  isVisible?: (champ?: MatchTeamStatistics, chall?: MatchTeamStatistics) => boolean;
}

const STAT_METRICS: StatMetric[] = [
  {
    key: 'possession',
    label: '控球率',
    format: (s) => (s?.possession !== undefined ? `${s.possession}%` : '-'),
    rawValue: (s) => s?.possession ?? 0,
    isVisible: (champ, chall) => champ?.possession !== undefined || chall?.possession !== undefined,
  },
  {
    key: 'attacks',
    label: '进攻回合',
    format: (s) => (s?.attacks !== undefined ? String(s.attacks) : '-'),
    rawValue: (s) => s?.attacks ?? 0,
    isVisible: (champ, chall) => champ?.attacks !== undefined || chall?.attacks !== undefined,
  },
  {
    key: 'expectedGoals',
    label: '预期进球 (xG)',
    format: (s) => (s?.expectedGoals ?? 0).toFixed(2),
    rawValue: (s) => s?.expectedGoals ?? 0,
  },
  {
    key: 'goals',
    label: '进球',
    format: (s) => String(s?.goals ?? 0),
    rawValue: (s) => s?.goals ?? 0,
  },
  {
    key: 'shots',
    label: '射门',
    format: (s) => String(s?.shots ?? 0),
    rawValue: (s) => s?.shots ?? 0,
  },
  {
    key: 'shotsOnTarget',
    label: '射正',
    format: (s) => String(s?.shotsOnTarget ?? 0),
    rawValue: (s) => s?.shotsOnTarget ?? 0,
  },
  {
    key: 'shotAccuracy',
    label: '射正率',
    format: (s) => {
      const shots = s?.shots ?? 0;
      if (shots <= 0) return '0%';
      return `${Math.round(((s?.shotsOnTarget ?? 0) / shots) * 100)}%`;
    },
    rawValue: (s) => {
      const shots = s?.shots ?? 0;
      if (shots <= 0) return 0;
      return Math.round(((s?.shotsOnTarget ?? 0) / shots) * 100);
    },
  },
  {
    key: 'shotsOffTarget',
    label: '射偏',
    format: (s) => String(s?.shotsOffTarget ?? 0),
    rawValue: (s) => s?.shotsOffTarget ?? 0,
  },
  {
    key: 'blockedShots',
    label: '射门被封堵',
    format: (s) => String(s?.blockedShots ?? 0),
    rawValue: (s) => s?.blockedShots ?? 0,
  },
  {
    key: 'saves',
    label: '门将扑救',
    format: (s) => String(s?.saves ?? 0),
    rawValue: (s) => s?.saves ?? 0,
  },
  {
    key: 'successfulDribbles',
    label: '成功过人',
    format: (s) => (s?.successfulDribbles !== undefined ? String(s.successfulDribbles) : '-'),
    rawValue: (s) => s?.successfulDribbles ?? 0,
    isVisible: (champ, chall) => champ?.successfulDribbles !== undefined || chall?.successfulDribbles !== undefined,
  },
  {
    key: 'slidingTacklesAndInterceptions',
    label: '抢断/飞铲',
    format: (s) => (s?.slidingTacklesAndInterceptions !== undefined ? String(s.slidingTacklesAndInterceptions) : '-'),
    rawValue: (s) => s?.slidingTacklesAndInterceptions ?? 0,
    isVisible: (champ, chall) => champ?.slidingTacklesAndInterceptions !== undefined || chall?.slidingTacklesAndInterceptions !== undefined,
  },
  {
    key: 'oneTouchPassChains',
    label: '一脚出球配合',
    format: (s) => (s?.oneTouchPassChains !== undefined ? String(s.oneTouchPassChains) : '-'),
    rawValue: (s) => s?.oneTouchPassChains ?? 0,
    isVisible: (champ, chall) => champ?.oneTouchPassChains !== undefined || chall?.oneTouchPassChains !== undefined,
  },
];

export const PostMatchStats: React.FC<PostMatchStatsProps> = ({
  championName,
  challengerName,
  report,
  compact = false,
}) => {
  const baseId = useId();
  const [activePeriod, setActivePeriod] = useState<PeriodKey>('fullTime');

  const stats = report?.statistics;
  const hasStats = Boolean(stats && stats.fullTime);

  const tabs = useMemo(() => {
    if (!stats) return [];
    const list: { key: PeriodKey; label: string }[] = [
      { key: 'fullTime', label: '全场' },
      { key: 'firstHalf', label: '上半场' },
      { key: 'secondHalf', label: '下半场' },
    ];
    if (stats.extraTime) {
      list.push({ key: 'extraTime', label: '加时赛' });
    }
    return list;
  }, [stats]);

  const currentPeriodStats = useMemo(() => {
    if (!stats) return null;
    if (activePeriod === 'extraTime') return stats.extraTime ?? stats.fullTime;
    if (activePeriod === 'firstHalf') return stats.firstHalf;
    if (activePeriod === 'secondHalf') return stats.secondHalf;
    return stats.fullTime;
  }, [stats, activePeriod]);

  const visibleMetrics = useMemo(() => {
    const champ = currentPeriodStats?.champion;
    const chall = currentPeriodStats?.challenger;
    return STAT_METRICS.filter((m) => !m.isVisible || m.isVisible(champ, chall));
  }, [currentPeriodStats]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!tabs.length) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      nextIdx = (index + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      nextIdx = (index - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      setActivePeriod(tabs[nextIdx].key);
      const targetBtn = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIdx];
      targetBtn?.focus();
    }
  };

  const score = report?.extraTimeScore ?? report?.regularTimeScore ?? { champion: 0, challenger: 0 };
  const isExtraTime = Boolean(report?.extraTimeScore);
  const penaltyScore = report?.penaltyScore;
  const isChampWinner = report?.winner === 'CHAMPION';
  const winnerName = isChampWinner ? championName : challengerName;
  const winnerLabel = isChampWinner ? '擂主卫冕保擂' : '挑战者攻擂突围';

  return (
    <div className={`w-full max-w-full text-slate-100 ${compact ? 'p-2 sm:p-3 space-y-3' : 'p-3 sm:p-5 space-y-4'}`}>
      {/* 顶部比分与胜负大看板 */}
      <div className="rounded-2xl bg-slate-950/90 border border-slate-800 p-3 sm:p-4 shadow-xl space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <div className="text-center min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-rose-400 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-500/30 inline-block mb-1">
              擂主
            </span>
            <div className="font-bold text-xs sm:text-sm text-white break-words line-clamp-2" title={championName}>
              {championName}
            </div>
          </div>
          <div className="flex flex-col items-center justify-center text-center">
            <div className="whitespace-nowrap px-3 py-1 rounded-xl bg-black/80 border border-amber-500/40 font-mono text-2xl sm:text-4xl font-black text-white tracking-widest tabular-nums shadow-[0_0_15px_rgba(245,158,11,0.25)]">
              {score.champion} : {score.challenger}
            </div>
            {isExtraTime && (
              <span className="mt-1 text-[10px] font-semibold text-amber-300 bg-amber-950/60 border border-amber-500/30 px-1.5 py-0.2 rounded">
                加时完赛 (AET)
              </span>
            )}
            {penaltyScore && (
              <span className="mt-1 text-[10px] font-bold text-cyan-300 bg-cyan-950/60 border border-cyan-500/30 px-1.5 py-0.2 rounded">
                点球大战 (PEN) {penaltyScore.champion} - {penaltyScore.challenger}
              </span>
            )}
          </div>
          <div className="text-center min-w-0">
            <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-cyan-400 bg-cyan-950/60 px-2 py-0.5 rounded border border-cyan-500/30 inline-block mb-1">
              挑战者
            </span>
            <div className="font-bold text-xs sm:text-sm text-white break-words line-clamp-2" title={challengerName}>
              {challengerName}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-1.5 pt-2 border-t border-slate-800/80 text-xs w-full min-w-0">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-200 font-semibold max-w-full min-w-0">
            <Trophy className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="shrink-0">胜方：</span>
            <span className={`truncate ${isChampWinner ? 'text-amber-300 font-bold' : 'text-cyan-300 font-bold'}`}>
              {winnerName} ({winnerLabel})
            </span>
          </div>
          {report.mvpPlayerName && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-400/40 text-amber-200 font-semibold max-w-full min-w-0">
              <Award className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span className="shrink-0">全场 MVP：</span>
              <span className="text-white font-black truncate">{report.mvpPlayerName}</span>
            </div>
          )}
        </div>
      </div>
      {/* 下方技术统计卡片或空态 */}
      {hasStats ? (
        <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-3.5 sm:p-5 shadow-lg space-y-4">
          {/* 标题栏与来源标记 */}
          <div className="flex items-center justify-between pb-2 border-b border-slate-800/80">
            <div className="flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-amber-400 shrink-0" />
              <h3 className="text-sm sm:text-base font-bold text-white tracking-wide">技术统计</h3>
            </div>
            <span className="text-[10px] font-medium text-slate-400 bg-slate-900 border border-slate-700/60 px-2 py-0.5 rounded-full">
              {stats?.source === 'MANUAL' ? '比分调整后重建记录' : '比赛事件统计'}
            </span>
          </div>

          {/* 时段切换 Tabs (含键盘无障碍导航与 44px 触控目标) */}
          <div
            role="tablist"
            aria-label="比赛时段技术统计切换"
            className={`grid w-full gap-1 p-1 bg-slate-900/90 rounded-xl border border-slate-800 ${
              tabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'
            }`}
          >
            {tabs.map((tab, idx) => {
              const isSelected = activePeriod === tab.key;
              return (
                <button
                  key={tab.key}
                  role="tab"
                  id={`${baseId}-tab-${tab.key}`}
                  aria-selected={isSelected}
                  aria-controls={`${baseId}-tabpanel-${tab.key}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActivePeriod(tab.key)}
                  onKeyDown={(e) => handleTabKeyDown(e, idx)}
                  className={`w-full min-w-0 min-h-[44px] px-1 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors flex items-center justify-center focus-visible:ring-2 focus-visible:ring-amber-400 focus-visible:outline-none ${
                    isSelected
                      ? 'bg-slate-800 text-amber-300 border border-amber-400/50 shadow-sm'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* 指标对比列表 */}
          <div
            role="tabpanel"
            id={`${baseId}-tabpanel-${activePeriod}`}
            aria-labelledby={`${baseId}-tab-${activePeriod}`}
            tabIndex={0}
            className="space-y-3.5 pt-1 focus:outline-none"
          >
            {visibleMetrics.map((metric) => {
              const champStat = currentPeriodStats?.champion;
              const challStat = currentPeriodStats?.challenger;
              const champVal = metric.rawValue(champStat);
              const challVal = metric.rawValue(challStat);
              const champStr = metric.format(champStat);
              const challStr = metric.format(challStat);

              const maxVal = Math.max(champVal, challVal);
              const champPercent = maxVal > 0 ? Math.min(100, Math.max(0, (champVal / maxVal) * 100)) : 0;
              const challPercent = maxVal > 0 ? Math.min(100, Math.max(0, (challVal / maxVal) * 100)) : 0;

              const champHigher = champVal > challVal;
              const challHigher = challVal > champVal;

              return (
                <div key={metric.key} className="space-y-1">
                  <div className="flex items-center justify-between text-xs sm:text-sm">
                    <span
                      className={`w-14 sm:w-16 text-left font-mono tabular-nums transition-colors ${
                        champHigher ? 'font-black text-amber-300 text-sm sm:text-base' : 'font-semibold text-slate-200'
                      }`}
                    >
                      {champStr}
                    </span>
                    <span className="flex-1 text-center font-medium text-slate-300 px-2 truncate">
                      {metric.label}
                    </span>
                    <span
                      className={`w-14 sm:w-16 text-right font-mono tabular-nums transition-colors ${
                        challHigher ? 'font-black text-cyan-300 text-sm sm:text-base' : 'font-semibold text-slate-200'
                      }`}
                    >
                      {challStr}
                    </span>
                  </div>

                  {/* 对称对比条：中间为基准向两侧展开，0对0安全不除零 */}
                  <div className="flex items-center gap-1.5 w-full">
                    <div className="flex-1 h-2 sm:h-2.5 bg-slate-900 rounded-l-full overflow-hidden flex justify-end border border-slate-800/80 p-0.5">
                      <div
                        className="h-full rounded-l-full bg-gradient-to-l from-rose-500 to-amber-500 transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${champPercent}%` }}
                      />
                    </div>
                    <div className="w-1 h-2.5 bg-slate-700/50 rounded-full shrink-0" aria-hidden="true" />
                    <div className="flex-1 h-2 sm:h-2.5 bg-slate-900 rounded-r-full overflow-hidden flex justify-start border border-slate-800/80 p-0.5">
                      <div
                        className="h-full rounded-r-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-300 motion-reduce:transition-none"
                        style={{ width: `${challPercent}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* 底部说明文案 */}
          <div className="pt-2 border-t border-slate-800/60 flex items-start gap-1.5 text-[11px] text-slate-400">
            <Info className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              全场统计包含常规时间与加时赛；点球大战单列，不计入射门与扑救等技术统计指标。
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-slate-950/80 border border-slate-800 p-6 text-center space-y-2.5 shadow-lg">
          <BarChart3 className="w-8 h-8 text-slate-600 mx-auto" />
          <div className="text-sm font-bold text-slate-300">暂无本场详细分项统计数据</div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
            此存档未保存比赛事件，无法提供分项统计。双方最终比分与 MVP 已完整归档。
          </p>
        </div>
      )}
    </div>
  );
};

export default PostMatchStats;
