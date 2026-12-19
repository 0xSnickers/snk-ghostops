import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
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

type NavKey = 'overview' | 'drafts' | 'materials' | 'channels' | 'sources' | 'logs';
type DraftTab = 'all' | 'scheduled' | 'pending_review' | 'published';

const PAGE_LIMIT = 12;

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: typeof LayoutGrid }> = [
  { key: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { key: 'drafts', label: 'Queue', icon: ListOrdered },
  { key: 'materials', label: 'Materials', icon: Sparkles },
  { key: 'channels', label: 'Channels', icon: Radio },
  { key: 'sources', label: 'Sources', icon: Rss },
  { key: 'logs', label: 'Logs', icon: ScrollText },
];

const DRAFT_TABS: Array<{ key: DraftTab; label: string }> = [
  { key: 'all', label: 'All drafts' },
  { key: 'scheduled', label: 'Scheduled' },
  { key: 'pending_review', label: 'Pending' },
  { key: 'published', label: 'Published' },
];

const STATUS_META: Record<PostDraft['status'], { label: string; dot: string; text: string }> = {
  draft: { label: 'Draft', dot: 'bg-slate-400', text: 'text-slate-400' },
  pending_review: { label: 'Pending', dot: 'bg-[#F27474]', text: 'text-[#F27474]' },
  approved: { label: 'Approved', dot: 'bg-sky-500', text: 'text-sky-600' },
  scheduled: { label: 'Scheduled', dot: 'bg-[#2AC769]', text: 'text-[#2AC769]' },
  published: { label: 'Published', dot: 'bg-[#8E95A9]', text: 'text-[#8E95A9]' },
  rejected: { label: 'Rejected', dot: 'bg-slate-300', text: 'text-slate-400' },
  failed: { label: 'Failed', dot: 'bg-red-500', text: 'text-red-500' },
};

const RISK_LABEL: Record<PostDraft['riskLevel'], string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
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
  if (!iso) return 'Unscheduled';
  const d = new Date(iso);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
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

  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [cliProvider, setCliProvider] = useState<'mock' | 'claude' | 'codex' | 'gemini'>('mock');

  const [sourcePlatform, setSourcePlatform] = useState('xiaohongshu');
  const [sourceUrl, setSourceUrl] = useState('');
  const [rawText, setRawText] = useState('');

  const [newSourceName, setNewSourceName] = useState('');
  const [newSourcePlatform, setNewSourcePlatform] = useState<'telegram' | 'xiaohongshu' | 'rss'>(
    'rss',
  );
  const [newSourceIdentifier, setNewSourceIdentifier] = useState('');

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

  const handleAddSource = async () => {
    if (!newSourceName.trim() || !newSourceIdentifier.trim()) return;
    setError(null);
    try {
      await createSource({
        name: newSourceName.trim(),
        platform: newSourcePlatform,
        sourceType: newSourcePlatform === 'rss' ? 'feed' : 'channel',
        identifier: newSourceIdentifier.trim(),
        enabled: true,
        configJson:
          newSourcePlatform === 'xiaohongshu' && newSourceIdentifier.startsWith('http')
            ? { rssUrl: newSourceIdentifier.trim() }
            : {},
      });
      setNewSourceName('');
      setNewSourceIdentifier('');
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
      title: 'Dashboard',
      subtitle: `${overview?.channelsActive ?? 0} active channels · ${overview?.sourcesActive ?? 0} sources`,
    },
    drafts: { title: 'Queue', subtitle: `${draftsTotal} drafts found` },
    materials: { title: 'Materials', subtitle: `${materialsTotal} materials found` },
    channels: { title: 'Channels', subtitle: `${channels.length} accounts connected` },
    sources: { title: 'Sources', subtitle: `${sources.length} feeds configured` },
    logs: { title: 'Logs', subtitle: `${logs.length} recent events` },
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
      <div className="relative w-full max-w-[1260px] min-h-[740px] ghostops-window-shadow rounded-[28px] bg-[var(--ghostops-panel)] flex flex-col lg:flex-row overflow-visible">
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
            <span className="underline underline-offset-4 decoration-white/40">RedNote</span>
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
                title="Pending reviews"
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
                title="Search"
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
                    Refresh data {loading ? '...' : ''}
                  </button>
                  <button
                    type="button"
                    onClick={() => void signOut()}
                    className="w-full rounded-lg px-2.5 py-2 text-left text-rose-500 hover:bg-rose-500/10 flex items-center gap-1.5"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sign out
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
                placeholder="Search content, platform, or channel..."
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
                <span className="font-semibold text-[var(--ghostops-ink)]">To</span>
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
                  + Init X Channel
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
                <span>{activeNav === 'sources' ? 'Add Source' : 'Add Material'}</span>
              </button>
            </div>
          </div>

          {/* Collapsible Ingest Drawer */}
          {showIngest ? (
            <div className="mt-5 rounded-2xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <select
                  className="rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                  value={sourcePlatform}
                  onChange={(e) => setSourcePlatform(e.target.value)}
                >
                  <option value="xiaohongshu">小红书</option>
                  <option value="telegram">Telegram</option>
                  <option value="rss">RSS</option>
                  <option value="manual">手动</option>
                </select>
                <input
                  className="rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none md:col-span-3"
                  placeholder="原帖链接（可选，自动参与指纹去重）"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                />
              </div>
              <textarea
                className="w-full rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                rows={3}
                placeholder="粘贴热点文案、观点摘要或笔记内容..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIngest(false)}
                  className="rounded-lg px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddMaterial()}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Save to Pool
                </button>
              </div>
            </div>
          ) : null}

          {showAddSource && activeNav === 'sources' ? (
            <div className="mt-5 rounded-2xl border border-[var(--ghostops-border)] bg-[var(--ghostops-surface)] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <input
                  className="rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                  placeholder="采集源名称"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                />
                <select
                  className="rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none"
                  value={newSourcePlatform}
                  onChange={(e) =>
                    setNewSourcePlatform(e.target.value as 'telegram' | 'xiaohongshu' | 'rss')
                  }
                >
                  <option value="rss">RSS / RSSHub</option>
                  <option value="telegram">Telegram 频道</option>
                  <option value="xiaohongshu">小红书 (RSSHub URL)</option>
                </select>
                <input
                  className="rounded-xl border border-[var(--ghostops-border)] bg-[var(--ghostops-row)] text-[var(--ghostops-ink)] px-3 py-2 text-xs outline-none md:col-span-2"
                  placeholder="频道 @username 或 RSS Feed URL"
                  value={newSourceIdentifier}
                  onChange={(e) => setNewSourceIdentifier(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSource(false)}
                  className="rounded-lg px-3.5 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddSource()}
                  className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-white"
                >
                  Save Source
                </button>
              </div>
            </div>
          ) : null}

          {/* Main View Content */}
          <div className="mt-6 flex-1">
            {activeNav === 'overview' ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Pending Materials', value: overview?.materialsPending ?? 0, accent: 'text-[var(--ghostops-ink)]' },
                  { label: 'Pending Review', value: overview?.draftsPendingReview ?? 0, accent: 'text-[#F27474]' },
                  { label: 'Scheduled', value: overview?.draftsScheduled ?? 0, accent: 'text-primary' },
                  { label: 'Published', value: overview?.draftsPublished ?? 0, accent: 'text-[#2AC769]' },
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
                <div className="hidden lg:grid grid-cols-[68px_136px_minmax(140px,1fr)_102px_60px_92px_76px] gap-3 px-5 pb-3 text-[12px] font-semibold text-[var(--ghostops-ink)]">
                  <span>Id ▾</span>
                  <span>Channel</span>
                  <span>Content</span>
                  <span>Date ▾</span>
                  <span>Risk ▾</span>
                  <span>Status</span>
                  <span className="text-right">Action</span>
                </div>

                {filteredDrafts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    No drafts yet. Click <strong>Add Material</strong> or open <strong>Materials</strong> to remix one.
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
                            className={`cursor-pointer rounded-xl px-5 py-3.5 grid grid-cols-1 lg:grid-cols-[68px_136px_minmax(140px,1fr)_102px_60px_92px_76px] gap-2.5 lg:gap-3 items-center min-w-0 transition-all duration-200 ${
                              isSelected
                                ? 'relative z-20 ghostops-active-row-shadow bg-primary text-white lg:-mr-7 lg:pr-8'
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
                              className="flex items-center justify-end gap-2"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                title={
                                  draft.status === 'pending_review' || draft.status === 'draft'
                                    ? 'Approve & schedule'
                                    : 'Edit / Publish'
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
                                title="Expand details"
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
                                    placeholder="First comment CTA"
                                    value={editCta}
                                    onChange={(e) => setEditCta(e.target.value)}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingDraftId(null)}
                                      className="rounded-lg px-3 py-1.5 text-slate-500 hover:bg-slate-200/60"
                                    >
                                      Cancel
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEdit(draft.id)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-primary px-3.5 py-1.5 font-semibold text-white"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      Save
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
                                      First-comment CTA: {draft.firstCommentCta}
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
                                          Approve & Schedule
                                        </button>
                                      ) : null}
                                      {draft.status === 'scheduled' || draft.status === 'approved' ? (
                                        <button
                                          type="button"
                                          onClick={() => void handlePublish(draft.id)}
                                          className="font-semibold text-[#2AC769] hover:underline"
                                        >
                                          Dry-run Publish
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
                                            Edit
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => void handleReremix(draft.id)}
                                            className="inline-flex items-center gap-1 text-primary hover:underline"
                                          >
                                            <RotateCw className="h-3 w-3" />
                                            Re-remix
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => void handleReject(draft.id)}
                                            className="text-[#F27474] hover:underline"
                                          >
                                            Reject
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
                    Material pool is empty. Click <strong>Add Material</strong> to ingest one.
                  </div>
                ) : (
                  filteredMaterials.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] px-5 py-3.5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] flex flex-col md:flex-row md:items-center gap-4"
                    >
                      <span className="h-8 w-8 shrink-0 rounded-full bg-[var(--ghostops-pill)] text-primary flex items-center justify-center text-xs font-bold">
                        {platformInitials(item.sourcePlatform)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-[var(--ghostops-ink-muted)]">
                          <span className="font-semibold text-[var(--ghostops-ink)]">{item.sourcePlatform}</span>
                          <span>· Heat {item.heatScore}</span>
                          <span>· {item.status}</span>
                        </div>
                        <p className="mt-1 text-xs text-[var(--ghostops-ink-sub)] line-clamp-2">{item.rawText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemix(item.id)}
                        className="shrink-0 rounded-lg bg-primary px-3.5 py-1.5 text-xs font-semibold text-white hover:opacity-90 transition"
                      >
                        AI CLI Remix
                      </button>
                    </div>
                  ))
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
                    + Initialize Demo X Channel
                  </button>
                ) : (
                  channels.map((ch, idx) => {
                    const quota = typeof ch.dailyQuota === 'number' ? ch.dailyQuota : 4;
                    return (
                      <div
                        key={ch.id ?? idx}
                        className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] p-5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[var(--ghostops-ink)] truncate">
                              {ch.name || 'Unnamed Channel'}
                            </p>
                            <p className="text-xs text-[var(--ghostops-ink-muted)] truncate">
                              {String(ch.platform ?? 'x').toUpperCase()} · {ch.handle || '@channel'}
                            </p>
                          </div>
                          <select
                            className="rounded-full bg-[var(--ghostops-pill)] px-3 py-1 text-xs font-semibold text-primary outline-none"
                            value={ch.runMode ?? 'approve'}
                            onChange={(e) =>
                              void handleUpdateChannel(ch.id, {
                                runMode: e.target.value as 'draft' | 'approve' | 'auto',
                              })
                            }
                          >
                            <option value="draft">draft</option>
                            <option value="approve">approve</option>
                            <option value="auto">auto</option>
                          </select>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ghostops-ink-muted)]">
                          <span>
                            Window {ch.activeWindowStart ?? '09:30'}–{ch.activeWindowEnd ?? '23:30'}{' '}
                            · Gap {ch.minIntervalMinutes ?? 90}m
                          </span>
                          <div className="flex items-center gap-1.5">
                            <span>Quota</span>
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
                    No sources configured yet. Click <strong>Add Source</strong> to add RSS or Telegram.
                  </div>
                ) : (
                  sources.map((src, idx) => (
                    <div
                      key={src.id ?? idx}
                      className="rounded-xl border border-[var(--ghostops-border-soft)] bg-[var(--ghostops-row)] px-5 py-3.5 shadow-[0_3px_14px_-8px_rgba(15,23,42,0.08)] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--ghostops-ink)] truncate">
                          {src.name || 'Unnamed Source'}
                        </p>
                        <p className="text-xs text-[var(--ghostops-ink-muted)] truncate">
                          {src.platform ?? 'rss'} · {src.identifier ?? ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCollectSource(src.id)}
                        className="shrink-0 rounded-lg border border-primary/35 px-3.5 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
                      >
                        Collect Now
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {activeNav === 'logs' ? (
              <div className="space-y-2.5">
                {logs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--ghostops-border)] py-16 text-center text-sm text-[var(--ghostops-ink-muted)]">
                    No run logs yet.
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
          </div>

          {/* Bottom Pagination Footer matching reference image */}
          <footer className="mt-8 pt-4 flex items-center justify-between text-[12px] text-[var(--ghostops-ink-muted)]">
            <span>
              {canPaginate
                ? `Showing ${String(rangeStart).padStart(2, '0')}-${String(rangeEnd).padStart(2, '0')} of ${activeTotal}`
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
