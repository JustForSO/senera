# XML Runtime Baseline

This repository now runs directly from modular source JavaScript.

## Layout

```text
src/
  aiRuntime/
  jsonSchema/
  outputServer/
  pluginRegistry/
  prompts/
  shared/
  xmlBaseline/
prompts/
  shared/
  system/
    core/
    runtimeContext/
    pluginCatalog/
    pluginSkills/
    partials/
  xmlBaseline/
    documentError/
    repairHint/
    syntaxValidationFailed/
plugins/
  drawing.generate/
    skill/
  text.echo/
    skill/
scripts/
  CheckRuntime.js
  RunAgent.js
  StartOutputServer.js
tests/
  OpenAIChatClient.test.js
  PluginRegistry.test.js
  PromptRegistry.test.js
  XmlBaseline.test.js
  XmlSkillRuntime.test.js
config.example.yaml
```

## Runtime Layers

- `aiRuntime`: OpenAI-compatible streaming client plus the main XML agent loop.
- `xmlBaseline`: XML parsing, normalization, schema validation, and repair diagnostics.
- `pluginRegistry`: manifest-driven plugin loading, environment resolution, process execution, artifact policy validation, and artifact persistence.
- `outputServer`: localhost proxy server for every artifact stored in `.outputs`.
- `prompts`: unified manifest-driven prompt system for system prompts, repair prompts, and plugin skill prompts.
- `jsonSchema`: shared Ajv-based JSON schema compilation and validation helpers.
- `shared`: reusable filesystem, markdown, config, and output runtime helpers.

## Runtime Config

Copy `config.example.yaml` to `config.yaml` (kept out of git) and fill in your local API keys.

Root `config.yaml` controls the default runtime environment.

```yaml
timeZone: Asia/Shanghai

outputs:
  dir: .outputs

prompts:
  dir: prompts
  strictVariables: true

server:
  host: 127.0.0.1
  port: 4310
  routePath: /artifacts

openai:
  apiKey: <configured in your workspace config>
  baseURL: https://senapi.fun/v1
  model: gemini-3-flash-preview
  temperature: 0.4
  maxOutputTokens: -1
```

`maxOutputTokens: -1` means the runtime omits `max_tokens` from the OpenAI-compatible request body.

You can switch `server.host` to `localhost`, another IPv4 bind address, or override values at runtime.

`prompts.strictVariables=true` makes prompt rendering fail fast when a template references a missing variable.

`xmlRuntime` now also supports a staged decision catalog in `config.yaml`, so the host can separately define:

- which outputs are legal in the initial decision turn
- which outputs are legal after an accepted `<plan>`
- which outputs are legal after executed `<tool_calls>`
- whether XML must be a single top-level root with no surrounding prose

## AI Runtime

`XmlSkillRuntime` is the main agent loop.

- It builds the layered system prompt from the runtime context and registered plugins.
- It calls the model only through the OpenAI SDK chat-completions streaming API.
- It concatenates streamed deltas so the full raw model output remains observable.
- It applies a staged decision contract so each turn is constrained to the outputs allowed for that runtime phase.
- It can accept a canonical `<answer>` XML block, a canonical `<ask_user>` XML block, a canonical `<plan>` XML block, or a canonical `<tool_calls>` XML block, depending on the active stage.
- Internal decision routing is now XML-only, so even normal answers are handled through the same first-class mode registry instead of a resolver-only plain-text path.
- It rejects multi-root XML responses like `<plan>...</plan><tool_calls>...</tool_calls>` instead of silently keeping the first root.
- If the model emits invalid XML or invalid tool arguments, it sends repair diagnostics back through another streamed model turn while preserving the expected repair contract.
- Repair diagnostics now include explicit `expected_output` constraints, derived protocol expectations, plus relevant `tool_signatures`, so the model can fix structure and arguments without guessing.
- After each tool round, it returns canonical `<tool_results>` XML to the model and lets the model decide whether to emit `<answer>`, `<ask_user>`, or another `<tool_calls>` block.
- When required user input is missing, the model can emit `<ask_user>` so the host can treat clarification as a first-class runtime outcome instead of collapsing it into a generic final answer.
- Progressive disclosure is host-driven: `runtime.search_tools` can reveal hidden tools together with exact TypeScript-like input signatures before the model commits to XML arguments.
- Execution strategy can be resolved by a system sub-agent (`xmlRuntime.executionStrategy.resolver.type=model_subagent`), and can optionally trigger an automatic plan-prefill turn (`xmlRuntime.executionStrategy.workflow.planPrefill.enabled=true`) so the main decision loop starts at the `after_plan` stage.
- Context planning budgets are configurable via `xmlRuntime.contextPlanning` (for example, tool exposure candidate limits and rendered routing summaries).

The default client implementation is `OpenAIChatClient`, configured with `baseURL`, `apiKey`, `model`, `temperature`, and `maxOutputTokens` from `config.yaml`.

Run the agent from the terminal with:

```bash
npm run agent -- "把 hello 变成大写"
```

If your flow needs artifact URLs to stay reachable after the agent exits, keep the output server running in a separate terminal:

```bash
npm run serve:outputs
```

## Unified Prompt Spec

All runtime prompt types now use the same shape:

- `PromptManifest.json`: prompt metadata, kind, content type, template file, trim policy, and declared variables
- `Template.md.liquid`: the actual prompt template
- optional shared partials from the root `prompts/` tree

Example prompt kinds in this repo:

- `system`: main runtime orchestration prompt
- `repair`: XML repair hint prompt
- `message`: small runtime-generated messages such as XML parse errors
- `pluginSkill`: model-facing guidance for individual plugins

Runtime system prompts are assembled as layers:

- `system_core`
- `runtime_context`
- `plugin_catalog`
- `candidate_plugin_skills`

Use `buildRuntimeSystemPromptLayers()` when you need structured prompt sections, or `buildRuntimeSystemPromptStack()` when you want the fully joined system prompt plus layer metadata.

Template engine details:

- Engine: `liquidjs`
- File rendering uses `renderFileSync()`
- `strictVariables`, `strictFilters`, and `ownPropertyOnly` are enabled
- Shared partials can be imported from the configured root prompt directory

## Plugin Shape

Each plugin lives under `plugins/<name>/` and contains:

- `plugin.json`: manifest, keywords, execution metadata, artifact policy, config schema, input schema, outputs schema, `skillPromptFile`, and `modelGuidance`
- `skill/PromptManifest.json`: plugin skill prompt manifest
- `skill/Template.md.liquid`: plugin skill template
- `index.js`: the executable entrypoint used directly by the runtime
- `package.json`: optional local package metadata and dependencies
- `.env.example`: documented plugin-local configuration

The runtime executes plugins straight from the source plugin folder with `node`. There is no plugin compile step.

### Prompting Best Practice For Plugins

Keep plugin guidance concise and decision-oriented. The current runtime standard is:

- `description`: one-line routing summary for what the plugin does
- `modelGuidance.whenToUse`: short trigger conditions for choosing the plugin
- `modelGuidance.whenNotToUse`: short exclusion conditions
- `modelGuidance.argumentNotes`: per-argument guidance for required and optional fields
- `modelGuidance.successCriteria`: what a successful invocation must produce
- `modelGuidance.caveats`: important limitations that affect tool choice

Prefer these sections over long free-form prose. The generated plugin skill prompt is optimized around:

- `When To Use`
- `Avoid When`
- `Required Inputs`
- `Optional Inputs`
- `Success Criteria`
- `Returns`
- `Call Rules`
- `Caveats`

This mirrors prompt-engineering guidance from tool-use systems: give the model a clear routing rule, make required inputs explicit, avoid optional-parameter noise, and define success in observable terms.

## Artifact Model

Plugins declare artifact capability in `plugin.json`.

- Plugins like `drawing.generate` set `artifacts.enabled=true` and declare allowed kinds.
- Plugins like `text.echo` set `artifacts.enabled=false`.
- Plugins return `artifactDrafts` in process stdout only when the manifest allows artifacts.
- The runtime materializes every artifact inside `.outputs`.
- The runtime infers MIME from the artifact extension with `mime-types`.
- The runtime returns simple artifact records with `id`, `url`, `sizeMB`, `pluginName`, `createdAt`, and `timeZone`.
- The runtime does not expose local filesystem paths to the model-facing layer.

## Output Server

Start the localhost artifact proxy with:

```bash
npm run serve:outputs
```

By default it serves artifact content from:

- `GET /artifacts/:id.:ext`
- `GET /healthz`

Artifacts are persisted only inside the workspace `.outputs` directory.

## Workspaces

The root package uses npm workspaces and includes `plugins/*` so plugin-local dependencies can stay isolated by package.

## Spatial IR

The repository is preparing a first-class Spatial IR / SceneMemory subsystem so the XML runtime can evolve from pure tool orchestration into `orchestration + structured internal memory`.

The integration blueprint lives at:

- `docs/SpatialIRIntegrationBlueprint.md`

## Example Execution Block

```json
{
  "execution": {
    "type": "process",
    "runtime": "node",
    "entry": "./index.js",
    "args": [],
    "stdin": "json",
    "stdout": "json",
    "shell": false
  }
}
```

## Scripts

- `npm run agent -- "..."`: run the OpenAI-compatible streaming agent loop
- `npm run check`: load the runtime, config, prompt manifests, plugin manifests, and artifact policies directly from modular source
- `npm run serve:outputs`: start the localhost artifact proxy server for `.outputs`
- `npm test`: run the XML, prompt, plugin, streaming client, and agent runtime tests directly with Node
- `npm run build`: alias of `npm run check`; no artifact build is required

