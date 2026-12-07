-- 1. 系统全局配置表
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- 2. 抽取词条池表
CREATE TABLE IF NOT EXISTS draw_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  weight INTEGER DEFAULT 10,
  enabled INTEGER DEFAULT 1
);

-- 3. 球员基础档案与超巨名单表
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

-- 4. 当前对局与擂主状态表（单行活跃状态 id = 1）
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

-- 5. 历史对局存档表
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
