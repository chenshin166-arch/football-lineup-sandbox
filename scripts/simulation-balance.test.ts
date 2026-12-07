import assert from 'node:assert/strict';
import test from 'node:test';
import type { TeamConfiguration } from '../shared/types.js';
import { simulateMatch } from '../server/services/matchEngine.js';

const grids = ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R3_C2', 'R2_C1', 'R2_C3', 'R0_C0', 'R0_C2', 'R0_C4'] as const;
const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'CDM', 'CM', 'CM', 'LW', 'ST', 'RW'];
const team: TeamConfiguration = {
  managerName: 'Equal', attackTactic: 'HIGH_POSSESSION', defenseTactic: 'ZONAL_MARKING',
  players: grids.map((grid, i) => ({ slotIndex: i, canonicalName: `Template ${i}`, drawnTag: '', isSuperstar: false,
    attackGridId: grid, defenseGridId: grid, positionLabel: positions[i], primaryPosition: positions[i] })),
};

test('fixed seed batches measure side balance, superstar weighting and goalkeeper swaps', () => {
  const starred = { ...team, players: team.players.map((p, i) => ({ ...p, isSuperstar: i === 9 })) };
  const swapped: TeamConfiguration = { ...team, players: team.players.map((p, i) => ({ ...p,
    attackGridId: i === 0 ? 'R0_C2' : i === 9 ? 'GK' : p.attackGridId,
    defenseGridId: i === 0 ? 'R0_C2' : i === 9 ? 'GK' : p.defenseGridId,
  })) };
  const count = 1200;
  let balancedWins = 0, starredWins = 0, normalVsSwapWins = 0, swapVsNormalWins = 0;
  let goals = 0, shots = 0;
  for (let i = 0; i < count; i++) {
    // Spread seeds rather than relying on one consecutive short PRNG prefix.
    const seed = Math.imul(i + 1, 2654435761) >>> 0;
    const balanced = simulateMatch(team, team, { seed });
    balancedWins += Number(balanced.winner === 'CHAMPION');
    starredWins += Number(simulateMatch(starred, team, { seed }).winner === 'CHAMPION');
    goals += balanced.regularTimeScore.champion + balanced.regularTimeScore.challenger;
    shots += balanced.simulation!.shots.filter(s => s.phase !== 'EXTRA_TIME').length;
    normalVsSwapWins += Number(simulateMatch(team, swapped, { seed }).winner === 'CHAMPION');
    swapVsNormalWins += Number(simulateMatch(swapped, team, { seed }).winner === 'CHALLENGER');
  }
  const expectedStarred = balancedWins * 1.2 / (balancedWins * 1.2 + count - balancedWins);
  console.log(JSON.stringify({ samples: count, equalChampionWinRate: balancedWins / count, oneSuperstarWinRate: starredWins / count,
    expectedWeightedRate: expectedStarred, normalVsSwapWinRate: normalVsSwapWins / count,
    reversedNormalVsSwapWinRate: swapVsNormalWins / count, regulationGoalsPerMatch: goals / count, regulationShotsPerMatch: shots / count }));
  assert.ok(balancedWins / count > 0.45 && balancedWins / count < 0.55, 'Matched teams must have no persistent side bias');
  assert.ok(starredWins > balancedWins, 'A single superstar must increase final win weight');
  assert.ok(Math.abs(starredWins / count - expectedStarred) < 0.035, 'Measured odds weighting must approximate normalized x1.2');
  assert.ok(normalVsSwapWins / count > 0.65 && swapVsNormalWins / count > 0.65, 'Goalkeeper/striker swap must materially reduce winning chances on either side');
  assert.ok(normalVsSwapWins / count < 0.99 && swapVsNormalWins / count < 0.99, 'Severe mistakes must still leave a measurable chance of an upset');
  assert.ok(goals / count > 1.5 && goals / count < 4.5, 'Matched normal teams must not generate an excessive goal baseline');
  assert.ok(shots / count > 15 && shots / count < 32, 'Matched normal teams must retain a practical live-playback length');
});
