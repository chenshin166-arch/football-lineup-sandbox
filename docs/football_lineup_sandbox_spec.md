# 足球连麦阵容大比拼模拟沙盒 — 项目需求与开发规范

## 1. 项目概述（Project Overview）

### 1.1 项目背景与定位

本项目是一个面向足球主播与粉丝连麦互动的单机 Web 模拟沙盒系统。主播在直播过程中与挑战者连麦，通过随机抽取足球主题词条组建 11 人首发阵容，并在细分 25+1 格战术沙盘上布置进攻与防守两套阵型及战术打法。系统通过接入大语言模型（LLM），采用“后台暗箱推演赛果与球员表现 + 前台根据赛果倒推完整比赛高光进程”的两阶段机制完成对决推演，并支持擂主守擂连胜统计与胜场换人特权。

### 1.2 核心操作与投屏隔离模式

系统运行于主播本地机器，采用单服务多视图架构，通过以下两个核心路由实现“观众大屏防剧透”与“主播导播暗箱控制”：

* **主舞台视图（`/`）**：供 OBS 等直播软件窗口捕获并投屏给观众。展示对战双方信息、擂主连胜场数、词条抽取转盘动画、25+1 格战术沙盘（支持点击切换显示进攻/防守阵型）、战术打法面板，以及第二阶段的正赛高光实时解说与终场战报。

* **导播与管理后台视图（`/admin`）**：仅供主播在副屏或独立浏览器标签页查看与操作（观众不可见）。提供第一阶段大模型暗箱推演结果预览（比分、胜负、22 名球员评分与表现反馈）、一键重算/微调赛果、一键触发主舞台第二阶段正赛解说播报，以及词条池管理、超级巨星名单配置、超级巨星人数上限设置、球员库维护与大模型 API 配置。

## 2. 技术栈与运行环境（Tech Stack & Environment）

### 2.1 核心技术选型

采用全栈 TypeScript 一体化架构（Monorepo 或前后端同仓结构），前后端共享类型定义，便于 AI 编程工具快速生成与静态类型校验：

|

| **层级** | **技术/库名称** | **版本要求** | **核心用途** |
| 运行时环境 | Node.js | `>= 20.0.0` | 前后端构建与服务端运行环境 |
| 前端框架 | React + Vite + TypeScript | React `^18.3`, Vite `^5.4` | 构建响应式主舞台与导播后台单页应用 |
| 样式方案 | Tailwind CSS + Lucide React | Tailwind `^3.4` | 绿茵场沙盘网格布局、暗黑电竞直播风 UI 与图标 |
| 拖拽与动画 | `@dnd-kit/core` + `framer-motion` | `@dnd-kit/core` `^6.1`, `framer-motion` `^11.0` | 球员在 25+1 格沙盘中的拖拽排布、词条抽取动画与攻防阵型切换过渡 |
| 状态同步 | Zustand + 原生 `EventSource` (SSE) | `zustand` `^4.5` | 前端全局状态管理，以及主舞台 `/` 与后台 `/admin` 之间的实时状态广播 |
| 后端框架 | Express + TypeScript (`tsx`) | `express` `^4.19` | 提供 REST API、SSE 实时状态流与大模型两阶段推演调度 |
| 数据库 | SQLite (`better-sqlite3`) | `better-sqlite3` `^11.0` | 零配置单文件本地持久化数据库，存储球员名册、词条池、超巨名单与对局状态 |
| 大模型客户端 | `openai` (Official Node SDK) | `openai` `^4.50` | 兼容 OpenAI / DeepSeek / Claude (via proxy) 等所有标准 Chat Completions 接口 |
| 数据校验 | `zod` | `zod` `^3.23` | 前后端请求体校验及大模型第一阶段 JSON 结构化输出强制解析 |

### 2.2 启动与运行方式

* 本地通过 `npm run dev`（使用 `concurrently` 同时启动前端 Vite 开发服务器 `http://localhost:5173` 与后端 Express 服务 `http://localhost:3001`，Vite 配置 `/api` 代理转发至 `3001` 端口）。

* 数据库文件默认生成并保存在 `server/data/sandbox.sqlite`，首次启动自动执行建表与初始种子数据（内置主流现役与传奇球星名册、默认词条池、默认战术库）注入。

## 3. 推荐目录结构（Directory Structure）

```
football-draft-sandbox/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── tailwind.config.js
├── shared/
│   └── types.ts                  # 前后端共享的 TypeScript 接口、枚举、25+1格坐标与战术常量
├── server/
│   ├── index.ts                  # Express 服务入口，挂载路由与 SSE 广播中心
│   ├── db/
│   │   ├── schema.sql            # SQLite 数据库表结构定义
│   │   ├── client.ts             # better-sqlite3 连接实例与初始化脚本
│   │   └── seed.ts               # 初始现役/传奇球星库（含别名）、默认词条池与默认超巨名单
│   ├── routes/
│   │   ├── admin.ts              # 词条池、超巨名单、超巨上限、LLM 配置 CRUD 接口
│   │   ├── players.ts            # 球员搜索联想、同名与超巨校验接口
│   │   ├── match.ts              # 擂主/挑战者阵容更新、抽词条、胜场换人、擂主更替接口
│   │   └── simulation.ts         # 第一阶段后台推演、第二阶段正赛倒推解说（SSE）接口
│   └── services/
│       ├── sseHub.ts             # 管理主舞台与导播后台的实时事件广播
│       └── llmSimulator.ts       # 封装第一阶段 JSON 赛果推演与第二阶段流式高光解说 Prompt
└── src/
    ├── main.tsx
    ├── App.tsx                   # 路由分发：/ (StageView) 与 /admin (AdminControlView)
    ├── store/
    │   └── useMatchStore.ts      # Zustand 状态库，订阅后端 SSE 自动同步双端数据
    ├── pages/
    │   ├── StageView.tsx         # 主舞台页面（OBS 投屏专用，无后台剧透信息）
    │   └── AdminControlView.tsx  # 导播与管理后台页面（暗箱赛果预览、正赛触发、系统设置）
    └── components/
        ├── HeaderScoreboard.tsx  # 顶部对阵看板：擂主名、连胜场数、挑战者名、双方超巨计数
        ├──TagRouletteModal.tsx   # 抽取词条动画弹窗与选人输入框（含联想与拦截提示）
        ├── PitchSandbox.tsx      # 25+1 格细分足球场沙盘组件（含进攻/防守阵型切换与拖拽）
        ├── TacticsSelector.tsx   # 进攻战术与防守战术下拉/卡片选择器
        ├── LiveCommentaryModal.tsx # 第二阶段正赛推演实况滚动解说与高光事件时间轴面板
        └── admin/
            ├── Stage1PreviewCard.tsx # 第一阶段暗箱推演结果与22人表现反馈预览面板
            ├── SuperstarManager.tsx  # 超级巨星名单手动增删与人数上限调节组件
            ├── TagPoolManager.tsx    # 抽取词条池管理组件
            └── LlmConfigForm.tsx     # 大模型 BaseURL / API Key / Model 配置表单

```

## 4. 数据模型与接口定义（Data Models & Interfaces）

### 4.1 球场 25+1 细分格编码规范（Pitch Grid Specification）

单侧球场共包含 **26 个合法站位格**：外场划分为 **5 行（Row 0～4，从前场锋线到后场防线）× 5 列（Col 0～4，从左路到右路）= 25 个细分格**，外加禁区底线中央 **1 个专属门将格（GK）**。每名球员在“进攻阵型”和“防守阵型”下分别记录各自的格子编码 `gridId`：

| **行号 (Row)** | **区域定位** | **Col 0 (左路)** | **Col 1 (左肋部)** | **Col 2 (中路)** | **Col 3 (右肋部)** | **Col 4 (右路)** |
| Row 0 | 锋线层 | `R0_C0` (`LW` 左边锋) | `R0_C1` (`LF` 左影锋/左中锋) | `R0_C2` (`ST` 中锋) | `R0_C3` (`RF` 右影锋/右中锋) | `R0_C4` (`RW` 右边锋) |
| Row 1 | 前卫/影锋层 | `R1_C0` (`LAM` 左内锋) | `R1_C1` (`SS_L` 左二前锋) | `R1_C2` (`CF` 影锋/伪九号) | `R1_C3` (`SS_R` 右二前锋) | `R1_C4` (`RAM` 右内锋) |
| Row 2 | 中前场层 | `R2_C0` (`LM` 左前卫) | `R2_C1` (`LCM` 左前腰/左中前卫) | `R2_C2` (`CAM` 前腰) | `R2_C3` (`RCM` 右前腰/右中前卫) | `R2_C4` (`RM` 右前卫) |
| Row 3 | 后腰/翼卫层 | `R3_C0` (`LWB` 左翼卫) | `R3_C1` (`LDM` 左后腰/中前卫) | `R3_C2` (`CDM` 单后腰/节拍器) | `R3_C3` (`RDM` 右后腰/中前卫) | `R3_C4` (`RWB` 右翼卫) |
| Row 4 | 后卫线层 | `R4_C0` (`LB` 左边后卫) | `R4_C1` (`LCB` 左中卫) | `R4_C2` (`CB` 居中中卫/清道夫) | `R4_C3` (`RCB` 右中卫) | `R4_C4` (`RB` 右边后卫) |
| Row 5 | 门将专属层 | \- | \- | `GK` (`GK` 门将，固定底部居中) | \- | \- |

### 4.2 数据库表结构（SQLite Schema）

```
-- 1. 系统全局配置表（单行配置或键值存储）
CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- 预置键说明：
-- 'superstar_limit': 默认为 '2'（每队超级巨星人数上限）
-- 'llm_base_url': 默认为 'https://api.openai.com/v1'
-- 'llm_api_key': 大模型密钥
-- 'llm_model': 默认为 'gpt-4o' 或 'deepseek-chat'

-- 2. 抽取词条池表
CREATE TABLE IF NOT EXISTS draw_tags (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,          -- 词条名称，如“意甲三强”、“皇马球员”、“巴萨球员”、“世界杯冠军”
  description TEXT DEFAULT '',        -- 词条补充说明（如“尤文图斯、AC米兰、国际米兰历史或现役球员”）
  weight INTEGER DEFAULT 10,          -- 抽取权重（默认等概率）
  enabled INTEGER DEFAULT 1           -- 1: 启用, 0: 禁用
);

-- 3. 球员基础档案与超巨名单表（含现役与传奇球星）
CREATE TABLE IF NOT EXISTS players_catalog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_name TEXT NOT NULL UNIQUE,-- 标准中文名，如“罗纳尔多”、“贝林厄姆”、“贝利”、“马拉多纳”
  english_name TEXT DEFAULT '',       -- 英文名，如“Ronaldo Nazário”、“Jude Bellingham”
  aliases TEXT DEFAULT '[]',          -- JSON 字符串数组，存常用外号，如 ["大罗", "外星人"]、["贝林"]
  era TEXT DEFAULT 'ACTIVE',          -- 'ACTIVE' (现役) | 'LEGEND' (传奇)
  default_pos TEXT DEFAULT 'ST',      -- 默认位置标签，如 GK, CB, CM, CAM, RW, ST
  hint_tags TEXT DEFAULT '[]',        -- JSON 数组，辅助提示词条（仅作提示，不作硬性拦截）
  is_superstar INTEGER DEFAULT 0      -- 1: 属于后台设定的超级巨星, 0: 普通球星
);

-- 4. 当前对局与擂主状态表（单行活跃状态 id = 1）
CREATE TABLE IF NOT EXISTS match_session (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  champion_name TEXT NOT NULL DEFAULT '待定擂主',
  champion_streak INTEGER NOT NULL DEFAULT 0,
  champion_redeem_draws INTEGER NOT NULL DEFAULT 0, -- 擂主剩余可用的胜场换人重抽次数
  challenger_name TEXT NOT NULL DEFAULT '待定挑战者',
  champion_team_json TEXT NOT NULL,                 -- JSON 格式存储擂主阵容与攻防战术（结构见 4.3）
  challenger_team_json TEXT NOT NULL,               -- JSON 格式存储挑战者阵容与攻防战术
  stage1_result_json TEXT DEFAULT NULL,             -- 第一阶段暗箱推演结果 JSON（未推演时为 NULL）
  stage2_narrative_json TEXT DEFAULT NULL,          -- 第二阶段正赛完整高光解说 JSON
  status TEXT NOT NULL DEFAULT 'DRAFTING'           -- 'DRAFTING' | 'STAGE1_READY' | 'STAGE2_PLAYING' | 'FINISHED'
);

```

### 4.3 核心 TypeScript 数据契约（`shared/types.ts`）

```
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

export interface SquadPlayer {
  slotIndex: number;               // 0 ~ 10（共 11 名首发）
  playerId?: number;               // 关联 players_catalog.id（若为未收录手动录入球员则为空）
  canonicalName: string;           // 球员标准名称（用于查重与展示）
  drawnTag: string;                // 抽取该球员时命中的词条名称
  isSuperstar: boolean;            // 是否占用超级巨星名额
  attackGridId: PitchGridId;       // 进攻阵型下的所在格子 ID
  defenseGridId: PitchGridId;      // 防守阵型下的所在格子 ID
  positionLabel: string;           // 当前显示位置简写（如 RW, CAM, CB）
}

export interface TeamConfiguration {
  managerName: string;             // 擂主或挑战者名字
  attackTactic: AttackTactic;
  defenseTactic: DefenseTactic;
  players: SquadPlayer[];          // 满编为 11 人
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
}

// 第二阶段：根据第一阶段结果倒推的完整比赛进程结构（投屏向观众展示）
export interface MatchHighlightEvent {
  phase: 'FIRST_HALF' | 'SECOND_HALF' | 'EXTRA_TIME' | 'PENALTIES';
  minute: number;                  // 如 22, 45, 89, 118, 120
  eventType: 'HIGHLIGHT' | 'GOAL' | 'SAVE' | 'CARD' | 'TACTICAL_SHIFT' | 'PENALTY_ROUND';
  attackingSide: 'CHAMPION' | 'CHALLENGER';
  involvedPlayers: string[];
  currentScore: { champion: number; challenger: number };
  narrative: string;               // 完整高光描写，如“第22分钟，梅西右边路盘带突破分球给左侧比利亚，比利亚内切打门，球被门将神勇扑出！”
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

```

### 4.4 核心后端 API 接口列表

| **方法与路径** | **功能说明** | **请求参数 / 响应要点** |
| `GET /api/state` | 获取当前完整对局状态 | 返回 `match_session`、当前 `superstar_limit` 及词条列表 |
| `GET /api/events` | 建立 SSE 实时同步连接 | 当阵容、阵型、抽卡、推演状态变化时向 `/` 和 `/admin` 广播最新状态 |
| `POST /api/draw-tag` | 随机抽取一个词条 | 按权重从启用中的 `draw_tags` 随机返回一个词条；若是擂主胜场换人则扣减 1 次换人机会 |
| `GET /api/players/search?q=` | 球员姓名/外号联想检索 | 匹配 `canonical_name`、`english_name` 或 `aliases`，返回候选球员及 `isSuperstar` 标记 |
| `POST /api/match/assign-player` | 录入/替换某方的球员 | 传入 `{ side, slotIndex, playerName, drawnTag, attackGridId, defenseGridId }`，执行**擂主同名硬拦截**与**超巨人数上限硬拦截** |
| `PUT /api/match/team-layout` | 更新某方攻防站位或战术 | 传入拖拽后的 `players` 攻防 `gridId` 映射或最新 `attackTactic` / `defenseTactic` |
| `POST /api/simulate/stage1` | 触发第一阶段后台暗箱推演 | 读取双方阵容、25格攻防站位与战术，调用 LLM 生成 `Stage1SimulationResult` 并存入数据库，仅通知 `/admin` |
| `PUT /api/simulate/stage1` | 主播后台手动微调第一阶段赛果 | 允许主播在触发正赛前微调后台比分或球员表现摘要 |
| `POST /api/simulate/stage2` | 触发第二阶段大屏正赛倒推解说 | 读取已确认的 `stage1_result_json`，调用 LLM 倒推生成完整高光进程并通过 SSE 推送至主舞台 `/` 播放 |
| `POST /api/match/settle` | 结算本场胜负并执行擂主更替 | 根据胜负结果自动更新连胜场数、发放胜场重抽换人次数，若挑战者胜则将其阵容移交至擂主席位 |
| `GET/POST/DELETE /api/admin/superstars` | 超级巨星名单与人数上限管理 | 支持管理员手动输入添加/移除超巨球员、修改 `superstar_limit` |
| `GET/POST/PUT/DELETE /api/admin/tags` | 抽取词条池管理 | 支持词条增删改及启用状态切换 |

## 5. 核心功能与实现要求（Core Features & Specifications）

### 5.1 抽取球员系统与双重硬拦截逻辑

1. **词条抽取动画**：

   * 主播点击“抽取词条”按钮后，主舞台弹出横向滚轴或卡片翻转动画（持续约 1.5～2 秒），最终定格在后端随机抽取的词条（如“意甲三强”、“皇马球员”、“巴萨球员”）。

2. **主播录入与智能归一化**：

   * 抽中词条后，主播在输入框输入粉丝指定的球员名字（如输入“大罗”或“罗纳尔多”）。

   * 系统通过 `/api/players/search` 自动匹配标准球员名 `罗纳尔多 (Ronaldo Nazário)`；若输入的是未收录在册的冷门球员，允许直接以原始输入名创建临时球员条目，同时显示其 `hint_tags` 供主播辅助核对词条合规性。

3. **两项强制拦截校验（后端与前端双重校验）**：

   * **挑战者与擂主去重校验**：当 `side === 'CHALLENGER'` 时，检查目标球员的 `canonicalName` 是否已存在于当前擂主的 11 人名单中。若存在，立即阻断录入并弹出醒目错误提示：`“禁选提示：【{球员名}】已在擂主阵容中，挑战者不可重复选用！”`（同時也要拦截同一队内部的重复球员）。

   * **超级巨星人数上限校验**：查询该球员在 `players_catalog` 中是否标记为 `is_superstar = 1`。若是超级巨星，统计当前队伍已有的超级巨星人数（若本次操作为“替换已有球员”，需先扣除被替换下场球员的超巨占用）。若加入后超过 `system_settings.superstar_limit`，立即阻断录入并提示：`“超巨超限：【{球员名}】属于超级巨星，当前队伍超巨名额已满（{limit}/{limit}）！”`

4. **后台超巨管理**：

   * 管理员在 `/admin` 页面可通过输入框手动输入任意球员名称加入“超级巨星名单”（若该球员不在 `players_catalog` 中则自动新建并标记 `is_superstar = 1`），也可一键移除现有超巨，或通过滑块/数字框实时修改每队超级巨星人数上限（支持 0～11 人动态调整）。

### 5.2 25+1 格阵型排版沙盘与攻防阵型切换

1. **球场视觉与细分网格渲染**：

   * 球场采用拟真俯视绿茵草皮纹理，绘制标准禁区、中圈与边线。

   * 场地内渲染 5行 × 5列共 25 个半透明战术网格（外加底部中央 1 个 `GK` 门将格），每个格子内显示浅色位置水印（如 `LW 左边锋`、`CF 影锋`、`CAM 前腰`、`CDM 后腰`、`LWB 左翼卫`、`LCB 左中卫` 等）。

2. **进攻阵型 / 防守阵型一键切换**：

   * 擂主沙盘与挑战者沙盘上方各设有一组醒目的分段切换按钮：**`[⚔️ 进攻阵型]`** 与 **`[🛡️ 防守阵型]`**。

   * 当主播点击擂主的“进攻阵型”时，擂主球场展示所有 11 名球员在 `attackGridId` 下的位置卡片；点击“防守阵型”时，球场平滑过渡（利用 `framer-motion` 的 `layoutId` 动画）展示同一批 11 名球员在 `defenseGridId` 下的站位。

3. **拖拽交互规则**：

   * 在当前激活的阵型视图（进攻或防守）下，主播可将任意球员卡片拖动到任意目标格子。

   * 若目标格子为空，直接更新该球员在当前模式下的 `gridId`；若目标格子已有本方另一名球员，则两名球员自动互换格子位置。

   * 新录入的球员默认同时将其 `attackGridId` 与 `defenseGridId` 放置在推荐空位上，随后主播可分别切到“进攻阵型”和“防守阵型”独立拖拽调整。

### 5.3 战术打法配置

* 双方沙盘侧边或底部提供独立的战术配置区：

  * **进攻战术单选**：高位控球、快速防反、两翼齐飞、短传渗透（Tiki-Taka）、长传冲吊、围绕核心自由进攻。

  * **防守战术单选**：高位压迫、低位摆大巴、区域联防、盯人防守、中场绞杀。

* 切换战术时实时保存至后端，并在大屏战术板上高亮展示当前选择的攻防策略标签。

### 5.4 对战双方管理、连胜继承与胜场换人机制

1. **顶部对阵看板**：

   * 左侧固定为**擂主区（红色/金色主题）**：显示擂主昵称、醒目的 **`🔥 X 连胜`** 徽章、当前剩余可用的“胜场换人重抽次数”、以及超巨名额使用情况。

   * 右侧固定为**挑战者区（蓝色主题）**：显示挑战者昵称、超巨名额使用情况。

2. **赛后结算与擂主更替逻辑（`/api/match/settle`）**：

   * **当擂主获胜时**：

     * 擂主 `champion_streak` 自动 `+1`。

     * 擂主 `champion_redeem_draws`（可用换人次数）自动 `+1`。

     * 挑战者阵容与名字清空，重置为待录入状态。

   * **当挑战者获胜时**：

     * 挑战者正式成为新擂主：`champion_name` 更新为原 `challenger_name`，`champion_team_json` 完整继承原 `challenger_team_json`（包括 11 人名单、攻防双阵型 25 格坐标及攻防战术）。

     * 新擂主的 `champion_streak` 重置为 `1`。

     * 新擂主的 `champion_redeem_draws` 设为 `1`（因其赢得本场比赛，同样获得 1 次胜场重抽换人机会）。

     * 挑战者席位清空，等待下一位连麦挑战者。

3. **擂主胜场换人流程**：

   * 当擂主 `champion_redeem_draws > 0` 时，擂主侧解锁“胜场换人抽取”按钮。点击后先抽取一个随机新词条，主播可选择替换擂主队内任意 1 名现有球员（同样受超巨人数上限约束），替换完成后扣减 1 次换人机会；若主播放弃换人，也可手动点击“跳过本次换人”。

### 5.5 两阶段大模型比赛推演系统

1. **第一阶段：后台暗箱推演（`/api/simulate/stage1`，观众不可见）**

   * **前置校验**：确保擂主与挑战者均已凑齐 11 名首发球员且均包含门将。

   * **输入上下文组装**：将擂主与挑战者的队名、连胜数、进攻战术、防守战术、11 名球员姓名（标注是否超巨）、每名球员在“进攻 25 格”中的具体位置编码与名称、在“防守 25 格”中的具体位置编码与名称完整序列化为结构化 Prompt。

   * **推演逻辑要求**：要求大模型综合评估双方球星个人能力（现役与历史传奇球星巅峰实力）、攻防两套站位在 25 格中的空间合理性（如是否存在某侧边路完全真空、中场脱节、或攻防转换移位过大导致体能崩溃）、以及进攻战术与防守战术的克制关系，输出符合 `Stage1SimulationResult` Schema 的严格 JSON。

   * **导播后台预览**：推演结果仅渲染在 `/admin` 页面中，展示常规时间比分、加时比分（如有）、点球比分（如有）、胜者、战术复盘以及双方 22 名球员各自的评分与表现评语。此时主舞台 `/` 仅显示“战术分析师正在后台推演中……”的等待状态，绝不泄露比分。主播在 `/admin` 查看后可选择“重新推演”或直接点击“确认赛果，启动大屏正赛直播”。

2. **第二阶段：根据赛果倒推完整比赛进程（`/api/simulate/stage2`，观众大屏可见）**

   * **倒推约束 Prompt**：后端将第一阶段已锁定的 `Stage1SimulationResult`（精确比分、胜负归属、MVP、以及 22 名球员的具体表现反馈与关键数据）作为硬性事实注入第二阶段 Prompt，要求大模型**严格按照既定赛果与球员表现倒推整场比赛的时间轴剧本**。

   * **剧本阶段覆盖**：

     * 必须涵盖**上半场（1'～45+'）**与**下半场（46'～90+'）**。

     * 若第一阶段常规时间比分为平局，必须继续生成加时赛上下半场（91'～120+'）过程。

     * 若加时赛后仍为平局，必须生成完整的点球大战（Penalty Shootout）每一轮主罚球员、射门方向与扑救结果。

   * **高光细节要求**：整场比赛至少生成 10～16 个关键高光事件（`MatchHighlightEvent`）。每个高光事件必须结合双方在 25 格沙盘中的实际站位区域与球员技术特点，写出具有强烈画面感的细腻过程描写（例如：“第22分钟，梅西在右边路（RW）接球后连续盘带突破两名防守球员，随后斜塞分球给左肋部插上的比利亚（LF），比利亚顺势内切起右脚兜射远角，皮球被门将飞身单掌扑出底线！”）。

   * **主舞台播放交互**：主舞台 `/` 收到第二阶段数据（或流式事件）后，打开全屏实况比赛看板，顶部实时跳动比赛分钟数与当前比分（仅随进球事件发生而递增，不在开场提前剧透终场比分），支持主播调整播报倍速（`1x` / `2x` / `立即显示全部`），终场哨响后揭晓最终胜者、全场评分榜与 MVP，并提供“一键结算并更新擂主”按钮。

## 6. 边界处理与验证标准（Edge Cases & Validation Criteria）

### 6.1 边界条件与异常处理

1. **球员重名与外号穿透识别**：

   * 若擂主阵容中已有“罗纳尔多”（大罗），当挑战者输入外号“大罗”或“外星人”时，系统必须先通过 `players_catalog.aliases` 将其解析为标准名 `罗纳尔多`，再触发与擂主阵容的同名拦截，防止通过输入外号绕过查重规则。

   * 对于“C罗（克里斯蒂亚诺·罗纳尔多）”、“小罗（罗纳尔迪尼奥）”、“大罗（罗纳尔多）”等易混球星，预置词典中必须使用明确区分的 `canonical_name`，并在输入“罗纳尔多”时弹出下拉候选项让主播明确点选具体是哪一位。

2. **超级巨星上限动态下调处理**：

   * 若管理员在比赛准备中途将超级巨星上限从 3 人下调至 2 人，而某队当前已有 3 名超巨，界面需高亮标红该队超巨计数（如 `超巨: 3/2 超限`），并在点击“开始第一阶段推演”时拦截提示主播先换下多余超巨或调回上限。

3. **沙盘攻防站位缺失校验**：

   * 在触发第一阶段推演前，系统自动校验双方是否均满 11 人，且在“进攻阵型”与“防守阵型”下没有任何两名同队球员重叠在同一个格子内，且 `GK` 门将格必须有人驻守。

4. **大模型输出格式容错与重试**：

   * 若大模型网络超时、返回非合法 JSON、或者第二阶段倒推的进球事件累计比分与第一阶段核定比分不一致，后端需捕获异常并支持自动修复或向 `/admin` 返回明确的错误提示与“一键重试”按钮，确保直播不卡死。

### 6.2 验收标准（Acceptance Criteria）

* \[ \] **双端视图隔离验证**：同时打开 `http://localhost:5173/` 与 `http://localhost:5173/admin`，在 `/admin` 触发第一阶段推演后，`/admin` 能完整看到暗箱比分与 22 名球员表现反馈，而 `/` 主舞台完全看不到比分剧透。

* \[ \] **词条抽取与超巨/同名拦截验证**：在后台添加超巨名单并设置上限为 `2`；为挑战者录入擂主已有的球员时100%拦截报错；为同一队录入第 3 名超级巨星时100%拦截报错。

* \[ \] **25+1 格攻防双阵型独立保存验证**：将某球员在“进攻阵型”拖至 `R0_C4 (右边锋 RW)`，切换至“防守阵型”将其拖至 `R2_C4 (右前卫 RM)`，再次来回点击切换“进攻阵型”与“防守阵型”按钮，球员卡片能准确在两个格子之间平滑切换且互不覆盖。

* \[ \] **两阶段倒推一致性验证**：在 `/admin` 确认第一阶段赛果（包括常规时间决胜、加时赛决胜或点球决胜场景）并启动第二阶段后，主舞台 `/` 逐步播报高光事件（含具体分钟数、传切突破射门扑救细节），且高光事件中的进球累计比分与第一阶段锁定的比分完全吻合。

* \[ \] **擂主连胜与更替闭环验证**：擂主获胜后连胜数 `+1` 且获得 1 次重抽换人机会；挑战者获胜后其姓名、11 人阵容、攻防 25 格站位及战术完整覆盖至擂主侧，连胜数变为 `1` 并获得 1 次换人机会，挑战者侧清空。