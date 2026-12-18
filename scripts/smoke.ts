// Renders content/samples/express-api.txt with silent narration and saves one frame per scene (mid-scene).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { produceTutorial } from '../src/produce.js';

const out = resolve('output/smoke');
const result = await produceTutorial({ title: 'Build your first Express API', transcript: readFileSync('content/samples/express-api.txt', 'utf8'), outDir: out, narrator: 'silent', playlistTitle: 'Node.js for beginners', onProgress: (p, pct, d) => console.log(`${p} ${pct}% ${d ?? ''}`) });
const timings = JSON.parse(readFileSync(resolve(out, 'narration.wav.timings.json'), 'utf8')) as { segments: { id: string; start: number; end: number }[] };
mkdirSync(resolve(out, 'frames'), { recursive: true });
for (const seg of timings.segments) {
  const at = (seg.start + (seg.end - seg.start) * 0.75).toFixed(2);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-ss', at, '-i', result.files.video, '-frames:v', '1', resolve(out, 'frames', `${seg.id}.png`)]);
}
const probe = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', result.files.video]).toString();
console.log(probe);
console.log(JSON.stringify({ seconds: result.seconds, chapters: result.chapters, scenes: result.script.scenes.map(s => s.kind) }, null, 2));
