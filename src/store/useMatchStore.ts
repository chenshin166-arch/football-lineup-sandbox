import { create } from 'zustand';
import type {
  ActiveDraftSession,
  AdminMatchState,
  AvatarAuditStatus,
  AttackTactic,
  DefenseTactic,
  DrawTagItem,
  MatchHistoryRecord,
  PitchGridId,
  PlayerCatalogItem,
  PublicMatchState,
  SquadPlayer,
  Stage1SimulationResult,
  Stage2MatchNarrative,
  TeamSide,
} from '../../shared/types';
import { getRecommendedEmptyGrid, resolveRecommendedSlotGrid } from '../../shared/types';

export interface AssignPlayerPayload {
  side: TeamSide;
  slotIndex: number;
  playerName: string;
  playerId?: number;
  drawnTag: string;
  attackGridId: PitchGridId;
  defenseGridId: PitchGridId;
  replacePlayerId?: number | null;
  isRedeem?: boolean;
  isRedeemSwap?: boolean;
  enforceDraftCategory?: boolean;
}

export interface UpdateTeamLayoutPayload {
  side: TeamSide;
  managerName?: string;
  attackTactic?: AttackTactic;
  defenseTactic?: DefenseTactic;
  players?: SquadPlayer[];
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      (data && typeof data.message === 'string' && data.message) ||
      (data && typeof data.error === 'string' && data.error) ||
      `请求失败 (HTTP ${res.status})`;
    const err = new Error(msg) as Error & { code?: string; details?: unknown };
    err.code = data?.error;
    err.details = data;
    throw err;
  }
  return data as T;
}

export interface MatchStoreState {
  publicState: PublicMatchState | null;
  adminState: AdminMatchState | null;
  matchHistory: MatchHistoryRecord[];
  superstarRevealPlayer: SquadPlayer | null;
  dismissSuperstarReveal: () => void;
  loading: boolean;
  connected: boolean;
  error: string | null;
  clearError: () => void;
  fetchState: (view: 'stage' | 'admin') => Promise<void>;
  connectSse: (view: 'stage' | 'admin') => () => void;
  fetchHistory: () => Promise<MatchHistoryRecord[]>;
  deleteHistoryRecord: (id: number) => Promise<void>;
  drawTag: (params?: { isRedeem?: boolean }) => Promise<{ tag: DrawTagItem; allEnabledTags: DrawTagItem[] }>;
  drawOrRerollCategory: (team: 'champion' | 'challenger', isReroll?: boolean, isRedeemSwap?: boolean, replacePlayerId?: number | null) => Promise<{ tag: DrawTagItem; allEnabledTags: DrawTagItem[]; draftSession: ActiveDraftSession }>;
  rerollCandidatePlayers: (team: 'champion' | 'challenger') => Promise<{ draftSession: ActiveDraftSession }>;
  pickCandidatePlayer: (params: { team: 'champion' | 'challenger'; playerId: number; slotIndex?: number; replacePlayerId?: number | null; isRedeem?: boolean }) => Promise<SquadPlayer | null>;
  searchPlayers: (q: string, options?: { category?: string }) => Promise<PlayerCatalogItem[]>;
  syncDraftSessionContext: (params: { team: 'champion' | 'challenger'; isRedeemSwap?: boolean; replacePlayerId?: number | null }) => Promise<void>;
  assignPlayer: (payload: AssignPlayerPayload) => Promise<SquadPlayer | null>;
  skipRedeemDraw: () => Promise<void>;
  updateTeamLayout: (payload: UpdateTeamLayoutPayload) => Promise<void>;
  startMatch: () => Promise<void>;
  finishPlayback: () => Promise<void>;
  settleMatch: () => Promise<void>;
  triggerStage1: () => Promise<Stage1SimulationResult>;
  updateStage1Result: (result: Stage1SimulationResult) => Promise<void>;
  triggerStage2: () => Promise<Stage2MatchNarrative>;
  addSuperstar: (playerName: string) => Promise<void>;
  removeSuperstar: (target: { id?: number; canonicalName?: string }) => Promise<void>;
  updateSuperstarLimit: (limit: number) => Promise<void>;
  createTag: (tag: { name: string; description?: string; weight?: number; enabled?: boolean }) => Promise<void>;
  updateTag: (id: number, patch: { name?: string; description?: string; weight?: number; enabled?: boolean }) => Promise<void>;
  deleteTag: (id: number) => Promise<void>;
  updateLlmConfig: (config: { baseUrl: string; model: string; apiKey?: string }) => Promise<void>;
  fillDemoSquads: () => Promise<void>;
  resetMatch: () => Promise<void>;
  regeneratePlayerAvatar: (playerId: number, reason?: 'WRONG_PERSON' | 'WEARING_SUIT' | 'NOT_HUMAN') => Promise<void>;
}

export const useMatchStore = create<MatchStoreState>((set, get) => ({
  publicState: null,
  adminState: null,
  matchHistory: [],
  superstarRevealPlayer: null,
  dismissSuperstarReveal: () => set({ superstarRevealPlayer: null }),
  loading: false,
  connected: false,
  error: null,
  clearError: () => set({ error: null }),

  fetchHistory: async () => {
    try {
      const data = await requestJson<{ history: MatchHistoryRecord[] }>('/api/match/history');
      const list = Array.isArray(data.history) ? data.history : [];
      set({ matchHistory: list });
      return list;
    } catch {
      return get().matchHistory;
    }
  },

  deleteHistoryRecord: async (id) => {
    await requestJson(`/api/admin/history/${id}`, { method: 'DELETE' });
    set((s) => ({ matchHistory: s.matchHistory.filter((item) => item.id !== id) }));
  },

  fetchState: async (view) => {
    const hasExisting = view === 'admin' ? Boolean(get().adminState) : Boolean(get().publicState);
    if (!hasExisting) {
      set({ loading: true });
    }
    try {
      if (view === 'admin') {
        const data = await requestJson<AdminMatchState>('/api/state?view=admin');
        set({ adminState: data, publicState: data, loading: false, error: null });
      } else {
        const data = await requestJson<PublicMatchState>('/api/state');
        set({ publicState: data, loading: false, error: null });
      }
    } catch (e) {
      set({ loading: false, error: e instanceof Error ? e.message : String(e) });
    }
  },

  connectSse: (view) => {
    void get().fetchState(view);
    const es = new EventSource(`/api/events?view=${view}`);
    const onState = (ev: MessageEvent) => {
      try {
        const parsed = JSON.parse(ev.data);
        if (view === 'admin') {
          set({ adminState: parsed as AdminMatchState, publicState: parsed as PublicMatchState, connected: true });
        } else {
          set({ publicState: parsed as PublicMatchState, connected: true });
        }
      } catch {
        // Ignore parse error
      }
    };
    es.addEventListener('state', onState as EventListener);
    es.onopen = () => set({ connected: true });
    es.onerror = () => set({ connected: false });
    return () => {
      es.removeEventListener('state', onState as EventListener);
      es.close();
      set({ connected: false });
    };
  },

  drawTag: async (params) => {
    return requestJson<{ tag: DrawTagItem; allEnabledTags: DrawTagItem[] }>('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify(params ?? {}),
    });
  },

  drawOrRerollCategory: async (team, isReroll, isRedeemSwap, replacePlayerId) => {
    const data = await requestJson<{
      tag: DrawTagItem;
      allEnabledTags: DrawTagItem[];
      draftSession: ActiveDraftSession;
      state?: PublicMatchState;
    }>('/api/draw-tag', {
      method: 'POST',
      body: JSON.stringify({ team, isReroll, isRedeemSwap, replacePlayerId }),
    });
    if (data.state) {
      set((s) => ({
        publicState: data.state!,
        adminState: s.adminState ? { ...s.adminState, ...data.state } : null,
      }));
    } else if (data.draftSession) {
      set((s) => ({
        publicState: s.publicState
          ? { ...s.publicState, activeDraftSession: data.draftSession }
          : null,
        adminState: s.adminState
          ? { ...s.adminState, activeDraftSession: data.draftSession }
          : null,
      }));
    }
    return data;
  },

  rerollCandidatePlayers: async (team) => {
    const data = await requestJson<{
      draftSession: ActiveDraftSession;
      state?: PublicMatchState;
    }>('/api/match/reroll-players', {
      method: 'POST',
      body: JSON.stringify({ team }),
    });
    if (data.state) {
      set((s) => ({
        publicState: data.state!,
        adminState: s.adminState ? { ...s.adminState, ...data.state } : null,
      }));
    } else if (data.draftSession) {
      set((s) => ({
        publicState: s.publicState
          ? { ...s.publicState, activeDraftSession: data.draftSession }
          : null,
        adminState: s.adminState
          ? { ...s.adminState, activeDraftSession: data.draftSession }
          : null,
      }));
    }
    return data;
  },

  pickCandidatePlayer: async (params) => {
    const { publicState } = get();
    const activeSession = publicState?.activeDraftSession;
    if (!activeSession || activeSession.team !== params.team) {
      throw new Error('抽取会话已变化，请重新抽取');
    }
    const candidate = activeSession.candidates.find((c) => c.id === params.playerId);
    if (!candidate) {
      throw new Error('抽取会话已变化，请重新抽取');
    }
    const teamKey = params.team;
    const side = teamKey === 'champion' ? 'CHAMPION' : 'CHALLENGER';
    const team = teamKey === 'champion' ? publicState?.championTeam : publicState?.challengerTeam;
    const slotIdx = params.slotIndex ?? 0;
    const attackGridId = resolveRecommendedSlotGrid(team?.players ?? [], 'attack', candidate.primaryPosition, slotIdx);
    const defenseGridId = resolveRecommendedSlotGrid(team?.players ?? [], 'defense', candidate.primaryPosition, slotIdx);
    const playerName = candidate.standardName || '';
    const drawnTag = activeSession.category?.name || '';

    const payload = {
      ...params,
      side,
      slotIndex: slotIdx,
      playerName,
      drawnTag,
      attackGridId,
      defenseGridId,
    };
    const res = await requestJson<{ player?: SquadPlayer; state?: PublicMatchState }>('/api/match/assign-player', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.state) {
      set((s) => ({
        publicState: res.state!,
        adminState: s.adminState ? { ...s.adminState, ...res.state } : null,
        ...(res.player?.isSuperstar === true ? { superstarRevealPlayer: res.player } : {}),
      }));
    } else if (res?.player?.isSuperstar === true) {
      set({ superstarRevealPlayer: res.player });
    }
    return res?.player ?? null;
  },

  searchPlayers: async (q, options) => {
    let url = `/api/players/search?q=${encodeURIComponent(q)}`;
    if (options?.category) {
      url += `&category=${encodeURIComponent(options.category)}`;
    }
    const data = await requestJson<{ players: PlayerCatalogItem[] }>(url);
    return data.players;
  },

  syncDraftSessionContext: async (params) => {
    const res = await requestJson<{ state?: PublicMatchState }>('/api/match/draft-session-context', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    if (res?.state) {
      set((s) => ({
        publicState: res.state!,
        adminState: s.adminState ? { ...s.adminState, ...res.state } : null,
      }));
    }
  },

  assignPlayer: async (payload) => {
    const res = await requestJson<{ player?: SquadPlayer; state?: PublicMatchState }>('/api/match/assign-player', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (res?.state) {
      set((s) => ({
        publicState: res.state!,
        adminState: s.adminState ? { ...s.adminState, ...res.state } : null,
        ...(res.player?.isSuperstar === true ? { superstarRevealPlayer: res.player } : {}),
      }));
    } else if (res?.player?.isSuperstar === true) {
      set({ superstarRevealPlayer: res.player });
    }
    return res?.player ?? null;
  },

  skipRedeemDraw: async () => {
    const res = await requestJson<{ state?: PublicMatchState }>('/api/match/skip-redeem', {
      method: 'POST',
      body: '{}',
    });
    if (res?.state) {
      set((s) => ({
        publicState: res.state!,
        adminState: s.adminState ? { ...s.adminState, ...res.state } : null,
      }));
    }
  },

  updateTeamLayout: async (payload) => {
    const prevPublic = get().publicState;
    const prevAdmin = get().adminState;
    const applyOptimistic = <T extends PublicMatchState>(state: T | null): T | null => {
      if (!state) return null;
      const isChamp = payload.side === 'CHAMPION';
      const targetTeam = isChamp ? state.championTeam : state.challengerTeam;
      const updatedTeam = {
        ...targetTeam,
        ...(payload.managerName !== undefined ? { managerName: payload.managerName } : {}),
        ...(payload.attackTactic !== undefined ? { attackTactic: payload.attackTactic } : {}),
        ...(payload.defenseTactic !== undefined ? { defenseTactic: payload.defenseTactic } : {}),
        ...(payload.players !== undefined ? { players: payload.players } : {}),
      };
      return {
        ...state,
        ...(isChamp
          ? {
              championTeam: updatedTeam,
              ...(payload.managerName !== undefined ? { championName: payload.managerName } : {}),
            }
          : {
              challengerTeam: updatedTeam,
              ...(payload.managerName !== undefined ? { challengerName: payload.managerName } : {}),
            }),
      };
    };

    set({
      publicState: applyOptimistic(prevPublic),
      adminState: applyOptimistic(prevAdmin),
    });

    try {
      const res = await requestJson<{ state?: PublicMatchState }>('/api/match/team-layout', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      if (res?.state) {
        set((s) => ({
          publicState: res.state!,
          adminState: s.adminState ? { ...s.adminState, ...res.state } : null,
        }));
      }
    } catch (err) {
      set({ publicState: prevPublic, adminState: prevAdmin });
      throw err;
    }
  },

  startMatch: async () => {
    const state = await requestJson<PublicMatchState>('/api/simulate/start', {
      method: 'POST', body: '{}',
    });
    set({ publicState: state, error: null });
  },

  finishPlayback: async () => {
    const { state } = await requestJson<{ success: boolean; state: PublicMatchState }>(
      '/api/match/finish-playback', { method: 'POST', body: '{}' }
    );
    set((s) => ({
      publicState: state,
      adminState: s.adminState ? { ...s.adminState, ...state } : null,
    }));
  },

  settleMatch: async () => {
    const { state } = await requestJson<{ success: boolean; state: PublicMatchState }>(
      '/api/match/settle', { method: 'POST', body: '{}' }
    );
    set((s) => ({
      publicState: state,
      adminState: s.adminState ? { ...s.adminState, ...state, stage1Result: null } : null,
    }));
    void get().fetchHistory();
  },

  triggerStage1: async () => {
    const data = await requestJson<{ stage1Result: Stage1SimulationResult }>(
      '/api/simulate/stage1',
      { method: 'POST', body: '{}' }
    );
    return data.stage1Result;
  },

  updateStage1Result: async (result) => {
    await requestJson('/api/simulate/stage1', {
      method: 'PUT',
      body: JSON.stringify(result),
    });
  },

  triggerStage2: async () => {
    const data = await requestJson<{ stage2Narrative: Stage2MatchNarrative }>(
      '/api/simulate/stage2',
      { method: 'POST', body: '{}' }
    );
    return data.stage2Narrative;
  },

  addSuperstar: async (playerName) => {
    await requestJson('/api/admin/superstars', {
      method: 'POST',
      body: JSON.stringify({ playerName }),
    });
  },

  removeSuperstar: async (target) => {
    await requestJson('/api/admin/superstars', {
      method: 'DELETE',
      body: JSON.stringify(target),
    });
  },

  updateSuperstarLimit: async (limit) => {
    await requestJson('/api/admin/superstars', {
      method: 'POST',
      body: JSON.stringify({ superstarLimit: limit }),
    });
  },

  createTag: async (tag) => {
    await requestJson('/api/admin/tags', {
      method: 'POST',
      body: JSON.stringify(tag),
    });
  },

  updateTag: async (id, patchData) => {
    await requestJson(`/api/admin/tags/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patchData),
    });
  },

  deleteTag: async (id) => {
    await requestJson(`/api/admin/tags/${id}`, {
      method: 'DELETE',
    });
  },

  updateLlmConfig: async (config) => {
    await requestJson('/api/admin/llm-config', {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  },

  fillDemoSquads: async () => {
    await requestJson('/api/admin/fill-demo-squads', {
      method: 'POST',
      body: '{}',
    });
  },

  resetMatch: async () => {
    await requestJson('/api/admin/reset-match', {
      method: 'POST',
      body: '{}',
    });
    set({ superstarRevealPlayer: null });
  },

  regeneratePlayerAvatar: async (playerId, reason) => {
    await requestJson(`/api/admin/avatars/${playerId}/regenerate`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason ?? 'WRONG_PERSON' }),
    });

    const updateStateWithFlaggedAvatar = <T extends PublicMatchState | null>(state: T): T => {
      if (!state) return state;

      let nextDraftSession = state.activeDraftSession;
      if (nextDraftSession && Array.isArray(nextDraftSession.candidates)) {
        const updatedCandidates = nextDraftSession.candidates.map((c) =>
          c.id === playerId ? { ...c, avatarUrl: null, avatarStatus: 'MANUAL_FLAGGED' as AvatarAuditStatus } : c
        );
        nextDraftSession = { ...nextDraftSession, candidates: updatedCandidates };
      }

      const updatedChampPlayers = state.championTeam?.players
        ? state.championTeam.players.map((p) =>
            p.playerId === playerId ? { ...p, avatarUrl: null, avatarStatus: 'MANUAL_FLAGGED' as AvatarAuditStatus } : p
          )
        : [];

      const updatedChallPlayers = state.challengerTeam?.players
        ? state.challengerTeam.players.map((p) =>
            p.playerId === playerId ? { ...p, avatarUrl: null, avatarStatus: 'MANUAL_FLAGGED' as AvatarAuditStatus } : p
          )
        : [];

      return {
        ...state,
        activeDraftSession: nextDraftSession,
        championTeam: {
          ...state.championTeam,
          players: updatedChampPlayers,
        },
        challengerTeam: {
          ...state.challengerTeam,
          players: updatedChallPlayers,
        },
      };
    };

    set((s) => ({
      publicState: updateStateWithFlaggedAvatar(s.publicState),
      adminState: updateStateWithFlaggedAvatar(s.adminState),
    }));
  },
}));
