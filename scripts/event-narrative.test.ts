import assert from 'node:assert/strict';
import test from 'node:test';
import { generateEventNarrative } from '../server/services/eventNarrative.js';
import type { Stage1SimulationResult, TeamConfiguration } from '../shared/types.js';

test('playback preserves event identities, phase scores and penalty totals', () => {
  const team: TeamConfiguration = { managerName: 'Team', attackTactic: 'QUICK_COUNTER', defenseTactic: 'LOW_BLOCK', players: [] };
  const result = {
    regularTimeScore: { champion: 1, challenger: 1 }, extraTimeScore: { champion: 1, challenger: 1 },
    penaltyScore: { champion: 5, challenger: 4 }, winner: 'CHAMPION', mvpPlayerName: 'A', tacticalSummary: 'Analysis', playerFeedbacks: [],
    simulation: { seed: 1, version: '2', source: 'ENGINE', analysisSource: 'BUILTIN', playerStats: [], teams: {},
      shots: [
        { minute: 12, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'A', assister: 'B', goalkeeper: 'D', xg: 0.2, outcome: 'GOAL' },
        { minute: 67, phase: 'SECOND_HALF', side: 'CHALLENGER', shooter: 'C', goalkeeper: 'E', xg: 0.2, outcome: 'GOAL' },
        { minute: 100, phase: 'EXTRA_TIME', side: 'CHAMPION', shooter: 'A', goalkeeper: 'D', xg: 0.1, outcome: 'SAVE' },
      ], penalties: Array.from({ length: 10 }, (_, i) => ({ round: Math.floor(i / 2) + 1, side: i % 2 ? 'CHALLENGER' : 'CHAMPION', shooter: i % 2 ? 'C' : 'A', goalkeeper: i % 2 ? 'E' : 'D', scored: i !== 9 })),
    },
  } as Stage1SimulationResult;
  const narrative = generateEventNarrative(result, team, team);
  assert.deepEqual(narrative.firstHalfEvents.filter(e => e.eventType === 'GOAL')[0].involvedPlayers, ['B', 'A']);
  assert.deepEqual(narrative.secondHalfEvents.at(-1)?.currentScore, { champion: 1, challenger: 1 });
  assert.deepEqual(narrative.extraTimeEvents?.find(e => e.eventType === 'SAVE')?.involvedPlayers, ['A', 'D']);
  assert.deepEqual(narrative.penaltyShootoutEvents?.at(-1)?.currentScore, { champion: 5, challenger: 4 });
  assert.equal(narrative.firstHalfEvents.concat(narrative.secondHalfEvents).filter(e => e.eventType === 'GOAL').length, 2);
  assert.deepEqual(generateEventNarrative(result, team, team), narrative);
});

test('quiet first half retains the initial score even when late goals exist', () => {
  const team: TeamConfiguration = { managerName: 'Team', attackTactic: 'HIGH_POSSESSION', defenseTactic: 'LOW_BLOCK', players: [] };
  const result = { regularTimeScore: { champion: 1, challenger: 0 }, winner: 'CHAMPION', mvpPlayerName: 'A', tacticalSummary: '', playerFeedbacks: [],
    simulation: { shots: [{ minute: 80, phase: 'SECOND_HALF', side: 'CHAMPION', shooter: 'A', goalkeeper: 'B', xg: 0.1, outcome: 'GOAL' }], penalties: [] },
  } as unknown as Stage1SimulationResult;
  const narrative = generateEventNarrative(result, team, team);
  assert.deepEqual(narrative.firstHalfEvents[0].currentScore, { champion: 0, challenger: 0 });
  assert.match(narrative.halfTimeSummary, /0:0/);
  assert.deepEqual(narrative.secondHalfEvents.at(-1)?.currentScore, { champion: 1, challenger: 0 });
});

test('shot and goal participant ordering matches the pitch animation contract', () => {
  const team: TeamConfiguration = { managerName: 'Team', attackTactic: 'QUICK_COUNTER', defenseTactic: 'LOW_BLOCK', players: [] };
  const result = { regularTimeScore: { champion: 1, challenger: 0 }, winner: 'CHAMPION', mvpPlayerName: 'A', tacticalSummary: '', playerFeedbacks: [],
    simulation: { shots: [{ minute: 12, phase: 'FIRST_HALF', side: 'CHAMPION', shooter: 'A', goalkeeper: 'B', xg: 0.1, outcome: 'SAVE' },
      { minute: 50, phase: 'SECOND_HALF', side: 'CHAMPION', shooter: 'A', assister: 'C', goalkeeper: 'B', xg: 0.2, outcome: 'GOAL' }], penalties: [] },
  } as unknown as Stage1SimulationResult;
  const narrative = generateEventNarrative(result, team, team);
  assert.deepEqual(narrative.firstHalfEvents.find(e => e.eventType === 'SAVE')?.involvedPlayers, ['A', 'B']);
  assert.deepEqual(narrative.secondHalfEvents.find(e => e.eventType === 'GOAL')?.involvedPlayers, ['C', 'A']);
});

test('generates vivid event narrative for PITCH_CONFLICT and TACKLE_INJURY duels', () => {
  const champ: TeamConfiguration = { managerName: '擂主队', attackTactic: 'QUICK_COUNTER', defenseTactic: 'LOW_BLOCK', players: [] };
  const chall: TeamConfiguration = { managerName: '挑战者队', attackTactic: 'HIGH_POSSESSION', defenseTactic: 'HIGH_PRESS', players: [] };
  const result = {
    regularTimeScore: { champion: 0, challenger: 0 },
    winner: 'CHAMPION',
    mvpPlayerName: 'A',
    tacticalSummary: '',
    playerFeedbacks: [],
    simulation: {
      seed: 1,
      version: '2',
      source: 'ENGINE',
      analysisSource: 'BUILTIN',
      shots: [],
      penalties: [],
      duels: [
        {
          minute: 25,
          phase: 'FIRST_HALF',
          side: 'CHAMPION',
          actor: '阿诺德',
          defender: '维尼修斯',
          actionType: 'PITCH_CONFLICT',
          outcome: 'STOPPED_CLEAN',
          actionSteps: [
            {
              stepIndex: 0,
              actionType: 'PITCH_CONFLICT',
              actorSide: 'champion',
              actorPlayerId: '0',
              actorName: '阿诺德',
              defenderPlayerId: '1',
              defenderName: '维尼修斯',
              outcome: 'STOPPED_CLEAN',
              pathPoints: [{ x: 30, y: 50 }, { x: 50, y: 50 }],
              badgeText: '💢激烈身体拼抢',
              stepCommentary: '阿诺德与维尼修斯在中场拼抢时发生激烈身体冲撞，火药味瞬间拉满！',
            },
            {
              stepIndex: 1,
              actionType: 'PITCH_CONFLICT',
              actorSide: 'champion',
              actorPlayerId: '0',
              actorName: '阿诺德',
              defenderPlayerId: '1',
              defenderName: '维尼修斯',
              outcome: 'STOPPED_CLEAN',
              pathPoints: [{ x: 50, y: 50 }, { x: 50, y: 50 }],
              badgeText: '🟨爆发顶牛冲突',
              stepCommentary: '阿诺德与维尼修斯情绪激动顶牛推搡爆发冲突，主裁判果断吹哨出示黄牌警告平息事态！',
            },
          ],
        },
        {
          minute: 65,
          phase: 'SECOND_HALF',
          side: 'CHALLENGER',
          actor: '姆巴佩',
          defender: '范戴克',
          actionType: 'TACKLE_INJURY',
          outcome: 'STOPPED_CLEAN',
          actionSteps: [
            {
              stepIndex: 0,
              actionType: 'TACKLE_INJURY',
              actorSide: 'challenger',
              actorPlayerId: '2',
              actorName: '姆巴佩',
              defenderPlayerId: '3',
              defenderName: '范戴克',
              outcome: 'STOPPED_CLEAN',
              pathPoints: [{ x: 70, y: 50 }, { x: 50, y: 50 }],
              badgeText: '⚠️凶狠铲球倒地',
              stepCommentary: '范戴克侧方凶狠放铲将高速推进的姆巴佩铲翻在地，姆巴佩痛苦捂住脚踝！',
            },
            {
              stepIndex: 1,
              actionType: 'TACKLE_INJURY',
              actorSide: 'challenger',
              actorPlayerId: '2',
              actorName: '姆巴佩',
              defenderPlayerId: '3',
              defenderName: '范戴克',
              outcome: 'STOPPED_CLEAN',
              pathPoints: [{ x: 50, y: 50 }, { x: 50, y: 50 }],
              badgeText: '🚑队医紧急治疗',
              stepCommentary: '队医迅速入场为姆巴佩喷洒冷冻喷雾紧急处理，所幸并无大碍，球员咬牙坚持重返比赛！',
            },
          ],
        },
      ],
    },
  } as unknown as Stage1SimulationResult;
  const narrative = generateEventNarrative(result, champ, chall);
  const conflictEv = narrative.firstHalfEvents.find(e => e.eventType === 'DUEL_HIGHLIGHT');
  assert.ok(conflictEv);
  assert.equal(conflictEv.minute, 25);
  assert.match(conflictEv.narrative, /冲突/);
  assert.match(conflictEv.narrative, /黄牌/);
  assert.equal(conflictEv.commentary, '阿诺德与维尼修斯情绪激动顶牛推搡爆发冲突，主裁判果断吹哨出示黄牌警告平息事态！');

  const injuryEv = narrative.secondHalfEvents.find(e => e.eventType === 'DUEL_HIGHLIGHT');
  assert.ok(injuryEv);
  assert.equal(injuryEv.minute, 65);
  assert.match(injuryEv.narrative, /放铲|铲球/);
  assert.match(injuryEv.narrative, /队医/);
  assert.equal(injuryEv.commentary, '队医迅速入场为姆巴佩喷洒冷冻喷雾紧急处理，所幸并无大碍，球员咬牙坚持重返比赛！');
});
