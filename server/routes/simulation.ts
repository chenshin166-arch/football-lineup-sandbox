import { Router } from 'express';
import { z } from 'zod';
import { rebuildMatchResult } from '../services/matchEngine.js';
import { loadProfileOverrides } from '../services/profileSettings.js';
import {
  buildPublicState,
  getDb,
  getMatchSessionRow,
  getSetting,
  getRuntimeSimulationStatus,
  setRuntimeSimulationStatus,
  syncSquadSuperstarFlags,
} from '../db/client.js';
import { broadcastState } from '../services/sseHub.js';
import {
  generateBuiltinStage2Narrative,
  runStage1Simulation,
  runStage2Simulation,
  stage1ResultSchema,
} from '../services/llmSimulator.js';
import { PITCH_GRID_MAP } from '../../shared/types.js';
import type { Stage1SimulationResult, Stage2MatchNarrative, TeamConfiguration } from '../../shared/types.js';

export const simulationRouter = Router();

function isSimulationBusy(): boolean {
  const runtime = getRuntimeSimulationStatus();
  return runtime.isSimulatingStage1 || runtime.isSimulatingStage2;
}

async function persistSimulation(
  champTeam: TeamConfiguration,
  challTeam: TeamConfiguration,
  options?: { seed?: number }
): Promise<{ stage1Result: Stage1SimulationResult; stage2Narrative: Stage2MatchNarrative }> {
  const stage1Result = await runStage1Simulation(champTeam, challTeam, options);
  const stage2Narrative = generateBuiltinStage2Narrative(stage1Result, champTeam, challTeam);
  const db = getDb();
  db.prepare(`
    UPDATE match_session
    SET stage1_result_json = ?, stage2_narrative_json = ?, status = 'STAGE2_PLAYING'
    WHERE id = 1
  `).run(JSON.stringify(stage1Result), JSON.stringify(stage2Narrative));
  return { stage1Result, stage2Narrative };
}

function validateSquadsForSimulation(champTeam: TeamConfiguration, challTeam: TeamConfiguration): { error: string; message: string } | null {
  if (champTeam.players.length !== 11 || challTeam.players.length !== 11) {
    return {
      error: 'INCOMPLETE_SQUAD',
      message: `双方均需满编 11 人方可推演比赛！当前擂主 ${champTeam.players.length}/11 人，挑战者 ${challTeam.players.length}/11 人。`,
    };
  }

  const validateTeamGrids = (team: TeamConfiguration, sideName: string) => {
    if (team.players.some(p => !Object.hasOwn(PITCH_GRID_MAP, p.attackGridId) || !Object.hasOwn(PITCH_GRID_MAP, p.defenseGridId))) return `${sideName}存在无效球场格子！`;
    const atkGrids = new Set(team.players.map((p) => p.attackGridId));
    const defGrids = new Set(team.players.map((p) => p.defenseGridId));
    if (atkGrids.size !== 11) return `${sideName}进攻阵型存在位置重叠！`;
    if (defGrids.size !== 11) return `${sideName}防守阵型存在位置重叠！`;
    if (!atkGrids.has('GK')) return `${sideName}进攻阵型缺少守门员（GK）！`;
    if (!defGrids.has('GK')) return `${sideName}防守阵型缺少守门员（GK）！`;
    return null;
  };

  const champErr = validateTeamGrids(champTeam, '擂主队伍');
  if (champErr) return { error: 'INVALID_FORMATION', message: champErr };
  const challErr = validateTeamGrids(challTeam, '挑战者队伍');
  if (challErr) return { error: 'INVALID_FORMATION', message: challErr };

  const superstarLimit = Number(getSetting('superstar_limit', '2'));
  const champSupers = champTeam.players.filter((p) => p.isSuperstar).length;
  const challSupers = challTeam.players.filter((p) => p.isSuperstar).length;

  if (champSupers > superstarLimit) {
    return { error: 'SUPERSTAR_LIMIT_EXCEEDED', message: `擂主队伍超级巨星人数超限（${champSupers}/${superstarLimit}），请先在沙盘中换下多余超巨或在后台调高上限！` };
  }
  if (challSupers > superstarLimit) {
    return { error: 'SUPERSTAR_LIMIT_EXCEEDED', message: `挑战者队伍超级巨星人数超限（${challSupers}/${superstarLimit}），请先在沙盘中换下多余超巨或在后台调高上限！` };
  }
  return null;
}

// POST /api/simulate/start (Public safe non-spoiler endpoint)
simulationRouter.post('/start', async (req, res) => {
  const parsedInput = z.object({}).strict().safeParse(req.body ?? {});
  if (!parsedInput.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '开赛参数必须为空对象 {}' });
  }

  const session = getMatchSessionRow();
  if (session.status === 'STAGE2_PLAYING') {
    return res.status(409).json({ error: 'MATCH_ALREADY_PLAYING', message: '比赛正在实况播放中，无法重复开赛' });
  }
  if (session.status === 'FINISHED') {
    return res.status(409).json({ error: 'MATCH_ALREADY_FINISHED', message: '比赛已完赛，请先进行胜场结算再开启新对局' });
  }
  if (session.status !== 'DRAFTING' && session.status !== 'STAGE1_READY') {
    return res.status(409).json({ error: 'INVALID_STATUS', message: `当前状态（${session.status}）不允许开赛` });
  }

  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，请勿重复发起请求' });
  }

  const champTeam = syncSquadSuperstarFlags(JSON.parse(session.champion_team_json) as TeamConfiguration);
  const challTeam = syncSquadSuperstarFlags(JSON.parse(session.challenger_team_json) as TeamConfiguration);
  const validationError = validateSquadsForSimulation(champTeam, challTeam);
  if (validationError) {
    return res.status(400).json(validationError);
  }

  setRuntimeSimulationStatus({ isSimulatingStage1: true, lastSimulationError: null });
  broadcastState();

  try {
    await persistSimulation(champTeam, challTeam);
    setRuntimeSimulationStatus({ isSimulatingStage1: false });
    broadcastState();
    return res.json(buildPublicState());
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : String(err);
    setRuntimeSimulationStatus({ isSimulatingStage1: false, lastSimulationError: msg });
    broadcastState();
    return res.status(500).json({ error: 'SIMULATION_FAILED', message: msg });
  }
});

// POST /api/simulate/stage1
simulationRouter.post('/stage1', async (req, res) => {
  const options = z.object({ seed: z.number().int().min(0).max(0xffffffff).optional() }).strict().safeParse(req.body ?? {});
  if (!options.success) return res.status(400).json({ error: 'INVALID_INPUT', message: '随机种子必须是 0～4294967295 的整数' });
  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，请勿重复发起请求' });
  }

  const session = getMatchSessionRow();
  const champTeam = syncSquadSuperstarFlags(JSON.parse(session.champion_team_json) as TeamConfiguration);
  const challTeam = syncSquadSuperstarFlags(JSON.parse(session.challenger_team_json) as TeamConfiguration);
  const validationError = validateSquadsForSimulation(champTeam, challTeam);
  if (validationError) {
    return res.status(400).json(validationError);
  }

  setRuntimeSimulationStatus({ isSimulatingStage1: true, lastSimulationError: null });
  broadcastState();

  try {
    const { stage1Result, stage2Narrative } = await persistSimulation(champTeam, challTeam, options.data);
    setRuntimeSimulationStatus({ isSimulatingStage1: false });
    broadcastState();
    return res.json({ stage1Result, stage2Narrative, status: 'STAGE2_PLAYING' });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : String(err);
    setRuntimeSimulationStatus({ isSimulatingStage1: false, lastSimulationError: msg });
    broadcastState();
    return res.status(500).json({ error: 'SIMULATION_FAILED', message: msg });
  }
});

// PUT /api/simulate/stage1
simulationRouter.put('/stage1', (req, res) => {
  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，请勿修改赛果' });
  }
  const parsed = stage1ResultSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'INVALID_INPUT', message: '第一阶段赛果数据格式不正确' });
  }
  const session = getMatchSessionRow();
  const champTeam = syncSquadSuperstarFlags(JSON.parse(session.champion_team_json) as TeamConfiguration);
  const challTeam = syncSquadSuperstarFlags(JSON.parse(session.challenger_team_json) as TeamConfiguration);
  if (champTeam.players.length !== 11 || challTeam.players.length !== 11) {
    return res.status(400).json({ error: 'INCOMPLETE_SQUAD', message: '双方均需满编 11 人才可调整赛果' });
  }
  let data: Stage1SimulationResult;
  try {
    loadProfileOverrides();
    const finalScore = parsed.data.penaltyScore ?? parsed.data.extraTimeScore ?? parsed.data.regularTimeScore;
    parsed.data.winner = finalScore.champion > finalScore.challenger ? 'CHAMPION' : 'CHALLENGER';
    const previous = session.stage1_result_json ? JSON.parse(session.stage1_result_json) : null;
    const scoresUnchanged = previous?.simulation &&
      JSON.stringify([previous.regularTimeScore, previous.extraTimeScore, previous.penaltyScore]) ===
      JSON.stringify([parsed.data.regularTimeScore, parsed.data.extraTimeScore, parsed.data.penaltyScore]);
    // Facts are authoritative; client-supplied ledgers and player statistics are never accepted.
    data = scoresUnchanged ? previous as Stage1SimulationResult
      : rebuildMatchResult(parsed.data, champTeam, challTeam, previous?.simulation?.seed);
    if (scoresUnchanged) {
      data.tacticalSummary = parsed.data.tacticalSummary;
      data.playerFeedbacks = data.playerFeedbacks.map(feedback => ({ ...feedback,
        performanceNote: parsed.data.playerFeedbacks.find(p => p.side === feedback.side && p.playerName === feedback.playerName)?.performanceNote ?? feedback.performanceNote,
      }));
    }
  } catch (error) {
    return res.status(400).json({ error: 'INVALID_SCORE', message: error instanceof Error ? error.message : '比分无效' });
  }
  const stage2Narrative = generateBuiltinStage2Narrative(data, champTeam, challTeam);

  const db = getDb();
  db.prepare(`
    UPDATE match_session
    SET stage1_result_json = ?, stage2_narrative_json = ?
    WHERE id = 1
  `).run(JSON.stringify(data), JSON.stringify(stage2Narrative));
  broadcastState();
  return res.json({ success: true, stage1Result: data, stage2Narrative });
});

// POST /api/simulate/stage2
simulationRouter.post('/stage2', async (_req, res) => {
  if (isSimulationBusy()) {
    return res.status(409).json({ error: 'SIMULATION_IN_PROGRESS', message: '比赛推演正在进行中，请勿重复发起请求' });
  }
  const session = getMatchSessionRow();
  if (!session.stage1_result_json) {
    return res.status(400).json({ error: 'STAGE1_NOT_READY', message: '第一阶段尚未推演完成，无法开启正赛解说！' });
  }

  const s1 = JSON.parse(session.stage1_result_json);
  const champTeam = syncSquadSuperstarFlags(JSON.parse(session.champion_team_json) as TeamConfiguration);
  const challTeam = syncSquadSuperstarFlags(JSON.parse(session.challenger_team_json) as TeamConfiguration);

  setRuntimeSimulationStatus({ isSimulatingStage2: true, lastSimulationError: null });
  broadcastState();

  try {
    const stage2Narrative = await runStage2Simulation(s1, champTeam, challTeam);
    const db = getDb();
    db.prepare(`
      UPDATE match_session
      SET stage2_narrative_json = ?, status = 'STAGE2_PLAYING'
      WHERE id = 1
    `).run(JSON.stringify(stage2Narrative));

    setRuntimeSimulationStatus({ isSimulatingStage2: false });
    broadcastState();
    return res.json({ stage2Narrative });
  } catch (err: any) {
    const msg = err instanceof Error ? err.message : String(err);
    setRuntimeSimulationStatus({ isSimulatingStage2: false, lastSimulationError: msg });
    broadcastState();
    return res.status(500).json({ error: 'STAGE2_FAILED', message: msg });
  }
});
