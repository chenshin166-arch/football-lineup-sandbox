import assert from 'node:assert/strict';
import test from 'node:test';
import type { TeamConfiguration } from '../shared/types.js';
import { generateBuiltinStage1Result, generateBuiltinStage2Narrative } from '../server/services/llmSimulator.js';

const grids = ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R3_C2', 'R2_C1', 'R2_C3', 'R0_C0', 'R0_C2', 'R0_C4'] as const;
const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'CDM', 'CM', 'CM', 'LW', 'ST', 'RW'];
const team: TeamConfiguration = {
  managerName: 'Test', attackTactic: 'HIGH_POSSESSION', defenseTactic: 'ZONAL_MARKING',
  players: grids.map((grid, i) => ({ slotIndex: i, canonicalName: `P${i}`, drawnTag: '', isSuperstar: false,
    attackGridId: grid, defenseGridId: grid, positionLabel: positions[i], primaryPosition: positions[i] })),
};

test('built-in result and playback share an immutable event ledger', () => {
  const result = generateBuiltinStage1Result(team, team);
  assert.ok(result.simulation, 'New results must include engine events instead of independent random scores');
  const narrative = generateBuiltinStage2Narrative(result, team, team);
  const events = [...narrative.firstHalfEvents, ...narrative.secondHalfEvents, ...(narrative.extraTimeEvents ?? [])];
  const goals = events.filter(e => e.eventType === 'GOAL');
  assert.equal(goals.length, result.simulation.shots.filter(s => s.outcome === 'GOAL').length);
  const cumulative = { champion: 0, challenger: 0 };
  for (const event of events) {
    if (event.eventType === 'GOAL') cumulative[event.attackingSide === 'CHAMPION' ? 'champion' : 'challenger']++;
    assert.deepEqual(event.currentScore, cumulative, 'Each event must show only goals played so far');
  }
  assert.deepEqual(cumulative, result.extraTimeScore ?? result.regularTimeScore);
  for (const stat of result.simulation.playerStats) {
    const shots = result.simulation.shots.filter(s => s.side === stat.side && s.shooter === stat.playerName);
    assert.equal(stat.goals, shots.filter(s => s.outcome === 'GOAL').length);
    assert.equal(stat.shots, shots.length);
    assert.equal(stat.assists, result.simulation.shots.filter(s => s.side === stat.side && s.assister === stat.playerName && s.outcome === 'GOAL').length);
    assert.equal(stat.saves, result.simulation.shots.filter(s => s.side !== stat.side && s.goalkeeper === stat.playerName && s.outcome === 'SAVE').length);
  }
  if (result.penaltyScore) {
    for (const side of ['CHAMPION', 'CHALLENGER'] as const) {
      assert.equal(result.simulation.penalties.filter(p => p.side === side && p.scored).length,
        result.penaltyScore[side === 'CHAMPION' ? 'champion' : 'challenger']);
    }
  }
  const before = JSON.stringify(result);
  assert.deepEqual(generateBuiltinStage2Narrative(result, team, team), narrative);
  assert.equal(JSON.stringify(result), before);
});

test('swapping superstar flags never changes the underlying player abilities', () => {
  const plain = generateBuiltinStage1Result(team, team, { seed: 7 });
  const withStars = { ...team, players: team.players.map(p => ({ ...p, isSuperstar: true })) };
  const bothStarred = generateBuiltinStage1Result(withStars, withStars, { seed: 7 });
  assert.deepEqual(plain.regularTimeScore, bothStarred.regularTimeScore);
  assert.deepEqual(plain.simulation?.shots, bothStarred.simulation?.shots);
  assert.deepEqual(bothStarred.simulation?.superstarWeights, { champion: 1.2, challenger: 1.2 });
});
