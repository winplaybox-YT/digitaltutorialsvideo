# Digital Tutorials Video

A production pipeline for turning owned or licensed transcripts into code-rendered tutorial videos and reusable courses. The output is deterministic React/Remotion video—not AI-generated footage.

## Product flow

1. Choose **single video** or **course**.
2. For a course, select an existing course or create a new course.
3. Paste one lesson transcript at a time and confirm the transcript is original, licensed, public-domain, or permission-granted.
4. Plan scenes deterministically: hook, concepts/code, recap, and CTA.
5. Generate Kokoro narration, align words with WhisperX (Whisper fallback), render graphics and code with Remotion, and mux with FFmpeg.
6. Run QA, create thumbnail/title/description/tags/keywords, then upload, publish, or schedule to the configured YouTube channel.

## Ecosystem boundaries

This repo owns tutorial projects, course/lesson content, scene plans, channel-specific configuration, and the tutorial workflow. It is designed to consume the private `@winplaybox/video-core` package and the public `winplaybox-YT/video-actions` runner instead of copying shared rendering and publishing code.

Secrets and private transcripts never belong in Git. Use GitHub Secrets for package access, Kokoro/Whisper runtime configuration, YouTube OAuth, and scheduling credentials. The example manifest contains only synthetic text.

## Local quick start

```bash
npm install
npm run check
npm test
npm run ingest -- content/projects/example.json
npm run plan -- content/projects/example.json
```

The first milestone intentionally makes project selection, rights-aware transcript ingestion, and deterministic scene planning executable before adding heavyweight audio/video dependencies. The next production adapters should implement:

- `KokoroNarrator`: transcript -> WAV plus voice metadata.
- `WhisperXAligner`: WAV -> word/segment timestamps and VTT/SRT.
- `TutorialComposition`: scene plan -> Remotion composition using `@winplaybox/video-core` contracts.
- `FfmpegPackager`: render output -> normalized MP4, captions, poster frame and thumbnail inputs.
- `SeoPackager`: transcript/course context -> title, description, tags, keywords and thumbnail brief with validation.
- `YoutubePublisher`: reuse the proven `yt-spectrum-pipeline` upload/schedule flow and target channel `UCkhxw_w_p82dtyc-1alyWMQ` through GitHub Secrets.

## Copyright boundary

The supplied Udemy share pages did not expose public course details during research. A user-provided transcript is not automatically reusable: production rendering must require a positive ownership/licensing/permission confirmation for every lesson.
