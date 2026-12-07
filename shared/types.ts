export type PitchGridId =
  | 'R0_C0' | 'R0_C1' | 'R0_C2' | 'R0_C3' | 'R0_C4'
  | 'R1_C0' | 'R1_C1' | 'R1_C2' | 'R1_C3' | 'R1_C4'
  | 'R2_C0' | 'R2_C1' | 'R2_C2' | 'R2_C3' | 'R2_C4'
  | 'R3_C0' | 'R3_C1' | 'R3_C2' | 'R3_C3' | 'R3_C4'
  | 'R4_C0' | 'R4_C1' | 'R4_C2' | 'R4_C3' | 'R4_C4'
  | 'GK';

export type AttackTactic =
  | 'HIGH_POSSESSION'      // 高位控球
  | 'QUICK_COUNTER'        // 快速防反
  | 'WING_OVERLOAD'        // 两翼齐飞
  | 'TIKI_TAKA'            // 短传渗透 (Tiki-Taka)
  | 'DIRECT_LONG_BALL'     // 长传冲吊
  | 'CORE_FREE_ROLE';      // 围绕核心自由进攻

export type DefenseTactic =
  | 'GEGENPRESSING'        // 高位压迫
  | 'LOW_BLOCK'            // 低位摆大巴
  | 'ZONAL_MARKING'        // 区域联防
  | 'MAN_MARKING'          // 盯人防守
  | 'MIDFIELD_CHOKE';      // 中场绞杀

export type AvatarAuditStatus =
  | 'PENDING'
  | 'APPROVED'
  | 'REJECTED_NOT_HUMAN'
  | 'REJECTED_WRONG_PERSON'
  | 'REJECTED_WEARING_SUIT'
  | 'REJECTED_BAD_CROP'
  | 'MANUAL_FLAGGED'
  | 'FALLBACK_SILHOUETTE';

export interface SquadPlayer {
  slotIndex: number;               // 0 ~ 10（共 11 名首发）
  playerId?: number;               // 关联 players_catalog.id（若为未收录手动录入球员则为空）
  canonicalName: string;           // 球员标准名称（用于查重与展示）
  englishName?: string;            // 球员英文名称
  drawnTag: string;                // 抽取该球员时命中的词条名称
  isSuperstar: boolean;            // 是否占用超级巨星名额
  attackGridId: PitchGridId;       // 进攻阵型下的所在格子 ID
  defenseGridId: PitchGridId;      // 防守阵型下的所在格子 ID
  positionLabel: string;           // 当前显示位置简写（如 RW, CAM, CB）
  primaryPosition?: string;        // 球员原始擅长主位置（如 ST, CM, LCM, RCM, CAM, CB, GK）
  /** FIFA 风格球员头像 URL（仅在 PitchSandbox 攻防阵容沙盘中渲染） */
  avatarUrl?: string | null;
  avatarStatus?: AvatarAuditStatus;
  avatarAuditReason?: string | null;
}

export interface TeamConfiguration {
  managerName: string;             // 擂主或挑战者名字
  attackTactic: AttackTactic;
  defenseTactic: DefenseTactic;
  players: SquadPlayer[];          // 满编为 11 人
}

/** 攻防对抗子动作类型 */
export type DuelActionType =
  | 'CHAIN_DRIBBLE'      // 连续过人突破
  | 'ANKLE_BREAKER'      // 晃飞/晃倒防守球员
  | 'ONE_TOUCH_COMBO'    // 连续一脚出球配合（Tiki-Taka / 撞墙二过一）
  | 'THROUGH_PASS'       // 穿透性直塞推进
  | 'SLIDING_TACKLE'     // 飞铲破坏/滑铲断球
  | 'INTERCEPTION'       // 预判拦截/卡位抢断
  | 'COUNTER_LAUNCH'     // 断球后快速发起反击
  | 'PITCH_CONFLICT'     // 爆发冲突/顶牛推搡与黄牌警告
  | 'TACKLE_INJURY';     // 铲球受伤/队医进场治疗与轻伤坚持

/** 单个对抗/推进子步骤，用于驱动球场多阶段动画与底部单条字幕切换 */
export interface MatchActionStep {
  stepIndex: number;
  actionType: DuelActionType;
  actorSide: 'champion' | 'challenger';
  actorPlayerId: string;
  actorName: string;
  /** 配合队友（如连续一脚出球的接应人） */
  secondaryPlayerId?: string;
  secondaryPlayerName?: string;
  /** 对抗防守人（如被过掉、被晃飞或执行飞铲的防守球员） */
  defenderPlayerId?: string;
  defenderName?: string;
  /** 动作结果：突破/传切成功，或被防守方成功破坏/断球 */
  outcome: 'SUCCESS' | 'STOPPED_CLEAN' | 'STOPPED_CORNER' | 'COUNTER_TRIGGERED';
  /** 球场归一化坐标路径点（0~100），供 PitchTrajectoryView 渲染折线、滑铲与传切轨迹 */
  pathPoints: Array<{ x: number; y: number }>;
  /** 棋子头顶实时弹出的短标签，如 "⚡连过两人"、"🌪️晃飞防守"、"💥精准飞铲"、"🎯连续一脚出球" */
  badgeText: string;
  /** 当前子步骤对应的底部单条实时解说文案 */
  stepCommentary: string;
}

// 第一阶段：大模型后台暗箱推演输出结构（仅主播后台可见）
export interface Stage1SimulationResult {
  regularTimeScore: { champion: number; challenger: number };
  extraTimeScore?: { champion: number; challenger: number };   // 若常规时间打平则必填
  penaltyScore?: { champion: number; challenger: number };     // 若加时赛仍打平则必填
  winner: 'CHAMPION' | 'CHALLENGER';
  tacticalSummary: string;         // 双方攻防阵型与战术克制关系内部综述
  mvpPlayerName: string;
  playerFeedbacks: {
    side: 'CHAMPION' | 'CHALLENGER';
    playerName: string;
    rating: number;                // 评分 1.0 ~ 10.0（保留一位小数）
    keyStatsSummary: string;       // 如 "1球1助攻，右路3次成功突破"
    performanceNote: string;       // 后台反馈：该球员在当前格子与战术下的具体发挥评价
  }[];
  /** Internal ledger and diagnostics: only included in the admin state. */
  simulation?: SimulationDetails;
}

export interface SimulationShot {
  minute: number;
  phase: 'FIRST_HALF' | 'SECOND_HALF' | 'EXTRA_TIME';
  side: TeamSide;
  shooter: string;
  assister?: string;
  goalkeeper: string;
  xg: number;
  outcome: 'GOAL' | 'SAVE' | 'MISS' | 'BLOCK';
  actionSteps?: MatchActionStep[];
  duelXgBonus?: number;
  /** 由断球反击直接形成的射门（旧存档无此字段） */
  fromCounter?: boolean;
}

export interface SimulationDuelEvent {
  minute: number;
  phase: 'FIRST_HALF' | 'SECOND_HALF' | 'EXTRA_TIME';
  side: TeamSide;
  actor: string;
  defender: string;
  actionType: DuelActionType;
  outcome: 'STOPPED_CLEAN' | 'STOPPED_CORNER' | 'COUNTER_TRIGGERED';
  actionSteps: MatchActionStep[];
}

export interface SimulationPenalty {
  round: number;
  side: TeamSide;
  shooter: string;
  goalkeeper: string;
  scored: boolean;
}

export interface SimulationPlayerStats {
  side: TeamSide;
  playerName: string;
  goals: number;
  assists: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  rating: number;
  dribblesAttempted?: number;
  dribblesSucceeded?: number;
  ankleBreakers?: number;
  oneTouchCombos?: number;
  tacklesSucceeded?: number;
  interceptions?: number;
}

/** 四维综合评估（0~100）：球员巅峰 / 整体阵容 / 球队战术执行 / 阵型结构 */
export interface TeamPillarScores {
  peak: number;
  squad: number;
  tactics: number;
  formation: number;
  overall: number;
}

/** 每个推演时段双方发起的进攻回合数（事件账本，用于赛后控球率统计） */
export interface SimulationPossessionBlock {
  phase: 'FIRST_HALF' | 'SECOND_HALF' | 'EXTRA_TIME';
  champion: number;
  challenger: number;
}

export interface SimulationTeamDiagnostics {
  attack: number;
  creation: number;
  defense: number;
  goalkeeping: number;
  transition: number;
  stamina: number;
  width: number;
  connection: number;
  boxPresence: number;
  coverage: { left: number; center: number; right: number };
  warnings: string[];
  tacticalReasons: string[];
  expectedGoals: number;
  profiles: { playerName: string; source: 'CURATED' | 'TEMPLATE' | 'OVERRIDE'; attackFit: number; defenseFit: number }[];
  pillars?: TeamPillarScores;
  /** 全场平均控球占比（0~100） */
  possession?: number;
  midfieldControl?: number;
  tacticalFit?: { attack: number; defense: number };
}

export interface SimulationDetails {
  version: string;
  seed: number;
  source: 'ENGINE' | 'MANUAL';
  analysisSource: 'BUILTIN' | 'LLM';
  analysisWarning?: string;
  superstarWeights?: { champion: number; challenger: number };
  shots: SimulationShot[];
  duels?: SimulationDuelEvent[];
  possessions?: SimulationPossessionBlock[];
  penalties: SimulationPenalty[];
  playerStats: SimulationPlayerStats[];
  teams: { champion: SimulationTeamDiagnostics; challenger: SimulationTeamDiagnostics };
}

// 第二阶段：根据第一阶段结果倒推的完整比赛进程结构（投屏向观众展示）
export interface MatchHighlightEvent {
  phase: 'FIRST_HALF' | 'SECOND_HALF' | 'EXTRA_TIME' | 'PENALTIES';
  minute: number;                  // 如 22, 45, 89, 118, 120
  eventType: 'HIGHLIGHT' | 'GOAL' | 'SAVE' | 'CARD' | 'TACTICAL_SHIFT' | 'PENALTY_ROUND' | 'DUEL_HIGHLIGHT';
  kind?: 'GOAL' | 'SHOT_SAVED' | 'SHOT_OFF_TARGET' | 'SHOT_BLOCKED' | 'DUEL_HIGHLIGHT' | 'PENALTY_SHOOTOUT';
  attackingSide: 'CHAMPION' | 'CHALLENGER';
  involvedPlayers: string[];
  currentScore: { champion: number; challenger: number };
  narrative: string;               // 完整高光描写，如“第22分钟，梅西右边路盘带突破分球给左侧比利亚，比利亚内切打门，球被门将神勇扑出！”
  commentary?: string;
  actionSteps?: MatchActionStep[];
}

export interface Stage2MatchNarrative {
  preMatchIntro: string;           // 开场阵容与战术看点解说
  firstHalfEvents: MatchHighlightEvent[];
  halfTimeSummary: string;         // 中场休息数据与局势点评
  secondHalfEvents: MatchHighlightEvent[];
  extraTimeEvents?: MatchHighlightEvent[];
  penaltyShootoutEvents?: MatchHighlightEvent[];
  fullTimeSummary: string;         // 终场总结与 MVP 颁奖词
}

export type MatchStatus = 'DRAFTING' | 'STAGE1_READY' | 'STAGE2_PLAYING' | 'FINISHED';

export type TeamSide = 'CHAMPION' | 'CHALLENGER';

export interface PitchGridMeta {
  id: PitchGridId;
  row: number;
  col: number;
  code: string;
  label: string;
}

export const PITCH_GRIDS: PitchGridMeta[] = [
  { id: 'R0_C0', row: 0, col: 0, code: 'LW', label: '左边锋' },
  { id: 'R0_C1', row: 0, col: 1, code: 'LF', label: '左影锋/左中锋' },
  { id: 'R0_C2', row: 0, col: 2, code: 'ST', label: '中锋' },
  { id: 'R0_C3', row: 0, col: 3, code: 'RF', label: '右影锋/右中锋' },
  { id: 'R0_C4', row: 0, col: 4, code: 'RW', label: '右边锋' },
  { id: 'R1_C0', row: 1, col: 0, code: 'LAM', label: '左前腰/左内锋' },
  { id: 'R1_C1', row: 1, col: 1, code: 'SS_L', label: '左二前锋/影锋' },
  { id: 'R1_C2', row: 1, col: 2, code: 'CAM', label: '前腰/影锋' },
  { id: 'R1_C3', row: 1, col: 3, code: 'SS_R', label: '右二前锋/影锋' },
  { id: 'R1_C4', row: 1, col: 4, code: 'RAM', label: '右前腰/右内锋' },
  { id: 'R2_C0', row: 2, col: 0, code: 'LM', label: '左前卫' },
  { id: 'R2_C1', row: 2, col: 1, code: 'LCM', label: '左中前卫' },
  { id: 'R2_C2', row: 2, col: 2, code: 'CM', label: '中前卫' },
  { id: 'R2_C3', row: 2, col: 3, code: 'RCM', label: '右中前卫' },
  { id: 'R2_C4', row: 2, col: 4, code: 'RM', label: '右前卫' },
  { id: 'R3_C0', row: 3, col: 0, code: 'LWB', label: '左翼卫' },
  { id: 'R3_C1', row: 3, col: 1, code: 'LDM', label: '左后腰' },
  { id: 'R3_C2', row: 3, col: 2, code: 'CDM', label: '单后腰/节拍器' },
  { id: 'R3_C3', row: 3, col: 3, code: 'RDM', label: '右后腰' },
  { id: 'R3_C4', row: 3, col: 4, code: 'RWB', label: '右翼卫' },
  { id: 'R4_C0', row: 4, col: 0, code: 'LB', label: '左边后卫' },
  { id: 'R4_C1', row: 4, col: 1, code: 'LCB', label: '左中卫' },
  { id: 'R4_C2', row: 4, col: 2, code: 'CB', label: '居中中卫/清道夫' },
  { id: 'R4_C3', row: 4, col: 3, code: 'RCB', label: '右中卫' },
  { id: 'R4_C4', row: 4, col: 4, code: 'RB', label: '右边后卫' },
  { id: 'GK', row: 5, col: 2, code: 'GK', label: '门将' },
];

export const PITCH_GRID_MAP: Record<PitchGridId, PitchGridMeta> = Object.fromEntries(
  PITCH_GRIDS.map((g) => [g.id, g])
) as Record<PitchGridId, PitchGridMeta>;

export const DEFAULT_FORMATION_GRIDS: PitchGridId[] = [
  'GK',
  'R4_C0',
  'R4_C1',
  'R4_C3',
  'R4_C4',
  'R3_C2',
  'R2_C1',
  'R2_C3',
  'R0_C0',
  'R0_C2',
  'R0_C4',
];

export const ATTACK_TACTIC_OPTIONS: { value: AttackTactic; label: string; desc: string }[] = [
  { value: 'HIGH_POSSESSION', label: '高位控球', desc: '阵型整体前压，通过控球压制对手半场' },
  { value: 'QUICK_COUNTER', label: '快速防反', desc: '稳固后防后利用前场速度瞬间打穿身后' },
  { value: 'WING_OVERLOAD', label: '两翼齐飞', desc: '边锋与边后卫套边叠瓦，频繁传中与内切' },
  { value: 'TIKI_TAKA', label: '短传渗透 (Tiki-Taka)', desc: '高频地面短传配合，肋部小范围传切渗透' },
  { value: 'DIRECT_LONG_BALL', label: '长传冲吊', desc: '后场直接长传找锋线支点，争抢第一第二落点' },
  { value: 'CORE_FREE_ROLE', label: '围绕核心自由进攻', desc: '赋予前场核心极高自由度，全队围绕核心跑位' },
];

export const DEFENSE_TACTIC_OPTIONS: { value: DefenseTactic; label: string; desc: string }[] = [
  { value: 'GEGENPRESSING', label: '高位压迫', desc: '丢球后就地反抢，迫使对方后场出球失误' },
  { value: 'LOW_BLOCK', label: '低位摆大巴', desc: '全员退守本方半场密集防守，封堵禁区空间' },
  { value: 'ZONAL_MARKING', label: '区域联防', desc: '保持三条线紧凑间距，按防区协同补位' },
  { value: 'MAN_MARKING', label: '盯人防守', desc: '针对敌方超巨与核心球员进行贴身严密盯防' },
  { value: 'MIDFIELD_CHOKE', label: '中场绞杀', desc: '重兵囤积中路高强度对抗，切断对方前后场联系' },
];

export const SUPERSTAR_TAG_NAME = '超级球星' as const;

export function isSuperstarCategoryName(name?: string | null): boolean {
  return String(name || '').trim() === SUPERSTAR_TAG_NAME;
}

export interface DrawTagItem {
  id: number;
  name: string;
  description: string;
  weight: number;
  enabled: boolean;
}

export interface PlayerCatalogItem {
  id: number;
  canonicalName: string;
  englishName: string;
  aliases: string[];
  era: 'ACTIVE' | 'LEGEND';
  defaultPos: string;
  avatarUrl?: string | null;
  avatarStatus?: AvatarAuditStatus;
  avatarAuditReason?: string | null;
  avatarRetryCount?: number;
  hintTags: string[];
  isSuperstar: boolean;
  categoryTags?: string[];
}

/** 分类下随机抽出的单名候选球员 */
export interface DraftCandidatePlayer {
  id: number;
  standardName: string;
  englishName: string;
  aliases: string[];
  primaryPosition: string;
  isSuperstar: boolean;
  /** FIFA 风格球员头像 URL（如 "/avatars/players/10.webp" 或外部图片地址，无则为 null） */
  avatarUrl: string | null;
  avatarStatus?: AvatarAuditStatus;
  avatarAuditReason?: string | null;
}

/** 当前激活的选人抽卡状态（持久化于 match_session.active_draft_session_json） */
export interface ActiveDraftSession {
  team: 'champion' | 'challenger';
  isRedeemSwap: boolean;
  replacePlayerId: number | null;
  category: {
    id: number;
    name: string;
    description: string;
  };
  /** 当前分类下 Roll 出的候选球员（普通分类 10 名，超级球星分类唯一 1 名） */
  candidates: DraftCandidatePlayer[];
  /** 当前分类下已展示过的球员 ID 列表，供二次重 Roll 优先去重 */
  shownPlayerIdsInCategory: number[];
}

/** 队伍重 Roll 次数状态（支持正数免费额度、0、以及 -1/-2 等负数透支计数） */
export interface RerollQuotaState {
  categoryRerollsLeft: number;
  playerRerollsLeft: number;
}

export interface MatchTeamStatistics {
  goals: number;
  shots: number;
  shotsOnTarget: number;
  shotsOffTarget: number;
  blockedShots: number;
  saves: number;
  expectedGoals: number;
  successfulDribbles?: number;
  slidingTacklesAndInterceptions?: number;
  oneTouchPassChains?: number;
  /** 控球率百分比（整数，双方合计 100），仅新引擎存档提供 */
  possession?: number;
  /** 进攻回合数，仅新引擎存档提供 */
  attacks?: number;
}

export interface MatchStatisticsPeriod {
  champion: MatchTeamStatistics;
  challenger: MatchTeamStatistics;
}

/** Finished-match aggregates only; excludes shootouts and internal diagnostics. */
export interface PostMatchStatistics {
  source: 'ENGINE' | 'MANUAL';
  fullTime: MatchStatisticsPeriod;
  firstHalf: MatchStatisticsPeriod;
  secondHalf: MatchStatisticsPeriod;
  extraTime?: MatchStatisticsPeriod;
}

export interface PublicMatchFinalReport {
  regularTimeScore: { champion: number; challenger: number };
  extraTimeScore?: { champion: number; challenger: number };
  penaltyScore?: { champion: number; challenger: number };
  winner: TeamSide;
  mvpPlayerName: string;
  tacticalSummary: string;
  playerFeedbacks: Stage1SimulationResult['playerFeedbacks'];
  statistics?: PostMatchStatistics;
}

export interface PublicMatchState {
  status: MatchStatus;
  isSimulatingStage1: boolean;
  isSimulatingStage2: boolean;
  championName: string;
  championStreak: number;
  championRedeemDraws: number;
  challengerName: string;
  championTeam: TeamConfiguration;
  challengerTeam: TeamConfiguration;
  superstarLimit: number;
  enabledTags: DrawTagItem[];
  activeDraftSession: ActiveDraftSession | null;
  rerollQuotas: { champion: RerollQuotaState; challenger: RerollQuotaState };
  stage2Narrative: Stage2MatchNarrative | null;
  finalReport: PublicMatchFinalReport | null;
}

export interface LlmConfigPublicStatus {
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  maskedApiKey: string;
}

export interface AdminMatchState extends PublicMatchState {
  stage1Result: Stage1SimulationResult | null;
  allTags: DrawTagItem[];
  superstars: PlayerCatalogItem[];
  llmConfig: LlmConfigPublicStatus;
  lastSimulationError: string | null;
}

export interface MatchHistoryRecord {
  id: number;
  createdAt: string;
  championName: string;
  challengerName: string;
  winner: TeamSide;
  regularTimeScore: { champion: number; challenger: number };
  extraTimeScore?: { champion: number; challenger: number };
  penaltyScore?: { champion: number; challenger: number };
  mvpPlayerName: string;
  championStreakAfter: number;
  tacticalSummary: string;
  championTeam: TeamConfiguration;
  challengerTeam: TeamConfiguration;
  playerFeedbacks: Stage1SimulationResult['playerFeedbacks'];
  statistics?: PostMatchStatistics;
  stage2Narrative?: Stage2MatchNarrative | null;
}

export const POSITION_LABELS_ZH: Record<string, string> = {
  LW: '左边锋', LF: '左影锋', ST: '中锋', RF: '右影锋', RW: '右边锋',
  LAM: '左前腰', SS_L: '左二前锋', CAM: '前腰', CF: '影锋', SS_R: '右二前锋', RAM: '右前腰',
  LM: '左前卫', LCM: '左中前卫', CM: '中前卫', RCM: '右中前卫', RM: '右前卫',
  LWB: '左翼卫', LDM: '左后腰', CDM: '单后腰', RDM: '右后腰', RWB: '右翼卫',
  LB: '左边后卫', LCB: '左中卫', CB: '中后卫', RCB: '右中卫', RB: '右边后卫',
  GK: '门将',
};

export function formatPositionWithZh(posCode?: string): string {
  const code = (posCode || 'ST').trim().toUpperCase();
  const zh = POSITION_LABELS_ZH[code];
  return zh ? `${code} ${zh}` : code;
}

export type PositionProficiencyLevel = 'NATURAL' | 'FAMILIAR' | 'UNFAMILIAR' | 'OUT_OF_POSITION';

export interface PositionProficiencyInfo {
  level: PositionProficiencyLevel;
  score: number;
  shortLabel: string;
  description: string;
  primaryPos: string;
  currentGridCode: string;
}

const NATURAL_CODES_MAP: Record<string, string[]> = {
  GK: ['GK'],
  ST: ['ST', 'LF', 'RF'],
  CF: ['CAM', 'SS_L', 'SS_R', 'LF', 'RF', 'ST'],
  LW: ['LW', 'LAM', 'LF'],
  RW: ['RW', 'RAM', 'RF'],
  LF: ['LF', 'ST', 'LW', 'SS_L'],
  RF: ['RF', 'ST', 'RW', 'SS_R'],
  CAM: ['CAM', 'LAM', 'RAM', 'SS_L', 'SS_R'],
  LAM: ['LAM', 'LW', 'CAM', 'LM'],
  RAM: ['RAM', 'RW', 'CAM', 'RM'],
  SS_L: ['SS_L', 'LF', 'CAM', 'ST'],
  SS_R: ['SS_R', 'RF', 'CAM', 'ST'],
  CM: ['CM', 'LCM', 'RCM'],
  LCM: ['LCM', 'CM', 'LAM', 'LDM'],
  RCM: ['RCM', 'CM', 'RAM', 'RDM'],
  LM: ['LM', 'LW', 'LAM', 'LWB'],
  RM: ['RM', 'RW', 'RAM', 'RWB'],
  CDM: ['CDM', 'LDM', 'RDM'],
  LDM: ['LDM', 'CDM', 'LCM', 'CM'],
  RDM: ['RDM', 'CDM', 'RCM', 'CM'],
  LWB: ['LWB', 'LB', 'LM'],
  RWB: ['RWB', 'RB', 'RM'],
  LB: ['LB', 'LWB', 'LCB'],
  RB: ['RB', 'RWB', 'RCB'],
  CB: ['CB', 'LCB', 'RCB'],
  LCB: ['LCB', 'CB', 'LB'],
  RCB: ['RCB', 'CB', 'RB'],
};

const FAMILIAR_CODES_MAP: Record<string, string[]> = {
  GK: [],
  ST: ['SS_L', 'SS_R', 'CAM', 'LW', 'RW'],
  CF: ['LW', 'RW', 'LAM', 'RAM', 'CM', 'LCM', 'RCM'],
  LW: ['LM', 'SS_L', 'ST', 'RW', 'RAM', 'LWB'],
  RW: ['RM', 'SS_R', 'ST', 'LW', 'LAM', 'RWB'],
  LF: ['LAM', 'CAM', 'RW', 'RF'],
  RF: ['RAM', 'CAM', 'LW', 'LF'],
  CAM: ['CM', 'LCM', 'RCM', 'LM', 'RM', 'ST', 'LF', 'RF', 'LW', 'RW'],
  LAM: ['LCM', 'CM', 'LF', 'SS_L', 'RAM', 'LWB'],
  RAM: ['RCM', 'CM', 'RF', 'SS_R', 'LAM', 'RWB'],
  SS_L: ['LW', 'LAM', 'RF', 'SS_R', 'LCM'],
  SS_R: ['RW', 'RAM', 'LF', 'SS_L', 'RCM'],
  CM: ['CAM', 'CDM', 'LDM', 'RDM', 'LM', 'RM', 'LAM', 'RAM'],
  LCM: ['CAM', 'CDM', 'LM', 'RCM', 'LWB'],
  RCM: ['CAM', 'CDM', 'RM', 'LCM', 'RWB'],
  LM: ['LCM', 'CM', 'LB', 'RM', 'LF'],
  RM: ['RCM', 'CM', 'RB', 'LM', 'RF'],
  CDM: ['CM', 'LCM', 'RCM', 'CB', 'LCB', 'RCB', 'LWB', 'RWB'],
  LDM: ['RDM', 'LCB', 'CB', 'LWB', 'LB', 'LM'],
  RDM: ['LDM', 'RCB', 'CB', 'RWB', 'RB', 'RM'],
  LWB: ['LCB', 'LDM', 'LCM', 'LW', 'RWB', 'RB'],
  RWB: ['RCB', 'RDM', 'RCM', 'RW', 'LWB', 'LB'],
  LB: ['LM', 'LDM', 'CB', 'RB', 'RWB'],
  RB: ['RM', 'RDM', 'CB', 'LB', 'LWB'],
  CB: ['CDM', 'LDM', 'RDM', 'LB', 'RB'],
  LCB: ['CDM', 'LDM', 'RCB', 'LWB'],
  RCB: ['CDM', 'RDM', 'LCB', 'RWB'],
};

export function evaluatePositionProficiency(
  primaryPos: string | undefined,
  gridId: PitchGridId
): PositionProficiencyInfo {
  const meta = PITCH_GRID_MAP[gridId];
  const gridCode = meta?.code || 'CM';
  const pPos = (primaryPos || gridCode).trim().toUpperCase();

  if (pPos === 'GK' || gridId === 'GK') {
    if (pPos === 'GK' && gridId === 'GK') {
      return {
        level: 'NATURAL',
        score: 100,
        shortLabel: '精通',
        description: '门将本职位置，发挥 100% 扑救与指挥实力',
        primaryPos: pPos,
        currentGridCode: gridCode,
      };
    }
    return {
      level: 'OUT_OF_POSITION',
      score: 40,
      shortLabel: '错位',
      description: pPos === 'GK' ? '门将客串外场，跑位与技术严重受限 (40%)' : '非门将球员客串守门，扑救能力大幅下降 (40%)',
      primaryPos: pPos,
      currentGridCode: gridCode,
    };
  }

  const naturalCodes = NATURAL_CODES_MAP[pPos] || [pPos];
  if (gridCode === pPos || naturalCodes.includes(gridCode)) {
    return {
      level: 'NATURAL',
      score: 100,
      shortLabel: '精通',
      description: `本职精通区域 (${pPos} → ${gridCode})，发挥 100% 巅峰战力`,
      primaryPos: pPos,
      currentGridCode: gridCode,
    };
  }

  const familiarCodes = FAMILIAR_CODES_MAP[pPos] || [];
  if (familiarCodes.includes(gridCode)) {
    return {
      level: 'FAMILIAR',
      score: 85,
      shortLabel: '适任',
      description: `战术适任区域 (${pPos} → ${gridCode})，发挥 85% 战力`,
      primaryPos: pPos,
      currentGridCode: gridCode,
    };
  }

  const primaryGrid = PITCH_GRIDS.find((g) => g.code === pPos) || PITCH_GRIDS.find((g) => naturalCodes.includes(g.code));
  const rowDiff = primaryGrid && meta ? Math.abs(primaryGrid.row - meta.row) : 2;
  if (rowDiff <= 1) {
    return {
      level: 'UNFAMILIAR',
      score: 65,
      shortLabel: '客串',
      description: `跨区客串站位 (${pPos} → ${gridCode})，仅发挥 65% 战力`,
      primaryPos: pPos,
      currentGridCode: gridCode,
    };
  }

  return {
    level: 'OUT_OF_POSITION',
    score: 40,
    shortLabel: '错位',
    description: `严重位置违和 (${pPos} → ${gridCode})，战力折损至 40%`,
    primaryPos: pPos,
    currentGridCode: gridCode,
  };
}

export function getRecommendedEmptyGrid(
  players: SquadPlayer[],
  mode: 'attack' | 'defense',
  preferredPosCode?: string
): PitchGridId {
  const occupied = new Set<PitchGridId>(
    players.map((p) => (mode === 'attack' ? p.attackGridId : p.defenseGridId))
  );
  const upper = preferredPosCode?.trim().toUpperCase();
  if (upper === 'GK') {
    if (!occupied.has('GK')) return 'GK';
  }
  if (upper && upper !== 'GK') {
    const matching = PITCH_GRIDS.find((g) => g.code === upper && !occupied.has(g.id));
    if (matching) return matching.id;
    const naturalMatch = PITCH_GRIDS.find(
      (g) => !occupied.has(g.id) && evaluatePositionProficiency(upper, g.id).level === 'NATURAL'
    );
    if (naturalMatch) return naturalMatch.id;
    const familiarMatch = PITCH_GRIDS.find(
      (g) => !occupied.has(g.id) && evaluatePositionProficiency(upper, g.id).level === 'FAMILIAR'
    );
    if (familiarMatch) return familiarMatch.id;
    const unfamiliarMatch = PITCH_GRIDS.find(
      (g) => g.id !== 'GK' && !occupied.has(g.id) && evaluatePositionProficiency(upper, g.id).level === 'UNFAMILIAR'
    );
    if (unfamiliarMatch) return unfamiliarMatch.id;
  }
  for (const gridId of DEFAULT_FORMATION_GRIDS) {
    if (gridId !== 'GK' && !occupied.has(gridId)) return gridId;
  }
  for (const grid of PITCH_GRIDS) {
    if (grid.id !== 'GK' && !occupied.has(grid.id)) return grid.id;
  }
  for (const gridId of DEFAULT_FORMATION_GRIDS) {
    if (!occupied.has(gridId)) return gridId;
  }
  for (const grid of PITCH_GRIDS) {
    if (!occupied.has(grid.id)) return grid.id;
  }
  return 'R2_C2';
}

export function resolveRecommendedSlotGrid(
  players: SquadPlayer[],
  mode: 'attack' | 'defense',
  preferredPosCode?: string,
  replaceSlotIndex?: number
): PitchGridId {
  const existingInSlot =
    replaceSlotIndex != null ? players.find((p) => p.slotIndex === replaceSlotIndex) : undefined;
  const otherPlayers =
    replaceSlotIndex != null ? players.filter((p) => p.slotIndex !== replaceSlotIndex) : players;
  const recommendedEmpty = getRecommendedEmptyGrid(otherPlayers, mode, preferredPosCode);
  if (!existingInSlot) return recommendedEmpty;
  const existingGrid = mode === 'attack' ? existingInSlot.attackGridId : existingInSlot.defenseGridId;
  if (!preferredPosCode) return existingGrid;
  const upperPref = preferredPosCode.trim().toUpperCase();
  const existingPos = (existingInSlot.primaryPosition || existingInSlot.positionLabel || '').trim().toUpperCase();
  const existingProf = evaluatePositionProficiency(preferredPosCode, existingGrid);
  if (existingPos === upperPref && existingProf.level !== 'OUT_OF_POSITION') {
    return existingGrid;
  }
  const recProf = evaluatePositionProficiency(preferredPosCode, recommendedEmpty);
  return recProf.score > existingProf.score ? recommendedEmpty : existingGrid;
}

export type UpdateChannelMode = 'git_source' | 'remote_manifest' | 'offline_zip';

export interface AppVersionInfo {
  version: string;
  buildTime: string;
  gitCommit: string;
  runtimeMode: 'exe_portable' | 'local_workspace';
  appRootDir: string;
  sourceWorkspaceDir: string | null;
  dataDir: string;
  ports: {
    main: number;
    stageIsolated: number | null;
    adminIsolated: number | null;
  };
}

export interface UpdateChannelConfig {
  sourceWorkspaceDir: string;
  remoteManifestUrl: string;
  gitBranch: string;
  autoBackupDb: boolean;
}

export interface UpdateCheckResult {
  checkedAt: string;
  currentVersion: string;
  currentCommit: string;
  latestVersion: string;
  latestCommit: string;
  hasUpdate: boolean;
  channel: UpdateChannelMode;
  summary: string;
  details: string[];
  offlinePackageName: string | null;
  sourceWorkspaceAvailable: boolean;
  canOneClickUpdate: boolean;
  config: UpdateChannelConfig;
}

export interface UpdateApplyResult {
  success: boolean;
  channel: UpdateChannelMode;
  previousVersion: string;
  newVersion: string;
  previousCommit: string;
  newCommit: string;
  message: string;
  backupDbPath: string | null;
  restartScheduled: boolean;
  updatedFilesCount: number;
}
