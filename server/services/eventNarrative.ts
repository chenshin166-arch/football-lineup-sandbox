import { ATTACK_TACTIC_OPTIONS, DEFENSE_TACTIC_OPTIONS, PITCH_GRID_MAP } from '../../shared/types.js';
import type { MatchHighlightEvent, SimulationDuelEvent, SimulationShot, Stage1SimulationResult, Stage2MatchNarrative, TeamConfiguration, TeamSide } from '../../shared/types.js';

function teamName(side: TeamSide, champion: TeamConfiguration, challenger: TeamConfiguration) {
  return (side === 'CHAMPION' ? champion.managerName : challenger.managerName) || (side === 'CHAMPION' ? '擂主' : '挑战者');
}

function describeShot(shot: SimulationShot, team: TeamConfiguration): string {
  const player = team.players.find(p => p.canonicalName === shot.shooter);
  const grid = player ? PITCH_GRID_MAP[player.attackGridId] : undefined;
  const location = grid ? `${grid.label.split('/')[0]}(${grid.code})` : '前场';
  const advance = grid && grid.row >= 2 ? `从${location}前提插上至禁区前沿` : `在${location}接应`;
  const counterPrefix = shot.fromCounter ? '断球后闪电反击，' : '';
  const setup = shot.assister ? `${shot.assister}传球，` : '';
  const attempt = `${counterPrefix}${setup}${shot.shooter}${advance}起脚射门`;
  switch (shot.outcome) {
    case 'GOAL': return `${attempt}，球进了！`;
    case 'SAVE': return `${attempt}，被${shot.goalkeeper}扑出！`;
    case 'BLOCK': return `${attempt}，皮球被防线封堵。`;
    case 'MISS': return `${attempt}，皮球偏出球门。`;
  }
}

function describeDuel(duel: SimulationDuelEvent, champion: TeamConfiguration, challenger: TeamConfiguration): string {
  const attTeam = teamName(duel.side, champion, challenger);
  const defSide: TeamSide = duel.side === 'CHAMPION' ? 'CHALLENGER' : 'CHAMPION';
  const defTeam = teamName(defSide, champion, challenger);
  if (duel.actionType === 'PITCH_CONFLICT') {
    return `${attTeam}${duel.actor}与${defTeam}${duel.defender}在中场拼抢时爆发激烈身体冲突并顶牛推搡，主裁判果断出示黄牌警告平息事态！`;
  }
  if (duel.actionType === 'TACKLE_INJURY') {
    return `${defTeam}${duel.defender}侧方凶狠放铲将${attTeam}${duel.actor}放翻在地，队医紧急进场喷雾治疗后球员咬牙坚持比赛！`;
  }
  const actionDesc = duel.actionType === 'SLIDING_TACKLE' ? '飞身滑铲封堵' : '精准卡位拦截';
  const outcomeDesc =
    duel.outcome === 'COUNTER_TRIGGERED'
      ? '成功断球并就地发起快速反击！'
      : duel.outcome === 'STOPPED_CORNER'
      ? '将球破坏出底线送给对方角球。'
      : '干净利落地化解了险情。';
  return `${attTeam}${duel.actor}持球连续突破，${defTeam}${duel.defender}${actionDesc}，${outcomeDesc}`;
}

/** Render facts without rerolling scorers, assists, saves or scores. */
export function generateEventNarrative(
  result: Stage1SimulationResult,
  champion: TeamConfiguration,
  challenger: TeamConfiguration
): Stage2MatchNarrative {
  const ledger = result.simulation;
  if (!ledger) throw new Error('Event playback requires a simulation ledger');
  const attackLabel = (team: TeamConfiguration) => ATTACK_TACTIC_OPTIONS.find(t => t.value === team.attackTactic)?.label ?? team.attackTactic;
  const defenseLabel = (team: TeamConfiguration) => DEFENSE_TACTIC_OPTIONS.find(t => t.value === team.defenseTactic)?.label ?? team.defenseTactic;
  const score = { champion: 0, challenger: 0 };
  const firstHalfEvents: MatchHighlightEvent[] = [];
  const secondHalfEvents: MatchHighlightEvent[] = [];
  const extraTimeEvents: MatchHighlightEvent[] = [];
  const penaltyShootoutEvents: MatchHighlightEvent[] = [];
  const addTransition = (minute: number, phase: SimulationShot['phase'], text: string, events: MatchHighlightEvent[]) => {
    events.push({ minute, phase, eventType: 'TACTICAL_SHIFT', attackingSide: 'CHAMPION', involvedPlayers: [], currentScore: { ...score }, narrative: text });
  };
  type TimelineItem =
    | { type: 'shot'; shot: SimulationShot; index: number; minute: number; phase: SimulationShot['phase'] }
    | { type: 'duel'; duel: SimulationDuelEvent; index: number; minute: number; phase: SimulationShot['phase'] };

  const items: TimelineItem[] = [
    ...ledger.shots.map((shot, index) => ({
      type: 'shot' as const,
      shot,
      index,
      minute: shot.minute,
      phase: shot.phase,
    })),
    ...(ledger.duels ?? []).map((duel, index) => ({
      type: 'duel' as const,
      duel,
      index: index + 10000,
      minute: duel.minute,
      phase: duel.phase,
    })),
  ].sort((a, b) => a.minute - b.minute || a.index - b.index);

  for (const item of items) {
    if (item.type === 'shot') {
      const shot = item.shot;
      if (shot.outcome === 'GOAL') score[shot.side === 'CHAMPION' ? 'champion' : 'challenger']++;
      const team = shot.side === 'CHAMPION' ? champion : challenger;
      const stepDefender = shot.actionSteps?.find((s) => s.defenderName)?.defenderName;
      const involvedPlayers = shot.outcome === 'SAVE'
        ? [shot.assister, shot.shooter, shot.goalkeeper].filter((x): x is string => Boolean(x))
        : shot.outcome === 'BLOCK'
        ? [shot.assister, shot.shooter, stepDefender].filter((x): x is string => Boolean(x))
        : [shot.assister, shot.shooter].filter((x): x is string => Boolean(x));
      const kind: MatchHighlightEvent['kind'] =
        shot.outcome === 'GOAL'
          ? 'GOAL'
          : shot.outcome === 'SAVE'
          ? 'SHOT_SAVED'
          : shot.outcome === 'MISS'
          ? 'SHOT_OFF_TARGET'
          : 'SHOT_BLOCKED';
      const eventShotCommentary = describeShot(shot, team);
      const event: MatchHighlightEvent = {
        phase: shot.phase,
        minute: shot.minute,
        eventType: shot.outcome === 'GOAL' ? 'GOAL' : shot.outcome === 'SAVE' ? 'SAVE' : 'HIGHLIGHT',
        kind,
        attackingSide: shot.side,
        involvedPlayers: [...new Set(involvedPlayers)],
        currentScore: { ...score },
        narrative: `第${shot.minute}分钟，${teamName(shot.side, champion, challenger)}：${eventShotCommentary}${shot.outcome === 'GOAL' ? ` 比分 ${score.champion}:${score.challenger}。` : ''}`,
        commentary: eventShotCommentary,
        actionSteps: shot.actionSteps,
      };
      (shot.phase === 'FIRST_HALF' ? firstHalfEvents : shot.phase === 'SECOND_HALF' ? secondHalfEvents : extraTimeEvents).push(event);
    } else {
      const duel = item.duel;
      const duelDesc = describeDuel(duel, champion, challenger);
      const involvedPlayers = [...new Set([duel.actor, duel.defender])];
      const lastStepCommentary = duel.actionSteps?.at(-1)?.stepCommentary;
      const event: MatchHighlightEvent = {
        phase: duel.phase,
        minute: duel.minute,
        eventType: 'DUEL_HIGHLIGHT',
        kind: 'DUEL_HIGHLIGHT',
        attackingSide: duel.side,
        involvedPlayers,
        currentScore: { ...score },
        narrative: `第${duel.minute}分钟，${duelDesc}`,
        commentary: lastStepCommentary || duelDesc,
        actionSteps: duel.actionSteps,
      };
      (duel.phase === 'FIRST_HALF' ? firstHalfEvents : duel.phase === 'SECOND_HALF' ? secondHalfEvents : extraTimeEvents).push(event);
    }
  }
  const halfScore = firstHalfEvents.at(-1)?.currentScore ?? { champion: 0, challenger: 0 };
  const regular = result.regularTimeScore;
  // Quiet periods still need timeline anchors for playback without inventing actions or stats.
  if (!firstHalfEvents.length) firstHalfEvents.push({ minute: 1, phase: 'FIRST_HALF', eventType: 'TACTICAL_SHIFT', attackingSide: 'CHAMPION', involvedPlayers: [], currentScore: { champion: 0, challenger: 0 }, narrative: '双方在中场争夺球权，上半场暂未形成射门。' });
  if (!secondHalfEvents.length) {
    secondHalfEvents.push({ minute: 46, phase: 'SECOND_HALF', eventType: 'TACTICAL_SHIFT', attackingSide: 'CHAMPION', involvedPlayers: [], currentScore: { ...regular }, narrative: '下半场开始，双方保持阵型，寻找进攻机会。' });
  }
  if (result.extraTimeScore && !extraTimeEvents.length) addTransition(91, 'EXTRA_TIME', '比赛进入加时，双方继续争夺晋级机会。', extraTimeEvents);
  const penalties = { champion: 0, challenger: 0 };
  for (const attempt of ledger.penalties) {
    if (attempt.scored) penalties[attempt.side === 'CHAMPION' ? 'champion' : 'challenger']++;
    penaltyShootoutEvents.push({
      minute: Math.min(130, 120 + attempt.round), phase: 'PENALTIES', eventType: 'PENALTY_ROUND', kind: 'PENALTY_SHOOTOUT', attackingSide: attempt.side,
      involvedPlayers: [...new Set([attempt.shooter, attempt.goalkeeper])], currentScore: { ...penalties },
      narrative: `点球第${attempt.round}轮，${teamName(attempt.side, champion, challenger)}的${attempt.shooter}主罚${attempt.scored ? '命中' : '未进'}，点球比分 ${penalties.champion}:${penalties.challenger}。`,
      commentary: `${attempt.shooter}主罚点球${attempt.scored ? '命中' : '扑出'}！`,
    });
  }
  const final = result.extraTimeScore ?? regular;
  return {
    preMatchIntro: `比赛即将开始！${champion.managerName}采用${attackLabel(champion)}与${defenseLabel(champion)}，迎战${challenger.managerName}的${attackLabel(challenger)}与${defenseLabel(challenger)}。`,
    firstHalfEvents, secondHalfEvents,
    halfTimeSummary: `上半场结束，比分 ${halfScore.champion}:${halfScore.challenger}。`,
    extraTimeEvents: result.extraTimeScore ? extraTimeEvents : undefined,
    penaltyShootoutEvents: result.penaltyScore ? penaltyShootoutEvents : undefined,
    fullTimeSummary: `全场结束，${result.extraTimeScore ? '加时后' : '常规时间'}比分 ${final.champion}:${final.challenger}${result.penaltyScore ? `，点球 ${result.penaltyScore.champion}:${result.penaltyScore.challenger}` : ''}。${teamName(result.winner, champion, challenger)}获胜，本场 MVP：${result.mvpPlayerName}。${result.tacticalSummary}`,
  };
}
