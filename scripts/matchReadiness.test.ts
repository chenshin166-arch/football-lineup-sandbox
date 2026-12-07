import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PitchGridId, PublicMatchState, SquadPlayer, TeamConfiguration } from '../shared/types.js';
import { evaluateMatchReadiness, evaluateTeamReadiness, validateFormationGrids } from '../src/utils/matchReadiness.js';

const VALID_GRIDS: PitchGridId[] = [
  'GK', 'R4_C0', 'R4_C1', 'R4_C2', 'R4_C4', 'R3_C1', 'R3_C2', 'R3_C3', 'R2_C2', 'R0_C0', 'R0_C4',
];

function makePlayer(slotIndex: number, grid: PitchGridId, isSuperstar = false): SquadPlayer {
  return {
    slotIndex, canonicalName: `Player_${slotIndex}`, drawnTag: 'TestTag',
    isSuperstar, attackGridId: grid, defenseGridId: grid, positionLabel: grid,
  };
}

function makeTeam(superstars = 0): TeamConfiguration {
  const players = VALID_GRIDS.map((grid, idx) => makePlayer(idx, grid, idx < superstars));
  return { managerName: 'TestTeam', attackTactic: 'HIGH_POSSESSION', defenseTactic: 'LOW_BLOCK', players };
}

function makePublicState(status: PublicMatchState['status'] = 'DRAFTING'): PublicMatchState {
  return {
    status, isSimulatingStage1: false, isSimulatingStage2: false,
    championName: 'Champion', challengerName: 'Challenger', championStreak: 1, championRedeemDraws: 0,
    championTeam: makeTeam(1), challengerTeam: makeTeam(2), superstarLimit: 2, enabledTags: [],
    activeDraftSession: null, rerollQuotas: {
      champion: { categoryRerollsLeft: 10, playerRerollsLeft: 10 },
      challenger: { categoryRerollsLeft: 10, playerRerollsLeft: 10 },
    }, stage2Narrative: null, finalReport: null,
  };
}

test('validateFormationGrids passes with valid 11 distinct positions containing GK', () => {
  const players = VALID_GRIDS.map((g, idx) => makePlayer(idx, g));
  const res = validateFormationGrids(players, 'attack');
  assert.equal(res.isValid, true);
  assert.equal(res.hasGk, true);
  assert.equal(res.overlappingGrids.length, 0);
});

test('validateFormationGrids catches missing GK and overlapping positions', () => {
  const noGkPlayers = ['R4_C0', 'R4_C1', 'R4_C2'].map((g, idx) => makePlayer(idx, g as PitchGridId));
  const noGkRes = validateFormationGrids(noGkPlayers, 'attack');
  assert.equal(noGkRes.isValid, false);
  assert.equal(noGkRes.hasGk, false);
  assert.match(noGkRes.summary, /缺少守门员/);

  const overlapPlayers = ['GK', 'R0_C2', 'R0_C2'].map((g, idx) => makePlayer(idx, g as PitchGridId));
  const overlapRes = validateFormationGrids(overlapPlayers, 'defense');
  assert.equal(overlapRes.isValid, false);
  assert.deepEqual(overlapRes.overlappingGrids, ['R0_C2']);
  assert.match(overlapRes.summary, /位置重叠/);
});

test('evaluateTeamReadiness verifies player count and superstar limit', () => {
  const normalTeam = makeTeam(2);
  const normalRes = evaluateTeamReadiness(normalTeam, 'CHAMPION', 2);
  assert.equal(normalRes.isReady, true);
  assert.equal(normalRes.blockingReasons.length, 0);

  const incompleteTeam: TeamConfiguration = { ...normalTeam, players: normalTeam.players.slice(0, 10) };
  const incompleteRes = evaluateTeamReadiness(incompleteTeam, 'CHAMPION', 2);
  assert.equal(incompleteRes.isReady, false);
  assert.match(incompleteRes.blockingReasons[0], /人数未达标/);

  const overSuperTeam = makeTeam(3);
  const overSuperRes = evaluateTeamReadiness(overSuperTeam, 'CHALLENGER', 2);
  assert.equal(overSuperRes.isReady, false);
  assert.match(overSuperRes.blockingReasons[0], /超级巨星超额/);
});

test('evaluateMatchReadiness checks connection, busy state, status, and ready to start', () => {
  const baseState = makePublicState('DRAFTING');
  const ready = evaluateMatchReadiness(baseState, true);
  assert.equal(ready.isReadyToStart, true);
  assert.equal(ready.actionType, 'START');
  assert.equal(ready.actionLabel, '开始比赛');

  const disconnected = evaluateMatchReadiness(baseState, false);
  assert.equal(disconnected.isReadyToStart, false);
  assert.equal(disconnected.actionType, 'DISCONNECTED');
  assert.equal(disconnected.actionLabel, '开始比赛 (网络断开)');
  assert.match(disconnected.blockingReasons[0], /网络连接已断开/);

  const playingState = makePublicState('STAGE2_PLAYING');
  const playing = evaluateMatchReadiness(playingState, true);
  assert.equal(playing.isReadyToStart, false);
  assert.equal(playing.actionType, 'RESUME_PLAYING');
  assert.equal(playing.actionLabel, '继续观看比赛实况');

  const finishedState = makePublicState('FINISHED');
  const finished = evaluateMatchReadiness(finishedState, true);
  assert.equal(finished.actionType, 'VIEW_REPORT');
  assert.equal(finished.actionLabel, '查看终场战报');
});

test('evaluateMatchReadiness retains start match label and reasons when blocked before match', () => {
  const baseState = makePublicState('DRAFTING');
  baseState.championTeam.players = [];
  const blocked = evaluateMatchReadiness(baseState, true);
  assert.equal(blocked.isReadyToStart, false);
  assert.equal(blocked.actionType, 'BLOCKED');
  assert.equal(blocked.actionLabel, '开始比赛 (未就绪)');
  assert.ok(blocked.blockingReasons.length > 0);
  assert.match(blocked.blockingReasons[0], /人数未达标/);
});

test('evaluateMatchReadiness handles null public state safely with start match label', () => {
  const nullState = evaluateMatchReadiness(null, true);
  assert.equal(nullState.isReadyToStart, false);
  assert.equal(nullState.actionType, 'BLOCKED');
  assert.equal(nullState.actionLabel, '开始比赛 (等待同步)');
});
