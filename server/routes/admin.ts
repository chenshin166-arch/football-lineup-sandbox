import { Router } from 'express';
import { z } from 'zod';
import {
  deleteMatchHistoryRecord,
  getAllTags,
  getCatalogPlayers,
  getDb,
  getLlmConfigPublicStatus,
  getSetting,
  invalidateCatalogCache,
  mapPlayerRow,
  setSetting,
  type RawPlayerRow,
} from '../db/client.js';
import { createEmptyTeamConfig } from '../db/seed.js';
import { broadcastState } from '../services/sseHub.js';
import { evaluatePositionProficiency, type PitchGridId, type SquadPlayer, type TeamConfiguration } from '../../shared/types.js';
import { getPlayerProfile, getPlayerProfileOverrides } from '../services/playerProfiles.js';
import { loadProfileOverrides, saveProfileOverride } from '../services/profileSettings.js';
import { rebuildSinglePlayerAvatar } from '../services/avatarAuditService.js';
import {
  applyUpdate,
  checkForUpdates,
  getAppVersionInfo,
  getUpdateConfig,
  saveUpdateConfig,
} from '../services/updaterService.js';

export const adminRouter = Router();

// GET /api/admin/update/status
adminRouter.get('/update/status', (_req, res) => {
  return res.json({
    versionInfo: getAppVersionInfo(),
    config: getUpdateConfig(),
  });
});

// POST /api/admin/update/check
adminRouter.post('/update/check', async (_req, res) => {
  try {
    const result = await checkForUpdates();
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: 'UPDATE_CHECK_FAILED', message: err?.message || '检查更新失败' });
  }
});

// PUT /api/admin/update/config
adminRouter.put('/update/config', (req, res) => {
  const schema = z.object({
    sourceWorkspaceDir: z.string().optional(),
    remoteManifestUrl: z.string().optional(),
    gitBranch: z.string().optional(),
    autoBackupDb: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '更新渠道配置参数无效' });
  }
  const config = saveUpdateConfig(parsed.data);
  return res.json({ success: true, config, versionInfo: getAppVersionInfo() });
});

// POST /api/admin/update/apply
adminRouter.post('/update/apply', async (req, res) => {
  const schema = z.object({
    channel: z.enum(['git_source', 'remote_manifest', 'offline_zip']).optional(),
    gitPull: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '更新执行参数无效' });
  }
  try {
    const result = await applyUpdate(parsed.data);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ error: 'UPDATE_APPLY_FAILED', message: err?.message || '执行热更新失败' });
  }
});

adminRouter.get('/player-profiles', (req, res) => {
  loadProfileOverrides();
  const name = typeof req.query.name === 'string' ? req.query.name.trim() : '';
  if (!name) return res.json({ overrides: getPlayerProfileOverrides() });
  const catalogPlayer = getCatalogPlayers().find(p => p.canonicalName === name);
  const profile = getPlayerProfile({ canonicalName: name, primaryPosition: catalogPlayer?.defaultPos ?? 'CM', positionLabel: catalogPlayer?.defaultPos ?? 'CM',
    slotIndex: 0, drawnTag: '', isSuperstar: false, attackGridId: 'R2_C2', defenseGridId: 'R2_C2' });
  return res.json({ profile });
});

adminRouter.put('/player-profiles', (req, res) => {
  const input = z.object({ playerName: z.string().trim().min(1).max(100), profile: z.unknown() }).strict().safeParse(req.body);
  if (!input.success || input.data.profile === undefined || ['__proto__', 'constructor', 'prototype'].includes(input.data.playerName)) {
    return res.status(400).json({ error: 'INVALID_PROFILE', message: '请提供球员标准名与完整能力档案；profile=null 恢复默认档案' });
  }
  try {
    saveProfileOverride(input.data.playerName, input.data.profile);
    return res.json({ success: true });
  } catch {
    return res.status(400).json({ error: 'INVALID_PROFILE', message: '能力必须是 1～99 的数值，位置必须有效；现有档案未改变' });
  }
});

// GET /api/admin/superstars
adminRouter.get('/superstars', (_req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM players_catalog WHERE is_superstar = 1 ORDER BY id ASC')
    .all() as RawPlayerRow[];
  const superstarLimit = Number(getSetting('superstar_limit', '2'));
  return res.json({
    superstars: rows.map(mapPlayerRow),
    superstarLimit: Number.isFinite(superstarLimit) ? superstarLimit : 2,
  });
});

// POST /api/admin/superstars
adminRouter.post('/superstars', (req, res) => {
  const { playerName, superstarLimit } = req.body ?? {};
  const db = getDb();

  if (typeof superstarLimit === 'number') {
    const clamped = Math.max(0, Math.min(11, Math.floor(superstarLimit)));
    setSetting('superstar_limit', String(clamped));
    broadcastState();
    return res.json({ success: true, superstarLimit: clamped });
  }

  if (typeof playerName === 'string' && playerName.trim()) {
    const name = playerName.trim();
    const existing = db
      .prepare('SELECT * FROM players_catalog WHERE canonical_name = ?')
      .get(name) as RawPlayerRow | undefined;
    if (existing) {
      db.prepare('UPDATE players_catalog SET is_superstar = 1 WHERE id = ?').run(existing.id);
    } else {
      db.prepare(`
        INSERT INTO players_catalog (canonical_name, english_name, aliases, era, default_pos, hint_tags, is_superstar)
        VALUES (?, '', '[]', 'ACTIVE', 'ST', '[]', 1)
      `).run(name);
    }
    invalidateCatalogCache();
    broadcastState();
    return res.json({ success: true });
  }

  return res.status(400).json({ error: 'INVALID_INPUT', message: '请提供有效的球员名称或超巨名额上限' });
});

// DELETE /api/admin/superstars
adminRouter.delete('/superstars', (req, res) => {
  const { id, canonicalName } = req.body ?? {};
  const db = getDb();
  if (typeof id === 'number') {
    db.prepare('UPDATE players_catalog SET is_superstar = 0 WHERE id = ?').run(id);
  } else if (typeof canonicalName === 'string' && canonicalName.trim()) {
    db.prepare('UPDATE players_catalog SET is_superstar = 0 WHERE canonical_name = ?').run(canonicalName.trim());
  } else {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '请指定要移除超巨身份的球员' });
  }
  invalidateCatalogCache();
  broadcastState();
  return res.json({ success: true });
});

// POST /api/admin/avatars/:playerId/regenerate
adminRouter.post('/avatars/:playerId/regenerate', (req, res) => {
  const playerId = Number(req.params.playerId);
  if (!Number.isInteger(playerId) || playerId <= 0) {
    return res.status(400).json({ error: 'INVALID_ID', message: '无效的球员 ID' });
  }
  const db = getDb();
  const existing = db.prepare('SELECT id, canonical_name FROM players_catalog WHERE id = ?').get(playerId);
  if (!existing) {
    return res.status(404).json({ error: 'PLAYER_NOT_FOUND', message: '未找到该球员' });
  }

  const reasonSchema = z.enum(['WRONG_PERSON', 'WEARING_SUIT', 'NOT_HUMAN']).optional();
  const bodyParsed = z.object({ reason: reasonSchema }).safeParse(req.body ?? {});
  const reasonHint = bodyParsed.success ? bodyParsed.data.reason : undefined;

  const reasonDesc =
    reasonHint === 'WRONG_PERSON'
      ? '用户手动标记：同名错人/张冠李戴'
      : reasonHint === 'WEARING_SUIT'
      ? '用户手动标记：身穿西装或日常便服'
      : reasonHint === 'NOT_HUMAN'
      ? '用户手动标记：非真实人像静物'
      : '用户手动标记错图，请求重新抓取';

  db.prepare("UPDATE players_catalog SET avatar_status = 'MANUAL_FLAGGED', avatar_audit_reason = ? WHERE id = ?").run(
    reasonDesc,
    playerId
  );

  invalidateCatalogCache();
  broadcastState();

  void rebuildSinglePlayerAvatar(playerId, { reasonHint }).catch(() => {});
  return res.json({ success: true, status: 'REBUILDING', message: '已标记为 MANUAL_FLAGGED，正在后台重新抓取比赛球衣头像', playerId, reason: reasonHint });
});

// GET /api/admin/tags
adminRouter.get('/tags', (_req, res) => {
  return res.json({ tags: getAllTags(false) });
});

// POST /api/admin/tags
adminRouter.post('/tags', (req, res) => {
  const schema = z.object({
    name: z.string().trim().min(1, '词条名称不能为空'),
    description: z.string().default(''),
    weight: z.number().int().min(1).default(10),
    enabled: z.boolean().default(true),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: parsed.error.issues[0]?.message });
  }
  const { name, description, weight, enabled } = parsed.data;
  const db = getDb();
  const info = db
    .prepare('INSERT INTO draw_tags (name, description, weight, enabled) VALUES (?, ?, ?, ?)')
    .run(name, description, weight, enabled ? 1 : 0);
  broadcastState();
  return res.json({ success: true, tag: { id: Number(info.lastInsertRowid), name, description, weight, enabled } });
});

// PUT /api/admin/tags/:id
adminRouter.put('/tags/:id', (req, res) => {
  const tagId = Number(req.params.id);
  const db = getDb();
  const existing = db.prepare('SELECT * FROM draw_tags WHERE id = ?').get(tagId) as
    | { id: number; name: string; description: string; weight: number; enabled: number }
    | undefined;
  if (!existing) {
    return res.status(404).json({ error: 'TAG_NOT_FOUND', message: '词条不存在' });
  }
  const name = typeof req.body.name === 'string' && req.body.name.trim() ? req.body.name.trim() : existing.name;
  const description = typeof req.body.description === 'string' ? req.body.description : existing.description;
  const weight = typeof req.body.weight === 'number' && req.body.weight > 0 ? req.body.weight : existing.weight;
  const enabled = typeof req.body.enabled === 'boolean' ? (req.body.enabled ? 1 : 0) : existing.enabled;

  db.prepare('UPDATE draw_tags SET name = ?, description = ?, weight = ?, enabled = ? WHERE id = ?').run(
    name,
    description,
    weight,
    enabled,
    tagId
  );
  broadcastState();
  return res.json({ success: true });
});

// DELETE /api/admin/tags/:id
adminRouter.delete('/tags/:id', (req, res) => {
  const tagId = Number(req.params.id);
  const db = getDb();
  db.prepare('DELETE FROM draw_tags WHERE id = ?').run(tagId);
  broadcastState();
  return res.json({ success: true });
});

// PUT /api/admin/llm-config
adminRouter.put('/llm-config', (req, res) => {
  const schema = z.object({
    baseUrl: z.string().trim().min(1),
    model: z.string().trim().min(1),
    apiKey: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: 'LLM配置参数无效' });
  }
  const { baseUrl, model, apiKey } = parsed.data;
  setSetting('llm_base_url', baseUrl);
  setSetting('llm_model', model);
  if (apiKey !== undefined) {
    setSetting('llm_api_key', apiKey.trim());
  }
  broadcastState();
  return res.json({ success: true, llmConfig: getLlmConfigPublicStatus() });
});

const DEMO_FORMATION_POSITIONS: { slotIndex: number; attackGrid: PitchGridId; defenseGrid: PitchGridId; label: string }[] = [
  { slotIndex: 0, attackGrid: 'GK', defenseGrid: 'GK', label: 'GK' },
  { slotIndex: 1, attackGrid: 'R4_C0', defenseGrid: 'R4_C0', label: 'LB' },
  { slotIndex: 2, attackGrid: 'R4_C1', defenseGrid: 'R4_C1', label: 'LCB' },
  { slotIndex: 3, attackGrid: 'R4_C3', defenseGrid: 'R4_C3', label: 'RCB' },
  { slotIndex: 4, attackGrid: 'R4_C4', defenseGrid: 'R4_C4', label: 'RB' },
  { slotIndex: 5, attackGrid: 'R3_C2', defenseGrid: 'R3_C2', label: 'CDM' },
  { slotIndex: 6, attackGrid: 'R2_C1', defenseGrid: 'R3_C1', label: 'LCM' },
  { slotIndex: 7, attackGrid: 'R2_C3', defenseGrid: 'R3_C3', label: 'RCM' },
  { slotIndex: 8, attackGrid: 'R0_C0', defenseGrid: 'R2_C0', label: 'LW' },
  { slotIndex: 9, attackGrid: 'R0_C2', defenseGrid: 'R1_C2', label: 'ST' },
  { slotIndex: 10, attackGrid: 'R0_C4', defenseGrid: 'R2_C4', label: 'RW' },
];

// POST /api/admin/fill-demo-squads
adminRouter.post('/fill-demo-squads', (_req, res) => {
  const db = getDb();
  const allPlayers = getCatalogPlayers();
  const superstarLimit = Math.max(0, Math.min(11, Number(getSetting('superstar_limit', '2'))));

  const superstars = allPlayers.filter((p) => p.isSuperstar);
  const normalPlayers = allPlayers.filter((p) => !p.isSuperstar);

  const usedPlayerIds = new Set<number>();

  const buildBalancedSquad = (teamSuperstars: typeof superstars): SquadPlayer[] => {
    const assignedBySlot = new Map<number, (typeof allPlayers)[number]>();
    for (const s of teamSuperstars) {
      let bestSlot = -1;
      let bestMult = -1;
      for (const pos of DEMO_FORMATION_POSITIONS) {
        if (assignedBySlot.has(pos.slotIndex)) continue;
        const prof = evaluatePositionProficiency(s.defaultPos || 'ST', pos.attackGrid);
        if (prof.score > bestMult) {
          bestMult = prof.score;
          bestSlot = pos.slotIndex;
        }
      }
      if (bestSlot >= 0) {
        assignedBySlot.set(bestSlot, s);
        usedPlayerIds.add(s.id);
      }
    }

    for (const pos of DEMO_FORMATION_POSITIONS) {
      if (assignedBySlot.has(pos.slotIndex)) continue;
      let bestCand: (typeof allPlayers)[number] | undefined;
      let bestScore = -1;
      for (const cand of normalPlayers) {
        if (usedPlayerIds.has(cand.id)) continue;
        const prof = evaluatePositionProficiency(cand.defaultPos || 'CM', pos.attackGrid);
        const exactMatchBonus = (cand.defaultPos || '').toUpperCase() === pos.label.toUpperCase() ? 25 : 0;
        const score = prof.score + exactMatchBonus;
        if (score > bestScore) {
          bestScore = score;
          bestCand = cand;
        }
      }
      const chosen = bestCand ?? normalPlayers.find((c) => !usedPlayerIds.has(c.id)) ?? allPlayers[0];
      assignedBySlot.set(pos.slotIndex, chosen);
      usedPlayerIds.add(chosen.id);
    }

    return DEMO_FORMATION_POSITIONS.map((pos) => {
      const p = assignedBySlot.get(pos.slotIndex)!;
      return {
        slotIndex: pos.slotIndex,
        playerId: p.id,
        canonicalName: p.canonicalName,
        englishName: p.englishName || '',
        drawnTag: p.hintTags[0] || '豪华阵容',
        isSuperstar: p.isSuperstar,
        attackGridId: pos.attackGrid,
        defenseGridId: pos.defenseGrid,
        positionLabel: pos.label,
        primaryPosition: p.defaultPos || pos.label,
        avatarUrl: p.avatarUrl ?? null,
      };
    });
  };

  const champSuperstars = superstars.slice(0, superstarLimit);
  const challSuperstars = superstars.slice(superstarLimit, superstarLimit * 2);
  const champPlayers = buildBalancedSquad(champSuperstars);
  const challPlayers = buildBalancedSquad(challSuperstars);

  const champTeam: TeamConfiguration = {
    managerName: '擂主战队',
    attackTactic: 'HIGH_POSSESSION',
    defenseTactic: 'GEGENPRESSING',
    players: champPlayers,
  };

  const challTeam: TeamConfiguration = {
    managerName: '挑战者战队',
    attackTactic: 'QUICK_COUNTER',
    defenseTactic: 'LOW_BLOCK',
    players: challPlayers,
  };

  db.prepare(`
    UPDATE match_session
    SET champion_team_json = ?,
        challenger_team_json = ?,
        champion_name = '擂主战队',
        challenger_name = '挑战者战队',
        stage1_result_json = NULL,
        stage2_narrative_json = NULL,
        status = 'DRAFTING',
        active_draft_session_json = NULL,
        champion_drawn_tags_json = '[]',
        challenger_drawn_tags_json = '[]'
    WHERE id = 1
  `).run(JSON.stringify(champTeam), JSON.stringify(challTeam));

  broadcastState();
  return res.json({ success: true });
});

// DELETE /api/admin/history/:id
adminRouter.delete('/history/:id', (req, res) => {
  const id = Number(req.params.id);
  deleteMatchHistoryRecord(id);
  return res.json({ success: true });
});

// POST /api/admin/reset-match
adminRouter.post('/reset-match', (_req, res) => {
  const db = getDb();
  const champTeam = createEmptyTeamConfig('擂主战队');
  const challTeam = createEmptyTeamConfig('挑战者战队');
  db.prepare(`
    UPDATE match_session
    SET champion_name = '擂主战队',
        champion_streak = 0,
        champion_redeem_draws = 0,
        challenger_name = '挑战者战队',
        champion_team_json = ?,
        challenger_team_json = ?,
        stage1_result_json = NULL,
        stage2_narrative_json = NULL,
        status = 'DRAFTING',
        active_draft_session_json = NULL,
        challenger_tag_rerolls_left = 10,
        challenger_player_rerolls_left = 10,
        champion_tag_rerolls_left = 10,
        champion_player_rerolls_left = 10,
        champion_drawn_tags_json = '[]',
        challenger_drawn_tags_json = '[]'
    WHERE id = 1
  `).run(JSON.stringify(champTeam), JSON.stringify(challTeam));

  broadcastState();
  return res.json({ success: true });
});
