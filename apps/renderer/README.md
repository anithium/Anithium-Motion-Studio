# Renderer

The renderer creates deterministic SVG frames, rasterizes them with Sharp and encodes the frame sequence to MP4 using the local FFmpeg binary.

## Requirements

- Node.js 22+
- FFmpeg available on PATH (`ffmpeg -version` should work)

## Sample export

From the repository root:

```bash
pnpm install
pnpm --filter @anithium/renderer render:sample
```

The output is written to `apps/renderer/renders/sample.mp4`. Render output and temporary frames are not committed.

## Design

- One manifest plus one frame number always produces the same SVG.
- Rendering is isolated from API request lifecycles.
- The manifest is independent of the rasterizer and encoder.
- Audio muxing, subtitles, scene-specific visual components and render-job persistence are added in later modules.
