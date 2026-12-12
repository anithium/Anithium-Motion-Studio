# Anithium Motion Studio

An internal, web-based production system for creating distinctive, motion-led short-form videos for Anithium.

## Product direction

This is a complete production studio, not a fixed video template. It will combine kinetic typography, animated interfaces, diagrams, reusable object motion, and topic-specific media assets into scene-driven videos. The renderer receives a deterministic, versioned scene plan; AI planning and asset generation happen outside the render process.

## Architecture

- `apps/web`: Next.js dashboard, project workflows, editor, preview and approval UI.
- `apps/api`: Express API, domain services, persistence and job orchestration.
- `apps/renderer`: Remotion compositions and isolated rendering process.
- `packages/shared`: shared domain types and validation schemas.
- `packages/config`: shared TypeScript and tooling configuration.
- `docs`: architecture, decisions and development guides.

See [Architecture](docs/architecture.md).

## Local development

Requirements: Node.js 22 LTS, pnpm 10+, PostgreSQL 16+, FFmpeg and FFprobe.

```bash
corepack enable
pnpm install
```

Copy environment templates before running services. Local rendering is the default; generated media and secrets must not be committed.

## Engineering principles

- Keep web, API and renderer boundaries explicit.
- Strict TypeScript and runtime validation at system boundaries.
- Keep provider-specific AI integrations behind adapters.
- Persist projects, versions, assets and render jobs; keep media bytes in storage.
- Never publish without explicit human approval.
- Test each domain module and keep documentation aligned with implementation.
- Avoid unnecessary dependencies and paid services until they are justified.

## Status

Foundation phase. The repository is structured for independent application workspaces. Features will be delivered in reviewable, tested increments.
