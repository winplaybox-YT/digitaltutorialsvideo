import { createHash } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { youtubeApi } = vi.hoisted(() => ({
  youtubeApi: {
    channels: { list: vi.fn() },
    playlists: { list: vi.fn() },
    playlistItems: { list: vi.fn(), insert: vi.fn() },
    videos: { insert: vi.fn(), list: vi.fn() },
    thumbnails: { set: vi.fn() },
  },
}));

vi.mock('googleapis', () => ({
  google: {
    auth: { OAuth2: vi.fn(() => ({ setCredentials: vi.fn() })) },
    youtube: () => youtubeApi,
  },
}));

import { YouTubePublisher } from '../src/publish/youtubePublisher.js';

describe('YouTube playlist publishing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('lists playlists across API pages', async () => {
    youtubeApi.playlists.list
      .mockResolvedValueOnce({ data: { items: [{ id: 'PL1', snippet: { title: 'First' } }], nextPageToken: 'next' } })
      .mockResolvedValueOnce({ data: { items: [{ id: 'PL2', snippet: { title: 'Second' } }] } });

    await expect(new YouTubePublisher('{"refresh_token":"token","client_id":"id","client_secret":"secret"}').listPlaylists())
      .resolves.toEqual([{ id: 'PL1', title: 'First' }, { id: 'PL2', title: 'Second' }]);
    expect(youtubeApi.playlists.list).toHaveBeenNthCalledWith(2, { part: ['snippet'], mine: true, maxResults: 50, pageToken: 'next' });
  });

  it('adds an uploaded video to the selected playlist only', async () => {
    youtubeApi.channels.list.mockResolvedValue({ data: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] } });
    youtubeApi.playlistItems.list.mockResolvedValue({ data: { items: [] } });
    youtubeApi.videos.insert.mockResolvedValue({ data: { id: 'video-1' } });
    youtubeApi.videos.list.mockResolvedValue({ data: { items: [{ status: { privacyStatus: 'private' } }] } });

    await new YouTubePublisher('{"refresh_token":"token","client_id":"id","client_secret":"secret"}').publish({
      videoPath: 'README.md',
      metadata: { title: 'A new lesson', description: '', tags: [] },
      playlistId: 'PL-course',
    });

    expect(youtubeApi.videos.insert).toHaveBeenCalledWith(expect.objectContaining({
      requestBody: expect.objectContaining({
        status: expect.objectContaining({ containsSyntheticMedia: false }),
      }),
    }));
    expect(youtubeApi.playlistItems.insert).toHaveBeenCalledWith({
      part: ['snippet'],
      requestBody: { snippet: { playlistId: 'PL-course', resourceId: { kind: 'youtube#video', videoId: 'video-1' } } },
    });
  });

  it('does not reuse another lesson that only shares the generated title', async () => {
    const tag = (key: string) => `dt-${createHash('sha256').update(key).digest('hex').slice(0, 20)}`;
    youtubeApi.channels.list.mockResolvedValue({ data: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] } });
    youtubeApi.playlistItems.list.mockResolvedValue({ data: { items: [{ snippet: { title: 'Shared generated title', resourceId: { videoId: 'video-a' } } }] } });
    youtubeApi.videos.list.mockImplementation(({ id }: { id?: string[] }) => Promise.resolve(id?.includes('video-a')
      ? { data: { items: [{ id: 'video-a', snippet: { tags: [tag('course:lesson-a')] } }] } }
      : { data: { items: [{ status: { privacyStatus: 'private' } }] } }));
    youtubeApi.videos.insert.mockResolvedValue({ data: { id: 'video-b' } });

    await new YouTubePublisher('{"refresh_token":"token","client_id":"id","client_secret":"secret"}').publish({
      videoPath: 'README.md',
      metadata: { title: 'Shared generated title', description: '', tags: [...Array.from({ length: 12 }, (_, i) => `${'x'.repeat(58)}${i}`), 'express api'] },
      idempotencyKey: 'course:lesson-b',
    });

    expect(youtubeApi.videos.insert).toHaveBeenCalledWith(expect.objectContaining({
      requestBody: expect.objectContaining({
        snippet: expect.objectContaining({ tags: expect.arrayContaining(['express api', tag('course:lesson-b')]) }),
      }),
    }));
    const sentTags = youtubeApi.videos.insert.mock.calls[0]?.[0].requestBody.snippet.tags as string[];
    const estimatedCost = sentTags.reduce((total, item) => total + item.length + (item.includes(' ') ? 3 : 1), 0);
    expect(estimatedCost).toBeLessThanOrEqual(470);
  });

  it('recognises a keyed rerun and a pre-upgrade upload by its legacy lesson title', async () => {
    const key = 'course:lesson-a';
    const tag = `dt-${createHash('sha256').update(key).digest('hex').slice(0, 20)}`;
    youtubeApi.channels.list.mockResolvedValue({ data: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] } });
    youtubeApi.playlistItems.list
      .mockResolvedValueOnce({ data: { items: [{ snippet: { title: 'Shared generated title', resourceId: { videoId: 'video-a' } } }] } })
      .mockResolvedValueOnce({ data: { items: [{ snippet: { title: 'Manual lesson title', resourceId: { videoId: 'video-legacy' } } }] } });
    youtubeApi.videos.list
      .mockResolvedValueOnce({ data: { items: [{ id: 'video-a', snippet: { tags: [tag] } }] } })
      .mockResolvedValueOnce({ data: { items: [{ status: { privacyStatus: 'private' } }] } })
      .mockResolvedValueOnce({ data: { items: [] } })
      .mockResolvedValueOnce({ data: { items: [{ status: { privacyStatus: 'private' } }] } });

    const publisher = new YouTubePublisher('{"refresh_token":"token","client_id":"id","client_secret":"secret"}');
    await expect(publisher.publish({ videoPath: 'README.md', metadata: { title: 'Shared generated title', description: '', tags: [] }, idempotencyKey: key }))
      .resolves.toMatchObject({ videoId: 'video-a', reused: true });
    await expect(publisher.publish({ videoPath: 'README.md', metadata: { title: 'New generated title', description: '', tags: [] }, idempotencyKey: key, legacyTitle: 'Manual lesson title' }))
      .resolves.toMatchObject({ videoId: 'video-legacy', reused: true });
    expect(youtubeApi.videos.insert).not.toHaveBeenCalled();
  });

  it('does not add the upload to a playlist when none is selected', async () => {
    youtubeApi.channels.list.mockResolvedValue({ data: { items: [{ contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] } });
    youtubeApi.playlistItems.list.mockResolvedValue({ data: { items: [] } });
    youtubeApi.videos.insert.mockResolvedValue({ data: { id: 'video-2' } });
    youtubeApi.videos.list.mockResolvedValue({ data: { items: [] } });

    await new YouTubePublisher('{"refresh_token":"token","client_id":"id","client_secret":"secret"}').publish({
      videoPath: 'README.md',
      metadata: { title: 'Another lesson', description: '', tags: [] },
    });

    expect(youtubeApi.playlistItems.insert).not.toHaveBeenCalled();
  });
});
