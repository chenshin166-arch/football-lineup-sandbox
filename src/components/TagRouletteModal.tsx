import React, { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import type { DraftCandidatePlayer, PlayerCatalogItem, TeamSide } from '../../shared/types';
import {
  resolveRecommendedSlotGrid,
  formatPositionWithZh,
  evaluatePositionProficiency,
  isSuperstarCategoryName,
  PITCH_GRID_MAP,
} from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { FifaPlayerAvatar } from './FifaPlayerAvatar';

function getPositionCategory(pos: string): { category: 'GK' | 'DEF' | 'MID' | 'FWD'; badgeClass: string } {
  const p = (pos || '').toUpperCase();
  if (p.includes('GK') || p.includes('门将')) {
    return { category: 'GK', badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  }
  if (p.includes('CB') || p.includes('LB') || p.includes('RB') || p.includes('WB') || p.includes('卫')) {
    return { category: 'DEF', badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/40' };
  }
  if (p.includes('CM') || p.includes('DM') || p.includes('AM') || p.includes('LM') || p.includes('RM') || p.includes('腰') || p.includes('中场') || p.includes('前卫')) {
    return { category: 'MID', badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
  }
  return { category: 'FWD', badgeClass: 'bg-rose-500/20 text-rose-300 border-rose-500/40' };
}

function renderQuotaBadge(left: number) {
  if (left > 0) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
        免费剩余 {left} 次
      </span>
    );
  }
  if (left === 0) {
    return (
      <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40">
        免费剩余 0 次
      </span>
    );
  }
  return (
    <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-black bg-rose-950/90 text-rose-300 border border-rose-500 ring-1 ring-rose-500/50 shadow-[0_0_8px_rgba(244,63,94,0.3)]">
      {left}
    </span>
  );
}

interface TagRouletteModalProps {
  isOpen: boolean;
  onClose: () => void;
  side: TeamSide;
  isRedeem?: boolean;
  initialSlotIndex?: number;
  isDouyinMode?: boolean;
}

export const TagRouletteModal: React.FC<TagRouletteModalProps> = ({
  isOpen,
  onClose,
  side,
  isRedeem = false,
  initialSlotIndex,
  isDouyinMode = true,
}) => {
  const publicState = useMatchStore((s) => s.publicState);
  const drawOrRerollCategory = useMatchStore((s) => s.drawOrRerollCategory);
  const rerollCandidatePlayers = useMatchStore((s) => s.rerollCandidatePlayers);
  const pickCandidatePlayer = useMatchStore((s) => s.pickCandidatePlayer);
  const skipRedeemDraw = useMatchStore((s) => s.skipRedeemDraw);
  const searchPlayers = useMatchStore((s) => s.searchPlayers);
  const syncDraftSessionContext = useMatchStore((s) => s.syncDraftSessionContext);
  const assignPlayer = useMatchStore((s) => s.assignPlayer);
  const regeneratePlayerAvatar = useMatchStore((s) => s.regeneratePlayerAvatar);

  const [isRollingCategory, setIsRollingCategory] = useState(false);
  const [isRollingPlayers, setIsRollingPlayers] = useState(false);
  const [displayTagName, setDisplayTagName] = useState<string>('???');
  const [displayTagDesc, setDisplayTagDesc] = useState<string>('');
  const [slotIndex, setSlotIndex] = useState<number>(0);
  const [selectedCandidate, setSelectedCandidate] = useState<DraftCandidatePlayer | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [flipKey, setFlipKey] = useState(0);
  const [regeneratingIds, setRegeneratingIds] = useState<Record<number, boolean>>({});

  // 手动搜索与点名录入状态
  const [manualSearchOpen, setManualSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PlayerCatalogItem[]>([]);
  const [ambiguousCandidates, setAmbiguousCandidates] = useState<PlayerCatalogItem[]>([]);
  const [manualSubmitting, setManualSubmitting] = useState(false);

  const rouletteIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevIsOpenRef = useRef(false);

  const clearRouletteInterval = () => {
    if (rouletteIntervalRef.current) {
      clearInterval(rouletteIntervalRef.current);
      rouletteIntervalRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearRouletteInterval();
    };
  }, []);

  const handleRegenerateAvatar = async (candId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    if (regeneratingIds[candId]) return;
    setRegeneratingIds((prev) => ({ ...prev, [candId]: true }));
    try {
      await regeneratePlayerAvatar(candId, 'WRONG_PERSON');
    } catch (err: unknown) {
      console.error('一键 AI 重抓失败:', err);
    } finally {
      setRegeneratingIds((prev) => ({ ...prev, [candId]: false }));
    }
  };

  const team = side === 'CHAMPION' ? publicState?.championTeam : publicState?.challengerTeam;
  const opponentTeam = side === 'CHAMPION' ? publicState?.challengerTeam : publicState?.championTeam;
  const superstarLimit = publicState?.superstarLimit ?? 2;
  const isChampion = side === 'CHAMPION';
  const teamKey = isChampion ? 'champion' : 'challenger';
  const quotas = publicState?.rerollQuotas?.[teamKey];
  const categoryRerollsLeft = quotas?.categoryRerollsLeft ?? 10;
  const playerRerollsLeft = quotas?.playerRerollsLeft ?? 10;
  const activeSession = publicState?.activeDraftSession;
  const currentCategory = activeSession && activeSession.team === teamKey ? activeSession.category : null;
  const candidates = activeSession && activeSession.team === teamKey ? activeSession.candidates : [];
  const isSuperstarCategory = isSuperstarCategoryName(currentCategory?.name);
  const selectedSlotPlayer = team?.players.find((p) => p.slotIndex === slotIndex);

  useEffect(() => {
    if (!isRollingCategory && isSuperstarCategory && candidates.length === 1) {
      setSelectedCandidate(candidates[0]);
    }
  }, [isRollingCategory, isSuperstarCategory, candidates]);

  // 初始化槽位选择与生命周期管理（防止 SSE 广播导致 team 引用重置正在抽取的状态）
  useEffect(() => {
    if (!isOpen) {
      prevIsOpenRef.current = false;
      clearRouletteInterval();
      setIsRollingCategory(false);
      setManualSearchOpen(false);
      setSearchQuery('');
      setSearchResults([]);
      setAmbiguousCandidates([]);
      return;
    }

    if (!prevIsOpenRef.current) {
      prevIsOpenRef.current = true;
      setErrorMsg(null);
      setSelectedCandidate(null);
      setAmbiguousCandidates([]);

      // 若传入 initialSlotIndex 且在 0~10 之间则优先选中
      let chosenSlot = 0;
      if (initialSlotIndex !== undefined && initialSlotIndex >= 0 && initialSlotIndex < 11) {
        chosenSlot = initialSlotIndex;
      } else if (team) {
        const occupiedSlots = new Set(team.players.map((p) => p.slotIndex));
        if (isRedeem) {
          if (team.players.length > 0) chosenSlot = team.players[0].slotIndex;
        } else {
          for (let i = 0; i < 11; i++) {
            if (!occupiedSlots.has(i)) {
              chosenSlot = i;
              break;
            }
          }
        }
      }
      setSlotIndex(chosenSlot);

      if (!publicState?.activeDraftSession || publicState.activeDraftSession.team !== teamKey) {
        const initialReplacePlayer = team?.players.find((p) => p.slotIndex === chosenSlot);
        void handleDrawCategory(false, initialReplacePlayer?.playerId ?? null);
      } else {
        setDisplayTagName(publicState.activeDraftSession.category.name);
        setDisplayTagDesc(publicState.activeDraftSession.category.description);
        const currentReplaceId = team?.players.find((p) => p.slotIndex === chosenSlot)?.playerId ?? null;
        if (
          publicState.activeDraftSession.isRedeemSwap !== isRedeem ||
          publicState.activeDraftSession.replacePlayerId !== currentReplaceId
        ) {
          void syncDraftSessionContext({
            team: teamKey,
            isRedeemSwap: isRedeem,
            replacePlayerId: currentReplaceId,
          });
        }
      }
    }
  }, [isOpen, side, isRedeem, initialSlotIndex]);

  const handleSelectSlot = (newIdx: number) => {
    setSlotIndex(newIdx);
    const newReplaceId = team?.players.find((p) => p.slotIndex === newIdx)?.playerId ?? null;
    if (
      publicState?.activeDraftSession &&
      publicState.activeDraftSession.team === teamKey &&
      (publicState.activeDraftSession.isRedeemSwap !== isRedeem ||
        publicState.activeDraftSession.replacePlayerId !== newReplaceId)
    ) {
      void syncDraftSessionContext({
        team: teamKey,
        isRedeemSwap: isRedeem,
        replacePlayerId: newReplaceId,
      });
    }
  };

  const handleDrawCategory = async (isReroll: boolean, customReplaceId?: number | null) => {
    if (isRollingCategory || submitting) return;
    setErrorMsg(null);
    setSelectedCandidate(null);
    setIsRollingCategory(true);
    setFlipKey((prev) => prev + 1);

    const targetReplaceId = customReplaceId !== undefined
      ? customReplaceId
      : (team?.players.find((p) => p.slotIndex === slotIndex)?.playerId ?? null);

    try {
      const res = await drawOrRerollCategory(teamKey, isReroll, isRedeem, targetReplaceId);
      const tagsList = res.allEnabledTags && res.allEnabledTags.length > 0
        ? res.allEnabledTags
        : publicState?.enabledTags && publicState.enabledTags.length > 0
        ? publicState.enabledTags
        : [res.tag];

      let counter = 0;
      clearRouletteInterval();
      rouletteIntervalRef.current = setInterval(() => {
        const randomTag = tagsList[Math.floor(Math.random() * tagsList.length)];
        if (randomTag) {
          setDisplayTagName(randomTag.name);
        }
        counter++;
        if (counter > 7) {
          clearRouletteInterval();
          const finalName = res.draftSession?.category?.name || res.tag?.name || '未知分类';
          const finalDesc = res.draftSession?.category?.description || res.tag?.description || '';
          setDisplayTagName(finalName);
          setDisplayTagDesc(finalDesc);
          setIsRollingCategory(false);
          setFlipKey((prev) => prev + 1);
        }
      }, 45);
    } catch (err: unknown) {
      setIsRollingCategory(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRerollPlayers = async () => {
    if (isSuperstarCategory || isRollingPlayers || isRollingCategory || submitting) return;
    setErrorMsg(null);
    setSelectedCandidate(null);
    setIsRollingPlayers(true);
    setFlipKey((prev) => prev + 1);
    try {
      await rerollCandidatePlayers(teamKey);
      setFlipKey((prev) => prev + 1);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsRollingPlayers(false);
    }
  };

  if (!isOpen || !publicState || !team) return null;

  const handleConfirmPick = async (cand: DraftCandidatePlayer) => {
    if (submitting || isRollingCategory || isRollingPlayers) return;

    // 查重：挑战者不可选用擂主已有球员（兜底安全校验）
    if (side === 'CHALLENGER' && opponentTeam) {
      const existsInChampion = opponentTeam.players.some(
        (p) => p.canonicalName.toLowerCase() === cand.standardName.toLowerCase() || p.playerId === cand.id
      );
      if (existsInChampion) {
        setErrorMsg(`禁选提示：【${cand.standardName}】已在擂主阵容中，挑战者不可重复选用！`);
        return;
      }
    }

    // 超巨额度校验
    if (cand.isSuperstar) {
      const replacingSuper = selectedSlotPlayer?.isSuperstar ?? false;
      const currentSuperCount = team.players.filter((p) => p.isSuperstar).length;
      const nextSuperCount = replacingSuper ? currentSuperCount : currentSuperCount + 1;
      if (nextSuperCount > superstarLimit) {
        setErrorMsg(`超巨超限：【${cand.standardName}】属于超级巨星，当前队伍超巨名额已满（${superstarLimit}/${superstarLimit}）！`);
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await pickCandidatePlayer({
        team: teamKey,
        playerId: cand.id,
        slotIndex,
        replacePlayerId: selectedSlotPlayer?.playerId ?? null,
        isRedeem,
      });
      setSubmitting(false);
      onClose();
    } catch (err: unknown) {
      setSubmitting(false);
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  };

  const handleManualSearch = async () => {
    if (!searchQuery.trim() || isSearching) return;
    setIsSearching(true);
    setErrorMsg(null);
    setAmbiguousCandidates([]);
    try {
      const results = await searchPlayers(searchQuery.trim(), { category: currentCategory?.name });
      setSearchResults(results);
      if (results.length === 0) {
        setErrorMsg(`数据库中未找到匹配“${searchQuery.trim()}”的球员`);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setIsSearching(false);
    }
  };

  const handleAssignManualPlayer = async (candOrName: PlayerCatalogItem | string) => {
    if (manualSubmitting || submitting || !team) return;
    const isItem = typeof candOrName !== 'string';
    const playerObj = isItem ? (candOrName as PlayerCatalogItem) : null;
    const rawName = isItem ? playerObj!.canonicalName : (candOrName as string).trim();
    if (!rawName) return;

    // 查重：挑战者不可选用擂主已有球员
    if (side === 'CHALLENGER' && opponentTeam) {
      const existsInChampion = opponentTeam.players.some(
        (p) => p.canonicalName.toLowerCase() === rawName.toLowerCase() || (playerObj && p.playerId === playerObj.id)
      );
      if (existsInChampion) {
        setErrorMsg(`禁选提示：【${rawName}】已在擂主阵容中，挑战者不可重复选用！`);
        return;
      }
    }

    // 当前词条匹配与超巨校验
    if (currentCategory) {
      if (isSuperstarCategory) {
        if (playerObj && !playerObj.isSuperstar) {
          setErrorMsg('当前词条为【超级球星】，所选球员必须为超级巨星！');
          return;
        }
        if (candidates.length === 1) {
          const isUniqueCand = candidates[0].id === playerObj?.id ||
            candidates[0].standardName.toLowerCase() === rawName.toLowerCase();
          const isSuperstarPlayer = playerObj?.isSuperstar ?? false;
          if (!isUniqueCand && !isSuperstarPlayer) {
            setErrorMsg('当前词条为【超级球星】，所选球员必须为超级巨星！');
            return;
          }
        }
      } else {
        if (playerObj?.isSuperstar) {
          setErrorMsg('当前词条非【超级球星】，不可点名超级巨星！');
          return;
        }
        if (playerObj && playerObj.categoryTags && !playerObj.categoryTags.includes(currentCategory.name)) {
          setErrorMsg(`该球员不属于当前词条【${currentCategory.name}】！`);
          return;
        }
      }
    }

    // 超巨配额校验
    if (playerObj?.isSuperstar) {
      const replacingSuper = selectedSlotPlayer?.isSuperstar ?? false;
      const currentSuperCount = team.players.filter((p) => p.isSuperstar).length;
      const nextSuperCount = replacingSuper ? currentSuperCount : currentSuperCount + 1;
      if (nextSuperCount > superstarLimit) {
        setErrorMsg(`超巨超限：【${rawName}】属于超级巨星，当前队伍超巨名额已满（${superstarLimit}/${superstarLimit}）！`);
        return;
      }
    }

    const preferredPos = playerObj?.defaultPos || selectedSlotPlayer?.positionLabel;
    const attackGridId = resolveRecommendedSlotGrid(team.players, 'attack', preferredPos, slotIndex);
    const defenseGridId = resolveRecommendedSlotGrid(team.players, 'defense', preferredPos, slotIndex);

    const tagToUse =
      displayTagName && displayTagName !== '???' ? displayTagName : (currentCategory?.name || '观众点名录入');

    setManualSubmitting(true);
    setErrorMsg(null);
    setAmbiguousCandidates([]);

    try {
      await assignPlayer({
        side,
        slotIndex,
        playerName: rawName,
        playerId: playerObj?.id,
        drawnTag: tagToUse,
        attackGridId,
        defenseGridId,
        replacePlayerId: selectedSlotPlayer?.playerId ?? null,
        isRedeem,
        enforceDraftCategory: true,
      });
      setManualSubmitting(false);
      onClose();
    } catch (err: unknown) {
      setManualSubmitting(false);
      const e = err as { code?: string; details?: { candidates?: PlayerCatalogItem[] } };
      if (e?.code === 'AMBIGUOUS_PLAYER' && e.details?.candidates && e.details.candidates.length > 0) {
        setAmbiguousCandidates(e.details.candidates);
        setErrorMsg('存在多名同名或同外号球星，请在下方候选中明确点选具体球员：');
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    }
  };

  const isRedCard = Boolean(
    errorMsg && (errorMsg.includes('禁选提示') || errorMsg.includes('擂主阵容') || errorMsg.includes('不可重复'))
  );
  const isYellowCard = Boolean(
    errorMsg && (errorMsg.includes('超巨超限') || errorMsg.includes('名额已满') || errorMsg.includes('超级巨星'))
  );
  const superCount = team.players.filter((p) => p.isSuperstar).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/85 backdrop-blur-md">
      <div
        className={`relative w-full ${
          isDouyinMode ? 'max-w-[460px]' : 'max-w-5xl'
        } bg-gradient-to-b from-slate-900 via-[#0a1612] to-slate-950 border border-amber-500/30 rounded-2xl shadow-2xl p-3 sm:p-4 text-slate-100 max-h-[94dvh] flex flex-col overflow-hidden`}
      >
        {/* 顶部：金球星探终端 & 阵营徽章 */}
        <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/80 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={isChampion ? '/illustrations/trophy-champion.svg' : '/illustrations/crest-challenger.svg'}
              alt={isChampion ? '擂主奖杯' : '挑战者队徽'}
              width="40"
              height="40"
              loading="eager"
              className="w-9 h-9 sm:w-10 sm:h-10 drop-shadow-[0_0_10px_rgba(245,158,11,0.3)] shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-mono tracking-widest text-amber-400 uppercase">BALLON D'OR</span>
                <span className="px-1 py-0.2 rounded text-[9px] font-mono bg-slate-800 text-slate-400 border border-slate-700">TERMINAL</span>
              </div>
              <h2 className="text-sm sm:text-base font-black text-white tracking-wide truncate">
                {isRedeem ? '擂主特权 · 更衣室换人' : '金球星探抽签与更衣室'}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="truncate max-w-[120px]">
                  <span className={isChampion ? 'text-amber-400 font-bold' : 'text-cyan-400 font-bold'}>
                    {team.managerName}
                  </span>
                </span>
                <span className="text-slate-600">|</span>
                <span className="font-mono px-1.5 py-0.2 rounded bg-slate-950 border border-slate-800 text-amber-300 text-[10px]">
                  超巨: {superCount}/{superstarLimit}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-colors shrink-0"
          >
            <span className="sr-only">关闭终端窗口</span>
            <span className="text-lg leading-none font-bold">✕</span>
          </button>
        </div>

        {/* 内部主体滚动区域 */}
        <div className="flex-1 overflow-y-auto custom-scrollbar my-2.5 pr-0.5 space-y-3">

        {/* 裁判判罚风格拦截警告框 */}
        {errorMsg && (
          <div
            className={`p-2.5 sm:p-3 rounded-xl border flex items-start gap-2.5 ${
              isRedCard
                ? 'bg-rose-950/90 border-rose-500 text-rose-100 shadow-[0_0_15px_rgba(244,63,94,0.25)]'
                : isYellowCard
                ? 'bg-amber-950/90 border-amber-400 text-amber-100 shadow-[0_0_15px_rgba(245,158,11,0.25)]'
                : 'bg-slate-900/90 border-rose-500/80 text-rose-200'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {isRedCard ? (
                <div className="w-4 h-6 rounded bg-red-600 border border-red-300 shadow-md flex items-center justify-center text-[8px] font-black text-white">
                  RED
                </div>
              ) : isYellowCard ? (
                <div className="w-4 h-6 rounded bg-amber-400 border border-amber-200 shadow-md flex items-center justify-center text-[8px] font-black text-slate-950">
                  YEL
                </div>
              ) : (
                <span className="text-base">⚠️</span>
              )}
            </div>
            <div className="text-[11px] sm:text-xs leading-relaxed min-w-0">
              <div className="font-bold mb-0.5 tracking-wide">
                {isRedCard
                  ? '【主裁判出示红牌 · 严禁跨队重名选用】'
                  : isYellowCard
                  ? '【赛事纪律委黄牌预警 · 超级巨星名额超限】'
                  : '【星探系统规则拦截提示】'}
              </div>
              <p className="opacity-90 break-words">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* STEP 1: 机械转盘与词条卡 */}
        <div className="p-2.5 sm:p-3 rounded-xl bg-slate-950/80 border border-amber-500/20 relative overflow-hidden">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <motion.img
                src="/illustrations/roulette-wheel.svg"
                alt="金球抽签轮盘"
                width="48"
                height="48"
                loading="eager"
                animate={{ rotate: isRollingCategory ? 1440 : 0 }}
                transition={{
                  duration: isRollingCategory ? 1.4 : 0.4,
                  ease: isRollingCategory ? 'linear' : 'easeOut',
                  repeat: isRollingCategory ? Infinity : 0,
                }}
                className="w-10 h-10 sm:w-11 sm:h-11 drop-shadow-[0_0_12px_rgba(234,179,8,0.4)] shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-[10px] sm:text-[11px] text-amber-400/90 font-mono tracking-wider flex items-center gap-1.5">
                  <span>STEP 1 · 限制分类</span>
                  {isRollingCategory && (
                    <span className="text-[9px] text-amber-300 animate-pulse">抽取中...</span>
                  )}
                </div>
                <div className="text-sm sm:text-base font-black text-amber-300 tracking-wide mt-0.5 truncate">
                  {displayTagName}
                </div>
                <p className="text-[10px] sm:text-[11px] text-slate-400 mt-0.5 truncate leading-tight">
                  {displayTagDesc || currentCategory?.description || '锁定限制分类，抽取10名候选球员'}
                </p>
              </div>
            </div>

            {/* 右侧：重 Roll 分类控制按钮 */}
            <div className="flex flex-col items-end gap-1 shrink-0">
              <button
                type="button"
                disabled={isRollingCategory || isRollingPlayers || submitting}
                onClick={() => void handleDrawCategory(true)}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-amber-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 border border-amber-500/50 text-amber-200 font-bold text-xs shadow-md transition-all flex items-center justify-center gap-1.5 active:scale-95 disabled:opacity-50"
              >
                <span>🎲 重Roll分类</span>
                {renderQuotaBadge(categoryRerollsLeft)}
              </button>
              <span className="text-[9px] text-slate-500 font-mono hidden sm:inline">
                {isSuperstarCategory ? '超巨唯一·仅可重Roll分类' : '联动生成新10人'}
              </span>
            </div>
          </div>
        </div>

        {/* STEP 2: 11 件球衣更衣室号码格 */}
        <div>
          <div className="text-[10px] sm:text-[11px] font-mono text-slate-300 mb-1.5 flex items-center justify-between">
            <span className="text-amber-400/90">STEP 2 · 11件更衣室战袍挂位</span>
            <span className="text-slate-500 text-[10px] truncate max-w-[180px]">
              槽位#{slotIndex + 1} {selectedSlotPlayer ? `(${selectedSlotPlayer.canonicalName})` : '(空缺)'}
            </span>
          </div>
          <div className={`grid ${isDouyinMode ? 'grid-cols-6' : 'grid-cols-6 lg:grid-cols-11'} gap-1`}>
            {Array.from({ length: 11 }).map((_, idx) => {
              const player = team.players.find((p) => p.slotIndex === idx);
              const isSelected = slotIndex === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectSlot(idx)}
                  className={`p-1 rounded-md border text-center transition-all duration-150 flex flex-col items-center justify-between min-h-[42px] ${
                    isSelected
                      ? isChampion
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300 ring-2 ring-amber-400/60 shadow-[0_0_10px_rgba(245,158,11,0.25)]'
                        : 'border-cyan-400 bg-cyan-500/20 text-cyan-300 ring-2 ring-cyan-400/60 shadow-[0_0_10px_rgba(6,182,212,0.25)]'
                      : player
                      ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:border-slate-600'
                      : 'border-dashed border-slate-800 bg-slate-950/40 text-slate-500 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between w-full text-[9px] font-mono font-bold leading-tight">
                    <span>#{idx + 1}</span>
                    {player?.isSuperstar && <span className="text-amber-400 text-[9px]">★</span>}
                  </div>
                  <div className="text-[10px] font-bold truncate w-full my-0.5 leading-tight">
                    {player ? player.canonicalName : '待挂牌'}
                  </div>
                  <div className="text-[8px] font-mono px-0.5 rounded bg-slate-900/80 text-slate-400 w-full truncate leading-tight">
                    {player ? player.positionLabel || '首发' : '空缺'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* STEP 3: 10 名候选球员卡片矩阵 (2行 x 5列) */}
        <div>
          <div className="text-[10px] sm:text-[11px] font-mono text-slate-300 mb-1.5 flex items-center justify-between">
            <span className="text-amber-400/90">
              {isSuperstarCategory
                ? 'STEP 3 · 唯一超级球星（不可重新随机球员，仅可随机词条）'
                : 'STEP 3 · 10名候选球星（点选或直接入阵）'}
            </span>
            <span className="text-slate-500 text-[10px] truncate max-w-[160px]">
              {selectedCandidate
                ? (isSuperstarCategory || selectedCandidate.isSuperstar ? '神秘超级巨星' : selectedCandidate.standardName)
                : '请点选1名'}
            </span>
          </div>
          <div
            className={`grid ${isDouyinMode ? 'grid-cols-2 gap-2' : 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2'}`}
            style={{ perspective: 1000 }}
          >
            {isRollingCategory ? (
              Array.from({ length: 10 }).map((_, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-xl border border-slate-800/80 bg-slate-950/60 animate-pulse flex flex-col justify-between min-h-[110px]"
                >
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="h-3.5 w-12 bg-slate-800 rounded" />
                      <div className="h-3.5 w-10 bg-slate-800 rounded" />
                    </div>
                    <div className="h-4 w-20 bg-slate-800 rounded my-1" />
                    <div className="h-2.5 w-16 bg-slate-800/60 rounded" />
                    <div className="flex gap-1 mt-1.5">
                      <div className="h-2.5 w-8 bg-slate-800/60 rounded" />
                      <div className="h-2.5 w-10 bg-slate-800/60 rounded" />
                    </div>
                  </div>
                  <div className="mt-2 pt-1.5 border-t border-slate-800/60 flex justify-between items-center">
                    <div className="h-2.5 w-10 bg-slate-800/40 rounded" />
                    <div className="h-5 w-14 bg-slate-800 rounded" />
                  </div>
                </div>
              ))
            ) : candidates.length === 0 ? (
              <div className="col-span-full py-8 text-center text-slate-500 bg-slate-950/60 rounded-xl border border-dashed border-slate-800 flex flex-col items-center justify-center gap-2">
                <span className="text-2xl animate-spin">⚽</span>
                <span className="text-xs font-mono">
                  {isRollingCategory || isRollingPlayers
                    ? '球探雷达正在扫描并锁定本分类球星...'
                    : '暂无候选球员，请点击下方“换一批”生成'}
                </span>
              </div>
            ) : (
              candidates.map((cand, idx) => {
                const isSelected = selectedCandidate?.id === cand.id;
                const singleSuperCard = isSuperstarCategory && candidates.length === 1;
                const isMysteryCard = isSuperstarCategory || Boolean(cand.isSuperstar);
                const recGridId = resolveRecommendedSlotGrid(team.players, 'attack', cand.primaryPosition, slotIndex);
                const recMeta = PITCH_GRID_MAP[recGridId];
                const recProf = evaluatePositionProficiency(cand.primaryPosition, recGridId);
                const recGridLabel = formatPositionWithZh(recMeta?.code);
                const isRegenerating = Boolean(regeneratingIds[cand.id]);
                const isFlagged = cand.avatarStatus === 'MANUAL_FLAGGED';
                const isRebuilding = isRegenerating || isFlagged;
                return (
                  <motion.div
                    key={`${flipKey}-${cand.id}`}
                    initial={{ opacity: 0, rotateY: 90 }}
                    animate={{ opacity: 1, rotateY: 0 }}
                    transition={{ duration: 0.35, delay: idx * 0.03, ease: 'easeOut' }}
                    style={{ transformStyle: 'preserve-3d' }}
                    onClick={() => setSelectedCandidate(cand)}
                    onDoubleClick={() => void handleConfirmPick(cand)}
                    title="单击选中，双击直接选用入阵"
                    className={`group relative p-2.5 rounded-xl border transition-all duration-200 cursor-pointer flex flex-col justify-between select-none hover:-translate-y-1.5 hover:shadow-[0_0_20px_rgba(250,204,21,0.5)] ${
                      singleSuperCard ? 'col-span-full max-w-[240px] mx-auto w-full ' : ''
                    }${
                      isSelected
                        ? isChampion
                          ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/70 shadow-[0_0_16px_rgba(245,158,11,0.3)]'
                          : 'border-cyan-400 bg-cyan-500/20 ring-2 ring-cyan-400/70 shadow-[0_0_16px_rgba(6,182,212,0.3)]'
                        : cand.isSuperstar
                        ? 'border-amber-500/40 bg-gradient-to-b from-amber-950/20 via-slate-900/90 to-slate-950 hover:border-amber-400/80 hover:bg-slate-800/80'
                        : 'border-slate-800 bg-slate-950/80 hover:border-slate-700 hover:bg-slate-900/90'
                    }`}
                  >
                    <div>
                      {isSuperstarCategory && (
                        <div className="mb-1.5 px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[9px] font-mono font-bold text-amber-300 text-center">
                          ★ 神秘超级球星 · 确认入阵后揭晓身份
                        </div>
                      )}
                      <FifaPlayerAvatar
                        variant="draft-card"
                        player={cand}
                        team={teamKey}
                        mysteryMode={isMysteryCard}
                      />
                      <div className="mt-1.5 flex flex-wrap gap-1 min-h-[18px]">
                        {isMysteryCard ? (
                          <>
                            <span className="text-[9px] px-1 py-0.5 rounded bg-amber-950/60 text-amber-300 border border-amber-500/40">
                              #神秘档案
                            </span>
                            <span className="text-[9px] px-1 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800">
                              #入阵揭晓
                            </span>
                          </>
                        ) : cand.aliases && cand.aliases.length > 0 ? (
                          cand.aliases.slice(0, 2).map((alias, aIdx) => (
                            <span
                              key={aIdx}
                              className="text-[9px] px-1 py-0.5 rounded bg-slate-900 text-slate-300 border border-slate-800 truncate max-w-[80px]"
                            >
                              #{alias}
                            </span>
                          ))
                        ) : (
                          <span className="text-[9px] text-slate-600">标准档案</span>
                        )}
                      </div>

                      {/* 推荐落位与位置熟练度提示 */}
                      <div className="mt-1 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-800 text-[9px] flex items-center justify-between">
                        {isMysteryCard ? (
                          <>
                            <span className="text-slate-400 truncate mr-1">
                              落位: <span className="text-amber-300 font-semibold">待揭晓</span>
                            </span>
                            <span className="font-mono font-black shrink-0 text-amber-300">
                              ★ 神秘巨星 ???
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-400 truncate mr-1">
                              落位: <span className="text-slate-200 font-semibold">{recGridLabel}</span>
                            </span>
                            <span
                              className={`font-mono font-black shrink-0 ${
                                recProf.level === 'NATURAL'
                                  ? 'text-emerald-300'
                                  : recProf.level === 'FAMILIAR'
                                  ? 'text-amber-300'
                                  : recProf.level === 'UNFAMILIAR'
                                  ? 'text-orange-300'
                                  : 'text-rose-300'
                              }`}
                            >
                              {recProf.level === 'NATURAL' ? '★' : ''}{recProf.shortLabel} {recProf.score}%
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="mt-2 pt-1.5 border-t border-slate-800/70 flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[9px] text-slate-500 font-mono shrink-0">
                          {isMysteryCard ? '#???' : `#${cand.id}`}
                        </span>
                        {!isMysteryCard && (isRebuilding ? (
                          <span
                            className="text-[9px] font-mono text-amber-400/90 flex items-center gap-0.5 animate-pulse truncate"
                            title="AI后台消歧与球衣重抓中"
                          >
                            <span className="inline-block animate-spin text-[9px]">🔄</span>
                            <span>AI重抓中...</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => void handleRegenerateAvatar(cand.id, e)}
                            title="头像不对？一键 AI 重抓"
                            className="text-[9px] text-slate-400 hover:text-amber-300 hover:bg-amber-500/10 px-1 py-0.5 rounded border border-slate-800/80 hover:border-amber-500/30 transition-colors flex items-center gap-0.5 shrink-0"
                          >
                            <span>🔄</span>
                            <span>重抓</span>
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleConfirmPick(cand);
                        }}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-all shadow-sm shrink-0 ${
                          isSelected
                            ? isChampion
                              ? 'bg-amber-400 text-slate-950 hover:bg-amber-300 ring-1 ring-amber-300 shadow-amber-500/30'
                              : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300 ring-1 ring-cyan-300 shadow-cyan-500/30'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {isMysteryCard ? '✨ 揭晓入阵' : isSelected ? '⚡ 直接入阵' : '选用入阵'}
                      </button>
                    </div>
                  </motion.div>
                );
              })
            )}
          </div>
        </div>

        {/* 手动搜索 / 观众点名录入折叠区 */}
        {!isSuperstarCategory && (
        <div className="mb-4 border border-slate-800 rounded-xl bg-slate-950/60 overflow-hidden">
          <button
            type="button"
            onClick={() => setManualSearchOpen(!manualSearchOpen)}
            className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white bg-slate-900/60 transition-colors"
          >
            <span className="flex items-center gap-2">
              <span>🔍</span>
              <span>手动搜索 / 观众点名录入（支持外号与同名消歧）</span>
            </span>
            <span className="text-slate-500 font-mono text-[11px]">
              {manualSearchOpen ? '▲ 收起' : '▼ 展开'}
            </span>
          </button>

          {manualSearchOpen && (
            <div className="p-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && void handleManualSearch()}
                  placeholder="输入球星全名、中文名或外号（如：罗纳尔多、大罗、哈兰德）"
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="button"
                  disabled={isSearching || !searchQuery.trim()}
                  onClick={() => void handleManualSearch()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/50 text-emerald-300 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {isSearching ? '搜索中...' : '搜索'}
                </button>
                <button
                  type="button"
                  disabled={manualSubmitting || !searchQuery.trim()}
                  onClick={() => void handleAssignManualPlayer(searchQuery)}
                  className="px-3 py-1.5 rounded-lg bg-amber-500/30 hover:bg-amber-500/50 border border-amber-500/50 text-amber-300 text-xs font-bold transition-colors disabled:opacity-40"
                >
                  {manualSubmitting ? '录入中...' : '直接点名入阵'}
                </button>
              </div>

              {/* 同名消歧列表 (AMBIGUOUS_PLAYER 409) */}
              {ambiguousCandidates.length > 0 && (
                <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-500/50 space-y-2">
                  <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                    <span>⚠️</span>
                    <span>检测到同名/同外号球星，请在下方点击选择具体球星：</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ambiguousCandidates.map((cand) => (
                      <div
                        key={cand.id}
                        className="p-2.5 rounded-lg bg-slate-900 border border-amber-500/30 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate flex items-center gap-1">
                            <span>{cand.canonicalName}</span>
                            {cand.isSuperstar && <span className="text-amber-400 text-[10px]">★</span>}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {formatPositionWithZh(cand.defaultPos)} · {cand.englishName || '—'}
                          </div>
                          {cand.aliases && cand.aliases.length > 0 && (
                            <div className="text-[9px] text-amber-400/80 truncate">
                              外号: {cand.aliases.join(' / ')}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAssignManualPlayer(cand)}
                          className="px-2.5 py-1 rounded bg-amber-500 text-slate-950 text-xs font-bold hover:bg-amber-400 shrink-0 shadow transition-colors"
                        >
                          选用此人
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 搜索结果列表 */}
              {searchResults.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400">
                    搜索候选球星（共 {searchResults.length} 条）：
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scrollbar p-1">
                    {searchResults.map((p) => (
                      <div
                        key={p.id}
                        className="p-2 rounded-lg bg-slate-900/90 border border-slate-700/80 flex items-center justify-between gap-2 hover:border-emerald-500/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate flex items-center gap-1">
                            <span>{p.canonicalName}</span>
                            {p.isSuperstar && <span className="text-amber-400 text-[10px]">★</span>}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            {formatPositionWithZh(p.defaultPos)} · {p.englishName || '—'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleAssignManualPlayer(p)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shrink-0 transition-colors"
                        >
                          选用入阵
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
        )}

        {/* 选中球员入阵与熟练度预览提示 */}
        {selectedCandidate && (() => {
          const isMysterySelected = isSuperstarCategory || Boolean(selectedCandidate.isSuperstar);
          if (isMysterySelected) {
            return (
              <div className="px-3 py-2 rounded-xl bg-amber-950/40 border border-amber-500/50 flex items-center justify-between gap-2 flex-wrap text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="text-amber-300 font-mono">已锁定:</span>
                  <span className="font-black text-amber-200">神秘超级巨星</span>
                </div>
                <div className="text-[11px] text-amber-300/90 font-mono">
                  点击下方确认按钮，进入超巨揭幕动画揭晓身份！
                </div>
              </div>
            );
          }
          const recGridId = resolveRecommendedSlotGrid(team.players, 'attack', selectedCandidate.primaryPosition, slotIndex);
          const recMeta = PITCH_GRID_MAP[recGridId];
          const recProf = evaluatePositionProficiency(selectedCandidate.primaryPosition, recGridId);
          const recPosName = formatPositionWithZh(recMeta?.code);
          return (
            <div className="px-3 py-2 rounded-xl bg-slate-900/90 border border-slate-700/80 flex items-center justify-between gap-2 flex-wrap text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-mono">已选:</span>
                <span className="font-black text-white">{selectedCandidate.standardName}</span>
                <span className="text-slate-500">|</span>
                <span className="text-slate-400">擅长:</span>
                <span className="font-mono font-bold text-amber-300">
                  {formatPositionWithZh(selectedCandidate.primaryPosition)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">落位:</span>
                <span className="font-bold text-white">{recPosName}</span>
                <span className="text-slate-500">·</span>
                <span
                  className={`font-mono font-black ${
                    recProf.level === 'NATURAL'
                      ? 'text-emerald-400'
                      : recProf.level === 'FAMILIAR'
                      ? 'text-amber-400'
                      : recProf.level === 'UNFAMILIAR'
                      ? 'text-orange-400'
                      : 'text-rose-400'
                  }`}
                >
                  {recProf.level === 'NATURAL' ? '★ 本职' : ''}{recProf.shortLabel} {recProf.score}%
                </span>
                <span className="text-[11px] text-slate-400 hidden sm:inline">({recProf.description})</span>
              </div>
            </div>
          );
        })()}
        </div>

        {/* 底部固定操作栏 */}
        <div className="shrink-0 pt-2 border-t border-slate-800/80 flex flex-col gap-1.5">
          {/* 胜场换人特权跳过 */}
          {isRedeem && (
            <div className="flex items-center justify-between text-xs px-1">
              <span className="text-[10px] text-amber-400 font-mono">
                ★ 擂主胜场换人特权
              </span>
              <button
                type="button"
                onClick={async () => {
                  await skipRedeemDraw();
                  onClose();
                }}
                className="text-[10px] text-slate-400 hover:text-amber-300 transition-colors underline underline-offset-2"
              >
                跳过本次换人特权 →
              </button>
            </div>
          )}

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* 重 Roll 球员 */}
            <button
              type="button"
              disabled={isSuperstarCategory || isRollingPlayers || isRollingCategory || submitting}
              onClick={handleRerollPlayers}
              title={isSuperstarCategory ? '抽到【超级球星】词条后球员唯一，不可重新随机球员，仅可随机词条' : undefined}
              className={`px-2.5 sm:px-3 py-2 rounded-xl border text-xs font-black shadow-md transition-all flex items-center justify-center gap-1 shrink-0 active:scale-95 disabled:opacity-50 ${
                isChampion
                  ? 'bg-gradient-to-r from-amber-500/20 via-yellow-500/20 to-amber-500/20 hover:from-amber-500/30 hover:to-yellow-500/30 border-amber-500/60 text-amber-200'
                  : 'bg-gradient-to-r from-cyan-500/20 via-blue-500/20 to-cyan-500/20 hover:from-cyan-500/30 hover:to-blue-500/30 border-cyan-500/60 text-cyan-200'
              }`}
            >
              {isSuperstarCategory ? (
                <span>🔒 超巨唯一·不可换人</span>
              ) : (
                <>
                  <span>🔄 {isRollingPlayers ? '刷新中' : '换一批(10人)'}</span>
                  {renderQuotaBadge(playerRerollsLeft)}
                </>
              )}
            </button>

            {/* 取消 */}
            <button
              type="button"
              onClick={onClose}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition-colors shrink-0"
            >
              取消
            </button>

            {/* 确认签约入阵 */}
            <button
              type="button"
              disabled={!selectedCandidate || submitting || isRollingCategory || isRollingPlayers}
              onClick={() => selectedCandidate && void handleConfirmPick(selectedCandidate)}
              className={`flex-1 py-2 px-2 sm:px-3 rounded-xl text-xs font-black shadow-lg transition-transform active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed truncate text-center ${
                isChampion
                  ? 'bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 text-slate-950 shadow-amber-500/20'
                  : 'bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 text-slate-950 shadow-emerald-500/20'
              }`}
            >
              {submitting
                ? '签约中...'
                : selectedCandidate
                ? (isSuperstarCategory || selectedCandidate.isSuperstar
                    ? '✨ 确认【神秘超级巨星】入阵（揭晓身份）'
                    : `确认【${selectedCandidate.standardName}】入阵`)
                : '请选球员'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

