import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  ListOrdered,
  LogOut,
  Pencil,
  Plus,
  Radio,
  RotateCw,
  Rss,
  ScrollText,
  Search,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import {
  approveDraft,
  collectSource,
  createChannel,
  createMaterial,
  createSource,
  getGhostOpsOverview,
  listChannels,
  listDrafts,
  listLogs,
  listMaterials,
  listSources,
  publishDraft,
  rejectDraft,
  remixMaterial,
  reremixDraft,
  updateChannel,
  updateDraft,
  updateMaterial,
  updateSource,
} from '@/features/ghostops/api/ghostopsApi';
import type {
  ChannelAccount,
  GhostOpsOverview,
  MaterialItem,
  PostDraft,
  RunLog,
  SourceConfig,
} from '@/features/ghostops/types';
import { useAuth } from '@/features/auth';
import { ThemeSwitcher } from '@/components/layout/ThemeSwitcher';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

type NavKey = 'overview' | 'drafts' | 'materials' | 'channels' | 'sources' | 'logs' | 'guide';
type DraftTab = 'all' | 'scheduled' | 'pending_review' | 'published';

const PAGE_LIMIT = 12;

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: typeof LayoutGrid }> = [
  { key: 'overview', label: '总览', icon: LayoutGrid },
  { key: 'drafts', label: '发布队列', icon: ListOrdered },
  { key: 'materials', label: '素材池', icon: Sparkles },
  { key: 'channels', label: '渠道管理', icon: Radio },
  { key: 'sources', label: '采集源', icon: Rss },
  { key: 'logs', label: '运行日志', icon: ScrollText },
  { key: 'guide', label: '使用说明', icon: BookOpen },
];

const DRAFT_TABS: Array<{ key: DraftTab; label: string }> = [
  { key: 'all', label: '全部草稿' },
  { key: 'scheduled', label: '已排期' },
  { key: 'pending_review', label: '待审批' },
  { key: 'published', label: '已发布' },
];

const STATUS_META: Record<PostDraft['status'], { label: string; dot: string; text: string }> = {
  draft: { label: '草稿', dot: 'bg-slate-400', text: 'text-slate-400' },
  pending_review: { label: '待审批', dot: 'bg-[#F27474]', text: 'text-[#F27474]' },
  approved: { label: '已通过', dot: 'bg-sky-500', text: 'text-sky-600' },
  scheduled: { label: '已排期', dot: 'bg-[#2AC769]', text: 'text-[#2AC769]' },
  published: { label: '已发布', dot: 'bg-[#8E95A9]', text: 'text-[#8E95A9]' },
  rejected: { label: '已驳回', dot: 'bg-slate-300', text: 'text-slate-400' },
  failed: { label: '失败', dot: 'bg-red-500', text: 'text-red-500' },
};

const RISK_LABEL: Record<PostDraft['riskLevel'], string> = {
  low: '低',
  medium: '中',
  high: '高',
};

const SOURCE_FORM_META: Record<
  'telegram' | 'rss' | 'xiaohongshu',
  {
    nameLabel: string;
    namePlaceholder: string;
    idLabel: string;
    idPlaceholder: string;
    kwLabel: string;
    kwPlaceholder: string;
    excludePlaceholder: string;
    hint: string;
  }
> = {
  telegram: {
    nameLabel: '频道名称',
    namePlaceholder: '例如：AI 科技快讯频道',
    idLabel: 'Telegram 频道标识',
    idPlaceholder: '填写 @username 或 https://t.me/channel',
    kwLabel: '搜索关键词（频道内按词检索）',
    kwPlaceholder: '逗号分隔，如：AI, Agent, 开源（留空则拉最新消息）',
    excludePlaceholder: '例如：广告, 抽奖, 返佣',
    hint: '将通过 Telethon 在该频道内按关键词定向搜索消息，并结合排除词与最低热度去重入池。',
  },
  rss: {
    nameLabel: '订阅源名称',
    namePlaceholder: '例如：Hacker News / 少数派',
    idLabel: 'RSS / Atom 订阅地址',
    idPlaceholder: '填写完整 URL，如：https://hnrss.org/frontpage',
    kwLabel: '筛选关键词（可选）',
    kwPlaceholder: '只保留命中任意关键词的文章，如：LLM, Python, CLI',
    excludePlaceholder: '例如：招聘, 广告',
    hint: '直接拉取标准 RSS 2.0 / Atom XML 订阅，支持按关键词和排除词过滤后入池。',
  },
  xiaohongshu: {
    nameLabel: '小红书来源名称',
    namePlaceholder: '例如：效率工具博主订阅',
    idLabel: 'RSSHub 订阅地址',
    idPlaceholder: '填写 RSSHub URL，如：https://rsshub.app/xiaohongshu/user/xxx',
    kwLabel: '筛选关键词（可选）',
    kwPlaceholder: '按关键词过滤笔记，如：AI工具, 工作流, 干货',
    excludePlaceholder: '例如：团购, 广告, 抽奖',
    hint: '为避免直接抓取触发风控，小红书采集通过 RSSHub 订阅地址拉取，也可直接手动投喂笔记。',
  },
};

const INGEST_FORM_META: Record<
  string,
  { urlLabel: string; urlPlaceholder: string; textLabel: string; textPlaceholder: string }
> = {
  xiaohongshu: {
    urlLabel: '小红书笔记链接（可选）',
    urlPlaceholder: 'https://www.xiaohongshu.com/explore/...',
    textLabel: '笔记正文或观点摘要',
    textPlaceholder: '粘贴小红书爆款笔记文案、核心观点或评论区高频痛点...',
  },
  telegram: {
    urlLabel: 'Telegram 消息链接（可选）',
    urlPlaceholder: 'https://t.me/channel_name/1234',
    textLabel: '频道消息内容',
    textPlaceholder: '粘贴 Telegram 频道里的热点快讯、长文摘要或讨论内容...',
  },
  rss: {
    urlLabel: '文章原链接（可选）',
    urlPlaceholder: 'https://example.com/article/...',
    textLabel: '文章摘要或核心观点',
    textPlaceholder: '粘贴文章标题、核心数据或值得二次拆解的观点...',
  },
  manual: {
    urlLabel: '参考链接（可选）',
    urlPlaceholder: '可留空，或填写任意参考来源 URL',
    textLabel: '原创灵感 / 随手记录',
    textPlaceholder: '直接输入你的想法、吐槽、实测经验，后续交给 AI CLI 重组...',
  },
};

function shortId(id?: string | null): string {
  return `#${String(id ?? '').replace(/-/g, '').slice(0, 4).toUpperCase() || '0000'}`;
}

function platformInitials(platform?: string | null): string {
  const p = String(platform ?? '').toLowerCase();
  if (p === 'x') return 'X';
  if (p === 'telegram') return 'TG';
  if (p === 'xiaohongshu') return '小';
  if (p === 'rss') return 'RS';
  return p.slice(0, 2).toUpperCase();
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '未排期';
  const d = new Date(iso);
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' });
}

function isoDateOffset(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function GhostOpsPage() {
  useDocumentTitle('GhostOps');
  const { user, signOut } = useAuth();

  const [activeNav, setActiveNav] = useState<NavKey>('drafts');
  const [draftTab, setDraftTab] = useState<DraftTab>('all');
  const [dateFrom, setDateFrom] = useState(() => isoDateOffset(-7));
  const [dateTo, setDateTo] = useState(() => isoDateOffset(7));
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showIngest, setShowIngest] = useState(false);
  const [showAddSource, setShowAddSource] = useState(false);
  const [showUserMenu, setShowUserMenu] = useState(false);

  const [overview, setOverview] = useState<GhostOpsOverview | null>(null);
  const [channels, setChannels] = useState<ChannelAccount[]>([]);
  const [sources, setSources] = useState<SourceConfig[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [materialsPage, setMaterialsPage] = useState(1);
  const [materialsTotal, setMaterialsTotal] = useState(0);
  const [materialsTotalPages, setMaterialsTotalPages] = useState(1);
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [draftsPage, setDraftsPage] = useState(1);
  const [draftsTotal, setDraftsTotal] = useState(0);
  const [draftsTotalPages, setDraftsTotalPages] = useState(1);
  const [logs, setLogs] = useState<RunLog[]>([]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [editMainText, setEditMainText] = useState('');
  const [editCta, setEditCta] = useState('');

  const [editingMaterialId, setEditingMaterialId] = useState<string | null>(null);
  const [editMatPlatform, setEditMatPlatform] = useState('xiaohongshu');
  const [editMatUrl, setEditMatUrl] = useState('');
  const [editMatText, setEditMatText] = useState('');
  const [editMatHeat, setEditMatHeat] = useState('60');
  const [editMatStatus, setEditMatStatus] = useState<'pending' | 'remixed' | 'ignored'>('pending');

  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChPlatform, setEditChPlatform] = useState('x');
  const [editChHandle, setEditChHandle] = useState('');
  const [editChRunMode, setEditChRunMode] = useState<'draft' | 'approve' | 'auto'>('approve');
  const [editChDailyQuota, setEditChDailyQuota] = useState('4');
  const [editChWindowStart, setEditChWindowStart] = useState('09:30');
  const [editChWindowEnd, setEditChWindowEnd] = useState('23:30');
  const [editChMinInterval, setEditChMinInterval] = useState('90');
  const [editChJitter, setEditChJitter] = useState('25');
  const [editChEnabled, setEditChEnabled] = useState(true);

  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editSrcName, setEditSrcName] = useState('');
  const [editSrcPlatform, setEditSrcPlatform] = useState<'telegram' | 'xiaohongshu' | 'rss'>(
    'telegram',
  );
  const [editSrcIdentifier, setEditSrcIdentifier] = useState('');
  const [editSrcKeywords, setEditSrcKeywords] = useState('');
  const [editSrcExcludeKeywords, setEditSrcExcludeKeywords] = useState('');
  const [editSrcMinHeat, setEditSrcMinHeat] = useState('');
  const [editSrcEnabled, setEditSrcEnabled] = useState(true);

  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [cliProvider, setCliProvider] = useState<'mock' | 'claude' | 'codex' | 'gemini'>('mock');

  const [sourcePlatform, setSourcePlatform] = useState('xiaohongshu');
  const [sourceUrl, setSourceUrl] = useState('');
  const [rawText, setRawText] = useState('');

  const [newSourceName, setNewSourceName] = useState('');
  const [newSourcePlatform, setNewSourcePlatform] = useState<'telegram' | 'xiaohongshu' | 'rss'>(
    'telegram',
  );
  const [newSourceIdentifier, setNewSourceIdentifier] = useState('');
  const [newSourceKeywords, setNewSourceKeywords] = useState('');
  const [newSourceExcludeKeywords, setNewSourceExcludeKeywords] = useState('');
  const [newSourceMinHeat, setNewSourceMinHeat] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (dPage = 1, mPage = 1) => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, chsRes, srcsRes, matsRes, drsRes, lgsRes] = await Promise.allSettled([
        getGhostOpsOverview(),
        listChannels(),
        listSources(),
        listMaterials(mPage, PAGE_LIMIT),
        listDrafts(dPage, PAGE_LIMIT),
        listLogs(1, 30),
      ]);

      const failures: string[] = [];
      if (ovRes.status === 'fulfilled' && ovRes.value && typeof ovRes.value === 'object') {
        setOverview(ovRes.value);
      } else if (ovRes.status === 'rejected') {
        failures.push(ovRes.reason instanceof Error ? ovRes.reason.message : 'overview');
      }

      if (chsRes.status === 'fulfilled' && Array.isArray(chsRes.value)) {
        const validChannels = chsRes.value.filter(
          (item): item is ChannelAccount => Boolean(item && typeof item === 'object' && 'id' in item),
        );
        setChannels(validChannels);
        if (validChannels.length > 0) {
          setSelectedChannelId((prev) => prev || validChannels[0].id);
        }
      } else if (chsRes.status === 'rejected') {
        failures.push(chsRes.reason instanceof Error ? chsRes.reason.message : 'channels');
      }

      if (srcsRes.status === 'fulfilled' && Array.isArray(srcsRes.value)) {
        const validSources = srcsRes.value.filter(
          (item): item is SourceConfig => Boolean(item && typeof item === 'object' && 'id' in item),
        );
        setSources(validSources);
      } else if (srcsRes.status === 'rejected') {
        failures.push(srcsRes.reason instanceof Error ? srcsRes.reason.message : 'sources');
      }

      if (matsRes.status === 'fulfilled' && matsRes.value && Array.isArray(matsRes.value.items)) {
        setMaterials(matsRes.value.items);
        setMaterialsTotal(matsRes.value.pagination?.total ?? matsRes.value.items.length);
        setMaterialsTotalPages(Math.max(1, matsRes.value.pagination?.totalPages ?? 1));
      }

      if (drsRes.status === 'fulfilled' && drsRes.value && Array.isArray(drsRes.value.items)) {
        setDrafts(drsRes.value.items);
        setDraftsTotal(drsRes.value.pagination?.total ?? drsRes.value.items.length);
        setDraftsTotalPages(Math.max(1, drsRes.value.pagination?.totalPages ?? 1));
        if (drsRes.value.items.length > 0) {
          setSelectedId((prev) => prev ?? drsRes.value.items[0].id);
        }
      }

      if (lgsRes.status === 'fulfilled' && lgsRes.value && Array.isArray(lgsRes.value.items)) {
        setLogs(lgsRes.value.items);
      }

      if (failures.length > 0) {
        setError(`后端接口暂不可达（${failures[0]}），请确认已启动 server (:9000) 并完成迁移。`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 GhostOps 数据失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll(draftsPage, materialsPage);
  }, [loadAll, draftsPage, materialsPage]);

  const refresh = () => loadAll(draftsPage, materialsPage);

  const filteredDrafts = useMemo(() => {
    return drafts.filter((d) => {
      if (draftTab !== 'all' && d.status !== draftTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          String(d.mainText ?? '').toLowerCase().includes(q) ||
          String(d.channelName ?? '').toLowerCase().includes(q) ||
          String(d.channelPlatform ?? '').toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [drafts, draftTab, searchQuery]);

  const filteredMaterials = useMemo(() => {
    if (!searchQuery.trim()) return materials;
    const q = searchQuery.trim().toLowerCase();
    return materials.filter(
      (m) =>
        String(m.rawText ?? '').toLowerCase().includes(q) ||
        String(m.sourcePlatform ?? '').toLowerCase().includes(q),
    );
  }, [materials, searchQuery]);

  const handleQuickCreateChannel = async () => {
    setError(null);
    try {
      const ch = await createChannel({
        name: 'X 主账号',
        platform: 'x',
        handle: '@your_x_handle',
        runMode: 'approve',
      });
      setSelectedChannelId(ch.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建渠道失败');
    }
  };

  const handleUpdateChannel = async (
    channelId: string,
    patch: { runMode?: 'draft' | 'approve' | 'auto'; dailyQuota?: number },
  ) => {
    setError(null);
    try {
      await updateChannel(channelId, patch);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新渠道配置失败');
    }
  };

  const parseKeywordsInput = (raw: string): string[] =>
    raw
      .split(/[,，\n]+/)
      .map((s) => s.trim())
      .filter(Boolean);

  const handleAddSource = async () => {
    if (!newSourceName.trim() || !newSourceIdentifier.trim()) return;
    setError(null);
    const keywords = parseKeywordsInput(newSourceKeywords);
    const excludeKeywords = parseKeywordsInput(newSourceExcludeKeywords);
    const configJson: Record<string, unknown> = {};
    if (keywords.length > 0) configJson.keywords = keywords;
    if (excludeKeywords.length > 0) configJson.excludeKeywords = excludeKeywords;
    if (newSourcePlatform === 'telegram' && newSourceMinHeat.trim()) {
      const parsedHeat = Number(newSourceMinHeat);
      if (!Number.isNaN(parsedHeat) && parsedHeat > 0) {
        configJson.minHeatScore = parsedHeat;
      }
    }
    if (newSourcePlatform === 'xiaohongshu' && newSourceIdentifier.trim().startsWith('http')) {
      configJson.rssUrl = newSourceIdentifier.trim();
    }
    try {
      await createSource({
        name: newSourceName.trim(),
        platform: newSourcePlatform,
        sourceType: newSourcePlatform === 'rss' ? 'feed' : 'channel',
        identifier: newSourceIdentifier.trim(),
        enabled: true,
        configJson,
      });
      setNewSourceName('');
      setNewSourceIdentifier('');
      setNewSourceKeywords('');
      setNewSourceExcludeKeywords('');
      setNewSourceMinHeat('');
      setShowAddSource(false);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '新增采集源失败');
    }
  };

  const handleAddMaterial = async () => {
    if (!rawText.trim()) return;
    setError(null);
    try {
      await createMaterial({
        sourcePlatform,
        sourceUrl: sourceUrl.trim(),
        rawText: rawText.trim(),
        heatScore: 60,
      });
      setRawText('');
      setSourceUrl('');
      setShowIngest(false);
      setActiveNav('materials');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '投喂素材失败');
    }
  };

  const handleRemix = async (materialId: string) => {
    if (!selectedChannelId) {
      setError('请先创建或选择一个目标渠道');
      return;
    }
    setError(null);
    try {
      const created = await remixMaterial(materialId, {
        channelId: selectedChannelId,
        cliProvider,
      });
      setSelectedId(created.id);
      setActiveNav('drafts');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI CLI 重组失败');
    }
  };

  const handleStartEdit = (draft: PostDraft) => {
    setExpandedId(draft.id);
    setEditingDraftId(draft.id);
    setEditMainText(draft.mainText);
    setEditCta(draft.firstCommentCta);
  };

  const handleSaveEdit = async (draftId: string) => {
    setError(null);
    try {
      await updateDraft(draftId, { mainText: editMainText, firstCommentCta: editCta });
      setEditingDraftId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存草稿失败');
    }
  };

  const handleReremix = async (draftId: string) => {
    setError(null);
    try {
      await reremixDraft(draftId, { cliProvider });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '换一版重写失败');
    }
  };

  const handleApprove = async (draftId: string) => {
    setError(null);
    try {
      await approveDraft(draftId, true);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '审批失败');
    }
  };

  const handleReject = async (draftId: string) => {
    setError(null);
    try {
      await rejectDraft(draftId);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '驳回失败');
    }
  };

  const handleStartEditMaterial = (item: MaterialItem) => {
    setEditingMaterialId(item.id);
    setEditMatPlatform(item.sourcePlatform || 'manual');
    setEditMatUrl(item.sourceUrl || '');
    setEditMatText(item.rawText || '');
    setEditMatHeat(String(item.heatScore ?? 0));
    setEditMatStatus(item.status ?? 'pending');
  };

  const handleSaveEditMaterial = async (materialId: string) => {
    if (!editMatText.trim()) return;
    setError(null);
    const parsedHeat = Number(editMatHeat);
    try {
      await updateMaterial(materialId, {
        sourcePlatform: editMatPlatform,
        sourceUrl: editMatUrl.trim(),
        rawText: editMatText.trim(),
        heatScore: Number.isNaN(parsedHeat) ? 0 : Math.max(0, parsedHeat),
        status: editMatStatus,
      });
      setEditingMaterialId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存素材失败');
    }
  };

  const handleStartEditChannel = (ch: ChannelAccount) => {
    setEditingChannelId(ch.id);
    setEditChName(ch.name || '');
    setEditChPlatform(ch.platform || 'x');
    setEditChHandle(ch.handle || '');
    setEditChRunMode(ch.runMode ?? 'approve');
    setEditChDailyQuota(String(ch.dailyQuota ?? 4));
    setEditChWindowStart(ch.activeWindowStart || '09:30');
    setEditChWindowEnd(ch.activeWindowEnd || '23:30');
    setEditChMinInterval(String(ch.minIntervalMinutes ?? 90));
    setEditChJitter(String(ch.jitterMinutes ?? 25));
    setEditChEnabled(ch.enabled ?? true);
  };

  const handleSaveEditChannel = async (channelId: string) => {
    if (!editChName.trim() || !editChHandle.trim()) return;
    setError(null);
    const quota = Math.min(50, Math.max(1, Number(editChDailyQuota) || 4));
    const minInterval = Math.min(1440, Math.max(5, Number(editChMinInterval) || 90));
    const jitter = Math.min(180, Math.max(0, Number(editChJitter) || 0));
    try {
      await updateChannel(channelId, {
        name: editChName.trim(),
        platform: editChPlatform.trim() || 'x',
        handle: editChHandle.trim(),
        runMode: editChRunMode,
        dailyQuota: quota,
        activeWindowStart: editChWindowStart.trim() || '09:30',
        activeWindowEnd: editChWindowEnd.trim() || '23:30',
        minIntervalMinutes: minInterval,
        jitterMinutes: jitter,
        enabled: editChEnabled,
      });
      setEditingChannelId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存渠道配置失败');
    }
  };

  const handleStartEditSource = (src: SourceConfig) => {
    const cfg = (src.configJson ?? {}) as Record<string, unknown>;
    const kws = Array.isArray(cfg.keywords) ? cfg.keywords.map(String).join(', ') : '';
    const exKws = Array.isArray(cfg.excludeKeywords)
      ? cfg.excludeKeywords.map(String).join(', ')
      : '';
    const minHeat =
      typeof cfg.minHeatScore === 'number' && cfg.minHeatScore > 0 ? String(cfg.minHeatScore) : '';
    const plat: 'telegram' | 'xiaohongshu' | 'rss' =
      src.platform === 'telegram' || src.platform === 'xiaohongshu' || src.platform === 'rss'
        ? src.platform
        : 'rss';
    setEditingSourceId(src.id);
    setEditSrcName(src.name || '');
    setEditSrcPlatform(plat);
    setEditSrcIdentifier(src.identifier || '');
    setEditSrcKeywords(kws);
    setEditSrcExcludeKeywords(exKws);
    setEditSrcMinHeat(minHeat);
    setEditSrcEnabled(src.enabled ?? true);
  };

  const handleSaveEditSource = async (sourceId: string) => {
    if (!editSrcName.trim() || !editSrcIdentifier.trim()) return;
    setError(null);
    const keywords = parseKeywordsInput(editSrcKeywords);
    const excludeKeywords = parseKeywordsInput(editSrcExcludeKeywords);
    const configJson: Record<string, unknown> = {};
    if (keywords.length > 0) configJson.keywords = keywords;
    if (excludeKeywords.length > 0) configJson.excludeKeywords = excludeKeywords;
    if (editSrcPlatform === 'telegram' && editSrcMinHeat.trim()) {
      const parsedHeat = Number(editSrcMinHeat);
      if (!Number.isNaN(parsedHeat) && parsedHeat > 0) {
        configJson.minHeatScore = parsedHeat;
      }
    }
    if (editSrcPlatform === 'xiaohongshu' && editSrcIdentifier.trim().startsWith('http')) {
      configJson.rssUrl = editSrcIdentifier.trim();
    }
    try {
      await updateSource(sourceId, {
        name: editSrcName.trim(),
        platform: editSrcPlatform,
        sourceType: editSrcPlatform === 'rss' ? 'feed' : 'channel',
        identifier: editSrcIdentifier.trim(),
        enabled: editSrcEnabled,
        configJson,
      });
      setEditingSourceId(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存采集源失败');
    }
  };

  const handlePublish = async (draftId: string) => {
    setError(null);
    try {
      await publishDraft(draftId, 'dry_run');
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '演练发布失败');
    }
  };

  const handleCollectSource = async (sourceId: string) => {
    setError(null);
    try {
      await collectSource(sourceId);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : '触发采集失败');
    }
  };

  const headerMeta: Record<NavKey, { title: string; subtitle: string }> = {
    overview: {
      title: '数据总览',
      subtitle: `${overview?.channelsActive ?? 0} 个启用渠道 · ${overview?.sourcesActive ?? 0} 个采集源`,
    },
    drafts: { title: '发布队列', subtitle: `共 ${draftsTotal} 条草稿` },
    materials: { title: '素材池', subtitle: `共 ${materialsTotal} 条素材` },
    channels: { title: '渠道管理', subtitle: `已接入 ${channels.length} 个账号` },
    sources: { title: '采集源', subtitle: `已配置 ${sources.length} 个采集源` },
    logs: { title: '运行日志', subtitle: `最近 ${logs.length} 条记录` },
    guide: { title: '使用说明', subtitle: '4 步上手多平台自动化运营流程' },
  };

  const activePage = activeNav === 'materials' ? materialsPage : draftsPage;
  const activeTotal = activeNav === 'materials' ? materialsTotal : draftsTotal;
  const activeTotalPages = activeNav === 'materials' ? materialsTotalPages : draftsTotalPages;
  const canPaginate = activeNav === 'drafts' || activeNav === 'materials';
  const rangeStart = activeTotal === 0 ? 0 : (activePage - 1) * PAGE_LIMIT + 1;
  const rangeEnd = Math.min(activeTotal, activePage * PAGE_LIMIT);

  const changePage = (pageNum: number) => {
    if (activeNav === 'materials') {
      setMaterialsPage(Math.min(materialsTotalPages, Math.max(1, pageNum)));
    } else if (activeNav === 'drafts') {
      setDraftsPage(Math.min(draftsTotalPages, Math.max(1, pageNum)));
    }
  };

  return (
    <div className="ghostops-backdrop min-h-screen px-3 py-5 sm:px-6 lg:px-14 lg:py-10 flex items-center justify-center">
      {/* Main Floating Window (overflow-visible allows active blue row to protrude cleanly on desktop) */}
      <div className="relative w-full max-w-[1260px] min-h-[740px] ghostops-window-shadow rounded-[28px] bg-[var(--ghostops-panel)] flex flex-col lg:flex-row overflow-hidden">
        {/* Left Electric Royal-Blue Sidebar */}
        <aside className="w-full lg:w-[212px] shrink-0 bg-primary text-white rounded-t-[28px] lg:rounded-tr-none lg:rounded-l-[28px] flex flex-col justify-between p-5 lg:pt-9 lg:pb-7 lg:pl-6 lg:pr-0">
          <div>
            <div className="pr-6 text-[21px] font-semibold tracking-tight text-white">
              GhostOps
            </div>

            <nav className="mt-5 lg:mt-12 flex flex-wrap gap-2 lg:block lg:space-y-2">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveNav(item.key)}
                    className={`flex items-center gap-3 px-4 py-2.5 lg:w-full lg:px-5 lg:py-3.5 text-[14px] transition-colors text-left ${
                      active
                        ? 'ghostops-nav-active font-semibold'
                        : 'text-white/75 hover:text-white font-normal'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-10 pr-6 flex items-center gap-4 text-[11px] text-white/75">
            <span className="underline underline-offset-4 decoration-white/40">X</span>
            <span className="underline underline-offset-4 decoration-white/40">Telegram</span>
            <span className="underline underline-offset-4 decoration-white/40">小红书</span>
          </div>
        </aside>

        {/* Right Pure-White Content Canvas */}
        <main className="flex-1 bg-[var(--ghostops-panel)] rounded-b-[28px] lg:rounded-bl-none lg:rounded-r-[28px] px-5 py-6 sm:px-8 lg:px-10 lg:py-9 flex flex-col min-w-0">
          {/* Top Header */}
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[28px] leading-tight font-bold tracking-tight text-[var(--ghostops-ink)]">
                {headerMeta[activeNav].title}
              </h1>
              <p className="mt-1 text-[13px] text-[var(--ghostops-ink-muted)]">
                {headerMeta[activeNav].subtitle}
              </p>
            </div>

            <div className="relative flex items-center gap-2 sm:gap-3">
              <ThemeSwitcher />
              <button
                type="button"
                title="查看待审批草稿"
                onClick={() => {
                  setActiveNav('drafts');
                  setDraftTab('pending_review');
                }}
                className="relative h-9 w-9 rounded-full flex items-center justify-center text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)] transition"
              >
                <Bell className="h-[18px] w-[18px]" />
                {(overview?.draftsPendingReview ?? 0) > 0 ? (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#F27474]" />
                ) : null}
              </button>

              <button
                type="button"
                title="搜索"
                onClick={() => setShowSearch((v) => !v)}
                className="h-9 w-9 rounded-full flex items-center justify-center text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)] transition"
              >
                <Search className="h-[18px] w-[18px]" />
              </button>

              <button
                type="button"
                onClick={() => setShowUserMenu((v) => !v)}
                className="flex items-center gap-1.5 rounded-full pl-1 pr-1.5 py-0.5 hover:bg-[var(--ghostops-surface)] transition"
              >
                <span className="h-9 w-9 rounded-full bg-[var(--ghostops-pill)] text-primary flex items-center justify-center text-xs font-bold">
                  {(user?.name ?? 'OP').slice(0, 2).toUpperCase()}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
              </button>

              {showUserMenu ? (
                <div className="absolute right-0 top-12 z-30 w-44 rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] p-2 shadow-xl text-xs">
                  <div className="px-2.5 py-1.5 text-slate-400 truncate">{user?.email}</div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowUserMenu(false);
                      void refresh();
                    }}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)]"
                  >
                    刷新数据 {loading ? '...' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    退出登录
                  </button>
                </div>
              ) : null}
            </div>
          </header>

          {showSearch ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] px-3.5 py-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                className="flex-1 bg-transparent text-sm text-[var(--ghostops-ink)] outline-none placeholder:text-slate-400"
                placeholder="搜索文案内容、平台或渠道..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-[var(--ghostops-ink-sub)]"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div className="mt-4 rounded-xl border border-rose-500/25 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-500 dark:text-rose-300 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* Filter Tabs + Signature Date Range Pills */}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
            {activeNav === 'drafts' ? (
              <div className="flex items-center gap-7">
                {DRAFT_TABS.map((tab) => {
                  const active = draftTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDraftTab(tab.key)}
                      className={`relative pb-2 text-[13px] transition ${
                        active
                          ? 'text-[var(--ghostops-ink)] font-semibold after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[var(--ghostops-ink)] after:rounded-full'
                          : 'text-[var(--ghostops-ink-muted)]/70 hover:text-slate-500 font-medium'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[var(--ghostops-ink-muted)]">
                <span>AI CLI</span>
                <select
                  className="rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] px-2.5 py-1.5 text-xs font-medium text-[var(--ghostops-ink)] outline-none"
                  value={cliProvider}
                  onChange={(e) =>
                    setCliProvider(e.target.value as 'mock' | 'claude' | 'codex' | 'gemini')
                  }
                >
                  <option value="mock">mock</option>
                  <option value="claude">claude</option>
                  <option value="codex">codex</option>
                  <option value="gemini">gemini</option>
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {/* Signature Date To Date Pills */}
              <div className="hidden lg:flex items-center gap-2 text-xs text-[var(--ghostops-ink-sub)]">
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] px-3 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)]">
                  <Calendar className="h-3.5 w-3.5 text-[var(--ghostops-ink)]" />
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className="w-[110px] bg-transparent text-xs font-medium text-[var(--ghostops-ink)] outline-none"
                  />
                </label>
                <span className="font-semibold text-[var(--ghostops-ink)]">至</span>
                <label className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] px-3 py-1.5 shadow-[0_2px_8px_rgba(15,23,42,0.03)]">
                  <Calendar className="h-3.5 w-3.5 text-[var(--ghostops-ink)]" />
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className="w-[110px] bg-transparent text-xs font-medium text-[var(--ghostops-ink)] outline-none"
                  />
                </label>
              </div>

              {channels.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handleQuickCreateChannel()}
                  className="rounded-lg border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15 transition"
                >
                  + 初始化 X 渠道
                </button>
              ) : null}

              <button
                type="button"
                onClick={() =>
                  activeNav === 'sources'
                    ? setShowAddSource((v) => !v)
                    : setShowIngest((v) => !v)
                }
                className="inline-flex items-center gap-1 rounded-lg ghostops-primary-shadow bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{activeNav === 'sources' ? '新增采集源' : '投喂素材'}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Ingest Drawer */}
          {showIngest ? (() => {
            const ingestMeta = INGEST_FORM_META[sourcePlatform] ?? INGEST_FORM_META.manual;
            return (
            <div className="mt-5 rounded-2xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    素材来源平台
                  </span>
                  <select
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    value={sourcePlatform}
                    onChange={(e) => setSourcePlatform(e.target.value)}
                  >
                    <option value="xiaohongshu">小红书笔记</option>
                    <option value="telegram">Telegram 消息</option>
                    <option value="rss">RSS 文章</option>
                    <option value="manual">手动灵感</option>
                  </select>
                </label>
                <label className="space-y-1 md:col-span-3">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    {ingestMeta.urlLabel}
                  </span>
                  <input
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    placeholder={ingestMeta.urlPlaceholder}
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                  {ingestMeta.textLabel}
                </span>
                <textarea
                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                  rows={3}
                  placeholder={ingestMeta.textPlaceholder}
                  value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                />
              </label>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIngest(false)}
                  className="rounded-lg px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddMaterial()}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                >
                  写入素材池
                </button>
              </div>
            </div>
            );
          })() : null}

          {showAddSource && activeNav === 'sources' ? (() => {
            const srcMeta = SOURCE_FORM_META[newSourcePlatform];
            return (
            <div className="mt-5 rounded-2xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    采集平台
                  </span>
                  <select
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    value={newSourcePlatform}
                    onChange={(e) => {
                      const next = e.target.value as 'telegram' | 'xiaohongshu' | 'rss';
                      setNewSourcePlatform(next);
                      setNewSourceIdentifier('');
                      if (next !== 'telegram') setNewSourceMinHeat('');
                    }}
                  >
                    <option value="telegram">Telegram 频道 + 关键词</option>
                    <option value="rss">RSS / Atom 订阅</option>
                    <option value="xiaohongshu">小红书 (RSSHub)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    {srcMeta.nameLabel}
                  </span>
                  <input
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    placeholder={srcMeta.namePlaceholder}
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                  />
                </label>
                <label className="space-y-1 md:col-span-2">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    {srcMeta.idLabel}
                  </span>
                  <input
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    placeholder={srcMeta.idPlaceholder}
                    value={newSourceIdentifier}
                    onChange={(e) => setNewSourceIdentifier(e.target.value)}
                  />
                </label>
              </div>
              <div className="grid gap-3 md:grid-cols-4">
                <label className="space-y-1 md:col-span-2">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    {srcMeta.kwLabel}
                  </span>
                  <input
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    placeholder={srcMeta.kwPlaceholder}
                    value={newSourceKeywords}
                    onChange={(e) => setNewSourceKeywords(e.target.value)}
                  />
                </label>
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                    排除词（可选）
                  </span>
                  <input
                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                    placeholder={srcMeta.excludePlaceholder}
                    value={newSourceExcludeKeywords}
                    onChange={(e) => setNewSourceExcludeKeywords(e.target.value)}
                  />
                </label>
                {newSourcePlatform === 'telegram' ? (
                  <label className="space-y-1">
                    <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                      最低热度分（可选）
                    </span>
                    <input
                      type="number"
                      min={0}
                      className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                      placeholder="默认 0，按浏览/转发计算"
                      value={newSourceMinHeat}
                      onChange={(e) => setNewSourceMinHeat(e.target.value)}
                    />
                  </label>
                ) : (
                  <div className="flex items-end pb-2 text-[11px] text-[var(--ghostops-ink-muted)]">
                    命中任意关键词即入池
                  </div>
                )}
              </div>
              <p className="text-[11px] text-[var(--ghostops-ink-muted)]">{srcMeta.hint}</p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSource(false)}
                  className="rounded-lg px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddSource()}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                >
                  保存采集源
                </button>
              </div>
            </div>
            );
          })() : null}

          {/* Main View Content */}
          <div className="mt-6 flex-1">
            {activeNav === 'overview' ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: '待重组素材', value: overview?.materialsPending ?? 0, accent: 'text-[var(--ghostops-ink)]' },
                  { label: '待审批草稿', value: overview?.draftsPendingReview ?? 0, accent: 'text-[#F27474]' },
                  { label: '已排期', value: overview?.draftsScheduled ?? 0, accent: 'text-primary' },
                  { label: '已发布', value: overview?.draftsPublished ?? 0, accent: 'text-[#2AC769]' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.10)]"
                  >
                    <p className="text-xs font-medium text-[var(--ghostops-ink-muted)]">{stat.label}</p>
                    <p className={`mt-2 text-3xl font-bold tracking-tight ${stat.accent}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {activeNav === 'drafts' ? (
              <div>
                {/* Table Header Row matching reference image */}
                <div className="hidden lg:grid grid-cols-[56px_minmax(96px,1.1fr)_minmax(0,2fr)_88px_46px_74px_68px] gap-2 xl:gap-3 px-4 xl:px-5 pb-3 text-[12px] font-semibold text-[var(--ghostops-ink)]">
                  <span>编号 ▾</span>
                  <span>渠道</span>
                  <span>内容预览</span>
                  <span>排期时间 ▾</span>
                  <span>风险 ▾</span>
                  <span>状态</span>
                  <span className="text-right">操作</span>
                </div>

                {filteredDrafts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    暂无草稿，点击右上角 <strong>投喂素材</strong> 或前往 <strong>素材池</strong> 一键重组。
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredDrafts.map((draft) => {
                      const isSelected = selectedId === draft.id;
                      const isExpanded = expandedId === draft.id;
                      const isEditing = editingDraftId === draft.id;
                      const status = STATUS_META[draft.status] ?? STATUS_META.draft;

                      return (
                        <div key={draft.id} className="space-y-2">
                          {/* Row Card — active row protrudes outside right edge like reference image */}
                          <div
                            onClick={() => setSelectedId(draft.id)}
                            className={`cursor-pointer rounded-xl px-4 xl:px-5 py-3.5 grid grid-cols-1 lg:grid-cols-[56px_minmax(96px,1.1fr)_minmax(0,2fr)_88px_46px_74px_68px] gap-2.5 lg:gap-2 xl:gap-3 items-center min-w-0 w-full transition-all duration-200 ${
                              isSelected
                                ? 'relative z-20 ghostops-active-row-shadow bg-primary text-white'
                                : 'bg-[var(--ghostops-row)] text-[var(--ghostops-ink-sub)] border border-[var(--ghostops-border-soft)] hover:border-primary/35 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)]'
                            }`}
                          >
                            <span
                              className={`text-[12px] font-medium ${
                                isSelected ? 'text-white/95' : 'text-[var(--ghostops-ink-sub)]'
                              }`}
                            >
                              {shortId(draft.id)}
                            </span>

                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-[11px] font-bold ${
                                  isSelected
                                    ? 'bg-white/20 text-white ring-2 ring-white/30'
                                    : 'bg-[var(--ghostops-pill)] text-primary'
                                }`}
                              >
                                {platformInitials(draft.channelPlatform)}
                              </span>
                              <span
                                className={`truncate text-[13px] font-medium ${
                                  isSelected ? 'text-white' : 'text-[var(--ghostops-ink)]'
                                }`}
                              >
                                {draft.channelName}
                              </span>
                            </div>

                            <p
                              className={`truncate text-[12px] ${
                                isSelected ? 'text-white/90' : 'text-[var(--ghostops-ink-muted)]'
                              }`}
                            >
                              {String(draft.mainText ?? '').replace(/\s+/g, ' ')}
                            </p>

                            <span
                              className={`text-[12px] ${
                                isSelected ? 'text-white/90' : 'text-[var(--ghostops-ink-muted)]'
                              }`}
                            >
                              {formatShortDate(draft.scheduledAt ?? draft.createdAt)}
                            </span>

                            <span
                              className={`text-[12px] font-semibold ${
                                isSelected ? 'text-white' : 'text-[var(--ghostops-ink)]'
                              }`}
                            >
                              {RISK_LABEL[draft.riskLevel] ?? draft.riskLevel}
                            </span>

                            <span
                              className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                isSelected ? 'text-[#7EF7D4]' : status.text
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  isSelected
                                    ? 'bg-[#3BF4C5] shadow-[0_0_8px_#3BF4C5]'
                                    : status.dot
                                }`}
                              />
                              {status.label}
                            </span>

                            {/* Action Icons: Gear + Down Chevron matching reference image */}
                            <div
                              className="flex items-center justify-end gap-1.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                title={
                                  draft.status === 'pending_review' || draft.status === 'draft'
                                    ? '通过并排期'
                                    : '编辑 / 发布'
                                }
                                onClick={() => {
                                  if (draft.status === 'pending_review' || draft.status === 'draft') {
                                    void handleApprove(draft.id);
                                  } else if (draft.status === 'scheduled' || draft.status === 'approved') {
                                    void handlePublish(draft.id);
                                  } else {
                                    setExpandedId(isExpanded ? null : draft.id);
                                  }
                                }}
                                className={`h-7 w-7 rounded-full flex items-center justify-center transition ${
                                  isSelected
                                    ? 'bg-white/20 text-white hover:bg-white/30'
                                    : 'text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)]'
                                }`}
                              >
                                <Settings className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                title="展开详情"
                                onClick={() => setExpandedId(isExpanded ? null : draft.id)}
                                className={`h-7 w-7 rounded-full flex items-center justify-center transition ${
                                  isSelected
                                    ? 'bg-white/20 text-white hover:bg-white/30'
                                    : 'text-[var(--ghostops-ink)] hover:bg-[var(--ghostops-surface)]'
                                }`}
                              >
                                <ChevronDown
                                  className={`h-3.5 w-3.5 transition-transform ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          {/* Expanded Detail / Inline Edit Panel */}
                          {isExpanded ? (
                            <div className="mx-2 rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-4 text-xs text-[var(--ghostops-ink)] space-y-3">
                              {isEditing ? (
                                <div className="space-y-2.5">
                                  <textarea
                                    className="w-full rounded-lg border border-slate-200 bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                    rows={4}
                                    value={editMainText}
                                    onChange={(e) => setEditMainText(e.target.value)}
                                  />
                                  <input
                                    className="w-full rounded-lg border border-slate-200 bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                    placeholder="首评互动引导文案（CTA）"
                                    value={editCta}
                                    onChange={(e) => setEditCta(e.target.value)}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingDraftId(null)}
                                      className="rounded-lg px-3 py-1.5 text-slate-500 hover:bg-slate-200/60"
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEdit(draft.id)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 font-semibold text-white"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      保存
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-[var(--ghostops-ink)]">
                                    {draft.mainText}
                                  </p>
                                  {draft.firstCommentCta ? (
                                    <p className="text-slate-500">
                                      首评互动 CTA：{draft.firstCommentCta}
                                    </p>
                                  ) : null}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                                    <span className="text-slate-400">
                                      CLI: {draft.cliProvider}
                                      {draft.riskReason ? ` · ${draft.riskReason}` : ''}
                                    </span>
                                    <div className="flex flex-wrap items-center gap-3">
                                      {draft.status === 'pending_review' || draft.status === 'draft' ? (
                                        <button
                                          type="button"
                                          onClick={() => void handleApprove(draft.id)}
                                          className="font-semibold text-primary hover:underline"
                                        >
                                          通过并排期
                                        </button>
                                      ) : null}
                                      {draft.status === 'scheduled' || draft.status === 'approved' ? (
                                        <button
                                          type="button"
                                          onClick={() => void handlePublish(draft.id)}
                                          className="font-semibold text-[#2AC769] hover:underline"
                                        >
                                          演练发布
                                        </button>
                                      ) : null}
                                      {draft.status !== 'published' && draft.status !== 'rejected' ? (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() => handleStartEdit(draft)}
                                            className="inline-flex items-center gap-1 text-[var(--ghostops-ink-sub)] hover:text-primary"
                                          >
                                            <Pencil className="h-3 w-3" />
                                            编辑
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => void handleReremix(draft.id)}
                                            className="inline-flex items-center gap-1 text-primary hover:underline"
                                          >
                                            <RotateCw className="h-3 w-3" />
                                            换一版
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => void handleReject(draft.id)}
                                            className="text-[#F27474] hover:underline"
                                          >
                                            驳回
                                          </button>
                                        </>
                                      ) : null}
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : null}

            {activeNav === 'materials' ? (
              <div className="space-y-3">
                {filteredMaterials.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    素材池为空，点击右上角 <strong>投喂素材</strong> 添加第一条热点素材。
                  </div>
                ) : (
                  filteredMaterials.map((item) => {
                    const isEditing = editingMaterialId === item.id;
                    const editMeta = INGEST_FORM_META[editMatPlatform] ?? INGEST_FORM_META.manual;
                    return (
                      <div
                        key={item.id}
                        className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] px-5 py-3.5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] space-y-3"
                      >
                        {isEditing ? (
                          <div className="space-y-3">
                            <div className="grid gap-3 md:grid-cols-4">
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  素材来源平台
                                </span>
                                <select
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  value={editMatPlatform}
                                  onChange={(e) => setEditMatPlatform(e.target.value)}
                                >
                                  <option value="xiaohongshu">小红书笔记</option>
                                  <option value="telegram">Telegram 消息</option>
                                  <option value="rss">RSS 文章</option>
                                  <option value="manual">手动灵感</option>
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  热度分
                                </span>
                                <input
                                  type="number"
                                  min={0}
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  value={editMatHeat}
                                  onChange={(e) => setEditMatHeat(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  素材状态
                                </span>
                                <select
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  value={editMatStatus}
                                  onChange={(e) =>
                                    setEditMatStatus(
                                      e.target.value as 'pending' | 'remixed' | 'ignored',
                                    )
                                  }
                                >
                                  <option value="pending">待处理 (pending)</option>
                                  <option value="remixed">已重组 (remixed)</option>
                                  <option value="ignored">已忽略 (ignored)</option>
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  {editMeta.urlLabel}
                                </span>
                                <input
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  placeholder={editMeta.urlPlaceholder}
                                  value={editMatUrl}
                                  onChange={(e) => setEditMatUrl(e.target.value)}
                                />
                              </label>
                            </div>
                            <label className="block space-y-1">
                              <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                {editMeta.textLabel}
                              </span>
                              <textarea
                                className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                rows={3}
                                placeholder={editMeta.textPlaceholder}
                                value={editMatText}
                                onChange={(e) => setEditMatText(e.target.value)}
                              />
                            </label>
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMaterialId(null)}
                                className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleSaveEditMaterial(item.id)}
                                className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white"
                              >
                                <Check className="h-3.5 w-3.5" />
                                保存
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col md:flex-row md:items-center gap-4">
                            <span className="h-8 w-8 shrink-0 rounded-full bg-[var(--ghostops-pill)] text-primary flex items-center justify-center text-xs font-bold">
                              {platformInitials(item.sourcePlatform)}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 text-xs text-[var(--ghostops-ink-muted)]">
                                <span className="font-semibold text-[var(--ghostops-ink)]">
                                  {item.sourcePlatform}
                                </span>
                                <span>· 热度 {item.heatScore}</span>
                                <span>· {item.status}</span>
                              </div>
                              <p className="mt-1 text-xs text-[var(--ghostops-ink-sub)] line-clamp-2">
                                {item.rawText}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditMaterial(item)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ghostops-border)] px-3 py-1.5 text-xs font-medium text-[var(--ghostops-ink-sub)] hover:border-primary/40 hover:text-primary transition"
                              >
                                <Pencil className="h-3 w-3" />
                                编辑
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleRemix(item.id)}
                                className="rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition"
                              >
                                AI CLI 重组
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {activeNav === 'channels' ? (
              <div className="grid gap-4 md:grid-cols-2">
                {!Array.isArray(channels) || channels.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateChannel()}
                    className="rounded-2xl border border-dashed border-primary/40 py-10 text-sm font-medium text-primary hover:bg-primary/10"
                  >
                    + 初始化示例 X 渠道
                  </button>
                ) : (
                  channels.map((ch, idx) => {
                    const quota = typeof ch.dailyQuota === 'number' ? ch.dailyQuota : 4;
                    const isEditing = editingChannelId === ch.id;
                    return (
                      <div
                        key={ch.id ?? idx}
                        className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] p-5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] space-y-3"
                      >
                        {isEditing ? (
                          <div className="space-y-3">
                            <div className="grid gap-2.5 sm:grid-cols-2">
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  渠道名称
                                </span>
                                <input
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChName}
                                  onChange={(e) => setEditChName(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  账号 Handle
                                </span>
                                <input
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChHandle}
                                  onChange={(e) => setEditChHandle(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  发布平台
                                </span>
                                <select
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChPlatform}
                                  onChange={(e) => setEditChPlatform(e.target.value)}
                                >
                                  <option value="x">X (Twitter)</option>
                                  <option value="xiaohongshu">小红书</option>
                                  <option value="telegram">Telegram 频道</option>
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  运行模式
                                </span>
                                <select
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChRunMode}
                                  onChange={(e) =>
                                    setEditChRunMode(
                                      e.target.value as 'draft' | 'approve' | 'auto',
                                    )
                                  }
                                >
                                  <option value="draft">仅草稿</option>
                                  <option value="approve">需审批</option>
                                  <option value="auto">全自动（仅低风险）</option>
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  活跃开始时间 (HH:MM)
                                </span>
                                <input
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChWindowStart}
                                  onChange={(e) => setEditChWindowStart(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  活跃结束时间 (HH:MM)
                                </span>
                                <input
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChWindowEnd}
                                  onChange={(e) => setEditChWindowEnd(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  每日配额 (1–50)
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={50}
                                  className="w-full rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2.5 py-1.5 text-xs outline-none"
                                  value={editChDailyQuota}
                                  onChange={(e) => setEditChDailyQuota(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  最小间隔 / 抖动（分钟）
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={5}
                                    max={1440}
                                    className="w-1/2 rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2 py-1.5 text-xs outline-none"
                                    value={editChMinInterval}
                                    onChange={(e) => setEditChMinInterval(e.target.value)}
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    max={180}
                                    className="w-1/2 rounded-lg border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-2 py-1.5 text-xs outline-none"
                                    value={editChJitter}
                                    onChange={(e) => setEditChJitter(e.target.value)}
                                  />
                                </div>
                              </label>
                            </div>
                            <div className="flex items-center justify-between pt-1">
                              <label className="inline-flex items-center gap-2 text-xs text-[var(--ghostops-ink-sub)] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editChEnabled}
                                  onChange={(e) => setEditChEnabled(e.target.checked)}
                                />
                                <span>启用该渠道</span>
                              </label>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingChannelId(null)}
                                  className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditChannel(ch.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  保存
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-semibold text-[var(--ghostops-ink)] truncate">
                                    {ch.name || '未命名渠道'}
                                  </p>
                                  {ch.enabled === false ? (
                                    <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] text-slate-400">
                                      已停用
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs text-[var(--ghostops-ink-muted)] truncate">
                                  {String(ch.platform ?? 'x').toUpperCase()} ·{' '}
                                  {ch.handle || '@channel'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleStartEditChannel(ch)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--ghostops-border)] px-2.5 py-1 text-xs font-medium text-[var(--ghostops-ink-sub)] hover:border-primary/40 hover:text-primary transition"
                                >
                                  <Pencil className="h-3 w-3" />
                                  编辑
                                </button>
                                <select
                                  className="rounded-full bg-[var(--ghostops-pill)] px-3 py-1 text-xs font-semibold text-primary outline-none"
                                  value={ch.runMode ?? 'approve'}
                                  onChange={(e) =>
                                    void handleUpdateChannel(ch.id, {
                                      runMode: e.target.value as 'draft' | 'approve' | 'auto',
                                    })
                                  }
                                >
                                  <option value="draft">仅草稿</option>
                                  <option value="approve">需审批</option>
                                  <option value="auto">全自动</option>
                                </select>
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ghostops-ink-muted)]">
                              <span>
                                活跃窗口 {ch.activeWindowStart ?? '09:30'}–
                                {ch.activeWindowEnd ?? '23:30'} · 间隔{' '}
                                {ch.minIntervalMinutes ?? 90} 分 · 抖动 ±{ch.jitterMinutes ?? 25} 分
                              </span>
                              <div className="flex items-center gap-1.5">
                                <span>每日配额</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateChannel(ch.id, {
                                      dailyQuota: Math.max(1, quota - 1),
                                    })
                                  }
                                  className="h-6 w-6 rounded border border-[var(--ghostops-border)] text-[var(--ghostops-ink-sub)] hover:bg-[var(--ghostops-surface)]"
                                >
                                  -
                                </button>
                                <span className="w-5 text-center font-semibold text-[var(--ghostops-ink)]">
                                  {quota}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleUpdateChannel(ch.id, {
                                      dailyQuota: Math.min(20, quota + 1),
                                    })
                                  }
                                  className="h-6 w-6 rounded border border-[var(--ghostops-border)] text-[var(--ghostops-ink-sub)] hover:bg-[var(--ghostops-surface)]"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {activeNav === 'sources' ? (
              <div className="space-y-3">
                {!Array.isArray(sources) || sources.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    暂未配置采集源，点击右上角 <strong>新增采集源</strong> 添加 RSS 或 Telegram 频道。
                  </div>
                ) : (
                  sources.map((src, idx) => {
                    const cfg = (src.configJson ?? {}) as Record<string, unknown>;
                    const kws = Array.isArray(cfg.keywords)
                      ? cfg.keywords.map((k) => String(k))
                      : [];
                    const exKws = Array.isArray(cfg.excludeKeywords)
                      ? cfg.excludeKeywords.map((k) => String(k))
                      : [];
                    const minHeat =
                      typeof cfg.minHeatScore === 'number' && cfg.minHeatScore > 0
                        ? cfg.minHeatScore
                        : null;
                    const isEditing = editingSourceId === src.id;
                    const editSrcMeta = SOURCE_FORM_META[editSrcPlatform];
                    return (
                      <div
                        key={src.id ?? idx}
                        className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] px-5 py-3.5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] space-y-3"
                      >
                        {isEditing ? (
                          <div className="space-y-3">
                            <div className="grid gap-3 md:grid-cols-4">
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  采集平台
                                </span>
                                <select
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  value={editSrcPlatform}
                                  onChange={(e) => {
                                    const next = e.target.value as
                                      | 'telegram'
                                      | 'xiaohongshu'
                                      | 'rss';
                                    setEditSrcPlatform(next);
                                    if (next !== 'telegram') setEditSrcMinHeat('');
                                  }}
                                >
                                  <option value="telegram">Telegram 频道 + 关键词</option>
                                  <option value="rss">RSS / Atom 订阅</option>
                                  <option value="xiaohongshu">小红书 (RSSHub)</option>
                                </select>
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  {editSrcMeta.nameLabel}
                                </span>
                                <input
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  placeholder={editSrcMeta.namePlaceholder}
                                  value={editSrcName}
                                  onChange={(e) => setEditSrcName(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1 md:col-span-2">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  {editSrcMeta.idLabel}
                                </span>
                                <input
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  placeholder={editSrcMeta.idPlaceholder}
                                  value={editSrcIdentifier}
                                  onChange={(e) => setEditSrcIdentifier(e.target.value)}
                                />
                              </label>
                            </div>
                            <div className="grid gap-3 md:grid-cols-4">
                              <label className="space-y-1 md:col-span-2">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  {editSrcMeta.kwLabel}
                                </span>
                                <input
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  placeholder={editSrcMeta.kwPlaceholder}
                                  value={editSrcKeywords}
                                  onChange={(e) => setEditSrcKeywords(e.target.value)}
                                />
                              </label>
                              <label className="space-y-1">
                                <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                  排除词（可选）
                                </span>
                                <input
                                  className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                  placeholder={editSrcMeta.excludePlaceholder}
                                  value={editSrcExcludeKeywords}
                                  onChange={(e) => setEditSrcExcludeKeywords(e.target.value)}
                                />
                              </label>
                              {editSrcPlatform === 'telegram' ? (
                                <label className="space-y-1">
                                  <span className="block text-[11px] font-medium text-[var(--ghostops-ink-muted)]">
                                    最低热度分（可选）
                                  </span>
                                  <input
                                    type="number"
                                    min={0}
                                    className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                                    placeholder="默认 0"
                                    value={editSrcMinHeat}
                                    onChange={(e) => setEditSrcMinHeat(e.target.value)}
                                  />
                                </label>
                              ) : (
                                <div className="flex items-end pb-2 text-[11px] text-[var(--ghostops-ink-muted)]">
                                  命中任意关键词即入池
                                </div>
                              )}
                            </div>
                            <div className="flex items-center justify-between pt-1">
                              <label className="inline-flex items-center gap-2 text-xs text-[var(--ghostops-ink-sub)] cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={editSrcEnabled}
                                  onChange={(e) => setEditSrcEnabled(e.target.checked)}
                                />
                                <span>启用自动采集</span>
                              </label>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingSourceId(null)}
                                  className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSaveEditSource(src.id)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  保存
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between gap-4">
                            <div className="min-w-0 space-y-1.5">
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="text-sm font-semibold text-[var(--ghostops-ink)] truncate">
                                    {src.name || '未命名采集源'}
                                  </p>
                                  {src.enabled === false ? (
                                    <span className="rounded bg-slate-500/15 px-1.5 py-0.5 text-[10px] text-slate-400">
                                      已停用
                                    </span>
                                  ) : null}
                                </div>
                                <p className="text-xs text-[var(--ghostops-ink-muted)] truncate">
                                  {src.platform ?? 'rss'} · {src.identifier ?? ''}
                                  {minHeat ? ` · 最低热度 ${minHeat}` : ''}
                                </p>
                              </div>
                              {kws.length > 0 || exKws.length > 0 ? (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {kws.map((kw) => (
                                    <span
                                      key={`kw-${kw}`}
                                      className="rounded-md bg-[var(--ghostops-pill)] px-2 py-0.5 text-[11px] font-medium text-primary"
                                    >
                                      关键词: {kw}
                                    </span>
                                  ))}
                                  {exKws.map((kw) => (
                                    <span
                                      key={`ex-${kw}`}
                                      className="rounded-md bg-rose-500/10 px-2 py-0.5 text-[11px] font-medium text-[#F27474]"
                                    >
                                      排除: {kw}
                                    </span>
                                  ))}
                                </div>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditSource(src)}
                                className="inline-flex items-center gap-1 rounded-lg border border-[var(--ghostops-border)] px-3 py-1.5 text-xs font-medium text-[var(--ghostops-ink-sub)] hover:border-primary/40 hover:text-primary transition"
                              >
                                <Pencil className="h-3 w-3" />
                                编辑
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleCollectSource(src.id)}
                                className="rounded-lg border border-primary/35 px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
                              >
                                立即采集
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : null}

            {activeNav === 'logs' ? (
              <div className="space-y-2.5">
                {logs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    暂无运行日志。
                  </div>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] px-4 py-3 flex items-center justify-between gap-4 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            log.status === 'ok' ? 'bg-[#2AC769]' : 'bg-[#F27474]'
                          }`}
                        />
                        <span className="font-semibold text-[var(--ghostops-ink)] shrink-0">{log.action}</span>
                        <span className="text-[var(--ghostops-ink-muted)] truncate">
                          {JSON.stringify(log.detailJson)}
                        </span>
                      </div>
                      <span className="shrink-0 text-[var(--ghostops-ink-muted)]">
                        {formatShortDate(log.createdAt)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            ) : null}
            {activeNav === 'guide' ? (
              <div className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  {[
                    {
                      step: '01',
                      title: '配置发布渠道',
                      desc: '先在「渠道管理」初始化或添加 X 等目标账号，设置每日配额、活跃时间窗口以及运行模式（仅草稿 / 需审批 / 全自动）。',
                      actionLabel: '前往渠道管理',
                      target: 'channels' as NavKey,
                    },
                    {
                      step: '02',
                      title: '收集热点素材',
                      desc: '点击右上角「投喂素材」手动粘贴内容，或在「采集源」添加 RSS / Telegram 频道并点「立即采集」，系统会自动指纹去重入池。',
                      actionLabel: '前往采集源',
                      target: 'sources' as NavKey,
                    },
                    {
                      step: '03',
                      title: 'AI CLI 一键重组',
                      desc: '进入「素材池」，在顶部选择 AI 引擎（测试选 mock，实操选 claude / codex / gemini），点击「AI CLI 重组」自动生成正文、首评 CTA 与风控评级。',
                      actionLabel: '前往素材池',
                      target: 'materials' as NavKey,
                    },
                    {
                      step: '04',
                      title: '审批排期与发布',
                      desc: '在「发布队列」展开草稿，可随时编辑、点「换一版」重写、点「通过并排期」生成防检测随机发布时间，或点「演练发布」安全测试。',
                      actionLabel: '前往发布队列',
                      target: 'drafts' as NavKey,
                    },
                  ].map((item) => (
                    <div
                      key={item.step}
                      className="rounded-2xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] p-5 shadow-[0_6px_24px_-14px_rgba(15,23,42,0.10)] flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ghostops-pill)] text-xs font-bold text-primary">
                            {item.step}
                          </span>
                          <h2 className="text-sm font-semibold text-[var(--ghostops-ink)]">
                            {item.title}
                          </h2>
                        </div>
                        <p className="text-xs leading-relaxed text-[var(--ghostops-ink-muted)]">
                          {item.desc}
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => setActiveNav(item.target)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                        >
                          <span>{item.actionLabel}</span>
                          <ChevronRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="rounded-2xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-5 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[var(--ghostops-ink)]">实用小贴士</h3>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-[var(--ghostops-ink-muted)] list-disc pl-4">
                    <li>
                      <strong className="text-[var(--ghostops-ink)]">默认安全演练：</strong>
                      页面内的「演练发布」只模拟流程，不会直接发到外网；确认文案与节奏满意后再开启真实发布。
                    </li>
                    <li>
                      <strong className="text-[var(--ghostops-ink)]">Telegram 手机审稿：</strong>
                      在 <code className="rounded bg-[var(--ghostops-row)] px-1 py-0.5 text-[11px] text-[var(--ghostops-ink)]">server/.env</code> 配好 Bot Token 后，支持在 TG 卡片一键点通过、换一版或驳回，转发链接也能自动入池。
                    </li>
                    <li>
                      <strong className="text-[var(--ghostops-ink)]">全自动托管运行：</strong>
                      终端执行 <code className="rounded bg-[var(--ghostops-row)] px-1 py-0.5 text-[11px] text-[var(--ghostops-ink)]">npm run dev:all</code> 可同时启动前后端与守护进程，定时完成采集、重组、推送审批与到点发布。
                    </li>
                  </ul>
                </div>
              </div>
            ) : null}
          </div>

          {/* Bottom Pagination Footer matching reference image */}
          <footer className="mt-8 pt-4 flex items-center justify-between text-[12px] text-[var(--ghostops-ink-muted)]">
            <span>
              {canPaginate
                ? `显示第 ${String(rangeStart).padStart(2, '0')}-${String(rangeEnd).padStart(2, '0')} 条，共 ${activeTotal} 条`
                : `GhostOps · ${cliProvider}`}
            </span>
            {canPaginate ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => changePage(activePage - 1)}
                  className="p-1 text-[var(--ghostops-ink)] disabled:text-slate-300"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {Array.from({ length: Math.min(5, activeTotalPages) }, (_, i) => i + 1).map(
                  (num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => changePage(num)}
                      className={`px-1.5 text-[12px] ${
                        num === activePage
                          ? 'font-bold text-[var(--ghostops-ink)]'
                          : 'text-[var(--ghostops-ink-muted)]/70 hover:text-slate-500'
                      }`}
                    >
                      {num}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  disabled={activePage >= activeTotalPages}
                  onClick={() => changePage(activePage + 1)}
                  className="p-1 text-[var(--ghostops-ink)] disabled:text-slate-300"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : null}
          </footer>
        </main>
      </div>
    </div>
  );
}
