# Anithium Motion Studio

An internal, web-based production studio for creating distinctive, motion-led short-form videos for Anithium.

## Product direction

This is a scene-driven video production studio, not a fixed template with only the voiceover changed. It is designed to combine kinetic typography, animated interfaces, diagrams, reusable object motion and topic-specific media assets into editable scenes.

## Architecture

| Workspace | Responsibility |
| --- | --- |
| `apps/web` | Next.js dashboard, project workflows, editor, preview and approval UI |
| `apps/api` | Express API, domain services, persistence and job orchestration |
| `apps/renderer` | Deterministic SVG frame generation and FFmpeg video export |
| `packages/shared` | Shared domain contracts and validation schemas |
| `docs` | Architecture decisions and developer documentation |

## Requirements

- Node.js 22 LTS
- pnpm 10+
- PostgreSQL 16+ (database integration is added in the persistence module)
- FFmpeg and FFprobe on the local machine

## Setup

```bash
corepack enable
pnpm install
cp .env.example .env
pnpm dev
```

The web application runs on port 3000 and the API on port 4000. Renderer usage is documented in `apps/renderer/README.md`.

## Engineering principles

- Keep web, API and renderer responsibilities separate.
- Use strict TypeScript and runtime validation at system boundaries.
- Keep AI and publishing providers behind replaceable adapters.
- Make renders deterministic from versioned, serializable scene manifests.
- Keep media bytes in storage and metadata in the database.
- Require explicit human approval before publishing.
- Never commit secrets or generated media.
- Avoid unnecessary dependencies and paid infrastructure.

## Status

The initial foundation is in place. The complete production workflow is being implemented and verified in independently reviewable modules; see [docs/architecture.md](docs/architecture.md).
