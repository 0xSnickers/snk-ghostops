import { http } from '@/services/http';
import type {
  ChannelAccount,
  GhostOpsOverview,
  MaterialItem,
  PageResult,
  PostDraft,
  RunLog,
  SourceConfig,
} from '../types';

export const getGhostOpsOverview = () => http.get<GhostOpsOverview>('/ghostops/overview');

export const listSources = () => http.get<SourceConfig[]>('/ghostops/sources');

export const createSource = (payload: {
  name: string;
  platform: 'telegram' | 'xiaohongshu' | 'x' | 'rss' | 'manual';
  sourceType?: string;
  identifier: string;
  enabled?: boolean;
  configJson?: Record<string, unknown>;
}) => http.post<SourceConfig>('/ghostops/sources', payload);

export const updateSource = (
  sourceId: string,
  payload: Partial<{
    name: string;
    platform: 'telegram' | 'xiaohongshu' | 'x' | 'rss' | 'manual';
    sourceType: string;
    identifier: string;
    enabled: boolean;
    configJson: Record<string, unknown>;
  }>,
) => http.patch<SourceConfig>(`/ghostops/sources/${sourceId}`, payload);

export const collectSource = (sourceId: string) =>
  http.post<{ sourceId: string; fetched: number; created: number; skipped: number }>(
    `/ghostops/sources/${sourceId}/collect`,
  );

export const listChannels = () => http.get<ChannelAccount[]>('/ghostops/channels');

export const createChannel = (payload: {
  name: string;
  platform: string;
  handle: string;
  runMode?: 'draft' | 'approve' | 'auto';
}) => http.post<ChannelAccount>('/ghostops/channels', payload);

export const updateChannel = (
  channelId: string,
  payload: Partial<{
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
  }>,
) => http.patch<ChannelAccount>(`/ghostops/channels/${channelId}`, payload);

export const listMaterials = (page = 1, limit = 20) =>
  http.get<PageResult<MaterialItem>>('/ghostops/materials', { params: { page, limit } });

export const createMaterial = (payload: {
  sourcePlatform: string;
  sourceUrl?: string;
  rawText: string;
  heatScore?: number;
}) => http.post<MaterialItem>('/ghostops/materials', payload);

export const updateMaterial = (
  materialId: string,
  payload: Partial<{
    sourcePlatform: string;
    sourceUrl: string;
    rawText: string;
    heatScore: number;
    status: 'pending' | 'remixed' | 'ignored';
  }>,
) => http.patch<MaterialItem>(`/ghostops/materials/${materialId}`, payload);

export const remixMaterial = (
  materialId: string,
  payload: { channelId: string; cliProvider?: 'mock' | 'claude' | 'codex' | 'gemini' },
) => http.post<PostDraft>(`/ghostops/materials/${materialId}/remix`, payload);

export const listDrafts = (page = 1, limit = 20, status = '') =>
  http.get<PageResult<PostDraft>>('/ghostops/drafts', {
    params: status ? { page, limit, status } : { page, limit },
  });

export const updateDraft = (
  draftId: string,
  payload: { mainText?: string; firstCommentCta?: string },
) => http.patch<PostDraft>(`/ghostops/drafts/${draftId}`, payload);

export const reremixDraft = (
  draftId: string,
  payload?: { cliProvider?: 'mock' | 'claude' | 'codex' | 'gemini' },
) => http.post<PostDraft>(`/ghostops/drafts/${draftId}/reremix`, payload ?? {});

export const approveDraft = (draftId: string, schedule = true) =>
  http.post<PostDraft>(`/ghostops/drafts/${draftId}/approve`, { schedule });

export const rejectDraft = (draftId: string) =>
  http.post<PostDraft>(`/ghostops/drafts/${draftId}/reject`);

export const publishDraft = (draftId: string, mode: 'dry_run' = 'dry_run') =>
  http.post<PostDraft>(`/ghostops/drafts/${draftId}/publish`, { mode });

export const listLogs = (page = 1, limit = 20) =>
  http.get<PageResult<RunLog>>('/ghostops/logs', { params: { page, limit } });
