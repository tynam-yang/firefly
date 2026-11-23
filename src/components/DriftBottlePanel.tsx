'use client';

// 短句漂流瓶面板：投一瓶、捞一个、收/回信，三个页签。
//
// 交互上的几个取舍：
//   - 捞到的瓶子同一时间只显示一个，回复或放弃后才会去捞下一个，
//     避免「一次性捞十个再慢慢回」这种囤积行为。
//   - 举报做两步确认（按钮变成「确认举报」），不用原生 confirm，风格统一。
//   - 面板不展示任何对方的身份信息，只有一句「来自一位陌生萤火虫」。

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  Loader2,
  MessageSquareQuote,
  Send,
  Undo2,
  Waves,
} from 'lucide-react';
import Modal from './Modal';

type MyBottle = {
  id: string;
  content: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  reply: string | null;
  repliedAt: string | null;
  replySeenAt: string | null;
  reportCount: number;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
};

type FishedBottle = {
  id: string;
  content: string;
  status: string;
  fishedAt: string | null;
  repliedAt: string | null;
  reply: string | null;
  hiddenAt: string | null;
  removedAt: string | null;
};

type Summary = {
  guest: boolean;
  reason?: 'banned' | 'guest' | 'closed';
  rules: { minLength: number; maxLength: number; dailyThrows: number; dailyFishes: number };
  today?: { thrown: number; fished: number; reports: number };
  unseenReplies?: number;
  mine?: MyBottle[];
  fished?: FishedBottle[];
  error?: string;
};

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

/** 「我丢的」瓶子的状态文案：一句话说清它现在在哪 */
function mineStatus(b: MyBottle): { label: string; tone: string } {
  if (b.hiddenAt && !b.removedAt) return { label: '举报过多，已隐藏', tone: 'text-rose-600' };
  if (b.removedAt) {
    return {
      label: b.removedReason === '作者撤回' ? '你已撤回' : b.removedReason ?? '已下架',
      tone: 'text-ash',
    };
  }
  if (b.status === 'pool') {
    if (new Date(b.expiresAt).getTime() < Date.now()) return { label: '已过期', tone: 'text-ash' };
    return { label: '漂在海里', tone: 'text-amber-600' };
  }
  if (b.status === 'fished') {
    return b.reply
      ? { label: '收到回信', tone: b.replySeenAt ? 'text-emerald-600' : 'text-emerald-700 font-semibold' }
      : { label: '被捞走了，还没回信', tone: 'text-ash' };
  }
  return { label: '已离池', tone: 'text-ash' };
}

export default function DriftBottlePanel({
  onClose,
  onUnseenChange,
  initialTab = 'pool',
  variant = 'modal',
}: {
  onClose: () => void;
  // 回信红点随面板刷新，让会话列表下方入口的提示及时消失
  onUnseenChange?: (count: number) => void;
  // 有未读回信时直接从「我丢的」打开，省得再点一次页签
  initialTab?: 'pool' | 'mine' | 'fished';
  // inline：铺满右侧对话区域（非弹窗）；modal：保留原弹窗形态
  variant?: 'modal' | 'inline';
}) {
  const [tab, setTab] = useState<'pool' | 'mine' | 'fished'>(initialTab);
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  // 当前捞到手里的瓶子
  const [caught, setCaught] = useState<{ id: string; content: string; fishedAt: string | null } | null>(
    null,
  );
  const [replyText, setReplyText] = useState('');
  const [replyDone, setReplyDone] = useState(false);
  const [confirmReport, setConfirmReport] = useState(false);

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
      const res = await fetch('/api/drift', { cache: 'no-store' });
      applySummary((await res.json()) as Summary);
    } catch {
      flash('读取失败，请稍后再试', true);
    } finally {
      setLoading(false);
    }
  }, [applySummary]);

  useEffect(() => {
    // 按项目里的既有写法把请求放在 then 回调里，避免在 effect 内同步 setState
    let alive = true;
    fetch('/api/drift', { cache: 'no-store' })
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

  // 切到「我丢的」时清红点
  useEffect(() => {
    if (tab !== 'mine' || !data || data.guest) return;
    void fetch('/api/drift/seen', { method: 'POST' }).catch(() => {});
    onUnseenChange?.(0);
  }, [tab, data, onUnseenChange]);

  async function throwBottle() {
    if (busy) return;
    const content = text.trim();
    if (!content) {
      flash('先写一句话', true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch('/api/drift', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '投放失败，请稍后再试', true);
        return;
      }
      setText('');
      flash('瓶子已经丢进海里了，等一个陌生人来捞');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function fish() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    setConfirmReport(false);
    try {
      const res = await fetch('/api/drift/fish', { method: 'POST' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '捞取失败，请稍后再试', true);
        setCaught(null);
        return;
      }
      setCaught(json.bottle);
      setReplyText('');
      setReplyDone(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function reply() {
    if (!caught || busy) return;
    const content = replyText.trim();
    if (!content) {
      flash('写一句回信再发出去', true);
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/drift/${caught.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '回信失败，请稍后再试', true);
        return;
      }
      setReplyDone(true);
      flash('回信已经送到对方那里了');
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function report() {
    if (!caught || busy) return;
    if (!confirmReport) {
      setConfirmReport(true);
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(`/api/drift/${caught.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: '内容不当' }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '举报失败，请稍后再试', true);
        return;
      }
      flash('已举报，管理员会尽快处理');
      setCaught(null);
      setConfirmReport(false);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function recall(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/drift/${id}`, { method: 'DELETE' });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        flash(json?.error ?? '撤回失败', true);
        return;
      }
      flash('已从海里收回');
      await load();
    } finally {
      setBusy(false);
    }
  }

  const rules = data?.rules ?? { minLength: 4, maxLength: 60, dailyThrows: 5, dailyFishes: 5 };
  const remainingThrows = Math.max(0, rules.dailyThrows - (data?.today?.thrown ?? 0));
  const remainingFishes = Math.max(0, rules.dailyFishes - (data?.today?.fished ?? 0));

  // 内容体：弹窗与内嵌两种形态共用，避免维护两份
  const body = (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-ash">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在看海…
        </div>
      ) : data?.guest ? (
        <div className="py-6 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50">
            <Waves className="h-6 w-6 text-amber-600" />
          </div>
          {data.reason === 'banned' ? (
            <>
              <p className="text-sm leading-relaxed text-mist">账号已被封禁，暂时不能投瓶或捞瓶。</p>
              <p className="mt-2 text-xs leading-relaxed text-ash">
                如有疑问，可以在「反馈」里联系管理员。
              </p>
            </>
          ) : data.reason === 'closed' ? (
            <p className="text-sm leading-relaxed text-mist">下班了，漂流瓶也一起归林了。</p>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-mist">
                注册后就能投瓶、捞瓶、收陌生人的回信。
              </p>
              <p className="mt-2 text-xs leading-relaxed text-ash">
                游客身份是一次性的，出了问题无从追溯，所以漂流瓶只对注册用户开放。
              </p>
              <button
                type="button"
                onClick={() => {
                  window.location.href = '/register?from=bottle';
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
                ['pool', '漂流池'],
                [
                  'mine',
                  `我丢的${data?.mine?.length ? ` · ${data.mine.length}` : ''}`,
                ],
                [
                  'fished',
                  `我捞的${data?.fished?.length ? ` · ${data.fished.length}` : ''}`,
                ],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => {
                  setTab(value);
                  setNotice(null);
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

          {tab === 'pool' && (
            <div className="space-y-3">
              {/* 投一瓶 */}
              <div className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[11px] font-medium tracking-wide text-amber-600">
                    写一句话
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
                  placeholder="比如：今天在地铁上看到一束很漂亮的光，想起好久没抬头了。"
                  className="ff-field w-full text-sm"
                />
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-ash">
                    {remainingThrows > 0
                      ? `今天还能投 ${remainingThrows} 瓶`
                      : '今天投完了，明天再来'}
                  </span>
                  <button
                    type="button"
                    onClick={throwBottle}
                    disabled={busy || remainingThrows === 0}
                    className="ff-btn ff-btn--primary ff-btn--sm"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                    丢进海里
                  </button>
                </div>
              </div>

              {/* 捞一个 */}
              {caught ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <div className="mb-1 flex items-center justify-between text-[11px] text-ash">
                    <span>捞到一只 · 来自一位陌生萤火虫</span>
                    <button
                      type="button"
                      onClick={() => {
                        setCaught(null);
                        setConfirmReport(false);
                      }}
                      className="text-ash underline-offset-2 hover:text-mist hover:underline"
                    >
                      放回海里
                    </button>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-mist">
                    {caught.content}
                  </p>

                  {replyDone ? (
                    <p className="mt-2 text-[12px] text-emerald-600">
                      回信已经送出去了。这只瓶子从海里消失了，对方会在「我丢的」里看到。
                    </p>
                  ) : (
                    <>
                      <textarea
                        value={replyText}
                        onChange={(e) => setReplyText(e.target.value)}
                        maxLength={rules.maxLength}
                        rows={2}
                        placeholder="回一句什么？对方只会看到这句话，看不到你是谁。"
                        className="ff-field mt-2 w-full text-sm"
                      />
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={report}
                          disabled={busy}
                          className={`inline-flex items-center gap-1 text-[11px] ${
                            confirmReport
                              ? 'font-semibold text-rose-600'
                              : 'text-ash hover:text-rose-600'
                          }`}
                        >
                          <Flag className="h-3 w-3" />
                          {confirmReport ? '确认举报？' : '举报'}
                        </button>
                        <button
                          type="button"
                          onClick={reply}
                          disabled={busy || !replyText.trim()}
                          className="ff-btn ff-btn--primary ff-btn--sm"
                        >
                          {busy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <MessageSquareQuote className="h-3.5 w-3.5" />
                          )}
                          回信
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-gray-200 px-3 py-3">
                  <p className="text-[12px] leading-relaxed text-ash">
                    自己投的不会出现在这里，捞起即从池中消失。
                  </p>
                  <button
                    type="button"
                    onClick={fish}
                    disabled={busy || remainingFishes === 0}
                    className="ff-btn ff-btn--quiet ff-btn--sm shrink-0"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Waves className="h-3.5 w-3.5" />}
                    捞一个
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === 'mine' && (
            <div className="space-y-2">
              {!data?.mine?.length ? (
                <p className="py-8 text-center text-[12px] text-ash">
                  你还没投过瓶子。写一句话丢进海里，看看会被谁捞起来。
                </p>
              ) : (
                data.mine.map((b) => {
                  const status = mineStatus(b);
                  return (
                    <div
                      key={b.id}
                      className="rounded-xl border border-gray-100 bg-gray-50 p-3"
                    >
                      <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                        <span className={status.tone}>{status.label}</span>
                        <span className="text-ash">{timeAgo(b.createdAt)}</span>
                      </div>
                      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                        {b.content}
                      </p>
                      {b.reply && !b.removedAt && (
                        <div className="mt-2 rounded-lg bg-gray-100 px-3 py-2">
                          <div className="mb-1 flex items-center gap-1 text-[11px] text-emerald-600">
                            <MessageSquareQuote className="h-3 w-3" />
                            陌生人的回信 · {timeAgo(b.repliedAt)}
                          </div>
                          <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-mist">
                            {b.reply}
                          </p>
                        </div>
                      )}
                      {b.status === 'pool' && !b.removedAt && !b.hiddenAt && (
                        <button
                          type="button"
                          onClick={() => recall(b.id)}
                          disabled={busy}
                          className="mt-2 inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                        >
                          <Undo2 className="h-3 w-3" />
                          撤回
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'fished' && (
            <div className="space-y-2">
              {!data?.fished?.length ? (
                <p className="py-8 text-center text-[12px] text-ash">
                  还没捞过瓶子。去漂流池捞一个，回一句话，那个人会收到。
                </p>
              ) : (
                data.fished.map((b) => (
                  <div key={b.id} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-ash">
                      <span>{b.hiddenAt || b.removedAt ? '已隐藏' : b.reply ? '已回信' : '还没回信'}</span>
                      <span>{timeAgo(b.fishedAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                      {b.content}
                    </p>
                    {b.reply && (
                      <p className="mt-2 border-l-2 border-amber-400/40 pl-2 text-[13px] leading-relaxed text-amber-700">
                        {b.reply}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          <p className="pt-1 text-[11px] leading-relaxed text-ash/80">
            一句话 {rules.minLength}–{rules.maxLength} 字 · 捞起即离池 · 7 天没人捞会自动沉底 · 违规下架封号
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
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-cyan-600 text-white">
            <Waves className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold text-gray-900">短句漂流瓶</h2>
            <p className="truncate text-[11px] text-gray-400">写一句话丢进海里，等一个陌生人捞起来</p>
          </div>
        </div>
        {body}
        <div className="flex h-12 flex-shrink-0 items-center border-t border-gray-100 bg-white px-4 text-[11px] text-gray-400">
          {data?.guest
            ? '漂流瓶仅对注册用户开放'
            : `今日可投 ${remainingThrows} 瓶 · 可捞 ${remainingFishes} 个`}
        </div>
      </div>
    );
  }

  return (
    <Modal
      title="短句漂流瓶"
      subtitle="写一句话丢进海里，等一个陌生人捞起来"
      size="auto"
      icon={<Waves className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto text-[11px] text-ash">
            {data?.guest
              ? '漂流瓶仅对注册用户开放'
              : `今日可投 ${remainingThrows} 瓶 · 可捞 ${remainingFishes} 个`}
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
