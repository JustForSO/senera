# Spatial IR Integration Blueprint

## Goal

Unify `images/image` theory and headless core into the main XML runtime as one runtime architecture, not two adjacent projects.

The integration target is:

`XML Runtime -> Structured Tool Protocol -> SceneMemory + MemoryBanks -> Final Answer`

This keeps the XML runtime as the orchestration layer, makes Spatial IR the structured scene fact layer, and adds classified persistent memory banks as the semantic continuity layer.

## Architectural Commitments

The integration follows the theory in `images/image/1.txt`.

- `SceneMemory` is the structured scene fact layer.
- `MemoryBankService` is the classified persistent semantic layer.
- Visual output is a projection of `SceneMemory`, not the source of truth.
- Stable object IDs such as `Ref#...` are first-class runtime references.
- Precise answers should come back through deterministic structured tool execution, not free-form recall.
- The workbench UI is an operator/debug surface, not the runtime core.

## Headless Core Adopted

These `images/image` modules map cleanly into the main project runtime core:

- `images/image/src/spatial/SpatialIr.ts`
- `images/image/src/spatial/ObjectReference.ts`
- `images/image/src/spatial/GeometryMath.ts`
- `images/image/src/spatial/ObjectSemantics.ts`
- `images/image/src/runtime/SceneRuntimeProfile.ts`
- `images/image/src/runtime/SceneSearchText.ts`
- `images/image/src/runtime/SceneRuntimeInput.ts`
- `images/image/src/runtime/SceneRuntimeIndex.ts`
- `images/image/src/parsing/TextTokens.ts`
- `images/image/src/compiler/SceneDocumentCompiler.ts`
- `images/image/src/compiler/TextSceneLexicon.ts`
- `images/image/src/compiler/TextSceneCompiler.ts`
- `images/image/src/compiler/SvgTransform.ts`
- `images/image/src/compiler/SvgImporter.ts`
- `images/image/src/compiler/eventFlow/EventFlowTypes.ts`
- `images/image/src/compiler/eventFlow/EventFlowSemantics.ts`
- `images/image/src/compiler/eventFlow/EventFlowLayout.ts`
- `images/image/src/compiler/eventFlow/EventFlowCompiler.ts`
- `images/image/src/render/SvgExporter.ts`

These UI/demo parts are intentionally excluded from the runtime core:

- `images/image/src/app/*`
- `images/image/src/store/*`
- `images/image/src/main.tsx`
- `images/image/src/raster/*`
- `images/image/index.html`
- Vite and Tailwind build files

`images/image/src/demo/SceneData.ts` is fixture material only, not production runtime logic.

## Runtime-Owned Modules

The main project now owns the reusable runtime pieces directly:

- `src/spatialMemory/*`
- `src/memoryBanks/*`
- `src/runtimeTools/scene/*`
- `src/runtimeTools/memory/*`
- `src/aiRuntime/RuntimeToolCatalog.js`
- `src/aiRuntime/XmlSkillRuntime.js`
- `src/aiRuntime/RuntimeXmlBuilders.js`

## Dependency Matrix

Already present and reused:

- `zod`
- `fast-xml-parser`

Added for Spatial IR ownership in the main project:

- `svg-path-parser`
- `@resvg/resvg-wasm`
- `pixelmatch`
- `pngjs`

Explicitly not moved into the runtime dependency surface:

- `react`
- `react-dom`
- `zustand`
- `vite`
- `vitest`
- `tailwindcss`

## Target Layout

```text
src/
  aiRuntime/
    RuntimeToolCatalog.js
    RuntimeXmlBuilders.js
    XmlSkillRuntime.js
  spatialMemory/
    SpatialIr.js
    ObjectReference.js
    GeometryMath.js
    ObjectSemantics.js
    SceneRuntimeProfile.js
    SceneSearchText.js
    SceneRuntimeInput.js
    SceneRuntimeIndex.js
    TextTokens.js
    SceneDocumentCompiler.js
    TextSceneLexicon.js
    TextSceneCompiler.js
    SvgTransform.js
    SvgImporter.js
    SvgExporter.js
    SceneFocus.js
    SceneMemoryRepository.js
    SceneMemoryService.js
    eventFlow/
      EventFlowCompiler.js
      EventFlowLayout.js
      EventFlowSemantics.js
  memoryBanks/
    MemoryBankCatalog.js
    MemoryBankSchemas.js
    MemoryBankRepository.js
    MemoryBankService.js
    MemoryText.js
  runtimeTools/
    scene/
      categories/
    memory/
      categories/
tests/
  SpatialMemory.test.js
  SceneMemoryService.test.js
  MemoryBankService.test.js
  RuntimeToolCatalog.test.js
  XmlSkillRuntime.test.js
```

## Persistence Model

Runtime facts live under `.memory`, not `.outputs`.

Scene persistence:

- `.memory/scenes/<sceneId>.json`
- `.memory/sessions/<sessionId>.json`
- `.memory/snapshots/<sceneId>/<snapshotId>.json`

Memory-bank persistence:

- `.memory/banks/<bankId>.json`
- `.memory/bankSessions/<sessionId>.json`
- `.memory/bankSnapshots/<bankId>/<snapshotId>.json`

Snapshot IDs use source-level safe timestamp tokens with `_`, not ad hoc string replacement.

## Runtime Subsystems

### 1. SceneMemoryService

Responsibilities:

- create scenes from structured documents
- create scenes from event flows
- import SVG into Spatial IR
- append validated events
- build runtime indexes
- select objects, events, and object details
- render scene SVG
- persist active scene and focus state

### 2. MemoryBankService

Responsibilities:

- manage fixed banks such as `life`, `emotion`, `learning`, `project`, and `preference`
- define custom banks
- write structured entries
- search hybrid, linked, and recent memory
- read entry details
- link entries across banks
- persist active bank and recent-entry state

### 3. RuntimeToolCatalog

Responsibilities:

- unify built-in scene tools, built-in memory tools, and plugin tools
- validate tool inputs and outputs against schemas
- group tools for prompt construction
- build shared runtime context XML

### 4. XmlSkillRuntime

Responsibilities:

- build the system prompt
- accept XML tool-call blocks from the model
- validate tool-call contracts
- execute tools serially
- feed structured tool results and shared context back to the model
- terminate with plain-text final answer or continue another tool round

## Runtime-Native Tool Surface

Scene tools:

- `scene.create_from_document`
- `scene.create_from_event_flow`
- `scene.import_svg`
- `scene.append_events`
- `scene.select_objects`
- `scene.select_events`
- `scene.describe_object`
- `scene.render_svg`
- `scene.list_scenes`
- `scene.get_stats`

Memory tools:

- `memory.list_banks`
- `memory.define_bank`
- `memory.write_entry`
- `memory.link_entries`
- `memory.search_entries`
- `memory.read_entry`
- `memory.get_stats`

## Shared Context Model

The runtime now emits legal XML envelopes instead of free-form concatenated text.

Shared context envelope:

- `<shared_context>`
- nested `<scene_context>`
- nested `<memory_bank_context>`

Tool follow-up envelope:

- `<runtime_follow_up>`
- `<instructions>`
- `<original_user_request>`
- `<tool_results>`
- `<shared_context>`

This keeps follow-up turns machine-readable and testable.

## End-to-End Flow

1. User sends a request into `XmlSkillRuntime.run`.
2. Runtime loads config, scene service, memory-bank service, tool catalog, and chat client.
3. Tool catalog builds prompt context from available tools plus compact scene and memory summaries.
4. Model returns either plain text or a `<tool_calls>` XML block.
5. Runtime parses XML, validates each tool call against schema, and repairs invalid XML if needed.
6. Runtime executes validated built-in or plugin tools.
7. Tool outputs stay structured as JSON-like objects inside the runtime.
8. Runtime converts those structured outputs into a single `<runtime_follow_up>` XML envelope.
9. Follow-up XML includes `<tool_results>` plus `<shared_context>`.
10. Model either emits another `<tool_calls>` block or returns final plain text.
11. Scene and memory-bank mutations persist under `.memory` for the next turn.

## What This Blueprint Avoids

- It does not reduce Spatial IR to a plugin.
- It does not make images the fact layer.
- It does not merge memory persistence into artifact storage.
- It does not force React into the runtime core.
- It does not keep legacy free-form scene lookup paths as public framework surface.

## Definition Of Done

The integration is real only when all of the following are true:

- the main runtime owns `SceneMemoryService`
- the main runtime owns `MemoryBankService`
- scenes persist and reload across turns
- memory-bank entries persist and reload across turns
- scene reasoning is done through structured `scene.*` tools
- semantic continuity is done through structured `memory.*` tools
- SVG projection is produced from the same structured scene state
- the workbench becomes a consumer of the shared core, not its only implementation
