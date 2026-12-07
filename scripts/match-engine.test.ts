import test from 'node:test';
import assert from 'node:assert/strict';
import type { TeamConfiguration, SquadPlayer } from '../shared/types.js';
import { simulateMatch, rebuildMatchResult } from '../server/services/matchEngine.js';

const grids = ['GK', 'R4_C0', 'R4_C1', 'R4_C3', 'R4_C4', 'R3_C2', 'R2_C1', 'R2_C3', 'R0_C0', 'R0_C2', 'R0_C4'] as const;
const positions = ['GK', 'LB', 'CB', 'CB', 'RB', 'CDM', 'CM', 'CM', 'LW', 'ST', 'RW'];

function createTeam(manager: string, isSuperstarFn?: (i: number) => boolean): TeamConfiguration {
  return {
    managerName: manager,
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'ZONAL_MARKING',
    players: grids.map((grid, i) => ({
      slotIndex: i,
      canonicalName: `${manager}_P${i}`,
      drawnTag: '',
      isSuperstar: isSuperstarFn ? isSuperstarFn(i) : false,
      attackGridId: grid,
      defenseGridId: grid,
      positionLabel: positions[i],
      primaryPosition: positions[i],
    })),
  };
}

test('deterministic seed replay produces identical match ledgers and feedback', () => {
  const tA = createTeam('Champ');
  const tB = createTeam('Chall');
  const r1 = simulateMatch(tA, tB, { seed: 12345 });
  const r2 = simulateMatch(tA, tB, { seed: 12345 });
  assert.deepEqual(r1, r2);
  const rZero = simulateMatch(tA, tB, { seed: 0 });
  assert.equal(rZero.simulation?.seed, 0);
  assert.throws(() => simulateMatch(tA, tB, { seed: -1 } as any), /0～4294967295/);
  assert.throws(() => simulateMatch(tA, tB, { seed: 1.5 } as any), /0～4294967295/);
  assert.throws(() => simulateMatch(tA, tB, { seed: NaN } as any), /0～4294967295/);
});

test('ledger integrity: no self-assists, exact stats conservation, and 22 players feedback', () => {
  const tA = createTeam('TeamA');
  const tB = createTeam('TeamB');
  const res = simulateMatch(tA, tB, { seed: 9999 });
  assert.ok(res.simulation);
  for (const shot of res.simulation.shots) {
    if (shot.assister) assert.notEqual(shot.assister, shot.shooter, 'Shooter cannot assist self');
  }
  assert.equal(res.playerFeedbacks.length, 22);
  const mvp = res.playerFeedbacks.find(f => f.playerName === res.mvpPlayerName);
  assert.ok(mvp, 'MVP must be in feedbacks');
  assert.ok(mvp.performanceNote.includes('【全场MVP】'));
  const totalGoals = res.simulation.playerStats.reduce((sum, p) => sum + p.goals, 0);
  const matchGoals = res.regularTimeScore.champion + res.regularTimeScore.challenger +
    (res.extraTimeScore ? (res.extraTimeScore.champion - res.regularTimeScore.champion) + (res.extraTimeScore.challenger - res.regularTimeScore.challenger) : 0);
  assert.equal(totalGoals, matchGoals);
});
test('rebuildMatchResult rebuilds ledger with >= 10 events and enforces legal score rules', () => {
  const champ = createTeam('Champ');
  const chall = createTeam('Chall');

  const edited223354: Stage1SimulationResult = {
    regularTimeScore: { champion: 2, challenger: 2 },
    extraTimeScore: { champion: 3, challenger: 3 },
    penaltyScore: { champion: 5, challenger: 4 },
    winner: 'CHAMPION',
    tacticalSummary: '旧叙述',
    mvpPlayerName: '旧MVP',
    playerFeedbacks: [],
  };
  const rebuilt = rebuildMatchResult(edited223354, champ, chall, 42);
  assert.equal(rebuilt.simulation?.source, 'MANUAL');
  assert.equal(rebuilt.winner, 'CHAMPION');
  assert.notEqual(rebuilt.tacticalSummary, '旧叙述', 'Tactical summary must be rebuilt afresh');
  const allEvents = rebuilt.simulation!.shots.length;
  assert.ok(allEvents >= 10, `Expected >= 10 shot events, got ${allEvents}`);
  const totalGoals = rebuilt.simulation!.playerStats.reduce((sum, p) => sum + p.goals, 0);
  assert.equal(totalGoals, 6, 'Total match goals must equal 3+3=6');
  assert.equal(rebuilt.simulation!.penalties.filter(p => p.scored && p.side === 'CHAMPION').length, 5);
  assert.equal(rebuilt.simulation!.penalties.filter(p => p.scored && p.side === 'CHALLENGER').length, 4);
  for (const [a, b] of [[6, 5], [19, 20]]) {
    const suddenDeath = rebuildMatchResult({ ...edited223354, penaltyScore: { champion: a, challenger: b } }, champ, chall, 0);
    const attempts = suddenDeath.simulation!.penalties;
    assert.equal(attempts.filter(p => p.side === 'CHAMPION' && p.scored).length, a);
    assert.equal(attempts.filter(p => p.side === 'CHALLENGER' && p.scored).length, b);
    assert.equal(suddenDeath.winner, a > b ? 'CHAMPION' : 'CHALLENGER');
  }

  // Reject unreachable penalty scores
  assert.throws(() => rebuildMatchResult({ ...edited223354, penaltyScore: { champion: 6, challenger: 0 } }, champ, chall), /不可达/);
  assert.throws(() => rebuildMatchResult({ ...edited223354, penaltyScore: { champion: 6, challenger: 4 } }, champ, chall), /不可达/);

  // Reject extra time after regulation win
  assert.throws(() => rebuildMatchResult({
    ...edited223354,
    regularTimeScore: { champion: 1, challenger: 0 },
    extraTimeScore: { champion: 2, challenger: 1 },
    penaltyScore: undefined,
  }, champ, chall), /Extra time after a regulation winner must be rejected/);

  // Reject regulation draw without extra time
  assert.throws(() => rebuildMatchResult({
    ...edited223354,
    regularTimeScore: { champion: 1, challenger: 1 },
    extraTimeScore: undefined,
    penaltyScore: undefined,
  }, champ, chall), /加时比分无效/);
});

test('superstars: both sides have superstar cancels out identically and count does not stack', () => {
  const teamNone = createTeam('None');
  const teamBothA = createTeam('BothA', i => i === 10);
  const teamBothB = createTeam('BothB', i => i === 10);
  const teamTwoA = createTeam('TwoA', i => i === 9 || i === 10);

  const seed = 7788;
  const rNone = simulateMatch(teamNone, teamNone, { seed });
  const rBoth = simulateMatch(teamBothA, teamBothB, { seed });
  assert.deepEqual(rNone.regularTimeScore, rBoth.regularTimeScore);
  assert.deepEqual(rNone.simulation?.shots.map(s => s.outcome), rBoth.simulation?.shots.map(s => s.outcome));

  const rOne = simulateMatch(teamBothA, teamNone, { seed });
  const rTwo = simulateMatch(teamTwoA, teamNone, { seed });
  assert.equal(rOne.simulation?.superstarWeights?.champion, 1.2);
  assert.equal(rTwo.simulation?.superstarWeights?.champion, 1.2, '1 vs 2 superstars must not stack beyond 1.2 weight');
});

test('4D duel chain: elite wing dribblers and high-press defenders show distinct tactical tendencies', () => {
  const eliteWingTeam: TeamConfiguration = {
    managerName: 'WingDribblers',
    attackTactic: 'WING_OVERLOAD',
    defenseTactic: 'GEGENPRESSING',
    players: [
      { slotIndex: 0, canonicalName: '诺伊尔', drawnTag: '', isSuperstar: false, attackGridId: 'GK', defenseGridId: 'GK', positionLabel: 'GK', primaryPosition: 'GK' },
      { slotIndex: 1, canonicalName: '马尔蒂尼', drawnTag: '', isSuperstar: false, attackGridId: 'R4_C0', defenseGridId: 'R4_C0', positionLabel: 'LB', primaryPosition: 'LB' },
      { slotIndex: 2, canonicalName: '范戴克', drawnTag: '', isSuperstar: false, attackGridId: 'R4_C1', defenseGridId: 'R4_C1', positionLabel: 'CB', primaryPosition: 'CB' },
      { slotIndex: 3, canonicalName: '拉莫斯', drawnTag: '', isSuperstar: false, attackGridId: 'R4_C3', defenseGridId: 'R4_C3', positionLabel: 'CB', primaryPosition: 'CB' },
      { slotIndex: 4, canonicalName: '卡福', drawnTag: '', isSuperstar: false, attackGridId: 'R4_C4', defenseGridId: 'R4_C4', positionLabel: 'RB', primaryPosition: 'RB' },
      { slotIndex: 5, canonicalName: '坎特', drawnTag: '', isSuperstar: false, attackGridId: 'R3_C2', defenseGridId: 'R3_C2', positionLabel: 'CDM', primaryPosition: 'CDM' },
      { slotIndex: 6, canonicalName: '莫德里奇', drawnTag: '', isSuperstar: false, attackGridId: 'R2_C1', defenseGridId: 'R2_C1', positionLabel: 'CM', primaryPosition: 'CM' },
      { slotIndex: 7, canonicalName: '罗纳尔迪尼奥', drawnTag: '', isSuperstar: false, attackGridId: 'R1_C0', defenseGridId: 'R2_C0', positionLabel: 'LAM', primaryPosition: 'LW' },
      { slotIndex: 8, canonicalName: '内马尔', drawnTag: '', isSuperstar: false, attackGridId: 'R0_C0', defenseGridId: 'R1_C0', positionLabel: 'LW', primaryPosition: 'LW' },
      { slotIndex: 9, canonicalName: '罗纳尔多', drawnTag: '', isSuperstar: false, attackGridId: 'R0_C2', defenseGridId: 'R0_C2', positionLabel: 'ST', primaryPosition: 'ST' },
      { slotIndex: 10, canonicalName: '梅西', drawnTag: '', isSuperstar: false, attackGridId: 'R0_C4', defenseGridId: 'R1_C4', positionLabel: 'RW', primaryPosition: 'RW' },
    ],
  };

  const outOfPositionTeam: TeamConfiguration = {
    managerName: 'OutOfPosTiki',
    attackTactic: 'DIRECT_LONG_BALL',
    defenseTactic: 'LOW_BLOCK',
    players: grids.map((grid, i) => ({
      slotIndex: i,
      canonicalName: `SlowCB_${i}`,
      drawnTag: '',
      isSuperstar: false,
      attackGridId: grid,
      defenseGridId: grid,
      positionLabel: i === 0 ? 'GK' : 'CB',
      primaryPosition: i === 0 ? 'GK' : 'CB',
    })),
  };

  let eliteDribbles = 0;
  let eliteAnkleBreakers = 0;
  let eliteSlideTackles = 0;
  let oopDribbles = 0;
  let oopAnkleBreakers = 0;
  let oopSlideTackles = 0;

  for (let i = 1; i <= 80; i++) {
    const res = simulateMatch(eliteWingTeam, outOfPositionTeam, { seed: i * 1009 });
    const sim = res.simulation!;
    assert.ok(Array.isArray(sim.duels));
    for (const st of sim.playerStats) {
      if (st.side === 'CHAMPION') {
        eliteDribbles += st.dribblesSucceeded ?? 0;
        eliteAnkleBreakers += st.ankleBreakers ?? 0;
        eliteSlideTackles += st.tacklesSucceeded ?? 0;
      } else {
        oopDribbles += st.dribblesSucceeded ?? 0;
        oopAnkleBreakers += st.ankleBreakers ?? 0;
        oopSlideTackles += st.tacklesSucceeded ?? 0;
      }
    }
  }

  assert.ok(eliteDribbles > oopDribbles * 1.35, `Elite wing dribblers (${eliteDribbles}) must exceed out-of-pos team (${oopDribbles})`);
  assert.ok(eliteAnkleBreakers > oopAnkleBreakers, `Elite dribblers must trigger more ankle breakers (${eliteAnkleBreakers} vs ${oopAnkleBreakers})`);
  assert.ok(eliteSlideTackles > oopSlideTackles, `High-press elite defenders must trigger more sliding tackles (${eliteSlideTackles} vs ${oopSlideTackles})`);
});

test('elite curated backline suppresses opponent xG and generates more counter-attacks than template backline', () => {
  const attackerTeam = createTeam('Attackers');
  const templateDefTeam: TeamConfiguration = {
    ...createTeam('TemplateDef'),
    attackTactic: 'QUICK_COUNTER',
    defenseTactic: 'LOW_BLOCK',
  };
  const eliteDefNames = ['彼得·切赫', '马尔蒂尼', '巴雷西', '内斯塔', '利利安·图拉姆', '里杰卡尔德', '马特乌斯', '克劳德·马克莱莱', '亨利', '罗纳尔多', '罗本'];
  const eliteDefTeam: TeamConfiguration = {
    managerName: 'EliteDef',
    attackTactic: 'QUICK_COUNTER',
    defenseTactic: 'LOW_BLOCK',
    players: grids.map((grid, i) => ({
      slotIndex: i,
      canonicalName: eliteDefNames[i],
      drawnTag: '',
      isSuperstar: false,
      attackGridId: grid,
      defenseGridId: grid,
      positionLabel: positions[i],
      primaryPosition: positions[i],
    })),
  };

  let xgVsTemplate = 0;
  let xgVsElite = 0;
  let countersByElite = 0;
  for (let i = 1; i <= 60; i++) {
    const seed = i * 2027;
    const rTmpl = simulateMatch(attackerTeam, templateDefTeam, { seed });
    const rElite = simulateMatch(attackerTeam, eliteDefTeam, { seed });
    xgVsTemplate += rTmpl.simulation!.teams.champion.expectedGoals;
    xgVsElite += rElite.simulation!.teams.champion.expectedGoals;
    countersByElite += rElite.simulation!.shots.filter(s => s.side === 'CHALLENGER' && s.fromCounter).length;
  }
  assert.ok(xgVsElite < xgVsTemplate * 0.82, `Elite defense must suppress opponent xG (${xgVsElite.toFixed(2)} vs ${xgVsTemplate.toFixed(2)})`);
  assert.ok(countersByElite > 0, 'Elite counter-attacking defense must generate counter shots');
});

test('simulation and rebuild stably generate PITCH_CONFLICT and TACKLE_INJURY incidents without stats pollution', () => {
  const tA = createTeam('Champ');
  const tB = createTeam('Chall');
  const res = simulateMatch(tA, tB, { seed: 88888 });
  const duels = res.simulation!.duels;

  const conflict = duels.find(d => d.actionType === 'PITCH_CONFLICT');
  assert.ok(conflict, 'Every match must generate a PITCH_CONFLICT incident');
  assert.equal(conflict.phase, 'FIRST_HALF');
  assert.ok(conflict.minute >= 18 && conflict.minute <= 42);
  assert.equal(conflict.actionSteps.length, 2);
  assert.ok(conflict.actionSteps.every(s => s.actionType === 'PITCH_CONFLICT'));
  assert.equal(conflict.actionSteps[0].badgeText, '💢激烈身体拼抢');
  assert.equal(conflict.actionSteps[1].badgeText, '🟨爆发顶牛冲突');

  const injury = duels.find(d => d.actionType === 'TACKLE_INJURY');
  assert.ok(injury, 'Every match must generate a TACKLE_INJURY incident');
  assert.equal(injury.phase, 'SECOND_HALF');
  assert.ok(injury.minute >= 52 && injury.minute <= 82);
  assert.equal(injury.actionSteps.length, 2);
  assert.ok(injury.actionSteps.every(s => s.actionType === 'TACKLE_INJURY'));
  assert.equal(injury.actionSteps[0].badgeText, '⚠️凶狠铲球倒地');
  assert.equal(injury.actionSteps[1].badgeText, '🚑队医紧急治疗');

  const rebuilt = rebuildMatchResult(res, tA, tB, 88888);
  const rebuiltDuels = rebuilt.simulation!.duels;
  assert.ok(rebuiltDuels.some(d => d.actionType === 'PITCH_CONFLICT'));
  assert.ok(rebuiltDuels.some(d => d.actionType === 'TACKLE_INJURY'));
});
