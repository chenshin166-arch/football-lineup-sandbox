import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import type { MatchHighlightEvent } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { PitchTrajectoryView } from './PitchTrajectoryView';
import { MatchHistoryModal } from './MatchHistoryModal';
import { PostMatchStats } from './PostMatchStats';
import { generateMatchReportDataUrl } from '../utils/generateMatchReportImage';
import { renderHighlightedText, buildPlayerHighlightMap } from '../utils/highlightPlayers';

interface LiveCommentaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isDouyinMode?: boolean;
}

type TimelineItem =
  | { type: 'INTRO'; text: string }
  | { type: 'HALF_TIME'; text: string }
  | { type: 'FULL_TIME_SUMMARY'; text: string }
  | { type: 'EVENT'; event: MatchHighlightEvent };

export const LiveCommentaryModal: React.FC<LiveCommentaryModalProps> = ({
  isOpen,
  onClose,
  isDouyinMode = true,
}) => {
  const publicState = useMatchStore((s) => s.publicState);
  const finishPlayback = useMatchStore((s) => s.finishPlayback);
  const settleMatch = useMatchStore((s) => s.settleMatch);
  const fetchState = useMatchStore((s) => s.fetchState);

  const narrative = publicState?.stage2Narrative;
  const finalReport = publicState?.finalReport;
  const isFinished = publicState?.status === 'FINISHED';

  const [playbackIndex, setPlaybackIndex] = useState<number>(0);
  const [subStepIndex, setSubStepIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [speed, setSpeed] = useState<'0.5x' | '1x' | '2x' | '4x'>('1x');
  const [settling, setSettling] = useState(false);
  const [settleError, setSettleError] = useState<string | null>(null);
  const [isFinishing, setIsFinishing] = useState<boolean>(false);
  const [finishError, setFinishError] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<MatchHighlightEvent | null>(null);
  const [isManualEventSelected, setIsManualEventSelected] = useState<boolean>(false);
  const [showPitch, setShowPitch] = useState<boolean>(true);
  const [previewReportUrl, setPreviewReportUrl] = useState<string | null>(null);
  const [previewReportTitle, setPreviewReportTitle] = useState<string>('');
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);
  const [ratingViewMode, setRatingViewMode] = useState<'PK' | 'CHAMPION' | 'CHALLENGER'>('PK');
  const [postMatchView, setPostMatchView] = useState<'STATS' | 'REPORT'>('STATS');
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastMatchKeyRef = useRef<string>('');
  const isFinishingRef = useRef<boolean>(false);
  const isSettlingRef = useRef<boolean>(false);

  // 拼接线性时间轴
  const timeline: TimelineItem[] = useMemo(() => {
    if (!narrative) return [];
    const list: TimelineItem[] = [];
    if (narrative.preMatchIntro) list.push({ type: 'INTRO', text: narrative.preMatchIntro });
    narrative.firstHalfEvents?.forEach((e) => list.push({ type: 'EVENT', event: e }));
    if (narrative.halfTimeSummary) list.push({ type: 'HALF_TIME', text: narrative.halfTimeSummary });
    narrative.secondHalfEvents?.forEach((e) => list.push({ type: 'EVENT', event: e }));
    narrative.extraTimeEvents?.forEach((e) => list.push({ type: 'EVENT', event: e }));
    narrative.penaltyShootoutEvents?.forEach((e) => list.push({ type: 'EVENT', event: e }));
    if (narrative.fullTimeSummary) list.push({ type: 'FULL_TIME_SUMMARY', text: narrative.fullTimeSummary });
    return list;
  }, [narrative]);

  const champFeedbacks = useMemo(() => {
    if (!finalReport?.playerFeedbacks) return [];
    return finalReport.playerFeedbacks
      .filter((pf) => pf.side === 'CHAMPION')
      .slice()
      .sort((a, b) => b.rating - a.rating);
  }, [finalReport]);

  const challFeedbacks = useMemo(() => {
    if (!finalReport?.playerFeedbacks) return [];
    return finalReport.playerFeedbacks
      .filter((pf) => pf.side === 'CHALLENGER')
      .slice()
      .sort((a, b) => b.rating - a.rating);
  }, [finalReport]);

  const champAvgRating = useMemo(() => {
    if (champFeedbacks.length === 0) return '0.0';
    const sum = champFeedbacks.reduce((acc, p) => acc + p.rating, 0);
    return (sum / champFeedbacks.length).toFixed(1);
  }, [champFeedbacks]);

  const challAvgRating = useMemo(() => {
    if (challFeedbacks.length === 0) return '0.0';
    const sum = challFeedbacks.reduce((acc, p) => acc + p.rating, 0);
    return (sum / challFeedbacks.length).toFixed(1);
  }, [challFeedbacks]);

  const renderCompactPlayerFeedback = (pf: typeof champFeedbacks[0], idx: number) => {
    const isMvp = pf.playerName === finalReport?.mvpPlayerName;
    return (
      <div
        key={idx}
        className={`p-1.5 rounded-lg border text-xs flex flex-col justify-between transition-colors ${
          isMvp
            ? 'bg-amber-500/20 border-amber-400 shadow-[0_0_10px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/50'
            : pf.side === 'CHAMPION'
            ? 'bg-rose-950/30 border-rose-500/30'
            : 'bg-cyan-950/30 border-cyan-500/30'
        }`}
      >
        <div className="flex items-center justify-between gap-1 mb-0.5">
          <span className="font-bold text-white text-[11px] truncate flex items-center gap-0.5">
            {isMvp && <span className="text-[10px]">👑</span>}
            {pf.playerName}
          </span>
          <span
            className={`font-mono font-black px-1.5 py-0.2 rounded text-[10px] tabular-nums shrink-0 ${
              isMvp
                ? 'bg-amber-400 text-slate-950'
                : pf.rating >= 8.0
                ? 'bg-amber-500/30 text-amber-300 border border-amber-400/60'
                : pf.rating >= 7.0
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {Number(pf.rating ?? 0).toFixed(1)}
          </span>
        </div>
        <div className="text-[10px] text-slate-300 font-medium truncate">{pf.keyStatsSummary}</div>
      </div>
    );
  };

  const renderPlayerFeedback = (pf: typeof champFeedbacks[0], idx: number) => {
    const isMvp = pf.playerName === finalReport?.mvpPlayerName;
    return (
      <div
        key={idx}
        className={`p-2.5 rounded-xl border text-xs transition-colors duration-150 ${
          isMvp
            ? 'bg-gradient-to-r from-amber-500/25 via-yellow-500/15 to-slate-900 border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.25)] ring-1 ring-amber-400/50'
            : pf.side === 'CHAMPION'
            ? 'bg-rose-950/20 border-rose-500/30 hover:border-rose-500/50'
            : 'bg-cyan-950/20 border-cyan-500/30 hover:border-cyan-500/50'
        }`}
      >
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-white text-xs sm:text-sm">{pf.playerName}</span>
            {isMvp && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black text-[10px] tracking-wide flex items-center gap-0.5">
                <span>👑</span>
                <span>全场 MVP</span>
              </span>
            )}
          </div>
          <span
            className={`font-mono font-black px-2 py-0.5 rounded text-xs tabular-nums ${
              isMvp
                ? 'bg-amber-400 text-slate-950 shadow-sm'
                : pf.rating >= 8.0
                ? 'bg-amber-500/20 text-amber-300 border border-amber-400/80 shadow-[0_0_8px_rgba(245,158,11,0.25)]'
                : pf.rating >= 7.0
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {Number(pf.rating ?? 0).toFixed(1)} 分
          </span>
        </div>
        <div className="text-[11px] text-slate-200 font-semibold mb-0.5">{pf.keyStatsSummary}</div>
        <div className="text-[10px] text-slate-400 line-clamp-2 leading-relaxed">
          {renderHighlightedText(pf.performanceNote, {
            championTeam: publicState?.championTeam,
            challengerTeam: publicState?.challengerTeam,
            mvpPlayerName: finalReport?.mvpPlayerName,
          })}
        </div>
      </div>
    );
  };

  const matchIdentifier = useMemo(() => {
    if (!narrative) return '';
    const { fullTimeSummary: _omitted, ...coreNarrative } = narrative;
    return JSON.stringify(coreNarrative);
  }, [narrative]);

  useEffect(() => {
    setPostMatchView('STATS');
    setPreviewReportUrl(null);
    setPreviewReportTitle('');
    setIsManualEventSelected(false);
    setSelectedEvent(null);
    setSubStepIndex(0);
  }, [matchIdentifier]);

  useEffect(() => {
    if (!isOpen) {
      setPreviewReportUrl(null);
      setPreviewReportTitle('');
      setIsManualEventSelected(false);
      setSelectedEvent(null);
      setSubStepIndex(0);
    }
  }, [isOpen]);

  // 当对局重置回筹备阶段时，清空上场比赛标识以保证新对局（即便同名同词条）也能正常初始化
  useEffect(() => {
    if (publicState?.status === 'DRAFTING') {
      lastMatchKeyRef.current = '';
    }
  }, [publicState?.status]);

  // 如果已经完赛，默认全部展开
  useEffect(() => {
    if (!isOpen) return;
    if (isFinished && timeline.length > 0) {
      setPlaybackIndex(timeline.length);
      if (matchIdentifier) {
        lastMatchKeyRef.current = matchIdentifier;
      }
    }
  }, [isOpen, isFinished, timeline.length, matchIdentifier]);

  // 当进入 STAGE2_PLAYING 且为真正的新比赛时重置，避免 SSE 刷新导致重复从头播放
  useEffect(() => {
    if (publicState?.status === 'STAGE2_PLAYING' && matchIdentifier) {
      if (lastMatchKeyRef.current !== matchIdentifier) {
        lastMatchKeyRef.current = matchIdentifier;
        setPlaybackIndex(1);
        setSubStepIndex(0);
        setIsPaused(false);
        setFinishError(null);
        setSettleError(null);
      }
    }
  }, [publicState?.status, matchIdentifier]);

  const executeFinishPlayback = useCallback(async () => {
    if (isFinishingRef.current || isFinished) return;
    isFinishingRef.current = true;
    setIsFinishing(true);
    setFinishError(null);
    try {
      await finishPlayback();
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : typeof err === 'string' ? err : '完赛同步失败，请重试';
      try {
        await fetchState('stage');
        const refreshed = useMatchStore.getState().publicState;
        if (refreshed?.status === 'FINISHED') {
          return;
        }
        if (refreshed?.status === 'DRAFTING') {
          onClose();
          return;
        }
      } catch {
        // 保持原真实失败
      }
      setFinishError(errorMsg);
    } finally {
      isFinishingRef.current = false;
      setIsFinishing(false);
    }
  }, [isFinished, finishPlayback, fetchState, onClose]);

  // 自动播放推演与对抗子步骤联动
  useEffect(() => {
    if (!isOpen || isFinished || isPaused || timeline.length === 0) return;
    if (playbackIndex > timeline.length) return;
    if (playbackIndex === timeline.length && (isFinishing || Boolean(finishError))) return;

    const currentItem = playbackIndex > 0 ? timeline[playbackIndex - 1] : null;
    const currentEvent = currentItem && currentItem.type === 'EVENT' ? currentItem.event : null;
    const eventSteps = currentEvent?.actionSteps || [];
    const hasSteps = eventSteps.length > 0;
    const maxSubStep = currentEvent?.eventType === 'DUEL_HIGHLIGHT' ? Math.max(0, eventSteps.length - 1) : eventSteps.length;
    const isMidStep = hasSteps && subStepIndex < maxSubStep;

    const baseInterval = isMidStep ? 2200 : 3800;
    const speedMult = speed === '0.5x' ? 1.6 : speed === '1x' ? 1 : speed === '2x' ? 0.55 : 0.28;
    const intervalTime = Math.round(baseInterval * speedMult);

    const timer = setTimeout(() => {
      if (isMidStep) {
        setSubStepIndex((prev) => prev + 1);
      } else if (playbackIndex < timeline.length) {
        setSubStepIndex(0);
        setPlaybackIndex((prev) => prev + 1);
      } else if (playbackIndex === timeline.length && !isFinished) {
        void executeFinishPlayback();
      }
    }, intervalTime);
    return () => clearTimeout(timer);
  }, [
    isOpen,
    isFinished,
    isPaused,
    playbackIndex,
    subStepIndex,
    timeline.length,
    speed,
    isFinishing,
    finishError,
    executeFinishPlayback,
  ]);

  // 自动滚动到底部
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = isFinished ? 0 : scrollRef.current.scrollHeight;
    }
  }, [playbackIndex, isFinished, postMatchView]);

  const visibleItems = useMemo(
    () => timeline.slice(0, playbackIndex),
    [timeline, playbackIndex]
  );
  const progressPercent =
    timeline.length > 0 ? Math.min(100, Math.round((playbackIndex / timeline.length) * 100)) : 0;

  // 获取最新已播放到的高光事件（必须在条件 return 之前调用，保证 React Hooks 顺序恒定）
  const latestEvent = useMemo(() => {
    if (visibleItems.length > 0) {
      const current = visibleItems[visibleItems.length - 1];
      if (current && (current.type === 'INTRO' || current.type === 'HALF_TIME')) {
        return null;
      }
    }
    for (let i = visibleItems.length - 1; i >= 0; i--) {
      const it = visibleItems[i];
      if (it && it.type === 'EVENT') return it.event;
    }
    return null;
  }, [visibleItems]);

  const currentSubtitle = useMemo(() => {
    if (timeline.length === 0 || playbackIndex === 0) return '';
    const idx = Math.min(timeline.length - 1, Math.max(0, playbackIndex - 1));
    const item = timeline[idx];
    if (!item) return '';
    if (item.type === 'INTRO') return item.text;
    if (item.type === 'HALF_TIME') return item.text;
    if (item.type === 'FULL_TIME_SUMMARY') return item.text;
    const ev = item.event;
    if (ev.actionSteps && ev.actionSteps.length > 0 && subStepIndex < ev.actionSteps.length) {
      return ev.actionSteps[subStepIndex].stepCommentary;
    }
    return ev.commentary || ev.narrative || '';
  }, [timeline, playbackIndex, subStepIndex]);

  const currentInvolvedPlayers = useMemo(() => {
    if (timeline.length === 0 || playbackIndex === 0) return [];
    const idx = Math.min(timeline.length - 1, Math.max(0, playbackIndex - 1));
    const item = timeline[idx];
    if (item && item.type === 'EVENT') {
      const ev = item.event;
      if (ev.actionSteps && ev.actionSteps.length > 0 && subStepIndex < ev.actionSteps.length) {
        const step = ev.actionSteps[subStepIndex];
        return [step.actorName, step.secondaryPlayerName, step.defenderName].filter(Boolean) as string[];
      }
      return ev.involvedPlayers || [];
    }
    return [];
  }, [timeline, playbackIndex, subStepIndex]);

  const phaseLabel = useMemo(() => {
    if (timeline.length === 0 || playbackIndex === 0) return '正赛';
    const idx = Math.min(timeline.length - 1, Math.max(0, playbackIndex - 1));
    const item = timeline[idx];
    if (!item) return '正赛';
    if (item.type === 'INTRO') return '赛前看点';
    if (item.type === 'HALF_TIME') return '中场休息';
    if (item.type === 'FULL_TIME_SUMMARY') return '终场总结';
    const phase = item.event.phase;
    if (phase === 'FIRST_HALF') return '上半场';
    if (phase === 'SECOND_HALF') return '下半场';
    if (phase === 'EXTRA_TIME') return '加时赛';
    if (phase === 'PENALTIES') return '点球决胜';
    return '正赛实况';
  }, [timeline, playbackIndex]);

  if (!isOpen || !publicState) return null;

  const activeTrajectoryEvent = isManualEventSelected && selectedEvent ? selectedEvent : latestEvent;

  const handleSelectEvent = (event: MatchHighlightEvent) => {
    setSelectedEvent(event);
    setIsManualEventSelected(true);
    setShowPitch(true);
  };

  const handleResumeLive = () => {
    setIsManualEventSelected(false);
    setSelectedEvent(null);
  };

  const handleGenerateReport = () => {
    if (!finalReport) return;
    const url = generateMatchReportDataUrl({
      championName: publicState.championTeam.managerName,
      challengerName: publicState.challengerTeam.managerName,
      championStreak: publicState.championStreak,
      championTeam: publicState.championTeam,
      challengerTeam: publicState.challengerTeam,
      report: finalReport,
      narrative: narrative,
    });
    setPreviewReportUrl(url);
    setPreviewReportTitle(`战报-${publicState.championTeam.managerName}VS${publicState.challengerTeam.managerName}`);
  };

  const handleDownloadReport = () => {
    if (!previewReportUrl) return;
    const a = document.createElement('a');
    a.download = `${previewReportTitle || '比赛战报'}-${Date.now()}.png`;
    a.href = previewReportUrl;
    a.click();
  };

  // 动态计算已播放到的最新比分与分钟数，绝不剧透
  let currentScore = { champion: 0, challenger: 0 };
  let currentMinute = 0;
  for (let i = 0; i < Math.min(timeline.length, playbackIndex); i++) {
    const it = timeline[i];
    if (it && it.type === 'EVENT' && it.event) {
      if (typeof it.event.minute === 'number') {
        currentMinute = it.event.minute;
      }
      if (i < playbackIndex - 1) {
        if (it.event.currentScore) {
          currentScore = it.event.currentScore;
        }
      } else {
        const ev = it.event;
        const steps = ev.actionSteps || [];
        if (ev.eventType === 'GOAL' && steps.length > 0 && subStepIndex < steps.length) {
          // 对抗推进子步骤阶段暂不更新进球比分
        } else if (ev.currentScore) {
          currentScore = ev.currentScore;
        }
      }
    }
  }

  const handleShowAll = async () => {
    if (isFinishing || isFinished) return;
    setPlaybackIndex(timeline.length);
    setSubStepIndex(0);
    await executeFinishPlayback();
  };

  const handlePrevStep = () => {
    setIsPaused(true);
    if (subStepIndex > 0) {
      setSubStepIndex((prev) => prev - 1);
      return;
    }
    if (playbackIndex > 1) {
      const prevItem = timeline[playbackIndex - 2];
      const prevEvent = prevItem && prevItem.type === 'EVENT' ? prevItem.event : null;
      const prevSteps = prevEvent?.actionSteps || [];
      const prevMaxSubStep =
        prevEvent?.eventType === 'DUEL_HIGHLIGHT'
          ? Math.max(0, prevSteps.length - 1)
          : prevSteps.length;
      setPlaybackIndex((prev) => prev - 1);
      setSubStepIndex(prevMaxSubStep);
    }
  };

  const handleNextStep = () => {
    setIsPaused(true);
    const currentItem = playbackIndex > 0 ? timeline[playbackIndex - 1] : null;
    const currentEvent = currentItem && currentItem.type === 'EVENT' ? currentItem.event : null;
    const eventSteps = currentEvent?.actionSteps || [];
    const hasSteps = eventSteps.length > 0;
    const maxSubStep =
      currentEvent?.eventType === 'DUEL_HIGHLIGHT'
        ? Math.max(0, eventSteps.length - 1)
        : eventSteps.length;
    if (hasSteps && subStepIndex < maxSubStep) {
      setSubStepIndex((prev) => prev + 1);
    } else if (playbackIndex < timeline.length) {
      setSubStepIndex(0);
      setPlaybackIndex((prev) => prev + 1);
    }
  };

  if (isFinished && finalReport) {
    currentScore = finalReport.extraTimeScore ?? finalReport.regularTimeScore;
  }

  let minuteDisplayText = currentMinute > 0 ? `${currentMinute}'` : '开球';
  if (isFinished) {
    const hasPenalty = Boolean(
      finalReport?.penaltyScore ||
      (narrative?.penaltyShootoutEvents && narrative.penaltyShootoutEvents.length > 0)
    );
    const hasExtraTime = Boolean(
      finalReport?.extraTimeScore ||
      (narrative?.extraTimeEvents && narrative.extraTimeEvents.length > 0)
    );
    if (hasPenalty) {
      minuteDisplayText = "120' (点球)";
    } else if (hasExtraTime) {
      minuteDisplayText = "120'";
    } else {
      minuteDisplayText = `${Math.max(90, currentMinute)}'`;
    }
  }

  const handleSettle = async () => {
    if (isSettlingRef.current || settling) return;
    isSettlingRef.current = true;
    setSettling(true);
    setSettleError(null);
    try {
      await settleMatch();
      onClose();
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : typeof err === 'string' ? err : '结算失败，请重试';
      try {
        await fetchState('stage');
        const refreshed = useMatchStore.getState().publicState;
        if (refreshed?.status === 'DRAFTING') {
          onClose();
          return;
        }
      } catch {
        // 保持原真实失败
      }
      setSettleError(errorMsg);
    } finally {
      isSettlingRef.current = false;
      setSettling(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/90 backdrop-blur-xl">
      <div className={`relative w-full ${isDouyinMode ? 'max-w-[460px] h-[96dvh]' : 'max-w-5xl h-[94vh]'} bg-gradient-to-b from-[#08130e] via-[#060c09] to-[#040806] border border-amber-500/30 rounded-2xl shadow-[0_0_50px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden text-slate-100`}>
        {!isFinished ? (
          <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
            {/* 顶部精简比分与控制栏 (高度占比 <= 12%) */}
            <div className="bg-slate-950/95 border-b border-amber-500/20 px-3 py-2 sm:px-4 sm:py-2 flex flex-col gap-1.5 shrink-0">
              <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="flex h-2 w-2 relative">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500"></span>
                  </span>
                  <span className="text-[10px] font-mono tracking-wider font-bold uppercase text-rose-400">
                    LIVE
                  </span>
                  <span className="text-slate-600 text-[10px]">|</span>
                  <span className="text-[10px] sm:text-xs font-bold text-amber-300 bg-amber-500/20 px-1.5 py-0.5 rounded border border-amber-500/30">
                    {phaseLabel}
                  </span>
                  <span className="text-xs font-mono font-bold text-white tabular-nums">
                    {minuteDisplayText}
                  </span>
                </div>

                <div className="flex-1 flex items-center justify-center gap-1 sm:gap-2 px-1 min-w-0">
                  <span className="text-rose-400 font-bold text-xs sm:text-sm truncate max-w-[70px] sm:max-w-[120px] text-right">
                    {publicState.championTeam.managerName}
                  </span>
                  <div className="px-2 sm:px-3 py-0.5 rounded-lg bg-black/80 border border-amber-400/40 font-mono text-lg sm:text-2xl font-black text-white tracking-widest tabular-nums text-center shadow-[0_0_12px_rgba(245,158,11,0.25)] shrink-0 min-w-[58px] sm:min-w-[76px]">
                    {currentScore.champion} : {currentScore.challenger}
                  </div>
                  <span className="text-cyan-400 font-bold text-xs sm:text-sm truncate max-w-[70px] sm:max-w-[120px] text-left">
                    {publicState.challengerTeam.managerName}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setHistoryOpen(true)}
                    className="px-2 py-1 rounded-lg border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-[11px] font-bold text-amber-300 transition-colors shadow-sm hidden sm:inline-flex items-center gap-0.5"
                  >
                    📜历史
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                    title="关闭实况演播室"
                  >
                    <span className="text-base leading-none font-bold">✕</span>
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-1.5 text-xs">
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsPaused((prev) => !prev)}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-bold transition-colors shadow-sm flex items-center gap-0.5 ${isPaused ? 'border-amber-400 bg-amber-500/25 text-amber-300 ring-1 ring-amber-400/50' : 'border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-slate-200'}`}
                  >
                    <span>{isPaused ? '▶ 继续' : '⏸ 暂停'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeed(speed === '1x' ? '2x' : speed === '2x' ? '4x' : speed === '4x' ? '0.5x' : '1x')}
                    className="px-2 py-0.5 rounded-md border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-[11px] font-mono font-bold text-emerald-400 transition-colors shadow-sm"
                  >
                    {speed}
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevStep}
                    title="上一幕"
                    className="px-1.5 py-0.5 rounded-md border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-[11px] font-bold text-slate-200 transition-colors shadow-sm"
                  >
                    ⏮
                  </button>
                  <button
                    type="button"
                    onClick={handleNextStep}
                    title="下一幕"
                    className="px-1.5 py-0.5 rounded-md border border-slate-700 bg-slate-800/90 hover:bg-slate-700 text-[11px] font-bold text-slate-200 transition-colors shadow-sm"
                  >
                    ⏭
                  </button>
                  <button
                    type="button"
                    disabled={isFinishing}
                    onClick={handleShowAll}
                    className="px-2.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-[11px] font-black shadow-md shadow-amber-500/20 active:scale-95 disabled:opacity-50"
                  >
                    {isFinishing ? '⏳完赛中...' : '⚡直达终场'}
                  </button>
                </div>

                <div className="flex-1 flex items-center gap-2 max-w-[200px] sm:max-w-xs ml-2">
                  <div
                    className="relative flex-1 h-2 bg-slate-900 rounded-full border border-slate-800 overflow-hidden cursor-pointer"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
                      const targetIdx = Math.max(1, Math.min(timeline.length, Math.round(ratio * timeline.length)));
                      setIsPaused(true);
                      setPlaybackIndex(targetIdx);
                      setSubStepIndex(0);
                    }}
                  >
                    <div
                      className="h-full bg-gradient-to-r from-emerald-500 via-teal-400 to-amber-400 rounded-full transition-all duration-300"
                      style={{ width: `${progressPercent}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-mono font-bold text-slate-400 tabular-nums">
                    {progressPercent}%
                  </span>
                </div>
              </div>
            </div>

            {/* 中部最大化 2D 模拟对战球场主视区 (高度占比 >= 78%) */}
            <div className="flex-1 min-h-0 w-full relative flex flex-col p-1.5 sm:p-2.5">
              <PitchTrajectoryView
                championTeam={publicState.championTeam}
                challengerTeam={publicState.challengerTeam}
                activeEvent={activeTrajectoryEvent}
                eventIndex={playbackIndex}
                currentSubStepIndex={subStepIndex}
                hideBottomCommentary={true}
                className="h-full flex-1 min-h-0"
              />
            </div>

            {/* 底部固定单条实时解说字幕栏 (高度占比约 10%, 固定高度 56px~72px) */}
            <div className="h-[60px] sm:h-[68px] min-h-[56px] max-h-[72px] bg-slate-950/95 border-t border-amber-500/30 px-3 sm:px-5 py-2 flex items-center justify-between gap-3 shrink-0 shadow-2xl z-20">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300 text-sm shrink-0">
                  🎙️
                </div>
                <div className="min-w-0 flex-1 text-xs sm:text-sm text-slate-200 leading-snug line-clamp-2">
                  {renderHighlightedText(currentSubtitle, {
                    championTeam: publicState?.championTeam,
                    challengerTeam: publicState?.challengerTeam,
                    involvedPlayers: currentInvolvedPlayers,
                    mvpPlayerName: finalReport?.mvpPlayerName,
                  })}
                </div>
              </div>
              {finishError && (
                <button
                  type="button"
                  disabled={isFinishing}
                  onClick={executeFinishPlayback}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shrink-0 shadow transition-colors"
                >
                  {isFinishing ? '重试中...' : '⚠️重试完赛'}
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
            {/* 顶部完赛大看板 */}
        <div className="bg-slate-950/95 border-b border-amber-500/20 px-3 py-2 sm:px-4 sm:py-2.5 flex items-center justify-between flex-shrink-0 gap-1.5 sm:gap-2">
          {/* 左侧：LIVE/完赛状态与分钟数 */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="flex h-2 w-2 relative">
              {!isFinished && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>}
              <span className={`relative inline-flex rounded-full h-2 w-2 ${isFinished ? 'bg-emerald-400' : 'bg-rose-500'}`}></span>
            </span>
            <span className={`text-[10px] font-mono tracking-wider font-bold uppercase ${isFinished ? 'text-emerald-300' : 'text-rose-400'}`}>
              {isFinished ? '完赛' : 'LIVE'}
            </span>
            <span className="text-slate-600 text-[10px]">|</span>
            <span className="text-xs font-mono font-bold text-amber-300 tabular-nums">
              {minuteDisplayText}
            </span>
          </div>

          {/* 中央：大号防剧透实时比分牌（擂主名 比分 挑战者名） */}
          <div className="flex-1 flex items-center justify-center gap-1 sm:gap-2 px-1 min-w-0">
            <span className="text-rose-400 font-bold text-xs sm:text-sm truncate max-w-[70px] sm:max-w-[110px] text-right">
              {publicState.championTeam.managerName}
            </span>
            <div className="px-2 sm:px-3 py-0.5 rounded bg-black/70 border border-amber-400/40 font-mono text-xl sm:text-2xl font-black text-white tracking-widest tabular-nums text-center shadow-[0_0_12px_rgba(245,158,11,0.25)] shrink-0 min-w-[64px] sm:min-w-[80px]">
              {currentScore.champion} : {currentScore.challenger}
            </div>
            <span className="text-cyan-400 font-bold text-xs sm:text-sm truncate max-w-[70px] sm:max-w-[110px] text-left">
              {publicState.challengerTeam.managerName}
            </span>
          </div>

          {/* 右侧：关闭按钮 */}
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
            title="关闭实况演播室"
          >
            <span className="sr-only">关闭实况演播室</span>
            <span className="text-base leading-none font-bold">✕</span>
          </button>
        </div>

        {isFinished && finalReport && (
          <div role="group" aria-label="赛后界面" className="grid grid-cols-2 gap-1 border-b border-slate-800 bg-slate-950 px-3 py-2 shrink-0">
            {([{ value: 'STATS', label: '赛后统计' }, { value: 'REPORT', label: '战报与评分' }] as const).map(({ value, label }) => (
              <button key={value} type="button" aria-pressed={postMatchView === value}
                onClick={() => setPostMatchView(value)}
                className={`min-h-11 rounded-lg px-3 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-300 ${postMatchView === value ? 'bg-emerald-400 text-slate-950' : 'text-slate-300 hover:bg-slate-800'}`}>
                {label}
              </button>
            ))}
          </div>
        )}

        {/* 高光事件驱动的 2D 欧冠球场轨迹动画（战报页签回放） */}
        {postMatchView === 'REPORT' && (isManualEventSelected || showPitch) && (
          <div className="relative px-3 sm:px-6 py-2.5 bg-slate-950/80 border-b border-amber-500/20 flex-shrink-0">
            <div className="flex items-center justify-between mb-1.5 text-[11px] font-mono text-slate-400">
              <div className="flex items-center gap-2">
                <span className="text-amber-400 font-bold">⚽ 欧冠转播级球场高光轨迹</span>
                {isManualEventSelected && (
                  <button
                    type="button"
                    onClick={handleResumeLive}
                    className="px-2 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-500/40 hover:bg-amber-500/35 text-[10px] font-bold flex items-center gap-1 transition-colors animate-pulse"
                  >
                    <span>🔄 重置选中高光</span>
                  </button>
                )}
              </div>
              <button
                type="button"
              onClick={() => {
                setShowPitch(false);
                setIsManualEventSelected(false);
              }}
                className="text-slate-500 hover:text-slate-300 transition-colors"
              >
              收起轨迹沙盘 ▲
              </button>
            </div>
            <PitchTrajectoryView
              championTeam={publicState.championTeam}
              challengerTeam={publicState.challengerTeam}
              activeEvent={activeTrajectoryEvent}
            eventIndex={
              isManualEventSelected && selectedEvent
                ? timeline.findIndex((t) => t.type === 'EVENT' && t.event === selectedEvent)
                : playbackIndex
            }
            />
          </div>
        )}
        {postMatchView === 'REPORT' && !isManualEventSelected && !showPitch && (
        <div className="px-4 py-1.5 bg-slate-950 border-b border-slate-800 flex justify-end flex-shrink-0">
            <button
              type="button"
              onClick={() => setShowPitch(true)}
              className="text-[11px] text-amber-400 hover:text-amber-300 font-bold flex items-center gap-1"
            >
            <span>⚽ 展开轨迹沙盘 ▼</span>
            </button>
          </div>
        )}

        {/* 实况解说滚动区 */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-3.5 custom-scrollbar bg-slate-950/40">
          {isFinished && finalReport && postMatchView === 'STATS' && (
            <PostMatchStats championName={publicState.championTeam.managerName}
              challengerName={publicState.challengerTeam.managerName} report={finalReport} compact={isDouyinMode} />
          )}
          <div hidden={isFinished && postMatchView === 'STATS'} className="space-y-3.5">

          {/* 终场完赛状态与错误重试看板 */}
          {!isFinished && playbackIndex >= timeline.length && (
            <div className="my-3 p-3 sm:p-4 rounded-xl bg-slate-900/90 border border-amber-500/30 text-xs text-slate-200 shadow-md">
              {isFinishing && (
                <div className="flex items-center justify-center gap-2 text-amber-300 font-bold py-1.5 animate-pulse">
                  <span>⏳</span>
                  <span>比赛推演已播放完毕，正在同步完赛数据并解锁战报...</span>
                </div>
              )}
              {finishError && (
                <div role="alert" className="p-3 rounded-lg bg-rose-950/80 border border-rose-500/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="text-base text-rose-400 shrink-0">⚠️</span>
                    <span className="text-rose-200 font-medium break-words leading-relaxed">
                      终场状态同步失败：{finishError}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={isFinishing}
                    onClick={executeFinishPlayback}
                    className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs shrink-0 shadow transition-colors active:scale-95 disabled:opacity-50"
                  >
                    {isFinishing ? '正在重试...' : '重新提交完赛'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 终场全景战报与 22 人评分看板 */}
          {(isFinished || playbackIndex >= timeline.length) && finalReport && (
            <div className="mt-8 pt-6 border-t border-amber-500/30 space-y-6">
              {/* 1. 冠军加冕金榜 */}
              <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-r from-amber-500/25 via-yellow-500/15 to-amber-600/25 border-2 border-amber-400/80 text-center relative overflow-hidden shadow-[0_0_30px_rgba(245,158,11,0.25)]">
                <div className="text-[11px] uppercase font-mono tracking-widest text-amber-300 font-bold">
                  CHAMPIONSHIP CORONATION · 赛事完赛加冕
                </div>
                <div className="text-xl sm:text-2xl font-black text-white mt-1.5 flex items-center justify-center gap-2">
                  <span>🏆 最终胜利者：</span>
                  <span className={finalReport.winner === 'CHAMPION' ? 'text-amber-300' : 'text-cyan-300'}>
                    {finalReport.winner === 'CHAMPION'
                      ? `${publicState.championTeam.managerName} (擂主保擂卫冕成功)`
                      : `${publicState.challengerTeam.managerName} (挑战者攻擂突围成功)`}
                  </span>
                </div>

                {/* 2. 金靴 MVP 奖牌 */}
                <div className="inline-flex items-center gap-2 mt-3 px-4 py-1.5 rounded-full bg-slate-950/80 border border-amber-400 text-amber-200 text-xs font-bold shadow-md">
                  <span>🌟 金靴 MVP 全场最佳：</span>
                  <span className="text-white text-sm font-black underline decoration-amber-400 underline-offset-4">
                    {finalReport.mvpPlayerName}
                  </span>
                </div>
              </div>

              {/* 3. 战术复盘板 */}
              <div className="p-4 sm:p-5 rounded-2xl bg-slate-950/90 border border-slate-700/80 text-xs text-slate-200 leading-relaxed shadow-lg">
                <div className="flex items-center gap-3 mb-2.5 pb-2 border-b border-slate-800">
                  <img
                    src="/illustrations/tactical-board.svg"
                    alt="战术对抗复盘战板"
                    width="60"
                    height="36"
                    loading="lazy"
                    className="w-14 h-9 object-contain shrink-0 drop-shadow-[0_0_6px_rgba(16,185,129,0.3)]"
                  />
                  <div>
                    <h4 className="font-black text-amber-300 text-sm tracking-wide">
                      战术对抗与克制深度全景复盘
                    </h4>
                    <p className="text-[10px] text-slate-400">大模型暗箱推演战术矩阵与阵型博弈透视</p>
                  </div>
                </div>
                <p className="text-slate-300 leading-relaxed pl-1">
                  {renderHighlightedText(finalReport.tacticalSummary, {
                    championTeam: publicState?.championTeam,
                    challengerTeam: publicState?.challengerTeam,
                    mvpPlayerName: finalReport?.mvpPlayerName,
                  })}
                </p>
              </div>

              {/* 4. 全场 22 人赛后评分卡 */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="text-sm font-black text-slate-100 flex items-center gap-2">
                    <span className="text-amber-400 font-mono">📊</span>
                    <span>全场 22 位首发球员赛后评分</span>
                  </h4>
                  <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-lg border border-slate-800 text-xs">
                    <button
                      type="button"
                      onClick={() => setRatingViewMode('PK')}
                      className={`px-2 py-1 rounded font-bold transition-colors ${
                        ratingViewMode === 'PK'
                          ? 'bg-amber-500 text-slate-950 shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      ⚔️ 双队PK
                    </button>
                    <button
                      type="button"
                      onClick={() => setRatingViewMode('CHAMPION')}
                      className={`px-2 py-1 rounded font-bold transition-colors ${
                        ratingViewMode === 'CHAMPION'
                          ? 'bg-rose-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      🔴 擂主详情
                    </button>
                    <button
                      type="button"
                      onClick={() => setRatingViewMode('CHALLENGER')}
                      className={`px-2 py-1 rounded font-bold transition-colors ${
                        ratingViewMode === 'CHALLENGER'
                          ? 'bg-cyan-600 text-white shadow-sm'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      🔵 挑战者详情
                    </button>
                  </div>
                </div>

                {ratingViewMode === 'PK' && (
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-1.5 p-2 sm:p-3 rounded-xl bg-slate-950/70 border border-rose-500/30">
                      <div className="flex items-center justify-between pb-1.5 border-b border-rose-500/20">
                        <span className="text-[11px] sm:text-xs font-bold text-rose-400 truncate">
                          🔴 {publicState.championTeam.managerName}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-amber-300 shrink-0">
                          均{champAvgRating}
                        </span>
                      </div>
                      <div className="space-y-1.5">{champFeedbacks.map(renderCompactPlayerFeedback)}</div>
                    </div>

                    <div className="space-y-1.5 p-2 sm:p-3 rounded-xl bg-slate-950/70 border border-cyan-500/30">
                      <div className="flex items-center justify-between pb-1.5 border-b border-cyan-500/20">
                        <span className="text-[11px] sm:text-xs font-bold text-cyan-400 truncate">
                          🔵 {publicState.challengerTeam.managerName}
                        </span>
                        <span className="text-[10px] font-mono font-bold text-amber-300 shrink-0">
                          均{challAvgRating}
                        </span>
                      </div>
                      <div className="space-y-1.5">{challFeedbacks.map(renderCompactPlayerFeedback)}</div>
                    </div>
                  </div>
                )}

                {ratingViewMode === 'CHAMPION' && (
                  <div className="space-y-2 p-3 rounded-2xl bg-slate-950/70 border border-rose-500/30">
                    <div className="flex items-center justify-between pb-2 border-b border-rose-500/20">
                      <span className="text-xs sm:text-sm font-bold text-rose-400">
                        🔴 擂主：{publicState.championTeam.managerName} ({champFeedbacks.length}人)
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-300">
                        全队均分：{champAvgRating} 分
                      </span>
                    </div>
                    <div className="space-y-2">{champFeedbacks.map(renderPlayerFeedback)}</div>
                  </div>
                )}

                {ratingViewMode === 'CHALLENGER' && (
                  <div className="space-y-2 p-3 rounded-2xl bg-slate-950/70 border border-cyan-500/30">
                    <div className="flex items-center justify-between pb-2 border-b border-cyan-500/20">
                      <span className="text-xs sm:text-sm font-bold text-cyan-400">
                        🔵 挑战者：{publicState.challengerTeam.managerName} ({challFeedbacks.length}人)
                      </span>
                      <span className="text-xs font-mono font-bold text-amber-300">
                        全队均分：{challAvgRating} 分
                      </span>
                    </div>
                    <div className="space-y-2">{challFeedbacks.map(renderPlayerFeedback)}</div>
                  </div>
                )}
              </div>

            </div>
          )}
          </div>

          {isFinished && finalReport && (
              /* 结算操作在统计与战报两个视图中均可用 */
              <div className="pt-3 pb-2 flex flex-col items-stretch justify-center gap-2 sticky bottom-0 bg-slate-950/95 backdrop-blur-md p-2 -mx-1 sm:mx-0 rounded-xl border border-slate-800/80 shadow-2xl z-20">
                {settleError && (
                  <div role="alert" className="w-full px-3 py-2 rounded-lg bg-rose-950/90 border border-rose-500/60 text-rose-200 text-xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shadow-lg">
                    <div className="flex items-start gap-1.5 min-w-0">
                      <span className="text-base text-rose-400 shrink-0">⚠️</span>
                      <span className="break-words leading-relaxed">结算失败：{settleError}</span>
                    </div>
                    <button
                      type="button"
                      disabled={settling}
                      onClick={handleSettle}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shrink-0 transition-colors active:scale-95 disabled:opacity-50"
                    >
                      {settling ? '正在重试...' : '重试结算'}
                    </button>
                  </div>
                )}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2 sm:gap-3">
                  <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                <button
                  type="button"
                  onClick={handleGenerateReport}
                  className="px-3.5 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-gradient-to-r from-amber-500 via-yellow-400 to-amber-500 hover:from-amber-400 hover:to-yellow-300 text-slate-950 font-black text-xs sm:text-sm shadow-[0_0_20px_rgba(245,158,11,0.35)] transition-transform duration-150 active:scale-95 flex items-center justify-center gap-1.5"
                >
                  <span>📸</span>
                  <span>战报长图</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(true)}
                  className="px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-300 font-bold text-xs sm:text-sm transition-colors flex items-center justify-center gap-1.5"
                >
                  <span>📜</span>
                  <span>历史对局存档</span>
                </button>
                </div>
                <button
                  type="button"
                  disabled={settling}
                  onClick={handleSettle}
                  className="w-full sm:w-auto px-5 py-2.5 sm:py-3 rounded-xl bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-black text-xs sm:text-sm shadow-[0_0_25px_rgba(16,185,129,0.35)] transition-transform duration-150 active:scale-95 disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  <span>🏁</span>
                  <span>{settling ? '正在结算并进入下一场...' : '结算并进入下一场'}</span>
                </button>
                </div>
              </div>
          )}
          </div>
        </div>
        )}
      </div>

      {/* 赛后战报长图全景预览与下载弹窗 */}
      {previewReportUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/95 backdrop-blur-2xl">
          <div className={`relative w-full ${isDouyinMode ? 'max-w-[460px]' : 'max-w-2xl'} h-[95vh] bg-slate-950 border border-amber-500/50 rounded-2xl flex flex-col overflow-hidden shadow-2xl`}>
            <div className="px-4 py-3 bg-slate-900 border-b border-amber-500/30 flex items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-lg">📸</span>
                <span className="font-bold text-sm text-amber-300 truncate max-w-xs sm:max-w-md">
                  {previewReportTitle} · 1080P 高清战报长图
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadReport}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg transition-transform active:scale-95 flex items-center gap-1.5"
                >
                  <span>⬇️</span>
                  <span>一键下载 PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewReportUrl(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar flex justify-center bg-slate-900/40">
              <img
                src={previewReportUrl}
                alt="终场赛后战报长图"
                className="w-full max-w-lg rounded-xl shadow-2xl border border-slate-800"
              />
            </div>
          </div>
        </div>
      )}

      {/* 历史对局存档弹窗 */}
      <MatchHistoryModal isOpen={historyOpen} onClose={() => setHistoryOpen(false)} isDouyinMode={isDouyinMode} />
    </div>
  );
};

