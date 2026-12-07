import React, { useState, useEffect, useId, useMemo } from 'react';
import type { AvatarAuditStatus } from '../../shared/types';

export type PositionCategory = 'FWD' | 'MID' | 'DEF' | 'GK';

export interface FifaPlayerAvatarProps {
  variant: 'draft-card' | 'pitch-token';
  player: {
    id?: number;
    playerId?: number;
    standardName?: string;
    canonicalName?: string;
    englishName?: string;
    primaryPosition?: string;
    positionLabel?: string;
    isSuperstar: boolean;
    avatarUrl?: string | null;
    avatarStatus?: AvatarAuditStatus;
  };
  team?: 'champion' | 'challenger';
  compact?: boolean;
  activePosCode?: string;
  proficiencyBadge?: React.ReactNode;
  slotNumber?: number;
  drawnTag?: string;
  mysteryMode?: boolean;
  className?: string;
}

export function getPositionCategoryInfo(pos?: string): {
  category: PositionCategory;
  bgGradient: string;
  textColor: string;
} {
  const p = (pos || '').toUpperCase();
  if (p.includes('GK') || p.includes('门将')) {
    return {
      category: 'GK',
      bgGradient: 'from-amber-950/80 via-amber-900/40 to-slate-950/90',
      textColor: 'text-amber-400',
    };
  }
  if (p.includes('CB') || p.includes('LB') || p.includes('RB') || p.includes('WB') || p.includes('SW') || p.includes('卫')) {
    return {
      category: 'DEF',
      bgGradient: 'from-blue-950/80 via-blue-900/40 to-slate-950/90',
      textColor: 'text-blue-400',
    };
  }
  if (
    p.includes('CM') || p.includes('DM') || p.includes('AM') || p.includes('LM') ||
    p.includes('RM') || p.includes('腰') || p.includes('中场') || p.includes('前卫')
  ) {
    return {
      category: 'MID',
      bgGradient: 'from-emerald-950/80 via-emerald-900/40 to-slate-950/90',
      textColor: 'text-emerald-400',
    };
  }
  return {
    category: 'FWD',
    bgGradient: 'from-rose-950/80 via-rose-900/40 to-slate-950/90',
    textColor: 'text-rose-400',
  };
}

interface ShieldBgProps {
  isSuperstar: boolean;
  uid: string;
}

const FutShieldSvg: React.FC<ShieldBgProps> = ({ isSuperstar, uid }) => {
  const bgId = "bg-" + uid;
  const borderId = "border-" + uid;
  const patId = "pat-" + uid;

  return (
    <svg
      className="absolute inset-0 w-full h-full pointer-events-none"
      viewBox="0 0 100 135"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        {isSuperstar ? (
          <>
            <linearGradient id={bgId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#1e1035" />
              <stop offset="50%" stopColor="#0b172e" />
              <stop offset="100%" stopColor="#050714" />
            </linearGradient>
            <linearGradient id={borderId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="30%" stopColor="#c084fc" />
              <stop offset="60%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#eab308" />
            </linearGradient>
            <pattern id={patId} width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="0" y2="8" stroke="#fde047" strokeWidth="0.75" strokeOpacity="0.18" />
            </pattern>
          </>
        ) : (
          <>
            <linearGradient id={bgId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2c200a" />
              <stop offset="50%" stopColor="#191307" />
              <stop offset="100%" stopColor="#0a0803" />
            </linearGradient>
            <linearGradient id={borderId} x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#fef08a" />
              <stop offset="35%" stopColor="#eab308" />
              <stop offset="70%" stopColor="#854d0e" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
            <pattern id={patId} width="100" height="4" patternUnits="userSpaceOnUse">
              <line x1="0" y1="2" x2="100" y2="2" stroke="#eab308" strokeWidth="0.5" strokeOpacity="0.12" />
            </pattern>
          </>
        )}
      </defs>

      <path
        d="M 8 0 L 92 0 L 100 8 L 100 106 L 50 135 L 0 106 L 0 8 Z"
        fill={"url(#" + bgId + ")"}
        stroke={"url(#" + borderId + ")"}
        strokeWidth="2"
      />

      <path
        d="M 8 0 L 92 0 L 100 8 L 100 106 L 50 135 L 0 106 L 0 8 Z"
        fill={"url(#" + patId + ")"}
      />

      <path
        d="M 10 3 L 90 3 L 97 10 L 97 103 L 50 131 L 3 103 L 3 10 Z"
        fill="none"
        stroke={isSuperstar ? '#fde047' : '#eab308'}
        strokeWidth="0.75"
        strokeOpacity="0.45"
      />

      {isSuperstar ? (
        <g transform="translate(50, 6) scale(0.6) translate(-10, -7)">
          <path
            d="M 2 2 L 6 9 L 10 3 L 14 9 L 18 2 L 16 12 L 4 12 Z"
            fill="#fef08a"
            stroke="#ca8a04"
            strokeWidth="0.6"
          />
          <circle cx="10" cy="1" r="1.2" fill="#fde047" />
        </g>
      ) : (
        <g stroke="#ca8a04" strokeWidth="0.6" strokeOpacity="0.6" fill="none">
          <line x1="38" y1="5" x2="62" y2="5" />
          <polygon points="50,3 52,6 48,6" fill="#eab308" />
        </g>
      )}
    </svg>
  );
};

export const FifaPlayerAvatar: React.FC<FifaPlayerAvatarProps> = ({
  variant,
  player,
  team,
  compact = false,
  activePosCode,
  proficiencyBadge,
  slotNumber,
  drawnTag,
  mysteryMode = false,
  className = '',
}) => {
  const rawId = useId();
  const uid = useMemo(() => rawId.replace(/[^a-zA-Z0-9_-]/g, ''), [rawId]);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [player.avatarUrl, player.avatarStatus]);

  const hasValidAvatar = Boolean(
    !mysteryMode && player.avatarUrl && !imgError && (!player.avatarStatus || player.avatarStatus === 'APPROVED')
  );
  const displayName = mysteryMode ? '神秘超级巨星' : (player.standardName || player.canonicalName || '未知球星');
  const rawPosCode = (activePosCode || player.primaryPosition || player.positionLabel || 'FWD').trim().toUpperCase();
  const posCode = mysteryMode ? '???' : rawPosCode;
  const { category: rawPosCategory, bgGradient: rawBgGradient, textColor: rawTextColor } = getPositionCategoryInfo(rawPosCode);
  const posCategory = mysteryMode ? 'MYSTERY' : rawPosCategory;
  const posBgGradient = mysteryMode ? 'from-slate-950 via-[#0d0818] to-black' : rawBgGradient;
  const posTextColor = mysteryMode ? 'text-amber-300' : rawTextColor;
  const isSuperstar = Boolean(player.isSuperstar);

  if (variant === 'draft-card') {
    return (
      <div
        className={"group relative flex flex-col justify-between overflow-hidden rounded-xl select-none transition-all duration-200 " + (isSuperstar ? "shadow-[0_0_16px_rgba(234,179,8,0.3)] hover:shadow-[0_0_22px_rgba(250,204,21,0.5)]" : "shadow-[0_4px_12px_rgba(0,0,0,0.5)] hover:shadow-[0_0_16px_rgba(234,179,8,0.3)]") + " " + className}
        style={{
          width: '100%',
          height: '184px',
        }}
      >
        <FutShieldSvg isSuperstar={isSuperstar} uid={uid} />

        <div className="relative z-10 w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden pt-2 px-1">
          {hasValidAvatar ? (
            <div className={"w-full h-full rounded-t-lg flex items-center justify-center bg-gradient-to-b " + posBgGradient}>
              <img
                src={player.avatarUrl!}
                alt={displayName}
                onError={() => setImgError(true)}
                loading="lazy"
                className="w-full h-full object-cover object-top select-none pointer-events-none transition-transform duration-300 group-hover:scale-105"
                style={{
                  filter: 'contrast(1.08) saturate(1.12) drop-shadow(0 4px 6px rgba(0,0,0,0.45))',
                }}
              />
            </div>
          ) : mysteryMode ? (
            <div className={"relative w-full h-full rounded-t-lg flex items-center justify-center bg-gradient-to-b " + posBgGradient}>
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_42%,rgba(234,179,8,0.22),transparent_68%)] pointer-events-none" />
              <img
                src="/illustrations/fifa-player-silhouette.svg"
                alt="神秘超级巨星黑脸剪影"
                className="w-full h-full object-contain object-top select-none pointer-events-none"
                style={{
                  filter: 'brightness(0.12) contrast(1.6) drop-shadow(0 0 10px rgba(250,204,21,0.45))',
                }}
              />
              <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-2">
                <div className="w-12 h-12 rounded-full bg-slate-950/90 border-2 border-amber-400/80 shadow-[0_0_20px_rgba(250,204,21,0.75)] flex items-center justify-center">
                  <span className="text-3xl font-black font-mono text-amber-300 drop-shadow-[0_0_10px_rgba(250,204,21,0.95)]">
                    ?
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className={"w-full h-full rounded-t-lg flex items-center justify-center bg-gradient-to-b " + posBgGradient}>
              <img
                src="/illustrations/fifa-player-silhouette.svg"
                alt="FIFA 球星剪影"
                className="w-full h-full object-contain object-top select-none pointer-events-none opacity-85 transition-opacity"
                style={{
                  filter: 'contrast(1.08) saturate(1.12) drop-shadow(0 4px 6px rgba(0,0,0,0.45))',
                }}
              />
            </div>
          )}
        </div>

        <div className="absolute top-2 left-2 z-20 flex flex-col items-center leading-none pointer-events-none">
          <span className="text-[12px] sm:text-[13px] font-mono font-black tracking-tighter text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
            {posCode}
          </span>
          <span className={"text-[8px] font-mono font-bold tracking-tight uppercase " + posTextColor + " drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"}>
            {posCategory}
          </span>
          {isSuperstar && (
            <span className="mt-0.5 text-amber-300 text-[11px] drop-shadow-[0_0_5px_rgba(250,204,21,0.9)]" title="超级巨星">
              ★
            </span>
          )}
        </div>

        {drawnTag && (
          <div className="absolute top-2 right-2 z-20 max-w-[55%] truncate px-1.5 py-0.5 rounded bg-slate-950/80 border border-amber-500/30 text-[8px] font-mono text-amber-300/90 pointer-events-none">
            {drawnTag}
          </div>
        )}

        <div className="relative z-20 w-[92%] mx-auto mb-2 text-center">
          <div
            className={"py-1 px-1.5 rounded bg-gradient-to-r from-slate-950/95 via-slate-900/95 to-slate-950/95 border backdrop-blur-sm shadow-md transform -skew-x-3 transition-colors " + (isSuperstar ? "border-amber-400/70 shadow-[0_0_8px_rgba(234,179,8,0.25)]" : "border-amber-500/40")}
          >
            <div className="transform skew-x-3">
              <div
                className={"text-xs sm:text-[13px] font-black tracking-wide truncate " + (isSuperstar ? "text-amber-100 group-hover:text-amber-300" : "text-white") + " drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]"}
              >
                {displayName}
              </div>
              {(mysteryMode || player.englishName) && (
                <div className="text-[8px] sm:text-[9px] font-mono text-slate-400 truncate tracking-wider uppercase leading-tight mt-0.5">
                  {mysteryMode ? 'MYSTERY SUPERSTAR' : player.englishName}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const teamBorderClass =
    team === 'champion'
      ? 'border-amber-400/80 bg-gradient-to-r from-rose-950/90 via-slate-900/95 to-amber-950/90 shadow-[0_0_6px_rgba(245,158,11,0.3)]'
      : team === 'challenger'
      ? 'border-cyan-400/80 bg-gradient-to-r from-blue-950/90 via-slate-900/95 to-cyan-950/90 shadow-[0_0_6px_rgba(6,182,212,0.3)]'
      : 'border-slate-700 bg-slate-950/90';

  return (
    <div
      className={"group relative flex flex-col justify-between overflow-hidden rounded-lg select-none transition-all " + (isSuperstar ? "shadow-[0_0_10px_rgba(234,179,8,0.3)]" : "shadow-[0_2px_8px_rgba(0,0,0,0.4)]") + " " + className}
      style={{
        width: '100%',
        maxWidth: '86px',
        height: compact ? '58px' : '70px',
      }}
    >
      <FutShieldSvg isSuperstar={isSuperstar} uid={uid} />

      <div className="relative z-20 flex items-center justify-between w-full px-1 pt-0.5 leading-none pointer-events-none">
        <div className="flex items-center gap-0.5 min-w-0">
          {slotNumber !== undefined && (
            <span className="text-[8px] font-mono font-bold text-slate-300">
              #{slotNumber}
            </span>
          )}
          <span className={"text-[8px] sm:text-[9px] font-mono font-black " + posTextColor}>
            {posCode}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {proficiencyBadge}
          {isSuperstar && (
            <span className="text-amber-300 text-[9px] drop-shadow-[0_0_4px_rgba(250,204,21,0.8)]" title="超巨">
              ★
            </span>
          )}
        </div>
      </div>

      <div className="relative z-10 w-full flex-1 min-h-0 flex items-center justify-center overflow-hidden px-1">
        {hasValidAvatar ? (
          <div className={"w-full h-full rounded flex items-center justify-center bg-gradient-to-b " + posBgGradient}>
            <img
              src={player.avatarUrl!}
              alt={displayName}
              onError={() => setImgError(true)}
              loading="lazy"
              className="w-full h-full object-cover object-top select-none pointer-events-none"
              style={{
                filter: 'contrast(1.08) saturate(1.12) drop-shadow(0 4px 6px rgba(0,0,0,0.45))',
              }}
            />
          </div>
        ) : (
          <div className={"w-full h-full rounded flex items-center justify-center bg-gradient-to-b " + posBgGradient}>
            <img
              src="/illustrations/fifa-player-silhouette.svg"
              alt="FIFA 球星剪影"
              className="w-full h-full object-contain object-top select-none pointer-events-none opacity-85"
              style={{
                filter: 'contrast(1.08) saturate(1.12) drop-shadow(0 4px 6px rgba(0,0,0,0.45))',
              }}
            />
          </div>
        )}
      </div>

      <div className="relative z-20 w-[94%] mx-auto mb-0.5 text-center">
        <div className={"px-1 py-0.5 rounded border backdrop-blur-sm transform -skew-x-2 " + teamBorderClass}>
          <div className="transform skew-x-2">
            <div
              className={"font-black text-white truncate leading-tight " + (compact ? "text-[8px]" : "text-[9px] sm:text-[10px]")}
            >
              {displayName}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default FifaPlayerAvatar;

