'use client';

// 短句漂流瓶：只留一个大厅——海面上一只瓶子随浪漂过来，点它就能捞起来。
// 写一瓶 / 我丢的 / 我捞的 都收进顶栏图标，点开是弹窗，避免大厅被表单和列表撑满。
//
// 交互上的几个取舍：
//   - 捞到的瓶子同一时间只显示一个，回复或放弃后才会去捞下一个，
//     避免「一次性捞十个再慢慢回」这种囤积行为。
//   - 举报走独立弹窗：先选类型，再补一句说明（选填），点「提交举报」才发请求。
//   - 面板不展示任何对方的身份信息，只有一句「来自一位陌生萤火虫」。

import { useCallback, useEffect, useState } from 'react';
import {
  Fish,
  Flag,
  Loader2,
  MessageSquareQuote,
  PenLine,
  Send,
  Undo2,
  Waves,
} from 'lucide-react';
import Modal from './Modal';
import PanelHallHeader from './PanelHallHeader';
import ReportDialog, { type ReportPayload, reportReasonText } from './ReportDialog';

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

type Sheet = null | 'write' | 'mine' | 'fished';

// 漂流瓶能报的问题：瓶子只有一句话，类型就够定位，补充说明交给用户自己决定填不填
const REPORT_TYPES = ['内容低俗', '广告拉人', '人身攻击', '违法信息', '其他'];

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

/** 海面上的玻璃瓶：一点点倾斜的瓶身，里面卷着一张纸 */
/** 玻璃瓶：颜色交给 CSS，浅色主题下白描边会消失在浅水面上 */
function BottleArt() {
  return (
    <svg width="52" height="88" viewBox="0 0 46 78" fill="none" aria-hidden="true">
      <rect className="ff-bottle__cork" x="17" y="2" width="12" height="6" rx="2.5" />
      <path
        className="ff-bottle__glass"
        d="M18 8h10v6.5c0 3.6 7 5.4 7 13.5v36c0 5.4-4.2 8.5-12 8.5s-12-3.1-12-8.5V28c0-8.1 7-9.9 7-13.5V8Z"
        strokeWidth="1.7"
      />
      <path className="ff-bottle__rim" d="M15.5 24c5 1.6 10 1.6 15 0" strokeWidth="1.4" />
      <rect
        className="ff-bottle__note"
        x="16"
        y="32"
        width="14"
        height="20"
        rx="2.5"
        transform="rotate(-9 23 42)"
      />
      <path className="ff-bottle__ink" d="M19 38h8M19 43h6" strokeWidth="1.3" transform="rotate(-9 23 42)" />
    </svg>
  );
}

/** 岸边的小船：顶上挂一片帆，和瓶子一样轻轻起伏 */
function BoatArt() {
  return (
    <svg width="78" height="50" viewBox="0 0 78 50" fill="none" aria-hidden="true">
      <path d="M6 34h66l-9 11H15L6 34Z" fill="#8a5a37" />
      <path d="M6 34h66l-2 3H8l-2-3Z" fill="#a9713f" />
      <rect x="37" y="6" width="2.6" height="28" rx="1.3" fill="#c9a06a" />
      <path d="M41 8l20 23H41V8Z" fill="#f3e6c8" opacity="0.92" />
      <path d="M34 12l-14 19h14V12Z" fill="#e9dcc0" opacity="0.75" />
    </svg>
  );
}

export default function DriftBottlePanel({
  onClose,
  onUnseenChange,
  initialTab = 'pool',
  variant = 'modal',
}: {
  onClose?: () => void;
  // 回信红点随面板刷新，让会话列表下方入口的提示及时消失
  onUnseenChange?: (count: number) => void;
  // 有未读回信时直接打开「我丢的」弹窗
  initialTab?: 'pool' | 'mine' | 'fished';
  variant?: 'modal' | 'inline';
}) {
  const [sheet, setSheet] = useState<Sheet>(initialTab === 'mine' ? 'mine' : initialTab === 'fished' ? 'fished' : null);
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
  const [reportOpen, setReportOpen] = useState(false);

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

  // 打开「我丢的」时清红点
  useEffect(() => {
    if (sheet !== 'mine' || !data || data.guest) return;
    void fetch('/api/drift/seen', { method: 'POST' }).catch(() => {});
    onUnseenChange?.(0);
  }, [sheet, data, onUnseenChange]);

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
      setSheet(null);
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
    setReportOpen(false);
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

  // 举报：弹窗里选类型 + 可选补充说明，返回 null 表示成功
  async function submitReport({ type, detail }: ReportPayload): Promise<string | null> {
    if (!caught) return '这只瓶子已经不在了';
    try {
      const res = await fetch(`/api/drift/${caught.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReasonText({ type, detail }) }),
      });
      // 409 是「已经举报过」，按成功处理，别让人反复点
      if (!res.ok && res.status !== 409) {
        const json = await res.json().catch(() => null);
        return json?.error ?? '举报失败，请稍后再试';
      }
      flash(res.status === 409 ? '你已经举报过这只瓶子了' : '已举报，管理员会尽快处理');
      setCaught(null);
      setReplyText('');
      await load();
      return null;
    } catch {
      return '举报失败，请稍后再试';
    }
  }

  const rules = data?.rules ?? { minLength: 4, maxLength: 60, dailyThrows: 5, dailyFishes: 5 };
  const remainingThrows = Math.max(0, rules.dailyThrows - (data?.today?.thrown ?? 0));
  const remainingFishes = Math.max(0, rules.dailyFishes - (data?.today?.fished ?? 0));

  const header = (
    <PanelHallHeader
      icon={Waves}
      tone="sky"
      title="短句漂流瓶"
      subtitle="写一句话丢进海里，等一个陌生人捞起"
      actions={
        data?.guest
          ? []
          : [
              {
                key: 'write',
                icon: PenLine,
                accent: true,
                tip: remainingThrows > 0 ? `写一句话（今天还能投 ${remainingThrows} 瓶）` : '今天的瓶子投完了',
                onClick: () => {
                  setNotice(null);
                  setSheet('write');
                },
                disabled: remainingThrows === 0 || !!data?.reason,
              },
              {
                key: 'mine',
                icon: Send,
                tip: data?.unseenReplies ? `${data.unseenReplies} 封回信还没看` : '我丢出去的瓶子',
                badge: data?.unseenReplies || 0,
                onClick: () => {
                  setNotice(null);
                  setSheet('mine');
                },
              },
              {
                key: 'fished',
                icon: Fish,
                tip: '我捞过的瓶子',
                badge: data?.fished?.length,
                onClick: () => {
                  setNotice(null);
                  setSheet('fished');
                },
              },
            ]
      }
    />
  );

  // 大厅就是一整片海：海面铺满整个区域，瓶子和小船漂在水上，
  // 提示与两个入口压在浪上（底部 dock），不再是一条「水池 + 白底说明」的拼贴。
  const hall = (
    <div className="relative flex min-h-full w-full flex-col">
      {/* 数据还没回来时先不画海，避免空白海面闪一下 */}
      {!data?.guest && (
        <div className="ff-sea">
          <div className="ff-sea__glow" />
          <div className="ff-sea__wave ff-sea__wave--1" />
          <div className="ff-sea__wave ff-sea__wave--2" />
          <div className="ff-sea__wave ff-sea__wave--3" />

          <div className="ff-sea__drift">
            <button
              type="button"
              onClick={fish}
              disabled={busy || remainingFishes === 0}
              data-tip="捞起这只瓶子"
              aria-label="捞起这只瓶子"
              className="ff-sea__bottle"
            >
              <BottleArt />
            </button>
          </div>

          <div className="ff-sea__boat">
            <BoatArt />
            <button
              type="button"
              onClick={fish}
              disabled={busy || remainingFishes === 0}
              className="ff-sea__boat-btn"
            >
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Waves className="h-3 w-3" />}
              捞一瓶
            </button>
          </div>
        </div>
      )}

      {/* 这一层只负责排布文字与入口：整层不接事件，点得到的只有 dock 和它里面的按钮，
          否则它会把下面海面上的瓶子挡住 */}
      <div className="pointer-events-none relative z-10 flex w-full flex-1 flex-col">
        {notice && (
          <div className="px-5 pt-4">
            <p
              role="status"
              className={`mx-auto max-w-[620px] rounded-lg px-3 py-2 text-[12px] leading-relaxed lg:max-w-[1000px] ${
                notice.bad
                  ? 'bg-rose-500/12 text-rose-600 ring-1 ring-rose-500/25'
                  : 'bg-emerald-500/12 text-emerald-600 ring-1 ring-emerald-500/25'
              }`}
            >
              {notice.text}
            </p>
          </div>
        )}

        {data?.guest ? (
          <div className="pointer-events-auto mx-auto flex w-full max-w-[620px] flex-1 flex-col justify-center px-5 py-8 text-center lg:max-w-[1000px]">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50">
              <Waves className="h-6 w-6 text-amber-600" />
            </div>
            {data.reason === 'banned' ? (
              <p className="text-sm leading-relaxed text-mist">账号已被封禁，暂时不能投瓶或捞瓶。</p>
            ) : data.reason === 'closed' ? (
              <p className="text-sm leading-relaxed text-mist">下班了，漂流瓶也一起归林了。</p>
            ) : (
              <>
                <p className="text-sm leading-relaxed text-mist">
                  注册后就能投瓶、捞瓶、收陌生人的回信。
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
          <div className="ff-sea__dock pointer-events-auto mt-auto">
            <div className="mx-auto w-full max-w-[620px] px-5 pb-4 lg:max-w-[1000px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span>{remainingThrows > 0 ? `今天还能投 ${remainingThrows} 瓶` : '今天投完了，明天再来'}</span>
                <span className="opacity-50">·</span>
                <span>{remainingFishes > 0 ? `还能捞 ${remainingFishes} 个` : '今天捞够了'}</span>
              </div>

              {/* 海边的两个抽屉：图标入口之外再给一条可点的文字，找得到人才会用 */}
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setSheet('mine');
                  }}
                  className="ff-sea__entry"
                >
                  <Send className="h-3.5 w-3.5 flex-shrink-0 text-amber-500" />
                  <span className="truncate">我丢的瓶子</span>
                  <span className="ml-auto flex-shrink-0 opacity-70">
                    {data?.unseenReplies ? (
                      <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] text-white">
                        {data.unseenReplies > 99 ? '99+' : data.unseenReplies}
                      </span>
                    ) : (
                      data?.mine?.length ?? 0
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    setSheet('fished');
                  }}
                  className="ff-sea__entry"
                >
                  <Fish className="h-3.5 w-3.5 flex-shrink-0 text-teal-500" />
                  <span className="truncate">我捞过的</span>
                  <span className="ml-auto flex-shrink-0 opacity-70">{data?.fished?.length ?? 0}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  const panelBody = (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-gray-50">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ash">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在看海…
          </div>
        ) : (
          hall
        )}
      </div>
    </div>
  );

  const sheets = (
    <>
      {/* 写一瓶 */}
      {sheet === 'write' && (
        <Modal
          title="投一只瓶子"
          subtitle={`一句话就好，${rules.minLength}–${rules.maxLength} 字`}
          size="sm"
          icon={<PenLine className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
          footer={
            <>
              <span className="mr-auto text-[11px] text-ash">
                {remainingThrows > 0 ? `今天还能投 ${remainingThrows} 瓶` : '今天投完了'}
              </span>
              <button
                type="button"
                onClick={throwBottle}
                disabled={busy || remainingThrows === 0}
                className="ff-btn ff-btn--primary"
              >
                {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
                丢进海里
              </button>
            </>
          }
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={rules.maxLength}
            rows={5}
            autoFocus
            placeholder="比如：今天在地铁上看到一束很漂亮的光，想起好久没抬头了。"
            className="ff-field w-full text-sm"
          />
          <p className="mt-1.5 text-right text-[11px] text-ash">
            {Array.from(text).length} / {rules.maxLength}
          </p>
        </Modal>
      )}

      {/* 我丢的 */}
      {sheet === 'mine' && (
        <Modal
          title="我丢的瓶子"
          subtitle="被捞走、收到回信都会在这里出现"
          size="lg"
          icon={<Send className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-2">
            {!data?.mine?.length ? (
              <p className="py-8 text-center text-[12px] text-ash">
                你还没投过瓶子。写一句话丢进海里，看看会被谁捞起来。
              </p>
            ) : (
              data.mine.map((b) => {
                const status = mineStatus(b);
                return (
                  <div key={b.id} className="rounded-xl border border-gray-100 bg-white p-3">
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
                  </div>
                );
              })
            )}
          </div>
        </Modal>
      )}

      {/* 我捞的 */}
      {sheet === 'fished' && (
        <Modal
          title="我捞过的瓶子"
          subtitle="回过的信，对方会收到"
          size="lg"
          icon={<Fish className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => setSheet(null)}
        >
          <div className="space-y-2">
            {!data?.fished?.length ? (
              <p className="py-8 text-center text-[12px] text-ash">
                还没捞过瓶子。去海面上点一只，回一句话，那个人会收到。
              </p>
            ) : (
              data.fished.map((b) => (
                <div key={b.id} className="rounded-xl border border-gray-100 bg-white p-3">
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
        </Modal>
      )}

      {/* 捞到的瓶子：回复 / 放回海里 / 举报 */}
      {caught && (
        <Modal
          title="捞到一只瓶子"
          subtitle="来自一位陌生萤火虫"
          size="sm"
          icon={<Waves className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => {
            setCaught(null);
            setReportOpen(false);
          }}
          footer={
            replyDone ? (
              <button
                type="button"
                onClick={() => {
                  setCaught(null);
                  setReportOpen(false);
                }}
                className="ff-btn ff-btn--primary ml-auto"
              >
                知道了
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setReportOpen(true)}
                  disabled={busy}
                  className="inline-flex items-center gap-1 text-[11px] text-ash transition hover:text-rose-600"
                >
                  <Flag className="h-3 w-3" />
                  举报
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCaught(null);
                    setReportOpen(false);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                >
                  <Undo2 className="h-3 w-3" />
                  放回海里
                </button>
                <button
                  type="button"
                  onClick={reply}
                  disabled={busy || !replyText.trim()}
                  className="ff-btn ff-btn--primary ml-auto"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageSquareQuote className="h-3.5 w-3.5" />
                  )}
                  回信
                </button>
              </>
            )
          }
        >
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-mist">
              {caught.content}
            </p>
          </div>

          {replyDone ? (
            <p className="mt-3 text-[12px] text-emerald-600">
              回信已经送出去了。这只瓶子从海里消失了，对方会在「我丢的」里看到。
            </p>
          ) : (
            <>
              <textarea
                value={replyText}
                onChange={(e) => setReplyText(e.target.value)}
                maxLength={rules.maxLength}
                rows={3}
                placeholder="回一句什么？对方只会看到这句话，看不到你是谁。"
                className="ff-field mt-3 w-full text-sm"
              />
            </>
          )}
        </Modal>
      )}

      {/* 举报：单独一层弹窗，压在「捞到的瓶子」上面 */}
      {caught && reportOpen && (
        <ReportDialog
          title="举报这只瓶子"
          subtitle="会送到管理员那里，对方看不到是谁报的"
          types={REPORT_TYPES}
          onSubmit={submitReport}
          onClose={() => setReportOpen(false)}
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
        title="短句漂流瓶"
        subtitle="写一句话丢进海里，等一个陌生人捞起来"
        size="lg"
        icon={<Waves className="w-[18px] h-[18px]" strokeWidth={1.7} />}
        onClose={() => onClose?.()}
        footer={
          <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet ml-auto">
            关 闭
          </button>
        }
      >
        {/* 弹窗形态里内容区没有确定高度，min-h 兜底，海面才不会塌成 0 */}
        <div className="min-h-[460px]">{hall}</div>
      </Modal>
      {sheets}
    </>
  );
}
