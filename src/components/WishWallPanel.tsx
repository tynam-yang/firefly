'use client';

// 许愿墙：只留一个大厅——墙上的愿望一条条挂着，路过就能搭把手。
// 许个愿 / 我许的 / 我帮的 都收进顶栏图标，点开是弹窗。
//
// 交互上的取舍：
//   - 愿望不消耗、不抢占，谁路过都能帮；同一个人对同一个愿望只能回应一次。
//   - 不展示任何身份，墙上只有愿望本身和「一位陌生萤火虫」的回应。
//   - 回应入口不默认展开，点「我来帮」才出现输入框，避免满屏输入框的压力。
//   - 举报走独立弹窗：先选类型，再补一句说明（选填），点「提交举报」才发请求。

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Feather,
  Flag,
  HandHeart,
  HeartHandshake,
  Loader2,
  MessageSquareQuote,
  Send,
  Sparkles,
  Undo2,
} from 'lucide-react';
import Modal from './Modal';
import PanelHallHeader from './PanelHallHeader';
import ReportDialog, { type ReportPayload, reportReasonText } from './ReportDialog';

type Category = 'song' | 'cheer' | 'advice' | 'other';

type WallReply = { id: string; content: string; createdAt: string };

type WallWish = {
  id: string;
  content: string;
  category: string;
  createdAt: string;
  expiresAt: string;
  replyCount: number;
  repliedByMe: boolean;
  replies: WallReply[];
};

type MyWish = {
  id: string;
  content: string;
  category: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  doneAt: string | null;
  reportCount: number;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  replyCount: number;
  replies: WallReply[];
};

type HelpedWish = {
  id: string;
  content: string;
  category: string;
  status: string;
  createdAt: string;
  doneAt: string | null;
  hiddenAt: string | null;
  removedAt: string | null;
  myReply: string;
  helpedAt: string;
};

type Rules = {
  minLength: number;
  maxLength: number;
  dailyWishes: number;
  dailyHelps: number;
  categories: { value: string; label: string; hint: string }[];
};

type Summary = {
  guest: boolean;
  reason?: 'banned' | 'guest' | 'closed';
  rules: Rules;
  today?: { wishes: number; helps: number; reports: number };
  unseenReplies?: number;
  wishes?: WallWish[];
  /** 墙上还挂着的愿望总数，不受分页影响 */
  wallTotal?: number;
  /** 下一页游标，null 表示已经到底 */
  wallCursor?: string | null;
  wallPageSize?: number;
  mine?: MyWish[];
  helped?: HelpedWish[];
  error?: string;
};

/** 墙上的愿望是按游标分页拉的，一页多少条由服务端决定；这里只做兜底 */
const FALLBACK_PAGE_SIZE = 20;

const FALLBACK_RULES: Rules = {
  minLength: 5,
  maxLength: 80,
  dailyWishes: 3,
  dailyHelps: 10,
  categories: [
    { value: 'song', label: '求首歌', hint: '推荐一首最近单曲循环的歌' },
    { value: 'cheer', label: '求鼓励', hint: '说一句能让人撑过今天的话' },
    { value: 'advice', label: '求建议', hint: '给一点你自己的经验就好' },
    { value: 'other', label: '随便聊聊', hint: '想到什么写什么' },
  ],
};

// 只用「暗色主题已经重映射过」的色阶（gray / amber / emerald / violet），
// 明暗两套下都读得清；sky 系在暗色里不会被重映射，容易亮成一块白牌。
// 分类标签只用本项目调色板里有的色相：暖黄（萤火）/ 苔绿 / 青 / 灰。
// 原来的 violet 是凭空多出来的一支，跟夜林这套配色打架。
const CATEGORY_TONE: Record<string, string> = {
  song: 'bg-amber-50 text-amber-700',
  cheer: 'bg-emerald-50 text-emerald-700',
  advice: 'bg-teal-50 text-teal-700',
  other: 'bg-gray-100 text-gray-600',
};

function categoryLabel(rules: Rules, value: string): string {
  return rules.categories.find((c) => c.value === value)?.label ?? '随便聊聊';
}

function timeAgo(iso: string | null): string {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  return `${Math.floor(hour / 24)} 天前`;
}

/** 「我许的」状态文案：一句话说清它现在在哪 */
function wishStatus(w: MyWish): { label: string; tone: string } {
  if (w.removedAt) {
    return {
      label: w.removedReason === '作者撤回' ? '你已收回' : w.removedReason ?? '已下架',
      tone: 'text-ash',
    };
  }
  if (w.hiddenAt) return { label: '举报过多，已隐藏', tone: 'text-rose-600' };
  if (w.status === 'done') return { label: '已实现，收下了', tone: 'text-emerald-600' };
  if (new Date(w.expiresAt).getTime() < Date.now()) return { label: '已过期', tone: 'text-ash' };
  return { label: '挂在墙上', tone: 'text-amber-600' };
}

type Sheet = null | 'write' | 'mine' | 'helped';

// 愿望是匿名公开的一句，能报的问题和漂流瓶差不多
const REPORT_TYPES = ['内容低俗', '广告拉人', '人身攻击', '违法信息', '其他'];

export default function WishWallPanel({
  onClose,
  onUnseenChange,
  initialTab = 'wall',
  variant = 'modal',
}: {
  onClose?: () => void;
  // 回应红点随面板刷新，让会话列表下方入口的提示及时消失
  onUnseenChange?: (count: number) => void;
  // 有未读回应时直接打开「我许的」弹窗
  initialTab?: 'wall' | 'mine' | 'helped';
  variant?: 'modal' | 'inline';
}) {
  const [sheet, setSheet] = useState<Sheet>(
    initialTab === 'mine' ? 'mine' : initialTab === 'helped' ? 'helped' : null,
  );
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  // 大厅愿望单独存放：分页要往后面追加，不能每次都被整包 summary 覆盖
  const [wall, setWall] = useState<WallWish[]>([]);
  const [wallTotal, setWallTotal] = useState(0);
  const [wallCursor, setWallCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  // 滚动触发翻页时同一个 tick 可能连发几次，用 ref 挡住重复请求
  const loadingMoreRef = useRef(false);

  // 正在回应的愿望
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  // 正在举报的愿望（弹窗形态，选类型 + 可选说明）
  const [reportId, setReportId] = useState<string | null>(null);

  const flash = (text: string, bad = false) => setNotice({ text, bad });

  const applySummary = useCallback(
    (json: Summary) => {
      setData(json);
      setWall(json.wishes ?? []);
      setWallTotal(json.wallTotal ?? json.wishes?.length ?? 0);
      setWallCursor(json.wallCursor ?? null);
      onUnseenChange?.(json.unseenReplies ?? 0);
    },
    [onUnseenChange],
  );

  // limit：要拿回多少条墙上的愿望。做操作后刷新时传「已加载的条数」，
  // 免得用户翻了五页、帮完一句话又被弹回第一页。
  const load = useCallback(
    async (limit?: number) => {
      const want = Math.min(Math.max(limit ?? FALLBACK_PAGE_SIZE, FALLBACK_PAGE_SIZE), 100);
      try {
        const res = await fetch(`/api/wish?wallLimit=${want}`, { cache: 'no-store' });
        applySummary((await res.json()) as Summary);
      } catch {
        flash('读取失败，请稍后再试', true);
      } finally {
        setLoading(false);
      }
    },
    [applySummary],
  );

  /** 再拉一页墙上的愿望，追加到列表尾部 */
  const loadMore = useCallback(async () => {
    const cursor = wallCursor;
    if (!cursor || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/wish/wall?cursor=${encodeURIComponent(cursor)}`, {
        cache: 'no-store',
      });
      const json = (await res.json().catch(() => null)) as
        | { wishes?: WallWish[]; total?: number; nextCursor?: string | null; error?: string }
        | null;
      if (!res.ok || !json) {
        flash(json?.error ?? '加载失败，请稍后再试', true);
        return;
      }
      const incoming = json.wishes ?? [];
      setWall((prev) => {
        const seen = new Set(prev.map((w) => w.id));
        return [...prev, ...incoming.filter((w) => !seen.has(w.id))];
      });
      if (typeof json.total === 'number') setWallTotal(json.total);
      setWallCursor(json.nextCursor ?? null);
    } catch {
      flash('加载失败，请稍后再试', true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, [wallCursor]);

  useEffect(() => {
    let alive = true;
    fetch('/api/wish', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json: Summary) => {
        if (!alive) return;
        applySummary(json);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // 只在打开面板时拉一次，后续操作各自刷新
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 打开「我许的」时清红点
  useEffect(() => {
    if (sheet !== 'mine' || !data || data.guest) return;
    void fetch('/api/wish/seen', { method: 'POST' }).catch(() => {});
    onUnseenChange?.(0);
  }, [sheet, data, onUnseenChange]);

  async function postWish() {
    if (busy) return;
    const content = text.trim();
    if (!content) {
      flash('先写一句愿望', true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/wish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content, category }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '发布失败，请稍后再试', true);
        return;
      }
      setText('');
      setSheet(null);
      flash('愿望已经挂到墙上了，等路过的人看到');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function help(id: string) {
    if (busy) return;
    const content = replyText.trim();
    if (!content) {
      flash('写一句想说的话', true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/wish/${id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '回应失败，请稍后再试', true);
        return;
      }
      setReplyTo(null);
      setReplyText('');
      flash('你的回应已经送过去了，对方会在「我许的」里看到');
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  // 举报：弹窗里选类型 + 可选说明，返回 null 表示成功
  async function submitReport({ type, detail }: ReportPayload): Promise<string | null> {
    if (!reportId) return '这个愿望已经不在了';
    try {
      const res = await fetch(`/api/wish/${reportId}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReasonText({ type, detail }) }),
      });
      // 409 是「已经举报过」，按成功处理
      if (!res.ok && res.status !== 409) {
        const json = await res.json().catch(() => null);
        return json?.error ?? '举报失败，请稍后再试';
      }
      setReportId(null);
      flash(res.status === 409 ? '你已经举报过这个愿望了' : '已举报，管理员会尽快处理');
      await load(wall.length);
      return null;
    } catch {
      return '举报失败，请稍后再试';
    }
  }

  async function done(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wish/${id}/done`, { method: 'POST' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '操作失败，请稍后再试', true);
        return;
      }
      flash('愿望收下了，它不会再出现在墙上');
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  async function recall(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wish/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '撤回失败', true);
        return;
      }
      flash('愿望已收回');
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  const rules = data?.rules ?? FALLBACK_RULES;
  const remainingWishes = Math.max(0, rules.dailyWishes - (data?.today?.wishes ?? 0));
  const remainingHelps = Math.max(0, rules.dailyHelps - (data?.today?.helps ?? 0));

  const header = (
    <PanelHallHeader
      icon={HeartHandshake}
      tone="amber"
      title="许愿墙（测试版）"
      subtitle="匿名留一句小愿望，路过的人愿意就搭把手"
      actions={
        data?.guest
          ? []
          : [
              {
                key: 'write',
                icon: Feather,
                accent: true,
                tip: remainingWishes > 0 ? `许个愿（今天还能许 ${remainingWishes} 个）` : '今天的愿望许完了',
                onClick: () => {
                  setNotice(null);
                  setSheet('write');
                },
                disabled: remainingWishes === 0,
              },
              {
                key: 'mine',
                icon: Sparkles,
                tip: data?.unseenReplies ? `${data.unseenReplies} 条回应还没看` : '我许的愿望',
                badge: data?.unseenReplies || 0,
                onClick: () => {
                  setNotice(null);
                  setSheet('mine');
                },
              },
              {
                key: 'helped',
                icon: HandHeart,
                tip: '我帮过的愿望',
                badge: data?.helped?.length,
                onClick: () => {
                  setNotice(null);
                  setSheet('helped');
                },
              },
            ]
      }
    />
  );

  const wallList = (
    <div className="space-y-2.5">
      {!wall.length ? (
        <p className="py-10 text-center text-[12px] text-ash">
          墙上还空着。许一个愿望，或者过一会儿再来看看。
        </p>
      ) : (
        // 宽屏排两列：愿望大多只有一两行，一列铺到底会把右半边全空着
        <div className="grid grid-cols-1 items-start gap-2.5 lg:grid-cols-2">
          {wall.map((w) => (
            <div key={w.id} className="rounded-2xl border border-gray-100 bg-white p-3 transition duration-150 hover:border-amber-300/70 active:scale-[0.995] motion-reduce:active:scale-100">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span
                className={`rounded-full px-2 py-0.5 ${
                  CATEGORY_TONE[w.category] ?? CATEGORY_TONE.other
                }`}
              >
                {categoryLabel(rules, w.category)}
              </span>
              <span className="text-ash">
                {w.replyCount > 0 ? `${w.replyCount} 人回应` : '还没人回应'} ·{' '}
                {timeAgo(w.createdAt)}
              </span>
            </div>
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-mist">
              {w.content}
            </p>

            {w.replies.length > 0 && (
              <div className="mt-2 space-y-1.5 rounded-lg bg-gray-100 px-3 py-2">
                {w.replies.slice(0, 3).map((r) => (
                  <div key={r.id} className="flex gap-1.5 text-[13px] leading-relaxed">
                    <MessageSquareQuote className="mt-0.5 h-3 w-3 flex-shrink-0 text-amber-600/70" />
                    <span className="break-words text-mist/90">{r.content}</span>
                  </div>
                ))}
                {w.replyCount > 3 && (
                  <p className="pl-[18px] text-[11px] text-ash">
                    还有 {w.replyCount - 3} 条回应
                  </p>
                )}
              </div>
            )}

            {replyTo === w.id ? (
              <div className="mt-2">
                <textarea
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  maxLength={rules.maxLength}
                  rows={2}
                  autoFocus
                  placeholder="写一句想对 TA 说的话，对方只会看到这句。"
                  className="ff-field w-full text-sm"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReplyTo(null);
                      setReplyText('');
                    }}
                    className="text-[11px] text-ash hover:text-mist"
                  >
                    先不写了
                  </button>
                  <button
                    type="button"
                    onClick={() => help(w.id)}
                    disabled={busy || !replyText.trim()}
                    className="ff-btn ff-btn--primary ff-btn--sm"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    送出去
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setReportId(w.id)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-[11px] text-ash transition hover:text-rose-600"
                >
                  <Flag className="h-3 w-3" />
                  举报
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplyTo(w.id);
                    setReplyText('');
                  }}
                  className="ff-btn ff-btn--quiet ff-btn--sm"
                >
                  <HeartHandshake className="h-3.5 w-3.5" />
                  {w.repliedByMe ? '再帮一句' : '我来帮'}
                </button>
              </div>
            )}
            </div>
          ))}
        </div>
      )}

      {/* 翻页尾巴：还有就继续，没了就告诉用户已经到底 */}
      {wall.length > 0 &&
        (wallCursor ? (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={loadMore}
              disabled={loadingMore}
              className="ff-btn ff-btn--quiet ff-btn--sm mx-auto"
            >
              {loadingMore ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {loadingMore ? '正在往下翻…' : `再看一些（已看 ${wall.length}/${wallTotal}）`}
            </button>
          </div>
        ) : (
          wallTotal > FALLBACK_PAGE_SIZE && (
            <p className="pt-1 text-center text-[11px] text-ash">
              已经看到墙根了，墙上共 {wallTotal} 个愿望
            </p>
          )
        ))}
    </div>
  );

  const hall = (
    <div className="mx-auto w-full max-w-[620px] space-y-3 px-5 py-4 lg:max-w-[1000px]">
      {notice && (
        <p
          role="status"
          className={`rounded-lg px-3 py-2 text-[12px] leading-relaxed ${
            notice.bad
              ? 'bg-rose-500/12 text-rose-600 ring-1 ring-rose-500/25'
              : 'bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25'
          }`}
        >
          {notice.text}
        </p>
      )}

      {data?.guest ? (
        <div className="py-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50">
            <HeartHandshake className="h-6 w-6 text-amber-600" />
          </div>
          {data.reason === 'banned' ? (
            <p className="text-sm leading-relaxed text-mist">账号已被封禁，暂时不能许愿或回应。</p>
          ) : data.reason === 'closed' ? (
            <p className="text-sm leading-relaxed text-mist">下班了，许愿墙也一起归林了。</p>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-mist">
                注册后就能留下自己的小愿望，也能帮别人一个忙。
              </p>
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/register?from=wish';
                }}
                className="ff-btn ff-btn--primary ff-btn--cta mt-4"
              >
                去注册
              </button>
            </>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2 px-1 text-[11px] text-ash">
            <Sparkles className="h-3 w-3 text-amber-500" />
            <span>{wallTotal > 0 ? `墙上挂着 ${wallTotal} 个愿望` : '墙上还没有愿望'}</span>
            <span className="ml-auto">
              {remainingWishes > 0 ? `还能许 ${remainingWishes} 个` : '今天许完了'} · 可帮{' '}
              {remainingHelps} 次
            </span>
          </div>
          {wallList}
        </>
      )}
    </div>
  );

  const panelBody = (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-gray-50">
      {header}
      <div
        onScroll={(e) => {
          // 快滑到墙底时自动接上下一页，不必非得去点按钮
          if (!wallCursor) return;
          const el = e.currentTarget;
          if (el.scrollHeight - el.scrollTop - el.clientHeight < 240) void loadMore();
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ash">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在看墙…
          </div>
        ) : (
          hall
        )}
      </div>
    </div>
  );

  const sheets = (
    <>
      {/* 许个愿 */}
      {sheet === 'write' && (
        <Modal
          title="留一个小愿望"
          subtitle={`匿名挂在墙上，${rules.minLength}–${rules.maxLength} 字`}
          size="sm"
          icon={<Feather className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
          footer={
            <>
              <span className="mr-auto text-[11px] text-ash">
                {remainingWishes > 0 ? `今天还能许 ${remainingWishes} 个` : '今天许完了'}
              </span>
              <button
                type="button"
                onClick={postWish}
                disabled={busy || remainingWishes === 0}
                className="ff-btn ff-btn--primary"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                挂到墙上
              </button>
            </>
          }
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={rules.maxLength}
            rows={4}
            autoFocus
            placeholder="比如：最近有点累，想听一首能安静下来的歌。"
            className="ff-field w-full text-sm"
          />
          <p className="mt-1.5 text-right text-[11px] text-ash">
            {Array.from(text).length} / {rules.maxLength}
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {rules.categories.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setCategory(c.value as Category)}
                data-active={category === c.value}
                className={`rounded-full px-2.5 py-1 text-[11px] transition ${
                  category === c.value
                    ? 'bg-amber-100 text-amber-700'
                    : 'bg-gray-100 text-gray-500 hover:text-gray-900'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </Modal>
      )}

      {/* 我许的 */}
      {sheet === 'mine' && (
        <Modal
          title="我许的愿望"
          subtitle="有人回应、有人帮忙都会在这里出现"
          size="lg"
          icon={<Sparkles className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-2">
            {!data?.mine?.length ? (
              <p className="py-8 text-center text-[12px] text-ash">
                你还没许过愿望。写一句丢到墙上，看看谁会帮你。
              </p>
            ) : (
              data.mine.map((w) => {
                const status = wishStatus(w);
                return (
                  <div key={w.id} className="rounded-xl border border-gray-100 bg-white p-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className={status.tone}>{status.label}</span>
                      <span className="text-ash">{timeAgo(w.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                      {w.content}
                    </p>

                    {w.replies.length > 0 && !w.removedAt && (
                      <div className="mt-2 space-y-1.5 rounded-lg bg-gray-100 px-3 py-2">
                        <div className="flex items-center gap-1 text-[11px] text-emerald-600">
                          <MessageSquareQuote className="h-3 w-3" />
                          {w.replyCount} 条陌生人的回应
                        </div>
                        {w.replies.map((r) => (
                          <p key={r.id} className="break-words text-[13px] leading-relaxed text-mist/90">
                            {r.content}
                          </p>
                        ))}
                        {w.replyCount > w.replies.length && (
                          <p className="text-[11px] text-ash">
                            还有 {w.replyCount - w.replies.length} 条
                          </p>
                        )}
                      </div>
                    )}

                    {w.status === 'open' && !w.removedAt && !w.hiddenAt && (
                      <div className="mt-2 flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => done(w.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-200"
                        >
                          <Check className="h-3 w-3" />
                          标记已实现
                        </button>
                        <button
                          type="button"
                          onClick={() => recall(w.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                        >
                          <Undo2 className="h-3 w-3" />
                          撤回
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </Modal>
      )}

      {/* 我帮的 */}
      {sheet === 'helped' && (
        <Modal
          title="我帮过的愿望"
          subtitle="你说过的话会一直留在那边"
          size="lg"
          icon={<HandHeart className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-2">
            {!data?.helped?.length ? (
              <p className="py-8 text-center text-[12px] text-ash">
                还没帮过谁。去愿望墙看看，也许你的一句话正好有人需要。
              </p>
            ) : (
              data.helped.map((w) => (
                <div key={w.id} className="rounded-xl border border-gray-100 bg-white p-3">
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-ash">
                    <span>
                      {w.removedAt
                        ? '已下架'
                        : w.hiddenAt
                          ? '已隐藏'
                          : w.status === 'done'
                            ? '对方已收下'
                            : '还挂在墙上'}
                    </span>
                    <span>{timeAgo(w.helpedAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                    {w.content}
                  </p>
                  <p className="mt-2 border-l-2 border-amber-400/40 pl-2 text-[13px] leading-relaxed text-amber-700">
                    {w.myReply}
                  </p>
                </div>
              ))
            )}
          </div>
        </Modal>
      )}

      {/* 举报：单独一层弹窗，压在「我帮的」之上也没问题 */}
      {reportId && (
        <ReportDialog
          title="举报这个愿望"
          subtitle="会送到管理员那里，对方看不到是谁报的"
          types={REPORT_TYPES}
          onSubmit={submitReport}
          onClose={() => setReportId(null)}
        />
      )}
    </>
  );

  if (variant === 'inline') {
    return (
      <>
        {panelBody}
        {sheets}
      </>
    );
  }

  return (
    <>
      <Modal
        title="许愿墙（测试版）"
        subtitle="匿名留一句小愿望，路过的人愿意就搭把手"
        size="lg"
        icon={<HeartHandshake className="w-[18px] h-[18px]" strokeWidth={1.7} />}
        onClose={() => onClose?.()}
        footer={
          <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet ml-auto">
            关 闭
          </button>
        }
      >
        {hall}
      </Modal>
      {sheets}
    </>
  );
}
