import express from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { adminRouter } from './routes/admin.js';
import { handleDrawTag, handleGetEvents, handleGetState, matchRouter } from './routes/match.js';
import { playersRouter } from './routes/players.js';
import { simulationRouter } from './routes/simulation.js';

const port = Number(process.env.PORT ?? 3187);
const host = process.env.HOST ?? '127.0.0.1';
const appRole = (process.env.APP_ROLE ?? 'all').toLowerCase() as 'all' | 'stage' | 'admin';
const enableIsolatedPorts = process.env.ENABLE_ISOLATED_PORTS === '1';
const stagePort = Number(process.env.STAGE_PORT ?? 6187);
const adminPort = Number(process.env.ADMIN_PORT ?? 6188);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}
const clientDirectory = path.resolve('dist/client');
const indexHtmlPath = path.join(clientDirectory, 'index.html');
const runtimeAvatarsDir = path.resolve('server/data/avatars');

function createRoleApp(roleMode: 'all' | 'stage' | 'admin') {
  const instance = express();
  instance.disable('x-powered-by');
  instance.get('/api/health', (_request, response) => {
    response.json({ status: 'ok', role: roleMode });
  });
  instance.use(express.json({ limit: '100kb' }));
  if (roleMode === 'stage') {
    instance.use((req, _res, next) => {
      if (req.query && typeof req.query === 'object') {
        req.query.view = 'stage';
      }
      next();
    });
    instance.use('/api/admin', (_req, res) => {
      res.status(403).json({ error: 'STAGE_PORT_ISOLATED', message: '主舞台投屏专口禁止访问导播后台接口' });
    });
  }
  instance.get('/api/state', handleGetState);
  instance.get('/api/events', handleGetEvents);
  instance.post('/api/draw-tag', handleDrawTag);
  instance.use('/api/players', playersRouter);
  instance.use('/api/match', matchRouter);
  instance.use('/api/simulate', simulationRouter);
  if (roleMode !== 'stage') {
    instance.use('/api/admin', adminRouter);
  }
  instance.use('/api', (_request, response) => {
    response.status(404).json({ error: 'API_NOT_FOUND' });
  });
  instance.use('/avatars/players', express.static(runtimeAvatarsDir));
  if (existsSync(indexHtmlPath)) {
    instance.use(express.static(clientDirectory, { index: false }));
    instance.get(['/', '/admin', '/admin/'], (request, response) => {
      const rawIndexHtml = readFileSync(indexHtmlPath, 'utf8');
      const role = roleMode === 'admin' ? 'admin' : roleMode === 'stage' ? 'stage' : request.path.startsWith('/admin') ? 'admin' : 'stage';
      const html = rawIndexHtml.replace('</head>', '<script>window.__SANDBOX_ROLE__=' + JSON.stringify(role) + ';</script></head>');
      response.type('html').send(html);
    });
  }
  return instance;
}

const app = createRoleApp(appRole);
const server = app.listen(port, host, () => {
  console.log(`Football sandbox server (${appRole}): http://${host}:${port}`);
});
server.on('error', (error) => {
  console.error('Server failed to start:', error.message);
  process.exitCode = 1;
});

const extraServers: Array<ReturnType<typeof app.listen>> = [];
if (enableIsolatedPorts) {
  for (const item of [
    { role: 'stage' as const, targetPort: stagePort },
    { role: 'admin' as const, targetPort: adminPort },
  ]) {
    if (item.targetPort > 0 && item.targetPort <= 65535 && item.targetPort !== port) {
      const subApp = createRoleApp(item.role);
      const subSrv = subApp.listen(item.targetPort, host, () => {
        console.log(`Football sandbox isolated ${item.role} server: http://${host}:${item.targetPort}`);
      });
      subSrv.on('error', (err) => {
        console.warn(`Optional ${item.role} port ${item.targetPort} unavailable:`, err.message);
      });
      extraServers.push(subSrv);
    }
  }
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close();
    for (const s of extraServers) s.close();
  });
}
