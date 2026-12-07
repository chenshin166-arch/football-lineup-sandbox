import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getDb, invalidateCatalogCache } from '../server/db/client.js';
import { rebuildSinglePlayerAvatar } from '../server/services/avatarAuditService.js';
import { broadcastState } from '../server/services/sseHub.js';

function syncSqlSeed(avatarsDir: string, db: any): void {
  const sqlPath = path.resolve('server/db/players_catalog_1000.sql');
  if (!existsSync(sqlPath)) return;
  const files = readdirSync(avatarsDir).filter((f) => f.endsWith('.webp'));
  const rows = db.prepare('SELECT id, canonical_name FROM players_catalog').all() as { id: number; canonical_name: string }[];
  const idToName = new Map(rows.map((r) => [r.id, r.canonical_name]));
  const avatarMap = new Map<string, string>();
  for (const f of files) {
    const id = Number(f.replace('.webp', ''));
    const name = idToName.get(id);
    if (name) avatarMap.set(name, '/avatars/players/' + id + '.webp');
  }
  const content = readFileSync(sqlPath, 'utf8');
  const lines = content.split(/\r?\n/);
  const regex = /^INSERT OR REPLACE INTO players_catalog \([^)]+\) VALUES \('(?<canonical>[^']+)', '(?<english>.*?)', '(?<aliases>.*?)', '(?<era>[^']+)', '(?<pos>[^']+)', '(?<avatar>.*?)', '(?<hints>.*?)', (?<superstar>\d+)\);$/;
  let changed = false;
  const newLines = lines.map((line) => {
    const m = regex.exec(line);
    if (!m || !m.groups) return line;
    const { canonical, english, aliases, era, pos, avatar, hints, superstar } = m.groups;
    const target = avatarMap.get(canonical) || '';
    if (avatar !== target) {
      changed = true;
      return "INSERT OR REPLACE INTO players_catalog (canonical_name, english_name, aliases, era, default_pos, avatar_url, hint_tags, is_superstar) VALUES ('" + canonical + "', '" + english + "', '" + aliases + "', '" + era + "', '" + pos + "', '" + target + "', '" + hints + "', " + superstar + ");";
    }
    return line;
  });
  if (changed) {
    const eol = content.includes('\r\n') ? '\r\n' : '\n';
    writeFileSync(sqlPath, newLines.join(eol), 'utf8');
    console.log('[rebuild-rejected-avatars] 已同步更新 server/db/players_catalog_1000.sql');
  }
}

async function main() {
  const args = process.argv.slice(2);
  let targetIds: number[] = [];
  let limit = Infinity;

  for (const a of args) {
    if (a.startsWith('--ids=')) {
      targetIds = a.slice(6).split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
    } else if (a.startsWith('--limit=')) {
      limit = parseInt(a.slice(8), 10) || Infinity;
    }
  }

  const db = getDb();
  const avatarsDir = path.resolve('public/avatars/players');

  let query = 'SELECT id, canonical_name, english_name, default_pos, avatar_status, avatar_audit_reason FROM players_catalog';
  const params: any[] = [];

  if (targetIds.length > 0) {
    query += ' WHERE id IN (' + targetIds.map(() => '?').join(',') + ')';
    params.push(...targetIds);
  } else {
    query += " WHERE avatar_status IN ('REJECTED_NOT_HUMAN', 'REJECTED_WRONG_PERSON', 'REJECTED_WEARING_SUIT', 'REJECTED_BAD_CROP', 'MANUAL_FLAGGED', 'PENDING')";
  }
  query += ' ORDER BY is_superstar DESC, id ASC';

  const rows = db.prepare(query).all(...params) as any[];
  const targets = rows.slice(0, limit);

  console.log('[rebuild-rejected-avatars] 待重做球员数: ' + targets.length);

  let approvedCount = 0;
  let fallbackCount = 0;
  let failedCount = 0;

  for (let i = 0; i < targets.length; i++) {
    const r = targets[i];
    console.log('[' + (i + 1) + '/' + targets.length + '] 开始重做 #' + r.id + ' ' + r.canonical_name + ' (原状态: ' + r.avatar_status + ')...');
    const res = await rebuildSinglePlayerAvatar(r.id);
    if (res.status === 'APPROVED') {
      approvedCount++;
      console.log('  -> 成功复审通过: ' + res.reason);
    } else if (res.status === 'FALLBACK_SILHOUETTE') {
      fallbackCount++;
      console.log('  -> 3轮未果，已优雅降级为球衣剪影');
    } else {
      failedCount++;
      console.log('  -> 本轮未通过 (' + res.status + '): ' + res.reason);
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }

  invalidateCatalogCache();
  broadcastState();
  syncSqlSeed(avatarsDir, db);

  console.log('\n========== 异常重抓重建完成 ==========');
  console.log('处理球员总数: ' + targets.length);
  console.log('成功获得比赛球衣头像: ' + approvedCount);
  console.log('优雅降级球衣剪影: ' + fallbackCount);
  console.log('待下轮继续处理: ' + failedCount + '\n');
}

main().catch((err) => {
  console.error('[rebuild-rejected-avatars] 失败:', err);
  process.exit(1);
});
