import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadProject } from './pipeline.js';
import { YouTubePublisher } from './publish/youtubePublisher.js';
import { CreatorIntelligencePublisher } from './publish/creatorIntelligencePublisher.js';

const project = await loadProject(process.argv[2] ?? 'content/projects/example.json');
const playlists = process.env.PUBLISH_VIA_CREATOR_INTELLIGENCE === 'true'
  ? await listCreatorIntelligencePlaylists(project.channel.id)
  : await new YouTubePublisher().listPlaylists();

if (playlists.length === 0) {
  console.log('No YouTube playlists found.');
} else {
  console.log('YouTube playlists:');
  playlists.forEach((playlist, index) => console.log(`${index + 1}. ${playlist.title} (${playlist.id})`));
}

if (stdin.isTTY && stdout.isTTY) {
  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    const answer = await prompt.question('\nChoose a playlist number, or press Enter for no playlist: ');
    if (answer.trim()) {
      const index = Number(answer) - 1;
      const playlist = Number.isInteger(index) ? playlists[index] : undefined;
      if (!playlist) throw new Error('Choose a listed playlist number, or leave the selection blank.');
      console.log(`YOUTUBE_PLAYLIST_ID=${playlist.id}`);
    } else {
      console.log('No playlist selected.');
    }
  } finally {
    prompt.close();
  }
}

async function listCreatorIntelligencePlaylists(channelId: string) {
  const workspaceId = process.env.CREATOR_INTELLIGENCE_WORKSPACE_ID;
  if (!workspaceId) throw new Error('CREATOR_INTELLIGENCE_WORKSPACE_ID is required when Creator Intelligence publishing is enabled');
  return new CreatorIntelligencePublisher().listPlaylists(workspaceId, channelId);
}
