import React, { useState } from 'react';
import { useMatchStore } from '../../store/useMatchStore';
import type { DrawTagItem } from '../../../shared/types';
import { Tags, Plus, Search, Edit2, Trash2, Check, X, ToggleLeft, ToggleRight } from 'lucide-react';

export const TagPoolManager: React.FC = () => {
  const { adminState, createTag, updateTag, deleteTag } = useMatchStore();
  const allTags = adminState?.allTags ?? [];

  const [searchQuery, setSearchQuery] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);

  // Add form state
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newWeight, setNewWeight] = useState(1);
  const [newEnabled, setNewEnabled] = useState(true);

  // Edit form state
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editWeight, setEditWeight] = useState(1);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const enabledCount = allTags.filter((t) => t.enabled).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await createTag({
        name: newName.trim(),
        description: newDesc.trim(),
        weight: Number(newWeight) || 1,
        enabled: newEnabled,
      });
      setNewName('');
      setNewDesc('');
      setNewWeight(1);
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '创建词条失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (tag: DrawTagItem) => {
    setEditingId(tag.id);
    setEditName(tag.name);
    setEditDesc(tag.description);
    setEditWeight(tag.weight);
  };

  const handleSaveEdit = async (id: number) => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await updateTag(id, {
        name: editName.trim(),
        description: editDesc.trim(),
        weight: Number(editWeight) || 1,
      });
      setEditingId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '更新词条失败');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleEnabled = async (tag: DrawTagItem) => {
    setErrorMsg(null);
    try {
      await updateTag(tag.id, { enabled: !tag.enabled });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '切换词条状态失败');
    }
  };

  const handleDelete = async (tag: DrawTagItem) => {
    if (!confirm(`确认删除词条【${tag.name}】？`)) return;
    setErrorMsg(null);
    try {
      await deleteTag(tag.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '删除词条失败');
    }
  };

  const filteredTags = allTags.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
  });

  return (
    <div className="bg-stadium-panel border border-emerald-500/25 rounded-2xl p-5 shadow-xl">
      <div className="flex items-center justify-between mb-4 pb-3 border-b border-emerald-500/20">
        <div className="flex items-center space-x-2.5">
          <img
            src="/illustrations/roulette-wheel.svg"
            alt="球探抽签词条轮盘"
            width={32}
            height={32}
            loading="lazy"
            className="w-8 h-8"
          />
          <div>
            <h3 className="font-display font-bold text-stadium-chalk text-sm sm:text-base flex items-center gap-1.5">
              <Tags className="w-4 h-4 text-emerald-400" />
              <span>球探抽签词条池管理 (Scout Tag Pool)</span>
            </h3>
            <p className="text-xs text-slate-400">配置主舞台选人轮盘的主题词条、说明与抽取权重</p>
          </div>
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-xs px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-200 border border-emerald-400/40 font-mono tabular-nums">
            {enabledCount} / {allTags.length} 启用
          </span>
          <button
            type="button"
            onClick={() => setShowAddForm(!showAddForm)}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-slate-950 text-xs font-bold rounded-xl transition-colors flex items-center space-x-1 shadow"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showAddForm ? '收起表单' : '新建词条'}</span>
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="mb-4 p-2.5 bg-rose-950/50 border border-rose-800 rounded-lg text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {showAddForm && (
        <form onSubmit={handleCreate} className="p-4 bg-stadium-night border border-emerald-500/35 rounded-xl mb-4 space-y-3">
          <div className="text-xs font-semibold text-emerald-300">创建新抽取词条</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-tag-name" className="block text-xs text-slate-300 mb-1">词条名称 *</label>
              <input
                id="new-tag-name"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例如：世界杯冠军 / 意甲三强"
                aria-label="新词条名称"
                required
                className="w-full px-3 py-1.5 bg-stadium-panel border border-emerald-500/30 rounded-lg text-xs text-slate-100 focus:border-emerald-400"
              />
            </div>
            <div>
              <label htmlFor="new-tag-weight" className="block text-xs text-slate-300 mb-1">抽中权重 (默认 1)</label>
              <input
                id="new-tag-weight"
                type="number"
                min={1}
                max={100}
                value={newWeight}
                onChange={(e) => setNewWeight(Number(e.target.value))}
                aria-label="新词条抽中权重"
                className="w-full px-3 py-1.5 bg-stadium-panel border border-emerald-500/30 rounded-lg text-xs text-slate-100 focus:border-emerald-400 tabular-nums"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-tag-desc" className="block text-xs text-slate-300 mb-1">补充说明 / 选人要求</label>
            <input
              id="new-tag-desc"
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="例如：尤文图斯、AC米兰、国际米兰历史或现役效力球员"
              aria-label="新词条补充说明"
              className="w-full px-3 py-1.5 bg-stadium-panel border border-emerald-500/30 rounded-lg text-xs text-slate-100 focus:border-emerald-400"
            />
          </div>
          <div className="flex items-center justify-between pt-1">
            <label htmlFor="new-tag-enabled" className="flex items-center space-x-2 text-xs text-slate-200 cursor-pointer">
              <input
                id="new-tag-enabled"
                type="checkbox"
                checked={newEnabled}
                onChange={(e) => setNewEnabled(e.target.checked)}
                aria-label="立即启用该词条"
                className="rounded accent-emerald-500"
              />
              <span>立即启用该词条</span>
            </label>
            <div className="flex space-x-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3 py-1.5 bg-stadium-elevated hover:bg-slate-800 text-slate-200 text-xs rounded-lg transition-colors"
              >
                取消
              </button>
              <button
                type="submit"
                disabled={submitting || !newName.trim()}
                className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-slate-950 text-xs font-bold rounded-lg transition-colors"
              >
                {submitting ? '保存中...' : '确认创建'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* 搜索栏 */}
      <div className="flex items-center justify-between mb-3 text-xs">
        <div className="relative w-56">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-500" />
          <input
            id="search-tags"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="搜索词条或说明..."
            aria-label="搜索词条或说明"
            className="w-full pl-8 pr-2 py-1.5 bg-stadium-night border border-emerald-500/25 rounded-lg text-xs text-slate-100 placeholder-slate-500 focus:border-emerald-400"
          />
        </div>
        <span className="text-slate-400 font-mono tabular-nums">显示 {filteredTags.length} / {allTags.length} 个词条</span>
      </div>

      {/* 词条列表 */}
      <div className="max-h-80 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
        {filteredTags.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">
            {searchQuery ? '无匹配词条' : '词条池暂无数据'}
          </div>
        ) : (
          filteredTags.map((tag) => (
            <div
              key={tag.id}
              className={`p-3 bg-stadium-night/80 border rounded-xl transition-colors ${
                tag.enabled ? 'border-emerald-500/20 hover:border-emerald-500/40' : 'border-slate-800 opacity-60'
              }`}
            >
              {editingId === tag.id ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      id={`edit-tag-name-${tag.id}`}
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="词条名"
                      aria-label="编辑词条名称"
                      className="px-2.5 py-1 bg-stadium-panel border border-emerald-500/30 rounded text-xs text-slate-100 focus:border-emerald-400"
                    />
                    <input
                      id={`edit-tag-desc-${tag.id}`}
                      type="text"
                      value={editDesc}
                      onChange={(e) => setEditDesc(e.target.value)}
                      placeholder="词条描述"
                      aria-label="编辑词条描述"
                      className="px-2.5 py-1 bg-stadium-panel border border-emerald-500/30 rounded text-xs text-slate-100 focus:border-emerald-400"
                    />
                    <input
                      id={`edit-tag-weight-${tag.id}`}
                      type="number"
                      min={1}
                      max={100}
                      value={editWeight}
                      onChange={(e) => setEditWeight(Number(e.target.value))}
                      placeholder="权重"
                      aria-label="编辑词条权重"
                      className="px-2.5 py-1 bg-stadium-panel border border-emerald-500/30 rounded text-xs text-slate-100 focus:border-emerald-400 tabular-nums"
                    />
                  </div>
                  <div className="flex justify-end space-x-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="取消编辑"
                      className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
                      title="取消"
                    >
                      <X className="w-4 h-4" />
                      <span className="sr-only">取消</span>
                    </button>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => handleSaveEdit(tag.id)}
                      aria-label="保存词条修改"
                      className="p-1 text-emerald-400 hover:text-emerald-300 transition-colors"
                      title="保存"
                    >
                      <Check className="w-4 h-4" />
                      <span className="sr-only">保存</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between">
                  <div className="flex-1 min-w-0 pr-3">
                    <div className="flex items-center space-x-2">
                      <span className="font-bold text-xs text-stadium-chalk">{tag.name}</span>
                      <span className="text-xs px-1.5 py-0.5 rounded bg-stadium-panel border border-emerald-500/20 text-emerald-300 font-mono tabular-nums">
                        权重: {tag.weight}
                      </span>
                      {!tag.enabled && (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-rose-950/60 text-rose-300 border border-rose-900/50">
                          已禁用
                        </span>
                      )}
                    </div>
                    {tag.description && (
                      <p className="text-xs text-slate-400 mt-1 truncate">{tag.description}</p>
                    )}
                  </div>

                  <div className="flex items-center space-x-1 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleEnabled(tag)}
                      aria-label={tag.enabled ? `禁用词条 ${tag.name}` : `启用词条 ${tag.name}`}
                      title={tag.enabled ? '点击禁用' : '点击启用'}
                      className="p-1 text-slate-400 hover:text-slate-200 transition-colors"
                    >
                      {tag.enabled ? (
                        <ToggleRight className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <ToggleLeft className="w-5 h-5 text-slate-600" />
                      )}
                      <span className="sr-only">{tag.enabled ? '禁用' : '启用'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStartEdit(tag)}
                      aria-label={`编辑词条 ${tag.name}`}
                      title="编辑"
                      className="p-1 text-slate-400 hover:text-cyan-400 transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span className="sr-only">编辑</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(tag)}
                      aria-label={`删除词条 ${tag.name}`}
                      title="删除"
                      className="p-1 text-slate-400 hover:text-rose-400 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span className="sr-only">删除</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

