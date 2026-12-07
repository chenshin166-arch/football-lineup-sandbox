import React, { useState, useEffect } from 'react';
import { PostMatchStats } from './PostMatchStats';
import { ATTACK_TACTIC_OPTIONS, DEFENSE_TACTIC_OPTIONS, type MatchHistoryRecord } from '../../shared/types';
import { useMatchStore } from '../store/useMatchStore';
import { generateMatchReportDataUrl } from '../utils/generateMatchReportImage';
import { renderHighlightedText } from '../utils/highlightPlayers';

export interface MatchHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  isAdmin?: boolean;
  isDouyinMode?: boolean;
}

const getAttackTacticLabel = (tactic?: string) =>
  ATTACK_TACTIC_OPTIONS.find((t) => t.value === tactic)?.label || tactic || '默认进攻';

const getDefenseTacticLabel = (tactic?: string) =>
  DEFENSE_TACTIC_OPTIONS.find((t) => t.value === tactic)?.label || tactic || '默认防守';

export const MatchHistoryModal: React.FC<MatchHistoryModalProps> = ({
  isOpen,
  onClose,
  isAdmin = false,
  isDouyinMode = true,
}) => {
  const matchHistory = useMatchStore((s) => s.matchHistory);
  const fetchHistory = useMatchStore((s) => s.fetchHistory);
  const deleteHistoryRecord = useMatchStore((s) => s.deleteHistoryRecord);

  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [previewImageUrl, setPreviewImageUrl] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState<string>('');
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [filterText, setFilterText] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      void fetchHistory();
    } else {
      setPreviewImageUrl(null);
      setPreviewTitle('');
    }
  }, [isOpen, fetchHistory]);

  if (!isOpen) return null;

  const handleGenerateReport = (record: MatchHistoryRecord) => {
    const url = generateMatchReportDataUrl({
      championName: record.championName,
      challengerName: record.challengerName,
      championStreak: record.championStreakAfter,
      championTeam: record.championTeam,
      challengerTeam: record.challengerTeam,
      report: {
        regularTimeScore: record.regularTimeScore,
        extraTimeScore: record.extraTimeScore,
        penaltyScore: record.penaltyScore,
        winner: record.winner,
        mvpPlayerName: record.mvpPlayerName,
        tacticalSummary: record.tacticalSummary,
        playerFeedbacks: record.playerFeedbacks,
        statistics: record.statistics,
      },
      narrative: record.stage2Narrative,
      createdAt: record.createdAt,
    });
    setPreviewImageUrl(url);
    setPreviewTitle(`战报-${record.championName}VS${record.challengerName}`);
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('确认删除本条历史对局存档记录吗？此操作无法撤销。')) return;
    setDeletingId(id);
    try {
      await deleteHistoryRecord(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleDownload = () => {
    if (!previewImageUrl) return;
    const a = document.createElement('a');
    a.download = `${previewTitle || '比赛战报'}-${Date.now()}.png`;
    a.href = previewImageUrl;
    a.click();
  };

  const filteredList = matchHistory.filter((item) => {
    if (!filterText.trim()) return true;
    const q = filterText.toLowerCase();
    return (
      item.championName?.toLowerCase().includes(q) ||
      item.challengerName?.toLowerCase().includes(q) ||
      item.mvpPlayerName?.toLowerCase().includes(q) ||
      item.tacticalSummary?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-5 bg-slate-950/90 backdrop-blur-xl">
      <div className={`relative w-full ${isDouyinMode ? 'max-w-[460px]' : 'max-w-5xl'} h-[92vh] bg-gradient-to-b from-slate-950 via-[#060e0a] to-slate-950 border border-amber-500/30 rounded-2xl shadow-2xl flex flex-col overflow-hidden text-slate-100`}>
        {/* 顶部标题栏 */}
        <div className="px-3.5 py-3 sm:px-5 sm:py-4 bg-slate-950/95 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2.5 flex-shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-2xl">📜</span>
            <div>
              <h2 className="text-base sm:text-lg font-black text-amber-300 tracking-wide">
                历史对局存档与全景战报库
              </h2>
              <p className="text-xs text-slate-400">
                共收录 {matchHistory.length} 场历史对战纪录 · 支持一键重绘高清赛后长图
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              aria-label="搜索历史对局"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="搜索擂主/挑战者/MVP..."
              className="px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-400 w-36 sm:w-56"
            />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            >
              <span className="text-lg leading-none font-bold">✕</span>
            </button>
          </div>
        </div>

        {/* 对局列表滚动区 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 custom-scrollbar bg-slate-950/50">
          {filteredList.length === 0 ? (
            <div className="text-center py-24 text-slate-500 text-sm">
              {matchHistory.length === 0 ? '暂无历史对局存档，赛事实况结算后将自动记录于此。' : '未找到匹配的历史对局记录。'}
            </div>
          ) : (
            filteredList.map((record) => {
              const isExpanded = expandedId === record.id;
              const isChamp = record.winner === 'CHAMPION';
              return (
                <div
                  key={record.id}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 overflow-hidden shadow-lg hover:border-amber-500/40 transition-colors"
                >
                  {/* 概要行 */}
                  <div className="p-3 sm:p-4 flex flex-col gap-2.5 bg-slate-950/40">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] sm:text-xs text-slate-400">
                        {record.createdAt ? new Date(record.createdAt).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : `#${record.id}`}
                        </span>
                        <span className="text-[10px] sm:text-xs px-1.5 py-0.2 sm:px-2 sm:py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold">
                        🔥 {record.championStreakAfter} 连胜
                        </span>
                      </div>
                      <span className={`px-2 py-0.5 rounded font-bold text-[11px] ${isChamp ? 'bg-rose-500/20 text-rose-300' : 'bg-cyan-500/20 text-cyan-300'}`}>
                        {isChamp ? '🏆 擂主胜' : '👑 挑战者胜'}
                      </span>
                    </div>

                    {/* 对战双方与比分 */}
                    <div className="flex items-center justify-between gap-1.5 bg-slate-900/80 px-2.5 py-2 rounded-xl border border-slate-800">
                      <span className="text-xs sm:text-sm font-bold text-rose-400 truncate flex-1 text-left min-w-0">
                        {record.championName}
                      </span>
                      <div className="px-2.5 py-0.5 rounded bg-black/80 border border-slate-700 font-mono font-black text-amber-300 text-sm sm:text-base tabular-nums shrink-0 text-center">
                        {record.regularTimeScore.champion} : {record.regularTimeScore.challenger}
                        {record.extraTimeScore && (
                          <div className="text-[9px] text-slate-400 font-normal">
                            (加时 {record.extraTimeScore.champion}:{record.extraTimeScore.challenger})
                          </div>
                        )}
                        {record.penaltyScore && (
                          <div className="text-[9px] text-purple-400 font-normal">
                            (点球 {record.penaltyScore.champion}:{record.penaltyScore.challenger})
                          </div>
                        )}
                      </div>
                      <span className="text-xs sm:text-sm font-bold text-cyan-400 truncate flex-1 text-right min-w-0">
                        {record.challengerName}
                      </span>
                    </div>

                    {/* MVP 与操作按钮组 */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold text-[11px] truncate flex items-center gap-1 min-w-0">
                        <span>👑</span>
                        <span className="truncate">MVP: {record.mvpPlayerName}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleGenerateReport(record)}
                        className="px-2 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-black text-xs shadow-md transition-transform duration-150 active:scale-95 flex items-center gap-1"
                      >
                        <span>📸</span>
                        <span>长图</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : record.id)}
                        className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 transition-colors"
                      >
                        {isExpanded ? '收起 ▲' : '详情 ▼'}
                      </button>
                      {isAdmin && (
                        <button
                          type="button"
                          disabled={deletingId === record.id}
                          onClick={() => void handleDelete(record.id)}
                          className="px-1.5 py-1 rounded bg-rose-950/60 border border-rose-500/40 text-rose-300 hover:bg-rose-900/60 text-xs transition-colors"
                        >
                          {deletingId === record.id ? '...' : '🗑️'}
                        </button>
                      )}
                      </div>
                    </div>
                  </div>

                  {/* 展开的详情面板 */}
                  {isExpanded && (
                    <div className="p-4 border-t border-slate-800/80 bg-slate-950/80 space-y-4 text-xs">
                      <PostMatchStats key={record.id} championName={record.championName}
                        challengerName={record.challengerName} report={record} compact={isDouyinMode} />
                      <div>
                        <h4 className="text-amber-300 font-bold mb-2 flex items-center gap-1.5">
                          <span>⚽</span>
                          <span>双方首发阵容与攻防战术</span>
                        </h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          <div className="p-3 rounded-lg bg-rose-950/20 border border-rose-500/30 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1 pb-1.5 border-b border-rose-500/20">
                              <span className="font-bold text-rose-400">🔴 {record.championName}</span>
                              <div className="flex items-center gap-1 text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-rose-900/60 border border-rose-500/40 text-rose-200">
                                  进攻: {getAttackTacticLabel(record.championTeam?.attackTactic)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                  防守: {getDefenseTacticLabel(record.championTeam?.defenseTactic)}
                                </span>
                              </div>
                            </div>
                            <div className="space-y-1">
                              {record.championTeam?.players?.map((p, pIdx) => (
                                <div key={p.slotIndex ?? pIdx} className="flex items-center justify-between text-[11px] py-0.5 px-1.5 rounded bg-slate-900/50">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="px-1 py-0.2 rounded bg-slate-800 text-amber-300 font-mono font-bold text-[10px] shrink-0">
                                      {p.positionLabel || 'SUB'}
                                    </span>
                                    <span className="text-slate-100 font-medium truncate flex items-center gap-1">
                                      {p.canonicalName}
                                      {p.isSuperstar && <span className="text-amber-400 font-bold text-[10px]" title="超级巨星">★</span>}
                                    </span>
                                  </div>
                                  {p.drawnTag && <span className="text-[10px] text-slate-400 px-1 py-0.2 rounded bg-slate-950 border border-slate-800 shrink-0">{p.drawnTag}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="p-3 rounded-lg bg-cyan-950/20 border border-cyan-500/30 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-1 pb-1.5 border-b border-cyan-500/20">
                              <span className="font-bold text-cyan-400">🔵 {record.challengerName}</span>
                              <div className="flex items-center gap-1 text-[10px]">
                                <span className="px-1.5 py-0.5 rounded bg-cyan-900/60 border border-cyan-500/40 text-cyan-200">
                                  进攻: {getAttackTacticLabel(record.challengerTeam?.attackTactic)}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300">
                                  防守: {getDefenseTacticLabel(record.challengerTeam?.defenseTactic)}
                                </span>
                              </div>
                            </div>
                            <div className="space-y-1">
                              {record.challengerTeam?.players?.map((p, pIdx) => (
                                <div key={p.slotIndex ?? pIdx} className="flex items-center justify-between text-[11px] py-0.5 px-1.5 rounded bg-slate-900/50">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="px-1 py-0.2 rounded bg-slate-800 text-cyan-300 font-mono font-bold text-[10px] shrink-0">
                                      {p.positionLabel || 'SUB'}
                                    </span>
                                    <span className="text-slate-100 font-medium truncate flex items-center gap-1">
                                      {p.canonicalName}
                                      {p.isSuperstar && <span className="text-amber-400 font-bold text-[10px]" title="超级巨星">★</span>}
                                    </span>
                                  </div>
                                  {p.drawnTag && <span className="text-[10px] text-slate-400 px-1 py-0.2 rounded bg-slate-950 border border-slate-800 shrink-0">{p.drawnTag}</span>}
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div>
                        <h4 className="text-amber-300 font-bold mb-1">📋 战术对抗深度复盘</h4>
                        <p className="text-slate-300 leading-relaxed bg-slate-900/60 p-3 rounded-lg border border-slate-800">
                          {renderHighlightedText(record.tacticalSummary, {
                            championTeam: record.championTeam,
                            challengerTeam: record.challengerTeam,
                            mvpPlayerName: record.mvpPlayerName,
                          })}
                        </p>
                      </div>

                      <div>
                        <h4 className="text-amber-300 font-bold mb-2">📊 双方 22 人赛后评分</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                          {/* 擂主 11 人 */}
                          <div className="p-3 rounded-lg bg-rose-950/20 border border-rose-500/30 space-y-1.5">
                            <div className="font-bold text-rose-400 pb-1 border-b border-rose-500/20">
                              🔴 {record.championName}
                            </div>
                            {record.playerFeedbacks?.filter((p) => p.side === 'CHAMPION').map((pf, pIdx) => (
                              <div key={pIdx} className="flex items-center justify-between text-[11px] py-0.5">
                                <span className="text-slate-200">{pf.playerName}</span>
                                <span className="font-mono font-bold text-amber-300">{pf.rating.toFixed(1)}分</span>
                              </div>
                            ))}
                          </div>
                          {/* 挑战者 11 人 */}
                          <div className="p-3 rounded-lg bg-cyan-950/20 border border-cyan-500/30 space-y-1.5">
                            <div className="font-bold text-cyan-400 pb-1 border-b border-cyan-500/20">
                              🔵 {record.challengerName}
                            </div>
                            {record.playerFeedbacks?.filter((p) => p.side === 'CHALLENGER').map((pf, pIdx) => (
                              <div key={pIdx} className="flex items-center justify-between text-[11px] py-0.5">
                                <span className="text-slate-200">{pf.playerName}</span>
                                <span className="font-mono font-bold text-amber-300">{pf.rating.toFixed(1)}分</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* 战报长图全景预览与下载弹窗 */}
      {previewImageUrl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/95 backdrop-blur-2xl">
          <div className="relative w-full max-w-2xl h-[95vh] bg-slate-950 border border-amber-500/50 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            {/* 预览顶栏 */}
            <div className="px-4 py-3 bg-slate-900 border-b border-amber-500/30 flex items-center justify-between gap-3 flex-shrink-0">
              <div className="flex items-center gap-2">
                <span className="text-lg">📸</span>
                <span className="font-bold text-sm text-amber-300 truncate max-w-xs sm:max-w-md">
                  {previewTitle} · 1080P 高清战报长图
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs shadow-lg transition-transform active:scale-95 flex items-center gap-1.5"
                >
                  <span>⬇️</span>
                  <span>一键下载 PNG</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewImageUrl(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                >
                  ✕
                </button>
              </div>
            </div>

            {/* 图像滚动区 */}
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar flex justify-center bg-slate-900/40">
              <img
                src={previewImageUrl}
                alt="赛后战报长图"
                className="w-full max-w-lg rounded-xl shadow-2xl border border-slate-800"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
