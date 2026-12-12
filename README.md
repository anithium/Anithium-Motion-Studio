# Anithium Motion Studio

An internal, web-based production studio for creating distinctive, motion-led short-form videos for Anithium.

## Product direction

This is a scene-driven video production studio, not a fixed template with only the voiceover changed. It is designed to combine kinetic typography, animated interfaces, diagrams, reusable object motion and topic-specific media assets into editable scenes.

## Architecture

| Workspace | Responsibility |
| --- | --- |
| `apps/web` | Next.js dashboard, project workflows, editor, preview and approval UI |
| `apps/api` | Express API, PostgreSQL persistence, project lifecycle and job orchestration |
| `apps/renderer` | Deterministic SVG frame generation and FFmpeg video export |
| `packages/shared` | Shared domain contracts and runtime validation schemas |
| `docs` | Architecture decisions and developer documentation |

## Requirements

- Node.js 22 LTS
- pnpm 10+
- Docker and Docker Compose
- FFmpeg and FFprobe (required for video export)

## Local setup

```bash
corepack enable
pnpm install
cp .env.example apps/api/.env
docker compose up -d postgres
pnpm db:generate
pnpm db:migrate:dev
pnpm dev
```

Open `http://localhost:3000` for the dashboard. The API listens on `http://localhost:4000`.

## Database commands

Run these from the repository root:

```bash
pnpm db:generate
pnpm db:validate
pnpm db:migrate:dev
pnpm db:migrate:deploy
pnpm db:studio
```

The local PostgreSQL service uses port `5440` to avoid colliding with an existing PostgreSQL installation. Its development credentials are only for local use.

## API — projects

- `GET /api/v1/projects` — paginated project list; supports `page`, `pageSize`, `q` and `status`.
- `POST /api/v1/projects` — create a project and its initial scenes.
- `GET /api/v1/projects/:projectId` — fetch a project, ordered scenes and recent version numbers.
- `PATCH /api/v1/projects/:projectId` — update project details or replace its ordered scene list.
- `POST /api/v1/projects/:projectId/archive` — archive a project without deleting its history.

Project changes create immutable project-version snapshots. Request bodies and query strings are validated with the shared Zod contracts.

## Sample video export

```bash
pnpm --filter @anithium/renderer render:sample
```

## Engineering principles

- Keep web, API and renderer responsibilities separate.
- Use strict TypeScript and runtime validation at system boundaries.
- Keep AI and publishing providers behind replaceable adapters.
- Make renders deterministic from versioned, serializable scene manifests.
- Keep media bytes in storage and metadata in PostgreSQL.
- Require explicit human approval before publishing.
- Never commit secrets or generated media.
- Avoid unnecessary dependencies and paid infrastructure.

## Current implementation

- Foundation monorepo and responsive dashboard.
- Express API with structured error handling.
- PostgreSQL schema for projects, ordered scenes, versions, media assets and render jobs.
- Project CRUD API with pagination, search, status filtering, archiving and scene replacement.
- Immutable project snapshots on project creation and updates.
- Deterministic SVG-to-MP4 renderer.
- GitHub Actions CI for Prisma generation/schema validation, tests, type-checking, builds and sample MP4 export.

## Security note

The API binds to loopback by default and is intended for local development at this stage. Authentication and authorization must be implemented before exposing the API beyond the trusted development environment.
