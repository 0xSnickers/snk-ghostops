export interface PageResult<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface GhostOpsOverview {
  materialsPending: number;
  draftsPendingReview: number;
  draftsScheduled: number;
  draftsPublished: number;
  channelsActive: number;
  sourcesActive: number;
}

export interface SourceConfig {
  id: string;
  name: string;
  platform: 'telegram' | 'xiaohongshu' | 'x' | 'rss' | 'manual';
  sourceType: string;
  identifier: string;
  enabled: boolean;
  configJson: Record<string, unknown>;
  createdAt: string;
}

export interface MaterialItem {
  id: string;
  sourcePlatform: string;
  sourceUrl: string;
  fingerprint: string;
  rawText: string;
  mediaUrls: string[];
  heatScore: number;
  status: 'pending' | 'remixed' | 'ignored';
  createdAt: string;
  updatedAt: string;
}

export interface ChannelAccount {
  id: string;
  name: string;
  platform: string;
  handle: string;
  runMode: 'draft' | 'approve' | 'auto';
  dailyQuota: number;
  activeWindowStart: string;
  activeWindowEnd: string;
  minIntervalMinutes: number;
  jitterMinutes: number;
  enabled: boolean;
}

export interface PostDraft {
  id: string;
  materialId: string | null;
  channelId: string;
  channelName: string;
  channelPlatform: string;
  styleId: string | null;
  mainText: string;
  firstCommentCta: string;
  mediaStrategy: string;
  mediaPaths: string[];
  topicTags: string[];
  riskLevel: 'low' | 'medium' | 'high';
  riskReason: string;
  cliProvider: string;
  status: 'draft' | 'pending_review' | 'approved' | 'scheduled' | 'published' | 'rejected' | 'failed';
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostId: string;
  createdAt: string;
  updatedAt: string;
}

export interface RunLog {
  id: string;
  action: string;
  status: 'ok' | 'error' | 'skipped';
  targetType: string;
  targetId: string;
  detailJson: Record<string, unknown>;
  createdAt: string;
}
