import type {
  PublicMatchFinalReport,
  Stage2MatchNarrative,
  TeamConfiguration,
} from '../../shared/types';

export interface GenerateMatchReportParams {
  championName: string;
  challengerName: string;
  championStreak?: number;
  championTeam: TeamConfiguration;
  challengerTeam: TeamConfiguration;
  report: PublicMatchFinalReport;
  narrative?: Stage2MatchNarrative | null;
  createdAt?: string;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
): number {
  const chars = Array.from(text || '');
  let line = '';
  let curY = y;
  for (let n = 0; n < chars.length; n++) {
    const testLine = line + chars[n];
    const metrics = ctx.measureText(testLine);
    if (metrics.width > maxWidth && n > 0) {
      ctx.fillText(line, x, curY);
      line = chars[n];
      curY += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, curY);
    curY += lineHeight;
  }
  return curY;
}

export function generateMatchReportDataUrl(params: GenerateMatchReportParams): string {
  const width = 1080;
  const height = 2480;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  // 1. 全局夜赛球场底色
  const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
  bgGrad.addColorStop(0, '#040b08');
  bgGrad.addColorStop(0.3, '#071610');
  bgGrad.addColorStop(0.7, '#07111a');
  bgGrad.addColorStop(1, '#03070b');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, width, height);

  // 顶部大标题
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText('★ UEFA CHAMPIONS ARENA · 欧冠夜赛级实况战报 ★', 540, 50);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '14px system-ui, sans-serif';
  const timeStr = params.createdAt || new Date().toLocaleString('zh-CN');
  ctx.fillText(`赛事归档时间：${timeStr}  |  大模型双阶段战术推演`, 540, 78);

  // 2. 演播室大比分牌卡片
  roundRect(ctx, 40, 95, 1000, 190, 20);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.4)';
  ctx.stroke();

  // 擂主队名
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f43f5e';
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillText(params.championName, 75, 160);
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 15px system-ui, sans-serif';
  const streak = params.championStreak ?? 0;
  ctx.fillText(`🔥 ${streak} 连胜  |  🔴 擂主`, 75, 195);

  // 挑战者队名
  ctx.textAlign = 'right';
  ctx.fillStyle = '#06b6d4';
  ctx.font = 'bold 32px system-ui, sans-serif';
  ctx.fillText(params.challengerName, 1005, 160);
  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('🔵 攻擂挑战者', 1005, 195);

  // 中间大比分
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 64px system-ui, sans-serif';
  const reg = params.report.regularTimeScore;
  ctx.fillText(`${reg.champion} : ${reg.challenger}`, 540, 180);

  // 加时/点球小比分
  let subScore = '常规时间完赛';
  if (params.report.penaltyScore) {
    const ps = params.report.penaltyScore;
    const et = params.report.extraTimeScore || reg;
    subScore = `加时 ${et.champion}:${et.challenger} (点球大战 ${ps.champion}:${ps.challenger})`;
  } else if (params.report.extraTimeScore) {
    const et = params.report.extraTimeScore;
    subScore = `加时赛决胜 (${et.champion}:${et.challenger})`;
  }
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(subScore, 540, 215);

  // 胜负加冕横幅
  const isChampWinner = params.report.winner === 'CHAMPION';
  ctx.fillStyle = isChampWinner ? '#f59e0b' : '#06b6d4';
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillText(isChampWinner ? `🏆 最终胜者：${params.championName} (卫冕成功)` : `👑 最终胜者：${params.challengerName} (攻擂登顶)`, 540, 255);

  // 3. 全场金靴 MVP 金卡横幅
  roundRect(ctx, 40, 305, 1000, 110, 18);
  const mvpGrad = ctx.createLinearGradient(40, 305, 1040, 415);
  mvpGrad.addColorStop(0, 'rgba(245, 158, 11, 0.25)');
  mvpGrad.addColorStop(0.5, 'rgba(234, 179, 8, 0.15)');
  mvpGrad.addColorStop(1, 'rgba(245, 158, 11, 0.25)');
  ctx.fillStyle = mvpGrad;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.6)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('👑 全场 MVP 金靴最佳球员 (PLAYER OF THE MATCH)', 65, 335);

  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText(params.report.mvpPlayerName, 65, 372);

  const mvpFeedback = params.report.playerFeedbacks?.find((p) => p.playerName === params.report.mvpPlayerName);
  if (mvpFeedback) {
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 22px system-ui, sans-serif';
    ctx.fillText(`${mvpFeedback.rating.toFixed(1)} 分`, 1010, 350);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(mvpFeedback.keyStatsSummary, 1010, 380);
  }

  // 4. 双方 11 人首发阵型小沙盘对阵图
  roundRect(ctx, 40, 435, 1000, 300, 18);
  ctx.fillStyle = 'rgba(6, 78, 59, 0.25)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.3)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#34d399';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('⚽ 首发对阵沙盘 · 双方 22 人攻防站位投影', 65, 465);

  const pX = 65, pY = 480, pW = 950, pH = 235;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.strokeRect(pX, pY, pW, pH);
  ctx.beginPath();
  ctx.moveTo(pX + pW / 2, pY);
  ctx.lineTo(pX + pW / 2, pY + pH);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pX + pW / 2, pY + pH / 2, 40, 0, Math.PI * 2);
  ctx.stroke();

  const drawPlayers = (players: typeof params.championTeam.players, isChamp: boolean) => {
    players.forEach((pl) => {
      const gid = pl.attackGridId || 'GK';
      let nx = 0.5, ny = 0.5;
      if (gid === 'GK') {
        nx = isChamp ? 0.05 : 0.95;
        ny = 0.5;
      } else {
        const m = gid.match(/R(\d+)_C(\d+)/);
        const r = m ? parseInt(m[1], 10) : 2;
        const c = m ? parseInt(m[2], 10) : 2;
        nx = isChamp ? 0.12 + (4 - r) * 0.08 : 0.88 - (4 - r) * 0.08;
        ny = 0.16 + c * 0.17;
      }
      const dotX = pX + pW * nx;
      const dotY = pY + pH * ny;
      ctx.beginPath();
      ctx.arc(dotX, dotY, 7, 0, Math.PI * 2);
      ctx.fillStyle = isChamp ? '#f43f5e' : '#06b6d4';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 9px system-ui, sans-serif';
      ctx.fillText(pl.canonicalName.slice(0, 4), dotX, dotY + 16);
    });
  };
  drawPlayers(params.championTeam.players, true);
  drawPlayers(params.challengerTeam.players, false);

  // 5. 战术复盘综述
  roundRect(ctx, 40, 755, 1000, 190, 18);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.3)';
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillText('📋 大模型战术对抗深度复盘', 65, 785);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '13px system-ui, sans-serif';
  wrapText(ctx, params.report.tacticalSummary, 65, 815, 950, 22);

  // 6. 关键进球高光时刻列表
  roundRect(ctx, 40, 965, 1000, 160, 18);
  ctx.fillStyle = 'rgba(30, 41, 59, 0.7)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.3)';
  ctx.stroke();

  ctx.fillStyle = '#f59e0b';
  ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText('⚡ 关键进球与战局时刻', 65, 995);

  const allEvents = [
    ...(params.narrative?.firstHalfEvents || []),
    ...(params.narrative?.secondHalfEvents || []),
    ...(params.narrative?.extraTimeEvents || []),
    ...(params.narrative?.penaltyShootoutEvents || []),
  ];
  const keyEvents = allEvents.filter((e) => e.eventType === 'GOAL' || e.eventType === 'PENALTY_ROUND').slice(0, 4);
  if (keyEvents.length === 0) {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText('双方拼抢激烈，门将屡现神扑，全场比赛防线滴水不漏。', 65, 1040);
  } else {
    keyEvents.forEach((ev, idx) => {
      const ey = 1025 + idx * 26;
      ctx.fillStyle = ev.eventType === 'GOAL' ? '#fbbf24' : '#a855f7';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(`${ev.minute}' [⚽ ${ev.eventType}]`, 65, ey);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '12px system-ui, sans-serif';
      const shortNarrative = ev.narrative.length > 55 ? ev.narrative.slice(0, 55) + '…' : ev.narrative;
      ctx.fillText(shortNarrative, 175, ey);
    });
  }

  // 7. 双方 22 名球员赛后评分双栏榜单
  const champFeedbacks = (params.report.playerFeedbacks || [])
    .filter((p) => p.side === 'CHAMPION')
    .sort((a, b) => b.rating - a.rating);
  const challFeedbacks = (params.report.playerFeedbacks || [])
    .filter((p) => p.side === 'CHALLENGER')
    .sort((a, b) => b.rating - a.rating);

  const drawFeedbackCol = (list: typeof champFeedbacks, startX: number, isChamp: boolean) => {
    roundRect(ctx, startX, 1145, 490, 1260, 18);
    ctx.fillStyle = isChamp ? 'rgba(76, 5, 25, 0.35)' : 'rgba(8, 51, 68, 0.35)';
    ctx.fill();
    ctx.strokeStyle = isChamp ? 'rgba(244, 63, 94, 0.4)' : 'rgba(6, 182, 212, 0.4)';
    ctx.stroke();

    ctx.fillStyle = isChamp ? '#f43f5e' : '#06b6d4';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(isChamp ? `🔴 ${params.championName} 首发球员评分` : `🔵 ${params.challengerName} 首发球员评分`, startX + 20, 1175);

    list.slice(0, 11).forEach((pf, idx) => {
      const itemY = 1195 + idx * 110;
      roundRect(ctx, startX + 15, itemY, 460, 100, 12);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.fill();
      ctx.strokeStyle = pf.playerName === params.report.mvpPlayerName ? '#f59e0b' : 'rgba(100, 116, 139, 0.3)';
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px system-ui, sans-serif';
      ctx.fillText(`${idx + 1}. ${pf.playerName}`, startX + 25, itemY + 28);

      ctx.fillStyle = pf.rating >= 8.0 ? '#f59e0b' : pf.rating >= 7.0 ? '#10b981' : '#cbd5e1';
      ctx.font = 'bold 15px monospace';
      ctx.fillText(`${pf.rating.toFixed(1)}分`, startX + 410, itemY + 28);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 11px system-ui, sans-serif';
      ctx.fillText(pf.keyStatsSummary, startX + 25, itemY + 52);

      ctx.fillStyle = '#64748b';
      ctx.font = '11px system-ui, sans-serif';
      const note = pf.performanceNote.length > 36 ? pf.performanceNote.slice(0, 36) + '…' : pf.performanceNote;
      ctx.fillText(note, startX + 25, itemY + 75);
    });
  };

  drawFeedbackCol(champFeedbacks, 40, true);
  drawFeedbackCol(challFeedbacks, 550, false);

  // 8. 底部水印与系统版权
  ctx.textAlign = 'center';
  ctx.fillStyle = '#64748b';
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('FOOTBALL LINEUP SANDBOX · 大模型足球战术沙盘推演系统 · 欧冠夜赛战报', 540, 2450);

  return canvas.toDataURL('image/png');
}
