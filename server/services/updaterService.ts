import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type {
  AppVersionInfo,
  UpdateApplyResult,
  UpdateChannelConfig,
  UpdateChannelMode,
  UpdateCheckResult,
} from '../../shared/types.js';
import { getSetting, setSetting } from '../db/client.js';

export const EXE_RESTART_EXIT_CODE = 42;

function readJsonSafe<T>(filePath: string): T | null {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8')) as T;
  } catch {
    return null;
  }
}

function tryGetGitCommit(dir: string): string {
  try {
    if (!existsSync(path.join(dir, '.git'))) return '';
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: dir, encoding: 'utf8', timeout: 3000 }).trim();
  } catch {
    return '';
  }
}

export function detectDefaultSourceWorkspaceDir(appRootDir = path.resolve('.')): string {
  const envSource = process.env.SANDBOX_SOURCE_DIR?.trim();
  if (envSource && existsSync(path.join(envSource, 'server', 'index.ts'))) {
    return path.resolve(envSource);
  }
  if (existsSync(path.join(appRootDir, 'src', 'App.tsx')) && existsSync(path.join(appRootDir, 'server', 'index.ts'))) {
    return appRootDir;
  }
  const parentTwoLevels = path.resolve(appRootDir, '..', '..');
  if (existsSync(path.join(parentTwoLevels, 'src', 'App.tsx')) && existsSync(path.join(parentTwoLevels, 'server', 'index.ts'))) {
    return parentTwoLevels;
  }
  return '';
}

export function getAppVersionInfo(appRootDir = path.resolve('.')): AppVersionInfo {
  const verJson = readJsonSafe<{ version?: string; buildTime?: string; gitCommit?: string }>(
    path.join(appRootDir, 'version.json')
  );
  const pkgJson = readJsonSafe<{ version?: string }>(path.join(appRootDir, 'package.json'));
  const isExePortable =
    process.env.SANDBOX_EXE_LAUNCHER === '1' || existsSync(path.join(appRootDir, 'runtime', 'node.exe'));
  const isolatedEnabled = process.env.ENABLE_ISOLATED_PORTS === '1';
  const mainPort = Number(process.env.PORT ?? 3187);
  const stagePort = isolatedEnabled ? Number(process.env.STAGE_PORT ?? 6187) : null;
  const adminPort = isolatedEnabled ? Number(process.env.ADMIN_PORT ?? 6188) : null;
  const cfg = getUpdateConfig(appRootDir);
  const gitCommit = verJson?.gitCommit || tryGetGitCommit(appRootDir) || (cfg.sourceWorkspaceDir ? tryGetGitCommit(cfg.sourceWorkspaceDir) : '') || 'local';
  return {
    version: verJson?.version || pkgJson?.version || '0.1.0',
    buildTime: verJson?.buildTime || new Date().toISOString(),
    gitCommit,
    runtimeMode: isExePortable ? 'exe_portable' : 'local_workspace',
    appRootDir,
    sourceWorkspaceDir: cfg.sourceWorkspaceDir || null,
    dataDir: path.join(appRootDir, 'server', 'data'),
    ports: {
      main: mainPort,
      stageIsolated: stagePort,
      adminIsolated: adminPort,
    },
  };
}
export function getUpdateConfig(appRootDir = path.resolve('.')): UpdateChannelConfig {
  const defaultSource = detectDefaultSourceWorkspaceDir(appRootDir);
  return {
    sourceWorkspaceDir: getSetting('update_source_dir', defaultSource) || defaultSource,
    remoteManifestUrl: getSetting('update_manifest_url', ''),
    gitBranch: getSetting('update_git_branch', 'main') || 'main',
    autoBackupDb: getSetting('update_auto_backup_db', '1') !== '0',
  };
}

export function saveUpdateConfig(
  patch: Partial<UpdateChannelConfig>,
  appRootDir = path.resolve('.')
): UpdateChannelConfig {
  if (typeof patch.sourceWorkspaceDir === 'string') {
    setSetting('update_source_dir', patch.sourceWorkspaceDir.trim());
  }
  if (typeof patch.remoteManifestUrl === 'string') {
    setSetting('update_manifest_url', patch.remoteManifestUrl.trim());
  }
  if (typeof patch.gitBranch === 'string' && patch.gitBranch.trim()) {
    setSetting('update_git_branch', patch.gitBranch.trim());
  }
  if (typeof patch.autoBackupDb === 'boolean') {
    setSetting('update_auto_backup_db', patch.autoBackupDb ? '1' : '0');
  }
  return getUpdateConfig(appRootDir);
}

export function backupSqliteDatabase(appRootDir = path.resolve('.')): string | null {
  const dbPath = path.join(appRootDir, 'server', 'data', 'sandbox.sqlite');
  if (!existsSync(dbPath)) return null;
  const backupDir = path.join(appRootDir, 'server', 'data', 'backups');
  mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const destPath = path.join(backupDir, `sandbox-backup-${stamp}.sqlite`);
  copyFileSync(dbPath, destPath);
  const allBackups = readdirSync(backupDir)
    .filter((f) => f.endsWith('.sqlite'))
    .map((f) => ({ name: f, full: path.join(backupDir, f), mtime: statSync(path.join(backupDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  for (const old of allBackups.slice(5)) {
    rmSync(old.full, { force: true });
  }
  return destPath;
}

function findLatestOfflineZip(appRootDir: string): { name: string; fullPath: string } | null {
  const updatesDir = path.join(appRootDir, 'updates');
  if (!existsSync(updatesDir)) return null;
  const zips = readdirSync(updatesDir)
    .filter((f) => f.toLowerCase().endsWith('.zip'))
    .map((f) => ({ name: f, fullPath: path.join(updatesDir, f), mtime: statSync(path.join(updatesDir, f)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime);
  return zips[0] ?? null;
}

export async function checkForUpdates(appRootDir = path.resolve('.')): Promise<UpdateCheckResult> {
  const info = getAppVersionInfo(appRootDir);
  const config = getUpdateConfig(appRootDir);
  const checkedAt = new Date().toISOString();
  const offlineZip = findLatestOfflineZip(appRootDir);
  if (offlineZip) {
    return {
      checkedAt,
      currentVersion: info.version,
      currentCommit: info.gitCommit,
      latestVersion: `${info.version}-update-pkg`,
      latestCommit: info.gitCommit,
      hasUpdate: true,
      channel: 'offline_zip',
      summary: `检测到离线更新包 ${offlineZip.name}，可一键热更新并保留全部本地数据`,
      details: [`离线更新包路径: ${offlineZip.fullPath}`, '更新过程自动备份并跳过 server/data/sandbox.sqlite'],
      offlinePackageName: offlineZip.name,
      sourceWorkspaceAvailable: Boolean(config.sourceWorkspaceDir && existsSync(config.sourceWorkspaceDir)),
      canOneClickUpdate: true,
      config,
    };
  }
  if (config.remoteManifestUrl) {
    try {
      const res = await fetch(config.remoteManifestUrl, { signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        const remote = (await res.json()) as { version?: string; gitCommit?: string; summary?: string; details?: string[] };
        const remoteVer = remote.version || info.version;
        const remoteCommit = remote.gitCommit || info.gitCommit;
        const hasRemoteUpdate = remoteVer !== info.version || (Boolean(remote.gitCommit) && remoteCommit !== info.gitCommit);
        return {
          checkedAt,
          currentVersion: info.version,
          currentCommit: info.gitCommit,
          latestVersion: remoteVer,
          latestCommit: remoteCommit,
          hasUpdate: hasRemoteUpdate,
          channel: 'remote_manifest',
          summary: hasRemoteUpdate ? (remote.summary || `远端发布新版本 ${remoteVer} (${remoteCommit})`) : '当前已是远端最新版本',
          details: remote.details || [`远端 Manifest: ${config.remoteManifestUrl}`],
          offlinePackageName: null,
          sourceWorkspaceAvailable: Boolean(config.sourceWorkspaceDir && existsSync(config.sourceWorkspaceDir)),
          canOneClickUpdate: true,
          config,
        };
      }
    } catch {
      // ignore remote error and fall back to git_source
    }
  }

  const srcDir = config.sourceWorkspaceDir;
  const srcAvailable = Boolean(srcDir && existsSync(path.join(srcDir, 'package.json')));
  if (srcAvailable) {
    const srcPkg = readJsonSafe<{ version?: string }>(path.join(srcDir, 'package.json'));
    const srcCommit = tryGetGitCommit(srcDir) || info.gitCommit;
    const srcVer = srcPkg?.version || info.version;
    const hasDiff = srcVer !== info.version || srcCommit !== info.gitCommit;
    return {
      checkedAt,
      currentVersion: info.version,
      currentCommit: info.gitCommit,
      latestVersion: srcVer,
      latestCommit: srcCommit,
      hasUpdate: hasDiff,
      channel: 'git_source',
      summary: hasDiff ? `检测到源码工作区存在新版本/新提交 (${srcVer} @ ${srcCommit})` : '当前运行版本已与源码工作区保持同步（支持随时重新同步构建）',
      details: [`源码工作区: ${srcDir}`, `当前 Commit: ${info.gitCommit} -> 最新 Commit: ${srcCommit}`],
      offlinePackageName: null,
      sourceWorkspaceAvailable: true,
      canOneClickUpdate: true,
      config,
    };
  }

  return {
    checkedAt,
    currentVersion: info.version,
    currentCommit: info.gitCommit,
    latestVersion: info.version,
    latestCommit: info.gitCommit,
    hasUpdate: false,
    channel: 'offline_zip',
    summary: '未发现待应用的离线更新包（可将 FootballSandbox-Update.zip 放入 updates/ 目录）',
    details: [`离线更新目录: ${path.join(appRootDir, 'updates')}`],
    offlinePackageName: null,
    sourceWorkspaceAvailable: false,
    canOneClickUpdate: false,
    config,
  };
}
function copyUpdateTreeSafely(srcDir: string, destDir: string): number {
  if (!existsSync(srcDir)) return 0;
  mkdirSync(destDir, { recursive: true });
  let count = 0;
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === 'data' || entry.name.endsWith('.sqlite') || entry.name.endsWith('.sqlite-wal') || entry.name.endsWith('.sqlite-shm')) {
      continue;
    }
    const srcFull = path.join(srcDir, entry.name);
    const destFull = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      count += copyUpdateTreeSafely(srcFull, destFull);
    } else {
      mkdirSync(path.dirname(destFull), { recursive: true });
      copyFileSync(srcFull, destFull);
      count += 1;
    }
  }
  return count;
}

export async function applyUpdate(
  opts?: { channel?: UpdateChannelMode; gitPull?: boolean; appRootDir?: string; skipBuildForTest?: boolean }
): Promise<UpdateApplyResult> {
  const appRootDir = opts?.appRootDir ? path.resolve(opts.appRootDir) : path.resolve('.');
  const beforeInfo = getAppVersionInfo(appRootDir);
  const config = getUpdateConfig(appRootDir);
  const backupDbPath = config.autoBackupDb ? backupSqliteDatabase(appRootDir) : null;
  const offlineZip = findLatestOfflineZip(appRootDir);
  const chosenChannel: UpdateChannelMode =
    opts?.channel || (offlineZip ? 'offline_zip' : config.sourceWorkspaceDir ? 'git_source' : 'offline_zip');

  let updatedFilesCount = 0;
  if (chosenChannel === 'offline_zip' && offlineZip) {
    const extractDir = path.join(appRootDir, '.tmp', 'update-extract');
    rmSync(extractDir, { recursive: true, force: true });
    mkdirSync(extractDir, { recursive: true });
    const tarRes = spawnSync('tar', ['-xf', offlineZip.fullPath, '-C', extractDir], { cwd: appRootDir });
    if (tarRes.status !== 0) {
      throw new Error(`解压离线更新包失败: ${offlineZip.name}`);
    }
    updatedFilesCount = copyUpdateTreeSafely(extractDir, appRootDir);
    const appliedDir = path.join(appRootDir, 'updates', 'applied');
    mkdirSync(appliedDir, { recursive: true });
    const movedZip = path.join(appliedDir, offlineZip.name);
    rmSync(movedZip, { force: true });
    renameSync(offlineZip.fullPath, movedZip);
    rmSync(extractDir, { recursive: true, force: true });
  } else if (chosenChannel === 'git_source' && config.sourceWorkspaceDir && existsSync(config.sourceWorkspaceDir)) {
    const srcDir = path.resolve(config.sourceWorkspaceDir);
    if (opts?.gitPull && existsSync(path.join(srcDir, '.git'))) {
      spawnSync('git', ['pull', '--ff-only'], { cwd: srcDir, timeout: 25000 });
    }
    if (!opts?.skipBuildForTest && srcDir !== appRootDir) {
      for (const sub of ['dist', path.join('server', 'db')]) {
        const s = path.join(srcDir, sub);
        if (existsSync(s)) updatedFilesCount += copyUpdateTreeSafely(s, path.join(appRootDir, sub));
      }
    }
    const newVer = {
      version: readJsonSafe<{ version?: string }>(path.join(srcDir, 'package.json'))?.version || beforeInfo.version,
      buildTime: new Date().toISOString(),
      gitCommit: tryGetGitCommit(srcDir) || beforeInfo.gitCommit,
    };
    writeFileSync(path.join(appRootDir, 'version.json'), JSON.stringify(newVer, null, 2) + '\n', 'utf8');
    updatedFilesCount += 1;
  } else {
    return {
      success: false,
      channel: chosenChannel,
      previousVersion: beforeInfo.version,
      newVersion: beforeInfo.version,
      previousCommit: beforeInfo.gitCommit,
      newCommit: beforeInfo.gitCommit,
      message: '未找到可用的更新源（请放入 updates/*.zip 或配置有效源码目录）',
      backupDbPath,
      restartScheduled: false,
      updatedFilesCount: 0,
    };
  }

  const afterInfo = getAppVersionInfo(appRootDir);
  const restartScheduled = process.env.SANDBOX_EXE_LAUNCHER === '1';
  if (restartScheduled) {
    setTimeout(() => process.exit(EXE_RESTART_EXIT_CODE), 600);
  }
  return {
    success: true,
    channel: chosenChannel,
    previousVersion: beforeInfo.version,
    newVersion: afterInfo.version,
    previousCommit: beforeInfo.gitCommit,
    newCommit: afterInfo.gitCommit,
    message: restartScheduled ? '更新已完成，桌面端 EXE 正在自动热重启服务' : '更新已完成，本地数据库与历史记录已完整保留',
    backupDbPath,
    restartScheduled,
    updatedFilesCount,
  };
}
