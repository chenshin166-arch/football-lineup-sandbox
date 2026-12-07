import { PITCH_GRID_MAP } from '../../shared/types';
import type { PitchGridId, PublicMatchState, SquadPlayer, TeamConfiguration, TeamSide } from '../../shared/types';

export interface FormationValidationResult {
  isValid: boolean;
  hasGk: boolean;
  hasInvalidGrid: boolean;
  overlappingGrids: PitchGridId[];
  summary: string;
}

export interface TeamReadinessItem {
  id: 'player_count' | 'attack_formation' | 'defense_formation' | 'superstar_limit';
  title: string;
  passed: boolean;
  summary: string;
}

export interface TeamReadiness {
  side: TeamSide;
  teamName: string;
  isReady: boolean;
  playerCount: number;
  superstarCount: number;
  superstarLimit: number;
  items: TeamReadinessItem[];
  blockingReasons: string[];
}

export interface MatchReadiness {
  isReadyToStart: boolean;
  isBusy: boolean;
  status: PublicMatchState['status'];
  connected: boolean;
  champion: TeamReadiness;
  challenger: TeamReadiness;
  blockingReasons: string[];
  actionType: 'START' | 'RESUME_PLAYING' | 'VIEW_REPORT' | 'BUSY' | 'DISCONNECTED' | 'BLOCKED';
  actionLabel: string;
}

export function validateFormationGrids(players: SquadPlayer[], mode: 'attack' | 'defense'): FormationValidationResult {
  const modeZh = mode === 'attack' ? '进攻' : '防守';
  const getGrid = (p: SquadPlayer) => (mode === 'attack' ? p.attackGridId : p.defenseGridId);
  let hasInvalidGrid = false;
  let hasGk = false;
  const gridCounts = new Map<PitchGridId, number>();
  for (const player of players) {
    const gridId = getGrid(player);
    if (!gridId || !Object.hasOwn(PITCH_GRID_MAP, gridId)) hasInvalidGrid = true;
    if (gridId === 'GK') hasGk = true;
    gridCounts.set(gridId, (gridCounts.get(gridId) ?? 0) + 1);
  }
  const overlappingGrids: PitchGridId[] = [];
  for (const [gridId, count] of gridCounts.entries()) {
    if (count > 1) overlappingGrids.push(gridId);
  }
  const errors: string[] = [];
  if (hasInvalidGrid) errors.push('存在无效球场格子');
  if (!hasGk) errors.push('缺少守门员 (GK)');
  if (overlappingGrids.length > 0) {
    const overlapLabels = overlappingGrids.map((id) => PITCH_GRID_MAP[id]?.code || id).join(', ');
    errors.push(`位置重叠: ${overlapLabels}`);
  }
  const isValid = !hasInvalidGrid && hasGk && overlappingGrids.length === 0;
  const summary = isValid ? `${modeZh}阵型合法 (含GK且无重叠)` : `${modeZh}阵型不合规: ${errors.join('、')}`;
  return { isValid, hasGk, hasInvalidGrid, overlappingGrids, summary };
}

export function evaluateTeamReadiness(team: TeamConfiguration, side: TeamSide, superstarLimit: number): TeamReadiness {
  const sideZh = side === 'CHAMPION' ? '擂主' : '挑战者';
  const teamName = team.managerName || sideZh;
  const playerCount = team.players.length;
  const superstarCount = team.players.filter((p) => p.isSuperstar).length;
  const items: TeamReadinessItem[] = [];
  const blockingReasons: string[] = [];
  const isCountPass = playerCount === 11;
  const countSummary = isCountPass ? '11/11 人满编' : `${playerCount}/11 人 (${playerCount < 11 ? `缺 ${11 - playerCount} 人` : `超 ${playerCount - 11} 人`})`;
  items.push({ id: 'player_count', title: '首发人数', passed: isCountPass, summary: countSummary });
  if (!isCountPass) blockingReasons.push(`${sideZh}首发人数未达标 (${countSummary})`);
  const atkResult = validateFormationGrids(team.players, 'attack');
  items.push({ id: 'attack_formation', title: '进攻阵型', passed: atkResult.isValid, summary: atkResult.summary });
  if (!atkResult.isValid) blockingReasons.push(`${sideZh}${atkResult.summary}`);
  const defResult = validateFormationGrids(team.players, 'defense');
  items.push({ id: 'defense_formation', title: '防守阵型', passed: defResult.isValid, summary: defResult.summary });
  if (!defResult.isValid) blockingReasons.push(`${sideZh}${defResult.summary}`);
  const isSuperPass = superstarCount <= superstarLimit;
  const superSummary = isSuperPass ? `${superstarCount}/${superstarLimit} 名额` : `${superstarCount}/${superstarLimit} (超额 ${superstarCount - superstarLimit} 人)`;
  items.push({ id: 'superstar_limit', title: '超巨额度', passed: isSuperPass, summary: superSummary });
  if (!isSuperPass) blockingReasons.push(`${sideZh}超级巨星超额 (${superSummary})`);
  return { side, teamName, isReady: blockingReasons.length === 0, playerCount, superstarCount, superstarLimit, items, blockingReasons };
}

export function evaluateMatchReadiness(publicState: PublicMatchState | null, connected: boolean): MatchReadiness {
  if (!publicState) {
    const dummyTeam: TeamReadiness = {
      side: 'CHAMPION', teamName: '擂主', isReady: false, playerCount: 0,
      superstarCount: 0, superstarLimit: 2, items: [], blockingReasons: ['未同步到对局数据'],
    };
    return {
      isReadyToStart: false, isBusy: false, status: 'DRAFTING', connected,
      champion: dummyTeam, challenger: { ...dummyTeam, side: 'CHALLENGER', teamName: '挑战者' },
      blockingReasons: ['未同步到对局数据'], actionType: 'BLOCKED', actionLabel: '开始比赛 (等待同步)',
    };
  }
  const { status, superstarLimit, championTeam, challengerTeam, isSimulatingStage1, isSimulatingStage2 } = publicState;
  const isBusy = Boolean(isSimulatingStage1 || isSimulatingStage2);
  const champion = evaluateTeamReadiness(championTeam, 'CHAMPION', superstarLimit);
  const challenger = evaluateTeamReadiness(challengerTeam, 'CHALLENGER', superstarLimit);
  const blockingReasons: string[] = [];
  if (!connected) blockingReasons.push('网络连接已断开，请等待重连');
  if (isBusy) blockingReasons.push('比赛推演中，请稍候');
  blockingReasons.push(...champion.blockingReasons);
  blockingReasons.push(...challenger.blockingReasons);

  let actionType: MatchReadiness['actionType'] = 'BLOCKED';
  let actionLabel = '开始比赛 (未就绪)';
  if (status === 'STAGE2_PLAYING') {
    actionType = 'RESUME_PLAYING';
    actionLabel = '继续观看比赛实况';
  } else if (status === 'FINISHED') {
    actionType = 'VIEW_REPORT';
    actionLabel = '查看终场战报';
  } else if (isBusy) {
    actionType = 'BUSY';
    actionLabel = '比赛推演中...';
  } else if (!connected) {
    actionType = 'DISCONNECTED';
    actionLabel = '开始比赛 (网络断开)';
  } else if (blockingReasons.length === 0 && (status === 'DRAFTING' || status === 'STAGE1_READY')) {
    actionType = 'START';
    actionLabel = '开始比赛';
  } else {
    actionType = 'BLOCKED';
    actionLabel = '开始比赛 (未就绪)';
  }
  return {
    isReadyToStart: actionType === 'START',
    isBusy, status, connected, champion, challenger, blockingReasons, actionType, actionLabel,
  };
}
