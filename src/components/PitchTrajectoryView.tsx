import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { renderHighlightedText } from '../utils/highlightPlayers';
import type {
  MatchHighlightEvent,
  SquadPlayer,
  TeamConfiguration,
  MatchActionStep,
  DuelActionType,
} from '../../shared/types';

export interface PitchTrajectoryViewProps {
  championTeam: TeamConfiguration;
  challengerTeam: TeamConfiguration;
  activeEvent: MatchHighlightEvent | null;
  eventIndex?: number;
  currentSubStepIndex?: number;
  className?: string;
  hideBottomCommentary?: boolean;
}

interface ProjectedPlayer {
  player: SquadPlayer;
  isChampion: boolean;
  baseX: number;
  baseY: number;
  actionX: number;
  actionY: number;
  x: number; // 0 ~ 100%
  y: number; // 0 ~ 100%
  row: number;
  col: number;
  gridId: string;
  isInvolved: boolean;
  role: 'ACTOR' | 'SECONDARY' | 'DEFENDER' | 'SHOOTER' | 'ASSISTER' | 'GK' | 'NEUTRAL';
  hasAdvanced: boolean;
  badgeText?: string;
  isAnkleBroken?: boolean;
  rotation?: number;
  posCode: string;
}

interface JerseyPlayerTokenProps {
  player: SquadPlayer;
  isChampion: boolean;
  posCode: string;
  gridId: string;
  isInvolved: boolean;
  role?: ProjectedPlayer['role'];
}

function formatPitchShortName(rawName: string): string {
  const trimmed = (rawName || '').trim();
  if (trimmed === '克里斯蒂亚诺·罗纳尔多') return 'C·罗纳尔多';
  if (trimmed.includes('·') && trimmed.length > 4) {
    const parts = trimmed.split('·').filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }
  return trimmed;
}

export const JerseyPlayerToken: React.FC<JerseyPlayerTokenProps> = ({
  player,
  isChampion,
  posCode,
  gridId,
  isInvolved,
}) => {
  const isGK = gridId === 'GK' || posCode === 'GK';

  const kit = useMemo(() => {
    if (isChampion) {
      if (isGK) {
        return { startColor: '#d97706', endColor: '#92400e', trimColor: '#fde047', gradId: `grad_champ_gk_${player.slotIndex}` };
      }
      return { startColor: '#e11d48', endColor: '#9f1239', trimColor: '#fbbf24', gradId: `grad_champ_out_${player.slotIndex}` };
    }
    if (isGK) {
      return { startColor: '#059669', endColor: '#065f46', trimColor: '#34d399', gradId: `grad_chall_gk_${player.slotIndex}` };
    }
    return { startColor: '#0284c7', endColor: '#075985', trimColor: '#38bdf8', gradId: `grad_chall_out_${player.slotIndex}` };
  }, [isChampion, isGK, player.slotIndex]);

  const displayPos = useMemo(() => {
    if (isGK) return 'GK';
    const raw = posCode || player.positionLabel || player.primaryPosition || 'FW';
    return raw.trim().slice(0, 3).toUpperCase();
  }, [isGK, posCode, player.positionLabel, player.primaryPosition]);
  const shortName = useMemo(() => formatPitchShortName(player.canonicalName), [player.canonicalName]);

  return (
    <div className="flex flex-col items-center justify-center pointer-events-none select-none">
      <div className="relative w-[30px] h-[26px] drop-shadow-md">
        <svg viewBox="0 0 32 28" className="w-full h-full overflow-visible">
          <defs>
            <linearGradient id={kit.gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={kit.startColor} />
              <stop offset="100%" stopColor={kit.endColor} />
            </linearGradient>
          </defs>
          <path
            d="M 12 4 Q 16 7.5 20 4 L 28 8.5 L 26 14.5 L 22.5 12 L 22 25 L 10 25 L 9.5 12 L 6 14.5 L 4 8.5 Z"
            fill={`url(#${kit.gradId})`}
            stroke={kit.trimColor}
            strokeWidth="0.9"
            strokeLinejoin="round"
          />
          <path d="M 12 4 Q 16 7.5 20 4" fill="none" stroke={kit.trimColor} strokeWidth="1.2" strokeLinecap="round" />
          <path d="M 4 8.5 L 6 14.5" fill="none" stroke={kit.trimColor} strokeWidth="1.1" strokeLinecap="round" />
          <path d="M 28 8.5 L 26 14.5" fill="none" stroke={kit.trimColor} strokeWidth="1.1" strokeLinecap="round" />
          <text x="16" y="19" textAnchor="middle" fontSize="7.5" fontWeight="900" fill="#ffffff" fontFamily="ui-monospace, monospace, sans-serif" letterSpacing="-0.3">
            {displayPos}
          </text>
          {player.isSuperstar && (
            <g transform="translate(19.5, -0.5)">
              <path d="M 0.5 5.5 L 2.5 1.5 L 5 4 L 7.5 1.5 L 9.5 5.5 Z" fill="#fbbf24" stroke="#78350f" strokeWidth="0.5" />
              <circle cx="2.5" cy="1.5" r="0.6" fill="#fef08a" />
              <circle cx="5" cy="4" r="0.6" fill="#fef08a" />
              <circle cx="7.5" cy="1.5" r="0.6" fill="#fef08a" />
            </g>
          )}
        </svg>
      </div>
      <div
        className={`mt-0.5 px-1.5 py-[1px] rounded text-center whitespace-nowrap transition-colors duration-150 border ${
          isInvolved
            ? 'bg-amber-400 text-slate-950 border-amber-200 font-black shadow-[0_0_8px_rgba(245,158,11,0.85)]'
            : isChampion
            ? 'bg-slate-950/95 text-white border-rose-500/70 font-extrabold'
            : 'bg-slate-950/95 text-white border-cyan-400/70 font-extrabold'
        }`}
        style={{ maxWidth: '84px' }}
      >
        <span className="block text-[11px] sm:text-xs font-extrabold tracking-tight truncate drop-shadow">
          {shortName}
        </span>
      </div>
    </div>
  );
};

type ShotPositionType = 'BOX_FINISH' | 'LONG_RANGE' | 'WING_CUT_OR_STANDARD';

function detectShotPositionType(narrative: string, shooterRow = 1): ShotPositionType {
  if (/弧顶|禁区前沿|禁区外|外围|三十米|远射|世界波|冷箭|重炮|任意球|拔脚|怒射|爆射|超远/.test(narrative)) {
    return 'LONG_RANGE';
  }
  if (/单刀|突入禁区|门前|抢点|头球|头槌|狮子摇头|甩头|角球|补射|垫射|捅射|包抄|近距离/.test(narrative)) {
    return 'BOX_FINISH';
  }
  if (shooterRow >= 2) {
    return 'LONG_RANGE';
  }
  if (/禁区|推射|凌空|死角/.test(narrative)) {
    return 'BOX_FINISH';
  }
  return 'WING_CUT_OR_STANDARD';
}

function isShotAttempt(eventType?: string, narrative: string = ''): boolean {
  if (eventType === 'GOAL' || eventType === 'SAVE' || eventType === 'PENALTY_ROUND') return true;
  return /射门|内切|冷箭|抽射|劲射|推射|头球|打门|远射|世界波|重炮|单刀|挑射|吊射|爆射|垫射|抢点|补射|怒射|起脚|施射|主罚|点球/.test(narrative);
}

function resolveTokenCollisions(nodes: ProjectedPlayer[]): ProjectedPlayer[] {
  const out = nodes.map((n) => ({
    ...n,
    actionX: n.gridId === 'GK' ? n.actionX : Math.max(13, Math.min(87, n.actionX)),
    actionY: Math.max(15, Math.min(85, n.actionY)),
  }));
  const rolePriority = (r: ProjectedPlayer['role']) =>
    r === 'ACTOR' || r === 'SHOOTER' || r === 'GK' ? 0 : r === 'SECONDARY' || r === 'ASSISTER' ? 1 : r === 'DEFENDER' ? 2 : 3;
  for (let pass = 0; pass < 10; pass++) {
    for (let i = 0; i < out.length; i++) {
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i];
        const b = out[j];
        const dx = b.actionX - a.actionX;
        const dy = b.actionY - a.actionY;
        const minDx = a.isInvolved || b.isInvolved ? 14.0 : 12.2;
        const minDy = a.isInvolved || b.isInvolved ? 15.0 : 13.2;
        if (Math.abs(dx) < minDx && Math.abs(dy) < minDy) {
          const pa = rolePriority(a.role);
          const pb = rolePriority(b.role);
          const signX = dx === 0 ? (a.isChampion ? -1 : 1) : (dx > 0 ? 1 : -1);
          const signY = dy === 0 ? (i % 2 === 0 ? -1 : 1) : (dy > 0 ? 1 : -1);
          const penX = (minDx - Math.abs(dx)) / minDx;
          const penY = (minDy - Math.abs(dy)) / minDy;
          const pushXOnly = penX < penY;
          const moveX = pushXOnly ? (minDx - Math.abs(dx) + 0.4) * 0.65 * signX : (minDx - Math.abs(dx)) * 0.2 * signX;
          const moveY = !pushXOnly ? (minDy - Math.abs(dy) + 0.4) * 0.65 * signY : (minDy - Math.abs(dy)) * 0.2 * signY;
          if (pa > pb && a.gridId !== 'GK') {
            a.actionX = Math.max(13, Math.min(87, a.actionX - moveX));
            a.actionY = Math.max(15, Math.min(85, a.actionY - moveY));
          } else if (pb > pa && b.gridId !== 'GK') {
            b.actionX = Math.max(13, Math.min(87, b.actionX + moveX));
            b.actionY = Math.max(15, Math.min(85, b.actionY + moveY));
          } else {
            if (a.gridId !== 'GK') {
              a.actionX = Math.max(13, Math.min(87, a.actionX - moveX * 0.5));
              a.actionY = Math.max(15, Math.min(85, a.actionY - moveY * 0.5));
            }
            if (b.gridId !== 'GK') {
              b.actionX = Math.max(13, Math.min(87, b.actionX + moveX * 0.5));
              b.actionY = Math.max(15, Math.min(85, b.actionY + moveY * 0.5));
            }
          }
        }
      }
    }
  }
  return out.map((n) => ({ ...n, x: n.actionX, y: n.actionY }));
}

export const PitchTrajectoryView: React.FC<PitchTrajectoryViewProps> = ({
  championTeam,
  challengerTeam,
  activeEvent,
  eventIndex,
  currentSubStepIndex,
  className = '',
  hideBottomCommentary = false,
}) => {
  const attackingSide = activeEvent?.attackingSide || 'CHAMPION';
  const isChampAttacking = attackingSide === 'CHAMPION';
  const narrative = activeEvent?.narrative || '';
  const isGoal = activeEvent?.eventType === 'GOAL';
  const isSave = activeEvent?.eventType === 'SAVE';
  const isCard = activeEvent?.eventType === 'CARD';
  const hasShot = isShotAttempt(activeEvent?.eventType, narrative);
  const animKey = `${activeEvent?.minute ?? 0}_${activeEvent?.eventType ?? ''}_${eventIndex ?? 0}`;

  const actionSteps = activeEvent?.actionSteps;
  const hasActionSteps = Boolean(actionSteps && actionSteps.length > 0);
  const subStepCount = hasActionSteps ? actionSteps!.length : 0;
  const rawSubStep = typeof currentSubStepIndex === 'number' ? currentSubStepIndex : subStepCount;
  const activeSubStep = activeEvent?.eventType === 'DUEL_HIGHLIGHT' && subStepCount > 0
    ? Math.min(rawSubStep, subStepCount - 1)
    : rawSubStep;
  const isDuelSubStep = hasActionSteps && activeSubStep < subStepCount;
  const currentStep: MatchActionStep | null = isDuelSubStep ? actionSteps![activeSubStep] : null;
  const isFinishStep = !hasActionSteps || activeSubStep >= subStepCount;

  const involvedNames = useMemo(
    () => new Set(activeEvent?.involvedPlayers || []),
    [activeEvent]
  );

  const isPlayerInvolved = (canonicalName: string): boolean => {
    if (involvedNames.has(canonicalName)) return true;
    for (const raw of involvedNames) {
      const trimmed = raw?.trim();
      if (trimmed && trimmed === canonicalName) {
        return true;
      }
    }
    return false;
  };

  const calcBaseCoords = (player: SquadPlayer, isChampion: boolean) => {
    const isAttacking = isChampion ? attackingSide === 'CHAMPION' : attackingSide === 'CHALLENGER';
    const gridId = isAttacking ? player.attackGridId : player.defenseGridId;

    if (gridId === 'GK') {
      return { baseX: isChampion ? 8 : 92, baseY: 50, row: 5, col: 2, gridId };
    }

    const match = gridId.match(/R(\d+)_C(\d+)/);
    const row = match ? parseInt(match[1], 10) : 2;
    const col = match ? parseInt(match[2], 10) : 2;
    const effectiveCol = isChampion ? col : 4 - col;
    const rowYOffset = row === 2 ? (effectiveCol <= 1 ? 3.5 : effectiveCol >= 3 ? -3.5 : 0) : 0;
    const baseY = 15 + effectiveCol * 17.5 + rowYOffset;
    const isStaticHalf = !activeEvent || activeEvent.eventType === 'TACTICAL_SHIFT';
    let baseX: number;
    if (isStaticHalf) {
      baseX = isChampion ? 18 + (4 - row) * 7.8 : 82 - (4 - row) * 7.8;
    } else if (isChampion) {
      baseX = isAttacking ? 20 + (4 - row) * 8.8 : 18 + (4 - row) * 8.2;
    } else {
      baseX = isAttacking ? 80 - (4 - row) * 8.8 : 82 - (4 - row) * 8.2;
    }
    return { baseX, baseY, row, col, gridId };
  };

  const projectedPlayers: ProjectedPlayer[] = useMemo(() => {
    const tacticalShift = isChampAttacking ? 6 : -6;
    const allBase = [
      ...championTeam.players.map((p) => ({
        player: p,
        isChampion: true,
        ...calcBaseCoords(p, true),
        isInvolved: isPlayerInvolved(p.canonicalName),
        posCode: (p.positionLabel || p.primaryPosition || 'FWD').trim().toUpperCase(),
      })),
      ...challengerTeam.players.map((p) => ({
        player: p,
        isChampion: false,
        ...calcBaseCoords(p, false),
        isInvolved: isPlayerInvolved(p.canonicalName),
        posCode: (p.positionLabel || p.primaryPosition || 'FWD').trim().toUpperCase(),
      })),
    ];

    if (!activeEvent) {
      return resolveTokenCollisions(allBase.map((b) => ({
        ...b,
        actionX: b.baseX,
        actionY: b.baseY,
        x: b.baseX,
        y: b.baseY,
        role: 'NEUTRAL' as const,
        hasAdvanced: false,
      })));
    }

    if (isDuelSubStep && currentStep) {
      const stepActorIsChamp = currentStep.actorSide ? currentStep.actorSide === 'champion' : isChampAttacking;
      const stepActor = currentStep.actorName;
      const stepSecondary = currentStep.secondaryPlayerName;
      const stepDefender = currentStep.defenderName;
      const pts = currentStep.pathPoints || [];
      const rawEndPt = pts.length > 0 ? pts[pts.length - 1] : null;
      const endPt = rawEndPt
        ? {
            x: stepActorIsChamp
              ? Math.max(58, Math.min(84, rawEndPt.x))
              : Math.min(42, Math.max(16, rawEndPt.x)),
            y: Math.max(18, Math.min(82, rawEndPt.y)),
          }
        : null;

      return resolveTokenCollisions(allBase.map((b) => {
        const isActor = b.isChampion === stepActorIsChamp && b.player.canonicalName === stepActor;
        const isSecondary = Boolean(stepSecondary && b.isChampion === stepActorIsChamp && b.player.canonicalName === stepSecondary);
        const isDefender = Boolean(stepDefender && b.isChampion !== stepActorIsChamp && b.player.canonicalName === stepDefender);

        let actionX = b.baseX;
        let actionY = b.baseY;
        let role: ProjectedPlayer['role'] = 'NEUTRAL';
        let badgeText: string | undefined;
        let isAnkleBroken = false;
        let rotation: number | undefined;

        if (isActor) {
          role = 'ACTOR';
          if (currentStep.actionType === 'PITCH_CONFLICT') {
            actionX = stepActorIsChamp ? 39 : 61;
            actionY = 50;
            badgeText = currentStep.badgeText || '💢顶牛冲突';
          } else if (currentStep.actionType === 'TACKLE_INJURY') {
            actionX = stepActorIsChamp ? 39 : 61;
            actionY = 50;
            rotation = -20;
            badgeText = currentStep.stepIndex >= 1 ? '💪咬牙坚持' : '🩹痛苦倒地';
          } else if (currentStep.actionType === 'SLIDING_TACKLE' || currentStep.actionType === 'INTERCEPTION') {
            const tacklePt = endPt || { x: stepActorIsChamp ? 62 : 38, y: 50 };
            actionX = currentStep.outcome === 'SUCCESS'
              ? (stepActorIsChamp ? Math.min(86, tacklePt.x + 6) : Math.max(14, tacklePt.x - 6))
              : (stepActorIsChamp ? Math.max(14, tacklePt.x - 5) : Math.min(86, tacklePt.x + 5));
            actionY = Math.max(16, Math.min(84, tacklePt.y - 5));
            badgeText = currentStep.outcome === 'SUCCESS' ? '⚡突破过人' : '⚡带球推进';
          } else if (endPt) {
            actionX = endPt.x;
            actionY = endPt.y;
            badgeText = currentStep.badgeText;
          } else {
            actionX = stepActorIsChamp ? Math.min(85, b.baseX + 14) : Math.max(15, b.baseX - 14);
            actionY = b.baseY;
            badgeText = currentStep.badgeText;
          }
        } else if (isSecondary) {
          role = 'SECONDARY';
          badgeText = currentStep.actionType === 'COUNTER_LAUNCH' ? '⚡前插接应' : '🎯一脚出球';
          actionX = stepActorIsChamp ? Math.min(82, b.baseX + 10) : Math.max(18, b.baseX - 10);
          actionY = Math.max(20, Math.min(80, b.baseY));
        } else if (isDefender) {
          role = 'DEFENDER';
          const refPt = endPt || { x: b.baseX, y: b.baseY };
          if (currentStep.actionType === 'PITCH_CONFLICT') {
            actionX = stepActorIsChamp ? 61 : 39;
            actionY = 50;
            badgeText = currentStep.stepIndex >= 1 ? '🟨黄牌警告' : '💢推搡对峙';
          } else if (currentStep.actionType === 'TACKLE_INJURY') {
            actionX = stepActorIsChamp ? 61 : 39;
            actionY = 52;
            badgeText = currentStep.stepIndex >= 1 ? '🟨犯规警告' : '⚠️凶狠放铲';
          } else if (currentStep.actionType === 'ANKLE_BREAKER') {
            isAnkleBroken = true;
            actionX = Math.max(12, Math.min(88, refPt.x + (stepActorIsChamp ? -8 : 8)));
            actionY = Math.max(15, Math.min(85, refPt.y + (refPt.y > 50 ? -12 : 12)));
            rotation = actionY > 50 ? -18 : 18;
            badgeText = '🌪️被晃飞';
          } else if (currentStep.actionType === 'SLIDING_TACKLE' || currentStep.actionType === 'INTERCEPTION') {
            const tacklePt = endPt || { x: stepActorIsChamp ? 62 : 38, y: 50 };
            actionX = tacklePt.x;
            actionY = Math.max(16, Math.min(84, tacklePt.y + 5));
            badgeText = currentStep.outcome === 'SUCCESS' ? '⚠️铲抢落空' : (currentStep.badgeText || '🛡️精准拦截');
          } else if (currentStep.actionType === 'CHAIN_DRIBBLE') {
            actionX = Math.max(12, Math.min(88, refPt.x + (stepActorIsChamp ? -8 : 8)));
            actionY = Math.max(15, Math.min(85, refPt.y + (refPt.y > 50 ? -11 : 11)));
            badgeText = '🛡️受迫失位';
          }
        } else {
          actionX = b.baseX;
          actionY = b.baseY;
          if (
            (currentStep.actionType === 'PITCH_CONFLICT' || currentStep.actionType === 'TACKLE_INJURY') &&
            Math.abs(actionX - 50) < 25 &&
            actionY > 21 &&
            actionY < 66
          ) {
            actionY = actionY < 44 ? 19 : 68;
          }
        }

        const isInvolved = isActor || isSecondary || isDefender;
        const moveDist = Math.hypot(actionX - b.baseX, actionY - b.baseY);
        return {
          ...b,
          actionX,
          actionY,
          x: actionX,
          y: actionY,
          role,
          isInvolved,
          badgeText,
          isAnkleBroken,
          rotation,
          hasAdvanced: moveDist > 6,
        };
      }));
    }

    const attackingInvolved = allBase.filter((b) => b.isInvolved && b.isChampion === isChampAttacking);
    let defendingInvolved = allBase.filter((b) => b.isInvolved && b.isChampion !== isChampAttacking);

    let shooterBase = attackingInvolved[0];
    let assisterBase = attackingInvolved[1];

    if (!shooterBase) {
      const attackingSidePlayers = allBase.filter((b) => b.isChampion === isChampAttacking);
      attackingSidePlayers.sort((a, b) => a.row - b.row);
      shooterBase = attackingSidePlayers[0] || allBase[0];
    } else if (attackingInvolved.length >= 2) {
      const n0 = attackingInvolved[0].player.canonicalName;
      const n1 = attackingInvolved[1].player.canonicalName;
      const idx0 = narrative.indexOf(n0);
      const idx1 = narrative.indexOf(n1);
      const snip0 = idx0 >= 0 ? narrative.slice(idx0, Math.min(narrative.length, idx0 + n0.length + 22)).split(/[，,！!。]/)[0] : '';
      const snip1 = idx1 >= 0 ? narrative.slice(idx1, Math.min(narrative.length, idx1 + n1.length + 22)).split(/[，,！!。]/)[0] : '';
      const shootRx = /射门|内切|冷箭|抽射|劲射|推射|头球|打门|远射|世界波|重炮|单刀|挑射|吊射|爆射|垫射|抢点|补射|怒射|起脚|施射|破门|死角|入网/;
      const passRx = /传球|助攻|送出|直塞|横传|传中|分球|策动|挑传|倒三角|回做|妙传|斜塞/;
      if (shootRx.test(snip1) && !shootRx.test(snip0)) {
        shooterBase = attackingInvolved[1];
        assisterBase = attackingInvolved[0];
      } else if (passRx.test(snip0) && !passRx.test(snip1)) {
        assisterBase = attackingInvolved[0];
        shooterBase = attackingInvolved[1];
      } else if (passRx.test(snip1) && !passRx.test(snip0)) {
        assisterBase = attackingInvolved[1];
        shooterBase = attackingInvolved[0];
      } else if (attackingInvolved[1].row < attackingInvolved[0].row) {
        shooterBase = attackingInvolved[1];
        assisterBase = attackingInvolved[0];
      }
    }

    let sActionX = shooterBase.baseX;
    let sActionY = shooterBase.baseY;
    const shotType = detectShotPositionType(narrative, shooterBase.row);
    if (activeEvent.eventType === 'PENALTY_ROUND') {
      sActionX = isChampAttacking ? 86 : 14;
      sActionY = 50;
    } else if (hasShot || isGoal || isSave) {
      if (isChampAttacking) {
        if (shotType === 'BOX_FINISH') {
          sActionX = 84;
          sActionY = Math.max(36, Math.min(64, 50 + (shooterBase.baseY - 50) * 0.35));
        } else if (shotType === 'LONG_RANGE') {
          sActionX = 75;
          sActionY = Math.max(32, Math.min(68, 50 + (shooterBase.baseY - 50) * 0.45));
        } else {
          sActionX = 79;
          sActionY = Math.max(30, Math.min(70, 50 + (shooterBase.baseY - 50) * 0.55));
        }
      } else {
        if (shotType === 'BOX_FINISH') {
          sActionX = 16;
          sActionY = Math.max(36, Math.min(64, 50 + (shooterBase.baseY - 50) * 0.35));
        } else if (shotType === 'LONG_RANGE') {
          sActionX = 25;
          sActionY = Math.max(32, Math.min(68, 50 + (shooterBase.baseY - 50) * 0.45));
        } else {
          sActionX = 21;
          sActionY = Math.max(30, Math.min(70, 50 + (shooterBase.baseY - 50) * 0.55));
        }
      }
    }

    const isBlockedShot = !isGoal && !isSave && /封堵|挡出/.test(narrative);
    if (isBlockedShot && defendingInvolved.length === 0) {
      const stepDefName = activeEvent.actionSteps?.find((s) => s.defenderName)?.defenderName;
      const stepDef = stepDefName
        ? allBase.find((b) => b.isChampion !== isChampAttacking && b.player.canonicalName === stepDefName)
        : undefined;
      if (stepDef) {
        defendingInvolved = [stepDef];
      } else {
        const candidates = allBase
          .filter((b) => b.isChampion !== isChampAttacking && b.gridId !== 'GK')
          .sort((a, b) => Math.hypot(a.baseX - sActionX, a.baseY - sActionY) - Math.hypot(b.baseX - sActionX, b.baseY - sActionY));
        if (candidates[0]) defendingInvolved = [candidates[0]];
      }
    }

    return resolveTokenCollisions(allBase.map((b) => {
      const isShooter = b.player.canonicalName === shooterBase.player.canonicalName && b.isChampion === shooterBase.isChampion;
      const isAssister = assisterBase && b.player.canonicalName === assisterBase.player.canonicalName && b.isChampion === assisterBase.isChampion;
      const isDefender = defendingInvolved.some((d) => d.player.canonicalName === b.player.canonicalName && d.isChampion === b.isChampion);
      let actionX = b.baseX;
      let actionY = b.baseY;
      let role: ProjectedPlayer['role'] = 'NEUTRAL';
      let badgeText: string | undefined;

      if (isShooter) {
        role = 'SHOOTER';
        actionX = sActionX;
        actionY = sActionY;
        badgeText = isGoal ? '⚽ 破门得分' : isSave ? '🧤 射门扑救' : hasShot ? '🎯 起脚打门' : undefined;
      } else if (isAssister) {
        role = 'ASSISTER';
        badgeText = '👟 关键助攻';
        if (isChampAttacking) {
          actionX = b.row >= 2 ? Math.min(sActionX - 10, Math.max(b.baseX + 16, 60)) : Math.min(sActionX - 6, Math.max(b.baseX + 4, 68));
          actionY = Math.max(26, Math.min(74, 50 + (b.baseY - 50) * 0.8));
        } else {
          actionX = b.row >= 2 ? Math.max(sActionX + 10, Math.min(b.baseX - 16, 40)) : Math.max(sActionX + 6, Math.min(b.baseX - 4, 32));
          actionY = Math.max(26, Math.min(74, 50 + (b.baseY - 50) * 0.8));
        }
      } else if (isDefender) {
        if (b.gridId === 'GK') {
          role = 'GK';
          badgeText = isSave ? '🧤 神勇扑救' : isGoal ? '🥅 失球' : '🧤 门将';
          if (isSave) {
            actionX = isChampAttacking ? 91 : 9;
            actionY = sActionY > 50 ? 54 : (sActionY < 50 ? 46 : 50);
          }
        } else {
          role = 'DEFENDER';
          badgeText = '🛡️ 封堵防守';
          actionX = isChampAttacking ? Math.min(90, sActionX + 6) : Math.max(10, sActionX - 6);
          actionY = Math.max(22, Math.min(78, sActionY + (50 - sActionY) * 0.28));
        }
      } else {
        actionX = b.baseX;
        actionY = b.baseY;
      }

      const isInvolved = isShooter || Boolean(isAssister) || isDefender;
      const moveDist = Math.hypot(actionX - b.baseX, actionY - b.baseY);
      const hasAdvanced = moveDist > 6;
      return { ...b, isInvolved, actionX, actionY, x: actionX, y: actionY, role, badgeText, hasAdvanced };
    }));
  }, [championTeam, challengerTeam, attackingSide, activeEvent, isChampAttacking, narrative, hasShot, isGoal, isSave, involvedNames, isDuelSubStep, currentStep]);

  const shooterNode = useMemo(() => projectedPlayers.find((p) => p.role === 'SHOOTER'), [projectedPlayers]);
  const assisterNode = useMemo(() => projectedPlayers.find((p) => p.role === 'ASSISTER'), [projectedPlayers]);
  const actorNode = useMemo(() => projectedPlayers.find((p) => p.role === 'ACTOR'), [projectedPlayers]);
  const secondaryNode = useMemo(() => projectedPlayers.find((p) => p.role === 'SECONDARY'), [projectedPlayers]);
  const duelDefenderNode = useMemo(() => projectedPlayers.find((p) => p.role === 'DEFENDER' && p.isInvolved), [projectedPlayers]);
  const advancedPlayers = useMemo(() => projectedPlayers.filter((p) => p.hasAdvanced), [projectedPlayers]);
  const targetGoal = useMemo(() => (isChampAttacking ? { x: 98, y: 50 } : { x: 2, y: 50 }), [isChampAttacking]);

  const ballFinal = useMemo(() => {
    const targetGoalX = isChampAttacking ? 98 : 2;
    const isBlocked = !isGoal && !isSave && /封堵|挡出/.test(narrative);
    if (isGoal) {
      return {
        x: targetGoalX,
        y: shooterNode ? (shooterNode.actionY > 50 ? 53 : (shooterNode.actionY < 50 ? 47 : 50)) : 50,
      };
    }
    if (isSave) {
      return {
        x: isChampAttacking ? 93 : 7,
        y: shooterNode ? (shooterNode.actionY > 50 ? 54 : (shooterNode.actionY < 50 ? 46 : 50)) : 50,
      };
    }
    if (isBlocked && duelDefenderNode) {
      return {
        x: duelDefenderNode.actionX,
        y: duelDefenderNode.actionY,
      };
    }
    if (hasShot) {
      return {
        x: targetGoalX,
        y: shooterNode ? (shooterNode.actionY > 50 ? 63 : 37) : 50,
      };
    }
    return {
      x: shooterNode?.actionX ?? (isChampAttacking ? 75 : 25),
      y: shooterNode?.actionY ?? 50,
    };
  }, [isGoal, isSave, hasShot, isChampAttacking, shooterNode, narrative, duelDefenderNode]);

  const ballKeyframes = useMemo(() => {
    if (!activeEvent) return null;

    if (isDuelSubStep && currentStep) {
      if (currentStep.actionType === 'PITCH_CONFLICT') {
        const cX = actorNode && duelDefenderNode ? (actorNode.actionX + duelDefenderNode.actionX) / 2 : (actorNode?.actionX ?? 50);
        const cY = (actorNode?.actionY ?? 50) + 2;
        return {
          left: [`${cX}%`, `${cX}%`],
          top: [`${cY}%`, `${cY}%`],
          times: [0, 1],
        };
      }

      if (currentStep.actionType === 'TACKLE_INJURY') {
        const cX = actorNode && duelDefenderNode ? (actorNode.actionX + duelDefenderNode.actionX) / 2 : (actorNode?.actionX ?? 50);
        const cY = (actorNode?.actionY ?? 50) + 1;
        if (currentStep.stepIndex >= 1) {
          return {
            left: [`${cX}%`, `${cX}%`],
            top: [`${cY}%`, `${cY}%`],
            times: [0, 1],
          };
        }
        const startX = actorNode?.baseX ?? 50;
        const startY = actorNode?.baseY ?? 50;
        return {
          left: [`${startX}%`, `${cX}%`, `${cX}%`],
          top: [`${startY}%`, `${cY}%`, `${cY}%`],
          times: [0, 0.6, 1],
        };
      }

      if (currentStep.actionType === 'CHAIN_DRIBBLE' || currentStep.actionType === 'ANKLE_BREAKER') {
        if (actorNode) {
          const midX = (actorNode.baseX + actorNode.actionX) / 2;
          const midY = (actorNode.baseY + actorNode.actionY) / 2 + (actorNode.actionY > 50 ? -5 : 5);
          return {
            left: [`${actorNode.baseX}%`, `${midX}%`, `${actorNode.actionX}%`],
            top: [`${actorNode.baseY}%`, `${midY}%`, `${actorNode.actionY}%`],
            times: [0, 0.5, 1],
          };
        }
      }

      if (currentStep.actionType === 'ONE_TOUCH_COMBO' || currentStep.actionType === 'THROUGH_PASS') {
        const aX = actorNode?.baseX ?? (isChampAttacking ? 35 : 65);
        const aY = actorNode?.baseY ?? 50;
        const sX = secondaryNode?.actionX ?? (isChampAttacking ? 55 : 45);
        const sY = secondaryNode?.actionY ?? 50;
        const fX = actorNode?.actionX ?? (isChampAttacking ? 70 : 30);
        const fY = actorNode?.actionY ?? 50;
        return {
          left: [`${aX}%`, `${sX}%`, `${fX}%`],
          top: [`${aY}%`, `${sY}%`, `${fY}%`],
          times: [0, 0.45, 1],
        };
      }

      if (currentStep.actionType === 'COUNTER_LAUNCH') {
        if (actorNode) {
          return {
            left: [`${actorNode.baseX}%`, `${actorNode.actionX}%`],
            top: [`${actorNode.baseY}%`, `${actorNode.actionY}%`],
            times: [0, 1],
          };
        }
      }

      if (currentStep.actionType === 'SLIDING_TACKLE' || currentStep.actionType === 'INTERCEPTION') {
        const aX = actorNode?.baseX ?? (isChampAttacking ? 45 : 55);
        const aY = actorNode?.baseY ?? 50;
        const imp = duelDefenderNode ? { x: duelDefenderNode.actionX, y: duelDefenderNode.actionY } : { x: isChampAttacking ? 62 : 38, y: 50 };
        if (currentStep.outcome !== 'SUCCESS') {
          return {
            left: [`${aX}%`, `${imp.x}%`, `${imp.x}%`],
            top: [`${aY}%`, `${imp.y}%`, `${imp.y}%`],
            times: [0, 0.65, 1],
          };
        }
        const throughX = actorNode?.actionX ?? (isChampAttacking ? Math.min(90, imp.x + 8) : Math.max(10, imp.x - 8));
        const throughY = actorNode?.actionY ?? imp.y;
        return {
          left: [`${aX}%`, `${imp.x}%`, `${throughX}%`],
          top: [`${aY}%`, `${imp.y}%`, `${throughY}%`],
          times: [0, 0.6, 1],
        };
      }
    }

    if (!shooterNode) return null;
    if (assisterNode && hasShot) {
      return {
        left: [`${assisterNode.actionX}%`, `${shooterNode.actionX}%`, `${ballFinal.x}%`],
        top: [`${assisterNode.actionY}%`, `${shooterNode.actionY}%`, `${ballFinal.y}%`],
        times: [0, 0.42, 1],
      };
    }
    if (hasShot) {
      return {
        left: [`${shooterNode.actionX}%`, `${ballFinal.x}%`],
        top: [`${shooterNode.actionY}%`, `${ballFinal.y}%`],
        times: [0, 1],
      };
    }
    return {
      left: [`${shooterNode.baseX}%`, `${shooterNode.actionX}%`],
      top: [`${shooterNode.baseY}%`, `${shooterNode.actionY}%`],
      times: [0, 1],
    };
  }, [activeEvent, shooterNode, assisterNode, hasShot, ballFinal, isDuelSubStep, currentStep, actorNode, secondaryNode, duelDefenderNode, isChampAttacking]);

  const isTactical = activeEvent?.eventType === 'TACTICAL_SHIFT';

  const actionChineseName = useMemo(() => {
    if (!activeEvent) return 'MATCH LIVE';
    const dict: Record<string, string> = {
      PITCH_CONFLICT: '💥 爆发冲突',
      TACKLE_INJURY: '🚑 铲球受伤',
      CHAIN_DRIBBLE: '⚡ 连续突破',
      ANKLE_BREAKER: '🌪️ 晃飞防守',
      ONE_TOUCH_COMBO: '🎯 一脚配合',
      THROUGH_PASS: '👟 穿透直塞',
      SLIDING_TACKLE: '🛡️ 飞铲断球',
      INTERCEPTION: '🧲 预判拦截',
      COUNTER_LAUNCH: '🚀 极速反击',
      GOAL: '⚽ 进球破门',
      SAVE: '🧤 门将扑救',
      CARD: '🟨 犯规判罚',
      PENALTY_ROUND: '🥅 点球决胜',
      TACTICAL_SHIFT: '📋 战术调整',
      DUEL_HIGHLIGHT: '⚔️ 攻防对决',
      HIGHLIGHT: activeEvent.kind === 'SHOT_BLOCKED' ? '🛡️ 射门封堵' : activeEvent.kind === 'SHOT_OFF_TARGET' ? '🎯 射门偏出' : '🎯 射门威胁',
    };
    if (isDuelSubStep && currentStep) {
      return `${activeEvent.minute}' ${dict[currentStep.actionType] || currentStep.actionType}`;
    }
    return `${activeEvent.minute}' ${dict[activeEvent.eventType] || activeEvent.eventType}`;
  }, [activeEvent, isDuelSubStep, currentStep]);

  return (
    <div className={`relative w-full h-full flex flex-col rounded-2xl overflow-hidden border border-amber-500/30 bg-gradient-to-b from-slate-950 via-[#07130d] to-slate-950 shadow-2xl select-none ${className}`}>
      {/* 顶部高光战术动态条 */}
      <div className="px-4 py-2 bg-slate-950/95 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-mono font-black px-2 py-0.5 rounded bg-amber-500 text-slate-950 shadow-sm">
            {actionChineseName}
          </span>
          <span className="text-slate-400">
            进攻方：
            <span className={attackingSide === 'CHAMPION' ? 'text-rose-400 font-bold' : 'text-cyan-400 font-bold'}>
              {attackingSide === 'CHAMPION' ? `🔴 ${championTeam.managerName} (向右攻)` : `🔵 ${challengerTeam.managerName} (向左攻)`}
            </span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {activeEvent && (
            <span className="font-mono text-xs px-2.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-amber-300 font-bold tabular-nums">
              即时比分 {Math.max(0, (activeEvent.currentScore?.champion ?? 0) - (isDuelSubStep && isGoal && isChampAttacking ? 1 : 0))} : {Math.max(0, (activeEvent.currentScore?.challenger ?? 0) - (isDuelSubStep && isGoal && !isChampAttacking ? 1 : 0))}
            </span>
          )}
          {isDuelSubStep && currentStep?.actionType === 'PITCH_CONFLICT' && (
            <span className="px-2 py-0.5 rounded bg-amber-600 text-white font-black text-[10px] tracking-wider uppercase animate-pulse">
              💥 爆发冲突 !!
            </span>
          )}
          {isDuelSubStep && currentStep?.actionType === 'TACKLE_INJURY' && (
            <span className="px-2 py-0.5 rounded bg-emerald-700 text-white font-black text-[10px] tracking-wider uppercase animate-pulse">
              🚑 队医进场 !!
            </span>
          )}
          {isFinishStep && isGoal && (
            <span className="px-2 py-0.5 rounded bg-rose-600 text-white font-black text-[10px] tracking-wider uppercase animate-bounce">
              ⚽ GOAL !!
            </span>
          )}
          {isFinishStep && isSave && (
            <span className="px-2 py-0.5 rounded bg-emerald-600 text-white font-black text-[10px] tracking-wider uppercase animate-pulse">
              🧤 神勇扑救 !!
            </span>
          )}
        </div>
      </div>

      {/* 欧冠横向 2D 真实球场沙盘 */}
      <div className="relative w-full flex-1 min-h-[220px] bg-[#0c2817] overflow-hidden">
        {/* 草皮纵向明暗相间条纹 */}
        <div className="absolute inset-0 flex pointer-events-none opacity-40">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className={`flex-1 h-full ${i % 2 === 0 ? 'bg-emerald-900/30' : 'bg-emerald-800/10'}`} />
          ))}
        </div>

        {/* 球场 SVG 白线系统 */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 100 100" preserveAspectRatio="none">
          <defs>
            <marker id="arrow-shot" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill={isGoal ? '#f43f5e' : isSave ? '#10b981' : '#f59e0b'} />
            </marker>
            <marker id="arrow-pass" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
            </marker>
            <marker id="arrow-run-champ" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#fbbf24" />
            </marker>
            <marker id="arrow-run-chall" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#06b6d4" />
            </marker>
            <marker id="arrow-tackle" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4" markerHeight="4" orient="auto-start-reverse">
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#f43f5e" />
            </marker>
          </defs>
          {/* 边界白线 */}
          <rect x="2" y="4" width="96" height="92" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          {/* 中线 */}
          <line x1="50" y1="4" x2="50" y2="96" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          {/* 中圈 */}
          <ellipse cx="50" cy="50" rx="9" ry="16" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          <circle cx="50" cy="50" r="0.8" fill="rgba(255,255,255,0.7)" />
          {/* 左侧禁区与球门 */}
          <rect x="2" y="24" width="16" height="52" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          <rect x="2" y="36" width="6" height="28" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          <circle cx="12" cy="50" r="0.8" fill="rgba(255,255,255,0.7)" />
          <rect x="0" y="44" width="2" height="12" fill="rgba(255,255,255,0.2)" stroke="rgba(255,255,255,0.6)" strokeWidth="0.6" />
          {/* 右侧禁区与球门 */}
          <rect x="82" y="24" width="16" height="52" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          <rect x="92" y="36" width="6" height="28" fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth="0.6" />
          <circle cx="88" cy="50" r="0.8" fill="rgba(255,255,255,0.7)" />
          <rect x="98" y="44" width="2" height="12" fill="rgba(255,255,255,0.2)" stroke="rgba(255,255,255,0.6)" strokeWidth="0.6" />

          {/* 1. 原位置虚线圈与前提跑位插上线 */}
          {isFinishStep && advancedPlayers.map((p) => {
            const runColor = p.isChampion ? '#fbbf24' : '#06b6d4';
            const markerUrl = p.isChampion ? 'url(#arrow-run-champ)' : 'url(#arrow-run-chall)';
            const midY = (p.baseY + p.actionY) / 2 - (p.actionY > 50 ? 2 : -2);
            return (
              <g key={`run_${p.player.canonicalName}`}>
                <ellipse cx={p.baseX} cy={p.baseY} rx="1.4" ry="2.4" fill="none" stroke={runColor} strokeWidth="0.7" strokeDasharray="1.5 1.5" opacity="0.8" />
                <ellipse cx={p.baseX} cy={p.baseY} rx="0.5" ry="0.8" fill={runColor} opacity="0.6" />
                <path d={`M ${p.baseX} ${p.baseY} Q ${(p.baseX + p.actionX) / 2} ${midY} ${p.actionX} ${p.actionY}`} fill="none" stroke={runColor} strokeWidth="1.3" strokeDasharray="3 2" markerEnd={markerUrl} opacity="0.9" />
              </g>
            );
          })}

          {/* 2. 助攻传球线 */}
          {isFinishStep && assisterNode && shooterNode && (
            <g key="assist_pass">
              <path
                d={`M ${assisterNode.actionX} ${assisterNode.actionY} Q ${(assisterNode.actionX + shooterNode.actionX) / 2} ${(assisterNode.actionY + shooterNode.actionY) / 2 - 4} ${shooterNode.actionX} ${shooterNode.actionY}`}
                fill="none"
                stroke="#38bdf8"
                strokeWidth="1.4"
                strokeDasharray="2.5 1.5"
                markerEnd="url(#arrow-pass)"
                opacity="0.95"
              />
            </g>
          )}

          {/* 3. 射门弹道线 */}
          {isFinishStep && shooterNode && hasShot && (
            <g key="shot_trajectory">
              <path
                d={`M ${shooterNode.actionX} ${shooterNode.actionY} Q ${(shooterNode.actionX + ballFinal.x) / 2} ${(shooterNode.actionY + ballFinal.y) / 2 - (isGoal ? 3 : 2)} ${ballFinal.x} ${ballFinal.y}`}
                fill="none"
                stroke={isGoal ? '#f43f5e' : isSave ? '#10b981' : '#f59e0b'}
                strokeWidth="2.0"
                strokeDasharray={isGoal ? undefined : '3 1.5'}
                markerEnd="url(#arrow-shot)"
                className={isGoal ? 'animate-pulse' : undefined}
              />
              <path
                d={`M ${shooterNode.actionX} ${shooterNode.actionY} Q ${(shooterNode.actionX + ballFinal.x) / 2} ${(shooterNode.actionY + ballFinal.y) / 2 - (isGoal ? 3 : 2)} ${ballFinal.x} ${ballFinal.y}`}
                fill="none"
                stroke="rgba(255, 255, 255, 0.8)"
                strokeWidth="0.8"
              />
            </g>
          )}

          {/* 4. 对抗子步骤轨迹：过人折线、一脚出球连线、飞铲切入与碰撞环 */}
          {isDuelSubStep && currentStep && (
            <g key={`duel_${currentStep.stepIndex}`}>
              {(currentStep.actionType === 'CHAIN_DRIBBLE' || currentStep.actionType === 'ANKLE_BREAKER') && actorNode && (
                <g>
                  <ellipse cx={actorNode.baseX} cy={actorNode.baseY} rx="1.4" ry="2.4" fill="none" stroke={currentStep.actionType === 'ANKLE_BREAKER' ? '#c084fc' : '#f59e0b'} strokeWidth="0.7" strokeDasharray="1.5 1.5" opacity="0.85" />
                  <path
                    d={`M ${actorNode.baseX} ${actorNode.baseY} Q ${(actorNode.baseX + actorNode.actionX) / 2} ${(actorNode.baseY + actorNode.actionY) / 2 + (actorNode.actionY > 50 ? -5 : 5)} ${actorNode.actionX} ${actorNode.actionY}`}
                    fill="none"
                    stroke={currentStep.actionType === 'ANKLE_BREAKER' ? '#c084fc' : '#f59e0b'}
                    strokeWidth="2.2"
                    strokeDasharray="3 2"
                    markerEnd={actorNode.isChampion ? 'url(#arrow-run-champ)' : 'url(#arrow-run-chall)'}
                    className="animate-pulse"
                  />
                </g>
              )}
              {(currentStep.actionType === 'ONE_TOUCH_COMBO' || currentStep.actionType === 'THROUGH_PASS') && actorNode && secondaryNode && (
                <path
                  d={`M ${actorNode.baseX} ${actorNode.baseY} L ${secondaryNode.actionX} ${secondaryNode.actionY} L ${actorNode.actionX} ${actorNode.actionY}`}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.2"
                  strokeDasharray="3 1.5"
                  markerEnd="url(#arrow-pass)"
                />
              )}
              {currentStep.actionType === 'COUNTER_LAUNCH' && actorNode && (
                <path
                  d={`M ${actorNode.baseX} ${actorNode.baseY} L ${actorNode.actionX} ${actorNode.actionY}`}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth="2.2"
                  strokeDasharray="3 1.5"
                  markerEnd="url(#arrow-pass)"
                />
              )}
              {(currentStep.actionType === 'SLIDING_TACKLE' || currentStep.actionType === 'INTERCEPTION') && duelDefenderNode && (
                <g>
                  {actorNode && (
                    <line
                      x1={actorNode.baseX}
                      y1={actorNode.baseY}
                      x2={actorNode.actionX}
                      y2={actorNode.actionY}
                      stroke={actorNode.isChampion ? '#fbbf24' : '#06b6d4'}
                      strokeWidth="1.8"
                      strokeDasharray="3 2"
                      opacity="0.85"
                    />
                  )}
                  <line
                    x1={duelDefenderNode.baseX}
                    y1={duelDefenderNode.baseY}
                    x2={duelDefenderNode.actionX}
                    y2={duelDefenderNode.actionY}
                    stroke="#f43f5e"
                    strokeWidth="2.4"
                    strokeDasharray="4 2"
                    markerEnd="url(#arrow-tackle)"
                  />
                </g>
              )}
              {currentStep.actionType === 'PITCH_CONFLICT' && actorNode && duelDefenderNode && (
                <g>
                  <line
                    x1={actorNode.actionX}
                    y1={actorNode.actionY}
                    x2={duelDefenderNode.actionX}
                    y2={duelDefenderNode.actionY}
                    stroke="#f59e0b"
                    strokeWidth="2.2"
                    strokeDasharray="2.5 1.5"
                    className="animate-pulse"
                  />
                </g>
              )}
              {currentStep.actionType === 'TACKLE_INJURY' && actorNode && (
                <g>
                  {duelDefenderNode && (
                    <line
                      x1={duelDefenderNode.baseX}
                      y1={duelDefenderNode.baseY}
                      x2={duelDefenderNode.actionX}
                      y2={duelDefenderNode.actionY}
                      stroke="#f43f5e"
                      strokeWidth="2.6"
                      strokeDasharray="3 1.5"
                      markerEnd="url(#arrow-tackle)"
                    />
                  )}
                </g>
              )}
            </g>
          )}
        </svg>

        {/* 动态进球爆裂波与扑救护盾 */}
        {isFinishStep && isGoal && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center justify-center z-20"
            style={{ left: `${Math.max(10, Math.min(90, ballFinal.x))}%`, top: `${ballFinal.y}%` }}
          >
            <span className="w-16 h-16 rounded-full bg-rose-500/30 animate-ping absolute" />
            <span className="w-10 h-10 rounded-full bg-amber-400/50 animate-pulse absolute" />
            <span className="text-xl sm:text-2xl font-black text-amber-300 drop-shadow-[0_0_12px_rgba(244,63,94,0.9)] animate-bounce font-mono">
              GOAL!
            </span>
          </div>
        )}

        {isFinishStep && isSave && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center justify-center z-20"
            style={{ left: `${Math.max(10, Math.min(90, ballFinal.x))}%`, top: `${ballFinal.y}%` }}
          >
            <span className="w-14 h-14 rounded-full bg-emerald-500/30 animate-ping absolute" />
            <span className="text-2xl drop-shadow-[0_0_12px_rgba(16,185,129,0.9)] animate-pulse">
              🛡️
            </span>
          </div>
        )}

        {/* 对抗小事件高清浮动贴图：爆发冲突与铲球受伤 */}
        {isDuelSubStep && currentStep?.actionType === 'PITCH_CONFLICT' && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center justify-center z-50"
            style={{
              left: `${actorNode && duelDefenderNode ? (actorNode.actionX + duelDefenderNode.actionX) / 2 : (actorNode?.actionX ?? 50)}%`,
              top: `${Math.max(20, (actorNode?.actionY ?? 50) - 18)}%`,
            }}
          >
            <div className="relative flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-amber-500/25 animate-ping absolute" />
              <svg className="w-10 h-10 drop-shadow-[0_0_12px_rgba(245,158,11,0.9)] animate-bounce" viewBox="0 0 40 40" fill="none">
                <path d="M 20 2 L 23 14 L 35 15 L 25 22 L 29 34 L 19 26 L 9 33 L 13 21 L 4 14 L 16 13 Z" fill="#ef4444" opacity="0.85" />
                <path d="M 20 6 L 22 15 L 31 16 L 24 21 L 27 30 L 19 24 L 12 29 L 15 20 L 8 15 L 17 14 Z" fill="#fbbf24" />
                <rect x="20" y="8" width="13" height="18" rx="2" fill="#facc15" stroke="#a16207" strokeWidth="1.2" transform="rotate(15 26 17)" className="drop-shadow-md" />
                <rect x="22" y="10" width="9" height="14" rx="1" fill="#fef08a" opacity="0.6" transform="rotate(15 26 17)" />
              </svg>
            </div>
            <div className="mt-1 px-2.5 py-0.5 rounded-full bg-slate-950/95 border border-amber-400 text-amber-300 font-black text-[11px] sm:text-xs shadow-2xl flex items-center gap-1 whitespace-nowrap">
              <span>💥 爆发冲突</span>
              <span className="text-amber-400">·</span>
              <span className="text-yellow-300">🟨 黄牌警告</span>
            </div>
          </div>
        )}

        {isDuelSubStep && currentStep?.actionType === 'TACKLE_INJURY' && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center justify-center z-50"
            style={{
              left: `${actorNode && duelDefenderNode ? (actorNode.actionX + duelDefenderNode.actionX) / 2 : (actorNode?.actionX ?? 50)}%`,
              top: `${Math.max(20, (actorNode?.actionY ?? 50) - 18)}%`,
            }}
          >
            <div className="relative flex items-center justify-center">
              <div className="w-14 h-14 rounded-full border-2 border-emerald-400/80 animate-ping absolute" />
              <div className="w-10 h-10 rounded-full bg-emerald-500/20 animate-pulse absolute" />
              <svg className="w-10 h-10 drop-shadow-[0_0_12px_rgba(16,185,129,0.9)]" viewBox="0 0 36 36" fill="none">
                <path d="M 18 3 L 31 7 C 31 20 18 31 18 33 C 18 31 5 20 5 7 Z" fill="#ffffff" stroke="#10b981" strokeWidth="1.8" />
                <path d="M 15 10 H 21 V 15 H 26 V 21 H 21 V 26 H 15 V 21 H 10 V 15 H 15 Z" fill="#ef4444" />
              </svg>
            </div>
            <div className="mt-1 px-2.5 py-0.5 rounded-full bg-slate-950/95 border border-emerald-400 text-emerald-300 font-black text-[11px] sm:text-xs shadow-2xl flex items-center gap-1 whitespace-nowrap animate-pulse">
              <span>🚑 铲球受伤</span>
              <span className="text-emerald-400">·</span>
              <span>队医进场</span>
            </div>
          </div>
        )}


        {isDuelSubStep && (currentStep?.actionType === 'SLIDING_TACKLE' || currentStep?.actionType === 'INTERCEPTION') && duelDefenderNode && (
          <div
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center z-20"
            style={{ left: `${duelDefenderNode.actionX}%`, top: `${duelDefenderNode.actionY}%` }}
          >
            <div className="w-12 h-12 rounded-full border-2 border-rose-500/70 animate-ping absolute" />
            <div className="w-8 h-8 rounded-full bg-amber-400/20 border border-amber-400/60 absolute" />
          </div>
        )}

        {/* 移动足球 ⚽ 两阶段联动动画 */}
        {ballKeyframes && (
          <motion.div
            key={`ball_${animKey}_${activeSubStep}`}
            initial={{
              left: ballKeyframes.left[0],
              top: ballKeyframes.top[0],
              x: '-50%',
              y: '-50%',
              scale: 0.8,
            }}
            animate={{
              left: ballKeyframes.left,
              top: ballKeyframes.top,
              x: '-50%',
              y: '-50%',
              scale: ballKeyframes.times.map((_, i) => (i === 0 ? 0.85 : i === ballKeyframes.times.length - 1 ? 1.0 : 1.22)),
            }}
            transition={{
              duration: isDuelSubStep ? 1.8 : 2.4,
              times: ballKeyframes.times,
              ease: 'easeInOut',
            }}
            className="absolute text-sm sm:text-base pointer-events-none drop-shadow-[0_0_8px_rgba(255,255,255,0.95)] z-30"
          >
            ⚽
          </motion.div>
        )}

        {/* 22 名球员节点渲染：全部使用稳定节点顺滑过渡至当前动作坐标，消除换步瞬移错位 */}
        {projectedPlayers.map((p) => {
          const tokenKey = `token_${p.isChampion ? 'champ' : 'chall'}_${p.player.slotIndex}`;
          if (p.isInvolved) {
            return (
              <React.Fragment key={tokenKey}>
                {p.isAnkleBroken && (
                  <div
                    className="absolute pointer-events-none opacity-40 blur-[0.6px] z-20 flex flex-col items-center"
                    style={{
                      left: `${(p.baseX + p.actionX) / 2}%`,
                      top: `${(p.baseY + p.actionY) / 2}%`,
                      transform: `translate(-50%, -50%) rotate(${(p.rotation || 15) * 0.6}deg)`,
                    }}
                  >
                    <JerseyPlayerToken
                      player={p.player}
                      isChampion={p.isChampion}
                      posCode={p.posCode}
                      gridId={p.gridId}
                      isInvolved={false}
                    />
                  </div>
                )}
                <motion.div
                initial={false}
                animate={{
                  left: `${p.actionX}%`,
                  top: `${p.actionY}%`,
                  x: '-50%',
                  y: '-50%',
                  rotate: p.rotation || 0,
                }}
                transition={{
                  duration: 0.38,
                  ease: 'easeOut',
                }}
                className={`absolute flex flex-col items-center justify-center select-none cursor-pointer ${p.role === 'ACTOR' || p.role === 'SHOOTER' ? 'z-40' : 'z-30'}`}
              >
                {p.badgeText && (
                  <div className={`absolute left-1/2 -translate-x-1/2 -top-5 z-40 px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-black tracking-tight whitespace-nowrap shadow-xl border ${
                    p.isAnkleBroken
                      ? 'bg-purple-950/90 text-purple-300 border-purple-400 shadow-[0_0_10px_rgba(192,132,252,0.6)]'
                      : p.role === 'DEFENDER'
                      ? 'bg-rose-950/90 text-rose-300 border-rose-400 shadow-[0_0_10px_rgba(244,63,94,0.6)]'
                      : 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-950 border-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.7)]'
                  }`}>
                    {p.badgeText}
                  </div>
                )}
                <JerseyPlayerToken
                  player={p.player}
                  isChampion={p.isChampion}
                  posCode={p.posCode}
                  gridId={p.gridId}
                  isInvolved={true}
                  role={p.role}
                />
              </motion.div>
              </React.Fragment>
            );
          }

          return (
            <div
              key={tokenKey}
              className="absolute flex flex-col items-center justify-center select-none pointer-events-none transition-all duration-700 ease-out z-10 opacity-90 hover:opacity-100"
              style={{ left: `${p.actionX}%`, top: `${p.actionY}%`, transform: 'translate(-50%, -50%)' }}
            >
              <JerseyPlayerToken
                player={p.player}
                isChampion={p.isChampion}
                posCode={p.posCode}
                gridId={p.gridId}
                isInvolved={false}
              />
            </div>
          );
        })}
      </div>

      {/* 底部解说事件战术描述条 */}
      {activeEvent && !hideBottomCommentary && (
        <div className="px-3 py-1.5 sm:px-4 sm:py-2 bg-slate-950/90 border-t border-slate-800 text-xs text-slate-300 flex items-start gap-1.5 sm:gap-2">
          <span className="text-amber-400 font-mono font-bold shrink-0 mt-0.5">实时解说:</span>
          <p className="line-clamp-2 text-slate-200 leading-snug">
            {renderHighlightedText(activeEvent.narrative, {
              championTeam,
              challengerTeam,
              involvedPlayers: activeEvent.involvedPlayers,
            })}
          </p>
        </div>
      )}
    </div>
  );
};
