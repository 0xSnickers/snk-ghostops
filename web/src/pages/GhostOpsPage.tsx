import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  approveDraft,
  createChannel,
  createMaterial,
  getGhostOpsOverview,
  listChannels,
  listDrafts,
  listMaterials,
  publishDraft,
  rejectDraft,
  remixMaterial,
} from '@/features/ghostops/api/ghostopsApi';
import type {
  ChannelAccount,
  GhostOpsOverview,
  MaterialItem,
  PostDraft,
} from '@/features/ghostops/types';
import { useDocumentTitle } from '@/hooks/useDocumentTitle';

const RISK_LABEL: Record<PostDraft['riskLevel'], string> = {
  low: '低风险',
  medium: '中风险',
  high: '高风险',
};

const STATUS_LABEL: Record<PostDraft['status'], string> = {
  draft: '草稿',
  pending_review: '待审核',
  approved: '已通过',
  scheduled: '已排期',
  published: '已发布',
  rejected: '已驳回',
  failed: '失败',
};

export function GhostOpsPage() {
  useDocumentTitle('GhostOps 运营控制台');

  const [overview, setOverview] = useState<GhostOpsOverview | null>(null);
  const [channels, setChannels] = useState<ChannelAccount[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [drafts, setDrafts] = useState<PostDraft[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState('');
  const [cliProvider, setCliProvider] = useState<'mock' | 'claude' | 'codex' | 'gemini'>('mock');
  const [rawText, setRawText] = useState('');
  const [sourcePlatform, setSourcePlatform] = useState('xiaohongshu');
  const [sourceUrl, setSourceUrl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ov, chs, mats, drs] = await Promise.all([
        getGhostOpsOverview(),
        listChannels(),
        listMaterials(1, 20),
        listDrafts(1, 20),
      ]);
      setOverview(ov);
      setChannels(chs);
      setMaterials(mats.items);
      setDrafts(drs.items);
      if (chs.length > 0 && !selectedChannelId) {
        setSelectedChannelId(chs[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载 GhostOps 数据失败');
    } finally {
      setLoading(false);
    }
  }, [selectedChannelId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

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
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建渠道失败');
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
        heatScore: 50,
      });
      setRawText('');
      setSourceUrl('');
      await loadAll();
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
      await remixMaterial(materialId, { channelId: selectedChannelId, cliProvider });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI CLI 重组失败');
    }
  };

  const handleApprove = async (draftId: string) => {
    setError(null);
    try {
      await approveDraft(draftId, true);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '审批失败');
    }
  };

  const handleReject = async (draftId: string) => {
    setError(null);
    try {
      await rejectDraft(draftId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '驳回失败');
    }
  };

  const handlePublish = async (draftId: string) => {
    setError(null);
    try {
      await publishDraft(draftId, 'dry_run');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : '演练发布失败');
    }
  };

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">GhostOps 运营控制台</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            多平台热点素材池 · AI CLI 重组 · 随机定时排期与安全演练发布
          </p>
        </div>
        <div className="flex items-center gap-2">
          {channels.length === 0 ? (
            <Button type="button" variant="outline" onClick={() => void handleQuickCreateChannel()}>
              初始化示例 X 渠道
            </Button>
          ) : null}
          <Button type="button" variant="secondary" disabled={loading} onClick={() => void loadAll()}>
            刷新数据
          </Button>
        </div>
      </div>

      {error ? (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-4 py-2 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">待处理素材</div>
          <div className="mt-1 text-2xl font-semibold">{overview?.materialsPending ?? '-'}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">待审核草稿</div>
          <div className="mt-1 text-2xl font-semibold">{overview?.draftsPendingReview ?? '-'}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">已随机排期</div>
          <div className="mt-1 text-2xl font-semibold">{overview?.draftsScheduled ?? '-'}</div>
        </div>
        <div className="rounded-lg border p-4">
          <div className="text-xs text-muted-foreground">已发布（含演练）</div>
          <div className="mt-1 text-2xl font-semibold">{overview?.draftsPublished ?? '-'}</div>
        </div>
      </div>

      <div className="rounded-lg border p-4 space-y-3">
        <h2 className="text-base font-medium">快速投喂素材</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <select
            className="rounded-md border bg-background px-3 py-2 text-sm"
            value={sourcePlatform}
            onChange={(e) => setSourcePlatform(e.target.value)}
          >
            <option value="xiaohongshu">小红书</option>
            <option value="telegram">Telegram</option>
            <option value="rss">RSS</option>
            <option value="manual">手动</option>
          </select>
          <input
            className="rounded-md border bg-background px-3 py-2 text-sm md:col-span-2"
            placeholder="原帖链接（可选，自动参与指纹去重）"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
          />
        </div>
        <textarea
          className="w-full rounded-md border bg-background px-3 py-2 text-sm"
          rows={3}
          placeholder="粘贴热门文案、观点摘要或笔记内容..."
          value={rawText}
          onChange={(e) => setRawText(e.target.value)}
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted-foreground">重组目标渠道：</span>
            <select
              className="rounded-md border bg-background px-2 py-1 text-sm"
              value={selectedChannelId}
              onChange={(e) => setSelectedChannelId(e.target.value)}
            >
              {channels.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name} ({ch.platform} · {ch.handle})
                </option>
              ))}
            </select>
            <select
              className="rounded-md border bg-background px-2 py-1 text-sm"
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
          <Button type="button" onClick={() => void handleAddMaterial()}>
            入池
          </Button>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border p-4">
          <h2 className="text-base font-medium">素材池</h2>
          {materials.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无素材，先在上方投喂一条试试。</p>
          ) : (
            <div className="space-y-3">
              {materials.map((item) => (
                <div key={item.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>
                      {item.sourcePlatform} · 热度 {item.heatScore}
                    </span>
                    <span>{item.status}</span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{item.rawText}</p>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRemix(item.id)}
                    >
                      AI CLI 重组
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-3 rounded-lg border p-4">
          <h2 className="text-base font-medium">草稿审核与排期队列</h2>
          {drafts.length === 0 ? (
            <p className="text-sm text-muted-foreground">暂无草稿，点击素材上的“AI CLI 重组”生成。</p>
          ) : (
            <div className="space-y-3">
              {drafts.map((draft) => (
                <div key={draft.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                    <span>
                      {draft.channelPlatform} · {draft.channelName} · {draft.cliProvider}
                    </span>
                    <span>
                      {STATUS_LABEL[draft.status]} · {RISK_LABEL[draft.riskLevel]}
                    </span>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{draft.mainText}</p>
                  {draft.firstCommentCta ? (
                    <p className="text-xs text-muted-foreground">
                      首评 CTA：{draft.firstCommentCta}
                    </p>
                  ) : null}
                  {draft.scheduledAt ? (
                    <p className="text-xs text-muted-foreground">
                      预计发布时间：{new Date(draft.scheduledAt).toLocaleString()}
                    </p>
                  ) : null}
                  <div className="flex flex-wrap justify-end gap-2">
                    {draft.status === 'pending_review' || draft.status === 'draft' ? (
                      <>
                        <Button type="button" size="sm" onClick={() => void handleApprove(draft.id)}>
                          通过并随机排期
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void handleReject(draft.id)}
                        >
                          驳回
                        </Button>
                      </>
                    ) : null}
                    {draft.status === 'scheduled' || draft.status === 'approved' ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => void handlePublish(draft.id)}
                      >
                        演练发布 (dry_run)
                      </Button>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
