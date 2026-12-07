import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  applyUpdate,
  backupSqliteDatabase,
  checkForUpdates,
  getAppVersionInfo,
  getUpdateConfig,
  saveUpdateConfig,
} from '../server/services/updaterService.js';

test('updaterService preserves sandbox.sqlite and applies offline update zip', async () => {
  const tempRoot = path.resolve('.tmp', `updater-test-${Date.now()}`);
  mkdirSync(path.join(tempRoot, 'server', 'data'), { recursive: true });
  mkdirSync(path.join(tempRoot, 'updates'), { recursive: true });
  mkdirSync(path.join(tempRoot, 'dist', 'client'), { recursive: true });

  writeFileSync(path.join(tempRoot, 'package.json'), JSON.stringify({ version: '0.1.0' }), 'utf8');
  writeFileSync(
    path.join(tempRoot, 'version.json'),
    JSON.stringify({ version: '0.1.0', buildTime: '2026-10-29T00:00:00.000Z', gitCommit: 'old1234' }),
    'utf8'
  );
  const dbFile = path.join(tempRoot, 'server', 'data', 'sandbox.sqlite');
  const sentinelDbContent = 'SQLITE_USER_MATCH_HISTORY_DO_NOT_OVERWRITE';
  writeFileSync(dbFile, sentinelDbContent, 'utf8');

  const vInfo = getAppVersionInfo(tempRoot);
  assert.equal(vInfo.version, '0.1.0');
  assert.equal(vInfo.gitCommit, 'old1234');

  const backupPath = backupSqliteDatabase(tempRoot);
  assert.ok(backupPath && existsSync(backupPath));
  assert.equal(readFileSync(backupPath!, 'utf8'), sentinelDbContent);

  // Create a mock update package zip containing new version.json, dist file, and a rogue server/data/sandbox.sqlite
  const stageZipDir = path.join(tempRoot, '.tmp-zip-src');
  mkdirSync(path.join(stageZipDir, 'dist', 'client'), { recursive: true });
  mkdirSync(path.join(stageZipDir, 'server', 'data'), { recursive: true });
  writeFileSync(
    path.join(stageZipDir, 'version.json'),
    JSON.stringify({ version: '0.2.0', buildTime: '2026-10-30T00:00:00.000Z', gitCommit: 'new5678' }),
    'utf8'
  );
  writeFileSync(path.join(stageZipDir, 'dist', 'client', 'updated.txt'), 'hello-v2', 'utf8');
  writeFileSync(path.join(stageZipDir, 'server', 'data', 'sandbox.sqlite'), 'ROGUE_EMPTY_DB', 'utf8');

  const zipFile = path.join(tempRoot, 'updates', 'FootballSandbox-Update.zip');
  const tarRes = spawnSync('tar', ['-a', '-c', '-f', zipFile, '-C', stageZipDir, 'version.json', 'dist', 'server']);
  assert.equal(tarRes.status, 0);

  const check = await checkForUpdates(tempRoot);
  assert.equal(check.hasUpdate, true);
  assert.equal(check.channel, 'offline_zip');
  assert.equal(check.offlinePackageName, 'FootballSandbox-Update.zip');

  const applied = await applyUpdate({ appRootDir: tempRoot });
  assert.equal(applied.success, true);
  assert.equal(applied.channel, 'offline_zip');
  assert.equal(applied.newVersion, '0.2.0');
  assert.equal(applied.newCommit, 'new5678');
  assert.equal(readFileSync(path.join(tempRoot, 'dist', 'client', 'updated.txt'), 'utf8'), 'hello-v2');
  // Verify sandbox.sqlite was strictly preserved and not overwritten by the update archive
  assert.equal(readFileSync(dbFile, 'utf8'), sentinelDbContent);
  assert.ok(existsSync(path.join(tempRoot, 'updates', 'applied', 'FootballSandbox-Update.zip')));

  const savedCfg = saveUpdateConfig({ gitBranch: 'release' }, tempRoot);
  assert.equal(savedCfg.gitBranch, 'release');
  assert.equal(getUpdateConfig(tempRoot).gitBranch, 'release');

  rmSync(tempRoot, { recursive: true, force: true });
});
