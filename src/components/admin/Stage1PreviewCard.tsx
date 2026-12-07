import React, { useState, useEffect } from 'react';
import { useMatchStore } from '../../store/useMatchStore';
import type { Stage1SimulationResult } from '../../../shared/types';
import { SimulationDiagnostics } from './SimulationDiagnostics';
import { PlayerAbilityEditor } from './PlayerAbilityEditor';
import {
  Play,
  RotateCcw,
  Sparkles,
  Trophy,
  AlertTriangle,
  CheckCircle2,
  Save,
  Radio,
  FastForward,
} from 'lucide-react';

export const Stage1PreviewCard: React.FC = () => {
  const {
    adminState,
    triggerStage1,
    updateStage1Result,
    triggerStage2,
    finishPlayback,
    settleMatch,
    fillDemoSquads,
    resetMatch,
  } = useMatchStore();

  const stage1Result = adminState?.stage1Result;
  const status = adminState?.status ?? 'DRAFTING';
  const isSim1 = adminState?.isSimulatingStage1 ?? false;
  const isSim2 = adminState?.isSimulatingStage2 ?? false;
  const limit = adminState?.superstarLimit ?? 2;

  const [draft, setDraft] = useState<Stage1SimulationResult | null>(stage1Result ?? null);
  const [selectedSide, setSelectedSide] = useState<'CHAMPION' | 'CHALLENGER'>('CHAMPION');
  const [hasExtraTime, setHasExtraTime] = useState(false);
  const [hasPenalties, setHasPenalties] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (stage1Result) {
      setDraft(JSON.parse(JSON.stringify(stage1Result)));
      setHasExtraTime(!!stage1Result.extraTimeScore);
      setHasPenalties(!!stage1Result.penaltyScore);
    } else {
      setDraft(null);
    }
  }, [stage1Result]);

  const champ = adminState?.championTeam;
  const chall = adminState?.challengerTeam;

  const champCount = champ?.players.length ?? 0;
  const champHasGk = champ?.players.some((p) => p.attackGridId === 'GK' || p.defenseGridId === 'GK') ?? false;
  const champSuperstars = champ?.players.filter((p) => p.isSuperstar).length ?? 0;
  const champExceeded = champSuperstars > limit;
  const champReady = champCount === 11 && champHasGk && !champExceeded;

  const challCount = chall?.players.length ?? 0;
  const challHasGk = chall?.players.some((p) => p.attackGridId === 'GK' || p.defenseGridId === 'GK') ?? false;
  const challSuperstars = chall?.players.filter((p) => p.isSuperstar).length ?? 0;
  const challExceeded = challSuperstars > limit;
  const challReady = challCount === 11 && challHasGk && !challExceeded;

  const bothReady = champReady && challReady;

  // 比赛分段平局与自动胜者裁定逻辑
  const regScore = draft?.regularTimeScore;
  const regTied = regScore ? regScore.champion === regScore.challenger : false;
  const etScore = draft?.extraTimeScore;
  const etTied = hasExtraTime && etScore ? etScore.champion === etScore.challenger : false;
  const penScore = draft?.penaltyScore;
  const penTied = hasPenalties && penScore ? penScore.champion === penScore.challenger : false;

  let computedWinner: 'CHAMPION' | 'CHALLENGER' | null = null;
  if (regScore && !regTied) {
    computedWinner = regScore.champion > regScore.challenger ? 'CHAMPION' : 'CHALLENGER';
  } else if (regTied && hasExtraTime && etScore && !etTied) {
    computedWinner = etScore.champion > etScore.challenger ? 'CHAMPION' : 'CHALLENGER';
  } else if (regTied && hasExtraTime && etTied && hasPenalties && penScore && !penTied) {
    computedWinner = penScore.champion > penScore.challenger ? 'CHAMPION' : 'CHALLENGER';
  }

  const isFinalTied = computedWinner === null;

  const handleFillDemo = async () => {
    setBusyAction('fillDemo');
    setLocalError(null);
    try {
      await fillDemoSquads();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '填充演示阵容失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetMatch = async () => {
    if (!confirm('确认重置当前对局？双方阵容、推演赛果与高光将被清空，连胜与词条保留。')) return;
    setBusyAction('reset');
    setLocalError(null);
    try {
      await resetMatch();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '重置失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTriggerStage1 = async () => {
    setBusyAction('stage1');
    setLocalError(null);
    try {
      await triggerStage1();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '推演比赛失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveDraft = async () => {
    if (!draft || isFinalTied || !computedWinner) return;
    setBusyAction('saveDraft');
    setLocalError(null);
    setSaveSuccess(false);
    try {
      const payload: Stage1SimulationResult = {
        ...draft,
        winner: computedWinner,
        extraTimeScore: regTied && hasExtraTime && draft.extraTimeScore ? draft.extraTimeScore : undefined,
        penaltyScore: regTied && hasExtraTime && etTied && hasPenalties && draft.penaltyScore ? draft.penaltyScore : undefined,
      };
      await updateStage1Result(payload);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 2500);
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '保存微调赛果失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTriggerStage2 = async () => {
    setBusyAction('stage2');
    setLocalError(null);
    try {
      await triggerStage2();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '启动正赛直播失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFinishPlayback = async () => {
    setBusyAction('finish');
    setLocalError(null);
    try {
      await finishPlayback();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '跳过播报失败');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSettleMatch = async () => {
    if (!confirm('确认结算本场胜负？胜者将成为新擂主或连胜+1，并进入下一场对局准备。')) return;
    setBusyAction('settle');
    setLocalError(null);
    try {
      await settleMatch();
    } catch (e) {
      setLocalError(e instanceof Error ? e.message : '结算失败');
    } finally {
      setBusyAction(null);
    }
  };

  const updatePlayerFeedback = (idx: number, patch: Partial<Stage1SimulationResult['playerFeedbacks'][0]>) => {
    if (!draft) return;
    const feedbacks = [...draft.playerFeedbacks];
    feedbacks[idx] = { ...feedbacks[idx], ...patch };
    setDraft({ ...draft, playerFeedbacks: feedbacks });
  };

  const updateDraftScores = (
    patch: {
      regularTimeScore?: { champion: number; challenger: number };
      extraTimeScore?: { champion: number; challenger: number };
      penaltyScore?: { champion: number; challenger: number };
    }
  ) => {
    if (!draft) return;
    const nextRegular = patch.regularTimeScore ?? draft.regularTimeScore;
    const nextExtra = patch.extraTimeScore !== undefined ? patch.extraTimeScore : draft.extraTimeScore;
    const nextPen = patch.penaltyScore !== undefined ? patch.penaltyScore : draft.penaltyScore;

    setDraft({
      ...draft,
      regularTimeScore: nextRegular,
      extraTimeScore: nextExtra,
      penaltyScore: nextPen,
    });
  };

  const displayError = localError || adminState?.lastSimulationError;

  return (
    <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-5 shadow-2xl space-y-6">
      {/* 顶部标题与快速操作 */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-emerald-500/20">
        <div className="flex items-center space-x-3">
          <img
            src="/illustrations/tactical-board.svg"
            alt="VAR战术推演板"
            width={56}
            height={34}
            loading="lazy"
            className="rounded-lg border border-emerald-500/40 shadow flex-shrink-0"
          />
          <div>
            <h2 className="text-base font-display font-bold text-stadium-chalk flex items-center space-x-2">
              <Radio className="w-4 h-4 text-amber-400" />
              <span>VAR 第一阶段暗箱推演与赛果裁定台</span>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-950/90 text-emerald-300 border border-emerald-500/30">
                防剧透隔离保护
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              暗箱推演双方胜负与 22 人评分表现，支持导播赛前自由微调并一键启动正赛倒推解说
            </p>
          </div>
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={handleFillDemo}
            disabled={!!busyAction}
            className="px-3.5 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-50 text-emerald-200 text-xs font-bold rounded-xl border border-emerald-500/40 transition-colors"
          >
            一键填充演示阵容
          </button>
          <button
            type="button"
            onClick={handleResetMatch}
            disabled={!!busyAction}
            className="px-3.5 py-1.5 bg-stadium-night hover:bg-rose-950/70 text-slate-300 hover:text-rose-200 border border-rose-500/30 rounded-xl text-xs font-semibold transition-colors"
          >
            重置对局
          </button>
        </div>
      </div>

      {/* 双方阵容就绪度看板 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 擂主就绪度 */}
        <div className={'p-4 rounded-2xl border ' + (champReady ? 'bg-stadium-night/90 border-emerald-500/30' : 'bg-amber-950/25 border-amber-500/40')}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-amber-300 flex items-center space-x-1.5">
              <img src="/illustrations/trophy-champion.svg" alt="擂主徽章" width={18} height={18} loading="lazy" className="w-4 h-4" />
              <span>🔴 擂主：{champ?.managerName || '未命名'}</span>
            </span>
            <span className={'text-xs px-2.5 py-0.5 rounded-full font-semibold ' + (champReady ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' : 'bg-amber-950 text-amber-300 border border-amber-700')}>
              {champReady ? '阵容已就绪' : '未满足比赛条件'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">首发人数</span>
              <span className={'font-bold ' + (champCount === 11 ? 'text-emerald-400' : 'text-amber-400')}>
                {champCount} / 11
              </span>
            </div>
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">门将 (GK)</span>
              <span className={'font-bold ' + (champHasGk ? 'text-emerald-400' : 'text-rose-400')}>
                {champHasGk ? '已上场' : '缺失门将'}
              </span>
            </div>
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">超巨占用</span>
              <span className={'font-bold ' + (champExceeded ? 'text-rose-400 underline animate-pulse' : 'text-amber-400')}>
                {champSuperstars} / {limit} {champExceeded ? '超限' : '正常'}
              </span>
            </div>
          </div>
        </div>

        {/* 挑战者就绪度 */}
        <div className={'p-4 rounded-2xl border ' + (challReady ? 'bg-stadium-night/90 border-emerald-500/30' : 'bg-amber-950/25 border-amber-500/40')}>
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-cyan-300 flex items-center space-x-1.5">
              <img src="/illustrations/crest-challenger.svg" alt="挑战者徽章" width={18} height={18} loading="lazy" className="w-4 h-4" />
              <span>🔵 挑战者：{chall?.managerName || '未命名'}</span>
            </span>
            <span className={'text-xs px-2.5 py-0.5 rounded-full font-semibold ' + (challReady ? 'bg-emerald-950 text-emerald-300 border border-emerald-700' : 'bg-amber-950 text-amber-300 border border-amber-700')}>
              {challReady ? '阵容已就绪' : '未满足比赛条件'}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">首发人数</span>
              <span className={'font-bold ' + (challCount === 11 ? 'text-emerald-400' : 'text-amber-400')}>
                {challCount} / 11
              </span>
            </div>
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">门将 (GK)</span>
              <span className={'font-bold ' + (challHasGk ? 'text-emerald-400' : 'text-rose-400')}>
                {challHasGk ? '已上场' : '缺失门将'}
              </span>
            </div>
            <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <span className="text-slate-400 block text-xs">超巨占用</span>
              <span className={'font-bold ' + (challExceeded ? 'text-rose-400 underline animate-pulse' : 'text-amber-400')}>
                {challSuperstars} / {limit} {challExceeded ? '超限' : '正常'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 球员能力编辑定制面板 */}
      <PlayerAbilityEditor
        championTeam={adminState?.championTeam}
        challengerTeam={adminState?.challengerTeam}
      />

      {/* 错误提示与重试 */}
      {displayError && (
        <div className="p-4 bg-rose-950/60 border border-rose-800 rounded-xl text-xs text-rose-300 flex items-start justify-between gap-3">
          <div className="flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">推演异常：</span>
              <span>{displayError}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleTriggerStage1}
            disabled={!bothReady || !!busyAction}
            className="px-3 py-1 bg-rose-700 hover:bg-rose-600 disabled:opacity-50 text-white font-semibold rounded shadow transition flex-shrink-0"
          >
            一键重试推演
          </button>
        </div>
      )}

      {/* 无推演结果时的启动卡片 */}
      {!draft && (
        <div className="p-8 bg-stadium-night border border-emerald-500/25 rounded-2xl text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
            <Sparkles className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-sm font-display font-bold text-stadium-chalk">尚未生成比赛推演赛果</h3>
            <p className="text-xs text-slate-400 mt-1 max-w-md mx-auto">
              双方阵容与阵型排布完成后，点击下方按钮开始比赛推演。推演完毕后前台大屏将自动进入正赛并弹出实况窗口，无需人工二次确认；亦可在赛后微调比分并重新同步大屏。
            </p>
          </div>
          <div>
            <button
              type="button"
              onClick={handleTriggerStage1}
              disabled={!bothReady || isSim1 || isSim2 || !!busyAction}
              className="px-6 py-2.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-sm rounded-xl shadow-lg transition-colors flex items-center space-x-2 mx-auto"
            >
              <Play className="w-4 h-4 fill-current" />
              <span>
                {isSim2 || busyAction === 'stage2'
                  ? '正在倒推正赛解说并推送大屏...'
                  : isSim1 || busyAction === 'stage1'
                  ? '推演计算中（推演完毕自动进入前台大屏正赛）...'
                  : '开始比赛推演（推演完毕自动进入前台大屏正赛）'}
              </span>
            </button>
            {!bothReady && (
              <p className="text-xs text-amber-400/80 mt-2">
                需双方均满编 11 人、包含门将且超巨不超限后方可启动推演（可点击上方“一键填充演示阵容”快速测试）
              </p>
            )}
          </div>
        </div>
      )}

      {/* 存在第一阶段赛果：导播微调与控制面板 */}
      {draft && (
        <div className="space-y-6">
          {/* 引擎算力与战术诊断面板 */}
          {draft.simulation && (
            <SimulationDiagnostics
              simulation={draft.simulation}
              championName={champ?.managerName}
              challengerName={chall?.managerName}
            />
          )}

          <div className="p-5 bg-stadium-night border border-amber-500/35 rounded-2xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-emerald-500/20">
              <div className="flex items-center space-x-2 text-amber-400">
                <Trophy className="w-5 h-5" />
                <span className="font-display font-bold text-sm text-stadium-chalk">VAR 赛果微调裁定控制台</span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleTriggerStage1}
                  disabled={!bothReady || !!busyAction}
                  className="px-3 py-1.5 bg-stadium-panel hover:bg-stadium-elevated text-slate-200 border border-emerald-500/30 text-xs rounded-xl transition-colors flex items-center space-x-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>重新推演第一阶段</span>
                </button>
                <button
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={!!busyAction || isFinalTied}
                  className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs rounded-xl transition-colors flex items-center space-x-1 shadow"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{busyAction === 'saveDraft' ? '保存中...' : isFinalTied ? '最终平局不可保存' : '保存微调赛果'}</span>
                </button>
              </div>
            </div>

            {saveSuccess && (
              <div className="p-2 bg-emerald-950/60 border border-emerald-800 text-emerald-300 rounded text-xs flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>赛果微调已保存至数据库！正赛倒推将以此结果为基准。</span>
              </div>
            )}

            {/* 比分设置 */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
              <div className="p-3.5 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-2">
                <span className="text-xs font-semibold text-slate-200 block">常规时间比分 (90分钟)</span>
                <div className="flex items-center justify-center space-x-3">
                  <div className="text-center">
                    <label htmlFor="s1-reg-champ" className="text-xs text-amber-300 block mb-1">擂主</label>
                    <input
                      id="s1-reg-champ"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.regularTimeScore.champion}
                      onChange={(e) =>
                        updateDraftScores({
                          regularTimeScore: { ...draft.regularTimeScore, champion: Number(e.target.value) },
                        })
                      }
                      aria-label="常规时间擂主比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                  </div>
                  <span className="text-lg font-bold text-slate-500 mt-3">:</span>
                  <div className="text-center">
                    <label htmlFor="s1-reg-chall" className="text-xs text-cyan-300 block mb-1">挑战者</label>
                    <input
                      id="s1-reg-chall"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.regularTimeScore.challenger}
                      onChange={(e) =>
                        updateDraftScores({
                          regularTimeScore: { ...draft.regularTimeScore, challenger: Number(e.target.value) },
                        })
                      }
                      aria-label="常规时间挑战者比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                  </div>
                </div>
              </div>

              {/* 加时赛比分 */}
              <div className="p-3.5 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="s1-has-et" className={'text-xs font-semibold ' + (regTied ? 'text-slate-200' : 'text-slate-500')}>
                    加时赛比分 {regTied ? '(常规平局启用)' : '(仅平局可选)'}
                  </label>
                  <input
                    id="s1-has-et"
                    type="checkbox"
                    disabled={!regTied}
                    checked={regTied && hasExtraTime}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHasExtraTime(checked);
                      const nextExtra = checked ? (draft.extraTimeScore ?? { ...draft.regularTimeScore }) : draft.extraTimeScore;
                      updateDraftScores({ extraTimeScore: nextExtra });
                    }}
                    aria-label="启用加时赛比分"
                    className="rounded accent-amber-500 disabled:opacity-40"
                  />
                </div>
                {regTied && hasExtraTime ? (
                  <div className="flex items-center justify-center space-x-3">
                    <input
                      id="s1-et-champ"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.extraTimeScore?.champion ?? draft.regularTimeScore.champion}
                      onChange={(e) =>
                        updateDraftScores({
                          extraTimeScore: {
                            champion: Number(e.target.value),
                            challenger: draft.extraTimeScore?.challenger ?? draft.regularTimeScore.challenger,
                          },
                        })
                      }
                      aria-label="加时赛擂主比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                    <span className="text-lg font-bold text-slate-500">:</span>
                    <input
                      id="s1-et-chall"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.extraTimeScore?.challenger ?? draft.regularTimeScore.challenger}
                      onChange={(e) =>
                        updateDraftScores({
                          extraTimeScore: {
                            champion: draft.extraTimeScore?.champion ?? draft.regularTimeScore.champion,
                            challenger: Number(e.target.value),
                          },
                        })
                      }
                      aria-label="加时赛挑战者比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                  </div>
                ) : (
                  <div className="text-center text-xs text-slate-500 py-3">
                    {!regTied ? '常规时间已分胜负无需加时' : '未启用加时赛'}
                  </div>
                )}
              </div>

              {/* 点球大战比分 */}
              <div className="p-3.5 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="s1-has-pen" className={'text-xs font-semibold ' + (regTied && hasExtraTime && etTied ? 'text-slate-200' : 'text-slate-500')}>
                    点球大战比分 {regTied && hasExtraTime && etTied ? '(加时平局启用)' : '(仅加时打平可选)'}
                  </label>
                  <input
                    id="s1-has-pen"
                    type="checkbox"
                    disabled={!(regTied && hasExtraTime && etTied)}
                    checked={regTied && hasExtraTime && etTied && hasPenalties}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setHasPenalties(checked);
                      const nextPen = checked ? (draft.penaltyScore ?? { champion: 4, challenger: 3 }) : draft.penaltyScore;
                      updateDraftScores({ penaltyScore: nextPen });
                    }}
                    aria-label="启用点球大战比分"
                    className="rounded accent-amber-500 disabled:opacity-40"
                  />
                </div>
                {regTied && hasExtraTime && etTied && hasPenalties ? (
                  <div className="flex items-center justify-center space-x-3">
                    <input
                      id="s1-pen-champ"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.penaltyScore?.champion ?? 4}
                      onChange={(e) =>
                        updateDraftScores({
                          penaltyScore: {
                            champion: Number(e.target.value),
                            challenger: draft.penaltyScore?.challenger ?? 3,
                          },
                        })
                      }
                      aria-label="点球大战擂主比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                    <span className="text-lg font-bold text-slate-500">:</span>
                    <input
                      id="s1-pen-chall"
                      type="number"
                      min={0}
                      max={20}
                      value={draft.penaltyScore?.challenger ?? 3}
                      onChange={(e) =>
                        updateDraftScores({
                          penaltyScore: {
                            champion: draft.penaltyScore?.champion ?? 4,
                            challenger: Number(e.target.value),
                          },
                        })
                      }
                      aria-label="点球大战挑战者比分"
                      className="w-14 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded-lg text-base font-bold text-stadium-chalk focus:border-amber-400"
                    />
                  </div>
                ) : (
                  <div className="text-center text-xs text-slate-500 py-3">
                    {!(regTied && hasExtraTime) ? '常规未平局或未进加时' : !etTied ? '加时已分胜负无需点球' : '未启用点球大战'}
                  </div>
                )}
              </div>
            </div>

            {/* 平局提醒 */}
            {isFinalTied && (
              <div className="p-3 bg-amber-950/80 border-2 border-amber-500 rounded-xl text-xs text-amber-200 flex items-start gap-2.5 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
                <AlertTriangle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="font-bold text-amber-300 flex items-center gap-2">
                    <span>⚠️ 当前最终决胜比分打平</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 font-black">
                      杯赛淘汰制必分胜负
                    </span>
                  </div>
                  <p className="text-slate-300 text-[11px] leading-relaxed">
                    当前比赛处于平局状态，无法保存赛果。若常规时间打平请勾选开启加时赛，加时赛打平请开启点球大战，并填写决胜进球比分分出胜负。
                  </p>
                </div>
              </div>
            )}

            {/* 胜者判定 (只读比分自动裁定) 与 MVP (自动生成) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  胜者归属判定 (由比分自动裁定)
                </label>
                <div className="flex gap-3">
                  <div
                    className={'flex-1 py-2 rounded-lg border text-xs font-bold flex items-center justify-center space-x-2 ' + (
                      computedWinner === 'CHAMPION'
                        ? 'bg-rose-950/80 border-rose-500 text-rose-300 shadow'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600'
                    )}
                  >
                    <span>🔴 擂主获胜 (守擂成功)</span>
                  </div>
                  <div
                    className={'flex-1 py-2 rounded-lg border text-xs font-bold flex items-center justify-center space-x-2 ' + (
                      computedWinner === 'CHALLENGER'
                        ? 'bg-sky-950/80 border-sky-500 text-sky-300 shadow'
                        : 'bg-slate-900/60 border-slate-800 text-slate-600'
                    )}
                  >
                    <span>🔵 挑战者获胜 (擂主易位)</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                  全场 MVP 球员 (自动评定)
                </label>
                <div className="w-full px-3 py-2 bg-stadium-panel border border-emerald-500/20 rounded-xl text-xs font-semibold text-amber-300 flex items-center justify-between">
                  <span>🏆 {draft.mvpPlayerName || '未评定'}</span>
                  <span className="text-[11px] text-slate-400 font-normal">基于比赛事实与评分自动计算</span>
                </div>
              </div>
            </div>

            {/* 战术复盘综述 */}
            <div>
              <label htmlFor="s1-tactical-summary" className="text-xs font-semibold text-slate-200 block mb-1.5">战术复盘综述 (可编辑)</label>
              <textarea
                id="s1-tactical-summary"
                rows={2}
                value={draft.tacticalSummary}
                onChange={(e) => setDraft({ ...draft, tacticalSummary: e.target.value })}
                placeholder="双方攻防阵型与战术克制关系内部复盘..."
                aria-label="战术复盘综述"
                className="w-full p-2.5 bg-stadium-panel border border-emerald-500/30 rounded-xl text-xs text-slate-100 focus:border-amber-400 leading-relaxed"
              />
            </div>
          </div>

          {/* 双方 22 名球员评分与表现反馈 */}
          <div className="p-4 bg-stadium-night border border-emerald-500/25 rounded-2xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-500/20">
              <div>
                <span className="text-xs font-display font-bold text-stadium-chalk">22 名首发球员赛后表现与评语微调</span>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  改比分保存后系统将根据新事实自动分配进球/助攻并重算评分与MVP；此处仅战术评语支持编辑。
                </p>
              </div>
              <div className="flex space-x-1">
                <button
                  type="button"
                  onClick={() => setSelectedSide('CHAMPION')}
                  className={'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ' + (
                    selectedSide === 'CHAMPION' ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50' : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  🔴 擂主队球员 (11人)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSide('CHALLENGER')}
                  className={'px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ' + (
                    selectedSide === 'CHALLENGER' ? 'bg-cyan-500/25 text-cyan-200 border border-cyan-400/50' : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  🔵 挑战者队球员 (11人)
                </button>
              </div>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              {draft.playerFeedbacks
                .map((fb, idx) => ({ fb, idx }))
                .filter(({ fb }) => fb.side === selectedSide)
                .map(({ fb, idx }) => (
                  <div key={idx} className="p-3 bg-stadium-panel border border-emerald-500/20 rounded-xl space-y-1.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-stadium-chalk">{fb.playerName}</span>
                      <div className="flex items-center space-x-1.5">
                        <span className="text-xs text-slate-400">评分:</span>
                        <span className="px-2 py-0.5 bg-stadium-night border border-emerald-500/30 rounded text-amber-300 font-bold tabular-nums">
                          {Number(fb.rating).toFixed(1)}
                        </span>
                      </div>
                    </div>
                    <div className="px-2.5 py-1 bg-stadium-night/70 border border-emerald-500/10 rounded-lg text-xs text-slate-300">
                      {fb.keyStatsSummary || '暂无关键事件统计'}
                    </div>
                    <textarea
                      id={'pf-note-' + idx}
                      rows={1}
                      value={fb.performanceNote}
                      onChange={(e) => updatePlayerFeedback(idx, { performanceNote: e.target.value })}
                      placeholder="战术发挥评语 (可编辑)..."
                      aria-label={fb.playerName + ' 战术发挥评语'}
                      className="w-full px-2.5 py-1 bg-stadium-night border border-emerald-500/20 rounded-lg text-xs text-slate-200 focus:border-amber-400"
                    />
                  </div>
                ))}
            </div>
          </div>

          {/* 启动第二阶段正赛直播与结算控制 */}
          <div className="pt-2 border-t border-slate-800 space-y-3">
            <button
              type="button"
              onClick={handleTriggerStage2}
              disabled={isSim2 || !!busyAction}
              className="w-full py-3 bg-gradient-to-r from-emerald-600 via-emerald-500 to-teal-500 hover:from-emerald-500 hover:to-teal-400 disabled:opacity-50 text-white font-bold text-sm rounded-xl shadow-xl transition flex items-center justify-center space-x-2"
            >
              <FastForward className="w-4 h-4" />
              <span>
                {isSim2 || busyAction === 'stage2'
                  ? '正在按比赛记录生成解说并向大屏推送...'
                  : '重新生成并同步大屏正赛解说（微调比分后可用）'}
              </span>
            </button>

            {(status === 'STAGE2_PLAYING' || status === 'FINISHED') && (
              <div className="p-3 bg-slate-950/90 border border-slate-800 rounded-lg flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex items-center space-x-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                  <span className="text-slate-300 font-medium">
                    {status === 'STAGE2_PLAYING' ? '主舞台正赛高光正在播放中' : '正赛播报已结束，战报已就绪'}
                  </span>
                </div>
                <div className="flex items-center space-x-2">
                  {status === 'STAGE2_PLAYING' && (
                    <button
                      type="button"
                      onClick={handleFinishPlayback}
                      disabled={!!busyAction}
                      className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded font-medium transition"
                    >
                      立即完成播报 (跳过动画)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleSettleMatch}
                    disabled={!!busyAction}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-slate-950 font-bold rounded shadow transition"
                  >
                    结算本场胜负并更新擂主
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Stage1PreviewCard;
