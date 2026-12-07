import type {
  MatchStatisticsPeriod,
  MatchTeamStatistics,
  PostMatchStatistics,
  SimulationDuelEvent,
  SimulationPossessionBlock,
  SimulationShot,
  Stage1SimulationResult,
  TeamSide,
} from '../../shared/types.js';

function computeTeamStatsForShots(
  shots: SimulationShot[],
  side: TeamSide,
  duels: SimulationDuelEvent[] = [],
  includeDuelStats = false
): MatchTeamStatistics {
  let goals = 0;
  let totalShots = 0;
  let shotsOnTarget = 0;
  let shotsOffTarget = 0;
  let blockedShots = 0;
  let saves = 0;
  let rawXg = 0;

  for (const shot of shots) {
    if (shot.side === side) {
      totalShots++;
      const xg =
        typeof shot.xg === 'number' && Number.isFinite(shot.xg)
          ? Math.max(0, shot.xg)
          : 0;
      rawXg += xg;
      if (shot.outcome === 'GOAL') {
        goals++;
        shotsOnTarget++;
      } else if (shot.outcome === 'SAVE') {
        shotsOnTarget++;
      } else if (shot.outcome === 'MISS') {
        shotsOffTarget++;
      } else if (shot.outcome === 'BLOCK') {
        blockedShots++;
      }
    } else {
      if (shot.outcome === 'SAVE') {
        saves++;
      }
    }
  }

  const expectedGoals = Math.round((rawXg + Number.EPSILON) * 100) / 100;

  if (!includeDuelStats) {
    return {
      goals,
      shots: totalShots,
      shotsOnTarget,
      shotsOffTarget,
      blockedShots,
      saves,
      expectedGoals,
    };
  }

  let successfulDribbles = 0;
  let slidingTacklesAndInterceptions = 0;
  let oneTouchPassChains = 0;

  const allSteps = [
    ...shots.flatMap((s) => s.actionSteps ?? []),
    ...duels.flatMap((d) => d.actionSteps ?? []),
  ];

  const sideLower = side.toLowerCase();
  for (const step of allSteps) {
    const isActor = step.actorSide === sideLower;
    if (isActor) {
      if (
        (step.actionType === 'CHAIN_DRIBBLE' || step.actionType === 'ANKLE_BREAKER') &&
        step.outcome === 'SUCCESS'
      ) {
        successfulDribbles++;
      }
      if (step.actionType === 'ONE_TOUCH_COMBO' && step.outcome === 'SUCCESS') {
        oneTouchPassChains++;
      }
    }

    if (step.actionType === 'SLIDING_TACKLE' || step.actionType === 'INTERCEPTION') {
      if (
        step.outcome === 'STOPPED_CLEAN' ||
        step.outcome === 'STOPPED_CORNER' ||
        step.outcome === 'COUNTER_TRIGGERED'
      ) {
        if (!isActor) {
          slidingTacklesAndInterceptions++;
        }
      } else if (step.outcome === 'SUCCESS') {
        if (isActor) {
          slidingTacklesAndInterceptions++;
        }
      }
    }
  }

  return {
    goals,
    shots: totalShots,
    shotsOnTarget,
    shotsOffTarget,
    blockedShots,
    saves,
    expectedGoals,
    successfulDribbles,
    slidingTacklesAndInterceptions,
    oneTouchPassChains,
  };
}

function isValidPossessionBlock(item: unknown): item is SimulationPossessionBlock {
  if (!item || typeof item !== 'object') {
    return false;
  }
  const block = item as Record<string, unknown>;
  if (
    block.phase !== 'FIRST_HALF' &&
    block.phase !== 'SECOND_HALF' &&
    block.phase !== 'EXTRA_TIME'
  ) {
    return false;
  }
  if (
    typeof block.champion !== 'number' ||
    !Number.isFinite(block.champion) ||
    !Number.isInteger(block.champion) ||
    block.champion < 0
  ) {
    return false;
  }
  if (
    typeof block.challenger !== 'number' ||
    !Number.isFinite(block.challenger) ||
    !Number.isInteger(block.challenger) ||
    block.challenger < 0
  ) {
    return false;
  }
  return true;
}

function applyPossessionToPeriod(
  period: MatchStatisticsPeriod,
  blocks: SimulationPossessionBlock[]
): void {
  let champAttacks = 0;
  let challAttacks = 0;
  for (const block of blocks) {
    champAttacks += block.champion;
    challAttacks += block.challenger;
  }
  const total = champAttacks + challAttacks;
  if (total > 0) {
    const champPossession = Math.round((100 * champAttacks) / total);
    const challPossession = 100 - champPossession;
    period.champion.attacks = champAttacks;
    period.champion.possession = champPossession;
    period.challenger.attacks = challAttacks;
    period.challenger.possession = challPossession;
  }
}

export function buildPostMatchStatistics(
  result: Stage1SimulationResult
): PostMatchStatistics | undefined {
  if (!result || typeof result !== 'object') {
    return undefined;
  }
  const simulation = result.simulation;
  if (!simulation || typeof simulation !== 'object' || !Array.isArray(simulation.shots)) {
    return undefined;
  }

  const source: 'ENGINE' | 'MANUAL' = simulation.source === 'MANUAL' ? 'MANUAL' : 'ENGINE';

  for (const s of simulation.shots) {
    if (
      !s ||
      typeof s !== 'object' ||
      (s.side !== 'CHAMPION' && s.side !== 'CHALLENGER') ||
      (s.phase !== 'FIRST_HALF' && s.phase !== 'SECOND_HALF' && s.phase !== 'EXTRA_TIME') ||
      (s.outcome !== 'GOAL' && s.outcome !== 'SAVE' && s.outcome !== 'MISS' && s.outcome !== 'BLOCK') ||
      typeof s.xg !== 'number' ||
      !Number.isFinite(s.xg) ||
      s.xg < 0
    ) {
      return undefined;
    }
  }

  const shots = simulation.shots;
  const duels = Array.isArray(simulation.duels) ? simulation.duels : [];
  const hasActionSteps = shots.some((s) => Array.isArray(s.actionSteps) && s.actionSteps.length > 0);
  const includeDuelStats = duels.length > 0 || hasActionSteps;

  const firstHalfShots = shots.filter((s) => s.phase === 'FIRST_HALF');
  const secondHalfShots = shots.filter((s) => s.phase === 'SECOND_HALF');
  const extraTimeShots = shots.filter((s) => s.phase === 'EXTRA_TIME');
  const firstHalfDuels = duels.filter((d) => d.phase === 'FIRST_HALF');
  const secondHalfDuels = duels.filter((d) => d.phase === 'SECOND_HALF');
  const extraTimeDuels = duels.filter((d) => d.phase === 'EXTRA_TIME');

  const hasValidPossessions =
    Array.isArray(simulation.possessions) &&
    simulation.possessions.length > 0 &&
    simulation.possessions.every(isValidPossessionBlock);
  const validPossessions = hasValidPossessions ? (simulation.possessions as SimulationPossessionBlock[]) : null;

  const hasExtraTime =
    (result.extraTimeScore !== undefined && result.extraTimeScore !== null) ||
    extraTimeShots.length > 0 ||
    Boolean(validPossessions?.some((p) => p.phase === 'EXTRA_TIME'));

  const firstHalf: MatchStatisticsPeriod = {
    champion: computeTeamStatsForShots(firstHalfShots, 'CHAMPION', firstHalfDuels, includeDuelStats),
    challenger: computeTeamStatsForShots(firstHalfShots, 'CHALLENGER', firstHalfDuels, includeDuelStats),
  };

  const secondHalf: MatchStatisticsPeriod = {
    champion: computeTeamStatsForShots(secondHalfShots, 'CHAMPION', secondHalfDuels, includeDuelStats),
    challenger: computeTeamStatsForShots(secondHalfShots, 'CHALLENGER', secondHalfDuels, includeDuelStats),
  };

  const extraTime: MatchStatisticsPeriod | undefined = hasExtraTime
    ? {
        champion: computeTeamStatsForShots(extraTimeShots, 'CHAMPION', extraTimeDuels, includeDuelStats),
        challenger: computeTeamStatsForShots(extraTimeShots, 'CHALLENGER', extraTimeDuels, includeDuelStats),
      }
    : undefined;

  const fullTime: MatchStatisticsPeriod = {
    champion: computeTeamStatsForShots(shots, 'CHAMPION', duels, includeDuelStats),
    challenger: computeTeamStatsForShots(shots, 'CHALLENGER', duels, includeDuelStats),
  };

  if (validPossessions) {
    applyPossessionToPeriod(
      firstHalf,
      validPossessions.filter((p) => p.phase === 'FIRST_HALF')
    );
    applyPossessionToPeriod(
      secondHalf,
      validPossessions.filter((p) => p.phase === 'SECOND_HALF')
    );
    if (extraTime) {
      applyPossessionToPeriod(
        extraTime,
        validPossessions.filter((p) => p.phase === 'EXTRA_TIME')
      );
    }
    applyPossessionToPeriod(fullTime, validPossessions);
  }

  const postMatchStats: PostMatchStatistics = {
    source,
    fullTime,
    firstHalf,
    secondHalf,
    ...(extraTime ? { extraTime } : {}),
  };

  return postMatchStats;
}
