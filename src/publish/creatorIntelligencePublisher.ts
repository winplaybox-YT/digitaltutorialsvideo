import { readFile } from 'node:fs/promises';

export interface CreatorIntelligencePublishInput {
  videoPath: string;
  thumbnailPath?: string;
  workspaceId: string;
  channelId: string;
  title: string;
  description: string;
  tags: string[];
  scheduledAt?: string;
  privacyStatus?: 'private' | 'unlisted' | 'public';
  playlistId?: string;
  categoryId?: string;
  madeForKids?: boolean;
  idempotencyKey?: string;
}

export interface CreatorIntelligencePublishResult {
  queueId: string;
  status: string;
  channelId: string;
  scheduledAt?: string;
  duplicate?: boolean;
}

export interface CreatorIntelligencePlaylist { id: string; title: string; }

export class CreatorIntelligencePublisher {
  private readonly baseUrl: string;
  private readonly accessToken: string;
  private readonly adminToken: string;

  constructor(
    baseUrl = process.env.CREATOR_INTELLIGENCE_URL,
    accessToken = process.env.CREATOR_INTELLIGENCE_ACCESS_TOKEN,
    adminToken = process.env.CREATOR_INTELLIGENCE_ADMIN_TOKEN,
  ) {
    if (!baseUrl) throw new Error('CREATOR_INTELLIGENCE_URL is required');
    if (!accessToken) throw new Error('CREATOR_INTELLIGENCE_ACCESS_TOKEN is required');
    if (!adminToken) throw new Error('CREATOR_INTELLIGENCE_ADMIN_TOKEN is required');
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.accessToken = accessToken;
    this.adminToken = adminToken;
  }

  async listPlaylists(workspaceId: string, channelId: string): Promise<CreatorIntelligencePlaylist[]> {
    const params = new URLSearchParams({ workspace_id: workspaceId, channel_id: channelId });
    const response = await fetch(`${this.baseUrl}/v1/admin/youtube/playlists?${params}`, {
      headers: { Authorization: `Bearer ${this.accessToken}`, 'X-Admin-Token': this.adminToken },
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = typeof body?.detail === 'string' ? body.detail : `HTTP ${response.status}`;
      throw new Error(`Creator Intelligence playlist lookup failed: ${detail}`);
    }
    if (!Array.isArray(body)) throw new Error('Creator Intelligence returned an invalid playlist response');
    return body.map((playlist: unknown) => {
      if (!playlist || typeof playlist !== 'object' || !('id' in playlist) || !('title' in playlist)) {
        throw new Error('Creator Intelligence returned an invalid playlist');
      }
      return { id: String(playlist.id), title: String(playlist.title) };
    });
  }

  async publish(input: CreatorIntelligencePublishInput): Promise<CreatorIntelligencePublishResult> {
    const form = new FormData();
    form.set('workspace_id', input.workspaceId);
    form.set('channel_id', input.channelId);
    form.set('title', input.title);
    form.set('description', input.description);
    form.set('tags', JSON.stringify(input.tags));
    form.set('privacy_status', input.privacyStatus ?? 'private');
    if (input.playlistId) form.set('playlist_id', input.playlistId);
    form.set('category_id', input.categoryId ?? '27');
    form.set('made_for_kids', String(input.madeForKids ?? false));
    if (input.scheduledAt) form.set('scheduled_at', input.scheduledAt);
    if (input.idempotencyKey) form.set('idempotency_key', input.idempotencyKey);

    const video = await readFile(input.videoPath);
    form.set('video', new Blob([video], { type: 'video/mp4' }), 'video.mp4');
    if (input.thumbnailPath) {
      const thumbnail = await readFile(input.thumbnailPath);
      form.set('thumbnail', new Blob([thumbnail], { type: 'image/jpeg' }), 'thumbnail.jpg');
    }

    const response = await fetch(`${this.baseUrl}/v1/admin/youtube/publish`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'X-Admin-Token': this.adminToken,
      },
      body: form,
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = typeof body?.detail === 'string' ? body.detail : `HTTP ${response.status}`;
      throw new Error(`Creator Intelligence publish failed: ${detail}`);
    }
    if (!body?.id || !body?.status) throw new Error('Creator Intelligence returned an invalid queue response');
    return {
      queueId: String(body.id),
      status: String(body.status),
      channelId: String(body.channel_id ?? input.channelId),
      ...(body.scheduled_at ? { scheduledAt: String(body.scheduled_at) } : {}),
      ...(body.duplicate ? { duplicate: true } : {}),
    };
  }
}
