# System Architecture

## Product scope

Anithium Motion Studio is an internal production application for a single brand. It is intended to produce repeatable, high-quality vertical videos with an approval gate before publishing. It is not initially a public multi-tenant SaaS.

The visual direction is scene-specific motion design: kinetic typography, animated UI, diagrams, reusable object animations and selected external media. A fixed composition with only narration swapped is not the product goal.

## Workspace ownership

### Web — `apps/web`

Owns the dashboard, project library, brief/script editing, scene-plan review, asset selection, render status, preview and approval experience. It must not run long renders inside HTTP request handlers.

### API — `apps/api`

Owns application rules, persistence, project/version lifecycle, asset metadata, authorization, render-job creation/status and publishing orchestration. All external input is validated at the boundary. Endpoints are versioned.

### Renderer — `apps/renderer`

Owns deterministic composition and frame rendering, the Anithium motion system, transitions, captions/audio composition and MP4 export. It consumes a versioned, serializable render manifest. AI providers are never called during frame rendering.

The initial rendering pipeline generates SVG frames with a deterministic TypeScript renderer, rasterizes them with Sharp and encodes the frame sequence with the local FFmpeg binary. The rendering contract is separated from the rasterizer and encoder so the engine can be replaced without rewriting project planning or API logic.

### Shared packages

`packages/shared` owns stable domain contracts and schemas shared by applications. Keep domain logic out of UI components and renderer compositions.

## Video pipeline

1. Create a project brief.
2. Generate or author a script and structured scene plan.
3. Review and edit the plan.
4. Resolve scene visuals and media assets.
5. Render from a versioned manifest.
6. Preview and approve the output.
7. Publish only after separate explicit approval.

AI planning, TTS, image/video generation and social integrations are adapters. Provider-specific code must not leak into domain services.

## Data and media

PostgreSQL is the source of truth for projects, project versions, scenes, assets, render jobs and approval records. Media bytes live behind a storage abstraction; local filesystem is the initial development adapter. Secrets are environment configuration, never source control.

## Quality and security

- TypeScript strict mode throughout.
- Runtime schema validation at every API boundary.
- Authentication and authorization for project and asset access.
- File size, MIME type and path validation for media.
- Render jobs expose state, progress and actionable failure details.
- Human approval required for publishing.
- Tests are added with each domain feature.
- Keep rendering isolated from web/API request lifecycles.

## Delivery sequence

1. Workspace foundation and tooling.
2. Shared contracts and API health/configuration.
3. Web shell and API client.
4. Database schema and project lifecycle.
5. Deterministic rendering engine and reusable motion primitives.
6. Scene planning, asset library and storage.
7. Render queue, preview and export.
8. AI provider adapters, voiceover and caption workflow.
9. Approval and platform publishing adapters.
10. Security, tests, observability and deployment.
