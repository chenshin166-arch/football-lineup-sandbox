import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createServer } from 'node:http';
import { PITCH_GRID_MAP, evaluatePositionProficiency } from '../shared/types.js';
import {
  describeAssistedShot,
  generateBuiltinStage2Narrative,
  normalizeStage1Result,
  normalizeStage2Narrative,
  parseJsonFromLlm,
  stage1ResultSchema,
} from '../server/services/llmSimulator.js';

const TEST_PORT = 3199;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;

async function api(path: string, init?: RequestInit) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

async function waitForServer(maxWaitMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const { status, body } = await api('/api/health');
      if (status === 200 && body.status === 'ok') return;
    } catch {
      // wait
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server did not become healthy in time');
}

async function readInitialSse(view: 'stage' | 'admin') {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(`${BASE_URL}/api/events?view=${view}`, { signal: controller.signal });
    assert.equal(response.status, 200);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (!buffer.includes('\n\n')) {
      const next = await reader.read();
      assert.equal(next.done, false, 'SSE must send its initial state');
      buffer += decoder.decode(next.value, { stream: true });
    }
    await reader.cancel();
    const payload = buffer.split('\n').find(line => line.startsWith('data: '));
    assert.ok(payload);
    return JSON.parse(payload.slice(6));
  } finally {
    clearTimeout(timeout);
    controller.abort();
  }
}

async function runTests() {
  console.log('1. Resetting match state and setting superstar_limit = 2...');
  const neuerProfile = await api('/api/admin/player-profiles?name=' + encodeURIComponent('诺伊尔'));
  assert.equal(neuerProfile.status, 200);
  assert.equal(neuerProfile.body.profile.source, 'CURATED');
  const override = { primaryPosition: 'GK', secondaryPositions: [], abilities: { ...neuerProfile.body.profile.abilities, goalkeeping: 91 } };
  assert.equal((await api('/api/admin/player-profiles', { method: 'PUT', body: JSON.stringify({ playerName: '诺伊尔', profile: override }) })).status, 200);
  const invalidOverride = await api('/api/admin/player-profiles', { method: 'PUT', body: JSON.stringify({ playerName: '诺伊尔', profile: { ...override, abilities: { ...override.abilities, goalkeeping: 1000 } } }) });
  assert.equal(invalidOverride.status, 400);
  assert.equal((await api('/api/admin/player-profiles?name=' + encodeURIComponent('诺伊尔'))).body.profile.abilities.goalkeeping, 91);
  assert.equal((await api('/api/admin/player-profiles', { method: 'PUT', body: JSON.stringify({ playerName: '诺伊尔', profile: null }) })).status, 200);
  assert.equal((await api('/api/admin/player-profiles?name=' + encodeURIComponent('诺伊尔'))).body.profile.source, 'CURATED');
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  await api('/api/admin/superstars', {
    method: 'POST',
    body: JSON.stringify({ superstarLimit: 2 }),
  });
  const initialSupers = await api('/api/admin/superstars');
  assert.equal(initialSupers.status, 200);
  assert.equal(initialSupers.body.superstars.length, 8);

  console.log('1.1. Testing category draw & 10 candidate players linked generation with idempotency...');
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  const drawFirst = await api('/api/draw-tag', {
    method: 'POST',
    body: JSON.stringify({ team: 'challenger', isReroll: false }),
  });
  assert.equal(drawFirst.status, 200);
  const stateFirst = drawFirst.body.state ?? (await api('/api/state')).body;
  assert.ok(stateFirst.activeDraftSession, 'activeDraftSession must not be null');
  const expectedFirstLen = stateFirst.activeDraftSession.category.name === '超级球星' ? 1 : 10;
  assert.equal(stateFirst.activeDraftSession.candidates.length, expectedFirstLen, `candidates.length must equal ${expectedFirstLen}`);
  assert.equal(stateFirst.rerollQuotas.challenger.categoryRerollsLeft, 10);
  assert.equal(stateFirst.rerollQuotas.challenger.playerRerollsLeft, 10);

  const initialCatId = stateFirst.activeDraftSession.category.id;
  const initialCandidateIds = stateFirst.activeDraftSession.candidates.map((c: any) => c.id);

  const drawIdempotent = await api('/api/draw-tag', {
    method: 'POST',
    body: JSON.stringify({ team: 'challenger', isReroll: false }),
  });
  assert.equal(drawIdempotent.status, 200);
  const stateIdempotent = drawIdempotent.body.state ?? (await api('/api/state')).body;
  assert.ok(stateIdempotent.activeDraftSession);
  assert.equal(stateIdempotent.activeDraftSession.category.id, initialCatId);
  assert.deepEqual(
    stateIdempotent.activeDraftSession.candidates.map((c: any) => c.id),
    initialCandidateIds
  );
  assert.equal(stateIdempotent.rerollQuotas.challenger.categoryRerollsLeft, 10);
  assert.equal(stateIdempotent.rerollQuotas.challenger.playerRerollsLeft, 10);

  console.log('1.2. Testing challenger zero-champion-player mutual exclusion across 30 rerolls (300 candidates)...');
  await api('/api/admin/fill-demo-squads', { method: 'POST', body: '{}' });
  await api('/api/match/team-layout', {
    method: 'PUT',
    body: JSON.stringify({ side: 'CHALLENGER', players: [] }),
  });

  const stateWithChamp11 = (await api('/api/state')).body;
  assert.equal(stateWithChamp11.championTeam.players.length, 11, 'Champion squad should have 11 players');
  const championPlayerIds = new Set<number>(
    stateWithChamp11.championTeam.players
      .map((p: any) => p.playerId)
      .filter((id: any) => typeof id === 'number')
  );
  const championNames = new Set<string>(
    stateWithChamp11.championTeam.players.map((p: any) => String(p.canonicalName).trim().toLowerCase())
  );
  assert.ok(championPlayerIds.size > 0, 'Champion should have valid player IDs');

  await api('/api/draw-tag', {
    method: 'POST',
    body: JSON.stringify({ team: 'challenger', isReroll: false }),
  });

  const challengerCandidateIds: number[] = [];
  const challengerStandardNames: string[] = [];

  for (let i = 0; i < 15; i++) {
    const catRes = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: true }),
    });
    assert.equal(catRes.status, 200);
    const catState = catRes.body.state ?? (await api('/api/state')).body;
    assert.ok(catState.activeDraftSession);
    const isSuperCat = catState.activeDraftSession.category.name === '超级球星';
    assert.equal(catState.activeDraftSession.candidates.length, isSuperCat ? 1 : 10);
    for (const c of catState.activeDraftSession.candidates) {
      challengerCandidateIds.push(c.id);
      challengerStandardNames.push(String(c.standardName).trim().toLowerCase());
    }

    const plrRes = await api('/api/match/reroll-players', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger' }),
    });
    if (isSuperCat) {
      assert.equal(plrRes.status, 400);
      assert.equal(plrRes.body.error, 'SUPERSTAR_NO_PLAYER_REROLL');
    } else {
      assert.equal(plrRes.status, 200);
      const plrState = plrRes.body.state ?? (await api('/api/state')).body;
      assert.ok(plrState.activeDraftSession);
      assert.equal(plrState.activeDraftSession.candidates.length, 10);
      for (const c of plrState.activeDraftSession.candidates) {
        challengerCandidateIds.push(c.id);
        challengerStandardNames.push(String(c.standardName).trim().toLowerCase());
      }
    }
  }

  assert.ok(challengerCandidateIds.length >= 150, 'Total evaluated candidate count should be at least 150');
  const idOverlap = challengerCandidateIds.filter((id) => championPlayerIds.has(id));
  const nameOverlap = challengerStandardNames.filter((name) => championNames.has(name));
  assert.equal(idOverlap.length, 0, `Challenger candidates must not overlap with champion IDs: ${idOverlap.join(',')}`);
  assert.equal(nameOverlap.length, 0, `Challenger candidates must not overlap with champion names: ${nameOverlap.join(',')}`);

  console.log('1.2.1. Rejecting conflicting team identities and stale draft sessions without changing squads...');
  if ((await api('/api/state')).body.activeDraftSession?.category?.name === '超级球星') {
    await api('/api/draw-tag', { method: 'POST', body: JSON.stringify({ team: 'challenger', isReroll: true }) });
  }
  const beforeInvalidPick = (await api('/api/state')).body;
  const isolationCandidate = beforeInvalidPick.activeDraftSession.candidates.find((c: any) => !c.isSuperstar);
  assert.ok(isolationCandidate);
  const conflictingPick = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ team: 'challenger', side: 'CHAMPION', slotIndex: 0, playerId: isolationCandidate.id }),
  });
  assert.equal(conflictingPick.status, 400);
  assert.equal(conflictingPick.body.error, 'INVALID_INPUT');
  const stalePick = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ team: 'champion', side: 'CHAMPION', slotIndex: 0, playerId: isolationCandidate.id }),
  });
  assert.equal(stalePick.status, 409);
  assert.equal(stalePick.body.error, 'DRAFT_SESSION_MISMATCH');
  const nonCandidatePick = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ team: 'challenger', side: 'CHALLENGER', slotIndex: 0,
      playerId: beforeInvalidPick.championTeam.players[0].playerId }),
  });
  assert.equal(nonCandidatePick.status, 409);
  assert.equal(nonCandidatePick.body.error, 'DRAFT_SESSION_MISMATCH');
  const afterInvalidPick = (await api('/api/state')).body;
  assert.deepEqual(afterInvalidPick, beforeInvalidPick, 'Rejected picks must preserve both teams, quotas and draft session');
  const isolatedPick = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ team: 'challenger', side: 'CHALLENGER', slotIndex: 0, playerId: isolationCandidate.id }),
  });
  assert.equal(isolatedPick.status, 200);
  assert.deepEqual(isolatedPick.body.state.championTeam, beforeInvalidPick.championTeam, 'Challenger candidate picks must never modify the champion squad');
  assert.equal(isolatedPick.body.state.challengerTeam.players[0].playerId, isolationCandidate.id);
  const replayPick = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ team: 'challenger', side: 'CHALLENGER', slotIndex: 0, playerId: isolationCandidate.id }),
  });
  assert.equal(replayPick.status, 409);
  assert.deepEqual((await api('/api/state')).body, isolatedPick.body.state, 'A consumed session must not allow another assignment');

  const oppositeSession = await api('/api/draw-tag', {
    method: 'POST', body: JSON.stringify({ team: 'challenger', isRedeemSwap: true }),
  });
  assert.equal(oppositeSession.status, 200);
  const championPlayer = beforeInvalidPick.championTeam.players[0];
  const manualChampion = await api('/api/match/assign-player', {
    method: 'POST', body: JSON.stringify({ side: 'CHAMPION', slotIndex: championPlayer.slotIndex, playerId: championPlayer.playerId }),
  });
  assert.equal(manualChampion.status, 200, 'Manual champion assignment must not inherit the challenger redeem session');
  assert.equal(manualChampion.body.state.championRedeemDraws, beforeInvalidPick.championRedeemDraws);
  const catalogChampion = (await api('/api/players/search?q=' + encodeURIComponent(championPlayer.canonicalName))).body.players
    .find((p: any) => p.id === championPlayer.playerId);
  assert.equal(manualChampion.body.player.drawnTag, catalogChampion.hintTags[0] || '', 'Manual assignment must not inherit the opposite category');

  console.log('1.3. Testing 10 free rerolls and negative quota decrement down to -2 and -1, then assign candidate...');
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });

  const initDraw = await api('/api/draw-tag', {
    method: 'POST',
    body: JSON.stringify({ team: 'challenger', isReroll: false }),
  });
  assert.equal(initDraw.status, 200);
  const initState = initDraw.body.state ?? (await api('/api/state')).body;
  assert.equal(initState.rerollQuotas.challenger.categoryRerollsLeft, 10);
  assert.equal(initState.rerollQuotas.challenger.playerRerollsLeft, 10);

  const expectedCatQuotas = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1, -2];
  for (const expectedQuota of expectedCatQuotas) {
    const res = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: true }),
    });
    assert.equal(res.status, 200);
    const st = res.body.state ?? (await api('/api/state')).body;
    assert.equal(
      st.rerollQuotas.challenger.categoryRerollsLeft,
      expectedQuota,
      `Expected challenger categoryRerollsLeft to be ${expectedQuota}`
    );
  }
  const afterCatState = (await api('/api/state')).body;
  assert.equal(afterCatState.rerollQuotas.challenger.categoryRerollsLeft, -2);
  if (afterCatState.activeDraftSession?.category?.name === '超级球星') {
    const extraCat = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: true }),
    });
    assert.equal(extraCat.status, 200);
    assert.equal(extraCat.body.state.rerollQuotas.challenger.categoryRerollsLeft, -3);
  }

  const expectedPlrQuotas = [9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1];
  for (const expectedQuota of expectedPlrQuotas) {
    const res = await api('/api/match/reroll-players', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger' }),
    });
    assert.equal(res.status, 200);
    const st = res.body.state ?? (await api('/api/state')).body;
    assert.equal(
      st.rerollQuotas.challenger.playerRerollsLeft,
      expectedQuota,
      `Expected challenger playerRerollsLeft to be ${expectedQuota}`
    );
  }
  const afterPlrState = (await api('/api/state')).body;
  assert.equal(afterPlrState.rerollQuotas.challenger.playerRerollsLeft, -1);
  assert.ok(afterPlrState.activeDraftSession);
  assert.ok(afterPlrState.activeDraftSession.candidates.length >= 1);

  const candidateToPick = afterPlrState.activeDraftSession.candidates[0];
  const pickRes = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      team: 'challenger',
      side: 'CHALLENGER',
      slotIndex: 0,
      playerId: candidateToPick.id,
      playerName: candidateToPick.standardName,
      drawnTag: afterPlrState.activeDraftSession.category.name,
      attackGridId: 'R0_C2',
      defenseGridId: 'R1_C2',
    }),
  });
  assert.equal(pickRes.status, 200);
  const stateAfterPick = (await api('/api/state')).body;
  assert.equal(stateAfterPick.activeDraftSession, null, 'activeDraftSession should be null after player assign');
  const challengerHasPicked = stateAfterPick.challengerTeam.players.some(
    (p: any) => p.playerId === candidateToPick.id || p.canonicalName === candidateToPick.standardName
  );
  assert.ok(challengerHasPicked, 'Challenger team must contain the selected candidate player');

  console.log('1.4. Testing independent 超级球星 tag (unique candidate, no player reroll, equal probability, excluded from normal tags)...');
  const allTagsRes = await api('/api/admin/tags');
  assert.equal(allTagsRes.status, 200);
  const allTagsList = allTagsRes.body.tags as { id: number; name: string; description: string; weight: number; enabled: boolean }[];
  const superTagItem = allTagsList.find((t) => t.name === '超级球星');
  assert.ok(superTagItem, '超级球星 tag must exist in draw_tags');
  for (const requiredCat of ['意大利国家队', '葡萄牙国家队', '西班牙国家队', '非洲国家队', '亚洲国家队', '法甲球员', '荷甲球员', '葡超球员', '马竞球员', '意甲劲旅', '欧洲杯冠军', '东欧与巴尔干', '比利时/北欧']) {
    assert.ok(allTagsList.some((t) => t.name === requiredCat), `Expected new category ${requiredCat} to exist in draw_tags`);
  }

  // Disable 超级球星 temporarily and verify normal tags never return any superstar candidate
  await api(`/api/admin/tags/${superTagItem.id}`, {
    method: 'PUT',
    body: JSON.stringify({ enabled: false }),
  });
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  for (let i = 0; i < 8; i++) {
    const normDraw = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: i > 0 }),
    });
    assert.equal(normDraw.status, 200);
    assert.notEqual(normDraw.body.draftSession.category.name, '超级球星');
    assert.equal(normDraw.body.draftSession.candidates.length, 10);
    assert.equal(
      normDraw.body.draftSession.candidates.some((c: any) => c.isSuperstar),
      false,
      'Normal category candidates must never include superstars'
    );
  }

  // Enable ONLY 超级球星 tag to test unique superstar draw, player reroll block, and equal probability
  await api(`/api/admin/tags/${superTagItem.id}`, {
    method: 'PUT',
    body: JSON.stringify({ enabled: true }),
  });
  for (const t of allTagsList) {
    if (t.id !== superTagItem.id) {
      await api(`/api/admin/tags/${t.id}`, {
        method: 'PUT',
        body: JSON.stringify({ enabled: false }),
      });
    }
  }
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  const drawnSuperCounts = new Map<string, number>();
  for (let i = 0; i < 40; i++) {
    const supDraw = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: i > 0 }),
    });
    assert.equal(supDraw.status, 200);
    assert.equal(supDraw.body.draftSession.category.name, '超级球星');
    assert.equal(supDraw.body.draftSession.candidates.length, 1, '超级球星 tag must return exactly 1 unique candidate');
    const onlyCand = supDraw.body.draftSession.candidates[0];
    assert.equal(onlyCand.isSuperstar, true, 'Candidate under 超级球星 must be a superstar');
    drawnSuperCounts.set(onlyCand.standardName, (drawnSuperCounts.get(onlyCand.standardName) || 0) + 1);

    if (i === 0) {
      const blockedReroll = await api('/api/match/reroll-players', {
        method: 'POST',
        body: JSON.stringify({ team: 'challenger' }),
      });
      assert.equal(blockedReroll.status, 400);
      assert.equal(blockedReroll.body.error, 'SUPERSTAR_NO_PLAYER_REROLL');
      const stAfterBlocked = (await api('/api/state')).body;
      assert.equal(stAfterBlocked.rerollQuotas.challenger.playerRerollsLeft, 10, 'Blocked superstar player reroll must not deduct quota');
    }
  }
  assert.ok(drawnSuperCounts.size >= 4, `Expected multiple distinct superstars across 40 uniform draws, got ${drawnSuperCounts.size}`);

  // Restore all tags to enabled
  for (const t of allTagsList) {
    await api(`/api/admin/tags/${t.id}`, {
      method: 'PUT',
      body: JSON.stringify({ enabled: true }),
    });
  }
  // Since challenger just drew 超级球星 before normal tags were restored, subsequent rerolls for challenger must never return 超级球星 again
  for (let i = 0; i < 15; i++) {
    const postSuperDraw = await api('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team: 'challenger', isReroll: true }),
    });
    assert.equal(postSuperDraw.status, 200);
    assert.notEqual(
      postSuperDraw.body.draftSession.category.name,
      '超级球星',
      'Once 超级球星 has been drawn by a team, it must not appear again for that team'
    );
  }
  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });

  console.log('2. Testing tag draw & ambiguous player detection (R9/CR7/R10)...');
  const drawRes = await api('/api/draw-tag', { method: 'POST', body: '{}' });
  assert.equal(drawRes.status, 200);
  assert.ok(drawRes.body.tag?.name);

  const ambigRes = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 9,
      playerName: '罗纳尔多',
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R0_C2',
      defenseGridId: 'R1_C2',
    }),
  });
  assert.equal(ambigRes.status, 409);
  assert.equal(ambigRes.body.error, 'AMBIGUOUS_PLAYER');
  assert.ok(ambigRes.body.candidates.length >= 2);

  console.log('3. Testing alias penetration & duplicate player hard block...');
  const r9 = ambigRes.body.candidates.find((c: { canonicalName: string }) => c.canonicalName === '罗纳尔多');
  assert.ok(r9);
  const assignR9 = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 9,
      playerName: '罗纳尔多',
      playerId: r9.id,
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R0_C2',
      defenseGridId: 'R1_C2',
    }),
  });
  assert.equal(assignR9.status, 200);

  const dupChallenger = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHALLENGER',
      slotIndex: 9,
      playerName: '外星人',
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R0_C2',
      defenseGridId: 'R1_C2',
    }),
  });
  assert.equal(dupChallenger.status, 400);
  assert.equal(dupChallenger.body.error, 'DUPLICATE_WITH_CHAMPION');
  assert.match(dupChallenger.body.message, /禁选提示：【罗纳尔多】已在擂主阵容中/);

  console.log('4. Testing superstar limit hard block...');
  const assignMessi = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 10,
      playerName: '球王梅西',
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R0_C4',
      defenseGridId: 'R2_C4',
    }),
  });
  assert.equal(assignMessi.status, 200);

  const assignPele = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 7,
      playerName: '球王贝利',
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R1_C1',
      defenseGridId: 'R2_C1',
    }),
  });
  assert.equal(assignPele.status, 200);

  const overSuperstar = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 8,
      playerName: '齐祖',
      drawnTag: drawRes.body.tag.name,
      attackGridId: 'R2_C2',
      defenseGridId: 'R2_C2',
    }),
  });
  assert.equal(overSuperstar.status, 400);
  assert.equal(overSuperstar.body.error, 'SUPERSTAR_LIMIT_EXCEEDED');
  assert.match(overSuperstar.body.message, /超巨超限：【齐达内】属于超级巨星/);

  console.log('4.1. Testing public start validations on incomplete squad and invalid input...');
  const incompleteStart = await api('/api/simulate/start', { method: 'POST', body: '{}' });
  assert.equal(incompleteStart.status, 400);
  assert.equal(incompleteStart.body.error, 'INCOMPLETE_SQUAD');
  const invalidInputStart = await api('/api/simulate/start', { method: 'POST', body: '{"seed":12345}' });
  assert.equal(invalidInputStart.status, 400);
  assert.equal(invalidInputStart.body.error, 'INVALID_INPUT');

  console.log('5. Testing 25+1 attack/defense independent grid persistence & tactics...');
  const fillRes = await api('/api/admin/fill-demo-squads', { method: 'POST', body: '{}' });
  assert.equal(fillRes.status, 200);

  const stateBeforeLayout = (await api('/api/state')).body;
  const champPlayers = stateBeforeLayout.championTeam.players.map((p: any, idx: number) =>
    idx === 10 ? { ...p, attackGridId: 'R0_C4', defenseGridId: 'R2_C4', positionLabel: 'RW' } : p
  );
  const layoutRes = await api('/api/match/team-layout', {
    method: 'PUT',
    body: JSON.stringify({
      side: 'CHAMPION',
      attackTactic: 'TIKI_TAKA',
      defenseTactic: 'GEGENPRESSING',
      players: champPlayers,
    }),
  });
  assert.equal(layoutRes.status, 200);

  const stateAfterLayout = (await api('/api/state')).body;
  const slot10 = stateAfterLayout.championTeam.players.find((p: any) => p.slotIndex === 10);
  assert.equal(slot10.attackGridId, 'R0_C4');
  assert.equal(slot10.defenseGridId, 'R2_C4');
  assert.equal(stateAfterLayout.championTeam.attackTactic, 'TIKI_TAKA');
  assert.equal(stateAfterLayout.championTeam.defenseTactic, 'GEGENPRESSING');

  console.log('6. Testing dynamic superstar limit lowering block before Stage 1...');
  await api('/api/admin/superstars', {
    method: 'POST',
    body: JSON.stringify({ superstarLimit: 1 }),
  });
  const blockedStage1 = await api('/api/simulate/stage1', { method: 'POST', body: '{}' });
  assert.equal(blockedStage1.status, 400);
  assert.equal(blockedStage1.body.error, 'SUPERSTAR_LIMIT_EXCEEDED');

  await api('/api/admin/superstars', {
    method: 'POST',
    body: JSON.stringify({ superstarLimit: 2 }),
  });

  console.log('6.1. Testing public start non-spoiler response, idempotency and phase guards...');
  const publicStart = await api('/api/simulate/start', { method: 'POST', body: '{}' });
  assert.equal(publicStart.status, 200);
  assert.equal(publicStart.body.status, 'STAGE2_PLAYING');
  assert.equal('stage1Result' in publicStart.body, false, 'Public start must never expose stage1Result');
  assert.equal(publicStart.body.finalReport, null, 'Public start finalReport must be null during playback');
  assert.equal(JSON.stringify(publicStart.body).includes('expectedGoals'), false, 'Public start must not leak engine diagnostics');
  assert.equal(JSON.stringify(publicStart.body).includes('playerStats'), false, 'Public start must not leak unplayed player stats');
  assert.ok(publicStart.body.stage2Narrative, 'Public start must provide stage2Narrative for playback');
  const playbackEvents = [
    ...publicStart.body.stage2Narrative.firstHalfEvents,
    ...publicStart.body.stage2Narrative.secondHalfEvents,
  ];
  assert.ok(playbackEvents.some((e: any) => e.actionSteps?.some((s: any) => s.actionType === 'PITCH_CONFLICT')), 'Playback events must contain PITCH_CONFLICT');
  assert.ok(playbackEvents.some((e: any) => e.actionSteps?.some((s: any) => s.actionType === 'TACKLE_INJURY')), 'Playback events must contain TACKLE_INJURY');

  const dupPublicStart = await api('/api/simulate/start', { method: 'POST', body: '{}' });
  assert.equal(dupPublicStart.status, 409);
  assert.equal(dupPublicStart.body.error, 'MATCH_ALREADY_PLAYING');

  const layoutWhilePlaying = await api('/api/match/team-layout', {
    method: 'PUT',
    body: JSON.stringify({ side: 'CHAMPION', attackTactic: 'QUICK_COUNTER' }),
  });
  assert.equal(layoutWhilePlaying.status, 409);
  assert.equal(layoutWhilePlaying.body.error, 'MATCH_IN_PLAYBACK');

  const prematureSettle = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(prematureSettle.status, 409);
  assert.equal(prematureSettle.body.error, 'MATCH_NOT_FINISHED');

  const finishPublicPlayback = await api('/api/match/finish-playback', { method: 'POST', body: '{}' });
  assert.equal(finishPublicPlayback.status, 200);
  assert.equal(finishPublicPlayback.body.success, true);
  assert.equal(finishPublicPlayback.body.state.status, 'FINISHED');
  assert.ok(finishPublicPlayback.body.state.finalReport);
  const publicStatistics = finishPublicPlayback.body.state.finalReport.statistics;
  assert.ok(publicStatistics, 'Finished matches expose aggregate technical statistics');
  const finishedSim = (await api('/api/state?view=admin')).body.stage1Result.simulation;
  const finishedLedger = finishedSim.shots;
  const finishedDuels = finishedSim.duels ?? [];
  const finishedPossessions = finishedSim.possessions ?? [];
  assert.ok(finishedDuels.some((d: any) => d.actionType === 'PITCH_CONFLICT'), 'Simulation duels must contain PITCH_CONFLICT');
  assert.ok(finishedDuels.some((d: any) => d.actionType === 'TACKLE_INJURY'), 'Simulation duels must contain TACKLE_INJURY');
  const aggregatePeriod = (shots: any[], duels: any[], possessions: any[] = []) => {
    const allSteps = [
      ...shots.flatMap((s: any) => s.actionSteps ?? []),
      ...duels.flatMap((d: any) => d.actionSteps ?? []),
    ];
    const sideStats = (side: string) => {
      const ownShots = shots.filter(s => s.side === side);
      const sideLower = side.toLowerCase();
      let successfulDribbles = 0;
      let slidingTacklesAndInterceptions = 0;
      let oneTouchPassChains = 0;
      for (const step of allSteps) {
        const isActor = step.actorSide === sideLower;
        if (isActor) {
          if ((step.actionType === 'CHAIN_DRIBBLE' || step.actionType === 'ANKLE_BREAKER') && step.outcome === 'SUCCESS') {
            successfulDribbles++;
          }
          if (step.actionType === 'ONE_TOUCH_COMBO' && step.outcome === 'SUCCESS') {
            oneTouchPassChains++;
          }
        }
        if (step.actionType === 'SLIDING_TACKLE' || step.actionType === 'INTERCEPTION') {
          if (step.outcome === 'STOPPED_CLEAN' || step.outcome === 'STOPPED_CORNER' || step.outcome === 'COUNTER_TRIGGERED') {
            if (!isActor) slidingTacklesAndInterceptions++;
          } else if (step.outcome === 'SUCCESS') {
            if (isActor) slidingTacklesAndInterceptions++;
          }
        }
      }
      return {
        goals: ownShots.filter(s => s.outcome === 'GOAL').length,
        shots: ownShots.length,
        shotsOnTarget: ownShots.filter(s => s.outcome === 'GOAL' || s.outcome === 'SAVE').length,
        shotsOffTarget: ownShots.filter(s => s.outcome === 'MISS').length,
        blockedShots: ownShots.filter(s => s.outcome === 'BLOCK').length,
        saves: shots.filter(s => s.side !== side && s.outcome === 'SAVE').length,
        expectedGoals: Math.round((ownShots.reduce((sum, shot) => sum + shot.xg, 0) + Number.EPSILON) * 100) / 100,
        successfulDribbles,
        slidingTacklesAndInterceptions,
        oneTouchPassChains,
      };
    };
    const period: any = { champion: sideStats('CHAMPION'), challenger: sideStats('CHALLENGER') };
    let champAttacks = 0;
    let challAttacks = 0;
    for (const block of possessions) {
      champAttacks += block.champion;
      challAttacks += block.challenger;
    }
    const total = champAttacks + challAttacks;
    if (total > 0) {
      const champPossession = Math.round((100 * champAttacks) / total);
      period.champion.attacks = champAttacks;
      period.champion.possession = champPossession;
      period.challenger.attacks = challAttacks;
      period.challenger.possession = 100 - champPossession;
    }
    return period;
  };
  assert.deepEqual(publicStatistics.fullTime, aggregatePeriod(finishedLedger, finishedDuels, finishedPossessions));
  assert.deepEqual(publicStatistics.firstHalf, aggregatePeriod(finishedLedger.filter((s: any) => s.phase === 'FIRST_HALF'), finishedDuels.filter((d: any) => d.phase === 'FIRST_HALF'), finishedPossessions.filter((p: any) => p.phase === 'FIRST_HALF')));
  assert.deepEqual(publicStatistics.secondHalf, aggregatePeriod(finishedLedger.filter((s: any) => s.phase === 'SECOND_HALF'), finishedDuels.filter((d: any) => d.phase === 'SECOND_HALF'), finishedPossessions.filter((p: any) => p.phase === 'SECOND_HALF')));
  assert.equal('simulation' in finishPublicPlayback.body.state.finalReport, false);
  assert.equal('seed' in publicStatistics, false);
  assert.equal('playerStats' in publicStatistics, false);
  const finishedSse = await readInitialSse('stage');
  assert.deepEqual(finishedSse.finalReport.statistics, publicStatistics);

  const idempotentFinish = await api('/api/match/finish-playback', { method: 'POST', body: '{}' });
  assert.equal(idempotentFinish.status, 200);
  assert.equal(idempotentFinish.body.success, true);

  const startWhileFinished = await api('/api/simulate/start', { method: 'POST', body: '{}' });
  assert.equal(startWhileFinished.status, 409);
  assert.equal(startWhileFinished.body.error, 'MATCH_ALREADY_FINISHED');

  const publicSettle = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(publicSettle.status, 200);
  assert.equal(publicSettle.body.success, true);
  assert.equal(publicSettle.body.state.status, 'DRAFTING');
  assert.equal(publicSettle.body.state.challengerTeam.players.length, 0);

  const doubleSettle = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(doubleSettle.status, 409);
  assert.equal(doubleSettle.body.error, 'MATCH_NOT_FINISHED');

  const historyAfterPublic = await api('/api/match/history');
  assert.equal(historyAfterPublic.status, 200);
  assert.ok(historyAfterPublic.body.history.length >= 1);
  assert.deepEqual(historyAfterPublic.body.history[0].statistics, publicStatistics, 'Archived statistics must match the finished report');

  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  await api('/api/admin/fill-demo-squads', { method: 'POST', body: '{}' });

  console.log('7. Testing Stage 1 simulation & strict Stage/Admin view isolation...');
  const s1Res = await api('/api/simulate/stage1', { method: 'POST', body: '{"seed":271828}' });
  assert.equal(s1Res.status, 200);
  assert.equal(s1Res.body.stage1Result.playerFeedbacks.length, 22);
  assert.ok(s1Res.body.stage1Result.simulation?.shots, 'Engine ledger must be persisted for new simulations');
  assert.equal((await api('/api/simulate/stage1', { method: 'POST', body: '{"seed":-1}' })).status, 400);
  await api('/api/admin/llm-config', { method: 'PUT', body: JSON.stringify({ baseUrl: 'http://127.0.0.1:1/v1', model: 'offline-test', apiKey: 'test-only-key' }) });
  const modelFallback = await api('/api/simulate/stage1', { method: 'POST', body: '{"seed":271828}' });
  assert.equal(modelFallback.status, 200);
  assert.deepEqual(modelFallback.body.stage1Result.regularTimeScore, s1Res.body.stage1Result.regularTimeScore);
  assert.deepEqual(modelFallback.body.stage1Result.simulation.shots, s1Res.body.stage1Result.simulation.shots, 'LLM failure must never reroll match facts');
  const mockLlm = createServer((_request, response) => {
    response.setHeader('Content-Type', 'application/json');
    response.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ indices: [0], regularTimeScore: { champion: 20, challenger: 0 }, mvpPlayerName: 'Injected player' }) } }] }));
  });
  await new Promise<void>(resolve => mockLlm.listen(0, '127.0.0.1', resolve));
  try {
    const address = mockLlm.address();
    assert.ok(address && typeof address !== 'string');
    await api('/api/admin/llm-config', { method: 'PUT', body: JSON.stringify({ baseUrl: `http://127.0.0.1:${address.port}/v1`, model: 'mock-analysis', apiKey: 'test-only-key' }) });
    const selectedAnalysis = await api('/api/simulate/stage1', { method: 'POST', body: '{"seed":271828}' });
    assert.equal(selectedAnalysis.status, 200);
    assert.equal(selectedAnalysis.body.stage1Result.simulation.analysisSource, 'LLM');
    assert.deepEqual(selectedAnalysis.body.stage1Result.simulation.shots, s1Res.body.stage1Result.simulation.shots);
    assert.equal(selectedAnalysis.body.stage1Result.mvpPlayerName, s1Res.body.stage1Result.mvpPlayerName);
    assert.deepEqual(selectedAnalysis.body.stage1Result.regularTimeScore, s1Res.body.stage1Result.regularTimeScore);
  } finally {
    mockLlm.closeAllConnections();
    await new Promise<void>(resolve => mockLlm.close(() => resolve()));
  }
  await api('/api/admin/llm-config', { method: 'PUT', body: JSON.stringify({ baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o', apiKey: '' }) });

  const publicStateS1 = (await api('/api/state')).body;
  const adminStateS1 = (await api('/api/state?view=admin')).body;
  assert.equal('stage1Result' in publicStateS1, false, 'Public state must never expose stage1Result');
  assert.equal(publicStateS1.finalReport, null, 'Public state must not expose finalReport before FINISHED');
  assert.equal(JSON.stringify(publicStateS1).includes('expectedGoals'), false, 'Admin diagnostics must never leak to stage');
  assert.equal(JSON.stringify(publicStateS1).includes('playerStats'), false, 'Unplayed player statistics must stay private');
  assert.equal(publicStateS1.status, 'STAGE2_PLAYING', 'Stage 1 completion must auto-enter STAGE2_PLAYING without manual confirmation');
  assert.ok(publicStateS1.stage2Narrative, 'Public state must immediately receive stage2Narrative for auto-playback');
  assert.ok(adminStateS1.stage1Result, 'Admin state must include stage1Result');
  assert.equal(adminStateS1.stage1Result.playerFeedbacks.length, 22);
  const [stageSse, adminSse] = await Promise.all([readInitialSse('stage'), readInitialSse('admin')]);
  assert.equal('stage1Result' in stageSse, false);
  assert.equal(stageSse.finalReport, null);
  assert.equal(JSON.stringify(stageSse).includes('expectedGoals'), false);
  assert.ok(adminSse.stage1Result.simulation.shots);

  console.log('8. Testing Stage 1 score adjustment & Stage 2 narrative reverse generation...');
  const editedS1 = {
    ...adminStateS1.stage1Result,
    regularTimeScore: { champion: 2, challenger: 2 },
    extraTimeScore: { champion: 3, challenger: 3 },
    penaltyScore: { champion: 5, challenger: 4 },
    winner: 'CHAMPION',
  };
  const putS1 = await api('/api/simulate/stage1', {
    method: 'PUT',
    body: JSON.stringify(editedS1),
  });
  assert.equal(putS1.status, 200);
  assert.equal(putS1.body.stage1Result.winner, 'CHAMPION');
  assert.equal(putS1.body.stage1Result.simulation.source, 'MANUAL');
  assert.equal(putS1.body.stage1Result.simulation.playerStats.reduce((sum: number, p: any) => sum + p.goals, 0), 6);
  const forgedStatistics = await api('/api/simulate/stage1', { method: 'PUT', body: JSON.stringify({
    ...putS1.body.stage1Result, mvpPlayerName: 'Injected player', playerFeedbacks: putS1.body.stage1Result.playerFeedbacks.map((p: any) => ({ ...p, rating: 10, keyStatsSummary: '99球' })),
  }) });
  assert.equal(forgedStatistics.status, 200);
  assert.equal(forgedStatistics.body.stage1Result.mvpPlayerName, putS1.body.stage1Result.mvpPlayerName);
  assert.deepEqual(forgedStatistics.body.stage1Result.simulation.playerStats, putS1.body.stage1Result.simulation.playerStats);
  assert.equal(forgedStatistics.body.stage1Result.playerFeedbacks.some((p: any) => p.keyStatsSummary === '99球'), false);
  const invalidScore = await api('/api/simulate/stage1', { method: 'PUT', body: JSON.stringify({
    ...editedS1, regularTimeScore: { champion: 1, challenger: 0 }, extraTimeScore: { champion: 2, challenger: 1 }, penaltyScore: undefined,
  }) });
  assert.equal(invalidScore.status, 400, 'Extra time after a regulation winner must be rejected');
  const impossiblePenalty = await api('/api/simulate/stage1', { method: 'PUT', body: JSON.stringify({
    ...editedS1, penaltyScore: { champion: 6, challenger: 0 },
  }) });
  assert.equal(impossiblePenalty.status, 400, 'A shootout cannot reach 6:0 before its decisive kick');

  const s2Res = await api('/api/simulate/stage2', { method: 'POST', body: '{}' });
  assert.equal(s2Res.status, 200);
  const narrative = s2Res.body.stage2Narrative;
  const allEvents = [
    ...narrative.firstHalfEvents,
    ...narrative.secondHalfEvents,
    ...(narrative.extraTimeEvents || []),
  ];
  assert.ok(allEvents.length >= 10, `Expected >= 10 events, got ${allEvents.length}`);
  const champGoals = allEvents.filter((e: any) => e.eventType === 'GOAL' && e.attackingSide === 'CHAMPION').length;
  const challGoals = allEvents.filter((e: any) => e.eventType === 'GOAL' && e.attackingSide === 'CHALLENGER').length;
  assert.equal(champGoals, 3);
  assert.equal(challGoals, 3);
  assert.ok((narrative.penaltyShootoutEvents || []).length >= 5);

  const pubPlaying = (await api('/api/state')).body;
  assert.equal(pubPlaying.status, 'STAGE2_PLAYING');
  assert.equal(pubPlaying.finalReport, null);
  assert.equal(JSON.stringify(pubPlaying).includes('expectedGoals'), false, 'Statistics stay hidden during playback');
  assert.equal(pubPlaying.stage2Narrative.fullTimeSummary, '');

  await api('/api/match/finish-playback', { method: 'POST', body: '{}' });
  const pubFinished = (await api('/api/state')).body;
  assert.equal(pubFinished.status, 'FINISHED');
  assert.ok(pubFinished.finalReport);
  assert.equal(pubFinished.finalReport.winner, 'CHAMPION');
  assert.equal(pubFinished.finalReport.statistics.source, 'MANUAL');
  assert.equal(pubFinished.finalReport.statistics.fullTime.champion.goals, 3, 'Shootout goals must not enter match statistics');
  assert.equal(pubFinished.finalReport.statistics.fullTime.challenger.goals, 3);
  assert.ok(pubFinished.finalReport.statistics.extraTime, 'Extra time has separate statistics');

  console.log('9. Testing Champion win settlement & redeem draw replacement deduction...');
  const settleChampWin = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(settleChampWin.status, 200);
  const afterChampWin = (await api('/api/state')).body;
  assert.equal(afterChampWin.championStreak, 1);
  assert.equal(afterChampWin.championRedeemDraws, 1);
  assert.equal(afterChampWin.challengerTeam.players.length, 0);
  assert.equal(afterChampWin.rerollQuotas.challenger.categoryRerollsLeft, 10);
  assert.equal(afterChampWin.rerollQuotas.challenger.playerRerollsLeft, 10);
  assert.equal(afterChampWin.activeDraftSession, null);

  const redeemReplace = await api('/api/match/assign-player', {
    method: 'POST',
    body: JSON.stringify({
      side: 'CHAMPION',
      slotIndex: 5,
      playerName: '罗伊·基恩',
      drawnTag: '英超BIG6',
      attackGridId: 'R3_C2',
      defenseGridId: 'R3_C2',
      isRedeem: true,
    }),
  });
  assert.equal(redeemReplace.status, 200);
  const afterRedeem = (await api('/api/state')).body;
  assert.equal(afterRedeem.championRedeemDraws, 0);
  assert.equal(afterRedeem.championTeam.players.find((p: any) => p.slotIndex === 5).canonicalName, '罗伊·基恩');

  console.log('10. Testing Challenger win settlement & full squad/tactics inheritance...');
  await api('/api/admin/fill-demo-squads', { method: 'POST', body: '{}' });
  await api('/api/match/team-layout', {
    method: 'PUT',
    body: JSON.stringify({
      side: 'CHALLENGER',
      managerName: '挑战者新王',
      attackTactic: 'WING_OVERLOAD',
      defenseTactic: 'MIDFIELD_CHOKE',
    }),
  });
  const s1Chall = await api('/api/simulate/stage1', { method: 'POST', body: '{}' });
  assert.equal(s1Chall.status, 200);
  await api('/api/simulate/stage1', {
    method: 'PUT',
    body: JSON.stringify({
      ...s1Chall.body.stage1Result,
      regularTimeScore: { champion: 1, challenger: 3 },
      extraTimeScore: undefined,
      penaltyScore: undefined,
      winner: 'CHALLENGER',
    }),
  });
  const prematureChallSettle = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(prematureChallSettle.status, 409);
  assert.equal(prematureChallSettle.body.error, 'MATCH_NOT_FINISHED');

  const finishChallRes = await api('/api/match/finish-playback', { method: 'POST', body: '{}' });
  assert.equal(finishChallRes.status, 200);
  assert.equal(finishChallRes.body.success, true);
  assert.equal(finishChallRes.body.state.status, 'FINISHED');

  const settleChallRes = await api('/api/match/settle', { method: 'POST', body: '{}' });
  assert.equal(settleChallRes.status, 200);
  assert.equal(settleChallRes.body.success, true);
  assert.equal(settleChallRes.body.state.status, 'DRAFTING');

  const afterChallWin = (await api('/api/state')).body;
  assert.equal(afterChallWin.championName, '挑战者新王');
  assert.equal(afterChallWin.championStreak, 1);
  assert.equal(afterChallWin.championRedeemDraws, 1);
  assert.equal(afterChallWin.championTeam.players.length, 11);
  assert.equal(afterChallWin.championTeam.attackTactic, 'WING_OVERLOAD');
  assert.equal(afterChallWin.championTeam.defenseTactic, 'MIDFIELD_CHOKE');
  assert.equal(afterChallWin.challengerTeam.players.length, 0);
  assert.equal(afterChallWin.rerollQuotas.challenger.categoryRerollsLeft, 10);
  assert.equal(afterChallWin.rerollQuotas.challenger.playerRerollsLeft, 10);
  assert.equal(afterChallWin.activeDraftSession, null);

  console.log('11. Testing CM/LCM/RCM positions, position proficiency, and match_history archive...');
  assert.equal(PITCH_GRID_MAP['R2_C1'].code, 'LCM');
  assert.equal(PITCH_GRID_MAP['R2_C1'].label, '左中前卫');
  assert.equal(PITCH_GRID_MAP['R2_C2'].code, 'CM');
  assert.equal(PITCH_GRID_MAP['R2_C2'].label, '中前卫');
  assert.equal(PITCH_GRID_MAP['R2_C3'].code, 'RCM');
  assert.equal(PITCH_GRID_MAP['R2_C3'].label, '右中前卫');
  assert.equal(PITCH_GRID_MAP['R1_C2'].code, 'CAM');
  assert.equal(evaluatePositionProficiency('CM', 'R2_C2').level, 'NATURAL');
  assert.equal(evaluatePositionProficiency('LCM', 'R2_C1').level, 'NATURAL');
  assert.equal(evaluatePositionProficiency('RCM', 'R2_C3').level, 'NATURAL');
  assert.equal(evaluatePositionProficiency('ST', 'GK').level, 'OUT_OF_POSITION');

  const historyRes = await api('/api/match/history');
  assert.equal(historyRes.status, 200);
  assert.ok(Array.isArray(historyRes.body.history), 'history must be an array');
  assert.ok(historyRes.body.history.length >= 2, 'At least 2 settled matches must be archived');
  const latestRecord = historyRes.body.history[0];
  assert.equal(latestRecord.challengerName, '挑战者新王');
  assert.equal(latestRecord.winner, 'CHALLENGER');
  assert.equal(latestRecord.playerFeedbacks.length, 22);

  for (const rec of historyRes.body.history.slice(0, 2)) {
    const delRes = await api(`/api/admin/history/${rec.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.body.success, true);
  }

  console.log('12. Testing LLM JSON normalization when side / keyStatsSummary are omitted...');
  await api('/api/admin/fill-demo-squads', { method: 'POST', body: '{}' });
  const demoState = (await api('/api/state?view=admin')).body;
  const partialLlmText = `\`\`\`json
{
  "regularTimeScore": { "champion": 2, "challenger": 1 },
  "extraTimeScore": null,
  "penaltyScore": null,
  "winner": "CHAMPION",
  "tacticalSummary": "战术推演测试",
  "mvpPlayerName": "${demoState.championTeam.players[0].canonicalName}",
  "playerFeedbacks": [
    ${[...demoState.championTeam.players, ...demoState.challengerTeam.players]
      .map((p: any) => JSON.stringify({ playerName: p.canonicalName, rating: "8.2", performanceNote: "表现稳定" }))
      .join(',\n    ')}
  ]
}
\`\`\`` ;
  const parsedLlm = parseJsonFromLlm(partialLlmText);
  const normalizedS1 = normalizeStage1Result(parsedLlm, demoState.championTeam, demoState.challengerTeam);
  const validatedS1 = stage1ResultSchema.parse(normalizedS1);
  assert.equal(validatedS1.playerFeedbacks.length, 22);
  assert.equal(validatedS1.playerFeedbacks.filter((p) => p.side === 'CHAMPION').length, 11);
  assert.equal(validatedS1.playerFeedbacks.filter((p) => p.side === 'CHALLENGER').length, 11);
  assert.ok(validatedS1.playerFeedbacks.every((p) => p.keyStatsSummary.length > 0));

  console.log('13. Testing Stage 2 narrative deduplication, non-self-assist, and CDM forward-run shot phrasing...');
  for (let i = 0; i < 20; i++) {
    const simS2 = generateBuiltinStage2Narrative(validatedS1, demoState.championTeam, demoState.challengerTeam);
    const simEvents = [
      ...simS2.firstHalfEvents,
      ...simS2.secondHalfEvents,
      ...(simS2.extraTimeEvents || []),
      ...(simS2.penaltyShootoutEvents || []),
    ];
    for (const ev of simEvents) {
      const uniq = new Set(ev.involvedPlayers);
      assert.equal(uniq.size, ev.involvedPlayers.length, `Duplicate involvedPlayers found: ${ev.involvedPlayers.join(',')}`);
    }
  }
  const cdmScorer = {
    slotIndex: 5,
    canonicalName: '罗德里',
    drawnTag: '现役',
    isSuperstar: false,
    attackGridId: 'R3_C2' as const,
    defenseGridId: 'R3_C2' as const,
    positionLabel: 'CDM',
    primaryPosition: 'CDM',
  };
  const camAssister = {
    slotIndex: 8,
    canonicalName: '齐达内',
    drawnTag: '传奇',
    isSuperstar: true,
    attackGridId: 'R1_C0' as const,
    defenseGridId: 'R2_C1' as const,
    positionLabel: 'LAM',
    primaryPosition: 'CAM',
  };
  const cdmShotText = describeAssistedShot(camAssister, cdmScorer);
  assert.match(cdmShotText, /前提插上/, 'CDM shot narrative must describe advancing forward before shooting');
  assert.equal(cdmShotText.includes('左前腰/左内锋'), false, 'Slash redundancy in grid label must be cleaned');

  const dirtyNarrative = normalizeStage2Narrative(
    {
      preMatchIntro: '开场',
      firstHalfEvents: [
        {
          phase: 'FIRST_HALF',
          minute: 21,
          eventType: 'GOAL',
          attackingSide: 'CHAMPION',
          involvedPlayers: ['齐达内', '齐达内'],
          currentScore: { champion: 1, challenger: 0 },
          narrative: '第21分钟，齐达内送出精妙直塞，齐达内高速插上迎球推射入网！',
        },
      ],
      halfTimeSummary: '中场',
      secondHalfEvents: [],
      fullTimeSummary: '终场',
    },
    validatedS1,
    demoState.championTeam,
    demoState.challengerTeam
  );
  assert.equal(
    new Set(dirtyNarrative.firstHalfEvents[0].involvedPlayers).size,
    dirtyNarrative.firstHalfEvents[0].involvedPlayers.length,
    'normalizeStage2Narrative must deduplicate involvedPlayers'
  );

  console.log('14. Testing FIFA player avatar fields & whitelist/blacklist isolation...');
  const projectRoot = process.cwd();
  assert.ok(existsSync(path.join(projectRoot, 'public/illustrations/fifa-player-silhouette.svg')), 'Silhouette SVG must exist');
  assert.ok(existsSync(path.join(projectRoot, 'src/components/FifaPlayerAvatar.tsx')), 'FifaPlayerAvatar component must exist');
  assert.ok(demoState.championTeam.players.every((p: any) => 'avatarUrl' in p && p.avatarUrl === `/avatars/players/${p.playerId}.webp`), 'Demo squad players must carry avatarUrl');
  assert.ok(demoState.championTeam.players.every((p: any) => p.avatarStatus === 'APPROVED'), 'Demo squad players must carry APPROVED avatarStatus');
  const avatarDraw = await api('/api/draw-tag', { method: 'POST', body: JSON.stringify({ team: 'champion', isReroll: false }) });
  assert.equal(avatarDraw.status, 200);
  assert.ok(avatarDraw.body.draftSession.candidates.every((c: any) => 'avatarUrl' in c && 'avatarStatus' in c && (c.avatarUrl === null || String(c.avatarUrl).startsWith('/avatars/players/'))));
  const regenTarget = demoState.championTeam.players[0];
  const regenRes = await api(`/api/admin/avatars/${regenTarget.playerId}/regenerate`, {
    method: 'POST',
    body: JSON.stringify({ reason: 'WRONG_PERSON' }),
  });
  assert.equal(regenRes.status, 200);
  assert.equal(regenRes.body.status, 'REBUILDING');
  assert.equal(regenRes.body.playerId, regenTarget.playerId);
  const postRegenState = (await api('/api/state?view=public')).body;
  const flaggedPlayer = postRegenState.championTeam.players.find((p: any) => p.playerId === regenTarget.playerId);
  assert.ok(flaggedPlayer, 'Flagged squad player must still exist');
  if (flaggedPlayer.avatarStatus !== 'APPROVED') {
    assert.equal(flaggedPlayer.avatarUrl, null, 'Non-APPROVED avatarStatus must mask avatarUrl to null');
  }
  const rouletteSrc = readFileSync(path.join(projectRoot, 'src/components/TagRouletteModal.tsx'), 'utf8');
  const sandboxSrc = readFileSync(path.join(projectRoot, 'src/components/PitchSandbox.tsx'), 'utf8');
  const trajectorySrc = readFileSync(path.join(projectRoot, 'src/components/PitchTrajectoryView.tsx'), 'utf8');
  const liveModalSrc = readFileSync(path.join(projectRoot, 'src/components/LiveCommentaryModal.tsx'), 'utf8');
  assert.ok(rouletteSrc.includes('FifaPlayerAvatar') && rouletteSrc.includes('variant="draft-card"'));
  assert.ok(sandboxSrc.includes('FifaPlayerAvatar') && sandboxSrc.includes('variant="pitch-token"'));
  assert.equal(trajectorySrc.includes('FifaPlayerAvatar'), false, 'PitchTrajectoryView must not use FifaPlayerAvatar');
  assert.ok(trajectorySrc.includes('player.canonicalName'), 'PitchTrajectoryView must render player canonicalName');
  assert.ok(trajectorySrc.includes('JerseyPlayerToken'), 'PitchTrajectoryView must render jersey tokens');
  assert.equal(liveModalSrc.includes('查看比赛文字回放'), false, 'LiveCommentaryModal must not include historical commentary list drawer');
  assert.ok(liveModalSrc.includes('currentSubtitle'), 'LiveCommentaryModal must render single-line live subtitle synced with actionSteps');
  const forbiddenFiles = [
    'src/components/HeaderScoreboard.tsx',
    'src/components/TacticsSelector.tsx',
    'src/components/LiveCommentaryModal.tsx',
    'src/pages/AdminControlView.tsx',
    ...readdirSync(path.join(projectRoot, 'src/components/admin')).map((f) => `src/components/admin/${f}`),
  ];
  for (const rel of forbiddenFiles) {
    const src = readFileSync(path.join(projectRoot, rel), 'utf8');
    assert.equal(src.includes('FifaPlayerAvatar'), false, `${rel} must not use FifaPlayerAvatar`);
  }

  await api('/api/admin/reset-match', { method: 'POST', body: '{}' });
  console.log('All E2E acceptance criteria verified successfully!');
}

async function main() {
  const projectRoot = process.cwd();
  mkdirSync(path.join(projectRoot, '.tmp'), { recursive: true });
  const testRoot = mkdtempSync(path.join(projectRoot, '.tmp', 'e2e-'));
  mkdirSync(path.join(testRoot, 'server', 'db'), { recursive: true });
  for (const file of ['schema.sql', 'players_catalog_1000.sql']) {
    copyFileSync(path.join(projectRoot, 'server', 'db', file), path.join(testRoot, 'server', 'db', file));
  }
  const child = spawn(process.execPath, ['--import', 'tsx', path.join(projectRoot, 'server/index.ts')], {
    cwd: testRoot,
    env: { ...process.env, PORT: String(TEST_PORT), HOST: '127.0.0.1', APP_ROLE: 'all', STAGE_INTERNAL_URL: '' },
    stdio: 'pipe',
  });
  try {
    await waitForServer();
    await runTests();
  } finally {
    child.kill();
  }
}

main().catch((err) => {
  console.error('E2E verification failed:', err);
  process.exit(1);
});
