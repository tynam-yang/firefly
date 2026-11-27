'use client';

// 许愿墙：只留一个大厅——墙上的愿望一条条挂着，路过就能搭把手。
// 许个愿 / 我许的 / 我帮的 都收进顶栏图标，点开是弹窗。
//
// 交互上的取舍：
//   - 愿望不消耗、不抢占，谁路过都能帮；同一个人对同一个愿望只能回应一次。
//   - 不展示任何身份，墙上只有愿望本身和「一位陌生朋友」的回应。
//   - 回应入口不默认展开，点「我来帮」才出现输入框，避免满屏输入框的压力。
//   - 举报走独立弹窗：先选类型，再补一句说明（选填），点「提交举报」才发请求。

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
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
} from 'lucide-react';
import GuestGate from './GuestGate';
import Modal from './Modal';
import PanelHallHeader from './PanelHallHeader';
import ReportDialog, { type ReportPayload, reportReasonText } from './ReportDialog';

type Category = 'song' | 'cheer' | 'advice' | 'other';

type WallReply = { id: string; content: string; createdAt: string };

type WallWish = {
  id: string;
  content: string;
  category: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  doneAt: string | null;
  replyCount: number;
  repliedByMe: boolean;
  isMine?: boolean;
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
  /** 自己下架的、没被举报、也没过期：能给「上架」按钮（老接口不返回时按不能上架处理） */
  canRestore?: boolean;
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
  replyMaxLength: number;
  dailyWishes: number;
  dailyHelps: number;
  categories: { value: string; label: string; hint: string }[];
};

type Summary = {
  guest: boolean;
  reason?: 'disabled' | 'banned' | 'guest' | 'closed';
  rules: Rules;
  today?: { wishes: number; helps: number; reports: number };
  unseenReplies?: number;
  unseenHelped?: number;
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
  minLength: 1,
  maxLength: 200,
  replyMaxLength: 200,
  dailyWishes: 3,
  dailyHelps: 10,
  categories: [
    { value: 'song', label: '求首歌', hint: '推荐一首最近单曲循环的歌' },
    { value: 'cheer', label: '求鼓励', hint: '说一句能让人撑过今天的话' },
    { value: 'advice', label: '求建议', hint: '给一点你自己的经验就好' },
    { value: 'other', label: '随便聊聊', hint: '想到什么写什么' },
  ],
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

/**
 * 「我许的」上的几个状态小标。上下架与实现与否是两条独立的线，
 * 所以这里只摆事实（已实现 / 已下架 / 已隐藏 / 已过期），不再说「挂在墙上」。
 */
function wishTags(w: MyWish): Array<{ label: string; tone: string }> {
  const tags: Array<{ label: string; tone: string }> = [];
  if (w.doneAt) tags.push({ label: '已实现', tone: 'text-emerald-600' });
  if (w.removedAt) tags.push({ label: '已下架', tone: 'text-ash' });
  if (w.hiddenAt) tags.push({ label: '举报过多，已隐藏', tone: 'text-rose-600' });
  if (!w.removedAt && !w.hiddenAt && new Date(w.expiresAt).getTime() < Date.now()) {
    tags.push({ label: '已过期', tone: 'text-ash' });
  }
  return tags;
}

/** 上架之后它到底会不会回到大厅：藏起来/过期的，上架也看不见，得说清楚 */
function putBackHint(w: MyWish): string {
  if (w.hiddenAt) return '还在处理举报，上架后也不会出现在大厅';
  if (new Date(w.expiresAt).getTime() < Date.now()) return '已经过期了，上架后大厅也不展示';
  return '上架后会重新出现在大厅';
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
  // 等待本人确认「已实现」的愿望：这个状态一旦写下去不能回退，先问一句
  const [doneId, setDoneId] = useState<string | null>(null);

  // 顶部轻提示：2.6 秒后自动消失，与漂流瓶、聊天页保持同一套提示语言
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = (text: string, bad = false) => {
    setNotice({ text, bad });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
  };
  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
    },
    [],
  );

  const applySummary = useCallback(
    (json: Summary) => {
      setData(json);
      setWall(json.wishes ?? []);
      setWallTotal(json.wallTotal ?? json.wishes?.length ?? 0);
      setWallCursor(json.wallCursor ?? null);
      onUnseenChange?.((json.unseenReplies ?? 0) + (json.unseenHelped ?? 0));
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

  // 点开「我许的」/「我帮的」就算看过：告诉服务端，并把角标就地清掉。
  // 刻意不做成 effect：这里的动作由一次点击触发，放到 effect 里会多一轮级联渲染。
  function openSheet(next: 'write' | 'mine' | 'helped') {
    setNotice(null);
    setSheet(next);
    if (next === 'write' || !data || data.guest) return;

    const mine = next === 'mine';
    if (!(mine ? data.unseenReplies : data.unseenHelped)) return;

    void fetch('/api/wish/seen', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind: mine ? 'replies' : 'helped' }),
    }).catch(() => {});

    const updated = mine ? { ...data, unseenReplies: 0 } : { ...data, unseenHelped: 0 };
    setData(updated);
    onUnseenChange?.((updated.unseenReplies ?? 0) + (updated.unseenHelped ?? 0));
  }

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
      flash('已标记为已实现，愿望还留在墙上');
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  // 下架：只是从大厅撤下来，随时能再上架，所以不做二次确认
  async function takeDown(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wish/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '下架失败', true);
        return;
      }
      flash('已下架，大厅里看不到它了');
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  // 上架：把下架的愿望挂回大厅，时间戳沿用原来的，不会插到最前面
  async function putBack(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/wish/${id}/restore`, { method: 'POST' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '上架失败', true);
        return;
      }
      // 上架成功但大厅依旧看不到（隐藏中 / 已过期），提示别骗人
      flash(
        json?.note === 'hidden'
          ? '已上架，但举报还在处理中，暂时不会出现在大厅'
          : json?.note === 'expired'
            ? '已上架，不过它已经过期了，大厅不展示过期愿望'
            : '已重新上架，等一个刚好路过的人',
      );
      await load(wall.length);
    } finally {
      setBusy(false);
    }
  }

  const rules = data?.rules ?? FALLBACK_RULES;
  const remainingWishes = Math.max(0, rules.dailyWishes - (data?.today?.wishes ?? 0));

  const header = (
    <PanelHallHeader
      onBack={onClose}
      icon={HeartHandshake}
      tone="amber"
      title="许愿墙"
      subtitle="匿名留一句小愿望，路过的人愿意就搭把手"
      showTheme
      actions={
        data?.guest
          ? []
          : [
              {
                key: 'write',
                icon: Feather,
                accent: true,
                tip: remainingWishes > 0 ? `许个愿（今天还能许 ${remainingWishes} 个）` : '今天的愿望许完了',
                onClick: () => openSheet('write'),
                disabled: remainingWishes === 0,
              },
              {
                key: 'mine',
                icon: Sparkles,
                tip: data?.unseenReplies ? `${data.unseenReplies} 条回应还没看` : '我许的愿望',
                badge: data?.unseenReplies || 0,
                onClick: () => openSheet('mine'),
              },
              {
                key: 'helped',
                icon: HandHeart,
                tip: data?.unseenHelped
                  ? `${data.unseenHelped} 个帮过的愿望有新动静`
                  : '我帮过的愿望',
                badge: data?.unseenHelped || 0,
                onClick: () => openSheet('helped'),
              },
            ]
      }
    />
  );

  // 墙上的每一条都是一张贴纸：纸色按分类走，顶上一枚图钉，点正文就能写一句
  const wallList = (
    <div className="space-y-4">
      {!wall.length ? (
        <p className="py-16 text-center text-[12px] text-ash">
          墙上还空着。许一个愿望，或者过一会儿再来看看。
        </p>
      ) : (
        <div className="ff-wall__notes grid grid-cols-1 items-start gap-x-4 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          {wall.map((w) => {
            const editing = replyTo === w.id;
            return (
              <article
                key={w.id}
                className="ff-note"
                data-cat={w.category}
                data-mine={w.isMine ? 'true' : undefined}
                data-editing={editing ? 'true' : undefined}
              >
                <span aria-hidden className="ff-note__pin" />
                <div className="flex items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className="ff-note__tag">{categoryLabel(rules, w.category)}</span>
                    {/* 自己那几张靠右上角的折角认（纯视觉），读屏靠这句 */}
                    {w.isMine && <span className="sr-only">你自己的愿望</span>}
                    {/* 已实现的愿望继续留在墙上，打个标，别人照样能补一句 */}
                    {w.doneAt && <span className="ff-note__done">已实现</span>}
                  </span>
                  <span className="ff-note__stamp">
                    {w.replyCount > 0 ? `${w.replyCount} 人回应` : '还没人搭把手'} ·{' '}
                    {timeAgo(w.createdAt)}
                  </span>
                </div>

                {/* 点正文就等于「我来帮」：比先找按钮再点少一步 */}
                <button
                  type="button"
                  onClick={() => {
                    // 自己的愿望不能回应（服务端会拒），别打开一个发不出去的输入框
                    if (editing || w.isMine) return;
                    setReplyTo(w.id);
                    setReplyText('');
                  }}
                  className="text-left"
                >
                  <span className="ff-note__text block whitespace-pre-wrap break-words">
                    {w.content}
                  </span>
                </button>

                {/* 别人写的回应都摆出来，看到「有人在帮」才愿意开口 */}
                {w.replies.length > 0 && (
                  <div className="ff-note__replies">
                    {w.replies.map((r) => (
                      <p key={r.id} className="ff-note__reply break-words">
                        {r.content}
                      </p>
                    ))}
                    {w.replyCount > w.replies.length && (
                      <p className="ff-note__more">
                        还有 {w.replyCount - w.replies.length} 条回应
                      </p>
                    )}
                  </div>
                )}

                {/* 输入框浮在便贴上层：绝对定位，不参与网格排版，
                    展开时不会把这一行其它便贴一起撑高 */}
                {editing && (
                  <div className="ff-note__editor">
                    <textarea
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      maxLength={rules.replyMaxLength}
                      rows={3}
                      autoFocus
                      placeholder="写一句想对 TA 说的话，对方只会看到这句。"
                      className="ff-note__input"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="ff-note__count">
                        {Array.from(replyText).length} / {rules.replyMaxLength}
                      </span>
                      {/* 「先不写了」贴着发送按钮：都是这一格里的动作，别再单独占一条底栏 */}
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(null);
                            setReplyText('');
                          }}
                          className="ff-note__act"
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
                  </div>
                )}

                {/* 举报只在 hover 时从左下角浮出来；展开输入框后整条底栏让位给输入框 */}
                {/* 自己那张不摆任何操作：大厅只负责看和帮别人，
                    上下架统一在「我许的」里做。别人的才给举报和「我来帮」 */}
                {!editing && !w.isMine && (
                  <div className="ff-note__foot">
                    <button
                      type="button"
                      onClick={() => setReportId(w.id)}
                      disabled={busy}
                      className="ff-note__report"
                      aria-label="举报这个愿望"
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
                      className="ff-note__act"
                    >
                      <HeartHandshake className="h-3 w-3" />
                      {w.repliedByMe ? '再帮一句' : '我来帮'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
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

  // 大厅就是一整面墙：便利贴钉在上面，内容压在墙上
  const hall = (
    <div className="relative flex min-h-full w-full flex-col">
      {!data?.guest && (
        <div className="ff-wall" aria-hidden>
          <div className="ff-wall__lamp" />
        </div>
      )}
      {data?.guest ? (
        <GuestGate
          icon={HeartHandshake}
          title={
            data.reason === 'banned'
              ? '账号已被封禁，暂时不能许愿或回应。'
              : data.reason === 'disabled'
                ? '许愿墙暂时关闭了，过阵子再来看看。'
                : data.reason === 'closed'
                  ? '下班了，许愿墙也一起打烊了。'
                  : '注册后就能留下自己的小愿望，也能帮别人一个忙。'
          }
          description={
            data.reason === 'banned'
              ? '如有疑问，可以在「反馈」里联系管理员。'
              : data.reason === 'disabled'
                ? '已经许下的愿望都还在，重新开启后可以继续回应。'
                : data.reason === 'closed'
                  ? undefined
                  : '游客身份是一次性的，出了问题无从追溯，所以许愿墙只对注册用户开放。'
          }
          href={
            data.reason === 'banned' || data.reason === 'disabled' || data.reason === 'closed'
              ? undefined
              : '/register?from=wish'
          }
        />
      ) : (
        <div className="relative z-10 mx-auto w-full max-w-[720px] px-5 py-5 lg:max-w-[1040px]">
          {wallList}
        </div>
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
          subtitle="匿名挂在墙上，等一个刚好路过的人"
          size="auto"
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
          {/* 类型放在输入框上面：先定调子，再动笔，写起来更省力 */}
          <div className="flex flex-wrap gap-1.5">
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
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={rules.maxLength}
            rows={7}
            autoFocus
            placeholder="比如：最近有点累，想听一首能安静下来的歌。"
            className="ff-field mt-3 w-full text-sm"
          />
          {/* 只在开始写之后才露出计数，空着的时候不多占一行 */}
          {text.length > 0 && (
            <p className="mt-1.5 text-right text-[11px] text-ash">
              {Array.from(text).length} / {rules.maxLength}
            </p>
          )}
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
                const tags = wishTags(w);
                return (
                  <div key={w.id} className="rounded-xl border border-gray-100 bg-white p-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        {tags.map((t) => (
                          <span key={t.label} className={t.tone}>
                            {t.label}
                          </span>
                        ))}
                      </span>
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

                    {/* 每条都有上下架：在墙上就能下架，下架了就能挂回去，
                        跟有没有实现、有没有过期都无关 */}
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      {w.status === 'open' && !w.removedAt && !w.hiddenAt && (
                        <button
                          type="button"
                          onClick={() => setDoneId(w.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-700"
                        >
                          <Check className="h-3 w-3" />
                          标记已实现
                        </button>
                      )}
                      {w.removedAt ? (
                        <button
                          type="button"
                          onClick={() => putBack(w.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-700"
                        >
                          <ArrowUpFromLine className="h-3 w-3" />
                          上架
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => takeDown(w.id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                        >
                          <ArrowDownToLine className="h-3 w-3" />
                          下架
                        </button>
                      )}
                      {w.removedAt && (
                        <span className="text-[11px] text-ash">{putBackHint(w)}</span>
                      )}
                    </div>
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
                        ? '不在大厅展示了'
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

      {/* 标记已实现：状态只能由许愿的人自己改，改之前再确认一次（写完不能回退） */}
      {doneId && (
        <Modal
          title="标记为已实现？"
          subtitle="这个状态只有许愿的你能改"
          size="xs"
          icon={<Check className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={busy ? () => {} : () => setDoneId(null)}
        >
          <p className="ff-confirm-text">
            标记之后不能再改回「还挂着」。愿望会留在墙上、带一个「已实现」的标，其他人仍然可以在下面补一句。
          </p>
          <div className="ff-confirm-actions">
            <button
              type="button"
              className="ff-btn ff-btn--ghost"
              onClick={() => setDoneId(null)}
              disabled={busy}
            >
              取消
            </button>
            <button
              type="button"
              className="ff-btn ff-btn--primary"
              onClick={() => {
                const id = doneId;
                setDoneId(null);
                void done(id);
              }}
              disabled={busy}
            >
              确认已实现
            </button>
          </div>
        </Modal>
      )}

      {/* 举报：单独一层弹窗，压在「我帮的」之上也没问题 */}
      {reportId && (
        <ReportDialog
          title="举报这个愿望"
          subtitle="会送到管理员那里，对方看不到是谁报的"
          types={REPORT_TYPES}
          maxDetail={200}
          onSubmit={submitReport}
          onClose={() => setReportId(null)}
        />
      )}
    </>
  );

  // 顶部轻提示：宽度随文字走，2.6 秒后自动消失
  const toast = notice && (
    <div
      role="status"
      className={`fixed left-1/2 top-5 z-[70] -translate-x-1/2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm text-white shadow-lg ${
        notice.bad ? 'bg-rose-500' : 'bg-emerald-500'
      }`}
    >
      {notice.text}
    </div>
  );

  if (variant === 'inline') {
    return (
      <>
        {panelBody}
        {sheets}
        {toast}
      </>
    );
  }

  return (
    <>
      <Modal
        title="许愿墙"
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
      {toast}
    </>
  );
}
