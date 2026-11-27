'use client';

// 短句漂流瓶：只留一个大厅——海面上一只瓶子随浪漂过来，点它就能捞起来。
// 写一瓶 / 我丢的 / 我捞的 都收进顶栏图标，点开是弹窗，避免大厅被表单和列表撑满。
//
// 交互上的几个取舍：
//   - 捞到的瓶子同一时间只显示一个，回复或放弃后才会去捞下一个，
//     避免「一次性捞十个再慢慢回」这种囤积行为。
//   - 举报走独立弹窗：先选类型，再补一句说明（选填），点「提交举报」才发请求。
//   - 面板不展示任何对方的身份信息，只有一句「来自一位陌生朋友」。

import { useCallback, useEffect, useRef, useState } from 'react';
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
import GuestGate from './GuestGate';
import Modal from './Modal';
import PanelHallHeader from './PanelHallHeader';
import ReportDialog, { type ReportPayload, reportReasonText } from './ReportDialog';

// 瓶子往来的最后一条消息：mine 表示是不是自己发的
type LastMessage = { senderId: number; content: string; createdAt: string; mine: boolean };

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
  lastMessage?: LastMessage | null;
  // 轮到对方回复后才能接话；隐藏/下架后也不可回复
  canReply?: boolean;
};

type FishedBottle = {
  id: string;
  content: string;
  status: string;
  fishedAt: string | null;
  fishedSeenAt: string | null;
  repliedAt: string | null;
  reply: string | null;
  hiddenAt: string | null;
  removedAt: string | null;
  lastMessage?: LastMessage | null;
  canReply?: boolean;
};

type Summary = {
  guest: boolean;
  reason?: 'disabled' | 'banned' | 'guest' | 'closed';
  rules: { minLength: number; maxLength: number; dailyThrows: number; dailyFishes: number };
  today?: { thrown: number; fished: number; reports: number };
  unseenReplies?: number;
  // 我捞到但还没查看的瓶数，打开「我捞的」后清零
  unseenFished?: number;
  mine?: MyBottle[];
  fished?: FishedBottle[];
  error?: string;
};

type Sheet = null | 'write' | 'mine' | 'fished';

// 海面上同时漂着好几只瓶子：近处大、远处小，位置与漂浮节奏各不相同
const SEA_BOTTLES = [
  { left: '14%', bottom: 'calc(42% - 22px)', scale: 1, drift: '18s', driftDelay: '0s', bob: '4.6s', bobDelay: '0s', far: false },
  { left: '60%', bottom: 'calc(42% - 54px)', scale: 0.82, drift: '23s', driftDelay: '-6s', bob: '5.4s', bobDelay: '-1.2s', far: false },
  { left: '33%', bottom: 'calc(42% - 92px)', scale: 0.7, drift: '27s', driftDelay: '-13s', bob: '6.2s', bobDelay: '-2.6s', far: true },
  { left: '74%', bottom: 'calc(42% - 100px)', scale: 0.62, drift: '31s', driftDelay: '-4s', bob: '5.8s', bobDelay: '-3.4s', far: true },
];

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
    // 最后一句是自己说的：轮到对方，等回应
    if (b.lastMessage?.mine) return { label: '等对方回复', tone: 'text-ash' };
    return b.reply
      ? { label: '收到回信', tone: b.replySeenAt ? 'text-emerald-600' : 'text-emerald-700 font-semibold' }
      : { label: '被捞走了，还没回信', tone: 'text-ash' };
  }
  return { label: '已离池', tone: 'text-ash' };
}

/** 海面上的玻璃瓶：一点点倾斜的瓶身，里面卷着一张纸 */
/** 玻璃瓶：颜色交给 CSS，浅色主题下白描边会消失在浅水面上 */
function BottleArt({ scale = 1 }: { scale?: number }) {
  return (
    <svg
      width={Math.round(52 * scale)}
      height={Math.round(88 * scale)}
      viewBox="0 0 46 78"
      fill="none"
      aria-hidden="true"
    >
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
  // 弹窗内的即时错误：字数不够等提示留在弹窗里，不用顶部 toast
  const [caughtError, setCaughtError] = useState<string | null>(null);

  // 点开某一瓶：查看往来记录并继续回复（作者与捞取者都能点开）
  const [threadBottle, setThreadBottle] = useState<{ id: string; content: string } | null>(null);

  // 顶部轻提示：2.6 秒后自动消失，样式与聊天页保持一致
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

  // 「我丢的」弹窗开着的时候，回信一律按已看处理：服务端已经记过账，
  // 本地刷新数据时也把数字按 0 处理，否则偶尔重新拉一次列表数字又会跳回来。
  const mineOpenRef = useRef(false);

  const applySummary = useCallback(
    (json: Summary) => {
      const next = mineOpenRef.current ? { ...json, unseenReplies: 0 } : json;
      setData(next);
      onUnseenChange?.(next.unseenReplies ?? 0);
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

  // 打开「我丢的」时清红点：数字在点击那一刻已经本地归零，这里只负责让服务端记账，
  // 否则下次刷新还会弹回来。「带 unread 直接打开」这条路径靠下面的派生值兜住。
  useEffect(() => {
    mineOpenRef.current = sheet === 'mine';
    if (sheet !== 'mine') return;
    onUnseenChange?.(0);
    if (!data || data.guest || !data.unseenReplies) return;
    void fetch('/api/drift/seen', { method: 'POST' }).catch(() => {});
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
      setCaughtError(null);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function reply() {
    if (!caught || busy) return;
    const content = replyText.trim();
    if (!content) {
      setCaughtError('写一句回信再发出去');
      return;
    }
    setBusy(true);
    setCaughtError(null);
    try {
      const res = await fetch(`/api/drift/${caught.id}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setCaughtError(json?.error ?? '回信失败，请稍后再试');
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

  const rules = data?.rules ?? { minLength: 1, maxLength: 200, dailyThrows: 5, dailyFishes: 5 };
  const remainingThrows = Math.max(0, rules.dailyThrows - (data?.today?.thrown ?? 0));
  const remainingFishes = Math.max(0, rules.dailyFishes - (data?.today?.fished ?? 0));
  // 「我丢的」弹窗开着时入口按 0 显示：数据偶尔慢一步回来，不该让数字闪回来
  const mineUnseen = sheet === 'mine' ? 0 : data?.unseenReplies ?? 0;

  const header = (
    <PanelHallHeader
      onBack={onClose}
      icon={Waves}
      tone="sky"
      title="漂流瓶"
      subtitle="写一句话丢进海里，等一个陌生人捞起"
      showTheme
      actions={
        data?.guest
          ? []
          : [
              {
                key: 'write',
                icon: PenLine,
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
                tip: mineUnseen ? `${mineUnseen} 封回信还没看` : '我丢出去的瓶子',
                badge: mineUnseen,
                onClick: () => {
                  setNotice(null);
                  setSheet('mine');
                  // 点开这一刻数字就该没了，不等后续刷新；同时让服务端记成已读
                  if (data?.unseenReplies) {
                    void fetch('/api/drift/seen', { method: 'POST' }).catch(() => {});
                    setData((prev) => (prev ? { ...prev, unseenReplies: 0 } : prev));
                  }
                },
              },
              {
                key: 'fished',
                icon: Fish,
                tip:
                  data?.unseenFished ? `${data.unseenFished} 只新捞到的瓶子还没看` : '我捞过的瓶子',
                badge: data?.unseenFished || 0,
                onClick: () => {
                  setNotice(null);
                  setSheet('fished');
                  // 打开即视为已查看：标记到服务端并让入口数字立即消失
                  if (data?.unseenFished) {
                    void fetch('/api/drift/fished/seen', { method: 'POST' }).catch(() => {});
                    setData((prev) => (prev ? { ...prev, unseenFished: 0 } : prev));
                  }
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

          {SEA_BOTTLES.map((b, i) => (
            <div
              key={i}
              className={`ff-sea__drift ${b.far ? 'ff-sea__drift--far' : ''}`}
              style={{
                left: b.left,
                bottom: b.bottom,
                animationDuration: b.drift,
                animationDelay: b.driftDelay,
              }}
            >
              <button
                type="button"
                onClick={fish}
                disabled={busy || remainingFishes === 0}
                data-tip="捞起这只瓶子"
                aria-label="捞起这只瓶子"
                className="ff-sea__bottle"
                style={{ animationDuration: b.bob, animationDelay: b.bobDelay }}
              >
                <BottleArt scale={b.scale} />
              </button>
            </div>
          ))}

          {/* 整只船都能点：船体与「捞一瓶」标签是同一个热区 */}
          <div
            role="button"
            tabIndex={0}
            aria-label="捞一瓶"
            aria-disabled={busy || remainingFishes === 0}
            data-disabled={busy || remainingFishes === 0 ? 'true' : undefined}
            onClick={() => {
              if (!busy && remainingFishes > 0) void fish();
            }}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !busy && remainingFishes > 0) {
                e.preventDefault();
                void fish();
              }
            }}
            className="ff-sea__boat"
          >
            <BoatArt />
            <span className="ff-sea__boat-btn">
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Waves className="h-3 w-3" />}
              捞一瓶
            </span>
          </div>
        </div>
      )}

      {/* 这一层只负责排布文字与入口：整层不接事件，点得到的只有 dock 和它里面的按钮，
          否则它会把下面海面上的瓶子挡住 */}
      <div className="pointer-events-none relative z-10 flex w-full flex-1 flex-col">
        {data?.guest ? (
          <div className="pointer-events-auto mx-auto flex w-full max-w-[620px] flex-1 flex-col px-5 lg:max-w-[1000px]">
            <GuestGate
              icon={Waves}
              title={
                data.reason === 'banned'
                  ? '账号已被封禁，暂时不能投瓶或捞瓶。'
                  : data.reason === 'disabled'
                    ? '漂流瓶暂时关闭了，过阵子再来看看。'
                    : data.reason === 'closed'
                      ? '下班了，漂流瓶也一起打烊了。'
                      : '注册后就能投瓶、捞瓶、收陌生人的回信。'
              }
              description={
                data.reason === 'banned'
                  ? '如有疑问，可以在「反馈」里联系管理员。'
                  : data.reason === 'disabled'
                    ? '已投入的瓶子都还在，重新开启后可以继续捞。'
                    : data.reason === 'closed'
                      ? undefined
                      : '游客身份是一次性的，出了问题无从追溯，所以漂流瓶只对注册用户开放。'
              }
              href={
                data.reason === 'banned' ||
                data.reason === 'disabled' ||
                data.reason === 'closed'
                  ? undefined
                  : '/register?from=bottle'
              }
            />
          </div>
        ) : (
          <div className="ff-sea__dock pointer-events-auto mt-auto">
            <div className="mx-auto w-full max-w-[620px] px-5 pb-4 lg:max-w-[1000px]">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
                <span>{remainingThrows > 0 ? `今天还能投 ${remainingThrows} 瓶` : '今天投完了，明天再来'}</span>
                <span className="opacity-50">·</span>
                <span>{remainingFishes > 0 ? `还能捞 ${remainingFishes} 个` : '今天捞够了'}</span>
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
          subtitle="写点此刻想说的，写完就交给海"
          size="auto"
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
            rows={7}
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
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setThreadBottle({ id: b.id, content: b.content })}
                    className="block w-full rounded-xl border border-gray-100 bg-white p-3 text-left transition hover:border-amber-300"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2 text-[11px]">
                      <span className={status.tone}>{status.label}</span>
                      <span className="text-ash">{timeAgo(b.createdAt)}</span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                      {b.content}
                    </p>
                    {b.lastMessage && (
                      <p className="mt-2 truncate rounded-lg bg-gray-100 px-3 py-2 text-[13px] text-mist">
                        <span className="text-ash">{b.lastMessage.mine ? '我：' : '对方：'}</span>
                        {b.lastMessage.content}
                      </p>
                    )}
                  </button>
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
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setThreadBottle({ id: b.id, content: b.content })}
                  className="block w-full rounded-xl border border-gray-100 bg-white p-3 text-left transition hover:border-amber-300"
                >
                  <div className="mb-1 flex items-center justify-between gap-2 text-[11px] text-ash">
                    <span>
                      {b.hiddenAt || b.removedAt
                        ? '已隐藏'
                        : b.canReply
                          ? '对方回复了'
                          : b.lastMessage
                            ? '等你回复'
                            : '还没回信'}
                    </span>
                    <span>{timeAgo(b.fishedAt)}</span>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">
                    {b.content}
                  </p>
                  {b.lastMessage && (
                    <p className="mt-2 truncate border-l-2 border-amber-400/40 pl-2 text-[13px] text-amber-700">
                      <span className="text-ash">{b.lastMessage.mine ? '我：' : '对方：'}</span>
                      {b.lastMessage.content}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        </Modal>
      )}

      {/* 瓶子往来：作者与捞取者交替回复，只能接对方的话 */}
      {threadBottle && (
        <BottleThreadDialog
          bottleId={threadBottle.id}
          maxLength={rules.maxLength}
          onClose={() => setThreadBottle(null)}
          onChanged={() => {
            void load();
          }}
          onSent={() => flash('已经送到对方那里了')}
        />
      )}

      {/* 捞到的瓶子：回复 / 放回海里 / 举报 */}
      {caught && (
        <Modal
          title="捞到一只瓶子"
          subtitle="来自一位陌生朋友"
          size="auto"
          icon={<Waves className="h-[18px] w-[18px]" strokeWidth={1.7} />}
          onClose={() => {
            setCaught(null);
            setReportOpen(false);
            setCaughtError(null);
          }}
          footer={
            replyDone ? (
              <button
                type="button"
                onClick={() => {
                  setCaught(null);
                  setReportOpen(false);
                  setCaughtError(null);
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
                    setCaughtError(null);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                >
                  <Undo2 className="h-3 w-3" />
                  放回海里
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCaught(null);
                    setReportOpen(false);
                    setCaughtError(null);
                  }}
                  className="ff-btn ff-btn--quiet ml-auto"
                >
                  关 闭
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
              回信已经送出去了。对方回复后，可以在「我捞的」里继续聊。
            </p>
          ) : (
            <>
              <textarea
                value={replyText}
                onChange={(e) => {
                  setReplyText(e.target.value);
                  setCaughtError(null);
                }}
                maxLength={rules.maxLength}
                rows={3}
                placeholder="回一句什么？对方只会看到这句话，看不到你是谁。"
                className="ff-field mt-3 w-full text-sm"
              />
              {caughtError && (
                <p role="alert" className="mt-1.5 text-[11px] text-rose-500">
                  {caughtError}
                </p>
              )}
              {/* 字数与发送按钮同一行：字数弱化在左，按钮短小靠右 */}
              <div className="mt-2 flex items-center gap-3">
                <span className="text-[11px] tabular-nums text-ash">
                  {Array.from(replyText).length} / {rules.maxLength}
                </span>
                <button
                  type="button"
                  onClick={reply}
                  disabled={busy || !replyText.trim()}
                  className="ff-btn ff-btn--primary ff-btn--cta ml-auto"
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageSquareQuote className="h-3.5 w-3.5" />
                  )}
                  回 信
                </button>
              </div>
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
        title="漂流瓶"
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
      {toast}
    </>
  );
}

type ThreadData = {
  bottle: { id: string; content: string; hiddenAt: string | null; removedAt: string | null };
  isAuthor: boolean;
  canReply: boolean;
  messages: { id: string; content: string; createdAt: string; mine: boolean }[];
};

/** 瓶子往来记录：气泡形式展示双方消息，轮到自己时才能输入 */
function BottleThreadDialog({
  bottleId,
  maxLength,
  onClose,
  onChanged,
  onSent,
}: {
  bottleId: string;
  maxLength: number;
  onClose: () => void;
  onChanged: () => void;
  onSent: () => void;
}) {
  const [thread, setThread] = useState<ThreadData | null>(null);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/drift/${bottleId}/thread`);
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? '对话加载失败，请稍后再试');
        return;
      }
      setThread(json);
      setError(null);
    } finally {
      setLoading(false);
    }
  }, [bottleId]);

  useEffect(() => {
    void load();
  }, [load]);

  // 新消息进来后滚到底部
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread?.messages.length, loading]);

  async function send() {
    const content = text.trim();
    if (!content) {
      setError('写一句话再发出去');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/drift/${bottleId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(json?.error ?? '发送失败，请稍后再试');
        return;
      }
      setText('');
      await load();
      onChanged();
      onSent();
    } finally {
      setBusy(false);
    }
  }

  const closed = !!thread?.bottle.hiddenAt || !!thread?.bottle.removedAt;

  // 发送收进底部操作条，和「投一只瓶子」保持同一套：正文只留输入框，
  // 不在输入框下面再单摆一个又宽又空的按钮
  return (
    <Modal
      title="瓶子对话"
      subtitle="只有你们两个人看得到，身份始终保密"
      size="auto"
      icon={<Fish className="h-[18px] w-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
      footer={
        thread?.canReply ? (
          <>
            <span className="mr-auto text-[11px] tabular-nums text-ash">
              {Array.from(text).length} / {maxLength}
            </span>
            <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet">
              关 闭
            </button>
            <button
              type="button"
              onClick={send}
              disabled={busy || !text.trim()}
              className="ff-btn ff-btn--primary ff-btn--cta"
            >
              {busy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              发 送
            </button>
          </>
        ) : (
          <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet ml-auto">
            关 闭
          </button>
        )
      }
    >
      {loading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="h-5 w-5 animate-spin text-ash" />
        </div>
      ) : !thread ? (
        <p className="py-8 text-center text-[12px] text-rose-500">{error ?? '对话加载失败，请稍后再试'}</p>
      ) : (
        <>
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5">
            <p className="mb-1 text-[11px] text-amber-700">瓶子里的话</p>
            <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed text-mist">
              {thread?.bottle.content}
            </p>
          </div>

          <div ref={listRef} className="mt-3 max-h-[240px] space-y-2 overflow-y-auto pr-1">
            {!thread?.messages.length ? (
              thread?.isAuthor ? (
                <p className="py-6 text-center text-[12px] text-ash">
                  还没有人回应，等它被捞起来吧。
                </p>
              ) : null
            ) : (
              thread.messages.map((m) => (
                <div key={m.id} className={`flex ${m.mine ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`msg-bubble max-w-[80%] rounded-2xl px-3 py-2 ${
                      m.mine
                        ? 'bg-firefly text-gray-900 rounded-br-sm'
                        : 'border border-gray-100 bg-gray-100 text-mist rounded-bl-sm'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">{m.content}</p>
                    <p className={`mt-1 text-[10px] ${m.mine ? 'text-gray-700/60' : 'text-ash'}`}>
                      {timeAgo(m.createdAt)}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {thread?.canReply ? (
            <>
              <textarea
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setError(null);
                }}
                maxLength={maxLength}
                rows={3}
                placeholder="回一句什么？对方只会看到这句话，看不到你是谁。"
                className="ff-field mt-3 w-full text-sm"
              />
              {error && (
                <p role="alert" className="mt-1.5 text-[11px] text-rose-500">
                  {error}
                </p>
              )}
            </>
          ) : closed ? (
            <p className="mt-3 border-t border-gray-100 pt-3 text-[12px] text-ash">
              这只瓶子已被隐藏或下架，不能再回复了。
            </p>
          ) : null}
        </>
      )}
    </Modal>
  );
}
