import React, { useState, useMemo } from 'react';
import {
  DndContext,
  useDraggable,
  useDroppable,
  type DragStartEvent,
  type DragEndEvent,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { motion } from 'framer-motion';
import type { PitchGridId, PitchGridMeta, SquadPlayer, TeamConfiguration, TeamSide, PositionProficiencyInfo } from '../../shared/types';
import { PITCH_GRIDS, PITCH_GRID_MAP, evaluatePositionProficiency } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { FifaPlayerAvatar } from './FifaPlayerAvatar';

const FORMATION_PRESETS: Record<string, { label: string; grids: PitchGridId[] }> = {
  '4-3-3': {
    label: '4-3-3',
    grids: ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R3_C2', 'R2_C1', 'R2_C3', 'R0_C0', 'R0_C2', 'R0_C4'],
  },
  '4-2-3-1': {
    label: '4-2-3-1',
    grids: ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R3_C1', 'R3_C3', 'R1_C0', 'R1_C2', 'R1_C4', 'R0_C2'],
  },
  '4-4-2': {
    label: '4-4-2',
    grids: ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R2_C0', 'R2_C1', 'R2_C3', 'R2_C4', 'R0_C1', 'R0_C3'],
  },
  '3-5-2': {
    label: '3-5-2',
    grids: ['GK', 'R4_C1', 'R4_C2', 'R4_C3', 'R3_C0', 'R3_C2', 'R2_C1', 'R2_C3', 'R3_C4', 'R0_C1', 'R0_C3'],
  },
  '4-3-1-2': {
    label: '4-3-1-2',
    grids: ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R2_C1', 'R2_C2', 'R2_C3', 'R1_C2', 'R0_C1', 'R0_C3'],
  },
  '5-3-2': {
    label: '5-3-2',
    grids: ['GK', 'R4_C0', 'R4_C1', 'R4_C2', 'R4_C3', 'R4_C4', 'R3_C2', 'R2_C1', 'R2_C3', 'R0_C1', 'R0_C3'],
  },
};

function solveOptimalFormationMatching(players: SquadPlayer[], targetGrids: PitchGridId[]): Map<number, PitchGridId> {
  const remainingGrids = new Set(targetGrids);
  const assignedMap = new Map<number, PitchGridId>();

  const dedicatedGk = players.find((p) => p.primaryPosition?.trim().toUpperCase() === 'GK');
  const labelGk = players.find((p) => {
    const lbl = p.positionLabel?.trim().toUpperCase();
    const pri = p.primaryPosition?.trim().toUpperCase();
    return lbl === 'GK' && (!pri || pri === 'GK');
  });
  const fallbackGk = players.find((p) => p.attackGridId === 'GK' || p.defenseGridId === 'GK');
  const gkPlayer = dedicatedGk || labelGk || fallbackGk;
  if (gkPlayer && remainingGrids.has('GK')) {
    assignedMap.set(gkPlayer.slotIndex, 'GK');
    remainingGrids.delete('GK');
  }

  const remainingPlayers = players.filter((p) => !assignedMap.has(p.slotIndex));
  const availableGridList = targetGrids.filter((g) => remainingGrids.has(g));
  const N = remainingPlayers.length;
  const M = availableGridList.length;
  if (N === 0 || M === 0) return assignedMap;

  const playerNaturalCounts = new Map<number, number>();
  const playerFamiliarCounts = new Map<number, number>();
  for (const p of remainingPlayers) {
    const pPos = (p.primaryPosition || p.positionLabel || '').trim().toUpperCase();
    let nat = 0, fam = 0;
    for (const g of availableGridList) {
      const prof = evaluatePositionProficiency(pPos, g);
      if (prof.level === 'NATURAL') nat++;
      else if (prof.level === 'FAMILIAR') fam++;
    }
    playerNaturalCounts.set(p.slotIndex, nat);
    playerFamiliarCounts.set(p.slotIndex, fam);
  }

  const idealGridMap = new Map<string, PitchGridMeta | undefined>();
  for (const p of remainingPlayers) {
    const pPos = (p.primaryPosition || p.positionLabel || '').trim().toUpperCase();
    if (!idealGridMap.has(pPos)) {
      idealGridMap.set(pPos, PITCH_GRIDS.find((g) => g.code === pPos) || PITCH_GRIDS.find((g) => evaluatePositionProficiency(pPos, g.id).score === 100));
    }
  }

  const scoreMatrix: number[][] = remainingPlayers.map((p) => {
    const pPos = (p.primaryPosition || p.positionLabel || '').trim().toUpperCase();
    const natCount = playerNaturalCounts.get(p.slotIndex) || 0;
    const famCount = playerFamiliarCounts.get(p.slotIndex) || 0;
    const ideal = idealGridMap.get(pPos);
    return availableGridList.map((gridId) => {
      const meta = PITCH_GRID_MAP[gridId];
      const prof = evaluatePositionProficiency(pPos, gridId);
      let s = prof.score;
      if (meta && pPos === meta.code) s += 2.0;
      if (prof.level === 'NATURAL') s += Math.max(0, 5 - natCount) * 0.5;
      else if (prof.level === 'FAMILIAR') s += Math.max(0, 3 - famCount) * 0.2;
      if (ideal && meta) {
        const dist = Math.abs(ideal.row - meta.row) * 1.2 + Math.abs(ideal.col - meta.col);
        s += Math.max(0, 6 - dist) * 0.1;
      }
      return s;
    });
  });

  const effM = Math.max(N, M);
  const totalMasks = 1 << effM;
  const dp = new Float64Array(totalMasks).fill(-1e9);
  const parentGrid = new Int8Array(totalMasks).fill(-1);
  const parentMask = new Int32Array(totalMasks).fill(-1);
  dp[0] = 0;

  const masksByCount: number[][] = Array.from({ length: N + 1 }, () => []);
  for (let mask = 0; mask < totalMasks; mask++) {
    let cnt = 0;
    for (let b = 0; b < effM; b++) if ((mask & (1 << b)) !== 0) cnt++;
    if (cnt <= N) masksByCount[cnt].push(mask);
  }

  for (let pIdx = 0; pIdx < N; pIdx++) {
    for (const mask of masksByCount[pIdx]) {
      const curScore = dp[mask];
      if (curScore < -1e8) continue;
      for (let gIdx = 0; gIdx < effM; gIdx++) {
        if ((mask & (1 << gIdx)) === 0) {
          const nextMask = mask | (1 << gIdx);
          const nextScore = curScore + (gIdx < M ? scoreMatrix[pIdx][gIdx] : 0);
          if (nextScore > dp[nextMask]) {
            dp[nextMask] = nextScore;
            parentGrid[nextMask] = gIdx;
            parentMask[nextMask] = mask;
          }
        }
      }
    }
  }

  let bestScore = -1e9, bestMask = -1;
  for (const mask of masksByCount[N]) {
    if (dp[mask] > bestScore) {
      bestScore = dp[mask];
      bestMask = mask;
    }
  }

  let cur = bestMask;
  for (let pIdx = N - 1; pIdx >= 0; pIdx--) {
    const gIdx = parentGrid[cur];
    if (gIdx >= 0 && gIdx < M) {
      assignedMap.set(remainingPlayers[pIdx].slotIndex, availableGridList[gIdx]);
      remainingGrids.delete(availableGridList[gIdx]);
    }
    cur = parentMask[cur];
  }

  if (assignedMap.size < players.length && remainingGrids.size > 0) {
    const leftoverGrids = Array.from(remainingGrids);
    let gIdx = 0;
    for (const p of players) {
      if (!assignedMap.has(p.slotIndex) && gIdx < leftoverGrids.length) {
        assignedMap.set(p.slotIndex, leftoverGrids[gIdx++]);
      }
    }
  }
  return assignedMap;
}

interface PitchSandboxProps {
  side: TeamSide;
  team: TeamConfiguration;
  compact?: boolean;
  isDouyinMode?: boolean;
  onOpenRoulette?: (side: TeamSide) => void;
  onPlayerClick?: (player: SquadPlayer) => void;
}

export const PitchSandbox: React.FC<PitchSandboxProps> = ({
  side,
  team,
  compact = false,
  isDouyinMode = false,
  onOpenRoulette,
  onPlayerClick,
}) => {
  const [formationMode, setFormationMode] = useState<'attack' | 'defense'>('attack');
  const [activeDragPlayer, setActiveDragPlayer] = useState<SquadPlayer | null>(null);
  const updateTeamLayout = useMatchStore((s) => s.updateTeamLayout);

  const isChampion = side === 'CHAMPION';
  const accentBorder = isChampion ? 'border-amber-500/40' : 'border-cyan-500/40';

  // 避免点击触发误判拖拽，设置 5px activationConstraint
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const player = event.active.data.current?.player as SquadPlayer | undefined;
    setActiveDragPlayer(player || null);
  };

  const handleDragCancel = () => {
    setActiveDragPlayer(null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDragPlayer(null);
    const { active, over } = event;
    if (!over) return;
    const targetGridId = over.id as PitchGridId;
    const activePlayer = active.data.current?.player as SquadPlayer | undefined;
    if (!activePlayer) return;

    const currentGridId =
      formationMode === 'attack' ? activePlayer.attackGridId : activePlayer.defenseGridId;
    if (currentGridId === targetGridId) return;

    const occupant = team.players.find((p) =>
      formationMode === 'attack'
        ? p.attackGridId === targetGridId
        : p.defenseGridId === targetGridId
    );

    const targetMeta = PITCH_GRID_MAP[targetGridId];
    const newPlayers = team.players.map((p) => {
      if (p.slotIndex === activePlayer.slotIndex) {
        return {
          ...p,
          attackGridId: formationMode === 'attack' ? targetGridId : p.attackGridId,
          defenseGridId: formationMode === 'defense' ? targetGridId : p.defenseGridId,
          positionLabel: formationMode === 'attack' ? targetMeta.code : p.positionLabel,
        };
      }
      if (occupant && p.slotIndex === occupant.slotIndex) {
        const sourceMeta = PITCH_GRID_MAP[currentGridId];
        return {
          ...p,
          attackGridId: formationMode === 'attack' ? currentGridId : p.attackGridId,
          defenseGridId: formationMode === 'defense' ? currentGridId : p.defenseGridId,
          positionLabel: formationMode === 'attack' ? sourceMeta.code : p.positionLabel,
        };
      }
      return p;
    });

    void updateTeamLayout({ side, players: newPlayers });
  };

  const gridPlayerMap = useMemo(() => {
    const map = new Map<PitchGridId, SquadPlayer>();
    for (const p of team.players) {
      const gId = formationMode === 'attack' ? p.attackGridId : p.defenseGridId;
      map.set(gId, p);
    }
    return map;
  }, [team.players, formationMode]);

  const handleApplyPreset = (presetKey: string) => {
    const preset = FORMATION_PRESETS[presetKey];
    if (!preset || team.players.length === 0) return;

    const assignedMap = solveOptimalFormationMatching(team.players, preset.grids);

    const newPlayers = team.players.map((p) => {
      const targetGrid = assignedMap.get(p.slotIndex);
      if (!targetGrid) return p;
      const meta = PITCH_GRID_MAP[targetGrid];
      return {
        ...p,
        attackGridId: formationMode === 'attack' ? targetGrid : p.attackGridId,
        defenseGridId: formationMode === 'defense' ? targetGrid : p.defenseGridId,
        positionLabel: formationMode === 'attack' ? meta.code : p.positionLabel,
      };
    });

    void updateTeamLayout({ side, players: newPlayers });
  };

  const handleSyncFormation = () => {
    if (team.players.length === 0) return;
    const newPlayers = team.players.map((p) => {
      if (formationMode === 'attack') {
        return {
          ...p,
          defenseGridId: p.attackGridId,
        };
      } else {
        const meta = PITCH_GRID_MAP[p.defenseGridId];
        return {
          ...p,
          attackGridId: p.defenseGridId,
          positionLabel: meta.code,
        };
      }
    });
    void updateTeamLayout({ side, players: newPlayers });
  };

  const handleEmptyCellClick = () => {
    if (team.players.length < 11) {
      onOpenRoulette?.(side);
    }
  };

  const rows = [0, 1, 2, 3, 4];

  // 阵型线条人数实时统计（后卫 - 中场 - 前锋）
  const activeGridIds = team.players.map((p) =>
    formationMode === 'attack' ? p.attackGridId : p.defenseGridId
  );
  const defendersCount = activeGridIds.filter((id) => id.startsWith('R4_')).length;
  const midfieldersCount = activeGridIds.filter((id) => id.startsWith('R3_') || id.startsWith('R2_')).length;
  const forwardsCount = activeGridIds.filter((id) => id.startsWith('R1_') || id.startsWith('R0_')).length;

  // 全队位置契合度实时指标
  const teamFitMetrics = useMemo(() => {
    if (team.players.length === 0) {
      return { avgScore: 100, outCount: 0, unfamiliarCount: 0, total: 0 };
    }
    let totalScore = 0;
    let outCount = 0;
    let unfamiliarCount = 0;

    for (const p of team.players) {
      const gId = formationMode === 'attack' ? p.attackGridId : p.defenseGridId;
      const prof = evaluatePositionProficiency(p.primaryPosition || p.positionLabel, gId);
      totalScore += prof.score;
      if (prof.level === 'OUT_OF_POSITION') {
        outCount++;
      } else if (prof.level === 'UNFAMILIAR') {
        unfamiliarCount++;
      }
    }

    const avgScore = Math.round(totalScore / team.players.length);
    return { avgScore, outCount, unfamiliarCount, total: team.players.length };
  }, [team.players, formationMode]);

  return (
    <div className={`bg-slate-950/90 border ${accentBorder} ${compact ? 'rounded-xl p-2.5' : 'rounded-2xl p-3.5'} shadow-2xl backdrop-blur-md flex flex-col`}>
      {/* 顶部控制栏 */}
      <div className={`flex items-center justify-between ${compact ? 'mb-2 pb-1.5' : 'mb-3 pb-2.5'} border-b border-slate-800/80 gap-1.5 flex-wrap`}>
        <div className="flex items-center gap-1.5 bg-slate-900/90 p-0.5 rounded-lg border border-slate-800">
          <button
            type="button"
            onClick={() => setFormationMode('attack')}
            className={`px-3 py-1 rounded text-xs font-bold transition-colors flex items-center gap-1.5 ${
              formationMode === 'attack'
                ? 'bg-gradient-to-r from-rose-600 to-amber-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <span>⚔️</span> 进攻阵型
          </button>
          <button
            type="button"
            onClick={() => setFormationMode('defense')}
            className={`px-3 py-1 rounded text-xs font-bold transition-colors flex items-center gap-1.5 ${
              formationMode === 'defense'
                ? 'bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-md'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            <span>🛡️</span> 防守阵型
          </button>
        </div>

        {/* 实时阵型统计线条与全队位置契合度 */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-[11px] font-mono text-slate-300">
            <span className="text-emerald-400 font-bold">{defendersCount}-{midfieldersCount}-{forwardsCount}</span>
            <span className="text-slate-500">|</span>
            <span className="text-slate-400">后卫 {defendersCount} · 中场 {midfieldersCount} · 前锋 {forwardsCount}</span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-800 text-[11px] font-mono">
            <span className="text-slate-400">全队契合度:</span>
            <span
              className={`font-black ${
                teamFitMetrics.avgScore >= 90
                  ? 'text-emerald-400'
                  : teamFitMetrics.avgScore >= 75
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            >
              {teamFitMetrics.avgScore}%
            </span>
            {(teamFitMetrics.outCount > 0 || teamFitMetrics.unfamiliarCount > 0) && (
              <div className="flex items-center gap-1 ml-1">
                {teamFitMetrics.outCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-rose-500/20 text-rose-300 border border-rose-500/50 text-[10px] font-bold animate-pulse">
                    {teamFitMetrics.outCount} 错位
                  </span>
                )}
                {teamFitMetrics.unfamiliarCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-orange-500/20 text-orange-300 border border-orange-500/50 text-[10px] font-bold">
                    {teamFitMetrics.unfamiliarCount} 客串
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenRoulette && (
            <button
              type="button"
              onClick={() => onOpenRoulette(side)}
              className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/50 text-emerald-300 text-xs font-bold transition-colors flex items-center gap-1 shadow-sm"
            >
              <span>+</span> 录入球员
            </button>
          )}
        </div>
      </div>

     {/* 经典阵型快捷预设栏 & 同步攻防站位 */}
     <div className="flex items-center justify-between mb-2 px-2 py-1 rounded-xl bg-slate-900/80 border border-slate-800 text-xs gap-1.5 overflow-hidden">
       <div className="flex items-center gap-1 overflow-x-auto scrollbar-none py-0.5 flex-nowrap shrink min-w-0">
         <span className="text-[10px] sm:text-[11px] font-mono text-slate-400 mr-0.5 flex items-center gap-0.5 shrink-0">
           <span>📋</span>
           <span className={compact ? 'hidden sm:inline' : ''}>阵型:</span>
         </span>
         {Object.keys(FORMATION_PRESETS).map((fKey) => (
           <button
             key={fKey}
             type="button"
             onClick={() => handleApplyPreset(fKey)}
             className="shrink-0 px-1.5 sm:px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-slate-700 text-[10px] sm:text-[11px] font-mono font-bold transition-colors active:scale-95"
             title={`一键应用 ${fKey} 阵型排布`}
           >
             {fKey}
           </button>
         ))}
       </div>

       <button
         type="button"
         onClick={handleSyncFormation}
         className="shrink-0 px-2 py-0.5 rounded bg-emerald-950/60 hover:bg-emerald-900/80 border border-emerald-500/40 text-emerald-300 text-[10px] sm:text-[11px] font-bold transition-colors flex items-center gap-1 shadow-sm active:scale-95"
         title={
           formationMode === 'attack'
             ? '将当前进攻站位一键同步覆盖至防守站位'
             : '将当前防守站位一键同步覆盖至进攻站位'
         }
       >
         <span>⇄</span>
         <span>{formationMode === 'attack' ? '同步防守' : '同步进攻'}</span>
       </button>
     </div>

      {/* 绿茵球场沙盘 */}
      <DndContext sensors={sensors} onDragStart={handleDragStart} onDragCancel={handleDragCancel} onDragEnd={handleDragEnd}>
        <div className="relative rounded-xl overflow-hidden border-2 border-emerald-500/40 pitch-turf-stripes shadow-inner select-none">
          {/* 完整球场白线（边线、中线、中圈、中点、上下禁区、小禁区、点球点、禁区弧、四角球弧） */}
          <div className="absolute inset-2 border-2 border-white/25 rounded pointer-events-none" />
          <div className="absolute top-1/2 left-2 right-2 border-t-2 border-white/25 pointer-events-none" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-28 h-28 border-2 border-white/25 rounded-full pointer-events-none" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-2 bg-white/40 rounded-full pointer-events-none" />
          {/* 上半场禁区体系 */}
          <div className="absolute top-2 left-1/2 -translate-x-1/2 w-56 h-20 border-b-2 border-x-2 border-white/25 rounded-b pointer-events-none" />
          <div className="absolute top-2 left-1/2 -translate-x-1/2 w-28 h-9 border-b-2 border-x-2 border-white/25 rounded-b pointer-events-none" />
          <div className="absolute top-14 left-1/2 -translate-x-1/2 w-2 h-2 bg-white/40 rounded-full pointer-events-none" />
          <div className="absolute top-20 left-1/2 -translate-x-1/2 w-20 h-10 border-b-2 border-white/25 rounded-b-full pointer-events-none" />
          {/* 下半场禁区体系 */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-56 h-20 border-t-2 border-x-2 border-white/25 rounded-t pointer-events-none" />
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-28 h-9 border-t-2 border-x-2 border-white/25 rounded-t pointer-events-none" />
          <div className="absolute bottom-14 left-1/2 -translate-x-1/2 w-2 h-2 bg-white/40 rounded-full pointer-events-none" />
          <div className="absolute bottom-20 left-1/2 -translate-x-1/2 w-20 h-10 border-t-2 border-white/25 rounded-t-full pointer-events-none" />
          {/* 四角球弧 */}
          <div className="absolute top-2 left-2 w-4 h-4 border-r-2 border-b-2 border-white/25 rounded-br-full pointer-events-none" />
          <div className="absolute top-2 right-2 w-4 h-4 border-l-2 border-b-2 border-white/25 rounded-bl-full pointer-events-none" />
          <div className="absolute bottom-2 left-2 w-4 h-4 border-r-2 border-t-2 border-white/25 rounded-tr-full pointer-events-none" />
          <div className="absolute bottom-2 right-2 w-4 h-4 border-l-2 border-t-2 border-white/25 rounded-tl-full pointer-events-none" />

          {/* 25 个常规位置格 (5x5) */}
          <div className="relative z-10 grid grid-rows-5 gap-1 p-2">
            {rows.map((r) => (
              <div key={r} className="grid grid-cols-5 gap-1">
                {[0, 1, 2, 3, 4].map((c) => {
                  const gridId = `R${r}_C${c}` as PitchGridId;
                  const meta = PITCH_GRID_MAP[gridId];
                 const player = gridPlayerMap.get(gridId);
                  return (
                    <GridCell
                      key={gridId}
                      meta={meta}
                      player={player}
                      activeDragPlayer={activeDragPlayer}
                      isChampion={isChampion}
                      formationMode={formationMode}
                      compact={compact}
                      onPlayerClick={onPlayerClick}
                     onEmptyCellClick={handleEmptyCellClick}
                    />
                  );
                })}
              </div>
            ))}
          </div>

          {/* 门将 GK 格 (单独置于底部中央) */}
          <div className="relative z-10 p-2 pt-0 flex justify-center">
            <div className="w-1/5">
              <GridCell
                meta={PITCH_GRID_MAP['GK']}
               player={gridPlayerMap.get('GK')}
                activeDragPlayer={activeDragPlayer}
                isChampion={isChampion}
                formationMode={formationMode}
                compact={compact}
                onPlayerClick={onPlayerClick}
               onEmptyCellClick={handleEmptyCellClick}
              />
            </div>
          </div>
        </div>
      </DndContext>
    </div>
  );
};

interface GridCellProps {
  meta: PitchGridMeta;
  player?: SquadPlayer;
  activeDragPlayer?: SquadPlayer | null;
  isChampion: boolean;
  formationMode: 'attack' | 'defense';
  compact?: boolean;
  onPlayerClick?: (player: SquadPlayer) => void;
  onEmptyCellClick?: () => void;
}

const GridCell = React.memo<GridCellProps>(({
  meta,
  player,
  activeDragPlayer,
  isChampion,
  formationMode,
  compact = false,
  onPlayerClick,
  onEmptyCellClick,
}) => {
  const { isOver, setNodeRef } = useDroppable({
    id: meta.id,
  });

  const dragProficiency = activeDragPlayer
    ? evaluatePositionProficiency(activeDragPlayer.primaryPosition || activeDragPlayer.positionLabel, meta.id)
    : null;

  let cellVisualClass = '';
  if (isOver) {
    cellVisualClass = 'bg-amber-400/25 border-amber-300 ring-2 ring-amber-400/70 shadow-[0_0_16px_rgba(251,191,36,0.35)]';
  } else if (dragProficiency) {
    switch (dragProficiency.level) {
      case 'NATURAL':
        cellVisualClass = 'bg-emerald-950/40 border-emerald-400 ring-1 ring-emerald-400/50 shadow-[0_0_12px_rgba(52,211,153,0.3)]';
        break;
      case 'FAMILIAR':
        cellVisualClass = 'bg-amber-950/30 border-amber-400/80 ring-1 ring-amber-400/30 shadow-[0_0_8px_rgba(251,191,36,0.2)]';
        break;
      case 'UNFAMILIAR':
        cellVisualClass = 'bg-orange-950/25 border-dashed border-orange-400/70';
        break;
      case 'OUT_OF_POSITION':
        cellVisualClass = 'bg-rose-950/25 border-rose-500/60';
        break;
    }
  } else if (player) {
    cellVisualClass = 'bg-black/40 border-emerald-400/40 shadow-inner';
  } else {
    cellVisualClass = 'bg-black/20 border-white/10';
  }

  return (
    <div
      ref={setNodeRef}
      onClick={() => {
        if (!player) {
          onEmptyCellClick?.();
        }
      }}
      className={`relative ${compact ? 'min-h-[44px] p-0.5' : 'min-h-[54px] sm:min-h-[62px] p-1'} rounded-lg border flex flex-col items-center justify-center transition-colors ${cellVisualClass} ${
        !player ? 'cursor-pointer hover:border-emerald-400/40 hover:bg-emerald-500/10' : ''
      }`}
    >
      {/* 战术位置水印 */}
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none opacity-25">
        <span className="text-[11px] font-mono font-black tracking-tight text-white/80">
          {meta.code}
        </span>
        <span className="text-[8px] font-sans tracking-tighter text-white/60 -mt-0.5">
          {meta.label.split('/')[0]}
        </span>
      </div>

      {/* 拖拽球员时的熟练度视觉引导角标 */}
      {dragProficiency && (
        <div
          className={`absolute top-1 left-1 z-20 px-1 py-0.2 rounded text-[8px] font-mono font-black shadow pointer-events-none ${
            dragProficiency.level === 'NATURAL'
              ? 'bg-emerald-500 text-slate-950 ring-1 ring-emerald-300'
              : dragProficiency.level === 'FAMILIAR'
              ? 'bg-amber-400 text-slate-950'
              : dragProficiency.level === 'UNFAMILIAR'
              ? 'bg-orange-500 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {dragProficiency.level === 'NATURAL' ? '★ 精通 100%' : `${dragProficiency.shortLabel} ${dragProficiency.score}%`}
        </div>
      )}

      {/* 拖拽悬停互换角标提示 */}
      {isOver && player && (
        <div className="absolute top-1 right-1 z-30 px-1 py-0.2 rounded bg-amber-400 text-slate-950 text-[9px] font-black shadow-md flex items-center gap-0.5 animate-bounce pointer-events-none">
          <span>⇄</span>
          <span>互换</span>
        </div>
      )}

      {player && (
        <DraggablePlayerCard
          player={player}
          isChampion={isChampion}
          formationMode={formationMode}
          compact={compact}
          onClick={() => onPlayerClick?.(player)}
        />
      )}
    </div>
  );
});
GridCell.displayName = 'GridCell';

interface DraggablePlayerCardProps {
  player: SquadPlayer;
  isChampion: boolean;
  formationMode: 'attack' | 'defense';
  compact?: boolean;
  onClick: () => void;
}

const DraggablePlayerCard: React.FC<DraggablePlayerCardProps> = ({
  player,
  isChampion,
  formationMode,
  compact = false,
  onClick,
}) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id: `player-${isChampion ? 'champ' : 'chall'}-${player.slotIndex}`,
    data: { player },
  });

  const style: React.CSSProperties = {
    transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
    zIndex: isDragging ? 50 : 10,
  };

  const currentGridId = formationMode === 'attack' ? player.attackGridId : player.defenseGridId;
  const currentGridMeta = PITCH_GRID_MAP[currentGridId];
  const activePosCode = currentGridMeta?.code || player.positionLabel;
  const primaryPos = (player.primaryPosition || player.positionLabel).trim().toUpperCase();
  const hasPosShift = primaryPos !== activePosCode.toUpperCase();
  const proficiency = evaluatePositionProficiency(player.primaryPosition || player.positionLabel, currentGridId);

  const renderProficiencyBadge = () => {
    switch (proficiency.level) {
      case 'NATURAL':
        return (
          <span className="px-0.5 py-0.2 rounded bg-emerald-500/25 text-emerald-300 border border-emerald-500/40 text-[7px] sm:text-[8px] font-bold font-mono">
            {compact ? '精' : '精通'}
          </span>
        );
      case 'FAMILIAR':
        return (
          <span className="px-0.5 py-0.2 rounded bg-amber-500/25 text-amber-300 border border-amber-500/40 text-[7px] sm:text-[8px] font-bold font-mono">
            {compact ? '适' : '适任'}
          </span>
        );
      case 'UNFAMILIAR':
        return (
          <span className="px-0.5 py-0.2 rounded bg-orange-500/25 text-orange-300 border border-orange-500/40 text-[7px] sm:text-[8px] font-bold font-mono">
            {compact ? '客' : '客串'}
          </span>
        );
      case 'OUT_OF_POSITION':
        return (
          <span className="px-0.5 py-0.2 rounded bg-rose-500/30 text-rose-300 border border-rose-500/60 text-[7px] sm:text-[8px] font-black font-mono animate-pulse">
            {compact ? '错' : '错位'}
          </span>
        );
    }
  };

  return (
    <motion.button
      type="button"
      layout={!isDragging}
      layoutId={`player-card-${isChampion ? 'champ' : 'chall'}-${player.slotIndex}`}
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onClick}
      title={`${player.canonicalName} (${player.positionLabel})\n主位置: ${primaryPos}\n当前格位: ${activePosCode} (${currentGridMeta?.label || ''})\n契合度: ${proficiency.shortLabel} (${proficiency.score}%)\n说明: ${proficiency.description}`}
      className={`w-full max-w-[94px] cursor-grab active:cursor-grabbing touch-none ${
        isDragging ? '' : 'transition-transform'
      } relative flex items-center justify-center select-none ${
        isDragging ? 'scale-105 opacity-90 z-50' : 'hover:scale-102'
      }`}
    >
      <FifaPlayerAvatar
        variant="pitch-token"
        player={player}
        team={isChampion ? 'champion' : 'challenger'}
        compact={compact}
        activePosCode={hasPosShift ? `${primaryPos}→${activePosCode}` : activePosCode}
        proficiencyBadge={renderProficiencyBadge()}
        slotNumber={player.slotIndex + 1}
        drawnTag={player.drawnTag}
      />
    </motion.button>
  );
};

