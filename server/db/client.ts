import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type {
  ActiveDraftSession,
  AdminMatchState,
  AvatarAuditStatus,
  DrawTagItem,
  LlmConfigPublicStatus,
  MatchHistoryRecord,
  MatchStatus,
  PlayerCatalogItem,
  PostMatchStatistics,
  PublicMatchFinalReport,
  PublicMatchState,
  RerollQuotaState,
  Stage1SimulationResult,
  Stage2MatchNarrative,
  TeamConfiguration,
} from '../../shared/types.js';
import { SUPERSTAR_TAG_NAME } from '../../shared/types.js';
import {
  computeCategoryTagsForPlayer,
  createEmptyTeamConfig,
  DEFAULT_SUPERSTAR_NAMES,
  INITIAL_DRAW_TAGS,
  INITIAL_PLAYERS_CATALOG,
} from './seed.js';
import { buildPostMatchStatistics } from '../services/postMatchStatistics.js';

const FALLBACK_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS draw_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  weight INTEGER DEFAULT 10,
  enabled INTEGER DEFAULT 1
);
CREATE TABLE IF NOT EXISTS players_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_name TEXT NOT NULL UNIQUE,
  english_name TEXT DEFAULT '',
  aliases TEXT DEFAULT '[]',
  era TEXT DEFAULT 'ACTIVE',
  default_pos TEXT DEFAULT 'ST',
  avatar_url TEXT DEFAULT NULL,
  avatar_status TEXT NOT NULL DEFAULT 'PENDING',
  avatar_audit_reason TEXT DEFAULT NULL,
  avatar_retry_count INTEGER NOT NULL DEFAULT 0,
  hint_tags TEXT DEFAULT '[]',
  is_superstar INTEGER DEFAULT 0,
  category_tags_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS match_session (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  champion_name TEXT NOT NULL DEFAULT '待定擂主',
  champion_streak INTEGER NOT NULL DEFAULT 0,
  champion_redeem_draws INTEGER NOT NULL DEFAULT 0,
  challenger_name TEXT NOT NULL DEFAULT '待定挑战者',
  champion_team_json TEXT NOT NULL,
  challenger_team_json TEXT NOT NULL,
  stage1_result_json TEXT DEFAULT NULL,
  stage2_narrative_json TEXT DEFAULT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFTING',
  active_draft_session_json TEXT DEFAULT NULL,
  challenger_tag_rerolls_left INTEGER NOT NULL DEFAULT 10,
  challenger_player_rerolls_left INTEGER NOT NULL DEFAULT 10,
  champion_tag_rerolls_left INTEGER NOT NULL DEFAULT 10,
  champion_player_rerolls_left INTEGER NOT NULL DEFAULT 10,
  champion_drawn_tags_json TEXT NOT NULL DEFAULT '[]',
  challenger_drawn_tags_json TEXT NOT NULL DEFAULT '[]'
);
CREATE TABLE IF NOT EXISTS match_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  champion_name TEXT NOT NULL,
  challenger_name TEXT NOT NULL,
  winner TEXT NOT NULL,
  regular_champion_score INTEGER NOT NULL,
  regular_challenger_score INTEGER NOT NULL,
  extra_champion_score INTEGER DEFAULT NULL,
  extra_challenger_score INTEGER DEFAULT NULL,
  penalty_champion_score INTEGER DEFAULT NULL,
  penalty_challenger_score INTEGER DEFAULT NULL,
  mvp_player_name TEXT NOT NULL,
  champion_streak_after INTEGER NOT NULL DEFAULT 1,
  tactical_summary TEXT NOT NULL DEFAULT '',
  champion_team_json TEXT NOT NULL,
  challenger_team_json TEXT NOT NULL,
  stage1_result_json TEXT NOT NULL,
  stage2_narrative_json TEXT DEFAULT NULL
);
`;

let dbInstance: Database.Database | null = null;

const runtimeStatus = {
  isSimulatingStage1: false,
  isSimulatingStage2: false,
  lastSimulationError: null as string | null,
};

export function getRuntimeSimulationStatus() {
  return { ...runtimeStatus };
}

export function setRuntimeSimulationStatus(patch: Partial<typeof runtimeStatus>) {
  Object.assign(runtimeStatus, patch);
}

export function getDb(): Database.Database {
  if (dbInstance) return dbInstance;

  const dataDir = path.resolve('server/data');
  mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'sandbox.sqlite');
  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  const schemaPath = path.resolve('server/db/schema.sql');
  const schemaSql = existsSync(schemaPath)
    ? readFileSync(schemaPath, 'utf8')
    : FALLBACK_SCHEMA_SQL;
  db.exec(schemaSql);

  const cols = db.prepare('PRAGMA table_info(players_catalog)').all() as { name: string }[];
  if (!cols.some((c) => c.name === 'avatar_url')) {
    db.exec('ALTER TABLE players_catalog ADD COLUMN avatar_url TEXT DEFAULT NULL');
  }
  if (!cols.some((c) => c.name === 'avatar_status')) {
    db.exec("ALTER TABLE players_catalog ADD COLUMN avatar_status TEXT NOT NULL DEFAULT 'PENDING'");
    db.exec("UPDATE players_catalog SET avatar_status = 'APPROVED' WHERE avatar_url IS NOT NULL AND avatar_url != ''");
  }
  if (!cols.some((c) => c.name === 'avatar_audit_reason')) {
    db.exec('ALTER TABLE players_catalog ADD COLUMN avatar_audit_reason TEXT DEFAULT NULL');
  }
  if (!cols.some((c) => c.name === 'avatar_retry_count')) {
    db.exec('ALTER TABLE players_catalog ADD COLUMN avatar_retry_count INTEGER NOT NULL DEFAULT 0');
  }
  if (!cols.some((c) => c.name === 'category_tags_json')) {
    db.exec("ALTER TABLE players_catalog ADD COLUMN category_tags_json TEXT NOT NULL DEFAULT '[]'");
  }

  const sessionCols = db.prepare('PRAGMA table_info(match_session)').all() as { name: string }[];
  if (!sessionCols.some((c) => c.name === 'active_draft_session_json')) {
    db.exec('ALTER TABLE match_session ADD COLUMN active_draft_session_json TEXT DEFAULT NULL');
  }
  if (!sessionCols.some((c) => c.name === 'challenger_tag_rerolls_left')) {
    db.exec('ALTER TABLE match_session ADD COLUMN challenger_tag_rerolls_left INTEGER NOT NULL DEFAULT 10');
  }
  if (!sessionCols.some((c) => c.name === 'challenger_player_rerolls_left')) {
    db.exec('ALTER TABLE match_session ADD COLUMN challenger_player_rerolls_left INTEGER NOT NULL DEFAULT 10');
  }
  if (!sessionCols.some((c) => c.name === 'champion_tag_rerolls_left')) {
    db.exec('ALTER TABLE match_session ADD COLUMN champion_tag_rerolls_left INTEGER NOT NULL DEFAULT 10');
  }
  if (!sessionCols.some((c) => c.name === 'champion_player_rerolls_left')) {
    db.exec('ALTER TABLE match_session ADD COLUMN champion_player_rerolls_left INTEGER NOT NULL DEFAULT 10');
  }
  if (!sessionCols.some((c) => c.name === 'champion_drawn_tags_json')) {
    db.exec("ALTER TABLE match_session ADD COLUMN champion_drawn_tags_json TEXT NOT NULL DEFAULT '[]'");
  }
  if (!sessionCols.some((c) => c.name === 'challenger_drawn_tags_json')) {
    db.exec("ALTER TABLE match_session ADD COLUMN challenger_drawn_tags_json TEXT NOT NULL DEFAULT '[]'");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS match_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
      champion_name TEXT NOT NULL,
      challenger_name TEXT NOT NULL,
      winner TEXT NOT NULL,
      regular_champion_score INTEGER NOT NULL,
      regular_challenger_score INTEGER NOT NULL,
      extra_champion_score INTEGER DEFAULT NULL,
      extra_challenger_score INTEGER DEFAULT NULL,
      penalty_champion_score INTEGER DEFAULT NULL,
      penalty_challenger_score INTEGER DEFAULT NULL,
      mvp_player_name TEXT NOT NULL,
      champion_streak_after INTEGER NOT NULL DEFAULT 1,
      tactical_summary TEXT NOT NULL DEFAULT '',
      champion_team_json TEXT NOT NULL,
      challenger_team_json TEXT NOT NULL,
      stage1_result_json TEXT NOT NULL,
      stage2_narrative_json TEXT DEFAULT NULL
    );
  `);

  seedDatabaseIfNeeded(db);
  dbInstance = db;
  return db;
}

function seedDatabaseIfNeeded(db: Database.Database): void {
  const upsertSetting = db.prepare(
    'INSERT OR IGNORE INTO system_settings (key, value) VALUES (?, ?)'
  );
  const insertTag = db.prepare(
    'INSERT OR IGNORE INTO draw_tags (name, description, weight, enabled) VALUES (?, ?, ?, ?)'
  );
  const insertPlayer = db.prepare(`
    INSERT OR IGNORE INTO players_catalog
    (canonical_name, english_name, aliases, era, default_pos, hint_tags, is_superstar)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  const tx = db.transaction(() => {
    upsertSetting.run('superstar_limit', '2');
    upsertSetting.run('llm_base_url', 'https://api.openai.com/v1');
    upsertSetting.run('llm_api_key', '');
    upsertSetting.run('llm_model', 'gpt-4o');

    const expectedTagsVersion = 'v4_expanded_tags_38';
    const tagsVersionRow = db
      .prepare('SELECT value FROM system_settings WHERE key = ?')
      .get('draw_tags_version') as { value: string } | undefined;
    const tagCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM draw_tags').get() as { cnt: number }
    ).cnt;
    if (tagCount === 0 || tagsVersionRow?.value !== expectedTagsVersion) {
      for (const tag of INITIAL_DRAW_TAGS) {
        insertTag.run(tag.name, tag.description, tag.weight, tag.enabled);
        if (tag.name === SUPERSTAR_TAG_NAME) {
          db.prepare('UPDATE draw_tags SET description = ? WHERE name = ?').run(tag.description, tag.name);
        }
      }
      db.prepare(
        'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      ).run('draw_tags_version', expectedTagsVersion);
      db.prepare("UPDATE players_catalog SET category_tags_json = '[]'").run();
    }

    const sessionRow = db.prepare('SELECT id FROM match_session WHERE id = 1').get();
    if (!sessionRow) {
      const champTeam = createEmptyTeamConfig('擂主战队');
      const challTeam = createEmptyTeamConfig('挑战者战队');
      db.prepare(`
        INSERT INTO match_session
        (id, champion_name, champion_streak, champion_redeem_draws, challenger_name, champion_team_json, challenger_team_json, status)
        VALUES (1, '擂主战队', 0, 0, '挑战者战队', ?, ?, 'DRAFTING')
      `).run(JSON.stringify(champTeam), JSON.stringify(challTeam));
    }
  });

  tx();

  const playerCount = (
    db.prepare('SELECT COUNT(*) as cnt FROM players_catalog').get() as { cnt: number }
  ).cnt;
  const minPlayerIdRow = db
    .prepare('SELECT MIN(id) as minId FROM players_catalog')
    .get() as { minId: number | null } | undefined;
  const catalogVersionRow = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get('catalog_version') as { value: string } | undefined;
  const expectedCatalogVersion = 'v4_curated_732_traits';
  const fullCatalogSqlPath = path.resolve('server/db/players_catalog_1000.sql');
  const needsCatalogReload =
    playerCount < 700 ||
    (minPlayerIdRow?.minId != null && minPlayerIdRow.minId > 1) ||
    catalogVersionRow?.value !== expectedCatalogVersion;
  if (needsCatalogReload && existsSync(fullCatalogSqlPath)) {
    db.exec("DELETE FROM players_catalog; DELETE FROM sqlite_sequence WHERE name = 'players_catalog';");
    db.exec(readFileSync(fullCatalogSqlPath, 'utf8'));
    db.prepare(
      "UPDATE players_catalog SET avatar_status = 'APPROVED' WHERE avatar_url IS NOT NULL AND avatar_url != '' AND avatar_status = 'PENDING'"
    ).run();
    db.prepare(
      'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run('catalog_version', expectedCatalogVersion);
    db.prepare('DELETE FROM system_settings WHERE key = ?').run('superstar_roster_v2_8legends');
    db.prepare('UPDATE match_session SET active_draft_session_json = NULL WHERE id = 1').run();
  } else if (playerCount === 0) {
    const fallbackTx = db.transaction(() => {
      for (const p of INITIAL_PLAYERS_CATALOG) {
        insertPlayer.run(
          p.canonicalName,
          p.englishName,
          JSON.stringify(p.aliases),
          p.era,
          p.defaultPos,
          JSON.stringify(p.hintTags),
          p.isSuperstar
        );
      }
    });
    fallbackTx();
  }

  const migrated8Legends = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get('superstar_roster_v2_8legends') as { value: string } | undefined;
  const migratedAvatarStatus = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get('avatar_status_v1_migrated') as { value: string } | undefined;
  if (migratedAvatarStatus?.value !== '1') {
    db.prepare(
      "UPDATE players_catalog SET avatar_status = 'APPROVED' WHERE avatar_url IS NOT NULL AND avatar_url != '' AND avatar_status = 'PENDING'"
    ).run();
    db.prepare(
      'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
    ).run('avatar_status_v1_migrated', '1');
  }
  if (!migrated8Legends || migrated8Legends.value !== '1') {
    const placeholders = DEFAULT_SUPERSTAR_NAMES.map(() => '?').join(', ');
    const migrateTx = db.transaction(() => {
      db.prepare('UPDATE players_catalog SET is_superstar = 0').run();
      db.prepare(
        `UPDATE players_catalog SET is_superstar = 1 WHERE canonical_name IN (${placeholders})`
      ).run(...DEFAULT_SUPERSTAR_NAMES);
      db.prepare(
        'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
      ).run('superstar_roster_v2_8legends', '1');
    });
    migrateTx();
  }

  const emptyCategoryRows = db
    .prepare(
      "SELECT id, canonical_name, hint_tags, era, default_pos, is_superstar FROM players_catalog WHERE category_tags_json = '[]' OR category_tags_json IS NULL"
    )
    .all() as {
    id: number;
    canonical_name: string;
    hint_tags: string;
    era: string;
    default_pos: string;
    is_superstar: number;
  }[];

  if (emptyCategoryRows.length > 0) {
    const updateCatStmt = db.prepare(
      'UPDATE players_catalog SET category_tags_json = ? WHERE id = ?'
    );
    const backfillTx = db.transaction(() => {
      for (const r of emptyCategoryRows) {
        let hintTags: string[] = [];
        try {
          hintTags = JSON.parse(r.hint_tags || '[]');
        } catch {
          hintTags = [];
        }
        const tags = computeCategoryTagsForPlayer(
          hintTags,
          r.era,
          r.default_pos,
          r.canonical_name,
          Boolean(r.is_superstar)
        );
        updateCatStmt.run(JSON.stringify(tags), r.id);
      }
    });
    backfillTx();
  }

  db.prepare("UPDATE players_catalog SET avatar_url = NULL WHERE avatar_url = ''").run();
  const avatarDirs = [
    path.resolve('public/avatars/players'),
    path.resolve('dist/client/avatars/players'),
    path.resolve('server/data/avatars'),
  ].filter((dir) => existsSync(dir));
  if (avatarDirs.length > 0) {
    const updateAvatarStmt = db.prepare(
      "UPDATE players_catalog SET avatar_url = ? WHERE id = ? AND (avatar_url IS NULL OR avatar_url = '') AND avatar_status IN ('PENDING', 'APPROVED')"
    );
    const avatarTx = db.transaction(() => {
      for (const dir of avatarDirs) {
        for (const file of readdirSync(dir)) {
          const m = /^(\d+)\.webp$/i.exec(file);
          if (m) {
            const id = Number(m[1]);
            updateAvatarStmt.run(`/avatars/players/${id}.webp`, id);
          }
        }
      }
    });
    avatarTx();
  }
}

export function getSetting(key: string, defaultValue = ''): string {
  const db = getDb();
  const row = db
    .prepare('SELECT value FROM system_settings WHERE key = ?')
    .get(key) as { value: string } | undefined;
  return row ? row.value : defaultValue;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    'INSERT INTO system_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export interface RawPlayerRow {
  id: number;
  canonical_name: string;
  english_name: string;
  aliases: string;
  era: string;
  default_pos: string;
  avatar_url?: string;
  avatar_status?: string;
  avatar_audit_reason?: string | null;
  avatar_retry_count?: number;
  hint_tags: string;
  is_superstar: number;
  category_tags_json?: string;
}

export function mapPlayerRow(row: RawPlayerRow): PlayerCatalogItem {
  let aliases: string[] = [];
  let hintTags: string[] = [];
  let categoryTags: string[] = [];
  try {
    aliases = JSON.parse(row.aliases || '[]');
  } catch {
    aliases = [];
  }
  try {
    hintTags = JSON.parse(row.hint_tags || '[]');
  } catch {
    hintTags = [];
  }
  try {
    categoryTags = JSON.parse(row.category_tags_json || '[]');
  } catch {
    categoryTags = [];
  }
  const isSuper = Boolean(row.is_superstar);
  const normalizedCategoryTags = Array.isArray(categoryTags)
    ? categoryTags.filter((t) => t !== SUPERSTAR_TAG_NAME)
    : [];
  if (isSuper) {
    normalizedCategoryTags.push(SUPERSTAR_TAG_NAME);
  }
  const avatarStatus = (row.avatar_status || 'PENDING') as AvatarAuditStatus;
  const rawAvatarUrl = row.avatar_url && row.avatar_url.trim() ? row.avatar_url.trim() : null;
  const effectiveAvatarUrl = avatarStatus === 'APPROVED' ? rawAvatarUrl : null;
  return {
    id: row.id,
    canonicalName: row.canonical_name,
    englishName: row.english_name || '',
    aliases: Array.isArray(aliases) ? aliases : [],
    era: row.era === 'LEGEND' ? 'LEGEND' : 'ACTIVE',
    defaultPos: row.default_pos || 'ST',
    avatarUrl: effectiveAvatarUrl,
    avatarStatus,
    avatarAuditReason: row.avatar_audit_reason ?? null,
    avatarRetryCount: typeof row.avatar_retry_count === 'number' ? row.avatar_retry_count : 0,
    hintTags: Array.isArray(hintTags) ? hintTags : [],
    isSuperstar: isSuper,
    categoryTags: normalizedCategoryTags,
  };
}

export interface RawMatchSessionRow {
  id: number;
  champion_name: string;
  champion_streak: number;
  champion_redeem_draws: number;
  challenger_name: string;
  champion_team_json: string;
  challenger_team_json: string;
  stage1_result_json: string | null;
  stage2_narrative_json: string | null;
  status: MatchStatus;
  active_draft_session_json?: string | null;
  challenger_tag_rerolls_left: number;
  challenger_player_rerolls_left: number;
  champion_tag_rerolls_left: number;
  champion_player_rerolls_left: number;
  champion_drawn_tags_json?: string;
  challenger_drawn_tags_json?: string;
}

export function getMatchSessionRow(): RawMatchSessionRow {
  const db = getDb();
  return db.prepare('SELECT * FROM match_session WHERE id = 1').get() as RawMatchSessionRow;
}

interface CatalogCache {
  players: PlayerCatalogItem[];
  playerById: Map<number, PlayerCatalogItem>;
  superstarIds: Set<number>;
  superstarNames: Set<string>;
  superstars: PlayerCatalogItem[];
}

let catalogCache: CatalogCache | null = null;

export function invalidateCatalogCache(): void {
  catalogCache = null;
}

export function getCatalogPlayers(): PlayerCatalogItem[] {
  if (catalogCache) return catalogCache.players;
  const db = getDb();
  const allRows = db
    .prepare('SELECT * FROM players_catalog ORDER BY id ASC')
    .all() as RawPlayerRow[];
  const players = allRows.map(mapPlayerRow);
  const playerById = new Map<number, PlayerCatalogItem>();
  const superstarIds = new Set<number>();
  const superstarNames = new Set<string>();
  const superstars: PlayerCatalogItem[] = [];

  for (const p of players) {
    playerById.set(p.id, p);
    if (p.isSuperstar) {
      superstarIds.add(p.id);
      superstarNames.add(p.canonicalName);
      superstars.push(p);
    }
  }

  catalogCache = {
    players,
    playerById,
    superstarIds,
    superstarNames,
    superstars,
  };
  return catalogCache.players;
}

export function syncSquadSuperstarFlags(team: TeamConfiguration): TeamConfiguration {
  getCatalogPlayers();
  const { superstarIds, superstarNames, playerById, players } = catalogCache!;
  return {
    ...team,
    players: team.players.map((p) => {
      const byId = p.playerId != null ? playerById.get(p.playerId) : undefined;
      const catalogPlayer =
        (byId && byId.canonicalName.toLowerCase() === p.canonicalName.toLowerCase() ? byId : undefined) ||
        players.find((cp) => cp.canonicalName.toLowerCase() === p.canonicalName.toLowerCase()) ||
        byId;
      const resolvedAvatar =
        catalogPlayer !== undefined
          ? (catalogPlayer.avatarStatus === 'APPROVED' && catalogPlayer.avatarUrl ? catalogPlayer.avatarUrl.trim() : null)
          : (typeof p.avatarUrl === 'string' && p.avatarUrl.trim() ? p.avatarUrl.trim() : null);
      return {
        ...p,
        englishName: p.englishName || catalogPlayer?.englishName || '',
        isSuperstar:
          (p.playerId != null && superstarIds.has(p.playerId)) ||
          superstarNames.has(p.canonicalName),
        primaryPosition: p.primaryPosition || catalogPlayer?.defaultPos || p.positionLabel,
        avatarUrl: resolvedAvatar,
        avatarStatus: catalogPlayer?.avatarStatus ?? p.avatarStatus ?? 'APPROVED',
        avatarAuditReason: catalogPlayer?.avatarAuditReason ?? p.avatarAuditReason ?? null,
      };
    }),
  };
}

export function getAllTags(onlyEnabled = false): DrawTagItem[] {
  const db = getDb();
  const sql = onlyEnabled
    ? 'SELECT id, name, description, weight, enabled FROM draw_tags WHERE enabled = 1 ORDER BY id ASC'
    : 'SELECT id, name, description, weight, enabled FROM draw_tags ORDER BY id ASC';
  const rows = db.prepare(sql).all() as {
    id: number;
    name: string;
    description: string;
    weight: number;
    enabled: number;
  }[];
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description || '',
    weight: r.weight ?? 10,
    enabled: Boolean(r.enabled),
  }));
}

export function buildPublicState(): PublicMatchState {
  const session = getMatchSessionRow();
  const superstarLimit = Number(getSetting('superstar_limit', '2'));
  const championTeam = syncSquadSuperstarFlags(JSON.parse(session.champion_team_json));
  const challengerTeam = syncSquadSuperstarFlags(JSON.parse(session.challenger_team_json));
  championTeam.managerName = session.champion_name;
  challengerTeam.managerName = session.challenger_name;

  const isPlayingOrFinished =
    session.status === 'STAGE2_PLAYING' || session.status === 'FINISHED';
  const rawStage2: Stage2MatchNarrative | null =
    isPlayingOrFinished && session.stage2_narrative_json
      ? JSON.parse(session.stage2_narrative_json)
      : null;

  const stage2Narrative: Stage2MatchNarrative | null = rawStage2
    ? {
        ...rawStage2,
        fullTimeSummary: session.status === 'FINISHED' ? rawStage2.fullTimeSummary : '',
      }
    : null;

  let finalReport: PublicMatchFinalReport | null = null;
  if (session.status === 'FINISHED' && session.stage1_result_json) {
    const s1 = JSON.parse(session.stage1_result_json) as Stage1SimulationResult;
    const statistics = buildPostMatchStatistics(s1);
    finalReport = {
      regularTimeScore: s1.regularTimeScore,
      extraTimeScore: s1.extraTimeScore,
      penaltyScore: s1.penaltyScore,
      winner: s1.winner,
      mvpPlayerName: s1.mvpPlayerName,
      tacticalSummary: s1.tacticalSummary,
      playerFeedbacks: s1.playerFeedbacks,
      ...(statistics ? { statistics } : {}),
    };
  }

  let activeDraftSession: ActiveDraftSession | null = null;
  if (session.active_draft_session_json) {
    const rawDraft = JSON.parse(session.active_draft_session_json) as ActiveDraftSession;
    getCatalogPlayers();
    const { playerById, players } = catalogCache!;
    activeDraftSession = {
      ...rawDraft,
      candidates: rawDraft.candidates.map((c) => {
        const byId = playerById.get(c.id);
        const cat =
          (byId && byId.canonicalName.toLowerCase() === c.standardName.toLowerCase() ? byId : undefined) ||
          players.find((cp) => cp.canonicalName.toLowerCase() === c.standardName.toLowerCase()) ||
          byId;
        const resolvedCandidateAvatar =
          cat !== undefined
            ? (cat.avatarStatus === 'APPROVED' && cat.avatarUrl ? cat.avatarUrl.trim() : null)
            : (typeof c.avatarUrl === 'string' && c.avatarUrl.trim() ? c.avatarUrl.trim() : null);
        return {
          ...c,
          avatarUrl: resolvedCandidateAvatar,
          avatarStatus: cat?.avatarStatus ?? c.avatarStatus ?? 'APPROVED',
          avatarAuditReason: cat?.avatarAuditReason ?? c.avatarAuditReason ?? null,
        };
      }),
    };
  }

  return {
    status: session.status,
    isSimulatingStage1: runtimeStatus.isSimulatingStage1,
    isSimulatingStage2: runtimeStatus.isSimulatingStage2,
    championName: session.champion_name,
    championStreak: session.champion_streak,
    championRedeemDraws: session.champion_redeem_draws,
    challengerName: session.challenger_name,
    championTeam,
    challengerTeam,
    superstarLimit: Number.isFinite(superstarLimit) ? superstarLimit : 2,
    enabledTags: getAllTags(true),
    activeDraftSession,
    rerollQuotas: {
      champion: {
        categoryRerollsLeft: session.champion_tag_rerolls_left ?? 10,
        playerRerollsLeft: session.champion_player_rerolls_left ?? 10,
      },
      challenger: {
        categoryRerollsLeft: session.challenger_tag_rerolls_left ?? 10,
        playerRerollsLeft: session.challenger_player_rerolls_left ?? 10,
      },
    },
    stage2Narrative,
    finalReport,
  };
}

export function getLlmConfigPublicStatus(): LlmConfigPublicStatus {
  const baseUrl = getSetting('llm_base_url', 'https://api.openai.com/v1');
  const model = getSetting('llm_model', 'gpt-4o');
  const apiKey = getSetting('llm_api_key', '');
  const hasApiKey = apiKey.trim().length > 0;
  const maskedApiKey = hasApiKey
    ? apiKey.length <= 8
      ? '****'
      : `${apiKey.slice(0, 4)}****${apiKey.slice(-4)}`
    : '';
  return { baseUrl, model, hasApiKey, maskedApiKey };
}

export function buildAdminState(existingPublicState?: PublicMatchState): AdminMatchState {
  const pub = existingPublicState ?? buildPublicState();
  const session = getMatchSessionRow();

  const stage1Result: Stage1SimulationResult | null = session.stage1_result_json
    ? JSON.parse(session.stage1_result_json)
    : null;

  const fullStage2: Stage2MatchNarrative | null = session.stage2_narrative_json
    ? JSON.parse(session.stage2_narrative_json)
    : null;

  getCatalogPlayers();
  const superstars = catalogCache ? catalogCache.superstars : [];

  return {
    ...pub,
    stage2Narrative: fullStage2,
    stage1Result,
    allTags: getAllTags(false),
    superstars,
    llmConfig: getLlmConfigPublicStatus(),
    lastSimulationError: runtimeStatus.lastSimulationError,
  };
}

export function resolvePlayerByNameOrAlias(
  inputName: string,
  explicitPlayerId?: number
): {
  catalogPlayer: PlayerCatalogItem | null;
  ambiguousCandidates: PlayerCatalogItem[];
  canonicalName: string;
  isSuperstar: boolean;
} {
  const trimmed = inputName.trim();
  if (explicitPlayerId != null) {
    getCatalogPlayers();
    const byId = catalogCache?.playerById.get(explicitPlayerId);
    if (byId) {
      return {
        catalogPlayer: byId,
        ambiguousCandidates: [],
        canonicalName: byId.canonicalName,
        isSuperstar: byId.isSuperstar,
      };
    }
  }

  const allPlayers = getCatalogPlayers();
  const lower = trimmed.toLowerCase();

  const exactCanonical = allPlayers.find((p) => p.canonicalName.toLowerCase() === lower);
  const aliasMatches = allPlayers.filter(
    (p) =>
      p.canonicalName.toLowerCase() === lower ||
      p.canonicalName.toLowerCase().endsWith('·' + lower) ||
      p.englishName.toLowerCase() === lower ||
      p.aliases.some((a) => a.toLowerCase() === lower)
  );

  if (aliasMatches.length > 1 && explicitPlayerId == null) {
    return {
      catalogPlayer: exactCanonical ?? aliasMatches[0],
      ambiguousCandidates: aliasMatches,
      canonicalName: (exactCanonical ?? aliasMatches[0]).canonicalName,
      isSuperstar: (exactCanonical ?? aliasMatches[0]).isSuperstar,
    };
  }

  const matched = exactCanonical ?? aliasMatches[0] ?? null;
  return {
    catalogPlayer: matched,
    ambiguousCandidates: [],
    canonicalName: matched ? matched.canonicalName : trimmed,
    isSuperstar: matched ? matched.isSuperstar : false,
  };
}

export interface InsertMatchHistoryParams {
  championName: string;
  challengerName: string;
  winner: 'CHAMPION' | 'CHALLENGER';
  regularChampionScore: number;
  regularChallengerScore: number;
  extraChampionScore?: number | null;
  extraChallengerScore?: number | null;
  penaltyChampionScore?: number | null;
  penaltyChallengerScore?: number | null;
  mvpPlayerName: string;
  championStreakAfter: number;
  tacticalSummary: string;
  championTeamJson: string;
  challengerTeamJson: string;
  stage1ResultJson: string;
  stage2NarrativeJson?: string | null;
}

export function insertMatchHistoryRecord(params: InsertMatchHistoryParams): number {
  const db = getDb();
  const info = db.prepare(`
    INSERT INTO match_history (
      champion_name,
      challenger_name,
      winner,
      regular_champion_score,
      regular_challenger_score,
      extra_champion_score,
      extra_challenger_score,
      penalty_champion_score,
      penalty_challenger_score,
      mvp_player_name,
      champion_streak_after,
      tactical_summary,
      champion_team_json,
      challenger_team_json,
      stage1_result_json,
      stage2_narrative_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.championName,
    params.challengerName,
    params.winner,
    params.regularChampionScore,
    params.regularChallengerScore,
    params.extraChampionScore ?? null,
    params.extraChallengerScore ?? null,
    params.penaltyChampionScore ?? null,
    params.penaltyChallengerScore ?? null,
    params.mvpPlayerName,
    params.championStreakAfter,
    params.tacticalSummary,
    params.championTeamJson,
    params.challengerTeamJson,
    params.stage1ResultJson,
    params.stage2NarrativeJson ?? null
  );
  return Number(info.lastInsertRowid);
}

export interface RawMatchHistoryRow {
  id: number;
  created_at: string;
  champion_name: string;
  challenger_name: string;
  winner: string;
  regular_champion_score: number;
  regular_challenger_score: number;
  extra_champion_score: number | null;
  extra_challenger_score: number | null;
  penalty_champion_score: number | null;
  penalty_challenger_score: number | null;
  mvp_player_name: string;
  champion_streak_after: number;
  tactical_summary: string;
  champion_team_json: string;
  challenger_team_json: string;
  stage1_result_json: string;
  stage2_narrative_json: string | null;
}

export function getMatchHistoryList(limit = 50): MatchHistoryRecord[] {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, limit));
  const rows = db.prepare(`
    SELECT * FROM match_history
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit) as RawMatchHistoryRow[];

  return rows.map((r): MatchHistoryRecord => {
    let championTeam: TeamConfiguration;
    let challengerTeam: TeamConfiguration;
    try {
      championTeam = syncSquadSuperstarFlags(JSON.parse(r.champion_team_json));
    } catch {
      championTeam = createEmptyTeamConfig(r.champion_name);
    }
    try {
      challengerTeam = syncSquadSuperstarFlags(JSON.parse(r.challenger_team_json));
    } catch {
      challengerTeam = createEmptyTeamConfig(r.challenger_name);
    }
    championTeam.managerName = r.champion_name;
    challengerTeam.managerName = r.challenger_name;

    let playerFeedbacks: Stage1SimulationResult['playerFeedbacks'] = [];
    let statistics: PostMatchStatistics | undefined = undefined;
    try {
      const s1 = JSON.parse(r.stage1_result_json) as Stage1SimulationResult;
      playerFeedbacks = Array.isArray(s1.playerFeedbacks) ? s1.playerFeedbacks : [];
      statistics = buildPostMatchStatistics(s1);
    } catch {
      playerFeedbacks = [];
      statistics = undefined;
    }

    let stage2Narrative: Stage2MatchNarrative | null = null;
    if (r.stage2_narrative_json) {
      try {
        stage2Narrative = JSON.parse(r.stage2_narrative_json);
      } catch {
        stage2Narrative = null;
      }
    }

    const record: MatchHistoryRecord = {
      id: r.id,
      createdAt: r.created_at,
      championName: r.champion_name,
      challengerName: r.challenger_name,
      winner: r.winner === 'CHAMPION' ? 'CHAMPION' : 'CHALLENGER',
      regularTimeScore: {
        champion: r.regular_champion_score,
        challenger: r.regular_challenger_score,
      },
      mvpPlayerName: r.mvp_player_name,
      championStreakAfter: r.champion_streak_after,
      tacticalSummary: r.tactical_summary,
      championTeam,
      challengerTeam,
      playerFeedbacks,
      ...(statistics ? { statistics } : {}),
      stage2Narrative,
    };
    if (r.extra_champion_score != null && r.extra_challenger_score != null) {
      record.extraTimeScore = {
        champion: r.extra_champion_score,
        challenger: r.extra_challenger_score,
      };
    }
    if (r.penalty_champion_score != null && r.penalty_challenger_score != null) {
      record.penaltyScore = {
        champion: r.penalty_champion_score,
        challenger: r.penalty_challenger_score,
      };
    }
    return record;
  });
}

export function deleteMatchHistoryRecord(id: number): boolean {
  const db = getDb();
  const result = db.prepare('DELETE FROM match_history WHERE id = ?').run(id);
  return result.changes > 0;
}
