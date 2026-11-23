'use client';

// 许愿墙面板：愿望墙 / 我许的 / 我帮的 三个页签。
//
// 交互上的取舍：
//   - 愿望不消耗、不抢占，谁路过都能帮；同一个人对同一个愿望只能回应一次。
//   - 不展示任何身份，墙上只有愿望本身和「一位陌生萤火虫」的回应。
//   - 回应入口不默认展开，点「我来帮」才出现输入框，避免满屏输入框的压力。
//   - 举报做两步确认（按钮变成「确认举报」），不用原生 confirm，风格统一。

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Flag,
  HeartHandshake,
  Loader2,
  MessageSquareQuote,
  Send,
  Undo2,
} from 'lucide-react';
import Modal from './Modal';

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
  mine?: MyWish[];
  helped?: HelpedWish[];
  error?: string;
};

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
const CATEGORY_TONE: Record<string, string> = {
  song: 'bg-amber-50 text-amber-700',
  cheer: 'bg-emerald-50 text-emerald-700',
  advice: 'bg-violet-100 text-violet-700',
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

export default function WishWallPanel({
  onClose,
  onUnseenChange,
  initialTab = 'wall',
  variant = 'modal',
}: {
  onClose: () => void;
  // 回应红点随面板刷新，让会话列表下方入口的提示及时消失
  onUnseenChange?: (count: number) => void;
  // 有未读回应时直接从「我许的」打开
  initialTab?: 'wall' | 'mine' | 'helped';
  // inline：铺满右侧对话区域（非弹窗）；modal：保留原弹窗形态
  variant?: 'modal' | 'inline';
}) {
  const [tab, setTab] = useState<'wall' | 'mine' | 'helped'>(initialTab);
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [category, setCategory] = useState<Category>('other');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  // 正在回应的愿望
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyText, setReplyText] = useState('');
  const [confirmReport, setConfirmReport] = useState<string | null>(null);

  const flash = (text: string, bad = false) => setNotice({ text, bad });

  const applySummary = useCallback(
    (json: Summary) => {
      setData(json);
      onUnseenChange?.(json.unseenReplies ?? 0);
    },
    [onUnseenChange],
  );

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/wish', { cache: 'no-store' });
      applySummary((await res.json()) as Summary);
    } catch {
      flash('读取失败，请稍后再试', true);
    } finally {
      setLoading(false);
    }
  }, [applySummary]);

  useEffect(() => {
    let alive = true;
    fetch('/api/wish', { cache: 'no-store' })
      .then((res) => res.json())
      .then((json: Summary) => {
        if (!alive) return;
        setData(json);
        onUnseenChange?.(json.unseenReplies ?? 0);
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

  // 切到「我许的」时清红点
  useEffect(() => {
    if (tab !== 'mine' || !data || data.guest) return;
    void fetch('/api/wish/seen', { method: 'POST' }).catch(() => {});
    onUnseenChange?.(0);
  }, [tab, data, onUnseenChange]);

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
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function report(id: string) {
    if (busy) return;
    if (confirmReport !== id) {
      setConfirmReport(id);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/wish/${id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: '内容不当' }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '举报失败，请稍后再试', true);
        return;
      }
      setConfirmReport(null);
      flash('已举报，管理员会尽快处理');
      await load();
    } finally {
      setBusy(false);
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
      await load();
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
      await load();
    } finally {
      setBusy(false);
    }
  }

  const rules = data?.rules ?? FALLBACK_RULES;
  const remainingWishes = Math.max(0, rules.dailyWishes - (data?.today?.wishes ?? 0));
  const remainingHelps = Math.max(0, rules.dailyHelps - (data?.today?.helps ?? 0));

  // 内容体：弹窗与内嵌两种形态共用
  const body = (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-ash">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在看墙…
        </div>
      ) : data?.guest ? (
        <div className="py-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50">
            <HeartHandshake className="h-6 w-6 text-amber-600" />
          </div>
          {data.reason === 'banned' ? (
            <>
              <p className="text-sm leading-relaxed text-mist">账号已被封禁，暂时不能许愿或回应。</p>
              <p className="mt-2 text-xs leading-relaxed text-ash">
                如有疑问，可以在「反馈」里联系管理员。
              </p>
            </>
          ) : data.reason === 'closed' ? (
            <p className="text-sm leading-relaxed text-mist">下班了，许愿墙也一起归林了。</p>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-mist">
                注册后就能留下自己的小愿望，也能帮别人一个忙。
              </p>
              <p className="mt-2 text-xs leading-relaxed text-ash">
                游客身份是一次性的，出了问题无从追溯，所以许愿墙只对注册用户开放。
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
        <div className="space-y-3">
          <div className="ff-seg ff-seg--full">
            {(
              [
                ['wall', '愿望墙'],
                ['mine', `我许的${data?.mine?.length ? ` · ${data.mine.length}` : ''}`],
                ['helped', `我帮的${data?.helped?.length ? ` · ${data.helped.length}` : ''}`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setTab(value);
                  setNotice(null);
                  setReplyTo(null);
                  setConfirmReport(null);
                }}
                data-active={tab === value}
                className="ff-seg__item"
              >
                {label}
              </button>
            ))}
          </div>

          {notice && (
            <p
              role="status"
              className={`rounded-lg px-3 py-2 text-[12px] leading-relaxed ${
                notice.bad
                  ? 'bg-rose-50 text-rose-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {notice.text}
            </p>
          )}

          {tab === 'wall' && (
            <div className="space-y-2.5">
              {/* 许一个愿望 */}
              <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium tracking-wide text-amber-600">
                    留一个小愿望
                  </span>
                  <span className="text-[11px] text-ash">
                    {Array.from(text).length} / {rules.maxLength}
                  </span>
                </div>
                <textarea
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={rules.maxLength}
                  rows={2}
                  placeholder="比如：最近有点累，想听一首能安静下来的歌。"
                  className="ff-field w-full text-sm"
                />
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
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
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ash">
                    {remainingWishes > 0 ? `今天还能许 ${remainingWishes} 个` : '今天许完了，明天再来'}
                  </span>
                  <button
                    type="button"
                    onClick={postWish}
                    disabled={busy || remainingWishes === 0}
                    className="ff-btn ff-btn--primary ff-btn--sm"
                  >
                    {busy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    挂到墙上
                  </button>
                </div>
              </div>

              {!data?.wishes?.length ? (
                <p className="py-8 text-center text-[12px] text-ash">
                  墙上还空着。许一个愿望，或者过一会儿再来看看。
                </p>
              ) : (
                data.wishes.map((w) => (
                  <div key={w.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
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
                          onClick={() => report(w.id)}
                          disabled={busy}
                          className={`inline-flex items-center gap-1 text-[11px] ${
                            confirmReport === w.id
                              ? 'font-semibold text-rose-600'
                              : 'text-ash hover:text-rose-600'
                          }`}
                        >
                          <Flag className="h-3 w-3" />
                          {confirmReport === w.id ? '确认举报？' : '举报'}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTo(w.id);
                            setReplyText('');
                            setConfirmReport(null);
                          }}
                          className="ff-btn ff-btn--quiet ff-btn--sm"
                        >
                          <HeartHandshake className="h-3.5 w-3.5" />
                          {w.repliedByMe ? '再帮一句' : '我来帮'}
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'mine' && (
            <div className="space-y-2">
              {!data?.mine?.length ? (
                <p className="py-8 text-center text-[12px] text-ash">
                  你还没许过愿望。写一句丢到墙上，看看谁会帮你。
                </p>
              ) : (
                data.mine.map((w) => {
                  const status = wishStatus(w);
                  return (
                    <div key={w.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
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
                            <p
                              key={r.id}
                              className="break-words text-[13px] leading-relaxed text-mist/90"
                            >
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
          )}

          {tab === 'helped' && (
            <div className="space-y-2">
              {!data?.helped?.length ? (
                <p className="py-8 text-center text-[12px] text-ash">
                  还没帮过谁。去愿望墙看看，也许你的一句话正好有人需要。
                </p>
              ) : (
                data.helped.map((w) => (
                  <div key={w.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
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
          )}

          <p className="pt-1 text-[11px] leading-relaxed text-ash/80">
            一句话 {rules.minLength}–{rules.maxLength} 字 · 全程匿名 · 每人每个愿望只能回应一次 · 14
            天无人回应自动沉底 · 违规下架封号
          </p>
        </div>
      )}
    </div>
  );

  // 内嵌形态：铺满右侧对话区域，带自己的顶栏（返回按钮）与底部说明条
  if (variant === 'inline') {
    return (
      <div className="flex h-full min-h-0 flex-col bg-gray-50">
        <div className="flex h-14 flex-shrink-0 items-center gap-3 border-b border-gray-100 bg-white px-4">
          <button
            type="button"
            onClick={onClose}
            aria-label="返回"
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 to-orange-500 text-white">
            <HeartHandshake className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-gray-900">许愿墙</h2>
            <p className="truncate text-[11px] text-gray-400">匿名留一句小愿望，路过的人愿意就搭把手</p>
          </div>
        </div>
        {body}
        <div className="flex h-12 flex-shrink-0 items-center border-t border-gray-100 bg-white px-4 text-[11px] text-gray-400">
          {data?.guest
            ? '许愿墙仅对注册用户开放'
            : `今日还可许 ${remainingWishes} 个 · 可帮 ${remainingHelps} 次`}
        </div>
      </div>
    );
  }

  return (
    <Modal
      title="许愿墙"
      subtitle="匿名留一句小愿望，路过的人愿意就搭把手"
      size="lg"
      icon={<HeartHandshake className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-[11px] text-ash">
            {data?.guest
              ? '许愿墙仅对注册用户开放'
              : `今日还可许 ${remainingWishes} 个 · 可帮 ${remainingHelps} 次`}
          </span>
          <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet">
            关 闭
          </button>
        </>
      }
    >
      {body}
    </Modal>
  );
}
