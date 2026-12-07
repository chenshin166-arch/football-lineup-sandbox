import React from 'react';
import type { SquadPlayer, TeamConfiguration } from '../../shared/types';

export interface HighlightPlayerMeta {
  name: string;
  side: 'CHAMPION' | 'CHALLENGER' | 'NEUTRAL';
  isSuperstar?: boolean;
  isMvp?: boolean;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^$${}()|[\]\\]/g, '\\$&');
}

export function buildPlayerHighlightMap(options: {
  championTeam?: TeamConfiguration | null;
  challengerTeam?: TeamConfiguration | null;
  involvedPlayers?: string[];
  mvpPlayerName?: string | null;
}): Map<string, HighlightPlayerMeta> {
  const map = new Map<string, HighlightPlayerMeta>();
  const mvp = options.mvpPlayerName?.trim();

  const registerPlayer = (p: SquadPlayer, side: 'CHAMPION' | 'CHALLENGER') => {
    const full = p.canonicalName?.trim();
    if (!full) return;
    const meta: HighlightPlayerMeta = {
      name: full,
      side,
      isSuperstar: p.isSuperstar,
      isMvp: Boolean(mvp && full === mvp),
    };
    map.set(full, meta);
    if (full.includes('·')) {
      const parts = full.split('·').map((s) => s.trim()).filter((s) => s.length >= 2);
      const lastPart = parts[parts.length - 1];
      if (lastPart && !map.has(lastPart)) {
        map.set(lastPart, meta);
      }
    }
  };

  options.championTeam?.players?.forEach((p) => registerPlayer(p, 'CHAMPION'));
  options.challengerTeam?.players?.forEach((p) => registerPlayer(p, 'CHALLENGER'));

  options.involvedPlayers?.forEach((raw) => {
    const name = raw?.trim();
    if (name && !map.has(name)) {
      map.set(name, {
        name,
        side: 'NEUTRAL',
        isMvp: Boolean(mvp && name === mvp),
      });
    }
  });

  if (mvp && !map.has(mvp)) {
    map.set(mvp, { name: mvp, side: 'NEUTRAL', isMvp: true });
  }

  return map;
}

export function renderHighlightedText(
  text: string | undefined | null,
  options: {
    championTeam?: TeamConfiguration | null;
    challengerTeam?: TeamConfiguration | null;
    involvedPlayers?: string[];
    mvpPlayerName?: string | null;
  }
): React.ReactNode {
  if (!text) return null;
  const map = buildPlayerHighlightMap(options);
  const keys = Array.from(map.keys()).filter((k) => k.length >= 2);
  if (keys.length === 0) return text;

  keys.sort((a, b) => b.length - a.length);
  const pattern = new RegExp(`(${keys.map(escapeRegExp).join('|')})`, 'g');
  const parts = text.split(pattern);

  if (parts.length <= 1) return text;

  return parts.map((part, idx) => {
    const meta = map.get(part);
    if (!meta) return <React.Fragment key={idx}>{part}</React.Fragment>;

    const badgeStyle =
      meta.side === 'CHAMPION'
        ? 'bg-gradient-to-r from-rose-500/30 via-amber-500/25 to-rose-500/30 text-amber-200 border-amber-400/70 shadow-[0_0_10px_rgba(245,158,11,0.3)]'
        : meta.side === 'CHALLENGER'
        ? 'bg-gradient-to-r from-cyan-500/30 via-sky-500/25 to-cyan-500/30 text-cyan-200 border-cyan-400/70 shadow-[0_0_10px_rgba(6,182,212,0.3)]'
        : 'bg-amber-500/25 text-amber-200 border-amber-400/70 shadow-[0_0_10px_rgba(245,158,11,0.25)]';

    return (
      <span
        key={idx}
        className={`inline-flex items-center gap-0.5 px-1.5 py-0.2 mx-0.5 rounded-md border font-black tracking-wide align-baseline ${badgeStyle}`}
      >
        {meta.isSuperstar && <span className="text-amber-300 text-[10px] leading-none">★</span>}
        <span>{part}</span>
      </span>
    );
  });
}
