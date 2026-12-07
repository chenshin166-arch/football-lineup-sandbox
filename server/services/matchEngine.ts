import crypto from 'node:crypto';
import type {
  AttackTactic,
  DefenseTactic,
  DuelActionType,
  MatchActionStep,
  PitchGridId,
  SimulationDetails,
  SimulationDuelEvent,
  SimulationPenalty,
  SimulationPlayerStats,
  SimulationPossessionBlock,
  SimulationShot,
  SimulationTeamDiagnostics,
  SquadPlayer,
  Stage1SimulationResult,
  TeamConfiguration,
  TeamSide,
} from '../../shared/types.js';
import { PITCH_GRID_MAP } from '../../shared/types.js';
import {
  evaluateTeam,
  getTacticalMatchup,
  getDuelTacticalModifiers,
  type DuelTacticalModifiers,
  type EvaluatedPlayer,
  type TeamEvaluation,
} from './teamEvaluation.js';

export const ENGINE_VERSION = '3.0.0';
export const ATTACKS_PER_BLOCK = 10;
export const BEAT_BIAS = 0.32;
/** Share of a tactic-driven possession swing that turns into extra attacking volume (rest is offset by tempo). */
export const STYLE_VOLUME_WEIGHT = 0.3;

function getTacticPossessionBias(
  attTactic: AttackTactic,
  defTactic: DefenseTactic,
  attackTacticFit: number
): number {
  let attBias = 0;
  switch (attTactic) {
    case 'HIGH_POSSESSION': attBias = 0.06; break;
    case 'TIKI_TAKA': attBias = 0.07; break;
    case 'CORE_FREE_ROLE': attBias = 0.02; break;
    case 'WING_OVERLOAD': attBias = 0.01; break;
    case 'QUICK_COUNTER': attBias = -0.05; break;
    case 'DIRECT_LONG_BALL': attBias = -0.06; break;
  }
  let defBias = 0;
  switch (defTactic) {
    case 'LOW_BLOCK': defBias = -0.05; break;
    case 'GEGENPRESSING': defBias = 0.03; break;
    case 'MIDFIELD_CHOKE': defBias = 0.03; break;
    default: defBias = 0; break;
  }
  return attBias * (attackTacticFit / 80) + defBias;
}

function getEffectiveStamina(team: TeamConfiguration, evalRes: TeamEvaluation): number {
  let defDrain = 0;
  switch (team.defenseTactic) {
    case 'GEGENPRESSING': defDrain = 8; break;
    case 'MIDFIELD_CHOKE': defDrain = 5; break;
    case 'MAN_MARKING': defDrain = 4; break;
    case 'ZONAL_MARKING': defDrain = 1; break;
    case 'LOW_BLOCK': defDrain = 0; break;
  }
  let attDrain = 0;
  switch (team.attackTactic) {
    case 'WING_OVERLOAD': attDrain = 3; break;
    case 'QUICK_COUNTER': attDrain = 2; break;
    case 'TIKI_TAKA': attDrain = 1; break;
    default: attDrain = 0; break;
  }
  return evalRes.stamina - defDrain - attDrain;
}

function getFatigueFactor(effStamina: number, isExtraTime: boolean): number {
  const rate = isExtraTime ? 0.007 : 0.004;
  return Math.max(0.6, 1.0 - (100 - effStamina) * rate);
}

export function createPrng(seed: number) {
  let s = (seed >>> 0);
  return function next(): number {
    s |= 0;
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function defaultSeed(): number {
  return crypto.randomInt(0, 0xffffffff);
}

function getGoalkeeper(team: TeamConfiguration, side: TeamSide): SquadPlayer {
  const gk = team.players.find(p => p.defenseGridId === 'GK');
  if (!gk) {
    throw new Error(`${side === 'CHAMPION' ? '擂主' : '挑战者'}队伍缺少防守守门员（GK）！`);
  }
  return gk;
}

function getAttackRowWeight(gridId: PitchGridId): number {
  if (gridId === 'GK') return 0;
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta) return 0.15;
  if (meta.row === 0) return meta.col === 2 ? 1.0 : (meta.col === 1 || meta.col === 3 ? 0.9 : 0.8);
  if (meta.row === 1) return meta.col === 2 ? 0.7 : (meta.col === 1 || meta.col === 3 ? 0.65 : 0.55);
  if (meta.row === 2) return 0.35;
  if (meta.row === 3) return 0.15;
  return 0.05;
}
function getGridBaseXg(gridId: PitchGridId): number {
  if (gridId === 'GK') return 0.02;
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta) return 0.05;
  if (meta.row === 0) {
    if (meta.col === 2) return 0.28;
    if (meta.col === 1 || meta.col === 3) return 0.18;
    return 0.12;
  }
  if (meta.row === 1) return meta.col === 2 ? 0.14 : 0.09;
  if (meta.row === 2) return 0.05;
  return 0.03;
}

function selectShooter(players: EvaluatedPlayer[], prng: () => number): EvaluatedPlayer {
  const outfield = players.filter(p => p.player.attackGridId !== 'GK');
  const candidates = outfield.length > 0 ? outfield : players;
  if (candidates.length === 0) throw new Error('No players available');
  const weights = candidates.map(p => {
    const rowW = getAttackRowWeight(p.player.attackGridId);
    const finishing = Math.max(10, p.profile?.abilities?.finishing ?? 50);
    const fit = Math.max(0.2, p.attackFit ?? 0.5);
    const rating = Math.max(20, p.rating ?? 60);
    return rowW * Math.pow(finishing / 100, 1.5) * fit * (rating / 80);
  });
  const totalW = weights.reduce((sum, w) => sum + w, 0);
  let r = prng() * totalW;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function selectAssister(
  players: EvaluatedPlayer[],
  shooterName: string,
  prng: () => number
): string | undefined {
  if (prng() > 0.72) return undefined;
  const candidates = players.filter(p => p.player.canonicalName !== shooterName && p.player.attackGridId !== 'GK');
  if (candidates.length === 0) return undefined;
  const weights = candidates.map(p => {
    const passing = Math.max(10, p.profile?.abilities?.passing ?? 50);
    const creation = Math.max(10, p.profile?.abilities?.creation ?? 50);
    const fit = Math.max(0.2, p.attackFit ?? 0.5);
    return (passing / 100) * (creation / 100) * fit;
  });
  const totalW = weights.reduce((sum, w) => sum + w, 0);
  let r = prng() * totalW;
  for (let i = 0; i < candidates.length; i++) {
    r -= weights[i];
    if (r <= 0) return candidates[i].player.canonicalName;
  }
  return candidates[0].player.canonicalName;
}

function selectOpposingDefender(
  defPlayers: EvaluatedPlayer[],
  targetCol: number,
  prng: () => number
): EvaluatedPlayer {
  const outfieldDefenders = defPlayers.filter(p => p.player.defenseGridId !== 'GK');
  if (outfieldDefenders.length === 0) return defPlayers[0];
  const weights = outfieldDefenders.map(p => {
    const meta = PITCH_GRID_MAP[p.player.defenseGridId];
    const mirroredDefCol = meta ? 4 - meta.col : 2;
    const colDiff = Math.abs(mirroredDefCol - targetCol);
    const colAffinity = colDiff === 0 ? 8.0 : colDiff === 1 ? 2.5 : colDiff === 2 ? 0.5 : 0.08;
    const defScore = Math.max(15, p.defendScore ?? 50);
    const rowW = !meta ? 1.0 : meta.row === 4 ? 6.0 : meta.row === 3 ? 4.5 : meta.row === 2 ? 1.8 : 0.15;
    return defScore * colAffinity * rowW;
  });
  const totalW = weights.reduce((sum, w) => sum + w, 0);
  let r = prng() * totalW;
  for (let i = 0; i < outfieldDefenders.length; i++) {
    r -= weights[i];
    if (r <= 0) return outfieldDefenders[i];
  }
  return outfieldDefenders[0];
}

function getPlayerNormalizedCoords(gridId: PitchGridId, side: TeamSide): { x: number; y: number } {
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta || gridId === 'GK') {
    return side === 'CHAMPION' ? { x: 8, y: 50 } : { x: 92, y: 50 };
  }
  const rowXMap: Record<number, number> = { 0: 52, 1: 44, 2: 36, 3: 27, 4: 18 };
  const colYMap: Record<number, number> = { 0: 15, 1: 32.5, 2: 50, 3: 67.5, 4: 85 };
  const baseX = rowXMap[meta.row] ?? 50;
  const effectiveCol = side === 'CHAMPION' ? meta.col : 4 - meta.col;
  const baseY = colYMap[effectiveCol] ?? 50;
  const finalX = side === 'CHAMPION' ? baseX : 100 - baseX;
  return { x: finalX, y: baseY };
}

function generateActionStepsForShot(
  side: TeamSide,
  shooter: EvaluatedPlayer,
  assisterPlayer: EvaluatedPlayer | undefined,
  defEval: TeamEvaluation,
  duelMods: DuelTacticalModifiers,
  prng: () => number,
  options?: {
    attTactic?: AttackTactic;
    fromCounter?: boolean;
    defender?: EvaluatedPlayer;
  }
): { steps: MatchActionStep[]; duelXgBonus: number; slideTackleFailed: boolean } {
  const steps: MatchActionStep[] = [];
  const actorSide = side.toLowerCase() as 'champion' | 'challenger';
  const shooterMeta = PITCH_GRID_MAP[shooter.player.attackGridId];
  const shooterCol = shooterMeta?.col ?? 2;
  const defender = options?.defender ?? selectOpposingDefender(defEval.players, shooterCol, prng);

  let duelXgBonus = 0.08;
  let slideTackleFailed = false;

  const isFlank = shooterCol === 0 || shooterCol === 4;
  const isCentral = shooterCol >= 1 && shooterCol <= 3;

  const shooterDribble = shooter.dribbleScore ?? 60;
  const assisterCombo = assisterPlayer?.comboScore ?? shooter.comboScore ?? 60;
  const connBonus = duelMods.comboSuccessBonus > 0 ? 1.25 : 1.0;
  const comboWeight = (isCentral ? 1.6 : 0.85) * duelMods.comboWeightMult * connBonus * Math.max(0.35, assisterCombo / 75);
  const dribbleWeight = (isFlank ? 1.85 : 1.0) * duelMods.dribbleWeightMult * Math.max(0.25, shooterDribble / 75) * (shooter.attackFit <= 0.45 ? 0.3 : 1.0);
  const preferCombo = assisterPlayer ? prng() * (comboWeight + dribbleWeight) < comboWeight : false;
  const canDribbleAlone = !preferCombo && prng() < Math.min(0.95, Math.max(0.15, (shooterDribble / 78) * duelMods.dribbleWeightMult * (isFlank ? 1.2 : 0.9) * (shooter.attackFit <= 0.45 ? 0.25 : 1.0)));
  const fallbackPasser = !preferCombo && !canDribbleAlone
    ? (assisterPlayer ?? defEval.players[0])
    : assisterPlayer;

  const startCoord = getPlayerNormalizedCoords(
    preferCombo && assisterPlayer ? assisterPlayer.player.attackGridId : shooter.player.attackGridId,
    side
  );
  const midX = side === 'CHAMPION' ? Math.min(78, Math.max(60, startCoord.x + 22)) : Math.max(22, Math.min(40, startCoord.x - 22));
  const midCoord = { x: midX, y: startCoord.y + (prng() * 12 - 6) };
  const endX = side === 'CHAMPION' ? 88 : 12;
  const endCoord = { x: endX, y: 50 + (prng() * 16 - 8) };

  if (options?.fromCounter) {
    const passer = assisterPlayer ?? shooter;
    duelXgBonus = 0.12;
    steps.push({
      stepIndex: 0,
      actionType: 'COUNTER_LAUNCH',
      actorSide,
      actorPlayerId: String(passer.player.slotIndex),
      actorName: passer.player.canonicalName,
      secondaryPlayerId: String(shooter.player.slotIndex),
      secondaryPlayerName: shooter.player.canonicalName,
      defenderPlayerId: String(defender.player.slotIndex),
      defenderName: defender.player.canonicalName,
      outcome: 'SUCCESS',
      pathPoints: [startCoord, midCoord],
      badgeText: '🚀快速反击',
      stepCommentary: `${passer.player.canonicalName}断球后迅速长传打身后，${shooter.player.canonicalName}高速插上！`,
    });
  } else if ((preferCombo && assisterPlayer) || (!canDribbleAlone && fallbackPasser)) {
    const passer = assisterPlayer ?? shooter;
    const oneTouchProb = Math.min(0.88, Math.max(0.15, (0.55 + duelMods.comboSuccessBonus) * (duelMods.comboWeightMult > 1 ? 1.2 : 0.85) * (passer.attackFit <= 0.45 ? 0.3 : 1.0)));
    let comboAction: DuelActionType = assisterPlayer && prng() < oneTouchProb ? 'ONE_TOUCH_COMBO' : 'THROUGH_PASS';
    let badgeText = comboAction === 'ONE_TOUCH_COMBO' ? '🎯连续一脚出球' : '⚡穿透直塞';
    let commentary = comboAction === 'ONE_TOUCH_COMBO'
      ? `${passer.player.canonicalName}与${shooter.player.canonicalName}打出精妙撞墙配合！`
      : `${passer.player.canonicalName}在中场送出手术刀般的精准直塞！`;
    if (options?.attTactic === 'DIRECT_LONG_BALL') {
      badgeText = '🎯长传冲吊';
      commentary = `${passer.player.canonicalName}后场起大脚长传冲吊，准确找到锋线支点${shooter.player.canonicalName}！`;
      comboAction = 'THROUGH_PASS';
    } else if (options?.attTactic === 'WING_OVERLOAD' && isFlank) {
      badgeText = '🎯边路传中';
      commentary = `${passer.player.canonicalName}在边路强行起脚传中，皮球精准送入禁区腹地！`;
      comboAction = 'THROUGH_PASS';
    }
    duelXgBonus = 0.08 + Math.round(prng() * 0.06 * 100) / 100;
    steps.push({
      stepIndex: 0,
      actionType: comboAction,
      actorSide,
      actorPlayerId: String(passer.player.slotIndex),
      actorName: passer.player.canonicalName,
      secondaryPlayerId: String(shooter.player.slotIndex),
      secondaryPlayerName: shooter.player.canonicalName,
      defenderPlayerId: String(defender.player.slotIndex),
      defenderName: defender.player.canonicalName,
      outcome: 'SUCCESS',
      pathPoints: [startCoord, midCoord],
      badgeText,
      stepCommentary: commentary,
    });
  } else {
    const dribbleDiff = (shooter.dribbleScore ?? 70) - (defender.defendScore ?? 70);
    const highDribbler = (shooter.profile?.abilities?.dribbling ?? 50) >= 88;
    const isAnkle = (dribbleDiff >= 12 && highDribbler && prng() < 0.65) || (highDribbler && defender.defenseFit <= 0.45 && prng() < 0.70);
    const actionType: DuelActionType = isAnkle ? 'ANKLE_BREAKER' : 'CHAIN_DRIBBLE';
    const badgeText = isAnkle ? '🌪️晃飞防守' : '⚡连过两人';
    const commentary = isAnkle
      ? `${shooter.player.canonicalName}禁区前沿急停变向，直接晃飞${defender.player.canonicalName}！`
      : `${shooter.player.canonicalName}加速强行超车，连续过掉防守球员！`;
    duelXgBonus = isAnkle ? 0.14 : 0.09;
    steps.push({
      stepIndex: 0,
      actionType,
      actorSide,
      actorPlayerId: String(shooter.player.slotIndex),
      actorName: shooter.player.canonicalName,
      defenderPlayerId: String(defender.player.slotIndex),
      defenderName: defender.player.canonicalName,
      outcome: 'SUCCESS',
      pathPoints: [startCoord, midCoord],
      badgeText,
      stepCommentary: commentary,
    });
  }

  const failSlideProb = Math.min(0.45, Math.max(0.08, 0.24 + ((shooter.dribbleScore ?? 70) - (defender.defendScore ?? 70)) * 0.008));
  if (duelMods.slidingTackleWeightMult > 1.0 && prng() < failSlideProb) {
    slideTackleFailed = true;
    steps.push({
      stepIndex: 1,
      actionType: 'SLIDING_TACKLE',
      actorSide,
      actorPlayerId: String(shooter.player.slotIndex),
      actorName: shooter.player.canonicalName,
      defenderPlayerId: String(defender.player.slotIndex),
      defenderName: defender.player.canonicalName,
      outcome: 'SUCCESS',
      pathPoints: [midCoord, endCoord],
      badgeText: '⚡突破过人',
      stepCommentary: `${defender.player.canonicalName}倒地极限飞铲扑空，${shooter.player.canonicalName}杀入禁区！`,
    });
  }

  return { steps, duelXgBonus, slideTackleFailed };
}

function generateDefensiveDuel(
  minute: number,
  phase: SimulationShot['phase'],
  attSide: TeamSide,
  attEval: TeamEvaluation,
  defEval: TeamEvaluation,
  duelMods: DuelTacticalModifiers,
  prng: () => number,
  specificAttacker?: EvaluatedPlayer,
  specificDefender?: EvaluatedPlayer
): SimulationDuelEvent {
  const actorSide = attSide.toLowerCase() as 'champion' | 'challenger';
  const attacker = specificAttacker ?? selectShooter(attEval.players, prng);
  const attackerMeta = PITCH_GRID_MAP[attacker.player.attackGridId];
  const col = attackerMeta?.col ?? 2;
  const defender = specificDefender ?? selectOpposingDefender(defEval.players, col, prng);

  const isFlank = col === 0 || col === 4;
  const defAb = defender.profile?.abilities;
  const eliteTackler = (defAb?.defending ?? 50) >= 86 && (defAb?.physical ?? 50) >= 82;
  const minCov = Math.min(defEval.coverage.left, defEval.coverage.center, defEval.coverage.right);
  const slideProb = Math.min(0.90, (0.38 + (eliteTackler ? 0.25 : 0) + (isFlank ? 0.15 : 0) + (minCov < 55 ? 0.15 : 0)) * (duelMods.slidingTackleWeightMult / Math.max(1.0, duelMods.interceptionWeightMult * 0.85)));
  const isSlide = prng() < slideProb;
  const actionType: DuelActionType = isSlide ? 'SLIDING_TACKLE' : 'INTERCEPTION';

  let outcome: SimulationDuelEvent['outcome'] = 'STOPPED_CLEAN';
  const counterTriggerProb = Math.min(0.68, duelMods.counterTriggerChance + Math.max(0, (defender.defendScore ?? 70) - 75) * 0.006);
  if (prng() < counterTriggerProb) {
    outcome = 'COUNTER_TRIGGERED';
  } else if (isSlide && prng() < 0.40) {
    outcome = 'STOPPED_CORNER';
  }

  const startCoord = getPlayerNormalizedCoords(attacker.player.attackGridId, attSide);
  const tackleX = attSide === 'CHAMPION' ? Math.min(76, Math.max(58, startCoord.x + 20)) : Math.max(24, Math.min(42, startCoord.x - 20));
  const tackleCoord = { x: tackleX, y: startCoord.y + (prng() * 8 - 4) };

  const steps: MatchActionStep[] = [];
  steps.push({
    stepIndex: 0,
    actionType: isFlank ? 'CHAIN_DRIBBLE' : 'ONE_TOUCH_COMBO',
    actorSide,
    actorPlayerId: String(attacker.player.slotIndex),
    actorName: attacker.player.canonicalName,
    defenderPlayerId: String(defender.player.slotIndex),
    defenderName: defender.player.canonicalName,
    outcome: 'SUCCESS',
    pathPoints: [startCoord, tackleCoord],
    badgeText: isFlank ? '⚡试图突破' : '🎯组织推进',
    stepCommentary: `${attacker.player.canonicalName}带球快速推进，试图撕开防线！`,
  });

  const defBadge = actionType === 'SLIDING_TACKLE' ? '💥精准飞铲' : '🛡️精准拦截';
  const defCommentary = actionType === 'SLIDING_TACKLE'
    ? `${defender.player.canonicalName}从斜刺里杀出，一记干净利落的飞铲将球化解！`
    : `${defender.player.canonicalName}预判极其精准，卡住身位果断断球！`;
  steps.push({
    stepIndex: 1,
    actionType,
    actorSide,
    actorPlayerId: String(attacker.player.slotIndex),
    actorName: attacker.player.canonicalName,
    defenderPlayerId: String(defender.player.slotIndex),
    defenderName: defender.player.canonicalName,
    outcome,
    pathPoints: [tackleCoord, { x: tackleCoord.x + (attSide === 'CHAMPION' ? -6 : 6), y: tackleCoord.y }],
    badgeText: defBadge,
    stepCommentary: defCommentary,
  });

  if (outcome === 'COUNTER_TRIGGERED') {
    const counterX = attSide === 'CHAMPION' ? tackleCoord.x - 30 : tackleCoord.x + 30;
    steps.push({
      stepIndex: 2,
      actionType: 'COUNTER_LAUNCH',
      actorSide: actorSide === 'champion' ? 'challenger' : 'champion',
      actorPlayerId: String(defender.player.slotIndex),
      actorName: defender.player.canonicalName,
      outcome: 'SUCCESS',
      pathPoints: [tackleCoord, { x: counterX, y: 50 }],
      badgeText: '🚀快速反击',
      stepCommentary: `${defender.player.canonicalName}断球后立即大脚转移发动反击！`,
    });
  }

  return {
    minute,
    phase,
    side: attSide,
    actor: attacker.player.canonicalName,
    defender: defender.player.canonicalName,
    actionType,
    outcome,
    actionSteps: steps,
  };
}

function generatePitchIncidents(
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  champEval: TeamEvaluation,
  challEval: TeamEvaluation,
  incidentPrng: () => number
): SimulationDuelEvent[] {
  const incidents: SimulationDuelEvent[] = [];

  // (a) 爆发冲突 PITCH_CONFLICT: 上半场 18~42 分钟
  const minA = Math.floor(18 + incidentPrng() * 25);
  const attSideA: TeamSide = incidentPrng() < 0.5 ? 'CHAMPION' : 'CHALLENGER';
  const attEvalA = attSideA === 'CHAMPION' ? champEval : challEval;
  const defEvalA = attSideA === 'CHAMPION' ? challEval : champEval;
  const attackerA = selectShooter(attEvalA.players, incidentPrng);
  const colA = PITCH_GRID_MAP[attackerA.player.attackGridId]?.col ?? 2;
  const defenderA = selectOpposingDefender(defEvalA.players, colA, incidentPrng);
  const startCoordA = getPlayerNormalizedCoords(attackerA.player.attackGridId, attSideA);
  const clashX = attSideA === 'CHAMPION' ? Math.min(65, Math.max(45, startCoordA.x + 15)) : Math.max(35, Math.min(55, startCoordA.x - 15));
  const clashCoordA = { x: Math.round(clashX), y: Math.round(Math.min(85, Math.max(15, startCoordA.y + (incidentPrng() * 10 - 5)))) };
  const actorSideA = attSideA.toLowerCase() as 'champion' | 'challenger';
  incidents.push({
    minute: minA,
    phase: 'FIRST_HALF',
    side: attSideA,
    actor: attackerA.player.canonicalName,
    defender: defenderA.player.canonicalName,
    actionType: 'PITCH_CONFLICT',
    outcome: 'STOPPED_CLEAN',
    actionSteps: [
      {
        stepIndex: 0,
        actionType: 'PITCH_CONFLICT',
        actorSide: actorSideA,
        actorPlayerId: String(attackerA.player.slotIndex),
        actorName: attackerA.player.canonicalName,
        defenderPlayerId: String(defenderA.player.slotIndex),
        defenderName: defenderA.player.canonicalName,
        outcome: 'STOPPED_CLEAN',
        pathPoints: [startCoordA, clashCoordA],
        badgeText: '💢激烈身体拼抢',
        stepCommentary: `${attackerA.player.canonicalName}与${defenderA.player.canonicalName}在中场拼抢时发生激烈身体冲撞，火药味瞬间拉满！`,
      },
      {
        stepIndex: 1,
        actionType: 'PITCH_CONFLICT',
        actorSide: actorSideA,
        actorPlayerId: String(attackerA.player.slotIndex),
        actorName: attackerA.player.canonicalName,
        defenderPlayerId: String(defenderA.player.slotIndex),
        defenderName: defenderA.player.canonicalName,
        outcome: 'STOPPED_CLEAN',
        pathPoints: [clashCoordA, clashCoordA],
        badgeText: '🟨爆发顶牛冲突',
        stepCommentary: `${attackerA.player.canonicalName}与${defenderA.player.canonicalName}情绪激动顶牛推搡爆发冲突，主裁判果断吹哨出示黄牌警告平息事态！`,
      },
    ],
  });

  // (b) 铲球受伤 TACKLE_INJURY: 下半场 52~82 分钟
  const minB = Math.floor(52 + incidentPrng() * 31);
  const attSideB: TeamSide = attSideA === 'CHAMPION' ? 'CHALLENGER' : 'CHAMPION';
  const attEvalB = attSideB === 'CHAMPION' ? champEval : challEval;
  const defEvalB = attSideB === 'CHAMPION' ? challEval : champEval;
  const attackerB = selectShooter(attEvalB.players, incidentPrng);
  const colB = PITCH_GRID_MAP[attackerB.player.attackGridId]?.col ?? 2;
  const defenderB = selectOpposingDefender(defEvalB.players, colB, incidentPrng);
  const startCoordB = getPlayerNormalizedCoords(attackerB.player.attackGridId, attSideB);
  const injuryX = attSideB === 'CHAMPION' ? Math.min(75, Math.max(55, startCoordB.x + 18)) : Math.max(25, Math.min(45, startCoordB.x - 18));
  const injuryCoordB = { x: Math.round(injuryX), y: Math.round(Math.min(85, Math.max(15, startCoordB.y + (incidentPrng() * 10 - 5)))) };
  const actorSideB = attSideB.toLowerCase() as 'champion' | 'challenger';
  incidents.push({
    minute: minB,
    phase: 'SECOND_HALF',
    side: attSideB,
    actor: attackerB.player.canonicalName,
    defender: defenderB.player.canonicalName,
    actionType: 'TACKLE_INJURY',
    outcome: 'STOPPED_CLEAN',
    actionSteps: [
      {
        stepIndex: 0,
        actionType: 'TACKLE_INJURY',
        actorSide: actorSideB,
        actorPlayerId: String(attackerB.player.slotIndex),
        actorName: attackerB.player.canonicalName,
        defenderPlayerId: String(defenderB.player.slotIndex),
        defenderName: defenderB.player.canonicalName,
        outcome: 'STOPPED_CLEAN',
        pathPoints: [startCoordB, injuryCoordB],
        badgeText: '⚠️凶狠铲球倒地',
        stepCommentary: `${defenderB.player.canonicalName}侧方凶狠放铲将高速推进的${attackerB.player.canonicalName}铲翻在地，${attackerB.player.canonicalName}痛苦捂住脚踝！`,
      },
      {
        stepIndex: 1,
        actionType: 'TACKLE_INJURY',
        actorSide: actorSideB,
        actorPlayerId: String(attackerB.player.slotIndex),
        actorName: attackerB.player.canonicalName,
        defenderPlayerId: String(defenderB.player.slotIndex),
        defenderName: defenderB.player.canonicalName,
        outcome: 'STOPPED_CLEAN',
        pathPoints: [injuryCoordB, injuryCoordB],
        badgeText: '🚑队医紧急治疗',
        stepCommentary: `队医迅速入场为${attackerB.player.canonicalName}喷洒冷冻喷雾紧急处理，所幸并无大碍，球员咬牙坚持重返比赛！`,
      },
    ],
  });

  return incidents;
}

function simulateSingleShot(
  phase: SimulationShot['phase'],
  minute: number,
  side: TeamSide,
  attEval: TeamEvaluation,
  defEval: TeamEvaluation,
  oppGkPlayer: SquadPlayer,
  matchup: { qualityMultiplier: number },
  duelMods: DuelTacticalModifiers,
  prng: () => number,
  options?: {
    shooter?: EvaluatedPlayer;
    assisterPlayer?: EvaluatedPlayer;
    defender?: EvaluatedPlayer;
    attTactic?: AttackTactic;
    fromCounter?: boolean;
  }
): SimulationShot {
  const shooter = options?.shooter ?? selectShooter(attEval.players, prng);
  // When the caller already resolved the attacking move, "no assister" is a real outcome and must not be re-rolled.
  let assisterPlayer = options?.assisterPlayer;
  if (!options?.shooter) {
    const assisterName = selectAssister(attEval.players, shooter.player.canonicalName, prng);
    assisterPlayer = assisterName ? attEval.players.find(p => p.player.canonicalName === assisterName) : undefined;
  }
  const assister = assisterPlayer?.player.canonicalName;
  const shooterMeta = PITCH_GRID_MAP[shooter.player.attackGridId];
  const shooterCol = shooterMeta?.col ?? 2;
  const defender = options?.defender ?? selectOpposingDefender(defEval.players, shooterCol, prng);
  const fromCounter = options?.fromCounter ?? false;

  const { steps, duelXgBonus, slideTackleFailed } = generateActionStepsForShot(
    side, shooter, assisterPlayer, defEval, duelMods, prng, {
      attTactic: options?.attTactic,
      fromCounter,
      defender,
    }
  );
  const baseXg = getGridBaseXg(shooter.player.attackGridId);
  const finishing = Math.max(10, shooter.profile?.abilities?.finishing ?? 50);
  const shooterFit = Math.max(0.2, shooter.attackFit ?? 0.5);
  const oppGkAbility = Math.max(10, defEval.goalkeeping ?? 50);

  const finCurve = Math.min(1.6, Math.max(0.45, Math.pow((finishing * (0.4 + 0.6 * shooterFit)) / 78, 1.8)));
  const gkF = Math.min(1.8, Math.max(0.7, Math.pow(78 / oppGkAbility, 1.5)));
  const pressure = Math.min(1.22, Math.max(0.68, 1 + (75 - defender.defendScore) / 110));
  const boxFactor = Math.min(1.15, Math.max(0.85, 0.75 + (attEval.boxPresence / 100) * 0.4));
  const qualityMultiplier = matchup.qualityMultiplier || 1.0;

  let rawXg = (baseXg * 0.75 + duelXgBonus * 0.25) * finCurve * qualityMultiplier * gkF * pressure * boxFactor;
  if (fromCounter) {
    rawXg *= 1.15;
  }
  if (slideTackleFailed) {
    rawXg *= duelMods.failedSlideXgMultiplier;
  }
  const xg = Math.min(0.60, Math.max(0.02, Number(rawXg.toFixed(3))));

  let outcome: SimulationShot['outcome'];
  const dice = prng();
  if (dice < xg) {
    outcome = 'GOAL';
  } else {
    const dice2 = prng();
    const pSave = Math.min(0.50, Math.max(0.20, 0.30 + (oppGkAbility - 70) / 300 + (finishing - 75) / 400));
    const pBlock = Math.min(0.30, Math.max(0.10, 0.20 + (defEval.defense - 70) / 400));
    if (dice2 < pSave) {
      outcome = 'SAVE';
    } else if (dice2 < pSave + pBlock) {
      outcome = 'BLOCK';
    } else {
      outcome = 'MISS';
    }
  }

  return {
    phase,
    minute,
    side,
    shooter: shooter.player.canonicalName,
    assister,
    goalkeeper: oppGkPlayer.canonicalName,
    xg,
    outcome,
    actionSteps: steps,
    duelXgBonus,
    ...(fromCounter ? { fromCounter: true } : {}),
  };
}
function simulatePenaltyShootout(
  champEval: TeamEvaluation,
  challEval: TeamEvaluation,
  champGk: SquadPlayer,
  challGk: SquadPlayer,
  prng: () => number
): { penalties: SimulationPenalty[]; champScore: number; challScore: number; winner: TeamSide } {
  const penalties: SimulationPenalty[] = [];
  let champScore = 0;
  let challScore = 0;
  const champTakers = champEval.players.slice().sort((a, b) => (b.profile?.abilities?.penalties ?? 50) - (a.profile?.abilities?.penalties ?? 50));
  const challTakers = challEval.players.slice().sort((a, b) => (b.profile?.abilities?.penalties ?? 50) - (a.profile?.abilities?.penalties ?? 50));
  const champGkDef = Math.max(10, champEval.goalkeeping ?? 50);
  const challGkDef = Math.max(10, challEval.goalkeeping ?? 50);

  for (let r = 1; r <= 5; r++) {
    const champShooter = champTakers[(r - 1) % champTakers.length];
    const pChamp = Math.min(0.90, Math.max(0.40, 0.75 + (((champShooter?.profile?.abilities?.penalties ?? 75) - 75) - (challGkDef - 75)) * 0.003));
    const champIn = prng() < pChamp;
    if (champIn) champScore++;
    penalties.push({ round: r, side: 'CHAMPION', shooter: champShooter.player.canonicalName, goalkeeper: challGk.canonicalName, scored: champIn });

    const remainingChamp = 5 - r;
    const remainingChallBefore = 5 - (r - 1);
    if (champScore > challScore + remainingChallBefore || challScore > champScore + remainingChamp) break;

    const challShooter = challTakers[(r - 1) % challTakers.length];
    const pChall = Math.min(0.90, Math.max(0.40, 0.75 + (((challShooter?.profile?.abilities?.penalties ?? 75) - 75) - (champGkDef - 75)) * 0.003));
    const challIn = prng() < pChall;
    if (challIn) challScore++;
    penalties.push({ round: r, side: 'CHALLENGER', shooter: challShooter.player.canonicalName, goalkeeper: champGk.canonicalName, scored: challIn });

    const remainingChall = 5 - r;
    if (champScore > challScore + remainingChall || challScore > champScore + remainingChamp) break;
  }

  if (champScore === challScore) {
    for (let r = 6; r <= 20; r++) {
      const champShooter = champTakers[(r - 1) % champTakers.length];
      const pChamp = Math.min(0.90, Math.max(0.40, 0.75 + (((champShooter?.profile?.abilities?.penalties ?? 75) - 75) - (challGkDef - 75)) * 0.003));
      let champIn = prng() < pChamp;

      const challShooter = challTakers[(r - 1) % challTakers.length];
      const pChall = Math.min(0.90, Math.max(0.40, 0.75 + (((challShooter?.profile?.abilities?.penalties ?? 75) - 75) - (champGkDef - 75)) * 0.003));
      let challIn = prng() < pChall;

      if (r === 20 && champIn === challIn) {
        const champDecider = pChamp * (1 - pChall);
        const challDecider = pChall * (1 - pChamp);
        champIn = prng() < champDecider / (champDecider + challDecider);
        challIn = !champIn;
      }

      if (champIn) champScore++;
      penalties.push({ round: r, side: 'CHAMPION', shooter: champShooter.player.canonicalName, goalkeeper: challGk.canonicalName, scored: champIn });

      if (challIn) challScore++;
      penalties.push({ round: r, side: 'CHALLENGER', shooter: challShooter.player.canonicalName, goalkeeper: champGk.canonicalName, scored: challIn });

      if (champScore !== challScore) break;
    }
  }

  const winner: TeamSide = champScore > challScore ? 'CHAMPION' : 'CHALLENGER';
  return { penalties, champScore, challScore, winner };
}

function buildPlayerFeedbacksAndStats(
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  champEval: TeamEvaluation,
  challEval: TeamEvaluation,
  shots: SimulationShot[],
  penalties: SimulationPenalty[],
  winner: TeamSide,
  prng: () => number,
  duels: SimulationDuelEvent[] = []
) {
  interface MutablePlayerStats {
    goals: number;
    assists: number;
    shots: number;
    shotsOnTarget: number;
    saves: number;
    side: TeamSide;
    dribblesAttempted: number;
    dribblesSucceeded: number;
    ankleBreakers: number;
    oneTouchCombos: number;
    tacklesSucceeded: number;
    interceptions: number;
  }
  const statsMap = new Map<string, MutablePlayerStats>();
  const initStats = (side: TeamSide, name: string) => ({
    goals: 0, assists: 0, shots: 0, shotsOnTarget: 0, saves: 0, side,
    dribblesAttempted: 0, dribblesSucceeded: 0, ankleBreakers: 0,
    oneTouchCombos: 0, tacklesSucceeded: 0, interceptions: 0,
  });
  champion.players.forEach(p => statsMap.set(`CHAMPION:${p.canonicalName}`, initStats('CHAMPION', p.canonicalName)));
  challenger.players.forEach(p => statsMap.set(`CHALLENGER:${p.canonicalName}`, initStats('CHALLENGER', p.canonicalName)));

  for (const s of shots) {
    const shooterStats = statsMap.get(`${s.side}:${s.shooter}`);
    if (shooterStats) {
      shooterStats.shots++;
      if (s.outcome === 'GOAL' || s.outcome === 'SAVE') shooterStats.shotsOnTarget++;
      if (s.outcome === 'GOAL') shooterStats.goals++;
    }
    if (s.assister && s.outcome === 'GOAL') {
      const assisterStats = statsMap.get(`${s.side}:${s.assister}`);
      if (assisterStats) assisterStats.assists++;
    }
    if (s.outcome === 'SAVE') {
      const oppSide = s.side === 'CHAMPION' ? 'CHALLENGER' : 'CHAMPION';
      const gkStats = statsMap.get(`${oppSide}:${s.goalkeeper}`);
      if (gkStats) gkStats.saves++;
    }
  }

  const allActionSteps = [
    ...shots.flatMap(s => s.actionSteps ?? []),
    ...duels.flatMap(d => d.actionSteps ?? []),
  ];
  for (const step of allActionSteps) {
    const attSide: TeamSide = step.actorSide === 'champion' ? 'CHAMPION' : 'CHALLENGER';
    const defSide: TeamSide = attSide === 'CHAMPION' ? 'CHALLENGER' : 'CHAMPION';
    const actorStats = statsMap.get(`${attSide}:${step.actorName}`);
    if (actorStats) {
      if (step.actionType === 'CHAIN_DRIBBLE' || step.actionType === 'ANKLE_BREAKER') {
        actorStats.dribblesAttempted++;
        if (step.outcome === 'SUCCESS') {
          actorStats.dribblesSucceeded++;
          if (step.actionType === 'ANKLE_BREAKER') actorStats.ankleBreakers++;
        }
      } else if (step.actionType === 'ONE_TOUCH_COMBO' && step.outcome === 'SUCCESS') {
        actorStats.oneTouchCombos++;
      }
    }
    if (step.secondaryPlayerName && step.actionType === 'ONE_TOUCH_COMBO' && step.outcome === 'SUCCESS') {
      const secStats = statsMap.get(`${attSide}:${step.secondaryPlayerName}`);
      if (secStats) secStats.oneTouchCombos++;
    }
    if (step.defenderName) {
      const defStats = statsMap.get(`${defSide}:${step.defenderName}`);
      if (defStats) {
        if (step.outcome === 'STOPPED_CLEAN' || step.outcome === 'STOPPED_CORNER' || step.outcome === 'COUNTER_TRIGGERED') {
          if (step.actionType === 'SLIDING_TACKLE') {
            defStats.tacklesSucceeded++;
          } else if (step.actionType === 'INTERCEPTION') {
            defStats.interceptions++;
          }
        }
      }
    }
  }

  const penaltyScoredMap = new Map<string, number>();
  for (const pen of penalties) {
    if (pen.scored) {
      const k = `${pen.side}:${pen.shooter}`;
      penaltyScoredMap.set(k, (penaltyScoredMap.get(k) || 0) + 1);
    }
  }

  const buildSide = (team: TeamConfiguration, evalRes: TeamEvaluation, side: TeamSide) => {
    return evalRes.players.map(ep => {
      const p = ep.player;
      const key = `${side}:${p.canonicalName}`;
      const st = statsMap.get(key) || initStats(side, p.canonicalName);
      let r = 6.0 + st.goals * 1.3 + st.assists * 0.9 + st.saves * 0.45 + st.shotsOnTarget * 0.15 + (st.shots - st.shotsOnTarget) * 0.05;
      r += st.dribblesSucceeded * 0.15;
      r += st.ankleBreakers * 0.25;
      r += st.oneTouchCombos * 0.12;
      r += (st.tacklesSucceeded + st.interceptions) * 0.22;
      r += (ep.attackFit - 0.75) * 0.8 + (ep.defenseFit - 0.75) * 0.8 + (winner === side ? 0.35 : -0.25);
      if (penaltyScoredMap.has(key)) r += (penaltyScoredMap.get(key) || 0) * 0.3;
      if (p.defenseGridId === 'GK') {
        const oppGoals = shots.filter(s => s.outcome === 'GOAL' && s.side !== side).length;
        r -= Math.min(1.2, oppGoals * 0.25);
      }
      const rating = Number(Math.min(10.0, Math.max(1.0, r)).toFixed(1));

      let keyStatsSummary = '';
      if (st.goals > 0 || st.assists > 0) {
        keyStatsSummary = `${st.goals}球${st.assists > 0 ? st.assists + '助攻' : ''}，${st.shots}射${st.shotsOnTarget}正`;
      } else if (p.defenseGridId === 'GK' || st.saves > 0) {
        keyStatsSummary = st.saves > 0 ? `完成${st.saves}次扑救` : '0次扑救';
      } else if (st.shots > 0) {
        keyStatsSummary = `${st.shots}次射门${st.shotsOnTarget > 0 ? st.shotsOnTarget + '次射正' : ''}`;
      } else if (st.dribblesSucceeded > 0 || st.ankleBreakers > 0) {
        keyStatsSummary = `${st.dribblesSucceeded}次成功过人${st.ankleBreakers > 0 ? `(${st.ankleBreakers}次晃飞)` : ''}`;
      } else if (st.tacklesSucceeded > 0 || st.interceptions > 0) {
        keyStatsSummary = `${st.tacklesSucceeded + st.interceptions}次成功抢断/拦截`;
      } else if (st.oneTouchCombos > 0) {
        keyStatsSummary = `参与${st.oneTouchCombos}次一脚出球配合`;
      } else {
        keyStatsSummary = '0球0助攻，0射门/0扑救';
      }

      let performanceNote = '';
      if (ep.attackFit < 0.6 || ep.defenseFit < 0.6) {
        performanceNote = `位置错位客串（攻${p.attackGridId}/防${p.defenseGridId}），战力发挥折损明显`;
      } else if (ep.profile?.source === 'TEMPLATE') {
        performanceNote = `基于${ep.profile.primaryPosition}模板估算能力，发挥中规中矩`;
      } else {
        performanceNote = `在${p.attackGridId}攻/${p.defenseGridId}防位置积极参与战术运转`;
      }

      return {
        feedback: { side, playerName: p.canonicalName, rating, keyStatsSummary, performanceNote },
        playerStats: {
          side,
          playerName: p.canonicalName,
          goals: st.goals,
          assists: st.assists,
          shots: st.shots,
          shotsOnTarget: st.shotsOnTarget,
          saves: st.saves,
          rating,
          dribblesAttempted: st.dribblesAttempted,
          dribblesSucceeded: st.dribblesSucceeded,
          ankleBreakers: st.ankleBreakers,
          oneTouchCombos: st.oneTouchCombos,
          tacklesSucceeded: st.tacklesSucceeded,
          interceptions: st.interceptions,
        },
      };
    });
  };

  const champRes = buildSide(champion, champEval, 'CHAMPION');
  const challRes = buildSide(challenger, challEval, 'CHALLENGER');
  const playerFeedbacks = [...champRes.map(d => d.feedback), ...challRes.map(d => d.feedback)];
  const playerStats = [...champRes.map(d => d.playerStats), ...challRes.map(d => d.playerStats)];

  let highestRating = -1;
  for (const f of playerFeedbacks) {
    if (f.rating > highestRating) highestRating = f.rating;
  }
  const topCandidates = playerFeedbacks.filter(f => f.rating === highestRating);
  const mvpChoice = topCandidates.length > 0 ? topCandidates[Math.floor(prng() * topCandidates.length)] : playerFeedbacks[0];
  const mvpName = mvpChoice ? mvpChoice.playerName : 'MVP';
  if (mvpChoice) {
    mvpChoice.performanceNote = `【全场MVP】${mvpChoice.performanceNote}`;
  }

  return { playerFeedbacks, playerStats, mvpPlayerName: mvpName };
}
function buildTeamDiagnostics(
  team: TeamConfiguration,
  evaluation: TeamEvaluation,
  matchup: { reasons: string[] },
  shots: SimulationShot[],
  side: TeamSide,
  possessions?: SimulationPossessionBlock[]
): SimulationTeamDiagnostics {
  const teamShots = shots.filter(s => s.side === side);
  const xgTotal = teamShots.reduce((sum, s) => sum + s.xg, 0);

  let possessionPercent = 50;
  if (possessions && possessions.length > 0) {
    const totalChamp = possessions.reduce((sum, p) => sum + p.champion, 0);
    const totalChall = possessions.reduce((sum, p) => sum + p.challenger, 0);
    const total = totalChamp + totalChall;
    if (total > 0) {
      possessionPercent = side === 'CHAMPION'
        ? Math.round((totalChamp / total) * 100)
        : Math.round((totalChall / total) * 100);
    }
  }

  const fourDReason = `四维评估：巅峰${evaluation.pillars.peak}｜阵容${evaluation.pillars.squad}｜战术${evaluation.pillars.tactics}｜阵型${evaluation.pillars.formation}｜综合${evaluation.pillars.overall}`;
  const tacticalReasons = [fourDReason, ...matchup.reasons];

  return {
    attack: evaluation.attack,
    creation: evaluation.creation,
    defense: evaluation.defense,
    goalkeeping: evaluation.goalkeeping,
    transition: evaluation.transition,
    stamina: evaluation.stamina,
    width: evaluation.width,
    connection: evaluation.connection,
    boxPresence: evaluation.boxPresence,
    coverage: evaluation.coverage,
    warnings: evaluation.warnings,
    tacticalReasons,
    expectedGoals: Number(xgTotal.toFixed(2)),
    profiles: evaluation.players.map(ep => ({
      playerName: ep.player.canonicalName,
      source: ep.profile?.source ?? 'TEMPLATE',
      attackFit: ep.attackFit,
      defenseFit: ep.defenseFit,
    })),
    pillars: evaluation.pillars,
    possession: possessionPercent,
    midfieldControl: evaluation.midfieldControl,
    tacticalFit: { attack: evaluation.attackTacticFit, defense: evaluation.defenseTacticFit },
  };
}

function buildTacticalSummary(
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  winner: TeamSide,
  champMatchup: { reasons: string[] },
  challMatchup: { reasons: string[] },
  champEval: TeamEvaluation,
  challEval: TeamEvaluation
): string {
  const winTeam = winner === 'CHAMPION' ? champion : challenger;
  const winReasons = winner === 'CHAMPION' ? champMatchup.reasons : challMatchup.reasons;
  const highlight = winReasons.length > 0 ? winReasons[0] : `${winTeam.managerName}战术发挥更为稳健`;
  const fourDCompare = ` 四维对比（擂主:挑战者）巅峰${champEval.pillars.peak}:${challEval.pillars.peak}｜阵容${champEval.pillars.squad}:${challEval.pillars.squad}｜战术${champEval.pillars.tactics}:${challEval.pillars.tactics}｜阵型${champEval.pillars.formation}:${challEval.pillars.formation}。`;
  return `本场对决${winTeam.managerName}取胜。${highlight}${fourDCompare}`;
}
function simulateBaseMatch(
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  prng: () => number,
  seed: number
): Stage1SimulationResult {
  if (champion.players.length !== 11 || challenger.players.length !== 11) {
    throw new Error('双方均需满编11人方可推演');
  }
  const champGk = getGoalkeeper(champion, 'CHAMPION');
  const challGk = getGoalkeeper(challenger, 'CHALLENGER');
  const champEval = evaluateTeam(champion);
  const challEval = evaluateTeam(challenger);
  const champMatchup = getTacticalMatchup(champion, challenger, champEval, challEval);
  const challMatchup = getTacticalMatchup(challenger, champion, challEval, champEval);
  const champDuelMods = getDuelTacticalModifiers(champion, challenger, champEval, challEval);
  const challDuelMods = getDuelTacticalModifiers(challenger, champion, challEval, champEval);

  const shots: SimulationShot[] = [];
  const duels: SimulationDuelEvent[] = [];
  const possessions: SimulationPossessionBlock[] = [];

  const appendShot = (shot: SimulationShot) => {
    // Bound extreme games to the score editor's range without rewriting recorded goals.
    if (shots.filter(s => s.side === shot.side).length < 20) shots.push(shot);
  };

  const champEffStamina = getEffectiveStamina(champion, champEval);
  const challEffStamina = getEffectiveStamina(challenger, challEval);
  const cMid = champEval.midfieldControl;
  const hMid = challEval.midfieldControl;
  const cSquad = champEval.squadStrength;
  const hSquad = challEval.squadStrength;
  const cBias = getTacticPossessionBias(champion.attackTactic, champion.defenseTactic, champEval.attackTacticFit);
  const hBias = getTacticPossessionBias(challenger.attackTactic, challenger.defenseTactic, challEval.attackTacticFit);

  let currChampGoals = 0;
  let currChallGoals = 0;

  const scoreGoal = (side: TeamSide) => {
    if (side === 'CHAMPION') currChampGoals++;
    else currChallGoals++;
  };

  // One time block of the possession chain: possession share -> progression -> 1v1 beat -> shot / duel -> counter.
  const playBlock = (cfg: {
    phase: SimulationShot['phase'];
    minStart: number;
    maxMinute: number;
    attacks: number;
    applyScoreState: boolean;
    applyLeadState: boolean;
    champFatigue: number;
    challFatigue: number;
  }) => {
    const { phase, minStart, maxMinute } = cfg;
    const goalDiff = currChampGoals - currChallGoals;
    const scoreContext = cfg.applyScoreState ? -Math.sign(goalDiff) * Math.min(0.08, Math.abs(goalDiff) * 0.04) : 0;
    const leadShareAdj = cfg.applyLeadState ? -Math.sign(goalDiff) * 0.04 : 0;
    const champShare = Math.min(0.72, Math.max(0.28, 0.5 + (cMid - hMid) / 200 + (cSquad - hSquad) / 400 + cBias - hBias + scoreContext + leadShareAdj));
    // Tactical style shifts possession, but direct styles trade ball time for faster progression:
    // only STYLE_VOLUME_WEIGHT of the style-driven share change converts into extra chance volume.
    const shareNoStyle = Math.min(0.72, Math.max(0.28, champShare - (cBias - hBias)));
    const champVolumeAdj = (shareNoStyle + STYLE_VOLUME_WEIGHT * (champShare - shareNoStyle)) / champShare;
    const challVolumeAdj = (1 - shareNoStyle - STYLE_VOLUME_WEIGHT * (champShare - shareNoStyle)) / (1 - champShare);

    const rawChampAttacks = cfg.attacks * champShare;
    const champAttacks = Math.floor(rawChampAttacks) + (prng() < (rawChampAttacks % 1) ? 1 : 0);
    const challAttacks = cfg.attacks - champAttacks;
    possessions.push({ phase, champion: champAttacks, challenger: challAttacks });

    const blockTurns: { side: TeamSide; minute: number }[] = [];
    for (let i = 0; i < champAttacks; i++) blockTurns.push({ side: 'CHAMPION', minute: Math.min(maxMinute, minStart + Math.floor(prng() * 15)) });
    for (let i = 0; i < challAttacks; i++) blockTurns.push({ side: 'CHALLENGER', minute: Math.min(maxMinute, minStart + Math.floor(prng() * 15)) });
    for (let i = blockTurns.length - 1; i > 0; i--) {
      const j = Math.floor(prng() * (i + 1));
      [blockTurns[i], blockTurns[j]] = [blockTurns[j], blockTurns[i]];
    }
    blockTurns.sort((a, b) => a.minute - b.minute);

    let duelsInBlock = 0;
    for (const turn of blockTurns) {
      const attSide = turn.side;
      const isChamp = attSide === 'CHAMPION';
      const defSide: TeamSide = isChamp ? 'CHALLENGER' : 'CHAMPION';
      const attTeam = isChamp ? champion : challenger;
      const defTeam = isChamp ? challenger : champion;
      const attEval = isChamp ? champEval : challEval;
      const defEval = isChamp ? challEval : champEval;
      const matchup = isChamp ? champMatchup : challMatchup;
      const duelMods = isChamp ? champDuelMods : challDuelMods;
      const attFatigue = isChamp ? cfg.champFatigue : cfg.challFatigue;
      const defFatigue = isChamp ? cfg.challFatigue : cfg.champFatigue;

      const baseProg = Math.min(0.80, Math.max(0.30, 0.5 + (attEval.creation * 0.5 + attEval.connection * 0.2 + attEval.midfieldControl * 0.3 - defEval.defense * 0.65 - defEval.midfieldControl * 0.35) / 155));
      let pProg = Math.min(0.92, baseProg * (isChamp ? champVolumeAdj : challVolumeAdj)) * attFatigue;
      const oppIsLeading = isChamp ? currChallGoals > currChampGoals : currChampGoals > currChallGoals;
      if (cfg.applyLeadState && oppIsLeading) pProg *= 0.95; // leading side sits deeper
      if (prng() >= pProg) continue;

      const shooter = selectShooter(attEval.players, prng);
      const defender = selectOpposingDefender(defEval.players, PITCH_GRID_MAP[shooter.player.attackGridId]?.col ?? 2, prng);
      const assisterName = selectAssister(attEval.players, shooter.player.canonicalName, prng);
      const assisterPlayer = assisterName ? attEval.players.find(p => p.player.canonicalName === assisterName) : undefined;

      const passerCombo = assisterPlayer ? assisterPlayer.comboScore : shooter.comboScore;
      const attScore = Math.max(shooter.dribbleScore, passerCombo) * attFatigue;
      const diff = (attScore * (matchup.chanceMultiplier || 1.0) - defender.defendScore * defFatigue) / 12 + BEAT_BIAS;
      const pBeat = Math.min(0.85, Math.max(0.20, 1 / (1 + Math.exp(-diff))));

      if (prng() < pBeat) {
        const shot = simulateSingleShot(phase, turn.minute, attSide, attEval, defEval, isChamp ? challGk : champGk, matchup, duelMods, prng, {
          shooter, assisterPlayer, defender, attTactic: attTeam.attackTactic, fromCounter: false,
        });
        appendShot(shot);
        if (shot.outcome === 'GOAL') scoreGoal(attSide);
        continue;
      }
      const pDuel = Math.min(0.75, Math.max(0.35, 0.45 + (defender.defendScore - 75) * 0.01));
      if (!(duelsInBlock < 2 && prng() < pDuel)) continue;
      duelsInBlock++;
      const duelEv = generateDefensiveDuel(turn.minute, phase, attSide, attEval, defEval, duelMods, prng, shooter, defender);
      duels.push(duelEv);
      if (duelEv.outcome !== 'COUNTER_TRIGGERED') continue;
      const pCounter = Math.min(0.75, Math.max(0.25, 0.42 + (defTeam.attackTactic === 'QUICK_COUNTER' ? 0.18 : 0) + (defEval.transition - 70) / 220 + (defEval.defense - 75) / 250));
      if (prng() >= pCounter) continue;
      const cShooter = selectShooter(defEval.players, prng);
      const cAssisterName = selectAssister(defEval.players, cShooter.player.canonicalName, prng);
      const cAssisterPlayer = cAssisterName ? defEval.players.find(p => p.player.canonicalName === cAssisterName) : undefined;
      const cDefender = selectOpposingDefender(attEval.players, PITCH_GRID_MAP[cShooter.player.attackGridId]?.col ?? 2, prng);
      const counterShot = simulateSingleShot(phase, Math.min(maxMinute, turn.minute + 1), defSide, defEval, attEval, isChamp ? champGk : challGk,
        isChamp ? challMatchup : champMatchup, isChamp ? challDuelMods : champDuelMods, prng, {
          shooter: cShooter, assisterPlayer: cAssisterPlayer, defender: cDefender, attTactic: defTeam.attackTactic, fromCounter: true,
        });
      appendShot(counterShot);
      if (counterShot.outcome === 'GOAL') scoreGoal(defSide);
    }
  };

  // 6 blocks in regulation (15 mins each); score state from 45', game management + fatigue from 60'.
  for (let block = 0; block < 6; block++) {
    const isLate = block >= 4;
    playBlock({
      phase: block < 3 ? 'FIRST_HALF' : 'SECOND_HALF', minStart: block * 15 + 1, maxMinute: block < 3 ? 45 : 90,
      attacks: ATTACKS_PER_BLOCK, applyScoreState: block >= 3, applyLeadState: isLate,
      champFatigue: isLate ? getFatigueFactor(champEffStamina, false) : 1.0,
      challFatigue: isLate ? getFatigueFactor(challEffStamina, false) : 1.0,
    });
  }

  shots.sort((a, b) => a.minute - b.minute);
  duels.sort((a, b) => a.minute - b.minute);

  const regChamp = shots.filter(s => s.outcome === 'GOAL' && s.side === 'CHAMPION').length;
  const regChall = shots.filter(s => s.outcome === 'GOAL' && s.side === 'CHALLENGER').length;
  const regularTimeScore = { champion: regChamp, challenger: regChall };

  let extraTimeScore: { champion: number; challenger: number } | undefined;
  let penaltyScore: { champion: number; challenger: number } | undefined;
  let penalties: SimulationPenalty[] = [];
  let winner: TeamSide;

  if (regChamp !== regChall) {
    winner = regChamp > regChall ? 'CHAMPION' : 'CHALLENGER';
  } else {
    // Extra time
    const etAttacksPerBlock = Math.round(ATTACKS_PER_BLOCK * 0.75);
    const etChampFatigue = getFatigueFactor(champEffStamina, true);
    const etChallFatigue = getFatigueFactor(challEffStamina, true);

    for (let etBlock = 0; etBlock < 2; etBlock++) {
      playBlock({
        phase: 'EXTRA_TIME', minStart: 91 + etBlock * 15, maxMinute: 120,
        attacks: etAttacksPerBlock, applyScoreState: true, applyLeadState: true,
        champFatigue: etChampFatigue, challFatigue: etChallFatigue,
      });
    }
    shots.sort((a, b) => a.minute - b.minute);
    duels.sort((a, b) => a.minute - b.minute);
    const etChamp = shots.filter(s => s.outcome === 'GOAL' && s.side === 'CHAMPION').length;
    const etChall = shots.filter(s => s.outcome === 'GOAL' && s.side === 'CHALLENGER').length;
    extraTimeScore = { champion: etChamp, challenger: etChall };

    if (etChamp !== etChall) {
      winner = etChamp > etChall ? 'CHAMPION' : 'CHALLENGER';
    } else {
      const penRes = simulatePenaltyShootout(champEval, challEval, champGk, challGk, prng);
      penalties = penRes.penalties;
      penaltyScore = { champion: penRes.champScore, challenger: penRes.challScore };
      winner = penRes.winner;
    }
  }

  const { playerFeedbacks, playerStats, mvpPlayerName } = buildPlayerFeedbacksAndStats(
    champion, challenger, champEval, challEval, shots, penalties, winner, prng, duels
  );

  const incidentPrng = createPrng(((seed ^ 0x9e3779b9) >>> 0));
  const incidents = generatePitchIncidents(champion, challenger, champEval, challEval, incidentPrng);
  duels.push(...incidents);
  duels.sort((a, b) => a.minute - b.minute);

  const simulation: SimulationDetails = {
    version: ENGINE_VERSION,
    seed,
    source: 'ENGINE',
    analysisSource: 'BUILTIN',
    shots,
    duels,
    possessions,
    penalties,
    playerStats,
    teams: {
      champion: buildTeamDiagnostics(champion, champEval, champMatchup, shots, 'CHAMPION', possessions),
      challenger: buildTeamDiagnostics(challenger, challEval, challMatchup, shots, 'CHALLENGER', possessions),
    },
  };

  return {
    regularTimeScore,
    extraTimeScore,
    penaltyScore,
    winner,
    tacticalSummary: buildTacticalSummary(champion, challenger, winner, champMatchup, challMatchup, champEval, challEval),
    mvpPlayerName,
    playerFeedbacks,
    simulation,
  };
}
export function simulateMatch(
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  options?: { seed?: number }
): Stage1SimulationResult {
  if (options?.seed !== undefined) {
    if (typeof options.seed !== 'number' || Number.isNaN(options.seed) || !Number.isInteger(options.seed) || options.seed < 0 || options.seed > 0xffffffff) {
      throw new Error('随机种子必须是 0～4294967295 的整数');
    }
  }
  const seed = options?.seed !== undefined ? (options.seed >>> 0) : defaultSeed();
  const prng = createPrng(seed);

  const hasChampSuper = champion.players.some(p => p.isSuperstar);
  const hasChallSuper = challenger.players.some(p => p.isSuperstar);
  const wChamp = hasChampSuper ? 1.2 : 1.0;
  const wChall = hasChallSuper ? 1.2 : 1.0;
  const superstarWeights = { champion: wChamp, challenger: wChall };

  if (wChamp === wChall) {
    const result = simulateBaseMatch(champion, challenger, prng, seed);
    result.simulation!.superstarWeights = superstarWeights;
    return result;
  }

  const highSide: TeamSide = wChamp > wChall ? 'CHAMPION' : 'CHALLENGER';
  const acceptProb = 1.0 / 1.2;

  let result: Stage1SimulationResult | undefined;
  for (let iter = 0; iter < 10000; iter++) {
    const candidate = simulateBaseMatch(champion, challenger, prng, seed);
    if (candidate.winner === highSide) {
      result = candidate;
      break;
    }
    if (prng() < acceptProb) {
      result = candidate;
      break;
    }
  }

  if (!result) {
    throw new Error('Rejection sampling exceeded iteration limit');
  }
  result.simulation!.seed = seed;
  result.simulation!.superstarWeights = superstarWeights;
  return result;
}
export function rebuildMatchResult(
  edited: Stage1SimulationResult,
  champion: TeamConfiguration,
  challenger: TeamConfiguration,
  seed?: number
): Stage1SimulationResult {
  if (seed !== undefined) {
    if (typeof seed !== 'number' || Number.isNaN(seed) || !Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
      throw new Error('随机种子必须是 0～4294967295 的整数');
    }
  }
  const reg = edited.regularTimeScore;
  if (!reg || typeof reg.champion !== 'number' || typeof reg.challenger !== 'number' ||
      !Number.isInteger(reg.champion) || !Number.isInteger(reg.challenger) ||
      reg.champion < 0 || reg.champion > 20 || reg.challenger < 0 || reg.challenger > 20) {
    throw new Error('常规赛比分必须为0～20的整数');
  }

  const isRegDraw = reg.champion === reg.challenger;
  const et = edited.extraTimeScore;
  const pen = edited.penaltyScore;

  if (!isRegDraw) {
    if (et !== undefined || pen !== undefined) {
      throw new Error('Extra time after a regulation winner must be rejected');
    }
  } else {
    if (!et || typeof et.champion !== 'number' || typeof et.challenger !== 'number' ||
        !Number.isInteger(et.champion) || !Number.isInteger(et.challenger) ||
        et.champion < reg.champion || et.challenger < reg.challenger ||
        et.champion > 20 || et.challenger > 20) {
      throw new Error('加时比分无效：打平时必须包含不小于常规赛的整数加时比分（<=20）');
    }
    const isEtDraw = et.champion === et.challenger;
    if (!isEtDraw) {
      if (pen !== undefined) {
        throw new Error('加时赛决出胜负时不得提供点球比分');
      }
    } else {
      if (!pen || typeof pen.champion !== 'number' || typeof pen.challenger !== 'number' ||
          !Number.isInteger(pen.champion) || !Number.isInteger(pen.challenger) ||
          pen.champion < 0 || pen.challenger < 0 || pen.champion > 20 || pen.challenger > 20 ||
          pen.champion === pen.challenger) {
        throw new Error('点球比分无效：加时打平时必须提供决出胜负的点球比分');
      }
      const maxP = Math.max(pen.champion, pen.challenger);
      const diffP = Math.abs(pen.champion - pen.challenger);
      if (maxP > 5) {
        if (diffP !== 1) {
          throw new Error(`点球比分不可达：加时骤死赛分差必须为1（当前 ${pen.champion}:${pen.challenger}）`);
        }
      } else {
        const seq = findFiveRoundPenaltySequence(pen.champion, pen.challenger);
        if (!seq) {
          throw new Error(`点球比分不可达：${pen.champion}:${pen.challenger} 无法在5轮内通过合法提前结束规则形成`);
        }
      }
    }
  }

  const expectedWinner: TeamSide = pen
    ? (pen.champion > pen.challenger ? 'CHAMPION' : 'CHALLENGER')
    : et
    ? (et.champion > et.challenger ? 'CHAMPION' : 'CHALLENGER')
    : (reg.champion > reg.challenger ? 'CHAMPION' : 'CHALLENGER');

  if (champion.players.length !== 11 || challenger.players.length !== 11) {
    throw new Error('双方均需满编11人方可推演');
  }
  if (!champion.players.some(p => p.defenseGridId === 'GK') || !challenger.players.some(p => p.defenseGridId === 'GK')) {
    throw new Error('双方均需设置防守守门员（GK格）');
  }

  const s = seed !== undefined ? (seed >>> 0) : defaultSeed();
  const prng = createPrng(s);

  const champGk = getGoalkeeper(champion, 'CHAMPION');
  const challGk = getGoalkeeper(challenger, 'CHALLENGER');
  const champEval = evaluateTeam(champion);
  const challEval = evaluateTeam(challenger);
  const champMatchup = getTacticalMatchup(champion, challenger, champEval, challEval);
  const challMatchup = getTacticalMatchup(challenger, champion, challEval, champEval);
  const champDuelMods = getDuelTacticalModifiers(champion, challenger, champEval, challEval);
  const challDuelMods = getDuelTacticalModifiers(challenger, champion, challEval, champEval);

  const shots: SimulationShot[] = [];
  const duels: SimulationDuelEvent[] = [];

  const addSideShots = (side: TeamSide, goalCountReg: number, goalCountEt: number) => {
    const attEval = side === 'CHAMPION' ? champEval : challEval;
    const defEval = side === 'CHAMPION' ? challEval : champEval;
    const oppGk = side === 'CHAMPION' ? challGk : champGk;
    const matchup = side === 'CHAMPION' ? champMatchup : challMatchup;
    const duelMods = side === 'CHAMPION' ? champDuelMods : challDuelMods;

    const totalRegShots = Math.max(7, goalCountReg + 5);
    const goalIndices = new Set<number>();
    while (goalIndices.size < goalCountReg) {
      goalIndices.add(Math.floor(prng() * totalRegShots));
    }

    for (let i = 0; i < totalRegShots; i++) {
      const isFirstHalf = i < Math.ceil(totalRegShots / 2);
      const min = isFirstHalf ? Math.min(45, 1 + Math.floor(prng() * 45)) : Math.min(90, 46 + Math.floor(prng() * 45));
      const phase: SimulationShot['phase'] = isFirstHalf ? 'FIRST_HALF' : 'SECOND_HALF';
      const shooter = selectShooter(attEval.players, prng);
      const assister = selectAssister(attEval.players, shooter.player.canonicalName, prng);
      const assisterPlayer = assister ? attEval.players.find(p => p.player.canonicalName === assister) : undefined;
      const isGoal = goalIndices.has(i);
      const { steps, duelXgBonus } = generateActionStepsForShot(
        side, shooter, isGoal ? assisterPlayer : undefined, defEval, duelMods, prng
      );
      const outcome: SimulationShot['outcome'] = isGoal ? 'GOAL' : (prng() < 0.45 ? 'SAVE' : (prng() < 0.65 ? 'BLOCK' : 'MISS'));
      const xg = isGoal ? Math.min(0.65, Math.max(0.20, Number((0.25 + prng() * 0.35).toFixed(3)))) : Number((0.03 + prng() * 0.12).toFixed(3));
      shots.push({
        phase, minute: min, side, shooter: shooter.player.canonicalName,
        assister: isGoal ? assister : undefined, goalkeeper: oppGk.canonicalName,
        xg, outcome, actionSteps: steps, duelXgBonus,
      });
    }

    if (et) {
      const totalEtShots = Math.max(3, goalCountEt + 2);
      const etGoalIndices = new Set<number>();
      while (etGoalIndices.size < goalCountEt) {
        etGoalIndices.add(Math.floor(prng() * totalEtShots));
      }
      for (let i = 0; i < totalEtShots; i++) {
        const min = Math.min(120, 91 + Math.floor(prng() * 30));
        const shooter = selectShooter(attEval.players, prng);
        const assister = selectAssister(attEval.players, shooter.player.canonicalName, prng);
        const assisterPlayer = assister ? attEval.players.find(p => p.player.canonicalName === assister) : undefined;
        const isGoal = etGoalIndices.has(i);
        const { steps, duelXgBonus } = generateActionStepsForShot(
          side, shooter, isGoal ? assisterPlayer : undefined, defEval, duelMods, prng
        );
        const outcome: SimulationShot['outcome'] = isGoal ? 'GOAL' : (prng() < 0.45 ? 'SAVE' : (prng() < 0.65 ? 'BLOCK' : 'MISS'));
        const xg = isGoal ? Math.min(0.65, Math.max(0.20, Number((0.25 + prng() * 0.35).toFixed(3)))) : Number((0.03 + prng() * 0.12).toFixed(3));
        shots.push({
          phase: 'EXTRA_TIME', minute: min, side, shooter: shooter.player.canonicalName,
          assister: isGoal ? assister : undefined, goalkeeper: oppGk.canonicalName,
          xg, outcome, actionSteps: steps, duelXgBonus,
        });
      }
    }
  };

  addSideShots('CHAMPION', reg.champion, et ? et.champion - reg.champion : 0);
  addSideShots('CHALLENGER', reg.challenger, et ? et.challenger - reg.challenger : 0);

  for (let block = 0; block < 4; block++) {
    const min = Math.min(90, 10 + block * 20 + Math.floor(prng() * 15));
    const phase = min <= 45 ? 'FIRST_HALF' : 'SECOND_HALF';
    const attSide: TeamSide = block % 2 === 0 ? 'CHAMPION' : 'CHALLENGER';
    const attEval = attSide === 'CHAMPION' ? champEval : challEval;
    const defEval = attSide === 'CHAMPION' ? challEval : champEval;
    const duelMods = attSide === 'CHAMPION' ? champDuelMods : challDuelMods;
    duels.push(generateDefensiveDuel(min, phase, attSide, attEval, defEval, duelMods, prng));
  }

  shots.sort((a, b) => a.minute - b.minute);
  duels.sort((a, b) => a.minute - b.minute);

  const penalties: SimulationPenalty[] = pen ? buildLegalPenalties(pen, champEval, challEval, champGk, challGk) : [];

  const possessions: SimulationPossessionBlock[] = [];
  const cMid = champEval.midfieldControl;
  const hMid = challEval.midfieldControl;
  const cSquad = champEval.squadStrength;
  const hSquad = challEval.squadStrength;
  const cBias = getTacticPossessionBias(champion.attackTactic, champion.defenseTactic, champEval.attackTacticFit);
  const hBias = getTacticPossessionBias(challenger.attackTactic, challenger.defenseTactic, challEval.attackTacticFit);
  let champShare = 0.5 + (cMid - hMid) / 200 + (cSquad - hSquad) / 400 + cBias - hBias;
  champShare = Math.min(0.72, Math.max(0.28, champShare));

  for (let block = 0; block < 6; block++) {
    const rawChamp = ATTACKS_PER_BLOCK * champShare;
    const champAttacks = Math.floor(rawChamp) + (prng() < (rawChamp % 1) ? 1 : 0);
    const challAttacks = ATTACKS_PER_BLOCK - champAttacks;
    possessions.push({ phase: block < 3 ? 'FIRST_HALF' : 'SECOND_HALF', champion: champAttacks, challenger: challAttacks });
  }
  if (et) {
    const etAttacks = Math.round(ATTACKS_PER_BLOCK * 0.75);
    for (let etBlock = 0; etBlock < 2; etBlock++) {
      const rawChamp = etAttacks * champShare;
      const champAttacks = Math.floor(rawChamp) + (prng() < (rawChamp % 1) ? 1 : 0);
      const challAttacks = etAttacks - champAttacks;
      possessions.push({ phase: 'EXTRA_TIME', champion: champAttacks, challenger: challAttacks });
    }
  }

  const { playerFeedbacks, playerStats, mvpPlayerName } = buildPlayerFeedbacksAndStats(
    champion, challenger, champEval, challEval, shots, penalties, expectedWinner, prng, duels
  );

  const incidentPrng = createPrng(((s ^ 0x9e3779b9) >>> 0));
  const incidents = generatePitchIncidents(champion, challenger, champEval, challEval, incidentPrng);
  duels.push(...incidents);
  duels.sort((a, b) => a.minute - b.minute);

  const hasChampSuper = champion.players.some(p => p.isSuperstar);
  const hasChallSuper = challenger.players.some(p => p.isSuperstar);

  const simulation: SimulationDetails = {
    version: ENGINE_VERSION,
    seed: s,
    source: 'MANUAL',
    analysisSource: 'BUILTIN',
    shots,
    duels,
    possessions,
    penalties,
    playerStats,
    teams: {
      champion: buildTeamDiagnostics(champion, champEval, champMatchup, shots, 'CHAMPION', possessions),
      challenger: buildTeamDiagnostics(challenger, challEval, challMatchup, shots, 'CHALLENGER', possessions),
    },
    superstarWeights: { champion: hasChampSuper ? 1.2 : 1.0, challenger: hasChallSuper ? 1.2 : 1.0 },
  };

  return {
    regularTimeScore: reg,
    extraTimeScore: et,
    penaltyScore: pen,
    winner: expectedWinner,
    tacticalSummary: buildTacticalSummary(champion, challenger, expectedWinner, champMatchup, challMatchup, champEval, challEval),
    mvpPlayerName,
    playerFeedbacks,
    simulation,
  };
}
function findFiveRoundPenaltySequence(c: number, ch: number): Array<{ round: number; side: TeamSide; scored: boolean }> | null {
  function search(
    kicksA: number,
    kicksB: number,
    scoreA: number,
    scoreB: number,
    history: Array<{ round: number; side: TeamSide; scored: boolean }>
  ): Array<{ round: number; side: TeamSide; scored: boolean }> | null {
    const remA = 5 - kicksA;
    const remB = 5 - kicksB;
    if (scoreA > scoreB + remB || scoreB > scoreA + remA) {
      return (scoreA === c && scoreB === ch) ? history : null;
    }
    if (kicksA === 5 && kicksB === 5) {
      return (scoreA === c && scoreB === ch) ? history : null;
    }

    if (kicksA === kicksB) {
      const r = kicksA + 1;
      for (const scored of [true, false]) {
        const res = search(kicksA + 1, kicksB, scoreA + (scored ? 1 : 0), scoreB, [...history, { round: r, side: 'CHAMPION', scored }]);
        if (res) return res;
      }
    } else {
      const r = kicksB + 1;
      for (const scored of [true, false]) {
        const res = search(kicksA, kicksB + 1, scoreA, scoreB + (scored ? 1 : 0), [...history, { round: r, side: 'CHALLENGER', scored }]);
        if (res) return res;
      }
    }
    return null;
  }
  return search(0, 0, 0, 0, []);
}

function buildLegalPenalties(
  pen: { champion: number; challenger: number },
  champEval: TeamEvaluation,
  challEval: TeamEvaluation,
  champGk: SquadPlayer,
  challGk: SquadPlayer
): SimulationPenalty[] {
  const maxP = Math.max(pen.champion, pen.challenger);
  const diffP = Math.abs(pen.champion - pen.challenger);
  const champTakers = champEval.players.slice().sort((a, b) => (b.profile?.abilities?.penalties ?? 50) - (a.profile?.abilities?.penalties ?? 50));
  const challTakers = challEval.players.slice().sort((a, b) => (b.profile?.abilities?.penalties ?? 50) - (a.profile?.abilities?.penalties ?? 50));

  if (maxP <= 5) {
    const seq = findFiveRoundPenaltySequence(pen.champion, pen.challenger);
    if (!seq) throw new Error(`点球比分不可达：${pen.champion}:${pen.challenger} 无法在5轮内通过合法提前结束规则形成`);
    let aIndex = 0, bIndex = 0;
    return seq.map(k => {
      if (k.side === 'CHAMPION') {
        const shooter = champTakers[aIndex++ % champTakers.length].player.canonicalName;
        return { round: k.round, side: 'CHAMPION', shooter, goalkeeper: challGk.canonicalName, scored: k.scored };
      } else {
        const shooter = challTakers[bIndex++ % challTakers.length].player.canonicalName;
        return { round: k.round, side: 'CHALLENGER', shooter, goalkeeper: champGk.canonicalName, scored: k.scored };
      }
    });
  }

  if (diffP !== 1) {
    throw new Error(`点球比分不可达：骤死赛最终分差必须为1（当前 ${pen.champion}:${pen.challenger}）`);
  }

  // Sudden death: rounds 1-5 tied at 5-5
  const penalties: SimulationPenalty[] = [];
  for (let r = 1; r <= 5; r++) {
    const cShooter = champTakers[(r - 1) % champTakers.length].player.canonicalName;
    const chShooter = challTakers[(r - 1) % challTakers.length].player.canonicalName;
    penalties.push({ round: r, side: 'CHAMPION', shooter: cShooter, goalkeeper: challGk.canonicalName, scored: true });
    penalties.push({ round: r, side: 'CHALLENGER', shooter: chShooter, goalkeeper: champGk.canonicalName, scored: true });
  }

  // Sudden death rounds 6..maxP
  const champWins = pen.champion > pen.challenger;
  for (let r = 6; r <= maxP; r++) {
    const cShooter = champTakers[(r - 1) % champTakers.length].player.canonicalName;
    const chShooter = challTakers[(r - 1) % challTakers.length].player.canonicalName;
    const isFinalRound = r === maxP;
    penalties.push({ round: r, side: 'CHAMPION', shooter: cShooter, goalkeeper: challGk.canonicalName, scored: isFinalRound ? champWins : true });
    penalties.push({ round: r, side: 'CHALLENGER', shooter: chShooter, goalkeeper: champGk.canonicalName, scored: isFinalRound ? !champWins : true });
  }

  return penalties;
}
