import React, { useRef, useState } from 'react';
import type { PublicMatchState } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { evaluateMatchReadiness } from '../utils/matchReadiness';

interface MatchStartPanelProps {
  publicState: PublicMatchState;
  connected: boolean;
  onOpenCommentary: () => void;
}

export const MatchStartPanel: React.FC<MatchStartPanelProps> = ({
  publicState,
  connected,
  onOpenCommentary,
}) => {
  const startMatch = useMatchStore((s) => s.startMatch);
  const fetchState = useMatchStore((s) => s.fetchState);
  const [isStarting, setIsStarting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const startingRef = useRef(false);

  const readiness = evaluateMatchReadiness(publicState, connected);
  const isSimulating = readiness.isBusy || isStarting;

  const handleAction = async () => {
    if (isSimulating || startingRef.current) return;
    if (readiness.actionType === 'RESUME_PLAYING' || readiness.actionType === 'VIEW_REPORT') {
      onOpenCommentary();
      return;
    }
    if (!readiness.isReadyToStart) return;

    startingRef.current = true;
    try {
      setIsStarting(true);
      setLocalError(null);
      await startMatch();
      onOpenCommentary();
    } catch (err: any) {
      const msg = err instanceof Error ? err.message : String(err);
      setLocalError(msg || '开赛请求异常');
      try {
        await fetchState('stage');
      } catch {
        // 保留错误信息供重试
      }
    } finally {
      startingRef.current = false;
      setIsStarting(false);
    }
  };

  return (
    <section aria-label="主舞台开赛控制面板" className="w-full px-2.5 pt-1.5 space-y-1.5">
      <button
        type="button"
        data-testid="stage-start-match-btn"
        disabled={
          isSimulating ||
          (!readiness.isReadyToStart &&
            readiness.actionType !== "RESUME_PLAYING" &&
            readiness.actionType !== "VIEW_REPORT")
        }
        onClick={handleAction}
        aria-label={readiness.actionLabel}
        title={
          !readiness.isReadyToStart && readiness.blockingReasons.length > 0
            ? `未就绪原因：${readiness.blockingReasons.join("；")}`
            : readiness.actionLabel
        }
        className={
          "w-full min-h-11 px-3.5 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-1.5 select-none " +
          (isSimulating
            ? "bg-emerald-950/80 border border-emerald-500/40 text-emerald-300 cursor-wait"
            : readiness.actionType === "START"
            ? "bg-gradient-to-r from-emerald-400 via-teal-300 to-emerald-400 hover:from-emerald-300 hover:to-teal-200 text-slate-950 shadow-lg shadow-emerald-500/35 ring-2 ring-emerald-300/80 active:scale-95 animate-pulse"
            : readiness.actionType === "RESUME_PLAYING"
            ? "bg-gradient-to-r from-rose-600 via-red-500 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white shadow-lg shadow-rose-600/30 active:scale-95 animate-pulse"
            : readiness.actionType === "VIEW_REPORT"
            ? "bg-gradient-to-r from-amber-500 to-yellow-400 hover:from-amber-400 hover:to-yellow-300 text-slate-950 shadow-md shadow-amber-500/20 active:scale-95"
            : readiness.actionType === "DISCONNECTED"
            ? "bg-slate-900/90 border border-rose-500/40 text-rose-300/90 cursor-not-allowed shadow-sm"
            : "bg-slate-900/90 border border-amber-500/40 text-amber-200/90 hover:border-amber-500/60 cursor-not-allowed shadow-sm")
        }
      >
        {isSimulating ? (
          <>
            <span className="w-3.5 h-3.5 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin shrink-0" />
            <span>推演进行中...</span>
          </>
        ) : readiness.actionType === "START" ? (
          <>
            <span className="text-sm shrink-0">⚡</span>
            <span className="tracking-wide">开始比赛</span>
          </>
        ) : readiness.actionType === "RESUME_PLAYING" ? (
          <>
            <span className="text-xs shrink-0">📺</span>
            <span>{readiness.actionLabel}</span>
          </>
        ) : readiness.actionType === "VIEW_REPORT" ? (
          <>
            <span className="text-xs shrink-0">🏆</span>
            <span>{readiness.actionLabel}</span>
          </>
        ) : readiness.actionType === "DISCONNECTED" ? (
          <>
            <span className="text-xs shrink-0">⚠️</span>
            <span>{readiness.actionLabel}</span>
          </>
        ) : (
          <>
            <span className="text-xs shrink-0 opacity-80">⚽</span>
            <span>{readiness.actionLabel}</span>
          </>
        )}
      </button>

      {localError && (
        <div role="alert" className="bg-rose-950/60 border border-rose-500/40 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2 text-[10px] text-rose-200">
          <span className="break-words min-w-0 flex-1">❌ 开赛异常: {localError}</span>
          <button
            type="button"
            onClick={handleAction}
            disabled={isSimulating}
            className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold shrink-0"
          >
            重试
          </button>
        </div>
      )}
    </section>
  );
};
