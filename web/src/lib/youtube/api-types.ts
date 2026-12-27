/**
 * Minimal shapes for YouTube Data API v3 responses, covering only the
 * fields Brahma actually reads. Everything is optional because the API
 * omits fields depending on the requested `part`s.
 */

export type YouTubeThumbnail = {
  url?: string;
  width?: number;
  height?: number;
};

export type YouTubeSnippet = {
  title?: string;
  description?: string;
  channelId?: string;
  channelTitle?: string;
  categoryId?: string;
  publishedAt?: string;
  liveBroadcastContent?: string;
  assignable?: boolean;
  tags?: string[];
  thumbnails?: {
    default?: YouTubeThumbnail;
    medium?: YouTubeThumbnail;
    high?: YouTubeThumbnail;
    standard?: YouTubeThumbnail;
    maxres?: YouTubeThumbnail;
  };
  resourceId?: { videoId?: string };
  [key: string]: unknown;
};

export type YouTubeStatistics = {
  viewCount?: string;
  likeCount?: string;
  commentCount?: string;
  subscriberCount?: string;
  videoCount?: string;
  [key: string]: unknown;
};

export type YouTubeVideoItem = {
  id: string;
  snippet?: YouTubeSnippet;
  statistics?: YouTubeStatistics;
  contentDetails?: {
    duration?: string;
    definition?: string;
    videoId?: string;
    [key: string]: unknown;
  };
  status?: {
    privacyStatus?: string;
    madeForKids?: boolean;
    embeddable?: boolean;
    license?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};

export type YouTubeCategoryItem = {
  id: string;
  snippet?: YouTubeSnippet;
  [key: string]: unknown;
};

export type YouTubePlaylistItem = {
  id?: string;
  snippet?: YouTubeSnippet;
  contentDetails?: {
    videoId?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
};
