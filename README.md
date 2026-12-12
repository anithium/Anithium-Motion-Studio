# Anithium Motion Studio

An internal, web-based production studio for creating distinctive, motion-led short-form videos for Anithium.

## Product direction

This is a scene-driven video production studio, not a fixed template with only the voiceover changed. It is designed to combine kinetic typography, animated interfaces, diagrams, reusable object motion and topic-specific media assets into editable scenes.

## Architecture

| Workspace | Responsibility |
| --- | --- |
| `apps/web` | Next.js dashboard, project workflows, scene editor, media library, preview and approval UI |
| `apps/api` | Express API, PostgreSQL persistence, project lifecycle, asset storage and render-job orchestration |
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

The API uses the hosting platform's `PORT` value when `API_PORT` is not explicitly configured. It intentionally keeps `API_HOST=127.0.0.1` as the default. For a container deployment, set `API_HOST=0.0.0.0` only after configuring workspace authentication and the allowed frontend origin.

For production, configure a unique `AUTH_SECRET` (at least 32 characters), a `WORKSPACE_PASSWORD` (at least 12 characters), `WEB_ORIGIN`, and `API_HOST=0.0.0.0`. If the frontend and API are on different sites, set `AUTH_COOKIE_SAME_SITE=none` and serve both over HTTPS. The workspace currently uses one shared operator password; it does not yet provide separate user accounts or per-user project ownership.

## Run the render worker

Start a second terminal in the repository root and run:

```bash
pnpm worker:render
```

The worker claims queued render jobs from PostgreSQL, renders them outside the API request lifecycle, updates job progress and stores MP4 files under `storage/renders`. Each attempt has a separate lease ID and output path. A 30-second heartbeat keeps the lease alive; an abandoned render is reclaimed after five minutes, with at most three attempts. Once the retry limit is exhausted, the job is marked failed with `WORKER_LEASE_EXPIRED` instead of remaining stuck forever. The lease token prevents a previous worker process from marking a newer attempt complete or failed, and attempt-specific output paths prevent concurrent attempts from overwriting each other. Keep this process running while you use the Render video action in a project.

The renderer now selects a composition strategy per scene: kinetic typography, animated interface panels, four-stage process diagrams, rotating geometric objects and image-first frames. Interface rows, diagram progress and object rotation are driven by the frame index, so the output is a deterministic animation. Video clips from the media library can be selected as scene backgrounds. The renderer loops or trims each clip to the scene duration, scales and crops it to the project canvas, and layers the scene motion graphics above it. An optional audio asset can also be assigned to each scene; the renderer trims it to that scene's duration, pads shorter clips with silence, and combines the scene audio in sequence. Scene narration is carried into the render manifest and displayed as frame-timed captions in both the live preview and MP4. Caption timing can use local Whisper speech alignment when installed; otherwise the renderer falls back to estimated word timing. Gemini-generated scene voiceovers are attached as WAV audio tracks and included in the MP4 export. Audio embedded in background video is not mixed; soundtrack mixing remains a future extension.

## Workspace authentication

When `WORKSPACE_PASSWORD` is configured, project, render and asset APIs require a valid workspace session. The API issues a random HttpOnly cookie, stores only an application-keyed session hash in PostgreSQL, expires sessions after `AUTH_SESSION_DAYS`, rate-limits sign-in attempts and checks mutating browser requests against `WEB_ORIGIN`. Production startup refuses to run with a missing workspace password or the development authentication secret. Leave `WORKSPACE_PASSWORD` blank only for loopback development.

## Shared AI provider and quota failover

Storyboard generation and voice synthesis use one provider registry and one Gemini credential pool. There are no separate LLM and TTS keys. Optional additional keys can be supplied as a comma-separated `GEMINI_API_KEYS` list, but automatic quota failover is enabled only when each key is mapped to a distinct Google Cloud project ID in `GEMINI_API_PROJECT_IDS`, using the same order. Keys created inside one Google project share that project's quota; adding more keys to that same project does not create more free quota. The adapter tries the next distinct project after an authorization or quota response (401/403/429). Only use Google projects you own and are allowed to use under the provider's terms. The provider interface allows another provider adapter to be added later without adding task-specific keys, but Gemini is the only active adapter in this build.

## AI script and storyboard generation

Configure `AI_PROVIDER=gemini` and `GEMINI_API_KEY` in `apps/api/.env` to enable the shared AI provider adapter. The same Gemini credential pool serves both storyboard generation and speech generation; there is no separate key for TTS. The adapter uses Gemini's Interactions API with JSON-schema output and defaults to `gemini-3.5-flash-lite`; override `GEMINI_MODEL` when needed. Review and edit the generated draft before applying it to a project. No AI output is saved automatically.

## Hinglish voiceovers and browser playback

The voiceover editor defaults to Google's prebuilt voices and supports a selected delivery style. For Hinglish, write Hindi parts in Roman script and keep technical terms in English; the editor does not translate English text into Hinglish automatically.

Generated audio preview and downloads support HTTP byte ranges (`206 Partial Content`) so browsers can load WAV metadata and seek through the file without downloading the entire asset first.

## Speech synchronization and typography consistency

All visual compositions use one shared primary-headline scale. The storyboard prompt explicitly requires the key point to stay in `headline`, with `body` reserved for secondary support. Parallel numbered points keep the same headline structure and visual type.

Gemini TTS returns audio without word-level alignment timestamps. Optional local `whisper.cpp` alignment transcribes the generated WAV, matches timed words back to scene narration and places caption segments at their actual speech times. If the local aligner is not configured or fails, rendering continues with estimated scene timing.

To enable offline alignment on Ubuntu, run:

```bash
bash scripts/setup-whisper-aligner.sh
```

Then add the printed `WHISPER_CPP_PATH`, `WHISPER_MODEL_PATH` and `WHISPER_THREADS` values to `apps/api/.env`, and restart the render worker. The multilingual Whisper model runs locally; no additional transcription API key or paid token usage is required.

## One-input production workflow

The AI production assistant supports two inputs: a topic, or a finished script. Topic mode generates a script and editable storyboard. Script mode treats the supplied script as the source of truth and divides it into scenes while preserving its meaning, claims and sequence. Review and edit the draft before production.

Select **Auto-produce MP4** to save the scene plan, synthesize all saved scene narration in one Gemini TTS request, store one project-level WAV, and enqueue the MP4 render. The renderer uses the master voiceover continuously and scales scene frame durations to match its actual duration, subject to the three-minute render limit. This avoids a separate TTS request for every scene.

## Media asset library

Each project has a media library for images, videos, audio and fonts. The API validates media signatures, generates storage keys, calculates SHA-256 checksums and stores metadata in PostgreSQL. Current media bytes use local filesystem storage; object storage remains a deployment task.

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

## Engineering principles

- Keep web, API and renderer responsibilities separate.
- Use strict TypeScript and runtime validation at system boundaries.
- Keep AI and publishing providers behind replaceable adapters.
- Make renders deterministic from versioned, serializable scene manifests.
- Keep media bytes in local/object storage and metadata in PostgreSQL.
- Require explicit human approval before publishing.
- Never commit secrets or generated media.
- Avoid unnecessary dependencies and paid infrastructure.
