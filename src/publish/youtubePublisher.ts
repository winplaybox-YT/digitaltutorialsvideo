import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { google, type youtube_v3 } from 'googleapis';
import { fitTags } from '../metadata.js';

export interface YouTubeMetadata { title: string; description: string; tags: string[]; categoryId?: string; language?: string; }
export interface YouTubePlaylist { id: string; title: string; }
export interface YouTubePublishInput { videoPath: string; thumbnailPath?: string; metadata: YouTubeMetadata; publishAt?: string; privacy?: 'public' | 'unlisted' | 'private'; playlistId?: string; tokenJson?: string; clientSecretJson?: string; /** Stable course/lesson identity used to prevent duplicate uploads without confusing two lessons that share a generated title. */ idempotencyKey?: string; /** Pre-automation lesson title, used only to recognise videos uploaded before stable key tags existed. */ legacyTitle?: string; }
export interface YouTubePublishResult { videoId: string; url: string; reused: boolean; privacyStatus?: string; publishAt?: string; playlistId?: string; }

export class YouTubePublisher {
  private readonly yt: youtube_v3.Youtube;
  constructor(tokenJson = process.env.YT_TOKEN_JSON, clientSecretJson = process.env.YT_CLIENT_SECRET_JSON) { this.yt = google.youtube({ version: 'v3', auth: auth(tokenJson, clientSecretJson) }); }
  async listPlaylists(): Promise<YouTubePlaylist[]> {
    const playlists: YouTubePlaylist[] = [];
    let pageToken: string | undefined;
    do {
      const response = await this.yt.playlists.list({ part: ['snippet'], mine: true, maxResults: 50, ...(pageToken ? { pageToken } : {}) });
      for (const item of response.data.items ?? []) {
        if (item.id && item.snippet?.title) playlists.push({ id: item.id, title: item.snippet.title });
      }
      pageToken = response.data.nextPageToken ?? undefined;
    } while (pageToken);
    return playlists;
  }
  async publish(input: YouTubePublishInput): Promise<YouTubePublishResult> {
    const channel = await this.yt.channels.list({ part: ['contentDetails'], mine: true });
    const uploads = channel.data.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    const keyTag = input.idempotencyKey ? idempotencyTag(input.idempotencyKey) : undefined;
    if (uploads) {
      const recent = await this.yt.playlistItems.list({ part: ['snippet'], playlistId: uploads, maxResults: 50 });
      const items = recent.data.items ?? [];
      let duplicateId: string | undefined;
      if (keyTag) {
        const ids = items.map(item => item.snippet?.resourceId?.videoId).filter((id): id is string => !!id);
        const details = ids.length ? await this.yt.videos.list({ part: ['snippet'], id: ids }) : { data: { items: [] } };
        duplicateId = details.data.items?.find(item => item.id && item.snippet?.tags?.includes(keyTag))?.id ?? undefined;
        if (!duplicateId && input.legacyTitle) duplicateId = items.find(item => item.snippet?.title === input.legacyTitle!.slice(0, 100))?.snippet?.resourceId?.videoId ?? undefined;
      } else {
        duplicateId = items.find(item => item.snippet?.title === input.metadata.title.slice(0, 100))?.snippet?.resourceId?.videoId ?? undefined;
      }
      if (duplicateId) {
        if (input.playlistId) await this.ensureInPlaylist(duplicateId, input.playlistId);
        return { ...await this.status(duplicateId, true), ...(input.playlistId ? { playlistId: input.playlistId } : {}) };
      }
    }
    const scheduled = input.publishAt && Date.parse(input.publishAt) > Date.now() + 10 * 60_000;
    // Deterministic motion graphics plus synthetic narration are not realistic altered/synthetic media under
    // YouTube's A/S disclosure policy, so the declaration is explicitly false rather than omitted.
    const status: youtube_v3.Schema$VideoStatus & { containsSyntheticMedia?: boolean } = scheduled ? { privacyStatus: 'private', publishAt: new Date(input.publishAt!).toISOString(), containsSyntheticMedia: false } : { privacyStatus: input.privacy ?? 'public', containsSyntheticMedia: false };
    const uploaded = await this.yt.videos.insert({ part: ['snippet', 'status'], requestBody: { snippet: { title: input.metadata.title.slice(0, 100), description: input.metadata.description, tags: keyTag ? [...fitTags(input.metadata.tags, 470 - keyTag.length - 1), keyTag] : fitTags(input.metadata.tags), categoryId: input.metadata.categoryId ?? '27', defaultLanguage: input.metadata.language ?? 'en', defaultAudioLanguage: input.metadata.language ?? 'en' }, status }, media: { mimeType: 'video/mp4', body: createReadStream(input.videoPath) } });
    const videoId = uploaded.data.id; if (!videoId) throw new Error('YouTube upload returned no video id');
    if (input.thumbnailPath) await this.yt.thumbnails.set({ videoId, media: { mimeType: 'image/jpeg', body: createReadStream(input.thumbnailPath) } });
    if (input.playlistId) await this.ensureInPlaylist(videoId, input.playlistId);
    return { ...await this.status(videoId, false), ...(input.playlistId ? { playlistId: input.playlistId } : {}) };
  }
  private async ensureInPlaylist(videoId: string, playlistId: string): Promise<void> {
    const existing = await this.yt.playlistItems.list({ part: ['contentDetails'], playlistId, videoId, maxResults: 1 });
    if (existing.data.items?.length) return;
    await this.yt.playlistItems.insert({
      part: ['snippet'],
      requestBody: { snippet: { playlistId, resourceId: { kind: 'youtube#video', videoId } } }
    });
  }
  private async status(videoId: string, reused: boolean): Promise<YouTubePublishResult> { const item = (await this.yt.videos.list({ part: ['status'], id: [videoId] })).data.items?.[0]; return { videoId, url: `https://youtu.be/${videoId}`, reused, ...(item?.status?.privacyStatus ? { privacyStatus: item.status.privacyStatus } : {}), ...(item?.status?.publishAt ? { publishAt: item.status.publishAt } : {}) }; }
}
function auth(tokenJson?: string, clientSecretJson?: string) { if (!tokenJson) throw new Error('YT_TOKEN_JSON is required'); const token = JSON.parse(tokenJson) as Record<string, string>; const config = clientSecretJson ? JSON.parse(clientSecretJson) as Record<string, any> : {}; const client = token.client_id && token.client_secret ? token : (config.installed ?? config.web ?? config); if (!client.client_id || !client.client_secret || !token.refresh_token) throw new Error('YouTube OAuth requires refresh_token and client_id/client_secret'); const oauth = new google.auth.OAuth2(client.client_id, client.client_secret, 'http://localhost'); oauth.setCredentials({ refresh_token: token.refresh_token }); return oauth; }

function idempotencyTag(key: string): string {
  return `dt-${createHash('sha256').update(key).digest('hex').slice(0, 20)}`;
}
