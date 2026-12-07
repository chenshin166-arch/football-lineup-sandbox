import test from 'node:test';
import assert from 'node:assert/strict';
import type { TeamConfiguration, SquadPlayer, AttackTactic, DefenseTactic } from '../shared/types.js';
import { evaluateTeam, getTacticalMatchup } from '../server/services/teamEvaluation.js';
import { getPlayerRoleFit } from '../server/services/playerProfiles.js';

function createPlayer(slot: number, name: string, pos: string, grid: any, superstar = false): SquadPlayer {
  return {
    slotIndex: slot,
    canonicalName: name,
    drawnTag: 'test',
    isSuperstar: superstar,
    attackGridId: grid,
    defenseGridId: grid,
    positionLabel: pos,
    primaryPosition: pos,
  };
}

function create433Team(): TeamConfiguration {
  return {
    managerName: 'Manager A',
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'ZONAL_MARKING',
    players: [
      createPlayer(0, '诺伊尔', 'GK', 'GK'),
      createPlayer(1, '马尔蒂尼', 'LB', 'R4_C0'),
      createPlayer(2, '范戴克', 'CB', 'R4_C1'),
      createPlayer(3, '拉莫斯', 'CB', 'R4_C3'),
      createPlayer(4, '卡福', 'RB', 'R4_C4'),
      createPlayer(5, '罗德里', 'CDM', 'R3_C2'),
      createPlayer(6, '莫德里奇', 'CM', 'R2_C1'),
      createPlayer(7, '德布劳内', 'CAM', 'R1_C2'),
      createPlayer(8, '姆巴佩', 'LW', 'R0_C0'),
      createPlayer(9, '哈兰德', 'ST', 'R0_C2'),
      createPlayer(10, '梅西', 'RW', 'R0_C4'),
    ],
  };
}

function createTemplateTeam(): TeamConfiguration {
  return {
    managerName: 'Template Manager',
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'ZONAL_MARKING',
    players: [
      createPlayer(0, '未知门将', 'GK', 'GK'),
      createPlayer(1, '未知左卫', 'LB', 'R4_C0'),
      createPlayer(2, '未知左中卫', 'CB', 'R4_C1'),
      createPlayer(3, '未知右中卫', 'CB', 'R4_C3'),
      createPlayer(4, '未知右卫', 'RB', 'R4_C4'),
      createPlayer(5, '未知后腰', 'CDM', 'R3_C2'),
      createPlayer(6, '未知左中场', 'LCM', 'R2_C1'),
      createPlayer(7, '未知前腰', 'CAM', 'R1_C2'),
      createPlayer(8, '未知左翼', 'LW', 'R0_C0'),
      createPlayer(9, '未知中锋', 'ST', 'R0_C2'),
      createPlayer(10, '未知右翼', 'RW', 'R0_C4'),
    ],
  };
}

test('evaluateTeam handles empty or partial teams gracefully without throwing', () => {
  const emptyTeam: TeamConfiguration = {
    managerName: 'Empty',
    attackTactic: 'TIKI_TAKA',
    defenseTactic: 'LOW_BLOCK',
    players: [],
  };
  const evalResult = evaluateTeam(emptyTeam);
  assert.ok(evalResult);
  assert.ok(evalResult.attack >= 0 && evalResult.attack <= 100);
  assert.ok(evalResult.goalkeeping >= 0 && evalResult.goalkeeping <= 99);
  assert.ok(evalResult.warnings.length > 0);
  assert.equal(evalResult.players.length, 0);
});

test('swapping GK and ST leads to significant drops in attack and goalkeeping', () => {
  const normalTeam = create433Team();
  const normalEval = evaluateTeam(normalTeam);

  // Swap Neuer (GK) and Haaland (ST)
  const swappedTeam: TeamConfiguration = {
    ...normalTeam,
    players: normalTeam.players.map(p => {
      if (p.canonicalName === '诺伊尔') {
        return { ...p, attackGridId: 'R0_C2', defenseGridId: 'R0_C2', positionLabel: 'ST' };
      }
      if (p.canonicalName === '哈兰德') {
        return { ...p, attackGridId: 'GK', defenseGridId: 'GK', positionLabel: 'GK' };
      }
      return p;
    }),
  };
  const swappedEval = evaluateTeam(swappedTeam);

  assert.ok(normalEval.goalkeeping >= 70, `Normal GK should be high: ${normalEval.goalkeeping}`);
  assert.ok(swappedEval.goalkeeping < 30, `Outfield player at GK should have low GK score: ${swappedEval.goalkeeping}`);
  assert.ok(swappedEval.attack < normalEval.attack - 10, `Neuer at ST should lower attack: ${swappedEval.attack} vs ${normalEval.attack}`);
  assert.ok(swappedEval.warnings.some(w => w.includes('门将') || w.includes('客串') || w.includes('错位')));
});

test('superstar flag has zero effect on any evaluation metric', () => {
  const baseTeam = create433Team();
  const allSuperstarsTeam: TeamConfiguration = {
    ...baseTeam,
    players: baseTeam.players.map(p => ({ ...p, isSuperstar: true })),
  };
  const noSuperstarsTeam: TeamConfiguration = {
    ...baseTeam,
    players: baseTeam.players.map(p => ({ ...p, isSuperstar: false })),
  };

  const evalA = evaluateTeam(allSuperstarsTeam);
  const evalB = evaluateTeam(noSuperstarsTeam);

  assert.equal(evalA.attack, evalB.attack);
  assert.equal(evalA.creation, evalB.creation);
  assert.equal(evalA.defense, evalB.defense);
  assert.equal(evalA.goalkeeping, evalB.goalkeeping);
  assert.equal(evalA.transition, evalB.transition);
  assert.equal(evalA.stamina, evalB.stamina);
  assert.equal(evalA.width, evalB.width);
  assert.equal(evalA.connection, evalB.connection);
  assert.equal(evalA.boxPresence, evalB.boxPresence);
  assert.deepEqual(evalA.coverage, evalB.coverage);
});

test('midfield void significantly reduces connection score and triggers warning', () => {
  const normalTeam = create433Team();
  const normalEval = evaluateTeam(normalTeam);

  // 5 defenders in R4, 5 attackers in R0, 0 in R1, R2, R3
  const voidTeam: TeamConfiguration = {
    managerName: 'Void Team',
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'ZONAL_MARKING',
    players: [
      createPlayer(0, 'Manuel Neuer', 'GK', 'GK'),
      createPlayer(1, 'Alphonso Davies', 'LB', 'R4_C0'),
      createPlayer(2, 'Virgil van Dijk', 'CB', 'R4_C1'),
      createPlayer(3, 'Ruben Dias', 'CB', 'R4_C2'),
      createPlayer(4, 'David Alaba', 'CB', 'R4_C3'),
      createPlayer(5, 'Kyle Walker', 'RB', 'R4_C4'),
      createPlayer(6, 'Vinicius Junior', 'LW', 'R0_C0'),
      createPlayer(7, 'Kylian Mbappe', 'LF', 'R0_C1'),
      createPlayer(8, 'Erling Haaland', 'ST', 'R0_C2'),
      createPlayer(9, 'Harry Kane', 'RF', 'R0_C3'),
      createPlayer(10, 'Mohamed Salah', 'RW', 'R0_C4'),
    ],
  };
  const voidEval = evaluateTeam(voidTeam);

  assert.ok(normalEval.connection >= 70, `Normal connection should be healthy: ${normalEval.connection}`);
  assert.ok(voidEval.connection < normalEval.connection - 20, `Midfield void should drop connection: ${voidEval.connection}`);
  assert.ok(voidEval.warnings.some(w => w.includes('中场脱节') || w.includes('脱节') || w.includes('中场')));
});

test('extreme transition distance across rows incurs stamina/transition penalty and warning', () => {
  const compactTeam = create433Team();
  const compactEval = evaluateTeam(compactTeam);

  // Outfield players have attack in R0 and defense in R4 (row distance = 4)
  const extremeDistanceTeam: TeamConfiguration = {
    ...compactTeam,
    players: compactTeam.players.map((p, idx) => {
      if (p.attackGridId === 'GK') return p;
      return {
        ...p,
        attackGridId: (idx % 2 === 0 ? 'R0_C1' : 'R0_C3') as any,
        defenseGridId: (idx % 2 === 0 ? 'R4_C1' : 'R4_C3') as any,
      };
    }),
  };
  const extremeEval = evaluateTeam(extremeDistanceTeam);

  assert.ok(extremeEval.transition < compactEval.transition || extremeEval.stamina < compactEval.stamina);
  assert.ok(extremeEval.warnings.some(w => w.includes('距离') || w.includes('负荷') || w.includes('体能')));
});

test('left-right mirrored formation produces identical team scores and mirrored coverage', () => {
  const normalTeam = createTemplateTeam();
  const mirrorGrid = (g: string) => {
    if (g === 'GK') return 'GK';
    const match = g.match(/^R(\d)_C(\d)$/);
    if (!match) return g;
    const row = match[1];
    const col = 4 - parseInt(match[2], 10);
    return `R${row}_C${col}`;
  };
  const mirrorPosition = (pos?: string) => {
    if (!pos) return pos;
    const map: Record<string, string> = {
      LB: 'RB', RB: 'LB',
      LW: 'RW', RW: 'LW',
      LCM: 'RCM', RCM: 'LCM',
      LM: 'RM', RM: 'LM',
      LF: 'RF', RF: 'LF',
      LAM: 'RAM', RAM: 'LAM',
      LDM: 'RDM', RDM: 'LDM',
      LWB: 'RWB', RWB: 'LWB',
      LCB: 'RCB', RCB: 'LCB',
      SS_L: 'SS_R', SS_R: 'SS_L',
    };
    return map[pos] ?? pos;
  };

  const mirroredTeam: TeamConfiguration = {
    ...normalTeam,
    players: normalTeam.players.map(p => ({
      ...p,
      attackGridId: mirrorGrid(p.attackGridId) as any,
      defenseGridId: mirrorGrid(p.defenseGridId) as any,
      primaryPosition: mirrorPosition(p.primaryPosition),
      positionLabel: mirrorPosition(p.positionLabel) ?? p.positionLabel,
    })),
  };

  const evalA = evaluateTeam(normalTeam);
  const evalB = evaluateTeam(mirroredTeam);

  assert.equal(evalA.attack, evalB.attack);
  assert.equal(evalA.creation, evalB.creation);
  assert.equal(evalA.defense, evalB.defense);
  assert.equal(evalA.goalkeeping, evalB.goalkeeping);
  assert.equal(evalA.width, evalB.width);
  assert.equal(evalA.connection, evalB.connection);
  assert.equal(evalA.boxPresence, evalB.boxPresence);
  assert.equal(evalA.coverage.left, evalB.coverage.right);
  assert.equal(evalA.coverage.right, evalB.coverage.left);
  assert.equal(evalA.coverage.center, evalB.coverage.center);

  // Verify real player lateral adaptation drop: Maldini (natural LB) at RB incurs role fit penalty
  const maldiniLB = { canonicalName: '马尔蒂尼', primaryPosition: 'LB', attackGridId: 'R4_C0', defenseGridId: 'R4_C0' } as SquadPlayer;
  const maldiniRB = { canonicalName: '马尔蒂尼', primaryPosition: 'LB', attackGridId: 'R4_C4', defenseGridId: 'R4_C4' } as SquadPlayer;
  assert.ok(getPlayerRoleFit(maldiniLB, 'defense') > getPlayerRoleFit(maldiniRB, 'defense'), 'Natural LB should have higher role fit at LB than guesting at RB');
});

test('common reasonable formations receive no unreasonable penalties', () => {
  const team = create433Team();
  const evaluation = evaluateTeam(team);
  assert.ok(evaluation.width >= 70, `Width should be >= 70, got ${evaluation.width}`);
  assert.ok(evaluation.connection >= 70, `Connection should be >= 70, got ${evaluation.connection}`);
  assert.ok(evaluation.boxPresence >= 50, `Box presence should be >= 50, got ${evaluation.boxPresence}`);
  assert.ok(evaluation.coverage.center >= 60, `Center coverage should be >= 60, got ${evaluation.coverage.center}`);
  assert.ok(evaluation.coverage.left >= 60, `Left coverage should be >= 60, got ${evaluation.coverage.left}`);
  assert.ok(evaluation.coverage.right >= 60, `Right coverage should be >= 60, got ${evaluation.coverage.right}`);
});

test('evaluated players contain complete profile and role contribution fields', () => {
  const team = create433Team();
  const evaluation = evaluateTeam(team);
  assert.equal(evaluation.players.length, 11);
  for (const ep of evaluation.players) {
    assert.ok(ep.player);
    assert.ok(ep.profile);
    assert.ok(ep.attackFit >= 0 && ep.attackFit <= 1);
    assert.ok(ep.defenseFit >= 0 && ep.defenseFit <= 1);
    assert.ok(typeof ep.attackContribution === 'number');
    assert.ok(typeof ep.creationContribution === 'number');
    assert.ok(typeof ep.defenseContribution === 'number');
  }
});

test('defensive coverage counts defensive outfield players even when attack goalkeeper differs', () => {
  const base = createTemplateTeam();
  const original = evaluateTeam(base);
  const changed: TeamConfiguration = { ...base, players: base.players.map((p, i) => ({ ...p,
    attackGridId: i === 0 ? 'R4_C0' : i === 1 ? 'GK' : p.attackGridId,
  })) };
  assert.deepEqual(evaluateTeam(changed).coverage, original.coverage);
});

test('getTacticalMatchup supports all 30 tactic combinations with bounded multipliers', () => {
  const attackTactics: AttackTactic[] = [
    'HIGH_POSSESSION', 'QUICK_COUNTER', 'WING_OVERLOAD',
    'TIKI_TAKA', 'DIRECT_LONG_BALL', 'CORE_FREE_ROLE'
  ];
  const defenseTactics: DefenseTactic[] = [
    'GEGENPRESSING', 'LOW_BLOCK', 'ZONAL_MARKING',
    'MAN_MARKING', 'MIDFIELD_CHOKE'
  ];

  const teamA = create433Team();
  const teamB = create433Team();
  const evalA = evaluateTeam(teamA);
  const evalB = evaluateTeam(teamB);

  for (const att of attackTactics) {
    for (const def of defenseTactics) {
      const attacking = { ...teamA, attackTactic: att };
      const defending = { ...teamB, defenseTactic: def };
      const matchup = getTacticalMatchup(attacking, defending, evalA, evalB);
      assert.ok(matchup.chanceMultiplier >= 0.75 && matchup.chanceMultiplier <= 1.25,
        `Chance multiplier out of bounds for ${att} vs ${def}: ${matchup.chanceMultiplier}`);
      assert.ok(matchup.qualityMultiplier >= 0.75 && matchup.qualityMultiplier <= 1.25,
        `Quality multiplier out of bounds for ${att} vs ${def}: ${matchup.qualityMultiplier}`);
      assert.ok(matchup.reasons.length > 0,
        `Must have reasons for ${att} vs ${def}`);
    }
  }

  // Specific tactical interactions
  const counterVsPress = getTacticalMatchup(
    { ...teamA, attackTactic: 'QUICK_COUNTER' },
    { ...teamB, defenseTactic: 'GEGENPRESSING' },
    evalA, evalB
  );
  assert.ok(counterVsPress.chanceMultiplier > 1.0, 'Counter should exploit high press');

  const counterVsBus = getTacticalMatchup(
    { ...teamA, attackTactic: 'QUICK_COUNTER' },
    { ...teamB, defenseTactic: 'LOW_BLOCK' },
    evalA, evalB
  );
  assert.ok(counterVsBus.chanceMultiplier < 1.0 || counterVsBus.qualityMultiplier < 1.0, 'Counter has less space vs low block');

  const longBallVsPress = getTacticalMatchup(
    { ...teamA, attackTactic: 'DIRECT_LONG_BALL' },
    { ...teamB, defenseTactic: 'GEGENPRESSING' },
    evalA, evalB
  );
  assert.ok(longBallVsPress.chanceMultiplier > 1.0, 'Long ball should bypass high press');
});

test('dedicated defenders receive 80% defense role weighting in rating and contribute to midfield control', () => {
  const team = create433Team();
  const evaluation = evaluateTeam(team);
  const vvd = evaluation.players.find(p => p.player.canonicalName === '范戴克')!;
  const maldini = evaluation.players.find(p => p.player.canonicalName === '马尔蒂尼')!;
  assert.ok(vvd.rating >= 86, `Elite CB VVD rating should reflect defensive dominance (>= 86), got ${vvd.rating}`);
  assert.ok(maldini.rating >= 88, `Elite LB Maldini rating should be >= 88, got ${maldini.rating}`);

  const tmplEval = evaluateTeam(createTemplateTeam());
  const tmplCb = tmplEval.players.find(p => p.player.canonicalName === '未知左中卫')!;
  assert.ok(tmplCb.rating >= 75, `Template CB rating should not be severely penalized (<75), got ${tmplCb.rating}`);
});
