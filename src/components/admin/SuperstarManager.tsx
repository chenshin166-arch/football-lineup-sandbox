import React, { useState } from 'react';
import { useMatchStore } from '../../store/useMatchStore';
import { Crown, AlertTriangle, Plus, Trash2, Search, Sparkles } from 'lucide-react';

export const SuperstarManager: React.FC = () => {
  const { adminState, updateSuperstarLimit, addSuperstar, removeSuperstar } = useMatchStore();
  const limit = adminState?.superstarLimit ?? 2;
  const superstars = adminState?.superstars ?? [];

  const [inputLimit, setInputLimit] = useState<number>(limit);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [limitSaving, setLimitSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sync limit when adminState changes and user hasn't diverged
  React.useEffect(() => {
    setInputLimit(limit);
  }, [limit]);

  const champSuperstars = adminState?.championTeam.players.filter((p) => p.isSuperstar).length ?? 0;
  const challSuperstars = adminState?.challengerTeam.players.filter((p) => p.isSuperstar).length ?? 0;
  const champExceeded = champSuperstars > limit;
  const challExceeded = challSuperstars > limit;

  const handleLimitChange = async (newVal: number) => {
    const val = Math.max(0, Math.min(11, newVal));
    setInputLimit(val);
    setLimitSaving(true);
    setErrorMsg(null);
    try {
      await updateSuperstarLimit(val);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新超巨上限失败');
    } finally {
      setLimitSaving(false);
    }
  };

  const handleAddSuperstar = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newPlayerName.trim();
    if (!name) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await addSuperstar(name);
      setNewPlayerName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '添加超巨失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemove = async (id: number, canonicalName: string) => {
    if (!confirm(`确认将 ${canonicalName} 从超级巨星名单中移出？`)) return;
    setErrorMsg(null);
    try {
      await removeSuperstar({ id, canonicalName });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '移除超巨失败');
    }
  };

  const filteredSuperstars = superstars.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.canonicalName.toLowerCase().includes(q) ||
      (s.englishName && s.englishName.toLowerCase().includes(q)) ||
      (s.defaultPos && s.defaultPos.toLowerCase().includes(q))
    );
  });

  return (
    <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-5 shadow-xl">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-emerald-500/20">
        <div className="flex items-center space-x-2.5">
          <img
            src="/illustrations/trophy-champion.svg"
            alt="金球奖超巨徽章"
            width={32}
            height={32}
            loading="lazy"
            className="w-8 h-8"
          />
          <div>
            <h3 className="font-display font-bold text-stadium-chalk text-sm sm:text-base flex items-center gap-1.5">
              <Crown className="w-4 h-4 text-amber-400" />
              <span>金球奖超级巨星名册与配额控制</span>
            </h3>
            <p className="text-xs text-slate-400">动态设定每队超巨上限，防止阵容强度失衡</p>
          </div>
        </div>
        <span className="text-xs px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-200 border border-amber-400/40 font-mono tabular-nums">
          共 {superstars.length} 位超巨
        </span>
      </div>

      {/* 限制滑块与警告 */}
      <div className="p-4 bg-stadium-night border border-emerald-500/20 rounded-xl mb-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <label htmlFor="superstar-limit-number" className="text-sm font-bold text-stadium-chalk">
              每队超级巨星名额上限
            </label>
            <p className="text-xs text-slate-400 mt-0.5">选人或换人时，队内超巨超出上限将被系统硬拦截</p>
          </div>
          <div className="flex items-center space-x-2">
            <input
              id="superstar-limit-number"
              type="number"
              min={0}
              max={11}
              value={inputLimit}
              onChange={(e) => handleLimitChange(Number(e.target.value))}
              aria-label="每队超级巨星名额上限数值"
              className="w-16 px-2 py-1 bg-stadium-panel border border-amber-500/40 rounded-lg text-center text-sm font-bold text-amber-300 focus:border-amber-400 tabular-nums"
            />
            <span className="text-xs text-slate-400">人 / 队</span>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <input
            id="superstar-limit-range"
            type="range"
            min={0}
            max={11}
            value={inputLimit}
            onChange={(e) => handleLimitChange(Number(e.target.value))}
            aria-label="每队超级巨星名额上限滑块"
            className="w-full accent-amber-500 cursor-pointer"
          />
          {limitSaving && <span className="text-xs text-amber-400 animate-pulse flex-shrink-0">保存中...</span>}
        </div>

        {/* 超额高亮警告 */}
        {(champExceeded || challExceeded) && (
          <div className="p-3 bg-rose-950/75 border border-rose-500/60 rounded-xl text-xs text-rose-200 flex items-start space-x-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              {champExceeded && (
                <p>
                  <strong>擂主队</strong>超巨数量已超限：
                  <span className="font-bold underline ml-1">{champSuperstars} / {limit} 超限</span>
                  ，请先换下多余超巨或调高上限！
                </p>
              )}
              {challExceeded && (
                <p>
                  <strong>挑战者队</strong>超巨数量已超限：
                  <span className="font-bold underline ml-1">{challSuperstars} / {limit} 超限</span>
                  ，请先换下多余超巨或调高上限！
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="mb-4 p-2.5 bg-rose-950/50 border border-rose-800 rounded-lg text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* 手动添加超巨 */}
      <form onSubmit={handleAddSuperstar} className="flex gap-2 mb-4">
        <input
          id="new-superstar-name"
          type="text"
          value={newPlayerName}
          onChange={(e) => setNewPlayerName(e.target.value)}
          placeholder="输入球星名称（如 齐达内 / 姆巴佩），若未收录会自动创建并设为超巨"
          aria-label="新增超级巨星名称"
          className="flex-1 px-3 py-2 bg-stadium-night border border-emerald-500/30 rounded-xl text-xs text-slate-100 placeholder-slate-500 focus:border-amber-400"
        />
        <button
          type="submit"
          disabled={submitting || !newPlayerName.trim()}
          className="px-3.5 py-2 bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-bold rounded-xl transition-colors flex items-center space-x-1.5 flex-shrink-0 shadow"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{submitting ? '添加中...' : '加入超巨池'}</span>
        </button>
      </form>

      {/* 搜索与名单展示 */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <div className="relative w-48">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-500" />
            <input
              id="filter-superstars"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="快速筛选名单..."
              aria-label="快速筛选超级巨星名单"
              className="w-full pl-8 pr-2 py-1.5 bg-stadium-night border border-emerald-500/25 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:border-amber-400"
            />
          </div>
          <span className="font-mono tabular-nums">显示 {filteredSuperstars.length} / {superstars.length}</span>
        </div>

        <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1 custom-scrollbar">
          {filteredSuperstars.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500">
              {searchQuery ? '无匹配球员' : '暂无超级巨星'}
            </div>
          ) : (
            filteredSuperstars.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between px-3 py-2 bg-stadium-night/80 hover:bg-stadium-elevated border border-emerald-500/20 rounded-xl text-xs transition-colors group"
              >
                <div className="flex items-center space-x-2">
                  <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-bold text-stadium-chalk">{s.canonicalName}</span>
                  {s.englishName && <span className="text-xs text-slate-400">{s.englishName}</span>}
                  {s.defaultPos && (
                    <span className="text-xs px-1.5 py-0.5 rounded bg-stadium-panel border border-emerald-500/30 text-emerald-300 font-mono">
                      {s.defaultPos}
                    </span>
                  )}
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded ${
                      s.era === 'LEGEND'
                        ? 'bg-amber-950/60 text-amber-300 border border-amber-800/50'
                        : 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
                    }`}
                  >
                    {s.era === 'LEGEND' ? '传奇' : '现役'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleRemove(s.id, s.canonicalName)}
                  aria-label={`移出超级巨星 ${s.canonicalName}`}
                  title="移出超级巨星名单"
                  className="p-1.5 text-slate-400 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span className="sr-only">移出</span>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

