import type {
  TeamConfiguration,
  SquadPlayer,
  PitchGridId,
  AttackTactic,
  DefenseTactic,
  TeamPillarScores,
} from '../../shared/types.js';
import {
  PITCH_GRID_MAP,
  ATTACK_TACTIC_OPTIONS,
  DEFENSE_TACTIC_OPTIONS,
} from '../../shared/types.js';
import {
  getPlayerProfile,
  getPlayerRoleFit,
  type PlayerAbilityProfile,
} from './playerProfiles.js';

export interface EvaluatedPlayer {
  player: SquadPlayer;
  profile: PlayerAbilityProfile;
  attackFit: number;
  defenseFit: number;
  attackContribution: number;
  creationContribution: number;
  defenseContribution: number;
  dribbleScore: number;
  comboScore: number;
  defendScore: number;
  rating: number;
}

export interface TeamEvaluation {
  attack: number;
  creation: number;
  defense: number;
  goalkeeping: number;
  transition: number;
  stamina: number;
  width: number;
  connection: number;
  boxPresence: number;
  coverage: { left: number; center: number; right: number };
  warnings: string[];
  players: EvaluatedPlayer[];
  starPower: number;
  squadStrength: number;
  midfieldControl: number;
  attackTacticFit: number;
  defenseTacticFit: number;
  formationScore: number;
  pillars: TeamPillarScores;
}

function getAttackRowWeight(gridId: PitchGridId): number {
  if (gridId === 'GK') return 0;
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta) return 0.2;
  if (meta.row === 0) {
    if (meta.col === 2) return 1.0; // ST
    if (meta.col === 1 || meta.col === 3) return 0.95; // LF/RF
    return 0.85; // LW/RW
  }
  if (meta.row === 1) {
    if (meta.col === 2) return 0.65; // CAM
    if (meta.col === 1 || meta.col === 3) return 0.75; // SS
    return 0.60; // LAM/RAM
  }
  if (meta.row === 2) return (meta.col === 0 || meta.col === 4) ? 0.40 : 0.35;
  if (meta.row === 3) return (meta.col === 0 || meta.col === 4) ? 0.25 : 0.15;
  if (meta.row === 4) return (meta.col === 0 || meta.col === 4) ? 0.15 : 0.05;
  return 0.1;
}

function getCreationRowWeight(gridId: PitchGridId): number {
  if (gridId === 'GK') return 0.05;
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta) return 0.2;
  if (meta.row === 0) return (meta.col === 0 || meta.col === 4) ? 0.70 : (meta.col === 2 ? 0.45 : 0.60);
  if (meta.row === 1) return meta.col === 2 ? 1.00 : ((meta.col === 1 || meta.col === 3) ? 0.75 : 0.85);
  if (meta.row === 2) return (meta.col === 0 || meta.col === 4) ? 0.85 : 0.95;
  if (meta.row === 3) return (meta.col === 0 || meta.col === 4) ? 0.60 : 0.70;
  if (meta.row === 4) return (meta.col === 0 || meta.col === 4) ? 0.35 : 0.15;
  return 0.2;
}

function getDefenseRowWeight(gridId: PitchGridId): number {
  if (gridId === 'GK') return 0.0; // Handled by GK slot
  const meta = PITCH_GRID_MAP[gridId];
  if (!meta) return 0.2;
  if (meta.row === 4) return (meta.col === 0 || meta.col === 4) ? 0.90 : 1.00;
  if (meta.row === 3) return (meta.col === 0 || meta.col === 4) ? 0.80 : 0.90;
  if (meta.row === 2) return (meta.col === 0 || meta.col === 4) ? 0.50 : 0.60;
  if (meta.row === 1) return 0.22;
  if (meta.row === 0) return 0.10;
  return 0.1;
}

function evaluateSpatialMetrics(players: SquadPlayer[], warnings: string[]) {
  const outfield = players.filter(p => p.attackGridId !== 'GK');
  if (outfield.length === 0) {
    warnings.push('阵容缺乏外场球员');
    return {
      width: 25,
      connection: 25,
      boxPresence: 20,
      coverage: { left: 20, center: 20, right: 20 },
      avgDistance: 0,
    };
  }

  // 1. Width (attack)
  const hasLeftFlank = outfield.some(p => PITCH_GRID_MAP[p.attackGridId]?.col === 0);
  const hasLeftHalf = outfield.some(p => PITCH_GRID_MAP[p.attackGridId]?.col === 1);
  const hasRightFlank = outfield.some(p => PITCH_GRID_MAP[p.attackGridId]?.col === 4);
  const hasRightHalf = outfield.some(p => PITCH_GRID_MAP[p.attackGridId]?.col === 3);
  const leftPres = (hasLeftFlank ? 0.6 : 0) + (hasLeftHalf ? 0.4 : 0);
  const rightPres = (hasRightFlank ? 0.6 : 0) + (hasRightHalf ? 0.4 : 0);
  const width = Math.min(100, Math.max(25, Math.round(30 + 35 * leftPres + 35 * rightPres)));
  if (width < 60) warnings.push('进攻阵型缺乏边路宽度，进攻容易被挤压至中路');

  // 2. Connection (attack)
  const rowCount = [0, 0, 0, 0, 0];
  for (const p of outfield) {
    const r = PITCH_GRID_MAP[p.attackGridId]?.row ?? 2;
    if (r >= 0 && r <= 4) rowCount[r]++;
  }
  const midfieldCount = rowCount[1] + rowCount[2] + rowCount[3];
  let connection: number;
  if (midfieldCount === 0) {
    connection = 25;
    warnings.push('中场脱节：攻防之间缺乏中场连接枢纽，出球极易被切断');
  } else {
    let gaps = 0;
    if (rowCount[4] > 0 && rowCount[3] === 0 && rowCount[2] === 0) gaps++;
    if (rowCount[0] > 0 && rowCount[1] === 0 && rowCount[2] === 0) gaps++;
    connection = Math.min(100, Math.max(30, 85 + Math.min(10, midfieldCount * 2) - gaps * 28));
    if (connection < 65) warnings.push('中场出球点不足，前后场连接存在明显断档');
  }

  // 3. Box presence (attack)
  const dangerWeights: Record<string, number> = {
    R0_C2: 1.0, R0_C1: 0.8, R0_C3: 0.8, R1_C2: 0.6, R1_C1: 0.45, R1_C3: 0.45,
  };
  let boxWeight = 0;
  for (const p of outfield) {
    boxWeight += dangerWeights[p.attackGridId] ?? 0;
  }
  const boxPresence = Math.min(100, Math.max(20, Math.round(boxWeight * 38 + 20)));
  if (boxPresence < 45) warnings.push('禁区内缺乏包抄与终结点，传中与渗透威胁受限');

  // 4. Defensive coverage (defense)
  let leftDef = 0, centerDef = 0, rightDef = 0;
  for (const p of players.filter(p => p.defenseGridId !== 'GK')) {
    const meta = PITCH_GRID_MAP[p.defenseGridId];
    if (!meta || meta.row < 2) continue;
    if (meta.col === 0) leftDef += 1.0;
    else if (meta.col === 1) { leftDef += 0.7; centerDef += 0.3; }
    else if (meta.col === 2) centerDef += 1.0;
    else if (meta.col === 3) { rightDef += 0.7; centerDef += 0.3; }
    else if (meta.col === 4) rightDef += 1.0;
  }
  const coverage = {
    left: Math.min(100, Math.max(20, Math.round(leftDef * 28 + 15))),
    center: Math.min(100, Math.max(20, Math.round(centerDef * 28 + 15))),
    right: Math.min(100, Math.max(20, Math.round(rightDef * 28 + 15))),
  };
  if (coverage.left < 45) warnings.push('防守左路存在明显空档，肋部易被利用');
  if (coverage.right < 45) warnings.push('防守右路存在明显空档，肋部易被利用');
  if (coverage.center < 50) warnings.push('中路防区缺乏保护，禁区前沿存在险情');

  // 5. Transition distance
  let totalDist = 0;
  const transitionPlayers = players.filter(p => p.attackGridId !== 'GK' && p.defenseGridId !== 'GK');
  for (const p of transitionPlayers) {
    const aMeta = PITCH_GRID_MAP[p.attackGridId] ?? { row: 2, col: 2 };
    const dMeta = PITCH_GRID_MAP[p.defenseGridId] ?? { row: 2, col: 2 };
    totalDist += Math.hypot(aMeta.row - dMeta.row, aMeta.col - dMeta.col);
  }
  const avgDistance = transitionPlayers.length ? totalDist / transitionPlayers.length : 0;
  if (avgDistance > 2.2) warnings.push('攻防站位纵深跨度过大，阵型转换脱节且体能消耗剧烈');

  return { width, connection, boxPresence, coverage, avgDistance };
}

function avgGroup(group: EvaluatedPlayer[], fn: (p: EvaluatedPlayer) => number): number {
  if (group.length === 0) return 50;
  return group.reduce((sum, p) => sum + fn(p), 0) / group.length;
}

export function calculateAttackTacticFit(
  tactic: AttackTactic,
  players: EvaluatedPlayer[],
  width: number,
  connection: number,
  boxPresence: number,
  transition: number
): number {
  const outfield = players.filter(p => p.player.defenseGridId !== 'GK');
  const front = outfield.filter(p => (PITCH_GRID_MAP[p.player.attackGridId]?.row ?? 2) <= 1);
  const wide = outfield.filter(p => {
    const col = PITCH_GRID_MAP[p.player.attackGridId]?.col;
    return col === 0 || col === 4;
  });
  const mids = outfield.filter(p => {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row;
    return aRow === 2 || dRow === 2;
  });
  const midsUnionFront = outfield.filter(p => {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row ?? 2;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2;
    return aRow <= 1 || aRow === 2 || dRow === 2;
  });
  const backsUnionMids = outfield.filter(p => {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row ?? 2;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2;
    return dRow >= 3 || aRow === 2 || dRow === 2;
  });

  let raw = 50;
  switch (tactic) {
    case 'HIGH_POSSESSION':
      raw =
        0.45 * avgGroup(outfield, p => p.profile.abilities.passing * p.attackFit) +
        0.25 * avgGroup(mids, p => p.profile.abilities.creation * p.attackFit) +
        0.30 * connection;
      break;
    case 'TIKI_TAKA':
      raw =
        0.35 * avgGroup(outfield, p => p.profile.abilities.passing * p.attackFit) +
        0.25 * avgGroup(midsUnionFront, p => p.profile.abilities.dribbling * p.attackFit) +
        0.15 * avgGroup(mids, p => p.profile.abilities.creation * p.attackFit) +
        0.25 * connection;
      break;
    case 'QUICK_COUNTER':
      raw =
        0.45 * avgGroup(front, p => p.profile.abilities.pace * p.attackFit) +
        0.20 * avgGroup(front, p => p.profile.abilities.finishing * p.attackFit) +
        0.35 * transition;
      break;
    case 'WING_OVERLOAD':
      raw =
        0.35 * avgGroup(wide, p => ((p.profile.abilities.pace + p.profile.abilities.dribbling) / 2) * p.attackFit) +
        0.25 * width +
        0.20 * boxPresence +
        0.20 * avgGroup(front, p => p.profile.abilities.finishing * p.attackFit);
      break;
    case 'DIRECT_LONG_BALL':
      raw =
        0.35 * avgGroup(front, p => ((p.profile.abilities.physical + p.profile.abilities.finishing) / 2) * p.attackFit) +
        0.25 * avgGroup(backsUnionMids, p => p.profile.abilities.passing * p.attackFit) +
        0.20 * boxPresence +
        0.20 * avgGroup(front, p => p.profile.abilities.pace * p.attackFit);
      break;
    case 'CORE_FREE_ROLE': {
      const maxCore = outfield.length > 0
        ? Math.max(...outfield.map(p => ((p.profile.abilities.creation + p.profile.abilities.dribbling + p.profile.abilities.finishing) / 3) * p.attackFit))
        : 50;
      raw =
        0.60 * maxCore +
        0.20 * connection +
        0.20 * avgGroup(outfield, p => p.profile.abilities.stamina * p.attackFit);
      break;
    }
  }
  return Math.min(99, Math.max(10, Math.round(raw)));
}

export function calculateDefenseTacticFit(
  tactic: DefenseTactic,
  players: EvaluatedPlayer[],
  goalkeeping: number,
  coverage: { left: number; center: number; right: number },
  midfieldControl: number
): number {
  const outfield = players.filter(p => p.player.defenseGridId !== 'GK');
  const backs = outfield.filter(p => (PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2) >= 3);
  const mids = outfield.filter(p => {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row;
    return aRow === 2 || dRow === 2;
  });
  const backsUnionMids = outfield.filter(p => {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row ?? 2;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2;
    return dRow >= 3 || aRow === 2 || dRow === 2;
  });
  const defRowLe2 = outfield.filter(p => (PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2) <= 2);
  const defRow2To4 = outfield.filter(p => {
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row ?? 2;
    return dRow >= 2 && dRow <= 4;
  });

  const minCov = Math.min(coverage.left, coverage.center, coverage.right);
  const avgCov = (coverage.left + coverage.center + coverage.right) / 3;

  let raw = 50;
  switch (tactic) {
    case 'GEGENPRESSING':
      raw =
        0.40 * avgGroup(outfield, p => p.profile.abilities.stamina * p.defenseFit) +
        0.30 * avgGroup(outfield, p => p.profile.abilities.pace * p.defenseFit) +
        0.30 * avgGroup(defRowLe2, p => p.profile.abilities.defending * p.defenseFit);
      break;
    case 'LOW_BLOCK':
      raw =
        0.45 * avgGroup(backs, p => p.profile.abilities.defending * p.defenseFit) +
        0.25 * avgGroup(backs, p => p.profile.abilities.physical * p.defenseFit) +
        0.15 * goalkeeping +
        0.15 * coverage.center;
      break;
    case 'ZONAL_MARKING':
      raw =
        0.40 * avgGroup(defRow2To4, p => p.profile.abilities.defending * p.defenseFit) +
        0.30 * minCov +
        0.30 * avgCov;
      break;
    case 'MAN_MARKING':
      raw =
        0.35 * avgGroup(backs, p => p.profile.abilities.defending * p.defenseFit) +
        0.35 * avgGroup(backs, p => p.profile.abilities.pace * p.defenseFit) +
        0.30 * avgGroup(backsUnionMids, p => p.profile.abilities.physical * p.defenseFit);
      break;
    case 'MIDFIELD_CHOKE':
      raw =
        0.40 * midfieldControl +
        0.30 * avgGroup(mids, p => p.profile.abilities.defending * p.defenseFit) +
        0.30 * avgGroup(mids, p => ((p.profile.abilities.physical + p.profile.abilities.stamina) / 2) * p.defenseFit);
      break;
  }
  return Math.min(99, Math.max(10, Math.round(raw)));
}

export function evaluateTeam(team: TeamConfiguration): TeamEvaluation {
  const warnings: string[] = [];
  const players = team.players ?? [];

  if (players.length !== 11) {
    warnings.push(`阵容未满11人（当前 ${players.length} 人），战力受到严重影响`);
  }

  const { width, connection, boxPresence, coverage, avgDistance } = evaluateSpatialMetrics(players, warnings);

  const evaluatedPlayers: EvaluatedPlayer[] = [];
  let sumAttackContrib = 0;
  let sumAttackWeight = 0;
  let sumCreationContrib = 0;
  let sumCreationWeight = 0;
  let sumDefenseContrib = 0;
  let sumDefenseWeight = 0;
  let totalStamina = 0;
  let transitionOutfieldSum = 0;
  let transitionOutfieldCount = 0;

  let gkPlayer: SquadPlayer | undefined;
  let gkProfile: PlayerAbilityProfile | undefined;
  let gkFit = 0;

  for (const player of players) {
    const profile = getPlayerProfile(player);
    const attackFit = getPlayerRoleFit(player, 'attack');
    const defenseFit = getPlayerRoleFit(player, 'defense');

    if (player.defenseGridId === 'GK') {
      gkPlayer = player;
      gkProfile = profile;
      gkFit = defenseFit;
    }

    const aWeight = getAttackRowWeight(player.attackGridId);
    const cWeight = getCreationRowWeight(player.attackGridId);
    const dWeight = getDefenseRowWeight(player.defenseGridId);

    const rawAttackPower =
      profile.abilities.finishing * 0.55 +
      profile.abilities.pace * 0.20 +
      profile.abilities.dribbling * 0.15 +
      profile.abilities.physical * 0.10;
    const attackContribution = Math.round(rawAttackPower * attackFit * aWeight * 10) / 10;

    const rawCreationPower =
      profile.abilities.creation * 0.45 +
      profile.abilities.passing * 0.35 +
      profile.abilities.dribbling * 0.20;
    const creationContribution = Math.round(rawCreationPower * attackFit * cWeight * 10) / 10;

    const rawDefendingPower =
      profile.abilities.defending * 0.55 +
      profile.abilities.physical * 0.25 +
      profile.abilities.pace * 0.20;
    const defenseContribution = Math.round(rawDefendingPower * defenseFit * dWeight * 10) / 10;

    const rawDribbleScore =
      (profile.abilities.dribbling * 0.45 +
        profile.abilities.pace * 0.30 +
        profile.abilities.creation * 0.15 +
        profile.abilities.physical * 0.10) * attackFit;
    const rawComboScore =
      (profile.abilities.passing * 0.45 +
        profile.abilities.creation * 0.35 +
        profile.abilities.dribbling * 0.20) * attackFit;
    const rawDefendScore =
      (profile.abilities.defending * 0.50 +
        profile.abilities.physical * 0.25 +
        profile.abilities.pace * 0.25) * defenseFit;
    const dribbleScore = Math.round(rawDribbleScore * 10) / 10;
    const comboScore = Math.round(rawComboScore * 10) / 10;
    const defendScore = Math.round(rawDefendScore * 10) / 10;

    let rating = 0;
    if (player.defenseGridId === 'GK') {
      const rawGkRating =
        (profile.abilities.goalkeeping * 0.8 +
          profile.abilities.physical * 0.1 +
          profile.abilities.passing * 0.1) *
        defenseFit;
      rating = Number(Math.min(100, Math.max(0, rawGkRating)).toFixed(1));
    } else {
      const aRow = PITCH_GRID_MAP[player.attackGridId]?.row ?? 2;
      const dRow = PITCH_GRID_MAP[player.defenseGridId]?.row ?? 2;
      const midRole =
        profile.abilities.passing * 0.3 +
        profile.abilities.creation * 0.25 +
        profile.abilities.dribbling * 0.15 +
        profile.abilities.defending * 0.15 +
        profile.abilities.stamina * 0.15;

      let attRole: number;
      if (aRow === 0) {
        attRole =
          profile.abilities.finishing * 0.35 +
          profile.abilities.dribbling * 0.2 +
          profile.abilities.pace * 0.2 +
          profile.abilities.creation * 0.15 +
          profile.abilities.physical * 0.1;
      } else if (aRow === 1) {
        attRole =
          profile.abilities.creation * 0.3 +
          profile.abilities.dribbling * 0.25 +
          profile.abilities.passing * 0.2 +
          profile.abilities.finishing * 0.15 +
          profile.abilities.pace * 0.1;
      } else if (aRow >= 3) {
        attRole =
          profile.abilities.passing * 0.35 +
          profile.abilities.physical * 0.25 +
          profile.abilities.pace * 0.20 +
          profile.abilities.creation * 0.10 +
          profile.abilities.dribbling * 0.10;
      } else {
        attRole = midRole;
      }

      let defRole: number;
      if (dRow >= 3) {
        defRole =
          profile.abilities.defending * 0.45 +
          profile.abilities.physical * 0.2 +
          profile.abilities.pace * 0.15 +
          profile.abilities.passing * 0.1 +
          profile.abilities.stamina * 0.1;
      } else if (dRow === 2) {
        defRole = midRole;
      } else {
        defRole =
          profile.abilities.stamina * 0.4 +
          profile.abilities.pace * 0.3 +
          profile.abilities.physical * 0.3;
      }

      let rawRating: number;
      if (dRow >= 3 && aRow >= 3) {
        rawRating = 0.20 * attRole * attackFit + 0.80 * defRole * defenseFit;
      } else if (aRow <= 1 && dRow <= 1) {
        rawRating = 0.80 * attRole * attackFit + 0.20 * defRole * defenseFit;
      } else {
        rawRating = 0.50 * attRole * attackFit + 0.50 * defRole * defenseFit;
      }
      rating = Number(Math.min(100, Math.max(0, rawRating)).toFixed(1));
    }

    evaluatedPlayers.push({
      player,
      profile,
      attackFit: Math.round(attackFit * 100) / 100,
      defenseFit: Math.round(defenseFit * 100) / 100,
      attackContribution,
      creationContribution,
      defenseContribution,
      dribbleScore,
      comboScore,
      defendScore,
      rating,
    });

    sumAttackContrib += attackContribution;
    sumAttackWeight += aWeight;
    sumCreationContrib += creationContribution;
    sumCreationWeight += cWeight;
    sumDefenseContrib += defenseContribution;
    sumDefenseWeight += dWeight;
    totalStamina += profile.abilities.stamina;
    // Out of position warning for outfield slots (fit <= 0.4)
    if (player.defenseGridId !== 'GK') {
      if (attackFit <= 0.4 && defenseFit <= 0.4) {
        warnings.push(`${player.canonicalName} 攻防站位均严重错位 (${player.primaryPosition ?? player.positionLabel} → 攻:${player.attackGridId}/防:${player.defenseGridId})，难以发挥有效战力`);
      } else if (attackFit <= 0.4) {
        warnings.push(`${player.canonicalName} 进攻站位严重错位 (${player.primaryPosition ?? player.positionLabel} → ${player.attackGridId})`);
      } else if (defenseFit <= 0.4) {
        warnings.push(`${player.canonicalName} 防守站位严重错位 (${player.primaryPosition ?? player.positionLabel} → ${player.defenseGridId})`);
      }
    }

    if (player.attackGridId !== 'GK') {
      const transAbility =
        profile.abilities.pace * 0.35 +
        profile.abilities.passing * 0.35 +
        profile.abilities.stamina * 0.30;
      transitionOutfieldSum += transAbility * attackFit;
      transitionOutfieldCount++;
    }
  }

  let rawGoalkeeping = 5;
  if (gkPlayer && gkProfile) {
    const gkAbility = gkProfile.abilities.goalkeeping * 0.85 + gkProfile.abilities.physical * 0.15;
    rawGoalkeeping = gkAbility * gkFit;
    if (gkProfile.primaryPosition !== 'GK' || gkFit < 0.6) {
      warnings.push(`门将位置由非专职门将 (${gkPlayer.canonicalName}) 客串，门线防守存在巨大隐患`);
    }
  } else {
    warnings.push('未设置防守门将（GK格为空），门前防守极度危险');
  }
  const goalkeeping = Math.min(99, Math.max(0, Math.round(rawGoalkeeping)));

  const baseAttack = sumAttackWeight > 0 ? (sumAttackContrib / Math.max(2.4, sumAttackWeight)) : 10;
  const widthFactor = width >= 60 ? 1.0 : (0.85 + 0.15 * (width / 60));
  const connectionFactor = connection >= 65 ? 1.0 : (0.82 + 0.18 * (connection / 65));
  const boxFactor = boxPresence >= 45 ? 1.0 : (0.85 + 0.15 * (boxPresence / 45));
  const attack = Math.min(100, Math.max(5, Math.round(baseAttack * widthFactor * connectionFactor * boxFactor)));

  const baseCreation = sumCreationWeight > 0 ? (sumCreationContrib / Math.max(2.8, sumCreationWeight)) : 10;
  const creationConnFactor = connection >= 65 ? 1.0 : (0.80 + 0.20 * (connection / 65));
  const creation = Math.min(100, Math.max(5, Math.round(baseCreation * creationConnFactor)));

  const baseDefense = sumDefenseWeight > 0 ? (sumDefenseContrib / Math.max(3.8, sumDefenseWeight)) : 10;
  const minCov = Math.min(coverage.left, coverage.center, coverage.right);
  const covFactor = minCov >= 45 ? 1.0 : (0.88 + 0.12 * (minCov / 45));
  const defense = Math.min(100, Math.max(5, Math.round(baseDefense * covFactor)));

  const baseTrans = transitionOutfieldCount > 0 ? (transitionOutfieldSum / transitionOutfieldCount) : 10;
  const transPenalty = avgDistance > 1.8 ? Math.min(22, (avgDistance - 1.8) * 12) : 0;
  const transition = Math.min(100, Math.max(5, Math.round(baseTrans - transPenalty)));

  const avgStamina = players.length > 0 ? (totalStamina / players.length) : 50;
  const stamina = Math.min(100, Math.max(5, Math.round(avgStamina - transPenalty * 0.6)));

  const outfieldEvaluated = evaluatedPlayers.filter(p => p.player.defenseGridId !== 'GK');
  let sumMQ = 0;
  for (const p of outfieldEvaluated) {
    const aRow = PITCH_GRID_MAP[p.player.attackGridId]?.row;
    const dRow = PITCH_GRID_MAP[p.player.defenseGridId]?.row;
    const attRowWeight = aRow === 1 ? 0.6 : aRow === 2 ? 1.0 : aRow === 3 ? 0.5 : aRow === 4 ? 0.20 : 0;
    const defRowWeight = dRow === 1 ? 0.3 : dRow === 2 ? 1.0 : dRow === 3 ? 0.7 : dRow === 4 ? 0.35 : 0;
    const m = 0.5 * attRowWeight + 0.5 * defRowWeight;
    const q =
      (p.profile.abilities.passing * 0.35 +
        p.profile.abilities.creation * 0.20 +
        p.profile.abilities.defending * 0.20 +
        p.profile.abilities.stamina * 0.15 +
        p.profile.abilities.physical * 0.10) *
      ((p.attackFit + p.defenseFit) / 2);
    sumMQ += m * q;
  }
  const midfieldControl = Math.min(99, Math.max(10, Math.round(sumMQ / 3.5)));
  if (midfieldControl < 50) {
    warnings.push('中场控制力薄弱，攻防转换与球权争夺处于被动');
  }

  const sortedRatings = evaluatedPlayers.map(p => p.rating).sort((a, b) => b - a);
  const starPower = sortedRatings.length >= 3
    ? Math.round(((sortedRatings[0] + sortedRatings[1] + sortedRatings[2]) / 3) * 10) / 10
    : (sortedRatings.length > 0 ? Math.round((sortedRatings.reduce((s, r) => s + r, 0) / sortedRatings.length) * 10) / 10 : 30);

  const squad11 = [...sortedRatings];
  while (squad11.length < 11) {
    squad11.push(30);
  }
  const top11 = squad11.slice(0, 11);
  const mean11 = top11.reduce((s, r) => s + r, 0) / 11;
  const lowest3 = top11.slice().sort((a, b) => a - b).slice(0, 3);
  const lowest3Mean = lowest3.reduce((s, r) => s + r, 0) / 3;
  const shortfallPenalty = Math.max(0, mean11 - lowest3Mean - 10) * 0.4;
  const squadStrength = Math.min(100, Math.max(0, Math.round((mean11 - shortfallPenalty) * 10) / 10));

  const attackTacticFit = calculateAttackTacticFit(
    team.attackTactic,
    evaluatedPlayers,
    width,
    connection,
    boxPresence,
    transition
  );

  const defenseTacticFit = calculateDefenseTacticFit(
    team.defenseTactic,
    evaluatedPlayers,
    goalkeeping,
    coverage,
    midfieldControl
  );

  const attLabel = ATTACK_TACTIC_OPTIONS.find(t => t.value === team.attackTactic)?.label ?? team.attackTactic;
  const defLabel = DEFENSE_TACTIC_OPTIONS.find(t => t.value === team.defenseTactic)?.label ?? team.defenseTactic;
  if (attackTacticFit < 55) {
    warnings.push(`${attLabel}与阵中人员特点不匹配，战术执行力不足`);
  }
  if (defenseTacticFit < 55) {
    warnings.push(`${defLabel}与阵中人员特点不匹配，战术执行力不足`);
  }

  const avgCoverage = (coverage.left + coverage.center + coverage.right) / 3;
  const formationScore = Math.min(
    99,
    Math.max(
      10,
      Math.round(
        width * 0.2 +
        connection * 0.3 +
        boxPresence * 0.15 +
        avgCoverage * 0.2 +
        midfieldControl * 0.15
      )
    )
  );

  const peakPillar = Math.round(starPower);
  const squadPillar = Math.round(squadStrength);
  const tacticsPillar = Math.round((attackTacticFit + defenseTacticFit) / 2);
  const formationPillar = formationScore;
  const overallPillar = Math.round(
    peakPillar * 0.25 +
    squadPillar * 0.3 +
    tacticsPillar * 0.2 +
    formationPillar * 0.25
  );

  const pillars: TeamPillarScores = {
    peak: peakPillar,
    squad: squadPillar,
    tactics: tacticsPillar,
    formation: formationPillar,
    overall: overallPillar,
  };

  return {
    attack,
    creation,
    defense,
    goalkeeping,
    transition,
    stamina,
    width,
    connection,
    boxPresence,
    coverage,
    warnings,
    players: evaluatedPlayers,
    starPower,
    squadStrength,
    midfieldControl,
    attackTacticFit,
    defenseTacticFit,
    formationScore,
    pillars,
  };
}

export function getTacticalMatchup(
  attacking: TeamConfiguration,
  defending: TeamConfiguration,
  attackEval: TeamEvaluation,
  defenseEval: TeamEvaluation
): { chanceMultiplier: number; qualityMultiplier: number; reasons: string[] } {
  const attTactic = attacking.attackTactic;
  const defTactic = defending.defenseTactic;
  const reasons: string[] = [];

  let chanceDelta = 0;
  let qualityDelta = 0;

  switch (attTactic) {
    case 'HIGH_POSSESSION': {
      if (defTactic === 'GEGENPRESSING') {
        if (attackEval.connection >= 70 && attackEval.creation >= 70) {
          chanceDelta += 0.05;
          qualityDelta += 0.04;
          reasons.push('高位控球团队传接顺畅，耐心中后场倒脚化解高位逼抢');
        } else {
          chanceDelta -= 0.08;
          qualityDelta -= 0.06;
          reasons.push('面对高位逼抢出球线路受阻，后场控球频繁出现险情');
        }
      } else if (defTactic === 'LOW_BLOCK') {
        chanceDelta += 0.06;
        qualityDelta -= 0.07;
        reasons.push('高位控球围攻低位大巴掌控球权，但禁区空间狭窄破密集防守不易');
      } else if (defTactic === 'ZONAL_MARKING') {
        chanceDelta += 0.03;
        qualityDelta += 0.03;
        reasons.push('高位控球阵地战拉锯，耐心理顺区域防守空隙');
      } else if (defTactic === 'MAN_MARKING') {
        chanceDelta += 0.05;
        qualityDelta += 0.04;
        reasons.push('高位控球通过频繁无球穿插与轮转跑位拉扯防守人，瓦解盯人体系');
      } else if (defTactic === 'MIDFIELD_CHOKE') {
        if (attackEval.width >= 70) {
          chanceDelta += 0.05;
          qualityDelta += 0.04;
          reasons.push('高位控球利用边路宽度避开中场绞杀重兵区');
        } else {
          chanceDelta -= 0.08;
          qualityDelta -= 0.06;
          reasons.push('中路狭窄陷入中场绞杀包围圈，控球节奏被频频打断');
        }
      }
      break;
    }

    case 'QUICK_COUNTER': {
      if (defTactic === 'GEGENPRESSING') {
        chanceDelta += 0.12;
        qualityDelta += 0.10;
        reasons.push('对手高位压迫身后暴露大片纵深，快速反击频频形成破门良机');
      } else if (defTactic === 'LOW_BLOCK') {
        chanceDelta -= 0.10;
        qualityDelta -= 0.08;
        reasons.push('对手低位大巴深缩禁区，快速反击缺乏冲刺纵深');
      } else if (defTactic === 'ZONAL_MARKING') {
        chanceDelta += 0.04;
        qualityDelta += 0.04;
        reasons.push('反击速度冲击区域联防落位时间差，打乱协同节奏');
      } else if (defTactic === 'MAN_MARKING') {
        chanceDelta += 0.06;
        qualityDelta += 0.05;
        reasons.push('反击高速推进利用单兵速度生吃对位防守人');
      } else if (defTactic === 'MIDFIELD_CHOKE') {
        if (attackEval.transition >= 70) {
          chanceDelta += 0.05;
          qualityDelta += 0.04;
          reasons.push('快速由守转攻高速通过中场，避开绞杀纠缠');
        } else {
          chanceDelta -= 0.07;
          qualityDelta -= 0.06;
          reasons.push('反击发起阶段在中场遭遇凶狠绞杀，出球受阻');
        }
      }
      break;
    }

    case 'WING_OVERLOAD': {
      if (attackEval.width >= 65) {
        if (defTactic === 'LOW_BLOCK') {
          chanceDelta += 0.10;
          qualityDelta += 0.06;
          reasons.push('两翼齐飞调动拉扯低位大巴，边路起球与倒三角持续轰炸禁区');
        } else if (defTactic === 'MIDFIELD_CHOKE') {
          chanceDelta += 0.10;
          qualityDelta += 0.06;
          reasons.push('两翼齐飞绕开中场密集重兵，从边路走廊长驱直入');
        } else if (defTactic === 'ZONAL_MARKING') {
          if (defenseEval.coverage.left < 70 || defenseEval.coverage.right < 70) {
            chanceDelta += 0.09;
            qualityDelta += 0.07;
            reasons.push('对手边路防区覆盖不足，两翼齐飞打穿肋部走廊');
          } else {
            chanceDelta -= 0.05;
            qualityDelta -= 0.04;
            reasons.push('对手边路防区协同紧密，边路突破与传中受阻');
          }
        } else if (defTactic === 'GEGENPRESSING') {
          chanceDelta += 0.06;
          qualityDelta += 0.04;
          reasons.push('边路大幅前压拉开反击纵深，越过高压拦截点');
        } else if (defTactic === 'MAN_MARKING') {
          chanceDelta += 0.06;
          qualityDelta += 0.05;
          reasons.push('边翼套边叠瓦形成局部二打一，破解对位盯人');
        }
      } else {
        chanceDelta -= 0.09;
        qualityDelta -= 0.08;
        reasons.push('阵型缺乏边路宽度，两翼齐飞战术缺乏执行空间');
      }
      break;
    }
    case 'TIKI_TAKA': {
      if (defTactic === 'MIDFIELD_CHOKE') {
        if (attackEval.creation >= 75 && attackEval.connection >= 70) {
          chanceDelta += 0.06;
          qualityDelta += 0.05;
          reasons.push('短传渗透小范围一脚触球行云流水，精准拆解中场绞杀');
        } else {
          chanceDelta -= 0.09;
          qualityDelta -= 0.08;
          reasons.push('中场绞杀高强度对抗切断短传线路，渗透配合失误频出');
        }
      } else if (defTactic === 'ZONAL_MARKING') {
        chanceDelta += 0.08;
        qualityDelta += 0.08;
        reasons.push('短传渗透在区域联防各防区缝隙频繁做墙配合，撕开防线');
      } else if (defTactic === 'LOW_BLOCK') {
        if (attackEval.creation >= 80) {
          chanceDelta += 0.05;
          qualityDelta += 0.06;
          reasons.push('细腻地面渗透在禁区肋部制造杀机，刺穿大巴防守');
        } else {
          chanceDelta -= 0.08;
          qualityDelta -= 0.07;
          reasons.push('低位密防完全压缩禁区前沿，短传渗透缺乏行进空间');
        }
      } else if (defTactic === 'GEGENPRESSING') {
        if (attackEval.connection >= 70) {
          chanceDelta += 0.05;
          qualityDelta += 0.05;
          reasons.push('高质量地面三角传递连续破压，将高压转化为前场空间');
        } else {
          chanceDelta -= 0.08;
          qualityDelta -= 0.07;
          reasons.push('面对就地高位逼抢出球犹豫，门前险象环生');
        }
      } else if (defTactic === 'MAN_MARKING') {
        chanceDelta += 0.06;
        qualityDelta += 0.05;
        reasons.push('频繁撞墙二过一与无球跑动撕开盯人防守体系');
      }
      break;
    }

    case 'DIRECT_LONG_BALL': {
      if (defTactic === 'GEGENPRESSING') {
        chanceDelta += 0.11;
        qualityDelta += 0.06;
        reasons.push('长传冲吊直接越过高位逼抢陷阱，后场长传直击防线身后');
      } else if (defTactic === 'MIDFIELD_CHOKE') {
        chanceDelta += 0.08;
        qualityDelta += 0.05;
        reasons.push('后场长传直接越过拥挤中场，避开中路肉搏绞杀');
      } else if (defTactic === 'LOW_BLOCK') {
        if (attackEval.boxPresence >= 65) {
          chanceDelta += 0.04;
          qualityDelta += 0.02;
          reasons.push('禁区堆积支点冲击大巴防线，第二落点争夺激烈');
        } else {
          chanceDelta -= 0.08;
          qualityDelta -= 0.08;
          reasons.push('低位大巴中卫高点防空稳健，高空冲吊被轻松化解');
        }
      } else if (defTactic === 'ZONAL_MARKING') {
        chanceDelta -= 0.03;
        qualityDelta -= 0.03;
        reasons.push('区域联防中后卫保护禁区弧顶，长传球落点多被截获');
      } else if (defTactic === 'MAN_MARKING') {
        chanceDelta += 0.05;
        qualityDelta += 0.04;
        reasons.push('锋线高点单点爆破，依靠身体对抗强吃盯防中卫');
      }
      break;
    }

    case 'CORE_FREE_ROLE': {
      if (defTactic === 'MAN_MARKING') {
        chanceDelta -= 0.08;
        qualityDelta -= 0.08;
        reasons.push('对手专人贴身死缠盯防核心球员，进攻组织运转陷入停滞');
      } else if (defTactic === 'ZONAL_MARKING') {
        chanceDelta += 0.08;
        qualityDelta += 0.07;
        reasons.push('核心自由人穿梭游弋于各防区结合部，令区域防守左右为难');
      } else if (defTactic === 'MIDFIELD_CHOKE') {
        chanceDelta -= 0.05;
        qualityDelta -= 0.05;
        reasons.push('核心在中路受到多人合围缠斗，持球推进举步维艰');
      } else if (defTactic === 'LOW_BLOCK') {
        chanceDelta += 0.05;
        qualityDelta += 0.05;
        reasons.push('核心凭借超强个人能力在大巴阵前突施冷箭或精妙直塞');
      } else if (defTactic === 'GEGENPRESSING') {
        chanceDelta += 0.05;
        qualityDelta += 0.04;
        reasons.push('核心大范围回撤接应出球，有效缓解后场受迫压力');
      }
      break;
    }
  }

  if (reasons.length === 0) {
    reasons.push(`${attTactic} 面对 ${defTactic} 展开均势博弈`);
  }

  const f = (calculateAttackTacticFit(
    attacking.attackTactic,
    attackEval.players,
    attackEval.width,
    attackEval.connection,
    attackEval.boxPresence,
    attackEval.transition
  ) ?? attackEval.attackTacticFit) / 100;

  const g = (calculateDefenseTacticFit(
    defending.defenseTactic,
    defenseEval.players,
    defenseEval.goalkeeping,
    defenseEval.coverage,
    defenseEval.midfieldControl
  ) ?? defenseEval.defenseTacticFit) / 100;

  if (chanceDelta >= 0) {
    chanceDelta *= (0.4 + 0.9 * f);
  } else {
    chanceDelta *= (1.5 - f);
  }

  if (qualityDelta >= 0) {
    qualityDelta *= (0.4 + 0.9 * f);
  } else {
    qualityDelta *= (1.5 - f);
  }

  chanceDelta -= (g - 0.7) * 0.10;
  qualityDelta -= (g - 0.7) * 0.06;

  const attName = ATTACK_TACTIC_OPTIONS.find(t => t.value === attacking.attackTactic)?.label ?? attacking.attackTactic;
  const defName = DEFENSE_TACTIC_OPTIONS.find(t => t.value === defending.defenseTactic)?.label ?? defending.defenseTactic;

  if (f >= 0.8) {
    reasons.push(`人员特点高度契合${attName}，执行到位`);
  } else if (f < 0.55) {
    reasons.push(`人员特点与${attName}要求存在差距，战术执行走样`);
  }

  if (g >= 0.8) {
    reasons.push(`防守人员高度契合${defName}，协同执行到位`);
  } else if (g < 0.55) {
    reasons.push(`防守人员与${defName}要求存在差距，防守执行走样`);
  }

  const chanceMultiplier = Math.min(1.25, Math.max(0.75, Math.round((1.0 + chanceDelta) * 100) / 100));
  const qualityMultiplier = Math.min(1.25, Math.max(0.75, Math.round((1.0 + qualityDelta) * 100) / 100));

  return { chanceMultiplier, qualityMultiplier, reasons };
}

export interface DuelTacticalModifiers {
  comboWeightMult: number;
  comboSuccessBonus: number;
  dribbleWeightMult: number;
  slidingTackleWeightMult: number;
  failedSlideXgMultiplier: number;
  interceptionWeightMult: number;
  counterTriggerChance: number;
}

export function getDuelTacticalModifiers(
  attacking: TeamConfiguration,
  defending: TeamConfiguration,
  attackEval: TeamEvaluation,
  defenseEval: TeamEvaluation
): DuelTacticalModifiers {
  const attTactic = attacking.attackTactic;
  const defTactic = defending.defenseTactic;

  const isPossessionOrTiki = attTactic === 'HIGH_POSSESSION' || attTactic === 'TIKI_TAKA';
  const comboWeightMult = isPossessionOrTiki ? 1.35 : 1.0;
  const comboSuccessBonus = isPossessionOrTiki && attackEval.connection >= 68 ? 0.08 : 0.0;

  const isDribbleOriented = attTactic === 'WING_OVERLOAD' || attTactic === 'CORE_FREE_ROLE' || attTactic === 'QUICK_COUNTER';
  const dribbleWeightMult = isDribbleOriented ? 1.35 : 1.0;

  const isAggressiveDef = defTactic === 'GEGENPRESSING' || defTactic === 'MIDFIELD_CHOKE' || defTactic === 'MAN_MARKING';
  const slidingTackleWeightMult = isAggressiveDef ? 1.40 : 1.0;
  const failedSlideXgMultiplier = isAggressiveDef ? 1.25 : 1.10;

  const isBlockOrZonal = defTactic === 'LOW_BLOCK' || defTactic === 'ZONAL_MARKING';
  const interceptionWeightMult = isBlockOrZonal ? 1.35 : 1.0;
  const counterTriggerChance = isBlockOrZonal ? 0.42 : 0.20;

  return {
    comboWeightMult,
    comboSuccessBonus,
    dribbleWeightMult,
    slidingTackleWeightMult,
    failedSlideXgMultiplier,
    interceptionWeightMult,
    counterTriggerChance,
  };
}
