import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  ListOrdered,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  RotateCw,
  Rss,
  ScrollText,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Link } from 'react-router';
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
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

type NavKey = 'overview' | 'drafts' | 'materials' | 'channels' | 'sources' | 'logs';
type DraftTab = 'all' | 'pending_review' | 'scheduled' | 'published';

const PAGE_LIMIT = 15;

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: typeof LayoutGrid }> = [
  { key: 'overview', label: 'Dashboard', icon: LayoutGrid },
  { key: 'drafts', label: '草稿队列', icon: ListOrdered },
  { key: 'materials', label: '素材池', icon: Sparkles },
  { key: 'channels', label: '渠道账号', icon: Radio },
  { key: 'sources', label: '采集源', icon: Rss },
  { key: 'logs', label: '运行日志', icon: ScrollText },
];

const DRAFT_TABS: Array<{ key: DraftTab; label: string }> = [
  { key: 'all', label: '全部草稿' },
  { key: 'pending_review', label: '待审核' },
  { key: 'scheduled', label: '已排期' },
  { key: 'published', label: '已发布' },
];

const STATUS_META: Record<PostDraft['status'], { label: string; dot: string; text: string }> = {
  draft: { label: '草稿', dot: 'bg-slate-400', text: 'text-slate-500' },
  pending_review: { label: '待审核', dot: 'bg-rose-400', text: 'text-rose-500' },
  approved: { label: '已通过', dot: 'bg-sky-400', text: 'text-sky-600' },
  scheduled: { label: '已排期', dot: 'bg-blue-500', text: 'text-blue-600' },
  published: { label: '已发布', dot: 'bg-emerald-500', text: 'text-emerald-600' },
  rejected: { label: '已驳回', dot: 'bg-slate-300', text: 'text-slate-400' },
  failed: { label: '失败', dot: 'bg-red-500', text: 'text-red-600' },
};

const RISK_LABEL: Record<PostDraft['riskLevel'], string> = {
  low: '低风险',
  medium: '中风险',
  high: '高风险',
};

function shortId(id: string): string {
  return `#${id.replace(/-/g, '').slice(0, 5).toUpperCase()}`;
}

function platformInitials(platform: string): string {
  const p = platform.toLowerCase();
  if (p === 'x') return 'X';
  if (p === 'telegram') return 'TG';
  if (p === 'xiaohongshu') return '小';
  if (p === 'rss') return 'RS';
  return p.slice(0, 2).toUpperCase();
}

function formatDate(iso: string | null): string {
  if (!iso) return '未排期';
  const d = new Date(iso);
  return (
    d.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' }) +
    ' ' +
    d.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  );
}

export function GhostOpsPage() {
  useDocumentTitle('GhostOps 运营控制台');
  const { user } = useAuth();

  const [activeNav, setActiveNav] = useState<NavKey>('drafts');
  const [draftTab, setDraftTab] = useState<DraftTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [showIngest, setShowIngest] = useState(false);
  const [showAddSource, setShowAddSource] = useState(false);

  const [overview, setOverview] = useState<GhostOpsOverview | null>(null);
  const [channels, setChannels] = useState<ChannelAccount[]>([]);
  const [sources, setSources] = useState<SourceConfig[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [materialsPage, setMaterialsPage] = useState(1);
  const [materialsTotalPages, setMaterialsTotalPages] = useState(1);
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [draftsPage, setDraftsPage] = useState(1);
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
      const [ov, chs, srcs, mats, drs, lgs] = await Promise.all([
        getGhostOpsOverview(),
        listChannels(),
        listSources(),
        listMaterials(mPage, PAGE_LIMIT),
        listDrafts(dPage, PAGE_LIMIT),
        listLogs(1, 30),
      ]);
      setOverview(ov);
      setChannels(chs);
      setSources(srcs);
      setMaterials(mats.items);
      setMaterialsTotalPages(Math.max(1, mats.pagination.totalPages));
      setDrafts(drs.items);
      setDraftsTotalPages(Math.max(1, drs.pagination.totalPages));
      setLogs(lgs.items);
      if (chs.length > 0) {
        setSelectedChannelId((prev) => prev || chs[0].id);
      }
      if (drs.items.length > 0) {
        setSelectedId((prev) => prev ?? drs.items[0].id);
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

  const filteredDrafts = useMemo(() => {
    return drafts.filter((d) => {
      if (draftTab !== 'all' && d.status !== draftTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          d.mainText.toLowerCase().includes(q) ||
          d.channelName.toLowerCase().includes(q) ||
          d.channelPlatform.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [drafts, draftTab, searchQuery]);

  const filteredMaterials = useMemo(() => {
    if (!searchQuery.trim()) return materials;
    const q = searchQuery.trim().toLowerCase();
    return materials.filter(
      (m) => m.rawText.toLowerCase().includes(q) || m.sourcePlatform.toLowerCase().includes(q),
    );
  }, [materials, searchQuery]);

  const refresh = () => loadAll(draftsPage, materialsPage);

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

  const headerTitle: Record<NavKey, { title: string; subtitle: string }> = {
    overview: {
      title: 'Dashboard',
      subtitle: `${overview?.channelsActive ?? 0} 个活跃渠道 · ${overview?.sourcesActive ?? 0} 个采集源`,
    },
    drafts: { title: '草稿队列', subtitle: `${filteredDrafts.length} 条草稿记录` },
    materials: { title: '素材池', subtitle: `${filteredMaterials.length} 条素材` },
    channels: { title: '渠道账号', subtitle: `${channels.length} 个目标平台账号` },
    sources: { title: '采集源', subtitle: `${sources.length} 个热点订阅源` },
    logs: { title: '运行日志', subtitle: `${logs.length} 条最新执行记录` },
  };

  const activePage = activeNav === 'materials' ? materialsPage : draftsPage;
  const activeTotalPages = activeNav === 'materials' ? materialsTotalPages : draftsTotalPages;
  const canPaginate = activeNav === 'drafts' || activeNav === 'materials';

  const changePage = (delta: number) => {
    if (activeNav === 'materials') {
      setMaterialsPage((p) => Math.min(materialsTotalPages, Math.max(1, p + delta)));
    } else if (activeNav === 'drafts') {
      setDraftsPage((p) => Math.min(draftsTotalPages, Math.max(1, p + delta)));
    }
  };

  return (
    <div className="min-h-screen bg-[#EBF0FA] p-3 md:p-7 flex items-center justify-center">
      <div className="w-full max-w-[1380px] min-h-[760px] rounded-[28px] bg-white shadow-[0_28px_70px_-24px_rgba(11,79,255,0.20)] overflow-hidden flex flex-col md:flex-row">
        {/* Left Electric Royal-Blue Sidebar */}
        <aside className="w-full md:w-[228px] shrink-0 bg-[#0B4FFF] text-white flex flex-col justify-between pt-8 pb-7 pl-6">
          <div>
            <Link
              to="/"
              className="block pr-6 text-[22px] font-bold tracking-tight text-white hover:opacity-90"
            >
              GhostOps
            </Link>
            <nav className="mt-10 space-y-1.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveNav(item.key)}
                    className={`w-full flex items-center gap-3.5 px-5 py-3 text-sm transition-all rounded-l-full text-left ${
                      active
                        ? 'bg-white text-[#0B4FFF] font-semibold shadow-sm'
                        : 'text-white/80 hover:text-white hover:bg-white/10 font-medium'
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-10 pr-6 flex items-center gap-3 text-xs text-white/75">
            <span>X</span>
            <span className="opacity-40">·</span>
            <span>Telegram</span>
            <span className="opacity-40">·</span>
            <span>小红书</span>
          </div>
        </aside>

        {/* Right Pure-White Content Canvas */}
        <main className="flex-1 bg-white px-6 py-7 md:px-10 md:py-9 flex flex-col min-w-0">
          {/* Header */}
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-[28px] font-bold tracking-tight text-[#1E2438]">
                {headerTitle[activeNav].title}
              </h1>
              <p className="mt-0.5 text-sm text-slate-400">{headerTitle[activeNav].subtitle}</p>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                title="刷新数据"
                onClick={() => void refresh()}
                className="h-10 w-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 transition"
              >
                <RefreshCw className={`h-[18px] w-[18px] ${loading ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                title="搜索"
                onClick={() => setShowSearch((v) => !v)}
                className="h-10 w-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 transition"
              >
                <Search className="h-[18px] w-[18px]" />
              </button>
              <button
                type="button"
                title="待审核提醒"
                onClick={() => {
                  setActiveNav('drafts');
                  setDraftTab('pending_review');
                }}
                className="relative h-10 w-10 rounded-full flex items-center justify-center text-slate-600 hover:bg-slate-100 transition"
              >
                <Bell className="h-[18px] w-[18px]" />
                {(overview?.draftsPendingReview ?? 0) > 0 ? (
                  <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-rose-500" />
                ) : null}
              </button>
              <div
                title={user?.email ?? ''}
                className="ml-1 h-9 w-9 rounded-full bg-[#0B4FFF]/10 text-[#0B4FFF] flex items-center justify-center text-xs font-bold"
              >
                {(user?.name ?? 'OP').slice(0, 2).toUpperCase()}
              </div>
            </div>
          </header>

          {showSearch ? (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                autoFocus
                className="flex-1 bg-transparent text-sm text-slate-700 outline-none placeholder:text-slate-400"
                placeholder="搜索正文、平台或渠道名称..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-600 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          {/* Toolbar Row */}
          <div className="mt-7 flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
            {activeNav === 'drafts' ? (
              <div className="flex items-center gap-6">
                {DRAFT_TABS.map((tab) => {
                  const active = draftTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDraftTab(tab.key)}
                      className={`relative pb-3 -mb-[13px] text-sm transition ${
                        active
                          ? 'text-[#1E2438] font-semibold after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-[#1E2438] after:rounded-full'
                          : 'text-slate-400 hover:text-slate-600 font-medium'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <span>AI CLI:</span>
                <select
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 outline-none"
                  value={cliProvider}
                  onChange={(e) =>
                    setCliProvider(e.target.value as 'mock' | 'claude' | 'codex' | 'gemini')
                  }
                >
                  <option value="mock">mock (离线调试)</option>
                  <option value="claude">claude CLI</option>
                  <option value="codex">codex CLI</option>
                  <option value="gemini">gemini CLI</option>
                </select>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              {channels.length === 0 ? (
                <button
                  type="button"
                  onClick={() => void handleQuickCreateChannel()}
                  className="rounded-xl border border-[#0B4FFF]/30 bg-[#0B4FFF]/5 px-3.5 py-2 text-xs font-semibold text-[#0B4FFF] hover:bg-[#0B4FFF]/10 transition"
                >
                  初始化 X 渠道
                </button>
              ) : (
                <select
                  className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-600 outline-none"
                  value={selectedChannelId}
                  onChange={(e) => setSelectedChannelId(e.target.value)}
                >
                  {channels.map((ch) => (
                    <option key={ch.id} value={ch.id}>
                      {ch.platform.toUpperCase()} · {ch.handle}
                    </option>
                  ))}
                </select>
              )}
              {activeNav === 'sources' ? (
                <button
                  type="button"
                  onClick={() => setShowAddSource((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B4FFF] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(11,79,255,0.55)] hover:bg-[#0943DD] transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>新增采集源</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowIngest((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0B4FFF] px-4 py-2 text-xs font-semibold text-white shadow-[0_8px_20px_-6px_rgba(11,79,255,0.55)] hover:bg-[#0943DD] transition"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>投喂素材</span>
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Ingest Drawer */}
          {showIngest ? (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-[#F7F9FE] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <select
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  value={sourcePlatform}
                  onChange={(e) => setSourcePlatform(e.target.value)}
                >
                  <option value="xiaohongshu">小红书</option>
                  <option value="telegram">Telegram</option>
                  <option value="rss">RSS</option>
                  <option value="manual">手动</option>
                </select>
                <input
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none md:col-span-3"
                  placeholder="原帖链接（可选，自动参与指纹去重）"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                />
              </div>
              <textarea
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none"
                rows={3}
                placeholder="粘贴热点文案、观点摘要或笔记内容..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIngest(false)}
                  className="rounded-xl px-4 py-2 text-xs font-medium text-slate-500 hover:bg-slate-200/60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddMaterial()}
                  className="rounded-xl bg-[#0B4FFF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0943DD]"
                >
                  入池去重
                </button>
              </div>
            </div>
          ) : null}

          {/* Collapsible Add Source Drawer */}
          {showAddSource && activeNav === 'sources' ? (
            <div className="mt-5 rounded-2xl border border-slate-200 bg-[#F7F9FE] p-4 space-y-3">
              <div className="grid gap-3 md:grid-cols-4">
                <input
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  placeholder="采集源名称（如：AI 热点频道）"
                  value={newSourceName}
                  onChange={(e) => setNewSourceName(e.target.value)}
                />
                <select
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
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
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none md:col-span-2"
                  placeholder="频道 @username 或 RSS Feed URL"
                  value={newSourceIdentifier}
                  onChange={(e) => setNewSourceIdentifier(e.target.value)}
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddSource(false)}
                  className="rounded-xl px-4 py-2 text-xs font-medium text-slate-500 hover:bg-slate-200/60"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => void handleAddSource()}
                  className="rounded-xl bg-[#0B4FFF] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0943DD]"
                >
                  保存采集源
                </button>
              </div>
            </div>
          ) : null}

          {/* Main Content Body */}
          <div className="mt-5 flex-1">
            {activeNav === 'overview' ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: '待处理素材', value: overview?.materialsPending ?? 0, accent: 'text-[#1E2438]' },
                  { label: '待审核草稿', value: overview?.draftsPendingReview ?? 0, accent: 'text-rose-500' },
                  { label: '已随机排期', value: overview?.draftsScheduled ?? 0, accent: 'text-[#0B4FFF]' },
                  { label: '已发布（含演练）', value: overview?.draftsPublished ?? 0, accent: 'text-emerald-600' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_8px_24px_-16px_rgba(15,23,42,0.12)]"
                  >
                    <p className="text-xs font-medium text-slate-400">{stat.label}</p>
                    <p className={`mt-2 text-3xl font-bold tracking-tight ${stat.accent}`}>
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
            ) : null}

            {activeNav === 'drafts' ? (
              <div>
                <div className="hidden md:grid grid-cols-[90px_150px_1fr_130px_90px_100px_120px] gap-4 px-5 pb-3 text-xs font-semibold text-slate-400">
                  <span>Id</span>
                  <span>渠道</span>
                  <span>内容摘要</span>
                  <span>排期时间</span>
                  <span>风险</span>
                  <span>状态</span>
                  <span className="text-right">操作</span>
                </div>
                {filteredDrafts.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 py-14 text-center text-sm text-slate-400">
                    暂无符合条件的草稿。前往「素材池」点击「AI CLI 重组」即可生成。
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredDrafts.map((draft) => {
                      const isSelected = selectedId === draft.id;
                      const isExpanded = expandedId === draft.id;
                      const isEditing = editingDraftId === draft.id;
                      const status = STATUS_META[draft.status];
                      return (
                        <div key={draft.id} className="space-y-2">
                          <div
                            onClick={() => setSelectedId(draft.id)}
                            className={`cursor-pointer rounded-2xl px-5 py-4 grid grid-cols-1 md:grid-cols-[90px_150px_1fr_130px_90px_100px_120px] gap-3 md:gap-4 items-center transition-all ${
                              isSelected
                                ? 'bg-[#0B4FFF] text-white shadow-[0_14px_30px_-8px_rgba(11,79,255,0.52)] md:-mx-3 md:px-8'
                                : 'bg-white text-slate-700 border border-slate-100 hover:border-slate-200 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.10)]'
                            }`}
                          >
                            <span
                              className={`text-xs font-semibold ${
                                isSelected ? 'text-white/90' : 'text-slate-500'
                              }`}
                            >
                              {shortId(draft.id)}
                            </span>
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-xs font-bold ${
                                  isSelected
                                    ? 'bg-white/20 text-white'
                                    : 'bg-slate-100 text-[#0B4FFF]'
                                }`}
                              >
                                {platformInitials(draft.channelPlatform)}
                              </span>
                              <span className="truncate text-sm font-medium">
                                {draft.channelName}
                              </span>
                            </div>
                            <p
                              className={`truncate text-sm ${
                                isSelected ? 'text-white/90' : 'text-slate-500'
                              }`}
                            >
                              {draft.mainText.replace(/\s+/g, ' ')}
                            </p>
                            <span
                              className={`text-xs ${
                                isSelected ? 'text-white/85' : 'text-slate-500'
                              }`}
                            >
                              {formatDate(draft.scheduledAt)}
                            </span>
                            <span
                              className={`text-xs font-semibold ${
                                isSelected ? 'text-white' : 'text-slate-700'
                              }`}
                            >
                              {RISK_LABEL[draft.riskLevel]}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                                isSelected ? 'text-white' : status.text
                              }`}
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  isSelected ? 'bg-cyan-300' : status.dot
                                }`}
                              />
                              {status.label}
                            </span>
                            <div
                              className="flex items-center justify-end gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {draft.status === 'pending_review' || draft.status === 'draft' ? (
                                <button
                                  type="button"
                                  title="通过并随机排期"
                                  onClick={() => void handleApprove(draft.id)}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                                    isSelected
                                      ? 'bg-white text-[#0B4FFF] hover:bg-white/90'
                                      : 'bg-[#0B4FFF]/10 text-[#0B4FFF] hover:bg-[#0B4FFF]/20'
                                  }`}
                                >
                                  通过
                                </button>
                              ) : null}
                              {draft.status === 'scheduled' || draft.status === 'approved' ? (
                                <button
                                  type="button"
                                  title="演练发布"
                                  onClick={() => void handlePublish(draft.id)}
                                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                                    isSelected
                                      ? 'bg-white text-[#0B4FFF] hover:bg-white/90'
                                      : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                                  }`}
                                >
                                  演练
                                </button>
                              ) : null}
                              <button
                                type="button"
                                title="展开详情"
                                onClick={() => setExpandedId(isExpanded ? null : draft.id)}
                                className={`h-7 w-7 rounded-full flex items-center justify-center transition ${
                                  isSelected
                                    ? 'hover:bg-white/20 text-white'
                                    : 'hover:bg-slate-100 text-slate-500'
                                }`}
                              >
                                <ChevronDown
                                  className={`h-4 w-4 transition-transform ${
                                    isExpanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </button>
                            </div>
                          </div>

                          {isExpanded ? (
                            <div className="mx-2 rounded-2xl border border-slate-100 bg-[#F7F9FE] p-4 text-sm text-slate-700 space-y-3">
                              {isEditing ? (
                                <div className="space-y-2.5">
                                  <textarea
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                                    rows={4}
                                    value={editMainText}
                                    onChange={(e) => setEditMainText(e.target.value)}
                                  />
                                  <input
                                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none"
                                    placeholder="首评 CTA（可选）"
                                    value={editCta}
                                    onChange={(e) => setEditCta(e.target.value)}
                                  />
                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setEditingDraftId(null)}
                                      className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-200/60"
                                    >
                                      取消
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => void handleSaveEdit(draft.id)}
                                      className="inline-flex items-center gap-1 rounded-lg bg-[#0B4FFF] px-3.5 py-1.5 text-xs font-semibold text-white"
                                    >
                                      <Check className="h-3.5 w-3.5" />
                                      保存修改
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <>
                                  <p className="whitespace-pre-wrap leading-relaxed">
                                    {draft.mainText}
                                  </p>
                                  {draft.firstCommentCta ? (
                                    <p className="text-xs text-slate-500">
                                      首评 CTA：{draft.firstCommentCta}
                                    </p>
                                  ) : null}
                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                                    <span className="text-xs text-slate-400">
                                      Provider: {draft.cliProvider}
                                      {draft.riskReason ? ` · ${draft.riskReason}` : ''}
                                    </span>
                                    {draft.status !== 'published' && draft.status !== 'rejected' ? (
                                      <div className="flex items-center gap-3">
                                        <button
                                          type="button"
                                          onClick={() => handleStartEdit(draft)}
                                          className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#0B4FFF]"
                                        >
                                          <Pencil className="h-3 w-3" />
                                          编辑文案
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleReremix(draft.id)}
                                          className="inline-flex items-center gap-1 text-xs font-medium text-[#0B4FFF] hover:underline"
                                        >
                                          <RotateCw className="h-3 w-3" />
                                          换一版
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => void handleReject(draft.id)}
                                          className="text-xs font-medium text-rose-500 hover:underline"
                                        >
                                          驳回
                                        </button>
                                      </div>
                                    ) : null}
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
                  <div className="rounded-2xl border border-dashed border-slate-200 py-14 text-center text-sm text-slate-400">
                    素材池为空，点击右上角「投喂素材」添加热点内容。
                  </div>
                ) : (
                  filteredMaterials.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-slate-100 bg-white px-5 py-4 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.10)] flex flex-col md:flex-row md:items-center gap-4"
                    >
                      <span className="h-9 w-9 shrink-0 rounded-full bg-[#0B4FFF]/10 text-[#0B4FFF] flex items-center justify-center text-xs font-bold">
                        {platformInitials(item.sourcePlatform)}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 text-xs text-slate-400">
                          <span className="font-semibold text-slate-600">{item.sourcePlatform}</span>
                          <span>· 热度 {item.heatScore}</span>
                          <span>· {item.status}</span>
                        </div>
                        <p className="mt-1 text-sm text-slate-700 line-clamp-2">{item.rawText}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRemix(item.id)}
                        className="shrink-0 rounded-xl bg-[#0B4FFF] px-4 py-2 text-xs font-semibold text-white hover:bg-[#0943DD] transition"
                      >
                        AI CLI 重组
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {activeNav === 'channels' ? (
              <div className="grid gap-4 md:grid-cols-2">
                {channels.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => void handleQuickCreateChannel()}
                    className="rounded-2xl border border-dashed border-[#0B4FFF]/40 py-10 text-sm font-medium text-[#0B4FFF] hover:bg-[#0B4FFF]/5"
                  >
                    + 一键初始化示例 X 渠道
                  </button>
                ) : (
                  channels.map((ch) => (
                    <div
                      key={ch.id}
                      className="rounded-2xl border border-slate-100 bg-white p-5 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.10)] space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-base font-semibold text-[#1E2438]">{ch.name}</p>
                          <p className="text-xs text-slate-500">
                            {ch.platform.toUpperCase()} · {ch.handle}
                          </p>
                        </div>
                        <select
                          className="rounded-full bg-[#0B4FFF]/10 px-3 py-1 text-xs font-semibold text-[#0B4FFF] outline-none"
                          value={ch.runMode}
                          onChange={(e) =>
                            void handleUpdateChannel(ch.id, {
                              runMode: e.target.value as 'draft' | 'approve' | 'auto',
                            })
                          }
                        >
                          <option value="draft">draft (仅草稿)</option>
                          <option value="approve">approve (人工审)</option>
                          <option value="auto">auto (低风险自动)</option>
                        </select>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                        <span>
                          活跃时段 {ch.activeWindowStart}–{ch.activeWindowEnd} · 间隔{' '}
                          {ch.minIntervalMinutes}m
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span>日配额</span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateChannel(ch.id, {
                                dailyQuota: Math.max(1, ch.dailyQuota - 1),
                              })
                            }
                            className="h-6 w-6 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            -
                          </button>
                          <span className="w-5 text-center font-semibold text-slate-700">
                            {ch.dailyQuota}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleUpdateChannel(ch.id, {
                                dailyQuota: Math.min(20, ch.dailyQuota + 1),
                              })
                            }
                            className="h-6 w-6 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {activeNav === 'sources' ? (
              <div className="space-y-3">
                {sources.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 py-14 text-center text-sm text-slate-400">
                    暂无采集源，点击右上角「新增采集源」添加 RSS 或 Telegram 频道。
                  </div>
                ) : (
                  sources.map((src) => (
                    <div
                      key={src.id}
                      className="rounded-2xl border border-slate-100 bg-white px-5 py-4 shadow-[0_4px_18px_-12px_rgba(15,23,42,0.10)] flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1E2438]">{src.name}</p>
                        <p className="text-xs text-slate-400 truncate">
                          {src.platform} · {src.identifier}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCollectSource(src.id)}
                        className="shrink-0 rounded-xl border border-[#0B4FFF]/30 px-3.5 py-1.5 text-xs font-semibold text-[#0B4FFF] hover:bg-[#0B4FFF]/10"
                      >
                        立即采集
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : null}

            {activeNav === 'logs' ? (
              <div className="space-y-2.5">
                {logs.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 py-14 text-center text-sm text-slate-400">
                    暂无运行日志。
                  </div>
                ) : (
                  logs.map((log) => (
                    <div
                      key={log.id}
                      className="rounded-xl border border-slate-100 bg-white px-4 py-3 flex items-center justify-between gap-4 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-2 w-2 shrink-0 rounded-full ${
                            log.status === 'ok' ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        <span className="font-semibold text-slate-700 shrink-0">{log.action}</span>
                        <span className="text-slate-400 truncate">
                          {JSON.stringify(log.detailJson)}
                        </span>
                      </div>
                      <span className="shrink-0 text-slate-400">{formatDate(log.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            ) : null}
          </div>

          {/* Bottom Pagination Footer */}
          <footer className="mt-8 pt-4 flex items-center justify-between text-xs text-slate-400">
            <span>
              {activeNav === 'drafts'
                ? `Showing ${filteredDrafts.length} items · Page ${draftsPage}/${draftsTotalPages}`
                : activeNav === 'materials'
                  ? `Showing ${filteredMaterials.length} items · Page ${materialsPage}/${materialsTotalPages}`
                  : `GhostOps Studio · ${cliProvider}`}
            </span>
            {canPaginate ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={activePage <= 1}
                  onClick={() => changePage(-1)}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4 text-slate-600" />
                </button>
                <span className="font-semibold text-[#1E2438]">
                  {activePage} / {activeTotalPages}
                </span>
                <button
                  type="button"
                  disabled={activePage >= activeTotalPages}
                  onClick={() => changePage(1)}
                  className="p-1 rounded hover:bg-slate-100 disabled:opacity-30"
                >
                  <ChevronRight className="h-4 w-4 text-slate-600" />
                </button>
              </div>
            ) : null}
          </footer>
        </main>
      </div>
    </div>
  );
}
