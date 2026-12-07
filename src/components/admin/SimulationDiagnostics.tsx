import React, { useState } from 'react';
import type { SimulationDetails, SimulationTeamDiagnostics } from '../../../shared/types';
import { Activity, AlertTriangle, ChevronDown, ChevronRight } from 'lucide-react';

interface Props {
  simulation?: SimulationDetails;
  championName?: string;
  challengerName?: string;
}

const SOURCES: Record<string, string> = { CURATED: '内置游戏估算', TEMPLATE: '位置模板', OVERRIDE: '自定义' };

function TeamCard({ title, color, data }: { title: string; color: string; data: SimulationTeamDiagnostics }) {
  return (
    <div className="p-3 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-2">
      <div className="flex items-center justify-between border-b border-emerald-500/20 pb-1 text-xs">
        <span className={'font-bold ' + color}>{title}</span>
        <span className="text-amber-300 font-semibold tabular-nums">xG: {data.expectedGoals.toFixed(2)}</span>
      </div>
      <div className="grid grid-cols-3 gap-1 text-[11px] tabular-nums">
        <div className="bg-stadium-night/70 p-1 rounded">进攻: <b>{data.attack}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">防守: <b>{data.defense}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">组织: <b>{data.creation}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">扑救: <b>{data.goalkeeping}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">转换: <b>{data.transition}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">体能: <b>{data.stamina}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">宽度: <b>{data.width}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">连接: <b>{data.connection}</b></div>
        <div className="bg-stadium-night/70 p-1 rounded">禁区威胁: <b>{data.boxPresence}</b></div>
      </div>
      <div className="text-[11px] text-slate-400 bg-stadium-night/50 p-1 rounded">
        覆盖分: 左 {data.coverage.left} / 中 {data.coverage.center} / 右 {data.coverage.right}
      </div>
      {data.tacticalReasons.length > 0 && (
        <div className="text-[11px] text-slate-300"><span className="text-emerald-400 font-semibold">战术影响: </span>{data.tacticalReasons.join('；')}</div>
      )}
      {data.warnings.length > 0 && (
        <div className="text-[11px] text-rose-300"><span className="text-amber-400 font-semibold">警示: </span>{data.warnings.join('；')}</div>
      )}
      <div className="max-h-24 overflow-y-auto space-y-1 pt-1 custom-scrollbar">
        {data.profiles.map((p, i) => (
          <div key={i} className="flex items-center justify-between text-[11px] bg-stadium-night/60 px-1.5 py-0.5 rounded">
            <span className="text-slate-200">{p.playerName}</span>
            <div className="flex items-center space-x-1.5 text-slate-400 tabular-nums">
              <span>攻{Math.round(p.attackFit * 100)}%</span><span>防{Math.round(p.defenseFit * 100)}%</span>
              <span className={'px-1 rounded text-[10px] ' + (p.source === 'OVERRIDE' ? 'text-amber-300 bg-amber-950' : p.source === 'CURATED' ? 'text-emerald-300 bg-emerald-950' : 'text-slate-400 bg-slate-800')}>{SOURCES[p.source] || p.source}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export const SimulationDiagnostics: React.FC<Props> = ({ simulation, championName, challengerName }) => {
  const [isOpen, setIsOpen] = useState(false);
  if (!simulation) return null;
  const w = simulation.superstarWeights;
  const wText = w ? ('超巨获胜权重 擂主×' + w.champion + '，挑战者×' + w.challenger) : simulation.source === 'MANUAL' ? '超巨获胜权重：MANUAL 调整赛果不应用加权' : '超巨获胜权重：未加权 (1:1)';

  return (
    <div className="bg-stadium-night/90 border border-emerald-500/30 rounded-2xl p-4 space-y-3">
      <button type="button" onClick={() => setIsOpen(!isOpen)} className="w-full flex items-center justify-between text-xs font-bold text-stadium-chalk hover:text-emerald-300 transition-colors">
        <div className="flex items-center space-x-2">
          <Activity className="w-4 h-4 text-emerald-400" />
          <span>比赛引擎诊断与判定依据</span>
          <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-500/30">v{simulation.version} | 种子:{simulation.seed} | {simulation.source === 'MANUAL' ? '人工微调' : '引擎模拟'}</span>
        </div>
        {isOpen ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
      </button>
      {isOpen && (
        <div className="space-y-3 pt-2 border-t border-emerald-500/20 text-xs">
          <div className="p-2.5 bg-stadium-panel rounded-xl border border-emerald-500/20 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-amber-300 font-semibold">{wText}</span>
              <span className="text-slate-400 text-[11px]">分析源: {simulation.analysisSource}</span>
            </div>
            <p className="text-[11px] text-slate-400">说明：超巨获胜权重使对抗赔率权重 +20%，并非直接增加 20 个百分点胜率；双方均有超巨时相互抵消且不按人数叠加。MANUAL 调整不应用加权。</p>
          </div>
          {simulation.analysisWarning && (
            <div className="p-2.5 bg-amber-950/60 border border-amber-600/40 rounded-xl text-amber-200 text-xs flex items-center space-x-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-amber-400" /><span>{simulation.analysisWarning}</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <TeamCard title={'🔴 擂主 (' + (championName || '擂主') + ') 诊断'} color="text-amber-300" data={simulation.teams.champion} />
            <TeamCard title={'🔵 挑战者 (' + (challengerName || '挑战者') + ') 诊断'} color="text-cyan-300" data={simulation.teams.challenger} />
          </div>
          <div className="text-[11px] text-slate-500">能力来源说明：CURATED = 内置游戏估算，TEMPLATE = 位置模板，OVERRIDE = 自定义。基础能力估算不因超巨标记变化。</div>
        </div>
      )}
    </div>
  );
};

export default SimulationDiagnostics;
