import React, { useState, useEffect, useRef } from 'react';
import type { TeamConfiguration } from '../../../shared/types';
import { POSITION_LABELS_ZH } from '../../../shared/types';
import { User, RotateCcw, Save, AlertCircle, CheckCircle2 } from 'lucide-react';

interface Props {
  championTeam?: TeamConfiguration;
  challengerTeam?: TeamConfiguration;
}

interface PlayerAbilities {
  finishing: number;
  creation: number;
  dribbling: number;
  passing: number;
  defending: number;
  physical: number;
  pace: number;
  stamina: number;
  goalkeeping: number;
  penalties: number;
}

interface AbilityProfile {
  name: string;
  primaryPosition: string;
  secondaryPositions: string[];
  abilities: PlayerAbilities;
  source: 'CURATED' | 'TEMPLATE' | 'OVERRIDE';
}

const ABILITY_LABELS: Record<keyof PlayerAbilities, string> = {
  finishing: '射门终结',
  creation: '组织创造',
  dribbling: '盘带突破',
  passing: '传球调度',
  defending: '防守拦截',
  physical: '身体对抗',
  pace: '奔跑速度',
  stamina: '体能储备',
  goalkeeping: '守门扑救',
  penalties: '点球命中',
};

const SOURCE_LABELS: Record<string, string> = {
  CURATED: '内置游戏估算',
  TEMPLATE: '位置模板',
  OVERRIDE: '自定义',
};

export const PlayerAbilityEditor: React.FC<Props> = ({ championTeam, challengerTeam }) => {
  const champPlayers = championTeam?.players ?? [];
  const challPlayers = challengerTeam?.players ?? [];
  const allPlayers = [
    ...champPlayers.map(p => ({ name: p.canonicalName, side: '擂主' })),
    ...challPlayers.map(p => ({ name: p.canonicalName, side: '挑战者' })),
  ];

  const [isOpen, setIsOpen] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<string>(allPlayers[0]?.name || '');
  const [profile, setProfile] = useState<AbilityProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const activeReqRef = useRef(0);

  useEffect(() => {
    const exists = allPlayers.some(p => p.name === selectedPlayer);
    if (!exists) {
      const fallback = allPlayers[0]?.name || '';
      setSelectedPlayer(fallback);
      setProfile(null);
      setErrorMsg(null);
      setSuccessMsg(null);
    }
  }, [allPlayers, selectedPlayer]);

  const fetchProfile = async (playerName: string) => {
    if (!playerName) return;
    const reqId = ++activeReqRef.current;
    setLoading(true);
    setProfile(null);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/player-profiles?name=' + encodeURIComponent(playerName));
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || '读取球员能力档案失败 (HTTP ' + res.status + ')');
      }
      const data = await res.json();
      if (reqId === activeReqRef.current) {
        setProfile(data.profile);
      }
    } catch (e: any) {
      if (reqId === activeReqRef.current) {
        setErrorMsg(e.message || '网络异常，无法获取球员档案');
      }
    } finally {
      if (reqId === activeReqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    if (isOpen && selectedPlayer) {
      fetchProfile(selectedPlayer);
    }
    return () => {
      activeReqRef.current++;
    };
  }, [isOpen, selectedPlayer]);

  const handleAbilityChange = (key: keyof PlayerAbilities, val: number) => {
    if (!profile) return;
    const clamped = Math.max(1, Math.min(99, isNaN(val) ? 1 : Math.round(val)));
    setProfile({
      ...profile,
      abilities: { ...profile.abilities, [key]: clamped },
    });
  };

  const handleSave = async () => {
    if (!profile || !selectedPlayer) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/player-profiles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: selectedPlayer,
          profile: {
            primaryPosition: profile.primaryPosition,
            secondaryPositions: profile.secondaryPositions,
            abilities: profile.abilities,
          },
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || '保存失败 (HTTP ' + res.status + ')');
      }
      await fetchProfile(selectedPlayer);
      setSuccessMsg('球员【' + selectedPlayer + '】能力已保存！将在下次推演生效。');
    } catch (e: any) {
      setErrorMsg(e.message || '保存球员档案异常');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefault = async () => {
    if (!selectedPlayer) return;
    if (!confirm('确认将球员【' + selectedPlayer + '】恢复为系统默认档案？')) return;
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await fetch('/api/admin/player-profiles', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerName: selectedPlayer,
          profile: null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || '恢复默认失败 (HTTP ' + res.status + ')');
      }
      await fetchProfile(selectedPlayer);
      setSuccessMsg('球员【' + selectedPlayer + '】已恢复系统默认档案！');
    } catch (e: any) {
      setErrorMsg(e.message || '恢复默认档案异常');
    } finally {
      setSaving(false);
    }
  };

  return (
    <details
      onToggle={(e) => setIsOpen(e.currentTarget.open)}
      className="bg-stadium-night/90 border border-emerald-500/30 rounded-2xl p-4 group"
    >
      <summary className="cursor-pointer text-xs font-bold text-stadium-chalk hover:text-emerald-300 transition-colors flex items-center justify-between list-none">
        <div className="flex items-center space-x-2">
          <User className="w-4 h-4 text-emerald-400" />
          <span>球员能力档案定制与数值微调</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">
            自定义数值 1~99 | 仅影响下次推演
          </span>
        </div>
        <span className="text-xs text-slate-400 group-open:rotate-90 transition-transform">▶</span>
      </summary>

      <div className="pt-3 border-t border-emerald-500/20 mt-3 space-y-4 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="pa-player-select" className="text-slate-300 font-semibold flex items-center gap-1.5">
            <span>选择首发球员:</span>
          </label>
          <select
            id="pa-player-select"
            value={selectedPlayer}
            onChange={(e) => {
              setSelectedPlayer(e.target.value);
              setProfile(null);
              setErrorMsg(null);
              setSuccessMsg(null);
            }}
            disabled={loading || saving}
            className="px-3 py-1.5 bg-stadium-panel border border-emerald-500/40 rounded-xl text-xs font-bold text-stadium-chalk focus:border-amber-400 disabled:opacity-50"
          >
            {champPlayers.length > 0 && (
              <optgroup label="🔴 擂主首发">
                {champPlayers.map(p => (
                  <option key={'champ_' + p.canonicalName} value={p.canonicalName}>{p.canonicalName}</option>
                ))}
              </optgroup>
            )}
            {challPlayers.length > 0 && (
              <optgroup label="🔵 挑战者首发">
                {challPlayers.map(p => (
                  <option key={'chall_' + p.canonicalName} value={p.canonicalName}>{p.canonicalName}</option>
                ))}
              </optgroup>
            )}
          </select>

          {profile && (
            <div className="flex items-center space-x-2">
              <span className="text-slate-400">来源:</span>
              <span className={'px-2 py-0.5 rounded text-[11px] font-bold ' + (
                profile.source === 'OVERRIDE' ? 'bg-amber-950 text-amber-300 border border-amber-600/40' :
                profile.source === 'CURATED' ? 'bg-emerald-950 text-emerald-300 border border-emerald-600/40' :
                'bg-slate-800 text-slate-300 border border-slate-700'
              )}>
                {SOURCE_LABELS[profile.source] || profile.source}
              </span>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="p-2.5 bg-rose-950/70 border border-rose-800 rounded-xl text-rose-300 flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="p-2.5 bg-emerald-950/70 border border-emerald-800 rounded-xl text-emerald-300 flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        {loading && <div className="text-slate-400 py-2">正在读取球员档案...</div>}

        {!loading && profile && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-stadium-panel rounded-xl border border-emerald-500/20">
              <div>
                <label htmlFor="pa-primary-pos" className="text-slate-300 block mb-1">主打位置</label>
                <select
                  id="pa-primary-pos"
                  value={profile.primaryPosition}
                  onChange={(e) => setProfile({ ...profile, primaryPosition: e.target.value })}
                  className="w-full px-2.5 py-1.5 bg-stadium-night border border-emerald-500/30 rounded-lg text-slate-200 focus:border-amber-400"
                >
                  {Object.entries(POSITION_LABELS_ZH).map(([code, zh]) => (
                    <option key={code} value={code}>{code} ({zh})</option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="pa-secondary-pos" className="text-slate-300 block mb-1">兼职位置 (以逗号分隔)</label>
                <input
                  id="pa-secondary-pos"
                  type="text"
                  value={profile.secondaryPositions.join(', ')}
                  onChange={(e) => {
                    const raw = e.target.value;
                    const items = raw.split(/[,，s]+/).map(s => s.trim().toUpperCase()).filter(Boolean);
                    setProfile({ ...profile, secondaryPositions: items });
                  }}
                  placeholder="如: CF, CAM, LW"
                  className="w-full px-2.5 py-1.5 bg-stadium-night border border-emerald-500/30 rounded-lg text-slate-200 focus:border-amber-400"
                />
              </div>
            </div>

            <div>
              <span className="text-slate-300 font-semibold block mb-2">各项能力数值 (1～99):</span>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 tabular-nums">
                {(Object.keys(ABILITY_LABELS) as (keyof PlayerAbilities)[]).map((key) => (
                  <div key={key} className="p-2 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-1">
                    <label htmlFor={'pa-ability-' + key} className="text-[11px] text-slate-400 block">
                      {ABILITY_LABELS[key]}
                    </label>
                    <input
                      id={'pa-ability-' + key}
                      type="number"
                      min={1}
                      max={99}
                      value={profile.abilities[key] ?? 50}
                      onChange={(e) => handleAbilityChange(key, parseInt(e.target.value, 10))}
                      className="w-full px-2 py-1 text-center bg-stadium-night border border-emerald-500/30 rounded text-amber-300 font-bold focus:border-amber-400"
                    />
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-[11px] text-slate-400">
                提示：修改后保存将存入数据库，下次点击推演比赛时生效；不影响已结束比赛。
              </span>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleResetDefault}
                  disabled={saving || loading || profile.source !== 'OVERRIDE'}
                  className="px-3 py-1.5 bg-stadium-panel hover:bg-stadium-elevated disabled:opacity-40 text-slate-300 border border-slate-700 text-xs rounded-xl transition flex items-center space-x-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>恢复默认档案</span>
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={saving || loading}
                  className="px-4 py-1.5 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-xs rounded-xl shadow transition flex items-center space-x-1"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? '正在保存...' : '保存修改'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </details>
  );
};

export default PlayerAbilityEditor;
