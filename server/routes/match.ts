import { Request, Response, Router } from 'express';
import { z } from 'zod';
import {
  buildAdminState,
  buildPublicState,
  getAllTags,
  getCatalogPlayers,
  getDb,
  getMatchHistoryList,
  getMatchSessionRow,
  getRuntimeSimulationStatus,
  getSetting,
  insertMatchHistoryRecord,
  resolvePlayerByNameOrAlias,
} from '../db/client.js';
import { createEmptyTeamConfig } from '../db/seed.js';
import { ensureAvatarsForPublicState } from '../services/avatarResolver.js';
import { broadcastState, registerSseClient } from '../services/sseHub.js';
import type {
  ActiveDraftSession,
  DraftCandidatePlayer,
  PitchGridId,
  SquadPlayer,
  Stage1SimulationResult,
  TeamConfiguration,
} from '../../shared/types.js';
import {
  resolveRecommendedSlotGrid,
  isSuperstarCategoryName,
  PITCH_GRID_MAP,
} from '../../shared/types.js';

export const matchRouter = Router();

export function handleGetState(req: Request, res: Response) {
  const view = req.query.view === 'admin' ? 'admin' : 'stage';
  const state = view === 'admin' ? buildAdminState() : buildPublicState();
  ensureAvatarsForPublicState(state);
  return res.json(state);
}

export function handleGetEvents(req: Request, res: Response) {
  const view = req.query.view === 'admin' ? 'admin' : 'stage';
  registerSseClient(res, view);
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function rollSixCandidatesForCategory(
  db: ReturnType<typeof getDb>,
  team: 'champion' | 'challenger',
  categoryName: string,
  shownPlayerIdsInCategory: number[] = [],
  replacePlayerId?: number | null
): { candidates: DraftCandidatePlayer[]; shownPlayerIdsInCategory: number[] } {
  const allPlayers = getCatalogPlayers();
  const isSuperCategory = isSuperstarCategoryName(categoryName);
  const matchingPlayers = isSuperCategory
    ? allPlayers.filter((p) => p.isSuperstar)
    : allPlayers.filter((p) => !p.isSuperstar && (p.categoryTags?.includes(categoryName) ?? false));

  const session = getMatchSessionRow();
  const champTeam = JSON.parse(session.champion_team_json) as TeamConfiguration;
  const challTeam = JSON.parse(session.challenger_team_json) as TeamConfiguration;
  const targetTeam = team === 'champion' ? champTeam : challTeam;

  const targetExcludedPlayerIds = new Set<number>();
  const targetExcludedNames = new Set<string>();
  for (const p of targetTeam.players) {
    if (replacePlayerId != null && p.playerId === replacePlayerId) {
      continue;
    }
    if (p.playerId != null) targetExcludedPlayerIds.add(p.playerId);
    if (p.canonicalName) targetExcludedNames.add(p.canonicalName.toLowerCase());
  }

  const champExcludedPlayerIds = new Set<number>();
  const champExcludedNames = new Set<string>();
  if (team === 'challenger') {
    for (const p of champTeam.players) {
      if (p.playerId != null) champExcludedPlayerIds.add(p.playerId);
      if (p.canonicalName) champExcludedNames.add(p.canonicalName.toLowerCase());
    }
  }

  const limit = Number(getSetting('superstar_limit', '2'));
  const targetSuperstarsCount = targetTeam.players.filter(
    (p) => p.isSuperstar && (replacePlayerId == null || p.playerId !== replacePlayerId)
  ).length;
  const excludeSuperstars = targetSuperstarsCount >= limit;

  const eligiblePool = matchingPlayers.filter((p) => {
    if (targetExcludedPlayerIds.has(p.id)) return false;
    if (targetExcludedNames.has(p.canonicalName.toLowerCase())) return false;
    if (team === 'challenger') {
      if (champExcludedPlayerIds.has(p.id)) return false;
      if (champExcludedNames.has(p.canonicalName.toLowerCase())) return false;
    }
    if (excludeSuperstars && p.isSuperstar) return false;
    return true;
  });

  if (isSuperCategory) {
    if (eligiblePool.length === 0) {
      return { candidates: [], shownPlayerIdsInCategory: [] };
    }
    // 超级球星抽取概率均分：在所有可用超级球星中等概率随机抽取唯一 1 人
    const chosen = eligiblePool[Math.floor(Math.random() * eligiblePool.length)];
    return {
      candidates: [
        {
          id: chosen.id,
          standardName: chosen.canonicalName,
          englishName: chosen.englishName || '',
          aliases: chosen.aliases,
          primaryPosition: chosen.defaultPos || 'ST',
          isSuperstar: chosen.isSuperstar,
          avatarUrl: chosen.avatarUrl ?? null,
          avatarStatus: chosen.avatarStatus ?? 'APPROVED',
          avatarAuditReason: chosen.avatarAuditReason ?? null,
        },
      ],
      shownPlayerIdsInCategory: [chosen.id],
    };
  }

  const shownSet = new Set(shownPlayerIdsInCategory || []);
  const unshown = eligiblePool.filter((p) => !shownSet.has(p.id));
  const alreadyShown = eligiblePool.filter((p) => shownSet.has(p.id));

  let selectedRows: typeof eligiblePool = [];
  let newShownIds: number[] = [];

  if (eligiblePool.length <= 10) {
    selectedRows = shuffle(eligiblePool);
    newShownIds = selectedRows.map((p) => p.id);
  } else if (unshown.length >= 10) {
    const shuffledUnshown = shuffle(unshown);
    selectedRows = shuffledUnshown.slice(0, 10);
    newShownIds = [...(shownPlayerIdsInCategory || []), ...selectedRows.map((p) => p.id)];
  } else {
    const shuffledUnshown = shuffle(unshown);
    const shuffledAlreadyShown = shuffle(alreadyShown);
    const needed = 10 - shuffledUnshown.length;
    const complement = shuffledAlreadyShown.slice(0, needed);
    selectedRows = [...shuffledUnshown, ...complement];
    newShownIds = selectedRows.map((p) => p.id);
  }

  const candidates: DraftCandidatePlayer[] = selectedRows.map((row) => ({
    id: row.id,
    standardName: row.canonicalName,
    englishName: row.englishName || '',
    aliases: row.aliases,
    primaryPosition: row.defaultPos || 'ST',
    isSuperstar: row.isSuperstar,
    avatarUrl: row.avatarUrl ?? null,
    avatarStatus: row.avatarStatus ?? 'APPROVED',
    avatarAuditReason: row.avatarAuditReason ?? null,
  }));

  return { candidates, shownPlayerIdsInCategory: newShownIds };
}

export const rollTenCandidatesForCategory = rollSixCandidatesForCategory;

export function getSuperstarDrawProbability(draftedCount: number): number {
  const clamped = Math.max(0, Math.min(10, Math.floor(draftedCount)));
  return Number((0.05 + clamped * 0.02).toFixed(4));
}

function pickWeightedTag<T extends { weight: number }>(pool: T[]): T {
  const totalWeight = pool.reduce((sum, t) => sum + (t.weight > 0 ? t.weight : 1), 0);
  let randomWeight = Math.random() * totalWeight;
  let selected = pool[0];
  for (const tag of pool) {
    const w = tag.weight > 0 ? tag.weight : 1;
    if (randomWeight < w) {
      selected = tag;
      break;
    }
    randomWeight -= w;
  }
  return selected;
}

function isSimulationBusy(): boolean {
  const runtime = getRuntimeSimulationStatus();
  return runtime.isSimulatingStage1 || runtime.isSimulatingStage2;
}

function checkSquadMutationAllowed(session: ReturnType<typeof getMatchSessionRow>): { error: string; message: string; status: number } | null {
  if (isSimulationBusy()) {
    return { status: 409, error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，无法修改阵容或选人' };
  }
  if (session.status === 'STAGE2_PLAYING') {
    return { status: 409, error: 'MATCH_IN_PLAYBACK', message: '比赛正在实况播放中，无法修改阵容或选人' };
  }
  if (session.status === 'FINISHED') {
    return { status: 409, error: 'MATCH_FINISHED', message: '比赛已完赛，请先完成结算再修改阵容或选人' };
  }
  return null;
}

export function handleDrawTag(_req: Request, res: Response) {
  const rawTeam = _req.body?.team || _req.body?.side;
  const team: 'champion' | 'challenger' =
    String(rawTeam).toLowerCase() === 'champion' ? 'champion' : 'challenger';
  const isReroll = Boolean(_req.body?.isReroll);
  const isRedeemSwap = Boolean(_req.body?.isRedeemSwap || _req.body?.isRedeem);
  const replacePlayerId =
    typeof _req.body?.replacePlayerId === 'number' ? _req.body.replacePlayerId : null;
  const forceNew = Boolean(_req.body?.forceNew);

  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  const db = getDb();
  const enabledTags = getAllTags(true);
  if (enabledTags.length === 0) {
    return res.status(400).json({ error: 'NO_ENABLED_TAGS', message: '词条池中没有已启用的词条' });
  }

  if (!isReroll && !forceNew && session.active_draft_session_json) {
    try {
      const existingSession = JSON.parse(session.active_draft_session_json) as ActiveDraftSession;
      if (existingSession.team === team) {
        let changed = false;
        if (existingSession.isRedeemSwap !== isRedeemSwap) {
          existingSession.isRedeemSwap = isRedeemSwap;
          changed = true;
        }
        if (replacePlayerId !== undefined && existingSession.replacePlayerId !== replacePlayerId) {
          existingSession.replacePlayerId = replacePlayerId;
          changed = true;
        }
        if (changed) {
          db.prepare('UPDATE match_session SET active_draft_session_json = ? WHERE id = 1').run(JSON.stringify(existingSession));
          broadcastState();
        }
        const currentTag = enabledTags.find((t) => t.id === existingSession.category?.id) || {
          id: existingSession.category.id,
          name: existingSession.category.name,
          description: existingSession.category.description,
          weight: 10,
          enabled: true,
        };
        return res.json({
          tag: currentTag,
          allEnabledTags: enabledTags,
          draftSession: existingSession,
          rerollQuotas: {
            champion: {
              categoryRerollsLeft: session.champion_tag_rerolls_left,
              playerRerollsLeft: session.champion_player_rerolls_left,
            },
            challenger: {
              categoryRerollsLeft: session.challenger_tag_rerolls_left,
              playerRerollsLeft: session.challenger_player_rerolls_left,
            },
          },
          state: buildPublicState(),
        });
      }
    } catch {}
  }

  let newChallTagRerolls = session.challenger_tag_rerolls_left;
  let newChampTagRerolls = session.champion_tag_rerolls_left;
  if (isReroll) {
    if (team === 'challenger') {
      newChallTagRerolls -= 1;
    } else {
      newChampTagRerolls -= 1;
    }
  }

  let previousCategoryId: number | null = null;
  if (isReroll && session.active_draft_session_json) {
    try {
      const prev = JSON.parse(session.active_draft_session_json) as ActiveDraftSession;
      previousCategoryId = prev.category?.id ?? null;
    } catch {}
  }

  const champTeam = JSON.parse(session.champion_team_json) as TeamConfiguration;
  const challTeam = JSON.parse(session.challenger_team_json) as TeamConfiguration;
  const targetTeam = team === 'champion' ? champTeam : challTeam;
  const limit = Number(getSetting('superstar_limit', '2'));
  const targetSuperstarsCount = targetTeam.players.filter(
    (p) => p.isSuperstar && (replacePlayerId == null || p.playerId !== replacePlayerId)
  ).length;
  const excludeSuperstars = targetSuperstarsCount >= limit;

  let champDrawnTags: string[] = [];
  let challDrawnTags: string[] = [];
  try {
    champDrawnTags = JSON.parse(session.champion_drawn_tags_json || '[]');
    if (!Array.isArray(champDrawnTags)) champDrawnTags = [];
  } catch {
    champDrawnTags = [];
  }
  try {
    challDrawnTags = JSON.parse(session.challenger_drawn_tags_json || '[]');
    if (!Array.isArray(challDrawnTags)) challDrawnTags = [];
  } catch {
    challDrawnTags = [];
  }
  const currentTeamDrawnTags = team === 'champion' ? champDrawnTags : challDrawnTags;

  const draftedCount = targetTeam.players.filter(
    (p) => replacePlayerId == null || p.playerId !== replacePlayerId
  ).length;

  const hasSuperstarInSquad =
    targetSuperstarsCount >= 1 ||
    targetTeam.players.some((p) => p.isSuperstar || isSuperstarCategoryName(p.drawnTag));
  const hasDrawnSuperstarBefore =
    hasSuperstarInSquad ||
    currentTeamDrawnTags.some((name) => isSuperstarCategoryName(name));

  const allCatalogPlayers = getCatalogPlayers();
  const hasAvailableSuperstar = allCatalogPlayers.some((p) => {
    if (!p.isSuperstar) return false;
    if (
      targetTeam.players.some(
        (tp) =>
          (replacePlayerId == null || tp.playerId !== replacePlayerId) &&
          (tp.playerId === p.id || tp.canonicalName.toLowerCase() === p.canonicalName.toLowerCase())
      )
    ) {
      return false;
    }
    if (
      team === 'challenger' &&
      champTeam.players.some(
        (cp) => cp.playerId === p.id || cp.canonicalName.toLowerCase() === p.canonicalName.toLowerCase()
      )
    ) {
      return false;
    }
    return true;
  });

  const superstarTag = enabledTags.find((t) => isSuperstarCategoryName(t.name));
  const normalEnabledTags = enabledTags.filter((t) => !isSuperstarCategoryName(t.name));

  const superstarEligible =
    Boolean(superstarTag) &&
    limit > 0 &&
    !excludeSuperstars &&
    !hasDrawnSuperstarBefore &&
    hasAvailableSuperstar &&
    !(isReroll && previousCategoryId != null && superstarTag?.id === previousCategoryId);

  const baseNormalPool =
    isReroll && previousCategoryId != null && normalEnabledTags.length > 1
      ? normalEnabledTags.filter((t) => t.id !== previousCategoryId)
      : normalEnabledTags;

  const usedNormalSet = new Set<string>(
    currentTeamDrawnTags.filter((name) => !isSuperstarCategoryName(name))
  );
  const unvisitedNormalPool = baseNormalPool.filter((t) => !usedNormalSet.has(t.name));
  const normalPool = unvisitedNormalPool.length > 0 ? unvisitedNormalPool : baseNormalPool;

  let selectedTag = enabledTags[0];
  if (normalPool.length === 0) {
    selectedTag = superstarTag || enabledTags[0];
  } else if (superstarEligible && superstarTag) {
    const superstarProb = getSuperstarDrawProbability(draftedCount);
    if (Math.random() < superstarProb) {
      selectedTag = superstarTag;
    } else {
      selectedTag = pickWeightedTag(normalPool);
    }
  } else {
    selectedTag = pickWeightedTag(normalPool);
  }

  let nextTeamDrawnTags: string[];
  if (isSuperstarCategoryName(selectedTag.name)) {
    nextTeamDrawnTags = currentTeamDrawnTags.includes(selectedTag.name)
      ? [...currentTeamDrawnTags]
      : [...currentTeamDrawnTags, selectedTag.name];
  } else if (unvisitedNormalPool.length === 0) {
    const preservedSuperstar = currentTeamDrawnTags.filter((name) => isSuperstarCategoryName(name));
    nextTeamDrawnTags = [...preservedSuperstar, selectedTag.name];
  } else {
    nextTeamDrawnTags = currentTeamDrawnTags.includes(selectedTag.name)
      ? [...currentTeamDrawnTags]
      : [...currentTeamDrawnTags, selectedTag.name];
  }
  const nextChampDrawnJson =
    team === 'champion' ? JSON.stringify(nextTeamDrawnTags) : (session.champion_drawn_tags_json || '[]');
  const nextChallDrawnJson =
    team === 'challenger' ? JSON.stringify(nextTeamDrawnTags) : (session.challenger_drawn_tags_json || '[]');

  const rolled = rollSixCandidatesForCategory(db, team, selectedTag.name, [], replacePlayerId);

  const draftSession: ActiveDraftSession = {
    team,
    isRedeemSwap,
    replacePlayerId,
    category: {
      id: selectedTag.id,
      name: selectedTag.name,
      description: selectedTag.description,
    },
    candidates: rolled.candidates,
    shownPlayerIdsInCategory: rolled.shownPlayerIdsInCategory,
  };

  db.prepare(`
    UPDATE match_session
    SET active_draft_session_json = ?,
        challenger_tag_rerolls_left = ?,
        champion_tag_rerolls_left = ?,
        champion_drawn_tags_json = ?,
        challenger_drawn_tags_json = ?
    WHERE id = 1
  `).run(
    JSON.stringify(draftSession),
    newChallTagRerolls,
    newChampTagRerolls,
    nextChampDrawnJson,
    nextChallDrawnJson
  );

  broadcastState();
  const pubState = buildPublicState();
  ensureAvatarsForPublicState(pubState);

  return res.json({
    tag: selectedTag,
    allEnabledTags: enabledTags,
    draftSession,
    rerollQuotas: {
      champion: {
        categoryRerollsLeft: newChampTagRerolls,
        playerRerollsLeft: session.champion_player_rerolls_left,
      },
      challenger: {
        categoryRerollsLeft: newChallTagRerolls,
        playerRerollsLeft: session.challenger_player_rerolls_left,
      },
    },
    state: pubState,
  });
}

matchRouter.post('/draw-tag', handleDrawTag);

matchRouter.post('/reroll-players', (req, res) => {
  const rawTeam = req.body?.team || req.body?.side;
  const team: 'champion' | 'challenger' =
    String(rawTeam).toLowerCase() === 'champion' ? 'champion' : 'challenger';

  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  if (!session.active_draft_session_json) {
    return res.status(400).json({ error: 'NO_ACTIVE_DRAFT_SESSION', message: '当前没有激活的选人会话' });
  }

  let draftSession: ActiveDraftSession;
  try {
    draftSession = JSON.parse(session.active_draft_session_json);
  } catch {
    return res.status(500).json({ error: 'INVALID_SESSION_DATA', message: '选人会话数据损坏' });
  }

  if (draftSession.team !== team) {
    return res.status(400).json({ error: 'TEAM_MISMATCH', message: '当前选人会话与操作队伍不一致' });
  }

  if (isSuperstarCategoryName(draftSession.category?.name)) {
    return res.status(400).json({
      error: 'SUPERSTAR_NO_PLAYER_REROLL',
      message: '抽到【超级球星】词条时球员唯一，不可重新随机球员，仅可重Roll词条',
    });
  }

  let newChallPlayerRerolls = session.challenger_player_rerolls_left;
  let newChampPlayerRerolls = session.champion_player_rerolls_left;
  if (team === 'challenger') {
    newChallPlayerRerolls -= 1;
  } else {
    newChampPlayerRerolls -= 1;
  }

  const db = getDb();
  const rolled = rollSixCandidatesForCategory(
    db,
    team,
    draftSession.category.name,
    draftSession.shownPlayerIdsInCategory,
    draftSession.replacePlayerId
  );

  draftSession.candidates = rolled.candidates;
  draftSession.shownPlayerIdsInCategory = rolled.shownPlayerIdsInCategory;

  db.prepare(`
    UPDATE match_session
    SET active_draft_session_json = ?,
        challenger_player_rerolls_left = ?,
        champion_player_rerolls_left = ?
    WHERE id = 1
  `).run(JSON.stringify(draftSession), newChallPlayerRerolls, newChampPlayerRerolls);

  broadcastState();
  const pubState = buildPublicState();
  ensureAvatarsForPublicState(pubState);

  return res.json({
    success: true,
    draftSession,
    rerollQuotas: {
      champion: {
        categoryRerollsLeft: session.champion_tag_rerolls_left,
        playerRerollsLeft: newChampPlayerRerolls,
      },
      challenger: {
        categoryRerollsLeft: session.challenger_tag_rerolls_left,
        playerRerollsLeft: newChallPlayerRerolls,
      },
    },
    state: pubState,
  });
});

const draftSessionContextSchema = z.object({
  team: z.enum(['champion', 'challenger', 'CHAMPION', 'CHALLENGER']).optional(),
  side: z.enum(['CHAMPION', 'CHALLENGER']).optional(),
  isRedeemSwap: z.boolean().optional(),
  isRedeem: z.boolean().optional(),
  replacePlayerId: z.number().int().nullable().optional(),
});

matchRouter.post('/draft-session-context', (req, res) => {
  const parsed = draftSessionContextSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: parsed.error.issues[0]?.message || '参数校验失败' });
  }
  const rawTeam = parsed.data.team || parsed.data.side;
  const team: 'champion' | 'challenger' =
    String(rawTeam).toLowerCase() === 'champion' ? 'champion' : 'challenger';
  const isRedeemSwap = Boolean(parsed.data.isRedeemSwap || parsed.data.isRedeem);
  const replacePlayerId = parsed.data.replacePlayerId ?? null;

  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  if (!session.active_draft_session_json) {
    return res.json({ success: true, updated: false, state: buildPublicState() });
  }

  try {
    const existingSession = JSON.parse(session.active_draft_session_json) as ActiveDraftSession;
    if (existingSession.team === team) {
      existingSession.isRedeemSwap = isRedeemSwap;
      existingSession.replacePlayerId = replacePlayerId;
      const db = getDb();
      db.prepare('UPDATE match_session SET active_draft_session_json = ? WHERE id = 1')
        .run(JSON.stringify(existingSession));
      broadcastState();
      const pubState = buildPublicState();
      ensureAvatarsForPublicState(pubState);
      return res.json({ success: true, updated: true, draftSession: existingSession, state: pubState });
    }
  } catch {
    return res.status(500).json({ error: 'INVALID_SESSION_DATA', message: '选人会话数据损坏' });
  }

  return res.json({ success: true, updated: false, state: buildPublicState() });
});

const assignPlayerSchema = z.object({
  side: z.enum(['CHAMPION', 'CHALLENGER']).optional(),
  team: z.enum(['champion', 'challenger', 'CHAMPION', 'CHALLENGER']).optional(),
  slotIndex: z.number().int().min(0).max(10).optional(),
  playerName: z.string().trim().optional(),
  playerId: z.number().int().optional(),
  drawnTag: z.string().optional(),
  attackGridId: z.string().optional(),
  defenseGridId: z.string().optional(),
  replacePlayerId: z.number().int().nullable().optional(),
  isRedeem: z.boolean().optional(),
  isRedeemSwap: z.boolean().optional(),
  enforceDraftCategory: z.boolean().optional(),
});

const updateLayoutSchema = z.object({
  side: z.enum(['CHAMPION', 'CHALLENGER']),
  managerName: z.string().optional(),
  attackTactic: z.enum([
    'HIGH_POSSESSION',
    'QUICK_COUNTER',
    'WING_OVERLOAD',
    'TIKI_TAKA',
    'DIRECT_LONG_BALL',
    'CORE_FREE_ROLE',
  ]).optional(),
  defenseTactic: z.enum([
    'GEGENPRESSING',
    'LOW_BLOCK',
    'ZONAL_MARKING',
    'MAN_MARKING',
    'MIDFIELD_CHOKE',
  ]).optional(),
  players: z.array(z.any()).optional(),
});

// POST /api/match/assign-player
matchRouter.post('/assign-player', (req, res) => {
  const parsed = assignPlayerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: parsed.error.issues[0]?.message || '参数校验失败' });
  }
  const rawSide = parsed.data.side;
  const rawTeam = parsed.data.team;
  if (!rawSide && !rawTeam) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '请指定队伍 (side 或 team)' });
  }
  const normalizedSide = rawSide
    ? (String(rawSide).toUpperCase() === 'CHAMPION' ? 'CHAMPION' : 'CHALLENGER')
    : undefined;
  const normalizedTeam = rawTeam
    ? (String(rawTeam).toUpperCase() === 'CHAMPION' ? 'CHAMPION' : 'CHALLENGER')
    : undefined;

  if (normalizedSide && normalizedTeam && normalizedSide !== normalizedTeam) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: 'side 与 team 指定的队伍不一致' });
  }
  const side: 'CHAMPION' | 'CHALLENGER' = (normalizedSide || normalizedTeam)!;

  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  const activeSession: ActiveDraftSession | null = session.active_draft_session_json
    ? JSON.parse(session.active_draft_session_json)
    : null;

  const sessionTeamMatches =
    activeSession != null &&
    (activeSession.team === 'champion' ? 'CHAMPION' : 'CHALLENGER') === side;

  if (parsed.data.team !== undefined) {
    const candidateMatches =
      sessionTeamMatches &&
      parsed.data.playerId != null &&
      activeSession!.candidates.some((c) => c.id === parsed.data.playerId);

    if (!sessionTeamMatches || !candidateMatches) {
      return res.status(409).json({
        error: 'DRAFT_SESSION_MISMATCH',
        message: '抽取会话已变化，请重新抽取',
      });
    }
  }

  const db = getDb();

  let playerId = parsed.data.playerId;
  let playerName = parsed.data.playerName?.trim() || '';
  if (!playerName && playerId != null) {
    const row = db.prepare('SELECT canonical_name FROM players_catalog WHERE id = ?').get(playerId) as
      | { canonical_name: string }
      | undefined;
    if (row) {
      playerName = row.canonical_name;
    }
  }
  if (!playerName) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '球员名称或ID不能为空' });
  }

  const resolved = resolvePlayerByNameOrAlias(playerName, playerId);

  if (resolved.ambiguousCandidates.length > 1 && playerId == null) {
    return res.status(409).json({
      error: 'AMBIGUOUS_PLAYER',
      message: '存在多名同名或同外号球星，请从下拉列表明确点选具体球员',
      candidates: resolved.ambiguousCandidates,
    });
  }

  const canonicalName = resolved.canonicalName;
  const isSuperstar = resolved.isSuperstar;

  if (parsed.data.enforceDraftCategory && sessionTeamMatches && activeSession) {
    if (isSuperstarCategoryName(activeSession.category?.name)) {
      if (!isSuperstar) {
        return res.status(400).json({
          error: 'CATEGORY_MISMATCH',
          message: '当前词条为【超级球星】，所选球员必须为超级巨星',
        });
      }
    } else {
      if (isSuperstar) {
        return res.status(400).json({
          error: 'CATEGORY_MISMATCH',
          message: '当前词条非【超级球星】，不可点名超级巨星',
        });
      }
      if (
        resolved.catalogPlayer &&
        !resolved.catalogPlayer.categoryTags?.includes(activeSession.category.name)
      ) {
        return res.status(400).json({
          error: 'CATEGORY_MISMATCH',
          message: `该球员不属于当前词条【${activeSession.category.name}】`,
        });
      }
    }
  }

  const champTeam = JSON.parse(session.champion_team_json) as TeamConfiguration;
  const challTeam = JSON.parse(session.challenger_team_json) as TeamConfiguration;
  const targetTeam = side === 'CHAMPION' ? champTeam : challTeam;

  let slotIndex = parsed.data.slotIndex;
  const replacePlayerId =
    parsed.data.replacePlayerId !== undefined
      ? parsed.data.replacePlayerId
      : (sessionTeamMatches ? activeSession?.replacePlayerId ?? null : null);

  if (slotIndex == null && replacePlayerId != null) {
    const existingPlayer = targetTeam.players.find((p) => p.playerId === replacePlayerId);
    if (existingPlayer) {
      slotIndex = existingPlayer.slotIndex;
    }
  }

  if (slotIndex == null) {
    const occupiedSlots = new Set(targetTeam.players.map((p) => p.slotIndex));
    for (let i = 0; i <= 10; i++) {
      if (!occupiedSlots.has(i)) {
        slotIndex = i;
        break;
      }
    }
  }

  if (slotIndex == null) {
    return res.status(400).json({
      error: 'SQUAD_FULL',
      message: '当前阵容已满编11人，请指定替换球员',
    });
  }

  if (side === 'CHALLENGER') {
    const inChampion = champTeam.players.some(
      (p) =>
        p.canonicalName.toLowerCase() === canonicalName.toLowerCase() ||
        (p.playerId != null && p.playerId === resolved.catalogPlayer?.id)
    );
    if (inChampion) {
      return res.status(400).json({
        error: 'DUPLICATE_WITH_CHAMPION',
        message: `禁选提示：【${canonicalName}】已在擂主阵容中，挑战者不可重复选用！`,
      });
    }
  }

  const inSelfTeam = targetTeam.players.some(
    (p) =>
      p.slotIndex !== slotIndex &&
      (p.canonicalName.toLowerCase() === canonicalName.toLowerCase() ||
        (p.playerId != null && p.playerId === resolved.catalogPlayer?.id))
  );
  if (inSelfTeam) {
    return res.status(400).json({
      error: 'DUPLICATE_IN_TEAM',
      message: `同队重复：【${canonicalName}】已在本队阵容中，不可重复选用！`,
    });
  }

  const limit = Number(getSetting('superstar_limit', '2'));
  const currentSuperstars = targetTeam.players.filter((p) => p.slotIndex !== slotIndex && p.isSuperstar).length;
  if (isSuperstar && currentSuperstars + 1 > limit) {
    return res.status(400).json({
      error: 'SUPERSTAR_LIMIT_EXCEEDED',
      message: `超巨超限：【${canonicalName}】属于超级巨星，当前队伍超巨名额已满（${limit}/${limit}）！`,
    });
  }

  let newRedeemDraws = session.champion_redeem_draws;
  const isRedeem = Boolean(
    parsed.data.isRedeem ||
    parsed.data.isRedeemSwap ||
    (sessionTeamMatches && activeSession?.isRedeemSwap)
  );
  if (side === 'CHAMPION' && isRedeem) {
    if (session.champion_redeem_draws <= 0) {
      return res.status(400).json({ error: 'NO_REDEEM_DRAWS', message: '当前没有可用的胜场换人次数' });
    }
    newRedeemDraws = session.champion_redeem_draws - 1;
  }

  const preferredPos = resolved.catalogPlayer?.defaultPos || 'ST';
  const attackGridId =
    (parsed.data.attackGridId as PitchGridId) ||
    resolveRecommendedSlotGrid(targetTeam.players, 'attack', preferredPos, slotIndex);
  const defenseGridId =
    (parsed.data.defenseGridId as PitchGridId) ||
    resolveRecommendedSlotGrid(targetTeam.players, 'defense', preferredPos, slotIndex);
  const drawnTag =
    (parsed.data.drawnTag && parsed.data.drawnTag.trim()) ||
    (sessionTeamMatches ? activeSession?.category?.name : undefined) ||
    resolved.catalogPlayer?.hintTags[0] ||
    '';

  const newPlayer: SquadPlayer = {
    slotIndex,
    playerId: resolved.catalogPlayer?.id ?? playerId,
    canonicalName,
    englishName: resolved.catalogPlayer?.englishName || '',
    drawnTag,
    isSuperstar,
    attackGridId: attackGridId as PitchGridId,
    defenseGridId: defenseGridId as PitchGridId,
    positionLabel: PITCH_GRID_MAP[attackGridId as PitchGridId]?.code || preferredPos,
    primaryPosition: preferredPos,
    avatarUrl: resolved.catalogPlayer?.avatarUrl ?? null,
    avatarStatus: resolved.catalogPlayer?.avatarStatus ?? 'APPROVED',
    avatarAuditReason: resolved.catalogPlayer?.avatarAuditReason ?? null,
  };

  const existingIdx = targetTeam.players.findIndex((p) => p.slotIndex === slotIndex);
  if (existingIdx >= 0) {
    targetTeam.players[existingIdx] = newPlayer;
  } else {
    targetTeam.players.push(newPlayer);
  }
  targetTeam.players.sort((a, b) => a.slotIndex - b.slotIndex);

  const nextDraftSessionJson = sessionTeamMatches ? null : session.active_draft_session_json;

  db.prepare(`
    UPDATE match_session
    SET champion_team_json = ?,
        challenger_team_json = ?,
        champion_redeem_draws = ?,
        active_draft_session_json = ?
    WHERE id = 1
  `).run(JSON.stringify(champTeam), JSON.stringify(challTeam), newRedeemDraws, nextDraftSessionJson);

  broadcastState();
  return res.json({ success: true, player: newPlayer, state: buildPublicState() });
});

// POST /api/match/skip-redeem
matchRouter.post('/skip-redeem', (_req, res) => {
  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  const db = getDb();
  if (session.champion_redeem_draws > 0) {
    db.prepare(
      'UPDATE match_session SET champion_redeem_draws = champion_redeem_draws - 1, active_draft_session_json = NULL WHERE id = 1'
    ).run();
  } else {
    db.prepare('UPDATE match_session SET active_draft_session_json = NULL WHERE id = 1').run();
  }
  broadcastState();
  return res.json({ success: true, state: buildPublicState() });
});

// PUT /api/match/team-layout
matchRouter.put('/team-layout', (req, res) => {
  const parsed = updateLayoutSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: parsed.error.issues[0]?.message || '参数校验失败' });
  }
  const { side, managerName, attackTactic, defenseTactic, players } = parsed.data;
  const session = getMatchSessionRow();
  const mutationBlock = checkSquadMutationAllowed(session);
  if (mutationBlock) {
    return res.status(mutationBlock.status).json({ error: mutationBlock.error, message: mutationBlock.message });
  }
  const champTeam = JSON.parse(session.champion_team_json) as TeamConfiguration;
  const challTeam = JSON.parse(session.challenger_team_json) as TeamConfiguration;
  const targetTeam = side === 'CHAMPION' ? champTeam : challTeam;

  if (managerName !== undefined) {
    targetTeam.managerName = managerName;
  }
  if (attackTactic !== undefined) {
    targetTeam.attackTactic = attackTactic;
  }
  if (defenseTactic !== undefined) {
    targetTeam.defenseTactic = defenseTactic;
  }
  if (Array.isArray(players)) {
    const attackGrids = new Set<string>();
    const defenseGrids = new Set<string>();
    for (const p of players) {
      if (p.attackGridId && attackGrids.has(p.attackGridId)) {
        return res.status(400).json({ error: 'GRID_OVERLAP', message: `进攻阵型中有两名球员重叠在同一个格子（${p.attackGridId}）！` });
      }
      if (p.attackGridId) attackGrids.add(p.attackGridId);
      if (p.defenseGridId && defenseGrids.has(p.defenseGridId)) {
        return res.status(400).json({ error: 'GRID_OVERLAP', message: `防守阵型中有两名球员重叠在同一个格子（${p.defenseGridId}）！` });
      }
      if (p.defenseGridId) defenseGrids.add(p.defenseGridId);
    }
    targetTeam.players = players;
  }

  const db = getDb();
  const champName = side === 'CHAMPION' && managerName !== undefined ? managerName : session.champion_name;
  const challName = side === 'CHALLENGER' && managerName !== undefined ? managerName : session.challenger_name;
  const champDrawnJson =
    side === 'CHAMPION' && Array.isArray(players) && players.length === 0
      ? '[]'
      : (session.champion_drawn_tags_json || '[]');
  const challDrawnJson =
    side === 'CHALLENGER' && Array.isArray(players) && players.length === 0
      ? '[]'
      : (session.challenger_drawn_tags_json || '[]');

  db.prepare(`
    UPDATE match_session
    SET champion_team_json = ?, challenger_team_json = ?, champion_name = ?, challenger_name = ?, champion_drawn_tags_json = ?, challenger_drawn_tags_json = ?
    WHERE id = 1
  `).run(JSON.stringify(champTeam), JSON.stringify(challTeam), champName, challName, champDrawnJson, challDrawnJson);

  broadcastState();
  return res.json({ success: true, state: buildPublicState() });
});

// POST /api/match/finish-playback
matchRouter.post('/finish-playback', (_req, res) => {
  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，无法标记完成' });
  }
  const session = getMatchSessionRow();
  if (session.status === 'FINISHED') {
    return res.json({ success: true, state: buildPublicState() });
  }
  if (session.status !== 'STAGE2_PLAYING') {
    return res.status(409).json({
      error: 'INVALID_STATUS',
      message: '比赛尚未进入实况播放阶段，无法标记完成',
    });
  }
  const db = getDb();
  db.prepare("UPDATE match_session SET status = 'FINISHED' WHERE id = 1").run();
  broadcastState();
  return res.json({ success: true, state: buildPublicState() });
});

// GET /api/match/history
matchRouter.get('/history', (_req, res) => {
  return res.json({ history: getMatchHistoryList(50) });
});

// POST /api/match/settle
matchRouter.post('/settle', (_req, res) => {
  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，无法结算' });
  }
  const session = getMatchSessionRow();
  if (session.status !== 'FINISHED') {
    return res.status(409).json({ error: 'MATCH_NOT_FINISHED', message: '正赛实况尚未播报完成，请完播后再进行结算' });
  }
  if (!session.stage1_result_json) {
    return res.status(400).json({ error: 'NO_STAGE1_RESULT', message: '尚未推演赛果，无法结算' });
  }

  const s1 = JSON.parse(session.stage1_result_json) as Stage1SimulationResult;
  const winner = s1.winner;
  const emptyChallengerTeam = createEmptyTeamConfig('待定挑战者');
  const db = getDb();
  const championStreakAfter = winner === 'CHAMPION' ? session.champion_streak + 1 : 1;

  insertMatchHistoryRecord({
    championName: session.champion_name,
    challengerName: session.challenger_name,
    winner,
    regularChampionScore: s1.regularTimeScore.champion,
    regularChallengerScore: s1.regularTimeScore.challenger,
    extraChampionScore: s1.extraTimeScore ? s1.extraTimeScore.champion : null,
    extraChallengerScore: s1.extraTimeScore ? s1.extraTimeScore.challenger : null,
    penaltyChampionScore: s1.penaltyScore ? s1.penaltyScore.champion : null,
    penaltyChallengerScore: s1.penaltyScore ? s1.penaltyScore.challenger : null,
    mvpPlayerName: s1.mvpPlayerName,
    championStreakAfter,
    tacticalSummary: s1.tacticalSummary || '',
    championTeamJson: session.champion_team_json,
    challengerTeamJson: session.challenger_team_json,
    stage1ResultJson: session.stage1_result_json,
    stage2NarrativeJson: session.stage2_narrative_json || null,
  });

  if (winner === 'CHAMPION') {
    const newStreak = session.champion_streak + 1;
    const newRedeemDraws = session.champion_redeem_draws + 1;
    db.prepare(`
      UPDATE match_session
      SET champion_streak = ?,
          champion_redeem_draws = ?,
          challenger_name = '待定挑战者',
          challenger_team_json = ?,
          stage1_result_json = NULL,
          stage2_narrative_json = NULL,
          status = 'DRAFTING',
          active_draft_session_json = NULL,
          challenger_tag_rerolls_left = 10,
          challenger_player_rerolls_left = 10,
          champion_tag_rerolls_left = 10,
          champion_player_rerolls_left = 10,
          challenger_drawn_tags_json = '[]'
      WHERE id = 1
    `).run(newStreak, newRedeemDraws, JSON.stringify(emptyChallengerTeam));
  } else {
    const challTeam = JSON.parse(session.challenger_team_json) as TeamConfiguration;
    const newChampName = session.challenger_name || '新擂主战队';
    challTeam.managerName = newChampName;
    db.prepare(`
      UPDATE match_session
      SET champion_name = ?,
          champion_streak = 1,
          champion_redeem_draws = 1,
          champion_team_json = ?,
          challenger_name = '待定挑战者',
          challenger_team_json = ?,
          stage1_result_json = NULL,
          stage2_narrative_json = NULL,
          status = 'DRAFTING',
          active_draft_session_json = NULL,
          challenger_tag_rerolls_left = 10,
          challenger_player_rerolls_left = 10,
          champion_tag_rerolls_left = 10,
          champion_player_rerolls_left = 10,
          champion_drawn_tags_json = ?,
          challenger_drawn_tags_json = '[]'
      WHERE id = 1
    `).run(
      newChampName,
      JSON.stringify(challTeam),
      JSON.stringify(emptyChallengerTeam),
      session.challenger_drawn_tags_json || '[]'
    );
  }

  broadcastState();
  return res.json({ success: true, state: buildPublicState() });
});
