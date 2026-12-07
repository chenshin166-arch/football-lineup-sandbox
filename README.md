# 足球连麦阵容大比拼模拟沙盒 (Football Lineup Sandbox)

> 一款全栈独立交付的足球互动直播与战术模拟沙盒系统。采用 **React 18 + TypeScript + Vite + Zustand** 与 **Express + SQLite (`better-sqlite3`)** 前后端分离架构，集成 **确定性球权链推演引擎**、**2D 战术轨迹实时直播回放**、**HTML5 Canvas 赛后战报长图渲染**、**C# 原生 Windows 桌面托盘启动器与热更新渠道**，支持纯离线稳定运行与可选 LLM 战术润色。

---

## 核心特性

### 1. 前后端分离与双端口物理隔离
- **实时状态同步**：后端通过 Server-Sent Events (`server/services/sseHub.ts`) 向主舞台与导播后台广播对局状态、选人轮盘与比赛进度。
- **双端口物理隔离**：支持单端口统一服务（`:3187`），也可通过 `ENABLE_ISOLATED_PORTS=1` 在同一进程内额外拉起 **主舞台投屏专口（`:6187`，中间件层物理拦截 `/api/admin`）** 与 **导播后台专口（`:6188`）**，满足直播推流与导播操作分离场景。

### 2. SQLite 数据持久化与千人球员知识库
- 基于 `better-sqlite3` 构建本地持久化层（`server/db/client.ts`），内置 **1,000+ 历史传奇与现役球员档案**（`players_catalog_1000.sql` + `seed.ts`），支持词条转盘抽取、排他过滤、双维度重 Roll、球员能力覆写与擂主连胜历史归档。

### 3. 确定性比赛模拟引擎与 2D 战术轨迹实时直播
- **四维战力评估 (`server/services/teamEvaluation.ts`)**：综合阵容个体能力、位置熟练度（`roleFit`）、25+1 格攻防阵型空间覆盖度与 30 种战术克制矩阵计算赛前战力。
- **球权链确定性推演 (`server/services/matchEngine.ts`)**：基于可复现随机种子推演完整比赛事件账本（传球、突破、抢断、扑救、进球、黄红牌/伤停与点球大战），杜绝大模型幻觉改写赛果。
- **2D 战术轨迹实时直播 (`src/components/PitchTrajectoryView.tsx`)**：由同一份不可变事件账本驱动 2D 球场矢量球衣棋子跑位、传射轨迹动画与赛后全场/半场/加时赛技术统计（`postMatchStatistics.ts`）。

### 4. HTML5 Canvas 赛后战报动态渲染
- 前端纯 Canvas 绘制（`src/utils/generateMatchReportImage.ts`），零服务端渲染依赖一键导出 **1080×2480** 高清赛后战报长图，包含比分面板、双队控球/射门/xG 对比、阵型图与 MVP 评分。

### 5. C# 原生桌面启动器与热更新机制
- **Windows 桌面守护端 (`launcher/FootballSandboxLauncher.cs`)**：基于 `.NET Framework` WinForms 编写，通过 Windows **Job Object (`JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`)** 绑定 Node 子进程生命周期，防止关闭窗口后产生僵尸进程。
- **多渠道热更新 (`server/services/updaterService.ts`)**：支持导播后台一键同步本地源码、远端 Manifest 拉取或离线 ZIP 包（`updates/*.zip`）热更新；更新前自动备份 `sandbox.sqlite` 至 `server/data/backups/`，并通过约定退出码 `42` 触发桌面端自动拉起新版本。

### 6. 单元测试覆盖与优雅降级
- **54 项单元与集成回归测试**：覆盖球权推演、1200 场固定种子平衡性压测、四维阵型评估、球员档案消歧、赛后统计精度及热更新保护，另有独立临时数据库的 E2E 完整闭环校验（`scripts/verify-e2e.ts`）。
- **媒体资源优雅降级**：若缺失本地球星头像或超巨入阵 MP4 视频，前端组件（`FifaPlayerAvatar.tsx`、`SuperstarRevealModal.tsx`）自动降级为内置矢量球星剪影（`public/illustrations/fifa-player-silhouette.svg`）与 CSS/Framer Motion 黑金聚光灯动效。

---

## 系统架构

```mermaid
flowchart TB
    subgraph Client["前端层 (React 18 + Vite + Tailwind + Zustand)"]
        ST[StageView 主舞台 9:16 / 16:9]
        AD[AdminControlView 导播后台]
        PV[PitchTrajectoryView 2D 战术直播]
        CR[Canvas 1080x2480 战报渲染器]
    end

    subgraph Server["后端层 (Express + TypeScript)"]
        API[REST API /api/match /players /simulate /admin]
        SSE[SSE Hub 实时广播]
        ENG[MatchEngine + TeamEvaluation 确定性推演]
        UPD[UpdaterService 热更新与库备份]
        DB[(SQLite better-sqlite3)]
    end

    subgraph Desktop["Windows 原生桌面层 (可选)"]
        EXE[FootballSandboxLauncher.cs<br/>Job Object 守护 & 退出码 42 重启]
    end

    ST -->|SSE /api/events| SSE
    ST & AD -->|HTTP /api/*| API
    API --> ENG --> DB
    API --> UPD --> DB
    EXE -->|守护与端口健康检查| API
```

---

## 技术栈

| 领域 | 核心技术 | 说明 |
| --- | --- | --- |
| **前端** | React 18, TypeScript, Vite 5, Tailwind CSS 3, Zustand, Framer Motion, `@dnd-kit/core` | 双视角舞台/导播界面、拖拽排阵、动画与战报 Canvas |
| **后端** | Node.js (>= 20), Express 4, Zod, `better-sqlite3`, `openai` (可选) | REST API、SSE 广播、SQLite 持久化、热更新服务 |
| **共享契约** | `shared/types.ts` | 前后端统一强类型定义 |
| **桌面端** | C# (.NET Framework WinForms), esbuild (`scripts/build-exe.ts`) | 独立可移植 `.exe` 启动器与打包流水线 |
| **测试** | Node Test Runner (`tsx --test`), 自研 E2E 校验器 | 54 项仿真/统计/更新单测 + 全流程 E2E |

---

## 目录结构

```text
.
├── launcher/
│   └── FootballSandboxLauncher.cs  # Windows 原生 C# 桌面启动器与托盘守护源码
├── public/
│   ├── illustrations/              # 内置矢量 SVG 插图与球星剪影兜底资源
│   ├── avatars/                    # (可选静态媒体) 球星头像资源
│   └── videos/                     # (可选静态媒体) 超巨出场动画视频
├── scripts/
│   ├── build-exe.ts                # 编译 FootballSandbox.exe 与生成便携发布包
│   ├── verify-e2e.ts               # 独立临时库端到端全流程回归脚本
│   └── *.test.ts                   # 引擎、阵型、统计、档案、热更新单元测试
├── server/
│   ├── db/                         # SQLite 客户端、建表 SQL 与千人球员 Seed
│   ├── routes/                     # match / players / simulation / admin 路由
│   ├── services/                   # 推演引擎、战力评估、SSE、头像审核、热更新服务
│   └── index.ts                    # Express 服务入口（支持双端口物理隔离）
├── shared/
│   └── types.ts                    # 前后端共享类型契约
├── src/
│   ├── components/                 # 球星卡、转盘、25+1 沙盘、2D 轨迹、战报、后台组件
│   ├── pages/                      # StageView 主舞台与 AdminControlView 导播后台
│   ├── store/useMatchStore.ts      # Zustand 全局状态管理
│   └── utils/                      # Canvas 战报生成、赛前就绪检查等工具
├── .env.example                    # 环境变量模板
└── package.json                    # 依赖与构建/测试脚本
```

---

## 环境要求与快速启动

### 环境要求
- **Node.js**: >= 20.0.0（推荐 `22.x` / `24.x`）
- **npm**: >= 9.0.0
- **C++ / Native**: `better-sqlite3` 预编译二进制（Windows/macOS/Linux 常规环境自动安装）
- **可选**: Windows 10/11 内置 `.NET Framework 4.x`（仅编译桌面启动器 `FootballSandbox.exe` 时需要）

### 1. 安装依赖与配置环境变量
```bash
git clone <your-repo-url>
cd football
npm install
```

如需自定义端口或启用可选 LLM 解说/视觉审核，复制 `.env.example` 为 `.env`（纯离线模拟无需任何 API Key）：
```bash
# macOS / Linux
cp .env.example .env

# Windows PowerShell
Copy-Item .env.example .env
```

### 2. 开发模式运行
```bash
# 同时启动后端 API (http://127.0.0.1:3187) 与 Vite 前端热更新 (http://localhost:5173)
npm run dev
```
- 主舞台：`http://localhost:5173/`
- 导播后台：`http://localhost:5173/admin`
- 健康检查：`http://127.0.0.1:3187/api/health`

### 3. 生产构建与运行
```bash
npm run build
npm start
```
构建产物输出至 `dist/client` 与 `dist/server`，启动后统一访问 `http://127.0.0.1:3187/`。

### 4. 类型检查与测试
```bash
# 前后端 TypeScript 类型检查
npm run typecheck

# 运行 54 项引擎/阵型/统计/热更新单元测试
npm run test:simulation

# 运行全量测试（单元测试 + 独立临时库 E2E 闭环）
npm test
```

### 5. 打包 Windows 独立桌面端（可选）
```bash
# 仅编译根目录 FootballSandbox.exe
npm run build:exe

# 完整构建并生成便携运行包 release/FootballSandbox/ 与离线更新包
npm run pack:exe
```

---

## 静态媒体资源说明
- 项目 UI 与 SVG 矢量插图（`public/illustrations/*.svg`）均为自包含轻量资产；即使在未放置外部真实球星头像（`public/avatars/`）或出场视频（`public/videos/superstar_reveal.mp4`）的精简环境中，系统仍可自动降级为内置矢量剪影与 CSS 聚光灯动效正常运行。
