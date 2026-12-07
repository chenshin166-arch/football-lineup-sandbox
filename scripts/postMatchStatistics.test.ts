import assert from 'node:assert/strict';
import test from 'node:test';
import { buildPostMatchStatistics } from '../server/services/postMatchStatistics.js';
import type { Stage1SimulationResult } from '../shared/types.js';

test('returns undefined when simulation ledger is missing or corrupted', () => {
  assert.equal(buildPostMatchStatistics(undefined as unknown as Stage1SimulationResult), undefined);
  assert.equal(buildPostMatchStatistics({} as Stage1SimulationResult), undefined);
  assert.equal(buildPostMatchStatistics({ simulation: null } as unknown as Stage1SimulationResult), undefined);
  assert.equal(buildPostMatchStatistics({ simulation: { shots: 'invalid' } } as unknown as Stage1SimulationResult), undefined);

  // Corrupt shot defenses
  const withNullShot = {
    regularTimeScore: { champion: 0, challenger: 0 },
    simulation: { source: 'ENGINE', shots: [null as unknown] },
  } as unknown as Stage1SimulationResult;
  assert.equal(buildPostMatchStatistics(withNullShot), undefined);

  const withInvalidXg = {
    regularTimeScore: { champion: 0, challenger: 0 },
    simulation: {
      source: 'ENGINE',
      shots: [{ minute: 10, phase: 'FIRST_HALF', side: 'CHAMPION', outcome: 'GOAL', xg: NaN }],
    },
  } as unknown as Stage1SimulationResult;
  assert.equal(buildPostMatchStatistics(withInvalidXg), undefined);

  const withInvalidPhase = {
    regularTimeScore: { champion: 0, challenger: 0 },
    simulation: {
      source: 'ENGINE',
      shots: [{ minute: 10, phase: 'PENALTIES', side: 'CHAMPION', outcome: 'GOAL', xg: 0.1 }],
    },
  } as unknown as Stage1SimulationResult;
  assert.equal(buildPostMatchStatistics(withInvalidPhase), undefined);
});

test('handles valid empty shots array with all-zero statistics and preserves source', () => {
  const result: Stage1SimulationResult = {
    regularTimeScore: { champion: 0, challenger: 0 },
    winner: 'CHAMPION',
    mvpPlayerName: 'Player A',
    tacticalSummary: 'Tactics',
    playerFeedbacks: [],
    simulation: {
      version: '2.0.0',
      seed: 42,
      source: 'MANUAL',
      analysisSource: 'BUILTIN',
      shots: [],
      penalties: [],
      playerStats: [],
      teams: {} as any,
    },
  };

  const stats = buildPostMatchStatistics(result);
  assert.ok(stats);
  assert.equal(stats.source, 'MANUAL');
  assert.equal(stats.extraTime, undefined);
  assert.deepEqual(stats.firstHalf.champion, {
    goals: 0,
    shots: 0,
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    blockedShots: 0,
    saves: 0,
    expectedGoals: 0,
  });
  assert.deepEqual(stats.fullTime.challenger, {
    goals: 0,
    shots: 0,
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    blockedShots: 0,
    saves: 0,
    expectedGoals: 0,
  });
});

test('correctly calculates outcomes and credits saves to the defending goalkeeper', () => {
  const result: Stage1SimulationResult = {
    regularTimeScore: { champion: 1, challenger: 0 },
    winner: 'CHAMPION',
    mvpPlayerName: 'Champ Striker',
    tacticalSummary: '',
    playerFeedbacks: [],
    simulation: {
      version: '2.0.0',
      seed: 101,
      source: 'ENGINE',
      analysisSource: 'BUILTIN',
      shots: [
        // Champ: 1 GOAL (shotOnTarget), 1 SAVE (opp save, shotOnTarget), 1 MISS (offTarget), 1 BLOCK (blocked)
        { minute: 10, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'S1', goalkeeper: 'G2', xg: 0.35, outcome: 'GOAL' },
        { minute: 25, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'S1', goalkeeper: 'G2', xg: 0.20, outcome: 'SAVE' },
        { minute: 40, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'S2', goalkeeper: 'G2', xg: 0.10, outcome: 'MISS' },
        { minute: 55, phase: 'SECOND_HALF', side: 'CHAMPION', shooter: 'S2', goalkeeper: 'G2', xg: 0.15, outcome: 'BLOCK' },
        // Chall: 1 SAVE in second half (champ save)
        { minute: 70, phase: 'SECOND_HALF', side: 'CHALLENGER', shooter: 'S3', goalkeeper: 'G1', xg: 0.25, outcome: 'SAVE' },
      ],
      penalties: [],
      playerStats: [],
      teams: {} as any,
    },
  };

  const stats = buildPostMatchStatistics(result);
  assert.ok(stats);

  // First half champion
  assert.equal(stats.firstHalf.champion.goals, 1);
  assert.equal(stats.firstHalf.champion.shots, 3);
  assert.equal(stats.firstHalf.champion.shotsOnTarget, 2); // GOAL + SAVE
  assert.equal(stats.firstHalf.champion.shotsOffTarget, 1); // MISS
  assert.equal(stats.firstHalf.champion.blockedShots, 0);
  assert.equal(stats.firstHalf.champion.saves, 0);
  assert.equal(stats.firstHalf.champion.expectedGoals, 0.65); // 0.35 + 0.20 + 0.10

  // First half challenger: saved champ's shot once
  assert.equal(stats.firstHalf.challenger.saves, 1);
  assert.equal(stats.firstHalf.challenger.shots, 0);

  // Second half champion
  assert.equal(stats.secondHalf.champion.blockedShots, 1);
  assert.equal(stats.secondHalf.champion.saves, 1); // saved chall's shot
  assert.equal(stats.secondHalf.champion.expectedGoals, 0.15);

  // Full time totals match
  assert.equal(stats.fullTime.champion.shots, 4);
  assert.equal(stats.fullTime.champion.goals, 1);
  assert.equal(stats.fullTime.champion.shotsOnTarget, 2);
  assert.equal(stats.fullTime.champion.shotsOffTarget, 1);
  assert.equal(stats.fullTime.champion.blockedShots, 1);
  assert.equal(stats.fullTime.champion.saves, 1);
  assert.equal(stats.fullTime.champion.expectedGoals, 0.80);

  assert.equal(stats.fullTime.challenger.saves, 1);
  assert.equal(stats.fullTime.challenger.shots, 1);
  assert.equal(stats.fullTime.challenger.shotsOnTarget, 1);
  assert.equal(stats.fullTime.challenger.expectedGoals, 0.25);
});

test('preserves fullTime xG precision across phases (0.004 + 0.004 = 0.01) and integer parity', () => {
  const result: Stage1SimulationResult = {
    regularTimeScore: { champion: 0, challenger: 0 },
    winner: 'CHAMPION',
    mvpPlayerName: 'Player',
    tacticalSummary: '',
    playerFeedbacks: [],
    simulation: {
      version: '2.0.0',
      seed: 99,
      source: 'ENGINE',
      analysisSource: 'BUILTIN',
      shots: [
        { minute: 15, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'A', goalkeeper: 'B', xg: 0.004, outcome: 'MISS' },
        { minute: 60, phase: 'SECOND_HALF', side: 'CHAMPION', shooter: 'A', goalkeeper: 'B', xg: 0.004, outcome: 'MISS' },
      ],
      penalties: [],
      playerStats: [],
      teams: {} as any,
    },
  };

  const stats = buildPostMatchStatistics(result);
  assert.ok(stats);

  // Individual half rounds 0.004 to 0.00
  assert.equal(stats.firstHalf.champion.expectedGoals, 0);
  assert.equal(stats.secondHalf.champion.expectedGoals, 0);

  // Full time directly sums 0.004 + 0.004 = 0.008 -> 0.01
  assert.equal(stats.fullTime.champion.expectedGoals, 0.01);

  // Integer consistency
  assert.equal(stats.fullTime.champion.shots, stats.firstHalf.champion.shots + stats.secondHalf.champion.shots);
  assert.equal(stats.fullTime.champion.shotsOffTarget, stats.firstHalf.champion.shotsOffTarget + stats.secondHalf.champion.shotsOffTarget);
});

test('handles extra time and excludes penalty shootout from statistics', () => {
  const result: Stage1SimulationResult = {
    regularTimeScore: { champion: 1, challenger: 1 },
    extraTimeScore: { champion: 2, challenger: 1 },
    penaltyScore: { champion: 4, challenger: 3 },
    winner: 'CHAMPION',
    mvpPlayerName: 'Champ Extra',
    tacticalSummary: '',
    playerFeedbacks: [],
    simulation: {
      version: '2.0.0',
      seed: 55,
      source: 'ENGINE',
      analysisSource: 'BUILTIN',
      shots: [
        { minute: 30, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'C1', goalkeeper: 'G2', xg: 0.3, outcome: 'GOAL' },
        { minute: 75, phase: 'SECOND_HALF', side: 'CHALLENGER', shooter: 'C2', goalkeeper: 'G1', xg: 0.4, outcome: 'GOAL' },
        { minute: 105, phase: 'EXTRA_TIME', side: 'CHAMPION', shooter: 'C1', goalkeeper: 'G2', xg: 0.35, outcome: 'GOAL' },
      ],
      penalties: [
        { round: 1, side: 'CHAMPION', shooter: 'C1', goalkeeper: 'G2', scored: true },
        { round: 1, side: 'CHALLENGER', shooter: 'C2', goalkeeper: 'G1', scored: false },
      ],
      playerStats: [],
      teams: {} as any,
    },
  };

  const stats = buildPostMatchStatistics(result);
  assert.ok(stats);
  assert.ok(stats.extraTime);
  assert.equal(stats.extraTime.champion.goals, 1);
  assert.equal(stats.extraTime.champion.shots, 1);
  assert.equal(stats.extraTime.challenger.goals, 0);

  // Full time includes extra time
  assert.equal(stats.fullTime.champion.goals, 2);
  assert.equal(stats.fullTime.challenger.goals, 1);
  assert.equal(stats.fullTime.champion.shots, 2);
  assert.equal(stats.fullTime.challenger.shots, 1);

  // Penalties are NOT counted in shots or goals
  assert.equal(stats.fullTime.champion.goals, 2);
});

test('aggregates successfulDribbles, slidingTacklesAndInterceptions, and oneTouchPassChains across periods', () => {
  const result: Stage1SimulationResult = {
    regularTimeScore: { champion: 1, challenger: 0 },
    winner: 'CHAMPION',
    mvpPlayerName: '梅西',
    tacticalSummary: '',
    playerFeedbacks: [],
    simulation: {
      version: '2.0.0',
      seed: 77,
      source: 'ENGINE',
      analysisSource: 'BUILTIN',
      shots: [
        {
          minute: 18,
          phase: 'FIRST_HALF',
          side: 'CHAMPION',
          shooter: '梅西',
          assister: '哈维',
          goalkeeper: '诺伊尔',
          xg: 0.32,
          outcome: 'GOAL',
          actionSteps: [
            {
              stepIndex: 0,
              actionType: 'ONE_TOUCH_COMBO',
              actorSide: 'champion',
              actorPlayerId: '6',
              actorName: '哈维',
              secondaryPlayerId: '10',
              secondaryPlayerName: '梅西',
              defenderPlayerId: '2',
              defenderName: '范戴克',
              outcome: 'SUCCESS',
              pathPoints: [{ x: 54, y: 50 }, { x: 74, y: 46 }],
              badgeText: '🎯连续一脚出球',
              stepCommentary: '哈维与梅西打出撞墙配合！',
            },
            {
              stepIndex: 1,
              actionType: 'ANKLE_BREAKER',
              actorSide: 'champion',
              actorPlayerId: '10',
              actorName: '梅西',
              defenderPlayerId: '2',
              defenderName: '范戴克',
              outcome: 'SUCCESS',
              pathPoints: [{ x: 74, y: 46 }, { x: 86, y: 48 }],
              badgeText: '🌪️晃飞防守',
              stepCommentary: '梅西急停变向晃飞范戴克！',
            },
          ],
        },
      ],
      duels: [
        {
          minute: 64,
          phase: 'SECOND_HALF',
          side: 'CHALLENGER',
          actor: '姆巴佩',
          defender: '马尔蒂尼',
          actionType: 'SLIDING_TACKLE',
          outcome: 'COUNTER_TRIGGERED',
          actionSteps: [
            {
              stepIndex: 0,
              actionType: 'CHAIN_DRIBBLE',
              actorSide: 'challenger',
              actorPlayerId: '8',
              actorName: '姆巴佩',
              defenderPlayerId: '1',
              defenderName: '马尔蒂尼',
              outcome: 'SUCCESS',
              pathPoints: [{ x: 46, y: 18 }, { x: 26, y: 24 }],
              badgeText: '⚡连过两人',
              stepCommentary: '姆巴佩边路强行超车！',
            },
            {
              stepIndex: 1,
              actionType: 'SLIDING_TACKLE',
              actorSide: 'challenger',
              actorPlayerId: '8',
              actorName: '姆巴佩',
              defenderPlayerId: '1',
              defenderName: '马尔蒂尼',
              outcome: 'COUNTER_TRIGGERED',
              pathPoints: [{ x: 26, y: 24 }, { x: 32, y: 24 }],
              badgeText: '💥精准飞铲',
              stepCommentary: '马尔蒂尼精准飞铲断球！',
            },
          ],
        },
      ],
      penalties: [],
      playerStats: [],
      teams: {} as any,
    },
  };

  const stats = buildPostMatchStatistics(result);
  assert.ok(stats);
  assert.equal(stats.firstHalf.champion.oneTouchPassChains, 1);
  assert.equal(stats.firstHalf.champion.successfulDribbles, 1);
  assert.equal(stats.secondHalf.challenger.successfulDribbles, 1);
  assert.equal(stats.secondHalf.champion.slidingTacklesAndInterceptions, 1);
  assert.equal(stats.fullTime.champion.oneTouchPassChains, 1);
  assert.equal(stats.fullTime.champion.successfulDribbles, 1);
  assert.equal(stats.fullTime.champion.slidingTacklesAndInterceptions, 1);
  assert.equal(stats.fullTime.challenger.successfulDribbles, 1);
});
