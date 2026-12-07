import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { PublicMatchState } from '../../shared/types.js';
import { getCatalogPlayers, getDb, invalidateCatalogCache } from '../db/client.js';
import { broadcastState } from './sseHub.js';
import { rebuildSinglePlayerAvatar } from './avatarAuditService.js';

const attemptedPlayerIds = new Set<number>();
const pendingQueue: number[] = [];
let isProcessing = false;

export function getRuntimeAvatarsDir(): string {
  const dir = path.resolve('server/data/avatars');
  mkdirSync(dir, { recursive: true });
  return dir;
}

async function fetchWikiImageUrl(englishName: string, canonicalName: string): Promise<string | null> {
  const titles = Array.from(
    new Set(
      [
        englishName.trim(),
        `${englishName.trim()} (footballer)`,
        canonicalName.trim(),
      ].filter(Boolean)
    )
  );
  for (const lang of ['en', 'es', 'it', 'pt', 'de', 'fr', 'zh']) {
    try {
      const url =
        `https://${lang}.wikipedia.org/w/api.php?action=query&titles=` +
        encodeURIComponent(titles.join('|')) +
        '&prop=pageimages|pageprops&format=json&pithumbsize=400&redirects=1';
      const res = await fetch(url, {
        headers: { 'User-Agent': 'FootballLineupSandbox/1.0 (https://github.com/sandbox)' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) continue;
      const data = (await res.json()) as {
        query?: {
          pages?: Record<
            string,
            { thumbnail?: { source?: string }; pageprops?: { disambiguation?: string } }
          >;
        };
      };
      for (const page of Object.values(data.query?.pages ?? {})) {
        if (page?.thumbnail?.source && !page?.pageprops?.disambiguation) {
          return page.thumbnail.source.replace(/\?utm_source=.*$/, '');
        }
      }
    } catch {
      // ignore network error
    }
  }
  return null;
}

async function fetchSportsDbImageUrl(englishName: string, canonicalName: string, era?: string): Promise<string | null> {
  if (era === 'LEGEND') {
    return fetchWikiImageUrl(englishName, canonicalName);
  }
  const noAccents = (englishName || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const queries = Array.from(new Set([noAccents, englishName.trim()].filter(Boolean)));
  if (canonicalName === '贝利') queries.unshift('Edson Arantes');
  if (canonicalName === '利利安·图拉姆') queries.push('Lilian Thuram');
  for (const q of queries) {
    try {
      const url = 'https://www.thesportsdb.com/api/v1/json/123/searchplayers.php?p=' + encodeURIComponent(q);
      const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) continue;
      const data = (await res.json()) as { player?: Array<{ strSport?: string; strPosition?: string; strCutout?: string; strThumb?: string }> };
      if (!data?.player?.length) continue;
      const soccer = data.player.filter((p) => {
        const sport = (p.strSport || '').toLowerCase();
        const pos = (p.strPosition || '').toLowerCase();
        return (sport === 'soccer' || sport === 'football') && !pos.includes('manager') && !pos.includes('coach');
      });
      if (soccer.length === 0) continue;
      const withCutout = soccer.find((p) => p.strCutout);
      const chosen = withCutout || soccer.find((p) => p.strThumb);
      const imgUrl = chosen?.strCutout || chosen?.strThumb;
      if (imgUrl) return imgUrl;
    } catch {
      // ignore network error
    }
  }
  return fetchWikiImageUrl(englishName, canonicalName);
}

async function processQueue(): Promise<void> {
  if (isProcessing) return;
  isProcessing = true;
  try {
    while (pendingQueue.length > 0) {
      const playerId = pendingQueue.shift()!;
      const all = getCatalogPlayers();
      const player = all.find((p) => p.id === playerId);
      if (!player || (player.avatarStatus === 'APPROVED' && player.avatarUrl)) continue;
      if (player.avatarStatus === 'FALLBACK_SILHOUETTE') continue;
      await rebuildSinglePlayerAvatar(playerId);
      await new Promise((r) => setTimeout(r, 200));
    }
  } finally {
    isProcessing = false;
  }
}

export function ensureAvatarsForPublicState(state: PublicMatchState): void {
  if (process.env.PORT === '3199') return;
  const all = getCatalogPlayers();
  const byName = new Map(all.map((p) => [p.canonicalName.toLowerCase(), p]));
  const idsToResolve: number[] = [];
  for (const p of [...state.championTeam.players, ...state.challengerTeam.players]) {
    if (!p.avatarUrl) {
      const cat = byName.get(p.canonicalName.toLowerCase());
      if (cat && !cat.avatarUrl && cat.avatarStatus !== 'FALLBACK_SILHOUETTE' && !attemptedPlayerIds.has(cat.id)) {
        attemptedPlayerIds.add(cat.id);
        idsToResolve.push(cat.id);
      }
    }
  }
  for (const c of state.activeDraftSession?.candidates ?? []) {
    const cat = all.find((p) => p.id === c.id);
    if (!c.avatarUrl && cat?.avatarStatus !== 'FALLBACK_SILHOUETTE' && !attemptedPlayerIds.has(c.id)) {
      attemptedPlayerIds.add(c.id);
      idsToResolve.push(c.id);
    }
  }
  if (idsToResolve.length > 0) {
    pendingQueue.push(...idsToResolve);
    void processQueue();
  }
}
