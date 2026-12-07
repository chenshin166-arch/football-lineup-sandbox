import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import esbuild from 'esbuild';

const rootDir = path.resolve('.');
const isPack = process.argv.includes('--pack');

function getGitCommit(): string {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: rootDir, encoding: 'utf8' }).trim();
  } catch {
    return 'unknown';
  }
}

function findCscExe(): string {
  const winDir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    process.env.CSC_EXE_PATH?.trim() || '',
    path.join(winDir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(winDir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ].filter(Boolean);
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  throw new Error('未找到 Windows 内置 .NET Framework csc.exe 编译器（可通过 CSC_EXE_PATH 指定）');
}

async function main() {
  const pkgJson = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8')) as { version?: string };
  const versionInfo = {
    version: pkgJson.version || '0.1.0',
    buildTime: new Date().toISOString(),
    gitCommit: getGitCommit(),
  };
  const versionJsonPath = path.join(rootDir, 'version.json');
  writeFileSync(versionJsonPath, JSON.stringify(versionInfo, null, 2) + '\n', 'utf8');
  console.log('[build-exe] 已生成 version.json:', versionInfo);

  const csc = findCscExe();
  const csSource = path.join(rootDir, 'launcher', 'FootballSandboxLauncher.cs');
  const outExe = path.join(rootDir, 'FootballSandbox.exe');
  const compileRes = spawnSync(
    csc,
    [
      '/nologo',
      '/target:winexe',
      `/out:${outExe}`,
      '/r:System.dll',
      '/r:System.Drawing.dll',
      '/r:System.Windows.Forms.dll',
      '/r:System.IO.Compression.dll',
      '/r:System.IO.Compression.FileSystem.dll',
      csSource,
    ],
    { cwd: rootDir, encoding: 'utf8' }
  );
  if (compileRes.status !== 0) {
    throw new Error(`编译 FootballSandbox.exe 失败:\n${compileRes.stdout || ''}\n${compileRes.stderr || ''}`);
  }
  console.log('[build-exe] 已生成桌面端可执行程序:', outExe);
  if (!isPack) return;

  const releaseDir = path.join(rootDir, 'release', 'FootballSandbox');
  mkdirSync(releaseDir, { recursive: true });
  mkdirSync(path.join(releaseDir, 'dist', 'server'), { recursive: true });
  mkdirSync(path.join(releaseDir, 'server', 'db'), { recursive: true });
  mkdirSync(path.join(releaseDir, 'server', 'data', 'avatars'), { recursive: true });
  mkdirSync(path.join(releaseDir, 'updates'), { recursive: true });
  mkdirSync(path.join(releaseDir, 'runtime'), { recursive: true });

  copyFileSync(outExe, path.join(releaseDir, 'FootballSandbox.exe'));
  copyFileSync(versionJsonPath, path.join(releaseDir, 'version.json'));
  writeFileSync(
    path.join(releaseDir, 'package.json'),
    JSON.stringify({ name: 'football-lineup-sandbox-portable', version: versionInfo.version, private: true }, null, 2) + '\n',
    'utf8'
  );

  // 1. 使用 esbuild 将服务端打包为单文件 (仅保留原生模块 better-sqlite3 外部加载)
  await esbuild.build({
    entryPoints: [path.join(rootDir, 'server', 'index.ts')],
    bundle: true,
    platform: 'node',
    target: 'node24',
    format: 'cjs',
    outfile: path.join(releaseDir, 'dist', 'server', 'index.js'),
    external: ['better-sqlite3'],
  });

  // 2. 同步前端静态产物与数据库 SQL
  const distClientSrc = path.join(rootDir, 'dist', 'client');
  if (existsSync(distClientSrc)) {
    rmSync(path.join(releaseDir, 'dist', 'client'), { recursive: true, force: true });
    cpSync(distClientSrc, path.join(releaseDir, 'dist', 'client'), { recursive: true });
  }
  for (const sqlName of ['schema.sql', 'players_catalog_1000.sql']) {
    const srcSql = path.join(rootDir, 'server', 'db', sqlName);
    if (existsSync(srcSql)) {
      copyFileSync(srcSql, path.join(releaseDir, 'server', 'db', sqlName));
    }
  }

  // 3. 首次打包时同步现有数据库与头像，后续打包保留目标目录已有用户数据
  const srcDb = path.join(rootDir, 'server', 'data', 'sandbox.sqlite');
  const destDb = path.join(releaseDir, 'server', 'data', 'sandbox.sqlite');
  if (existsSync(srcDb) && !existsSync(destDb)) {
    copyFileSync(srcDb, destDb);
  }
  const srcAvatars = path.join(rootDir, 'server', 'data', 'avatars');
  if (existsSync(srcAvatars)) {
    cpSync(srcAvatars, path.join(releaseDir, 'server', 'data', 'avatars'), { recursive: true, force: false });
  }

  // 4. 复制最小原生运行时 (node.exe 与 better-sqlite3 预编译二进制)
  const runtimeNode = path.join(releaseDir, 'runtime', 'node.exe');
  if (!existsSync(runtimeNode) && existsSync(process.execPath)) {
    copyFileSync(process.execPath, runtimeNode);
  }
  for (const modName of ['better-sqlite3', 'bindings', 'file-uri-to-path']) {
    const modSrc = path.join(rootDir, 'node_modules', modName);
    const modDest = path.join(releaseDir, 'node_modules', modName);
    if (!existsSync(modSrc)) continue;
    mkdirSync(modDest, { recursive: true });
    for (const sub of ['package.json', 'lib', 'build', 'bindings.js', 'index.js']) {
      const pSrc = path.join(modSrc, sub);
      if (existsSync(pSrc)) cpSync(pSrc, path.join(modDest, sub), { recursive: true });
    }
  }

  // 5. 生成可供更新渠道分发的增量更新包 release/FootballSandbox-Update.zip
  const updateStageDir = path.join(rootDir, '.tmp', 'update-bundle-stage');
  rmSync(updateStageDir, { recursive: true, force: true });
  mkdirSync(path.join(updateStageDir, 'dist'), { recursive: true });
  mkdirSync(path.join(updateStageDir, 'server', 'db'), { recursive: true });
  cpSync(path.join(releaseDir, 'dist'), path.join(updateStageDir, 'dist'), { recursive: true });
  cpSync(path.join(releaseDir, 'server', 'db'), path.join(updateStageDir, 'server', 'db'), { recursive: true });
  copyFileSync(versionJsonPath, path.join(updateStageDir, 'version.json'));
  const zipOut = path.join(rootDir, 'release', 'FootballSandbox-Update.zip');
  rmSync(zipOut, { force: true });
  spawnSync('tar', ['-a', '-c', '-f', zipOut, '-C', updateStageDir, 'dist', 'server', 'version.json'], { cwd: rootDir });
  console.log('[build-exe] 已生成独立 EXE 发行目录:', releaseDir);
  console.log('[build-exe] 已生成更新渠道分发包:', zipOut);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
