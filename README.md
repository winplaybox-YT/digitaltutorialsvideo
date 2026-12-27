# Digital Tutorials Video

Paste a lesson transcript, get a detailed explainer video: every point the speaker makes is shown on screen, and code is typed out with syntax highlighting and line-by-line focus. Output is deterministic React/Remotion video (no AI footage), narrated with Kokoro.

## How it runs in production (creator.winplaybox.in)

1. Super admin → **Digital Tutorials** (Creator Intelligence, admin 2FA): pick the channel and one of its YouTube playlists, paste the transcript (timestamps optional, ``` code blocks welcome), confirm the rights, press **Render**.
2. Creator queues the request and starts `.github/workflows/studio.yml` here (or `studio-queue.yml` picks it up within the hour).
3. The run logs in to Creator with its **GitHub OIDC token** (no secrets in this repo), fetches the transcript, asks Creator's AI keys for the scene plan (optional; falls back to the deterministic planner), narrates, renders, and sends the MP4, thumbnail, captions and metadata back.
4. Creator shows the preview. **Review first** is the default: nothing goes to YouTube until the admin presses **Approve & upload**. Creator then uploads with the channel's stored OAuth token (tokens never leave Creator), sets the thumbnail, uploads captions and adds the video to the chosen playlist.

## What the video shows

`src/planner.ts` (deterministic) and `src/enrich.ts` (AI, validated) turn the transcript into a `TutorialScript` (`src/script.ts`) of scenes, each with its exact narration and a visual:

| Scene | Used when the speaker… | On screen |
| --- | --- | --- |
| `code` | writes or explains code (``` blocks, or code the AI reconstructs from the explanation) | editor window, typed with syntax highlighting, focus band + notes moving to the lines being discussed, optional output |
| `terminal` | runs commands (`npm install …`, `git commit …`) | terminal, typed commands + output |
| `steps` | gives an ordered procedure (first / then / finally) | numbered checklist that advances with the voice |
| `diagram` | describes a flow (A -> B -> C) | boxes and animated arrows |
| `comparison` | contrasts two things (X vs Y) | two columns |
| `definition` | explains a term (X is …) | term, meaning, example |
| `concept` | anything else | heading, bullets revealed sentence by sentence, key-term chips |
| `title` / `recap` / `cta` | intro, takeaways, subscribe + next lesson | |

Narration is synthesised scene by scene (`scripts/kokoro_tts.py --segments-json`), so each scene lasts exactly as long as its narration and captions are word-highlighted without forced alignment. Chapters (0:00 …) go into the description; the thumbnail is rendered from the lesson title.

## Commands

```bash
npm install
npm run check && npm test
npm run tutorial -- content/samples/express-api.txt --plan-only   # auto-title + scene plan; --title="..." is only an optional seed
npm run smoke                       # full render with silent narration (needs Chrome + FFmpeg)
# real narration:
pip install -r requirements-media.txt   # + Kokoro model files, see studio.yml
KOKORO_MODEL_PATH=... KOKORO_VOICES_PATH=... npm run tutorial -- my-transcript.txt
```

## Product flow

1. Prepare a single lesson or a course manifest; a course is a production grouping, not a YouTube playlist.
2. Paste one lesson transcript at a time and confirm the transcript is original, licensed, public-domain, or permission-granted.
3. Plan scenes deterministically: hook, concepts/code, recap, and CTA.
4. Generate Kokoro narration, align words with WhisperX (Whisper fallback), render graphics and code with Remotion, and mux with FFmpeg.
5. Run QA and create the publishing metadata. The transcript produces the final title automatically (a supplied title is only a seed); metadata includes title, description, keywords, exactly three hashtags, YouTube tags, chapters, and deterministic internal `seoScore` / `keywordScore` checks. When uploading, optionally select an existing YouTube playlist; leaving it blank does not add the video to a selected playlist.

## Production pipeline

The implemented adapters are:

- `src/audio/kokoroNarrator.ts` + `scripts/kokoro_tts.py`: Kokoro ONNX text-to-WAV narration.
- `src/audio/whisperxAligner.ts` + `scripts/whisperx_align.py`: WhisperX word-level alignment with Whisper segment fallback and WebVTT output.
- `src/remotion/TutorialComposition.tsx`: code/tutorial scene composition with timed captions.
- `src/remotion/renderTutorial.ts`: headless Remotion bundling and H.264 rendering.
- `src/media/ffmpegPackager.ts`: final MP4 muxing, AAC audio normalization and poster-frame extraction.
- `src/publish/youtubePublisher.ts`: OAuth upload, title-based idempotency, thumbnail upload, future `publishAt` scheduling, and explicit `containsSyntheticMedia: false` because these deterministic motion graphics are not realistic altered/synthetic media.
- `src/youtubePlaylists.ts`: lists the connected channel's YouTube playlists and provides an optional terminal selector.
- `src/pipeline.ts`: sequential lesson production and complete-course publishing.

Remotion uses `REMOTION_BROWSER_EXECUTABLE` when set, otherwise `/usr/bin/chromium` when available; this avoids depending on a first-run architecture-specific browser download on CI runners.

## Local quick start

```bash
npm install
npm run check
npm test
npm run ingest -- content/projects/example.json
npm run plan -- content/projects/example.json
```

For the media worker:

```bash
sudo apt-get install ffmpeg
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements-media.txt
export KOKORO_MODEL_PATH=/models/kokoro-v1.0.onnx
export KOKORO_VOICES_PATH=/models/voices.bin
npm run produce -- lesson content/projects/example.json --lesson=lesson-001
```

Produce and schedule every course lesson sequentially:

```bash
npm run produce -- course content/projects/example.json --schedule=2027-01-01T12:00:00.000Z
npm run produce -- course content/projects/example.json --upload --schedule=2027-01-01T12:00:00.000Z
```

`--upload` is deliberately opt-in. Without it, the pipeline produces local MP4, poster, captions and a manifest for review. With it, each lesson uploads sequentially and uses the lesson order plus the configured interval to calculate future schedule slots.

## YouTube configuration

Use GitHub Secrets or a local `.env` file; never commit tokens or transcripts. Required OAuth values are:

- `YT_TOKEN_JSON`: Google OAuth authorized-user JSON containing `refresh_token`, `client_id`, and `client_secret`, or combine a refresh-token JSON with `YT_CLIENT_SECRET_JSON`.
- `YT_CLIENT_SECRET_JSON`: optional Google OAuth client JSON when the token does not include client credentials.
- `YT_TOKEN_DIGITAL_TUTORIALS`: the GitHub Actions secret name used by the manual production workflow for the configured channel `UCkhxw_w_p82dtyc-1alyWMQ`.

### First-time YouTube authorization

GitHub secret values are write-only; they cannot be recovered or printed later. For first-time setup, download the OAuth Desktop client JSON from Google Cloud Console and save it locally as `client_secret.json` (never commit it). Then run this from the repository root on a computer where you can open a browser:

```bash
npm run youtube:auth -- --set-github-secret
```

The script opens/prints a Google consent URL, listens on `127.0.0.1:53682`, verifies that the authorized channel is `UCkhxw_w_p82dtyc-1alyWMQ`, saves a `600`-permission token file under `.secrets/`, and sets `YT_TOKEN_DIGITAL_TUTORIALS` through the GitHub CLI. Set the client JSON separately without displaying it:

```bash
gh secret set YT_CLIENT_SECRET_JSON --repo winplaybox-YT/digitaltutorialsvideo < client_secret.json
```

Use `--print-token` only if you intentionally need to inspect the sensitive token in the terminal. Prefer the file/secret flow above.

The GitHub Actions workflow `.github/workflows/produce-course.yml` supports `workflow_dispatch`, course manifest selection, review-only rendering, and opt-in upload/scheduling. It installs FFmpeg and the Python media adapters, then stores `output/` as an artifact.

List and optionally select a playlist locally with `npm run youtube:playlists -- [project.json]`. In GitHub Actions, set the optional `playlist_id` input to the ID shown by that command; leave it blank to avoid explicitly adding the upload to any playlist. GitHub Actions workflow inputs cannot dynamically populate a dropdown from the YouTube API, so the playlist list is fetched by the command and the workflow input accepts the selected ID.

### Creator Intelligence connection boundary

The Creator Intelligence workspace currently shows **Digital Tutorials** as connected with channel ID `UCkhxw_w_p82dtyc-1alyWMQ`. Its backend stores the access and refresh tokens encrypted at rest. The connections API returns channel metadata and status, not token material, and there is no supported token-export endpoint. GitHub Secrets are also write-only, so an existing secret cannot be recovered through the CLI or API.

Creator Intelligence does contain a YouTube publishing worker. Its queue accepts metadata and a `video_path`, then the worker refreshes the stored channel credential and uploads from a server-local path under `YOUTUBE_UPLOAD_ROOT`. The current public queue does not accept a GitHub Actions MP4 upload or provide a server-to-server publishing credential for this repository. Do not attempt to decrypt or copy the Creator Intelligence database token into this project.

There are two supported production choices. The existing fallback uses a separate Google OAuth Desktop flow and stores the resulting authorized-user token in `YT_TOKEN_DIGITAL_TUTORIALS`. The Creator Intelligence bridge is implemented in the companion API, but its updated API and worker must be deployed before GitHub Actions can use it. It accepts an authenticated artifact upload, creates a workspace queue item, and lets the worker publish with the already-connected channel. It never returns the refresh token to GitHub Actions.

The bridge client is now available in `src/publish/creatorIntelligencePublisher.ts`. Set `PUBLISH_VIA_CREATOR_INTELLIGENCE=true` to use it. The runtime then requires `CREATOR_INTELLIGENCE_URL`, `CREATOR_INTELLIGENCE_ACCESS_TOKEN`, `CREATOR_INTELLIGENCE_ADMIN_TOKEN`, and `CREATOR_INTELLIGENCE_WORKSPACE_ID`. The access token authenticates the user; the short-lived admin token is the existing Creator Intelligence 2FA session token. The client uploads the MP4 and poster to `/v1/admin/youtube/publish`; Creator Intelligence queues the job and its worker uses the encrypted Digital Tutorials OAuth connection. The bridge returns a queue ID and never receives or prints a YouTube refresh token.

## Ecosystem boundaries

This repo owns tutorial projects, course/lesson content, scene plans, channel-specific configuration, and the tutorial workflow. It is designed to consume the private `@winplaybox/video-core` package and the public `winplaybox-YT/video-actions` runner instead of copying shared rendering and publishing code.

Secrets and private transcripts never belong in Git. The example manifest contains only synthetic text.

## Validation status

The repository passes strict TypeScript checks, unit tests, Python syntax checks, and FFmpeg availability checks. An offline end-to-end smoke render produced a 24-second 1920×1080 H.264/AAC MP4 and a JPEG poster frame; it used synthetic sine-wave audio rather than Kokoro and therefore does not replace a real model-backed production run.

## Copyright boundary

The supplied Udemy share pages did not expose public course details during research. A user-provided transcript is not automatically reusable: production rendering must require a positive ownership/licensing/permission confirmation for every lesson.
