import type { Response } from 'express';
import { buildAdminState, buildPublicState } from '../db/client.js';

interface SseClient {
  id: string;
  view: 'stage' | 'admin';
  res: Response;
}

const clients = new Map<string, SseClient>();

export function registerSseClient(res: Response, view: 'stage' | 'admin'): void {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const client: SseClient = { id, view, res };
  clients.set(id, client);

  const initialPayload = view === 'admin' ? buildAdminState() : buildPublicState();
  sendEvent(res, 'state', initialPayload);

  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 20000);

  res.on('close', () => {
    clearInterval(heartbeat);
    clients.delete(id);
  });
}

function sendEvent(res: Response, event: string, data: unknown): void {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Ignore closed socket errors
  }
}

export function broadcastState(options?: { adminOnly?: boolean }): void {
  let hasAdmin = false;
  let hasStage = false;

  for (const client of clients.values()) {
    if (client.view === 'admin') {
      hasAdmin = true;
    } else if (!options?.adminOnly && client.view === 'stage') {
      hasStage = true;
    }
    if (hasAdmin && (hasStage || options?.adminOnly)) {
      break;
    }
  }

  if (!hasAdmin && !hasStage) {
    return;
  }

  const publicState = hasStage || hasAdmin ? buildPublicState() : null;
  const adminState = hasAdmin && publicState ? buildAdminState(publicState) : (hasAdmin ? buildAdminState() : null);

  for (const client of clients.values()) {
    if (client.view === 'admin' && adminState) {
      sendEvent(client.res, 'state', adminState);
    } else if (!options?.adminOnly && publicState) {
      sendEvent(client.res, 'state', publicState);
    }
  }
}
