import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import type { PublicMatchState } from '../shared/types.js';
import { useMatchStore } from '../src/store/useMatchStore.js';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  useMatchStore.setState({ publicState: null, adminState: null, error: null, matchHistory: [], superstarRevealPlayer: null });
});

function state(status: PublicMatchState['status']): PublicMatchState {
  const team = { managerName: 'Test', attackTactic: 'HIGH_POSSESSION' as const,
    defenseTactic: 'LOW_BLOCK' as const, players: [] };
  return { status, isSimulatingStage1: false, isSimulatingStage2: false,
    championName: 'A', challengerName: 'B', championStreak: 0, championRedeemDraws: 0,
    championTeam: team, challengerTeam: team, superstarLimit: 2, enabledTags: [],
    activeDraftSession: null, rerollQuotas: { champion: { categoryRerollsLeft: 10, playerRerollsLeft: 10 },
      challenger: { categoryRerollsLeft: 10, playerRerollsLeft: 10 } }, stage2Narrative: null, finalReport: null };
}

test('public start uses only the safe endpoint and updates state without SSE', async () => {
  const playing = state('STAGE2_PLAYING');
  let calls = 0;
  globalThis.fetch = async (url, init) => {
    calls++;
    assert.equal(url, '/api/simulate/start');
    assert.equal(init?.method, 'POST');
    assert.equal(init?.body, '{}');
    return Response.json(playing);
  };
  await useMatchStore.getState().startMatch();
  assert.equal(calls, 1);
  assert.deepEqual(useMatchStore.getState().publicState, playing);
  assert.equal(useMatchStore.getState().adminState, null);
});

test('finish and settlement apply server responses even without SSE', async () => {
  const finished = state('FINISHED');
  const next = state('DRAFTING');
  globalThis.fetch = async (url) => {
    if (url === '/api/match/finish-playback') return Response.json({ success: true, state: finished });
    if (url === '/api/match/settle') return Response.json({ success: true, state: next });
    assert.equal(url, '/api/match/history');
    return Response.json({ history: [] });
  };
  await useMatchStore.getState().finishPlayback();
  assert.deepEqual(useMatchStore.getState().publicState, finished);
  await useMatchStore.getState().settleMatch();
  assert.deepEqual(useMatchStore.getState().publicState, next);
});

test('failed mutations preserve the current match and expose server errors to retry UI', async () => {
  const drafting = state('DRAFTING');
  useMatchStore.setState({ publicState: drafting });
  globalThis.fetch = async () => Response.json({ error: 'SIMULATION_FAILED', message: '请重试' }, { status: 500 });
  for (const action of ['startMatch', 'finishPlayback', 'settleMatch'] as const) {
    await assert.rejects(useMatchStore.getState()[action](), /请重试/);
    assert.equal(useMatchStore.getState().publicState, drafting);
  }
});

test('candidate picks reject another team session or a stale candidate before sending a request', async () => {
  const drafting = state('DRAFTING');
  drafting.activeDraftSession = {
    team: 'challenger', isRedeemSwap: false, replacePlayerId: null,
    category: { id: 1, name: 'Test', description: '' },
    candidates: [{ id: 99, standardName: 'Candidate', englishName: '', aliases: [], primaryPosition: 'ST', isSuperstar: false }],
    shownPlayerIdsInCategory: [99],
  };
  useMatchStore.setState({ publicState: drafting });
  let calls = 0;
  globalThis.fetch = async () => { calls++; return Response.json({}); };
  await assert.rejects(useMatchStore.getState().pickCandidatePlayer({ team: 'champion', playerId: 99 }), /抽取会话已变化/);
  await assert.rejects(useMatchStore.getState().pickCandidatePlayer({ team: 'challenger', playerId: 100 }), /抽取会话已变化/);
  assert.equal(calls, 0);
  assert.equal(useMatchStore.getState().publicState, drafting);
});

test('challenger candidate pick uses challenger slot and formation without modifying the champion', async () => {
  const drafting = state('DRAFTING');
  const player = { slotIndex: 0, playerId: 1, canonicalName: 'Champion', drawnTag: 'Test', isSuperstar: false,
    attackGridId: 'R0_C0' as const, defenseGridId: 'R1_C0' as const, positionLabel: 'LW' };
  drafting.championTeam = { ...drafting.championTeam, players: [player] };
  drafting.challengerTeam = { ...drafting.challengerTeam, players: [{ ...player, playerId: 2, canonicalName: 'Challenger',
    attackGridId: 'R0_C2', defenseGridId: 'R1_C2', positionLabel: 'ST' }] };
  drafting.activeDraftSession = {
    team: 'challenger', isRedeemSwap: false, replacePlayerId: 2,
    category: { id: 1, name: 'Test', description: '' },
    candidates: [{ id: 99, standardName: 'Candidate', englishName: '', aliases: [], primaryPosition: 'ST', isSuperstar: false }],
    shownPlayerIdsInCategory: [99],
  };
  const updated = { ...drafting, challengerTeam: { ...drafting.challengerTeam,
    players: [{ ...drafting.challengerTeam.players[0], playerId: 99, canonicalName: 'Candidate' }] }, activeDraftSession: null };
  useMatchStore.setState({ publicState: drafting });
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/match/assign-player');
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.side, 'CHALLENGER');
    assert.equal(payload.team, 'challenger');
    assert.equal(payload.attackGridId, 'R0_C2');
    assert.equal(payload.defenseGridId, 'R1_C2');
    assert.equal(payload.replacePlayerId, 2);
    return Response.json({ state: updated });
  };
  await useMatchStore.getState().pickCandidatePlayer({ team: 'challenger', playerId: 99, slotIndex: 0, replacePlayerId: 2 });
  assert.deepEqual(useMatchStore.getState().publicState?.championTeam, drafting.championTeam);
  assert.deepEqual(useMatchStore.getState().publicState?.challengerTeam, updated.challengerTeam);
});

test('challenger candidate pick upgrades to optimal empty grid when candidate fits empty grid better than replaced slot', async () => {
  const drafting = state('DRAFTING');
  const player = { slotIndex: 0, playerId: 2, canonicalName: 'Challenger', drawnTag: 'Test', isSuperstar: false,
    attackGridId: 'R0_C4' as const, defenseGridId: 'R1_C4' as const, positionLabel: 'RW' };
  drafting.challengerTeam = { ...drafting.challengerTeam, players: [player] };
  drafting.activeDraftSession = {
    team: 'challenger', isRedeemSwap: false, replacePlayerId: 2,
    category: { id: 1, name: 'Test', description: '' },
    candidates: [{ id: 99, standardName: 'Candidate', englishName: '', aliases: [], primaryPosition: 'ST', isSuperstar: false }],
    shownPlayerIdsInCategory: [99],
  };
  useMatchStore.setState({ publicState: drafting });
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/match/assign-player');
    const payload = JSON.parse(String(init?.body));
    assert.equal(payload.attackGridId, 'R0_C2');
    return Response.json({ state: drafting });
  };
  await useMatchStore.getState().pickCandidatePlayer({ team: 'challenger', playerId: 99, slotIndex: 0, replacePlayerId: 2 });
});

test('assign-player sets superstarRevealPlayer only when returned player.isSuperstar is true', async () => {
  const drafting = state('DRAFTING');
  useMatchStore.setState({ publicState: drafting });
  const normalPlayer = {
    slotIndex: 0,
    playerId: 10,
    canonicalName: '迪斯蒂法诺',
    drawnTag: '皇马球员',
    isSuperstar: false,
    attackGridId: 'R0_C2' as const,
    defenseGridId: 'R1_C2' as const,
    positionLabel: 'CF',
  };
  globalThis.fetch = async () => Response.json({ success: true, player: normalPlayer, state: drafting });
  await useMatchStore.getState().assignPlayer({
    side: 'CHAMPION',
    slotIndex: 0,
    playerName: '迪斯蒂法诺',
    drawnTag: '皇马球员',
    attackGridId: 'R0_C2',
    defenseGridId: 'R1_C2',
  });
  assert.equal(useMatchStore.getState().superstarRevealPlayer, null);

  const superstarPlayer = {
    slotIndex: 1,
    playerId: 5,
    canonicalName: '梅西',
    drawnTag: '超级球星',
    isSuperstar: true,
    attackGridId: 'R0_C4' as const,
    defenseGridId: 'R1_C4' as const,
    positionLabel: 'RW',
  };
  globalThis.fetch = async () => Response.json({ success: true, player: superstarPlayer, state: drafting });
  await useMatchStore.getState().assignPlayer({
    side: 'CHAMPION',
    slotIndex: 1,
    playerName: '梅西',
    drawnTag: '超级球星',
    attackGridId: 'R0_C4',
    defenseGridId: 'R1_C4',
  });
  assert.deepEqual(useMatchStore.getState().superstarRevealPlayer, superstarPlayer);

  useMatchStore.getState().dismissSuperstarReveal();
  assert.equal(useMatchStore.getState().superstarRevealPlayer, null);
});
