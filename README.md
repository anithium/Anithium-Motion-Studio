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

The renderer selects a composition strategy per scene: kinetic typography, animated interface panels, process diagrams, rotating geometric objects and image-first frames. Scene direction can select one of twelve original vector motion assets, six headline-entry styles, four entry transitions, four mask reveals and three deterministic particle fields. A selected visual mask is applied to the main visual rather than the captions, while particle fields stay behind the copy at restrained opacity. Scene settings are stored with the visual brief and produce deterministic SVG frames.

Anime presenter scenes use caption-timed mouth poses (OPEN, WIDE, ROUND, NARROW, CLOSED and REST) and speech-emphasis gestures. When Whisper word-level alignment is configured, caption segments drive the presenter timing; without it, a bounded narration-length estimate is used. This is a lightweight visual lip-sync approximation, not phoneme-level acoustic lip-sync.

Video clips from the media library can be selected as scene backgrounds. The renderer loops or trims each clip to the scene duration, scales and crops it to the project canvas, and layers scene motion graphics above it. Audio supports a continuous project voiceover, a project background-music bed with volume and fade controls, optional per-scene audio, and up to twelve separately timed SFX/ambience layers. Each SFX layer has its own start time, duration, gain, fade-in and fade-out; FFmpeg mixes the tracks into one peak-limited MP4 soundtrack. The timeline preview schedules the music and SFX layers against the same project playhead.

Scene narration is displayed as frame-timed captions in both the live preview and MP4. When local Whisper alignment is configured, word-level timestamps drive caption timing and scene boundaries; otherwise the renderer safely falls back to estimates based on narration length and scene duration.

## Production deployment smoke check

A manual GitHub Actions workflow is available at **Actions → Production smoke check → Run workflow**. Before running it, add these repository secrets:

- `MOTION_STUDIO_WEB_URL` — public frontend origin, e.g. `https://studio.example.com`.
- `MOTION_STUDIO_API_URL` — API base URL ending in `/api/v1`, e.g. `https://api.example.com/api/v1`.
- `MOTION_STUDIO_WORKSPACE_PASSWORD` — the production workspace password.

The smoke workflow checks the frontend response, API liveness, database readiness, the render worker heartbeat, workspace login/session and authenticated project-list access. The API exposes `GET /api/v1/health` for liveness and `GET /api/v1/health/ready` for readiness. Readiness returns HTTP 503 unless PostgreSQL is reachable and the render worker has sent a heartbeat within the last 90 seconds.

The API and render worker must share the same PostgreSQL database. Because media and MP4 files currently use local storage, production API/worker instances must also share a persistent storage volume mounted at the configured media and render directories; ephemeral container filesystems or separate unshared disks will break media lookup and downloads. This workflow verifies an already deployed environment; it does not create the hosting resources or deploy the application.

## Workspace authentication

When `WORKSPACE_PASSWORD` is configured, project, render and asset APIs require a valid workspace session. The API issues a random HttpOnly cookie, stores only an application-keyed session hash in PostgreSQL, expires sessions after `AUTH_SESSION_DAYS`, rate-limits sign-in attempts and checks mutating browser requests against `WEB_ORIGIN`. Production startup refuses to run with a missing workspace password or the development authentication secret. Leave `WORKSPACE_PASSWORD` blank only for loopback development. This is a single shared workspace login, not a multi-user account or project-ownership system.

## Automatic scene visuals

The project media library includes **Auto-create visuals**. The visual planner chooses one of three strategies per scene:

- **Generate** a custom scene illustration with the configured Gemini image model.
- **Discover** an existing image through Openverse with commercial-use compatible licenses (PDM, CC0, CC BY or CC BY-SA).
- **None** when native kinetic typography, diagrams and renderer-generated vector motion are the stronger choice.

Generated and discovered files are downloaded into project media storage and attached only when the scene has no existing image or video. Manual media is never silently replaced. Each acquired asset records its source, license or generation provider/model. Image generation is capped at four images per discovery run; up to twelve scenes are processed per run. When Gemini image generation fails, the flow falls back to licensed discovery.

Gemini image generation uses the existing `GEMINI_API_KEY` credential pool through the Interactions API. Configure `GEMINI_IMAGE_MODEL` (default `gemini-nano-banana-3`) and `GEMINI_IMAGE_TIMEOUT_MS` (default 180 seconds) to tune it. If no Gemini key is configured, scene-derived search terms still allow licensed image discovery. Automatic stock-video acquisition remains a follow-on feature. Separate transparent foreground stickers are supported. Background music and sound-effect generation remain optional Audio Studio actions and are not triggered by Auto-produce, so video production works without a background-music track.

## AI generation request guard

Storyboard generation, scene voiceover, project voiceover and automatic scene-visual creation share a process-local limit of eight requests per ten minutes per client. This blocks accidental repeated submissions before they reach Gemini. The limit is a burst safeguard, not a billing quota: it resets on API restart and is not shared across multiple API instances. Provider-side quotas remain the authoritative spend limit.

## Shared AI provider and quota failover

Storyboard generation and voice synthesis use one provider registry and one Gemini credential pool. There are no separate LLM and TTS keys. Optional additional keys can be supplied as a comma-separated `GEMINI_API_KEYS` list, but automatic quota failover is enabled only when each key is mapped to a distinct Google Cloud project ID in `GEMINI_API_PROJECT_IDS`, using the same order. Keys created inside one Google project share that project's quota; adding more keys to that same project does not create more free quota. The adapter tries the next distinct project after an authorization or quota response (401/403/429). Only use Google projects you own and are allowed to use under the provider's terms. The provider interface allows another provider adapter to be added later without adding task-specific keys, but Gemini is the only active adapter in this build.


## Automatic music and sound effects

Choose **Auto-create music & SFX** in Audio Studio to create an original instrumental soundtrack and scene-timed procedural sound effects without uploading audio. The soundtrack is generated through Google Lyria using Vertex AI; the sound effects are synthesized locally by the ANITHIUM SFX engine. Existing music selections and manually configured audio layers are preserved. Generated files are added to the project media library with provider and licence metadata, and the project version is saved.

To enable Lyria, configure Google Cloud Application Default Credentials and Vertex AI access:

```bash
gcloud auth application-default login
gcloud services enable aiplatform.googleapis.com
```

Set `GOOGLE_CLOUD_PROJECT_ID` (or use credentials containing `project_id`) and confirm that the project has the required Vertex AI permissions, billing and access to the configured `LYRIA_MUSIC_MODEL`. `GEMINI_API_KEY` alone does not authenticate Lyria. When Lyria is unavailable, automatic sound effects can still be generated; the existing music track is never replaced. The music call is optional and failures are reported in the Audio Studio result.

## AI script and storyboard generation

Configure `AI_PROVIDER=gemini` and `GEMINI_API_KEY` in `apps/api/.env` to enable the shared AI provider adapter. The same Gemini credential pool serves both storyboard generation and speech generation; there is no separate key for TTS. The adapter uses Gemini's Interactions API with JSON-schema output and defaults to `gemini-3.5-flash-lite`; override `GEMINI_MODEL` when needed. The default is the low-latency, cost-effective Flash-Lite model; check your account's current Gemini API tier and data-use terms before production use. The key remains server-side. The generator creates an editable, unsaved draft with a hook, complete narration script and 3–12 scene cards. Scene lengths are normalized to the requested 15–90 second runtime. Review and edit the draft, then append it to the timeline or explicitly replace the existing scenes. Applying the draft saves it through the normal versioned project update path. No AI output is saved automatically.

## Hinglish voiceovers and browser playback

The voiceover editor defaults to Google's `Iapetus` prebuilt voice (described by Google as clear and male) and offers other male voice presets. Gemini automatically detects supported languages from the text. For Hinglish, write the Hindi parts in Roman script and keep technical terms in English; the selected voice follows the script, while the delivery style controls pacing and expression. The editor does not translate English text into Hinglish automatically.

Generated audio preview and downloads support HTTP byte ranges (`206 Partial Content`) so browsers can load WAV metadata and seek through the file without downloading the entire asset first.

## Speech synchronization and typography consistency

All visual compositions use one shared primary-headline scale. The storyboard prompt explicitly requires the key point to stay in `headline`, with `body` reserved for secondary support. Parallel numbered points keep the same headline structure and visual type so one point cannot accidentally become a small supporting line.

Gemini TTS returns audio without word-level alignment timestamps. To avoid another paid transcription API call, the render worker supports optional local `whisper.cpp` alignment. It transcribes the generated WAV on the local machine, matches timed words back to the original scene narration, places caption segments at their actual speech times, and adjusts scene boundaries to the spoken content. If the local aligner is not configured or fails, rendering continues with word-count-based estimated scene timing and the existing estimated captions.

To enable offline alignment on Ubuntu, run:

```bash
bash scripts/setup-whisper-aligner.sh
```

Then add the printed `WHISPER_CPP_PATH`, `WHISPER_MODEL_PATH` and `WHISPER_THREADS` values to `apps/api/.env`, and restart the render worker. The multilingual Whisper model is downloaded and run locally; no additional API key or paid token usage is needed. The first aligned render takes longer because speech recognition runs on your machine.

## Visual templates and scene art direction

Every project can select one of ten genuinely different visual templates: Noir Editorial, Neon Cyber, Paper Cut, Data Lab, Terminal Green, Cinema Still, Pop Brutalist, Orbital 3D, Magazine Collage and Minimal Mono. The selected template is persisted on the project, validated in shared contracts and copied into each render manifest, so the same art direction is used by SVG previews and exported MP4s.

Templates change more than the palette: each has its own background treatment, typography, graphic motifs, caption-panel treatment and default scene-transition language. New projects can choose a template during creation; existing projects can switch it from the project editor. Changing the template does not rewrite the narration or discard media.

Storyboard creation adds varied scene-level vector presets, title entrance styles, transition types, mask reveals and particle treatments. Diagram scenes can render illustrative bar, signal-wave and metric-ring compositions. Illustrative chart shapes are labelled as non-statistical and must not be presented as factual numbers unless the source script supplies those values. Topic-aware vector icons are generated for typography-led scenes.

Narration captions render as a larger animated lower-third, with word-by-word reveals and emphasis styling that follows the selected template. Main headlines and spoken captions use separate visual zones so the script remains readable on a phone.

When **Auto-create visuals** or **Auto-produce MP4** runs, unassigned image/video uploads in the project media library are matched to scenes using filename/topic word overlap and reused before new AI/stock visual acquisition. A new user upload can replace a background that the automatic visual engine previously attached; an explicitly user-selected background and assigned foreground visual layers are preserved. To place a particular image on a particular scene, use that scene's **Background image** selector. Images remaining only in the media library are not silently forced into unrelated scenes.

## One-input production workflow

The AI production assistant supports two inputs: a topic, or a finished script (up to 6,000 characters). Topic mode generates a script and editable storyboard. Script mode treats the supplied script as the source of truth and divides it into scenes while preserving its meaning, claims and sequence. Review and adjust the draft before production.

Select **Auto-produce MP4** to save the scene plan, synthesize all saved scene narration in one Gemini TTS request, store one project-level WAV, and enqueue the MP4 render. The renderer uses the master voiceover continuously and scales scene frame durations to match its actual duration (subject to the three-minute render limit). This avoids a separate TTS request for every scene. A project voiceover panel can regenerate and preview the master track. Uploaded media is optional for typography, interface and diagram-driven videos; specific real-world footage still needs suitable media assets.

## AI voiceover generation

Set `GEMINI_API_KEY` in `apps/api/.env`. Scene voiceover generation uses the Gemini Interactions API with the `GEMINI_TTS_MODEL` setting, defaulting to `gemini-3.8-flash-lite-tts`. The same server-side key used for storyboard generation is reused; no second key is required. Open an existing scene, add narration, choose a voice and delivery style, and select **Generate voiceover**. The generated WAV is stored in the project media library, attached as the scene's audio track, and saved with the narration in a new immutable project version. Regenerating replaces the previous audio assignment; the older media asset remains in the library.

The API expects Gemini's unary Interactions response as a complete WAV file, validates its RIFF/WAVE signature and records a SHA-256 checksum before attaching it. A browser audio preview is available immediately. The existing FFmpeg render worker includes the generated speech in the final MP4. Check current model availability, account quota and data-use terms in Google AI Studio before production use.

## Media asset library

Each project has a media library. Use **Upload asset** in a project to add:

- Images: JPEG, PNG, WebP and GIF (up to 25 MB each)
- Video: MP4 and WebM (up to 100 MB each)
- Audio: MP3, WAV, AAC and M4A (up to 50 MB each)
- Fonts: WOFF, WOFF2, TTF and OTF (up to 10 MB each)

The API checks the declared media type and file signature, generates a storage key instead of trusting the uploaded filename, calculates a SHA-256 checksum and stores the metadata in PostgreSQL. The original filename is retained only for display. The current storage adapter uses the local filesystem; object storage can be added behind this boundary later.

Media files are stored under `MEDIA_LOCAL_DIRECTORY` and temporary upload files under `MEDIA_UPLOAD_TEMP_DIRECTORY`. Both default to ignored local `storage/` directories. Asset records are soft-deleted and the corresponding local file is removed.

Project asset endpoints:

- `GET /api/v1/projects/:projectId/assets` — list project assets.
- `POST /api/v1/projects/:projectId/assets` — upload one multipart file using the field name `file`.
- `GET /api/v1/assets/:assetId/content` — serve validated media content inline.
- `GET /api/v1/assets/:assetId/download` — download an asset.
- `DELETE /api/v1/assets/:assetId` — soft-delete metadata and remove the local file.

The project scene editor can select one uploaded image or video clip as a scene background and one uploaded audio clip as the scene's voiceover/audio track. The selected asset IDs are stored in the scene-to-asset relation and included in immutable project versions. Render jobs copy the asset storage keys and MIME types into their manifests; the worker loads and re-validates each file. The renderer crops video backgrounds to the project canvas, overlays the scene graphics, trims scene audio to the scene duration, pads shorter audio with silence, and exports a synchronized MP4. Original audio embedded in background video is not mixed yet; soundtrack mixing remains a subsequent extension.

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

Project changes create immutable project-version snapshots. Updates accept an optional `expectedVersion`; stale editor updates return a conflict instead of silently overwriting newer work.

## API — rendering

- `POST /api/v1/projects/:projectId/render-jobs` — build a versioned render manifest from the saved scenes and queue a render.
- `GET /api/v1/projects/:projectId/render-jobs` — list recent render jobs for a project.
- `GET /api/v1/render-jobs/:renderJobId` — inspect render status, progress and failure details.
- `GET /api/v1/render-jobs/:renderJobId/download` — download a completed MP4.
- `GET /api/v1/render-jobs/:renderJobId/preview` — stream a completed MP4 inline for browser playback and seeking.

The API creates and reports jobs; a separate worker processes them.

## Sample video export

```bash
pnpm build:packages
pnpm --filter @anithium/renderer render:sample
```

## Engineering principles

- Keep web, API and renderer responsibilities separate.
- Use strict TypeScript and runtime validation at system boundaries.
- Keep AI and publishing providers behind replaceable adapters.
- Make renders deterministic from versioned, serializable scene manifests.
- Keep media bytes in local/object storage and metadata in PostgreSQL.
- Require explicit human approval before publishing.
- Never commit secrets or generated media.
- Avoid unnecessary dependencies and paid infrastructure.

## Current implementation

- Foundation monorepo and responsive dashboard.
- Project library, metadata editor and scene add/edit/delete/reorder controls.
- PostgreSQL schema for projects, ordered scenes, versions, media assets and render jobs.
- Project CRUD API with pagination, search, status filtering, archiving and scene replacement.
- Immutable project snapshots and optimistic version checks for edits.
- Project-level media upload/library with file-signature checks, SHA-256 checksums, local storage, download and deletion.
- Automatic instrumental soundtrack generation through Google Lyria plus scene-timed procedural SFX, preserving existing user audio.
- Scene-to-image/video/audio assignments with database-backed relationships and version snapshots.
- Automatic on-screen captions generated from scene narration, with optional local Whisper word-level timing, estimated fallback and SVG/MP4 parity.
- Gemini TTS scene voiceover generation with voice and delivery presets, validated WAV storage, scene attachment and versioned narration updates.
- Image-, video- and audio-backed scene rendering with worker-side path/signature validation, per-render memory limits and deterministic clip timing.
- PostgreSQL render queue and separate worker with progress, completion/failure state and local MP4 downloads.
- Project Audio Studio with looping background music, voiceover mixing, up to twelve timed SFX/ambience layers, independent gain/fades and timeline preview.
- Scene-specific mask reveals, deterministic particle fields, kinetic headline animation modes and entry transitions.
- Optional anime presenter with caption-timed mouth poses and emphasis gestures.
- Manual production smoke workflow covering frontend/API availability, PostgreSQL readiness, render worker heartbeat and authenticated project API access.
- Scene timeline with per-scene live frame preview, play/pause and frame scrubbing using the same SVG frame renderer as MP4 export.
- Inline completed-MP4 playback with browser seeking plus a separate download action.
- Deterministic SVG-to-MP4 renderer with kinetic typography, animated interface, diagram, object-animation and image-first scene strategies.
- Single-password workspace sign-in with database-backed HttpOnly sessions and protected API routes.
- Shared process-local limit of eight AI storyboard/voice requests per ten minutes to guard against accidental repeat submissions.
- GitHub Actions CI for Prisma generation/schema validation, PostgreSQL integration tests, type-checking, builds and sample MP4 export.

## Security note

The API binds to loopback by default. Production deployments require the workspace password and a unique auth secret; project, render and asset routes use database-backed HttpOnly sessions, login rate limiting and frontend-origin checks. This is a single shared workspace login, not per-user ownership. Local upload validation does not replace malware scanning or a production object-storage security policy.
