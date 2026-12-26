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
