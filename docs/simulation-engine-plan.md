# Match Simulation Engine Implementation Plan

**Goal:** Make player ability, role suitability, formation and tactics affect results consistently, with one event ledger driving scores, statistics and commentary.

**Architecture:** A pure seeded TypeScript engine evaluates cached peak-ability profiles and two formations, generates chances and shot outcomes, then derives results and narratives. LLM calls may enrich analysis and commentary but cannot change match facts. Existing REST routes, SQLite JSON storage and public/admin isolation remain compatible.

**Tech Stack:** Existing TypeScript / Node / Zod / React; no new dependencies or database migrations.

## Approved design decisions
- Updated user instruction: superstar flags never change player abilities, but teams with at least one superstar receive a 1.2 final win-odds weight. Both teams' weights normalize; multiple superstars do not stack. Use rejection sampling of entire simulated matches, preserving event facts. Manual results bypass weighting.
- Curated game estimates cover common players; position templates cover others. All profiles disclose their source and are editable through an admin API persisted in the existing SQLite settings table.
- Attack and defense suitability affect individual role contributions separately. Goalkeeping is evaluated independently of outfield averages.
- Formation width, links, box presence and transition workload have bounded effects; tactics use valid attack/defense enums and squad suitability.
- Seed and engine version are persisted in admin-only diagnostics. Public playback receives only the existing narrative, and final reports remain hidden until playback ends.
- Regulation, extra time and penalties use the same abilities. No draw is persisted as a final result.
- One ledger generates player goals, assists, saves, ratings, MVP and commentary. Manual score edits rebuild and validate the ledger. Old saved results retain legacy playback support.

## Task 1: Abilities and role evaluation
Owner: profile worker (`server/services/playerProfiles.ts`, profile tests); evaluation worker (`server/services/teamEvaluation.ts`, evaluation tests). Shared files and docs belong to parent.
- [x] Write and run failing regression tests for Neuer at striker, outfield goalkeepers, superstar neutrality and unknown-player templates.
- [x] Implement typed profiles, curated common players, validated overrides, deterministic templates and separate role suitability.
- [x] Implement bounded spatial and tactical metrics, with explanatory warnings.
- [x] Verify profiles/evaluation using `npx tsx --test scripts/player-profiles.test.ts scripts/team-evaluation.test.ts` (18 passed) and targeted strict TypeScript compilation; review fixes for template side suitability and asymmetric GK coverage.

## Task 2: Seeded event engine
Owner: engine worker (`server/services/matchEngine.ts`, `scripts/match-engine.test.ts`); parent owns shared contracts.
- [x] Add optional shared diagnostics, shot/penalty ledger and player totals contracts without changing existing required fields.
- [x] Write failing seeded tests for replay, role effects, batch balance, extra time, penalties and ledger consistency.
- [x] Simulate time-segment chances, weighted shooters/assisters, xG and goalkeeper outcomes; derive ratings and MVP from events.
- [x] Rebuild ledgers after manual score changes; reject invalid score progressions and cap external scores.
- [x] Verify deterministic tests and batch simulations; review actual event conservation, legal shootouts and side balance.

## Task 3: Integration and fact-consistent commentary
Owner: admin worker (`src/components/admin/Stage1PreviewCard.tsx`, `SimulationDiagnostics.tsx`, `PlayerAbilityEditor.tsx`); parent owns commentary integration, `shared/types.ts`, `server/services/llmSimulator.ts`, `server/routes/simulation.ts`, `server/routes/admin.ts`, `package.json`, docs and E2E additions.
- [x] Route all new simulations through the engine regardless of API key. LLM selects existing tactical explanations and cannot create new facts.
- [x] Generate timeline scores, phases and penalty rounds from the ledger, preserving existing event ordering for pitch animations.
- [x] Rebuild facts on manual score edits and keep API validation failures explicit.
- [x] Show admin-only source, seed, abilities/formation impacts and profile override editing.
- [x] Extend isolation and override validation checks; run `git diff --check`, focused tests, `npm test`, `npm run build`.
- [x] Update README/AGENTS and this checklist; commit locally without pushing or merging.

## Statistical acceptance
Use fixed seed batches with mirrored sides. Matched teams should have close to 50% final wins without a persistent champion bias; a GK/striker swap must materially lower win rate; stronger finishing and goalkeeping must change the relevant outcomes in the expected direction. These are game-balance tests, not claims of real football prediction accuracy.

## Final verification
- `npm test`: 28 regression tests plus all E2E scenarios passed, including HTTP/SSE isolation, LLM failure and malicious-output containment, profile override validation, score editing and both settlement directions.
- `npm run build`: frontend/backend type checks and production output passed. Vite reports the existing application chunk above 500 kB; no dependency changes were made.
- `scripts/simulation-balance.test.ts`: 1,200 seeds per scenario, identical template squads: champion wins 50.00%; one-side superstar wins 54.25% (normalized target 54.55%); normal squad defeats GK/ST swap 92.08% and 93.25% with sides reversed; regulation averages 3.58 goals and 24.94 shots per match.
- Browser smoke test used `.tmp/ui-smoke` and port 3198, checked simulation/diagnostics/weight explanation and a successful ability override save; console errors: none. Real match data was not reset.
- Review fixes: template secondary positions respect sides; defensive coverage uses defensive outfield players; period scores come only from events; no unrecorded zero-error claims; goalkeeper cannot be selected as an outfield shooter; manual shootouts obey reachable scores.
