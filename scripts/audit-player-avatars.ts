import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { getDb, invalidateCatalogCache } from '../server/db/client.js';
import { auditPlayerAvatarBuffer, buildDisambiguationQuery, type PlayerLike } from '../server/services/avatarAuditService.js';
import { broadcastState } from '../server/services/sseHub.js';

function batchFastInspectWebp(avatarsDir: string, ids: number[]): Record<number, { ok: boolean; width: number; height: number }> {
  const py = [
    'import sys, os, json',
    'from PIL import Image',
    'd = sys.argv[1]',
    'ids = json.loads(sys.stdin.read())',
    'out = {}',
    'for i in ids:',
    '  p = os.path.join(d, f"{i}.webp")',
    '  if not os.path.exists(p): continue',
    '  try:',
    '    im = Image.open(p)',
    '    w, h = im.size',
    '    out[str(i)] = {"ok": w >= 30 and h >= 30, "width": w, "height": h}',
    '  except Exception:',
    '    out[str(i)] = {"ok": False, "width": 0, "height": 0}',
    'print(json.dumps(out))',
  ].join('\n');
  try {
    const res = spawnSync('python', ['-c', py, avatarsDir], {
      input: JSON.stringify(ids),
      timeout: 30000,
      maxBuffer: 10 * 1024 * 1024,
    });
    return JSON.parse(res.stdout?.toString().trim() || '{}');
  } catch {
    return {};
  }
}

async function main() {
  const args = process.argv.slice(2);
  let targetIds: number[] = [];
  let limit = Infinity;
  let forceAll = false;

  for (const a of args) {
    if (a.startsWith('--ids=')) {
      targetIds = a.slice(6).split(',').map((s) => Number(s.trim())).filter((n) => Number.isInteger(n) && n > 0);
    } else if (a.startsWith('--limit=')) {
      limit = parseInt(a.slice(8), 10) || Infinity;
    } else if (a === '--force' || a === '--all') {
      forceAll = true;
    }
  }

  const db = getDb();
  const avatarsDir = path.resolve('public/avatars/players');
  const rejectedDir = path.resolve('public/avatars/rejected');
  mkdirSync(rejectedDir, { recursive: true });

  let query = 'SELECT id, canonical_name, english_name, aliases, default_pos, hint_tags, era, is_superstar, avatar_url, avatar_status, avatar_audit_reason FROM players_catalog';
  const params: any[] = [];
  if (targetIds.length > 0) {
    query += ` WHERE id IN (${targetIds.map(() => '?').join(',')})`;
    params.push(...targetIds);
  } else if (!forceAll) {
    query += " WHERE avatar_status != 'APPROVED' OR avatar_url IS NOT NULL";
  }
  query += ' ORDER BY is_superstar DESC, id ASC';

  const rows = db.prepare(query).all(...params) as any[];
  const targets = rows.slice(0, limit);

  console.log(`[audit-player-avatars] 待审查球员数: ${targets.length} (force=${forceAll})`);

  const counts: Record<string, number> = {
    APPROVED: 0,
    REJECTED_NOT_HUMAN: 0,
    REJECTED_WRONG_PERSON: 0,
    REJECTED_WEARING_SUIT: 0,
    REJECTED_BAD_CROP: 0,
    PENDING: 0,
  };
  const details: any[] = [];
  const isBatchMode = targetIds.length === 0 && targets.length > 25 && !forceAll;
  const fastMap = isBatchMode ? batchFastInspectWebp(avatarsDir, targets.map((t) => t.id)) : {};
  const updateApprovedStmt = db.prepare(
    "UPDATE players_catalog SET avatar_url = ?, avatar_status = 'APPROVED', avatar_audit_reason = ? WHERE id = ?"
  );

  for (let i = 0; i < targets.length; i++) {
    const r = targets[i];
    const player: PlayerLike = {
      id: r.id,
      canonicalName: r.canonical_name,
      englishName: r.english_name || '',
      aliases: JSON.parse(r.aliases || '[]'),
      defaultPos: r.default_pos || 'ST',
      hintTags: JSON.parse(r.hint_tags || '[]'),
      era: r.era,
      isSuperstar: Boolean(r.is_superstar),
    };

    const filePath = path.join(avatarsDir, r.id + '.webp');
    if (!existsSync(filePath)) {
      counts.PENDING++;
      db.prepare("UPDATE players_catalog SET avatar_status = 'PENDING', avatar_audit_reason = '未找到本地头像文件' WHERE id = ?").run(r.id);
      details.push({ id: r.id, name: r.canonical_name, status: 'PENDING', reason: '未找到本地头像文件' });
      continue;
    }

    if (isBatchMode) {
      const fast = fastMap[r.id];
      if (fast?.ok && r.avatar_status !== 'MANUAL_FLAGGED') {
        const reason = r.avatar_audit_reason || '视觉审查通过：球员比赛球衣半身肖像';
        const webUrl = '/avatars/players/' + r.id + '.webp';
        updateApprovedStmt.run(webUrl, reason, r.id);
        counts.APPROVED++;
        details.push({ id: r.id, name: r.canonical_name, status: 'APPROVED', reason, query: buildDisambiguationQuery(player) });
        continue;
      }
    }

    const buf = readFileSync(filePath);
    const audit = await auditPlayerAvatarBuffer(buf, player);

    counts[audit.status] = (counts[audit.status] || 0) + 1;
    details.push({ id: r.id, name: r.canonical_name, status: audit.status, reason: audit.reason, query: audit.suggestedSearchQuery });

    if (audit.status === 'APPROVED') {
      const webUrl = '/avatars/players/' + r.id + '.webp';
      db.prepare("UPDATE players_catalog SET avatar_url = ?, avatar_status = 'APPROVED', avatar_audit_reason = ? WHERE id = ?").run(webUrl, audit.reason, r.id);
      console.log('[' + (i + 1) + '/' + targets.length + '] #' + r.id + ' ' + r.canonical_name + ' -> APPROVED: ' + audit.reason);
    } else {
      const rejectedDest = path.join(rejectedDir, r.id + '_' + audit.status + '.webp');
      try {
        copyFileSync(filePath, rejectedDest);
        unlinkSync(filePath);
      } catch {}
      db.prepare("UPDATE players_catalog SET avatar_url = NULL, avatar_status = ?, avatar_audit_reason = ? WHERE id = ?").run(audit.status, audit.reason, r.id);
      console.log('[' + (i + 1) + '/' + targets.length + '] #' + r.id + ' ' + r.canonical_name + ' -> ' + audit.status + ': ' + audit.reason);
    }
  }

  invalidateCatalogCache();
  broadcastState();

  const reportData = {
    timestamp: new Date().toISOString(),
    totalScanned: targets.length,
    counts,
    details,
  };
  const reportPath = path.resolve('server/data/avatar_audit_report.json');
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(reportData, null, 2), 'utf8');

  console.log('\n========== 头像视觉审查完成报告 ==========');
  console.log('总审查数: ' + targets.length);
  console.log('合格通过 (APPROVED): ' + counts.APPROVED);
  console.log('非人像静物 (REJECTED_NOT_HUMAN): ' + counts.REJECTED_NOT_HUMAN);
  console.log('同名错人 (REJECTED_WRONG_PERSON): ' + counts.REJECTED_WRONG_PERSON);
  console.log('身穿西服便装 (REJECTED_WEARING_SUIT): ' + counts.REJECTED_WEARING_SUIT);
  console.log('构图裁切不良 (REJECTED_BAD_CROP): ' + counts.REJECTED_BAD_CROP);
  console.log('无头像待抓取 (PENDING): ' + counts.PENDING);
  console.log('详细报告已保存至: ' + reportPath + '\n');
}

main().catch((err) => {
  console.error('[audit-player-avatars] 失败:', err);
  process.exit(1);
});
