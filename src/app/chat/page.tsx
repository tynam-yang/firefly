'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  Send,
  MessageSquarePlus,
  Users,
  LogOut,
  User,
  Search,
  ChevronLeft,
  ChevronRight,
  AtSign,
  EyeOff,
  RefreshCw,
  UserCheck,
  Smile,
  MessageCircle,
  Copy,
  Quote,
  ImagePlus,
  Loader2,
  Pencil,
  KeyRound,
  Camera,
  Pin,
  Trash2,
  Undo2,
  Ban,
  LifeBuoy,
  Megaphone,
  Bot,
  X,
  Sparkles,
  Waves,
  HeartHandshake,
  Heart,
  Settings2,
  Puzzle,
} from 'lucide-react';
import UserAvatar, { isImageAvatar } from '@/components/UserAvatar';
import Modal from '@/components/Modal';
import NightScreen from '@/components/NightScreen';
import DriftBottlePanel from '@/components/DriftBottlePanel';
import WishWallPanel from '@/components/WishWallPanel';
import DatingPanel from '@/components/DatingPanel';
import TacitPanel from '@/components/TacitPanel';
import SettingsPanel from '@/components/SettingsPanel';
import ImageViewer from '@/components/ImageViewer';
import ThemeToggle from '@/components/ThemeToggle';
import GlobalTooltip from '@/components/GlobalTooltip';
import type { MessageWithSender } from './types';
import { getTitle } from '@/lib/title-ladder';
import { formatNextLamp, getNightDateLabel } from '@/lib/night-card';
import {
  DEFAULT_UI_PREFS,
  parseUiPrefs,
  type UiPrefKey,
  type UiPrefs,
} from '@/lib/ui-prefs';
import {
  DEFAULT_FEATURE_FLAGS,
  parseFeatureFlags,
  type FeatureFlags,
} from '@/lib/features-shared';

type ConversationItem = {
  id: string;
  type: string;
  name: string;
  description?: string | null;
  isPublic: boolean;
  requireApprove: boolean;
  memberCount: number;
  // 当天在群里发过言的去重人数
  todaySpeakers?: number;
  joined?: boolean;
  lastMessage?: {
    senderName: string;
    content: string;
    createdAt: string;
  } | null;
  unreadCount?: number;
  pinned?: boolean;
  banned?: boolean;
  // 我在该群的角色：owner / admin / member
  myRole?: string | null;
  // 群公告：每个群仅一条
  announcement?: {
    content: string;
    createdAt: string | null;
    by: string | null;
  } | null;
  // 我已读群公告的时间（服务端记录，重启 / 换设备后依然有效）
  announcementSeenAt?: string | null;
  memberAvatars?: { id: number; name: string; avatar?: string | null }[];
  // 匿名速聊：双方真实身份互不可见，会话当天有效
  anonymous?: boolean;
};

// 匿名速聊中对方是真人（而非兜底机器人）：头像与昵称统一匿名
function isAnonymousPartner(conv: ConversationItem | null) {
  if (!conv?.anonymous) return false;
  const avatar = conv.memberAvatars?.[0];
  return !avatar || avatar.id === -1;
}

// 群聊陪聊机器人：按真人展示（自己的头像与昵称），不打机器人徽标
function isAmbientSender(sender?: { isBot?: boolean; botKind?: string | null } | null) {
  return !!sender?.isBot && sender.botKind === 'ambient';
}

// 陪聊机器人的头像底色：一人一色，看起来像不同的人
const AMB_BOT_COLORS = [
  '#E0A33C',
  '#5B8FD6',
  '#4FAF88',
  '#D2769F',
  '#7E6BD1',
  '#C98A4B',
  '#3FA9B0',
  '#A46FC0',
  '#CC6B6B',
  '#5FA35F',
];

// 群公告是否有未读红点：公告发布时间晚于「我最后查看的时间」才算未读。
// 已读时间取两处来源的最大值——服务端记录（跨设备 / 重启有效）+ 本地记录（老数据兜底）。
function isAnnouncementUnread(conv: ConversationItem, localSeen?: string) {
  const published = conv.announcement?.createdAt;
  if (!published) return false;
  const publishedAt = new Date(published).getTime();
  if (Number.isNaN(publishedAt)) return false;
  const seenAt = Math.max(
    conv.announcementSeenAt ? new Date(conv.announcementSeenAt).getTime() || 0 : 0,
    localSeen ? new Date(localSeen).getTime() || 0 : 0,
  );
  return publishedAt > seenAt;
}

type PendingRequest = {
  id: string;
  conversationId: string;
  conversationName: string;
  joiner: { id: number; name: string; avatar?: string | null };
};

type CurrentUser = {
  id: number;
  name: string;
  role: 'employee' | 'client' | 'colleague';
  isGuest: boolean;
  isSuperAdmin?: boolean;
  avatar?: string;
  phone?: string;
  realName?: string;
  gender?: string;
  // 界面偏好原始 JSON（parseUiPrefs 解析），游客为空
  uiPrefs?: string;
};

// WebSocket 下发的事件与发送回执
type SocketEvent = {
  type?: string;
  conversationId?: string;
  requestId?: string;
  ok?: boolean;
  status?: number;
  // 会话已过期：需要重新登录（区别于普通的发送失败）
  authExpired?: boolean;
  data?: { error?: string; moderated?: boolean } | null;
  error?: string;
};

// 格式化为 HH:MM:SS 倒计时
function formatCountdown(target: string | null, now: number): string {
  if (!target) return '';
  const diff = new Date(target).getTime() - now;
  if (diff <= 0) return '00:00:00';
  const total = Math.floor(diff / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
}

// 会话列表时间：今天显示 HH:MM，昨天显示"昨天"，本周显示周几，更早显示 MM-DD
function formatConvTime(iso: string | undefined | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return '昨天';
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays < 7) {
    const weeks = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return weeks[d.getDay()];
  }
  return `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

type MentionMember = {
  id: number;
  name: string;
  avatar?: string | null;
  isBot?: boolean;
  botKind?: string | null;
};

// 我的反馈 / 举报记录
type FeedbackItem = {
  id: string;
  type: string;
  title: string;
  content: string;
  imageUrl: string | null;
  status: string;
  reply: string | null;
  replyAt: string | null;
  createdAt: string;
};

// 日期分隔线文案：今天/昨天/周X/具体日期
function formatDateDivider(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return '今天';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return '昨天';
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays < 7) {
    const weeks = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return weeks[d.getDay()];
  }
  // 更早显示具体日期
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

// 消息 hover 时显示的完整时间：今天 HH:MM，昨天 昨天 HH:MM，本周 MM-DD HH:MM，更早 YYYY-MM-DD HH:MM
function formatMsgHoverTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return hm;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `昨天 ${hm}`;
  const diffDays = Math.floor((now.getTime() - d.getTime()) / 86400000);
  if (diffDays < 7) {
    return `${md} ${hm}`;
  }
  return `${d.getFullYear()}-${md} ${hm}`;
}

// 判断两条消息是否跨天（用于插入日期分隔线）
function isDifferentDay(isoA: string, isoB: string): boolean {
  return new Date(isoA).toDateString() !== new Date(isoB).toDateString();
}

// 高亮消息里的 @提及，用颜色与普通文字区分
function renderMentionText(text: string, mine: boolean, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  // 只识别行首或空白后的 @，避免把邮箱等误判为提及
  const re = /(^|\s)(@[^\s@]{1,24})/g;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = re.exec(text))) {
    const start = match.index + match[1].length;
    if (start > last) nodes.push(text.slice(last, start));
    nodes.push(
      <span
        key={`${keyPrefix}${start}`}
        className={`font-medium ${mine ? 'text-blue-700' : 'text-sky-600'}`}
      >
        {match[2]}
      </span>,
    );
    last = start + match[2].length;
  }

  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

// 运营埋点：fire-and-forget，失败不影响任何交互
function trackClient(
  event: 'visit' | 'register_view' | 'gate_speedchat' | 'gate_register',
  source?: string,
) {
  try {
    void fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
      body: JSON.stringify({ event, source }),
    });
  } catch {
    // 埋点失败静默忽略
  }
}

// 渲染消息正文：@提及高亮 + 可点击链接。
// 机器人引导游客注册时会带上 /register 链接，这里保证它真的能点。
function renderMentionContent(text: string, mine: boolean): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const linkRe = /(https?:\/\/[^\s<>()]+|\/register(?:\?[^\s<>()]*)?)/g;
  const linkClass = `underline underline-offset-2 break-all ${
    mine ? 'text-blue-700' : 'text-sky-600'
  }`;
  let last = 0;
  let match: RegExpExecArray | null;

  while ((match = linkRe.exec(text))) {
    if (match.index > last) {
      nodes.push(...renderMentionText(text.slice(last, match.index), mine, `t${last}-`));
    }
    const url = match[1];
    const external = /^https?:\/\//.test(url);
    // 站内注册链接不直接暴露地址，显示成引导文案，点击后正常跳转
    const isRegisterLink = !external && url.startsWith('/register');
    nodes.push(
      <a
        key={`l${match.index}`}
        href={url}
        className={`${linkClass} font-medium`}
        onClick={(e) => {
          e.stopPropagation();
          // 点机器人给的升级链接：记一次注册入口点击
          if (isRegisterLink) trackClient('gate_register', 'bot');
        }}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}
      >
        {isRegisterLink ? '点击此处一键注册' : url}
      </a>,
    );
    last = match.index + url.length;
  }

  if (last < text.length) {
    nodes.push(...renderMentionText(text.slice(last), mine, `t${last}-`));
  }
  return nodes.length > 0 ? nodes : [text];
}

// 输入框表情面板
const EMOJIS = [
  '😀', '😄', '😁', '😆', '😅', '😂', '🤣', '😊',
  '😇', '🙂', '🙃', '😉', '😌', '😍', '🥰', '😘',
  '😋', '😛', '😜', '🤪', '🤓', '😎', '🥳', '😏',
  '😒', '😞', '😔', '😟', '😕', '🥺', '😢', '😭',
  '😤', '😠', '😡', '🤬', '🤯', '😳', '🥵', '🥶',
  '😱', '😨', '😰', '😓', '🤗', '🤔', '🤭', '🤫',
  '😴', '🤤', '😵', '🤐', '🥴', '🤢', '😷', '🤒',
  '🤡', '💩', '👻', '💀', '👽', '🤖', '😺', '🙈',
  '💪', '👍', '👎', '👏', '🙏', '🤝', '👀', '🎉',
  '🔥', '💯', '❤️', '💛', '💚', '💙', '💜', '✨',
  '🌙', '☕', '🍜', '🍺', '🐟', '🦋', '🌿', '🧡',
];

// 钉钉风格群头像：成员头像组成的网格
function GroupAvatar({
  members,
  size = 32,
}: {
  members?: { id: number; name: string; avatar?: string | null }[];
  size?: number;
}) {
  const list = members ?? [];
  const count = Math.min(list.length, 9);

  if (count === 0) {
    return (
      <div
        className="rounded-lg border border-hair bg-panel-2 flex items-center justify-center flex-shrink-0"
        style={{ width: size, height: size }}
      >
        <Users className="w-4 h-4 text-flame" />
      </div>
    );
  }

  // 1人=1列，2-4人=2列，5-9人=3列
  const cols = count <= 1 ? 1 : count <= 4 ? 2 : 3;
  const gap = Math.max(1.5, Math.floor(size * 0.06));
  const pad = Math.max(1, Math.floor(size * 0.04));
  const itemSize = (size - pad * 2 - gap * (cols - 1)) / cols;

  return (
    <div
      className="rounded-lg bg-gray-100 flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, padding: pad }}
    >
      <div
        className="grid"
        style={{
          gridTemplateColumns: `repeat(${cols}, ${itemSize}px)`,
          gap,
        }}
      >
        {list.slice(0, count).map((m) => (
          <UserAvatar
            key={m.id}
            name={m.name}
            avatar={m.avatar}
            fallback="#6366f1"
            className="rounded-[3px] font-semibold"
            style={{
              width: itemSize,
              height: itemSize,
              fontSize: Math.max(7, Math.floor(itemSize * 0.42)),
            }}
          />
        ))}
      </div>
    </div>
  );
}

// 头衔徽章：仅在大群消息旁展示
function TitleBadge({ exp }: { exp: number }) {
  const t = getTitle(exp);
  return (
    <span
      className="inline-flex items-center rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-amber-700"
      data-tip={
        t.next
          ? `成长值 ${t.exp}，距「${t.next.name}」还差 ${t.remain}`
          : `成长值 ${t.exp}（已满级）`
      }
    >
      {t.name} Lv.{t.level}
    </span>
  );
}

// 机器人头像：暖金机器人 + 中性底色，不抢眼也不挑主题
function BotAvatar({ size = 36 }: { size?: number }) {
  return (
    <div
      className="bot-avatar flex items-center justify-center flex-shrink-0"
      style={{ width: size, height: size, borderRadius: size * 0.3 }}
      data-tip="AI 机器人"
    >
      <svg
        viewBox="0 0 32 32"
        style={{ width: size * 0.74, height: size * 0.74 }}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="botHead" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#FBE3A8" />
            <stop offset="1" stopColor="#E7B45A" />
          </linearGradient>
          <linearGradient id="botScreen" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#3B2C15" />
            <stop offset="1" stopColor="#241A0B" />
          </linearGradient>
        </defs>
        {/* 天线 */}
        <line
          x1="16"
          y1="5.6"
          x2="16"
          y2="9"
          stroke="#D9A33A"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <circle cx="16" cy="4" r="1.9" fill="#FFD77A" className="bot-antenna" />
        {/* 头部与耳朵 */}
        <rect
          x="5.6"
          y="8.8"
          width="20.8"
          height="17.4"
          rx="5.8"
          fill="url(#botHead)"
          stroke="#C8912F"
          strokeWidth="0.9"
        />
        <rect x="3" y="14" width="2.6" height="6.4" rx="1.3" fill="#E7B45A" />
        <rect x="26.4" y="14" width="2.6" height="6.4" rx="1.3" fill="#E7B45A" />
        {/* 面屏 */}
        <rect x="8.8" y="11.8" width="14.4" height="10" rx="3.6" fill="url(#botScreen)" />
        {/* 眼睛与笑 */}
        <rect x="11.9" y="14.4" width="2.4" height="3.8" rx="1.2" fill="#FFD77A" />
        <rect x="17.7" y="14.4" width="2.4" height="3.8" rx="1.2" fill="#FFD77A" />
        <path
          d="M13.9 23.5c1.4 1 2.9 1 4.2 0"
          stroke="#B07C1E"
          strokeWidth="1.2"
          strokeLinecap="round"
          fill="none"
        />
      </svg>
    </div>
  );
}

// 发送前在浏览器内压缩图片：最长边 1600px，减少上传与加载耗时
async function compressChatImage(file: File): Promise<File> {
  // GIF 保留动画，不做压缩
  if (file.type === 'image/gif') return file;
  if (file.size <= 400 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    // 透明区域铺白，避免转 JPEG 后变黑
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', {
      type: 'image/jpeg',
    });
  } catch {
    return file;
  }
}

// 侧栏宽度范围（默认宽度即最小值；224px 保证头部两行布局不拥挤）
const SIDEBAR_MIN_WIDTH = 224;
const SIDEBAR_MAX_WIDTH = 420;
const SIDEBAR_WIDTH_KEY = 'firefly-sidebar-width';
// 距离底部多少像素以内算“贴底”，此范围内新消息会自动跟随
const BOTTOM_THRESHOLD = 80;
// 每次拉取的消息条数（向上翻页用）
const MESSAGE_PAGE_SIZE = 50;
// 距离顶部多少像素时自动加载更早的消息
const TOP_LOAD_THRESHOLD = 60;
// 上翻超过这个距离，显示“回到最新消息”按钮
const JUMP_LATEST_THRESHOLD = 400;
// 普通用户只能撤回自己 2 分钟内发送的消息
const RECALL_WINDOW_MS = 2 * 60 * 1000;

// 合并新旧消息（按 id 去重 + 时间升序），避免轮询把已加载的历史消息冲掉
function mergeMessages(prev: MessageWithSender[], incoming: MessageWithSender[]) {
  const map = new Map(prev.map((m) => [m.id, m]));
  for (const m of incoming) map.set(m.id, m);
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export default function ChatPage() {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConv, setActiveConv] = useState<ConversationItem | null>(null);
  const [messages, setMessages] = useState<MessageWithSender[]>([]);
  // 是否还有更早的消息可加载
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [input, setInput] = useState('');
  const [replyTo, setReplyTo] = useState<MessageWithSender | null>(null);
  const [disabled, setDisabled] = useState(false);
  const [disabledText, setDisabledText] = useState('');
  // 归林卡片：今日来过人数 / 消息数 / 当日一句
  const [nightCard, setNightCard] = useState<{
    people: number;
    messages: number;
    line: string;
    dateLabel: string;
  } | null>(null);
  // 下班/上班倒计时
  const [nextChangeAt, setNextChangeAt] = useState<string | null>(null);
  const [workStart, setWorkStart] = useState('08:30');
  const [workEnd, setWorkEnd] = useState('17:30');
  const [nowMs, setNowMs] = useState(0);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showGroupsModal, setShowGroupsModal] = useState(false);
  const [showFindUserModal, setShowFindUserModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  // 匿名速聊匹配中：防止重复点击发起多次匹配
  const [matching, setMatching] = useState(false);
  // 游客点速聊：不置灰，改为弹出「注册即可匹配」的小卡片
  const [showGuestSpeedHint, setShowGuestSpeedHint] = useState(false);
  // 当日参与速聊的人数；null 表示还在读取
  const [speedParticipants, setSpeedParticipants] = useState<number | null>(null);
  // 漂流瓶：面板开关 + 别人回信但我还没读的瓶数（入口在会话列表下方）
  const [showDrift, setShowDrift] = useState(false);
  const [driftUnseen, setDriftUnseen] = useState(0);
  // 许愿墙：面板开关 + 我的愿望收到但还没看的回应数
  const [showWish, setShowWish] = useState(false);
  const [wishUnseen, setWishUnseen] = useState(0);
  // 相亲区：面板开关 + 待处理的申请数
  const [showDating, setShowDating] = useState(false);
  const [datingUnseen, setDatingUnseen] = useState(0);
  // 默契测验：面板开关（答题与结果在独立页面 /tacit/[token]）
  const [showTacit, setShowTacit] = useState(false);
  // 功能面板会占满右侧区域、把聊天区整体卸载。
  // 返回聊天时消息容器是重新挂载的（scrollTop 归零），需要重新贴底，否则会停在最早一页。
  const chatViewVisible = !showDrift && !showWish && !showDating && !showTacit;
  // 黑名单管理弹窗
  const [showBlacklistModal, setShowBlacklistModal] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  // 是否移动端：输入框提示文案需要更短，避免被右侧图标按钮遮挡
  const [isMobile, setIsMobile] = useState(false);
  const [edgeHover, setEdgeHover] = useState(false);
  // 侧栏宽度：默认与最小值 192px，最大 420px，可拖动调整
  const [sidebarWidth, setSidebarWidth] = useState(SIDEBAR_MIN_WIDTH);
  const [resizing, setResizing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<PendingRequest[]>([]);
  const [showPendingModal, setShowPendingModal] = useState(false);
  // 问题反馈 / 举报弹窗：null 关闭，'feedback' | 'report' 打开对应类型
  const [feedbackModal, setFeedbackModal] = useState<null | 'feedback' | 'report'>(null);
  // 头像旁设置菜单（编辑资料 / 更换头像 / 问题反馈 / 举报）
  const [showSettingsMenu, setShowSettingsMenu] = useState(false);
  // 设置弹窗：随机密聊 / 漂流瓶 / 许愿墙三个入口开关
  const [showSettings, setShowSettings] = useState(false);
  // 图片预览：点消息里的图就地放大，不再跳新标签页
  const [viewerImage, setViewerImage] = useState<string | null>(null);
  // 入口开关偏好：默认全开，登录后从 /api/auth/me 的 uiPrefs 读回
  const [prefs, setPrefs] = useState<UiPrefs>(DEFAULT_UI_PREFS);
  // 功能总开关：管理员在后台关掉后，入口与设置里的开关一起收起
  const [features, setFeatures] = useState<FeatureFlags>({ ...DEFAULT_FEATURE_FLAGS });
  // hover 头像时展开设置菜单（桌面）；点击用于触屏 / 无 hover 场景，二者共用一个菜单
  const [settingsHover, setSettingsHover] = useState(false);
  // 通用确认弹窗（封禁、结束速聊等操作），替代浏览器原生 confirm
  const [confirmAction, setConfirmAction] = useState<null | {
    title: string;
    message: string;
    confirmText: string;
    danger: boolean;
    run: () => void | Promise<void>;
  }>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; type: 'info' | 'error' } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  // 当前 messages 状态属于哪个会话：切回聊天时据此判断能否安全补拉最新消息
  const messagesConvIdRef = useRef<string | null>(null);
  const loadingOlderRef = useRef(false);
  // 内容被程序性替换（切会话/轮询/翻页）后，浏览器滚动锚定会派发 scroll 事件，
  // 这段时间内的滚动不应被当成“用户上翻”，否则自动贴底会失效
  const suppressBottomTrackingUntilRef = useRef(0);
  // 向上翻页前记录的高度/位置，插入历史消息后据此校正，保持阅读位置不动
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null);
  // 当前打开的会话 ID：WebSocket 事件回调里需要最新值，避免闭包拿不到
  const activeConvIdRef = useRef<string | null>(null);
  // 消息长连接：收发共用一条 WebSocket
  const wsRef = useRef<WebSocket | null>(null);
  // 会话失效后的恢复动作（重连 / 重新登录），供发送失败等场景复用
  const authRecoverRef = useRef<(() => void) | null>(null);
  // 已发出、等待服务端回执的消息：requestId -> 回调
  const wsPendingRef = useRef(new Map<string, (ack: SocketEvent) => void>());
  const scrollTimerRef = useRef<number | null>(null);
  // 会话列表滚动容器：用于观察"进入视野即已读"
  const convListRef = useRef<HTMLDivElement>(null);
  const readObserverRef = useRef<IntersectionObserver | null>(null);
  // 每个会话上次标记已读的时间戳，避免滚动/观察器抖动造成重复请求
  const lastReadMarkRef = useRef(new Map<string, number>());
  // 观察器回调需要读取最新会话状态，避免闭包拿到旧值
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const [isScrolling, setIsScrolling] = useState(false);
  // 上翻较远时显示“回到最新消息”按钮
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  // 群公告弹窗：查看 + 群主/管理员编辑
  const [showAnnouncement, setShowAnnouncement] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  // 群设置弹窗：群主编辑自己创建的群（名称 / 简介 / 公开 / 需审批）
  const [settingsConv, setSettingsConv] = useState<ConversationItem | null>(null);
  // 已读公告：convId -> 已查看的公告发布时间，用于控制未读红点
  const [seenAnnouncements, setSeenAnnouncements] = useState<Record<string, string>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  // 输入法拼写中：拼音还没选字时按回车是「上屏」，不能当成发送
  const composingRef = useRef(false);
  // Safari 会在 compositionend 之后才派发那次上屏的回车，记一下结束时间兜底
  const compositionEndAt = useRef(0);
  // @ 提及联想
  const [members, setMembers] = useState<MentionMember[]>([]);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState(-1);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [showEmoji, setShowEmoji] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  // 待发送图片：预览地址（blob 或已上传地址）+ 上传后的站内地址
  const [pendingImage, setPendingImage] = useState<{
    preview: string;
    url: string | null;
  } | null>(null);
  // 发送防抖：避免连点 / 回车连发导致重复消息
  const sendingRef = useRef(false);
  const [sending, setSending] = useState(false);
  // 创建类操作防抖：私聊、加群、换游客身份
  const privateChatRef = useRef(false);
  const avatarClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const joiningRef = useRef<Set<string>>(new Set());
  const identityRef = useRef(false);

  // 轻提示，替代 alert 阻断式弹窗
  function showNotice(text: string, type: 'info' | 'error' = 'info') {
    setNotice({ text, type });
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 2600);
  }

  // 清空待发送图片，同时释放本地预览地址
  function clearPendingImage() {
    setPendingImage((prev) => {
      if (prev?.preview.startsWith('blob:')) URL.revokeObjectURL(prev.preview);
      return null;
    });
  }

  // 拉取会话最新一页消息，并与已加载的历史消息合并（同时同步撤回）
  async function refreshLatestMessages(convId: string) {
    const res = await fetch(`/api/conversations/${convId}/messages`);
    if (!res.ok) return;
    const latest: MessageWithSender[] = await res.json();
    markProgrammaticUpdate();
    setMessages((prev) => {
      const latestIds = new Set(latest.map((m) => m.id));
      const oldestLatest = latest.length
        ? new Date(latest[0].createdAt).getTime()
        : 0;
      // 最新一页时间范围内已不存在的消息视为被撤回，从本地移除
      const kept = prev.filter(
        (m) =>
          latestIds.has(m.id) || new Date(m.createdAt).getTime() < oldestLatest,
      );
      return mergeMessages(kept, latest);
    });
    // 用户正停留在底部、能看到最新一条消息时，视为整会话已读。
    // 若正在翻看历史（不在底部）则不标记，等滚回底部再标记。
    // 走强制标记：消息到达是低频事件，不能被"滚动防抖"的节流窗口挡掉。
    if (activeConvIdRef.current === convId && isAtBottomRef.current) {
      markConversationRead(convId, true);
    }
  }

  // 标记会话已读：服务端以 lastReadAt 统计未读，更新时间戳即"该会话所有现存消息已读"。
  // 带节流：同一会话短时间内的重复触发（滚动、观察器抖动、多次事件）只发一次请求。
  const READ_MARK_THROTTLE_MS = 1500;
  function markConversationRead(convId: string, force = false) {
    if (!convId) return;
    const now = Date.now();
    // 本地角标总是清掉（不受节流影响），避免服务端列表回填旧未读数时瞬间闪烁。
    // 已是 0 时返回原引用，不触发无谓重渲染。
    setConversations((prev) => {
      const target = prev.find((x) => x.id === convId);
      if (!target || (target.unreadCount ?? 0) <= 0) return prev;
      return prev.map((x) => (x.id === convId ? { ...x, unreadCount: 0 } : x));
    });
    // 节流只约束网络请求：短时间内的重复触发只打一次服务端
    if (
      !force &&
      now - (lastReadMarkRef.current.get(convId) ?? 0) < READ_MARK_THROTTLE_MS
    ) {
      return;
    }
    lastReadMarkRef.current.set(convId, now);
    fetch(`/api/conversations/${convId}/read`, { method: 'POST' }).catch(() => {});
  }

  // 刷新会话列表，并清掉正在查看会话的未读数
  async function refreshConversationList() {
    const res = await fetch('/api/conversations');
    if (!res.ok) return;
    const list: ConversationItem[] = await res.json();
    const viewingId = activeConvIdRef.current;
    setConversations(
      list.map((c) => (c.id === viewingId ? { ...c, unreadCount: 0 } : c)),
    );
    // 保持当前选中的会话，只同步最新信息
    setActiveConv((prev) =>
      prev ? list.find((c) => c.id === prev.id) ?? prev : prev,
    );
  }

  // 待审批的入群申请
  async function loadPendingRequests() {
    const res = await fetch('/api/groups/pending');
    if (res.ok) setPending(await res.json());
  }

  // 复制消息内容（局域网 http 环境 clipboard 不可用时降级）
  async function copyMessage(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      showNotice('已复制消息');
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      showNotice(ok ? '已复制消息' : '复制失败', ok ? 'info' : 'error');
    }
  }

  // 最高权限：撤回任意消息
  async function recallMessage(msg: MessageWithSender) {
    const res = await fetch(`/api/messages/${msg.id}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(data.error ?? '撤回失败', 'error');
      return;
    }
    setMessages((prev) => prev.filter((m) => m.id !== msg.id));
    if (replyTo?.id === msg.id) setReplyTo(null);
    showNotice('消息已撤回');
  }

  // 最高权限：封禁发送者（永久封禁并同步封禁 IP）
  function banSender(msg: MessageWithSender) {
    setConfirmAction({
      title: '永久封禁用户',
      message: `确定永久封禁「${msg.sender.name}」吗？封禁后该用户将无法登录和使用聊天，且会同步封禁其 IP。`,
      confirmText: '确认封禁',
      danger: true,
      run: async () => {
        const res = await fetch(`/api/users/${msg.sender.id}/ban`, { method: 'POST' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showNotice(data.error ?? '封禁失败', 'error');
          return;
        }
        showNotice(`已封禁「${msg.sender.name}」`);
      },
    });
  }

  // 拉一次工作状态：初始化、到点切换、以及每分钟兜底都用它
  async function refreshWorkStatus() {
    try {
      const res = await fetch('/api/work-status');
      if (!res.ok) return;
      const ws = await res.json();
      setDisabled(!ws.isWorking);
      setDisabledText(ws.text);
      // 「不关闭」和「没有开放时段」时没有下一次切换，按 null 存
      setNextChangeAt(ws.nextChangeAt ?? null);
      if (ws.workStart) setWorkStart(ws.workStart);
      if (ws.workEnd) setWorkEnd(ws.workEnd);
      if (ws.features) setFeatures(parseFeatureFlags(ws.features));
    } catch {
      // 网络抖动就等下一次，不打扰用户
    }
  }

  // 初始化
  useEffect(() => {
    try {
      const raw = localStorage.getItem('firefly_seen_announcements');
      if (raw) setSeenAnnouncements(JSON.parse(raw));
    } catch {
      // 忽略损坏的本地记录
    }
    async function init() {
      // 移动端首屏停留在会话列表（侧栏默认展开），选择会话后再进入聊天
      // 检查工作状态
      await refreshWorkStatus();

      // 获取用户
      const userRes = await fetch('/api/auth/me');
      if (userRes.ok) {
        const u = await userRes.json();
        setUser(u);
        // 入口开关偏好跟账号走；游客恒为默认（全开）
        setPrefs(parseUiPrefs(u.uiPrefs));
        // 活跃口径：每打开一次聊天页记一次（服务端按人/天去重）
        trackClient('visit');
      }

      // 获取会话列表
      const convRes = await fetch('/api/conversations');
      if (convRes.ok) {
        const data = await convRes.json();
        setConversations(data);
        // 默认进入景天大群，避免落在未加入的群上
        const preferred =
          data.find((c: ConversationItem) => c.id === 'public-firefly') ??
          data.find((c: ConversationItem) => c.joined !== false);
        if (preferred) setActiveConv(preferred);
      }
      setLoading(false);
    }
    init();
  }, []);

  // 倒计时每秒刷新
  useEffect(() => {
    setNowMs(Date.now());
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // 监听移动端断点，切换输入框提示文案
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // 到达切换时间后重新拉取工作状态
  useEffect(() => {
    if (!nextChangeAt || new Date(nextChangeAt).getTime() > nowMs) return;
    void refreshWorkStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nowMs, nextChangeAt]);

  // 兜底：每分钟对齐一次。「不关闭」没有切换时间，管理员改成限时之后，
  // 已经打开的页面也能在一分钟内跟上，不用手动刷新
  useEffect(() => {
    const timer = setInterval(() => void refreshWorkStatus(), 60_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 待审批的入群申请：首次加载由 SSE 推送后续变更
  useEffect(() => {
    void loadPendingRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 下班后拉一次今日数据，用于归林分享卡
  useEffect(() => {
    if (!disabled) return;
    let active = true;
    fetch('/api/night-card')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setNightCard({
          people: Number(data.people) || 0,
          messages: Number(data.messages) || 0,
          line: String(data.line ?? ''),
          dateLabel: String(data.dateLabel ?? ''),
        });
      })
      .catch(() => {
        // 接口不可用时也要给出完整卡片，避免遮罩里一直闪骨架屏
        if (!active) return;
        setNightCard({
          people: 0,
          messages: 0,
          line: '把今天的疲惫，留在今天。',
          dateLabel: getNightDateLabel(),
        });
      });
    return () => {
      active = false;
    };
  }, [disabled]);

  // 记录当前打开的会话 ID，供 SSE 事件回调判断是否需要刷新消息
  useEffect(() => {
    activeConvIdRef.current = activeConv?.id ?? null;
  }, [activeConv?.id]);

  // 加载当前会话消息（只取最新一页，更早的向上翻页加载）
  useEffect(() => {
    if (!activeConv) return;
    const convId = activeConv.id;
    async function loadMessages() {
      const res = await fetch(`/api/conversations/${convId}/messages?limit=${MESSAGE_PAGE_SIZE}`);
      if (res.ok) {
        const data: MessageWithSender[] = await res.json();
        markProgrammaticUpdate();
        messagesConvIdRef.current = convId;
        setMessages(data);
        setHasMore(data.length >= MESSAGE_PAGE_SIZE);
        // 首次进入即停留在最新消息处 → 视为整会话已读
        markConversationRead(convId, true);
      }
    }
    loadMessages();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeConv?.id]);

  // 加载群成员，用于 @ 提及联想
  useEffect(() => {
    setMentionQuery(null);
    setShowEmoji(false);
    if (!activeConv || activeConv.type !== 'group') {
      setMembers([]);
      return;
    }
    fetch(`/api/conversations/${activeConv.id}/members`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => setMembers(Array.isArray(list) ? list : []))
      .catch(() => setMembers([]));
  }, [activeConv?.id, activeConv?.type]);

  // 直接设置容器的 scrollTop，避免 scrollIntoView 连带滚动外层页面
  function scrollMessagesToBottom() {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }

  // 标记一次程序性内容更新，随后的滚动事件不作为“用户上翻”判定
  function markProgrammaticUpdate() {
    suppressBottomTrackingUntilRef.current = performance.now() + 300;
  }

  // 一键回到最新消息，并恢复自动跟随
  function jumpToLatest() {
    isAtBottomRef.current = true;
    markProgrammaticUpdate();
    scrollMessagesToBottom();
    setShowJumpLatest(false);
  }

  // 是否有权发布该群公告：仅群主 / 管理员，景天大群只能后台发布
  function canPublishAnnouncement(conv: ConversationItem | null) {
    if (!conv || conv.type !== 'group' || conv.id === 'public-firefly' || conv.banned) {
      return false;
    }
    return conv.myRole === 'owner' || conv.myRole === 'admin';
  }

  // 是否可以编辑群设置：只开放给群主，且仅限自己创建的群（景天大群归后台）
  function canEditGroupSettings(conv: ConversationItem | null) {
    if (!conv || conv.type !== 'group' || conv.id === 'public-firefly' || conv.banned) {
      return false;
    }
    return conv.myRole === 'owner' && conv.joined !== false;
  }

  // 群设置保存成功后：同步会话列表与当前会话，避免要刷新才看到新群名
  function applyGroupSettings(updated: {
    id: string;
    name: string;
    description: string;
    isPublic: boolean;
    requireApprove: boolean;
  }) {
    const patch = (c: ConversationItem) => (c.id === updated.id ? { ...c, ...updated } : c);
    setConversations((prev) => prev.map(patch));
    setActiveConv((prev) => (prev ? patch(prev) : prev));
  }

  // 记录群公告已读：服务端持久化 + 本地兜底，并即时清掉红点。
  // announcedAt 是「这一版公告」的发布时间，用于本地记录做精确比对。
  function markAnnouncementSeen(convId: string, announcedAt: string) {
    const seenAt = new Date().toISOString();
    setSeenAnnouncements((prev) => {
      const next = { ...prev, [convId]: announcedAt };
      try {
        localStorage.setItem('firefly_seen_announcements', JSON.stringify(next));
      } catch {
        // localStorage 不可用时仅本次会话内生效
      }
      return next;
    });
    // 列表项与当前会话是两份对象，都要更新，否则切走再切回来红点会复活
    const patch = (c: ConversationItem) =>
      c.id === convId ? { ...c, announcementSeenAt: seenAt } : c;
    setConversations((prev) => prev.map(patch));
    setActiveConv((prev) => (prev ? patch(prev) : prev));
    fetch(`/api/conversations/${convId}/announcement/seen`, { method: 'POST' }).catch(() => {
      // 服务端不可用时靠本地记录兜底，不影响本次使用
    });
  }

  function openAnnouncement() {
    setAnnouncementDraft(activeConv?.announcement?.content ?? '');
    setShowAnnouncement(true);
    // 点开即视为已读：时间写进服务端，重启 / 换设备后不会再提示
    const at = activeConv?.announcement?.createdAt;
    if (activeConv && at) markAnnouncementSeen(activeConv.id, at);
  }

  // 发布 / 更新公告：每个群只保留一条，再次发布即覆盖
  async function saveAnnouncement() {
    if (!activeConv || savingAnnouncement) return;
    const content = announcementDraft.trim();
    if (!content) {
      showNotice('公告内容不能为空', 'error');
      return;
    }
    setSavingAnnouncement(true);
    try {
      const res = await fetch(`/api/conversations/${activeConv.id}/announcement`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data.error ?? '发布公告失败', 'error');
        return;
      }
      const next = {
        content: data.announcement as string,
        createdAt: data.announcementAt as string,
        by: data.announcementBy as string,
      };
      setActiveConv((prev) => (prev ? { ...prev, announcement: next } : prev));
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConv.id ? { ...c, announcement: next } : c)),
      );
      // 自己刚发布的公告不该再给自己弹红点
      if (next.createdAt) markAnnouncementSeen(activeConv.id, next.createdAt);
      setShowAnnouncement(false);
      showNotice('公告已发布');
    } finally {
      setSavingAnnouncement(false);
    }
  }

  // 向上加载更早的消息，并保持当前阅读位置不跳动
  async function loadOlderMessages() {
    if (loadingOlderRef.current || !activeConv || !hasMore || messages.length === 0) return;
    const box = messagesContainerRef.current;
    const prevHeight = box?.scrollHeight ?? 0;
    const prevTop = box?.scrollTop ?? 0;
    // 加载更早的消息说明用户正在看历史，此时不应再自动贴底
    isAtBottomRef.current = false;
    loadingOlderRef.current = true;
    setLoadingOlder(true);
    try {
      const res = await fetch(
        `/api/conversations/${activeConv.id}/messages?cursor=${messages[0].id}&limit=${MESSAGE_PAGE_SIZE}`,
      );
      if (!res.ok) return;
      const older: MessageWithSender[] = await res.json();
      if (older.length === 0) {
        setHasMore(false);
        return;
      }
      setHasMore(older.length >= MESSAGE_PAGE_SIZE);
      prependAnchorRef.current = { height: prevHeight, top: prevTop };
      setMessages((prev) => mergeMessages(prev, older));
    } finally {
      loadingOlderRef.current = false;
      setLoadingOlder(false);
    }
  }

  // 历史消息插入后校正滚动位置：内容从顶部插入，视觉上停在原来那条消息
  useLayoutEffect(() => {
    const anchor = prependAnchorRef.current;
    if (!anchor) return;
    prependAnchorRef.current = null;
    const el = messagesContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight - anchor.height + anchor.top;
  }, [messages]);

  // 会话列表项进入视野即已读：只有真正被用户看到的会话才清掉未读角标。
  // 每次列表变化后重新绑定（覆盖新增会话与状态变化）；标记会把未读清零并再次触发本 effect，
  // 但已为零的项会被跳过，不会形成循环。
  useEffect(() => {
    const root = convListRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          const id = el.getAttribute('data-conv-id');
          if (!id) continue;
          const conv = conversationsRef.current.find((c) => c.id === id);
          if (!conv || conv.joined === false || (conv.unreadCount ?? 0) <= 0) continue;
          markConversationRead(id);
        }
      },
      // 以浏览器视口为 root：元素被侧栏容器裁剪、或移动端抽屉关闭时都不算"看见"，
      // 只有真正出现在用户视野里的会话项才标记已读。
      { threshold: 0.01 },
    );
    readObserverRef.current = observer;
    root.querySelectorAll<HTMLElement>('[data-conv-id]').forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      readObserverRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, sidebarOpen]);

  // 切换会话时回到最新消息位置
  useEffect(() => {
    isAtBottomRef.current = true;
    setShowJumpLatest(false);
    setShowAnnouncement(false);
  }, [activeConv?.id]);

  // 从漂流瓶 / 许愿墙 / 相亲区返回聊天：聊天区是重新挂载的，
  // 新容器 scrollTop 为 0，若此时没有新消息进来就不会触发贴底，于是停在最早一页。
  // 这里重新贴底，并补拉一次最新消息（WS 断线期间可能漏事件）。
  const prevChatVisibleRef = useRef(chatViewVisible);
  useLayoutEffect(() => {
    const wasVisible = prevChatVisibleRef.current;
    prevChatVisibleRef.current = chatViewVisible;
    // 只有「面板 → 聊天」这一次切换需要处理；普通会话互切仍走原来的逻辑
    if (!chatViewVisible || wasVisible) return;
    const convId = activeConv?.id;
    if (!convId) return;
    isAtBottomRef.current = true;
    markProgrammaticUpdate();
    scrollMessagesToBottom();
    // 挂载当帧容器高度尚未定型（图片/公告等），再补两帧确保停在最新一条
    const raf1 = window.requestAnimationFrame(scrollMessagesToBottom);
    const raf2 = window.requestAnimationFrame(() => window.requestAnimationFrame(scrollMessagesToBottom));
    // 仅当内存里的消息确实属于当前会话时才补拉，避免把上一个会话的消息混进来
    if (messagesConvIdRef.current === convId) void refreshLatestMessages(convId);
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chatViewVisible, activeConv?.id]);

  // 仅在用户位于底部时自动滚动，查看历史记录时保持当前位置
  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    if (isAtBottomRef.current) {
      scrollMessagesToBottom();
      // 图片等资源加载会延后改变高度，下一帧再补一次
      const raf = window.requestAnimationFrame(scrollMessagesToBottom);
      return () => window.cancelAnimationFrame(raf);
    }
    // 停留在历史位置时，翻得足够远才给出“回到最新”入口
    setShowJumpLatest(el.scrollHeight - el.scrollTop - el.clientHeight > JUMP_LATEST_THRESHOLD);
  }, [messages]);

  // 内容高度变化（图片加载完成等）时，若仍贴底则继续跟随
  useEffect(() => {
    const content = messagesContentRef.current;
    const el = messagesContainerRef.current;
    if (!content || !el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (isAtBottomRef.current) el.scrollTop = el.scrollHeight;
    });
    observer.observe(content);
    return () => observer.disconnect();
  }, [activeConv?.id]);

  // 滚动监听：记录是否在底部，并控制滚动条短暂显示
  function handleMessagesScroll() {
    const el = messagesContainerRef.current;
    if (el) {
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
      if (gap <= BOTTOM_THRESHOLD) {
        isAtBottomRef.current = true;
        // 用户滚动到（或停留在）底部看到最新消息 → 整会话已读
        if (activeConvIdRef.current) markConversationRead(activeConvIdRef.current);
      } else if (performance.now() > suppressBottomTrackingUntilRef.current) {
        // 只有在非程序性更新期间，才把“离开底部”判定为用户主动上翻
        isAtBottomRef.current = false;
      }
      setShowJumpLatest(gap > JUMP_LATEST_THRESHOLD);
      // 滚到顶附近时自动加载更早的消息
      if (el.scrollTop <= TOP_LOAD_THRESHOLD) void loadOlderMessages();
    }
    setIsScrolling(true);
    if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = window.setTimeout(() => setIsScrolling(false), 800);
  }

  // 用户主动滚动（滚轮/触摸）时立即解除抑制，保证上翻查看历史能马上生效
  function handleUserScrollIntent() {
    suppressBottomTrackingUntilRef.current = 0;
  }

  // 读取本地保存的侧栏宽度
  useEffect(() => {
    const saved = Number(window.localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (saved >= SIDEBAR_MIN_WIDTH && saved <= SIDEBAR_MAX_WIDTH) {
      setSidebarWidth(saved);
    }
  }, []);

  // 拖动侧栏边界调整宽度
  function startSidebarResize(e: React.MouseEvent) {
    if (window.innerWidth < 768) return;
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = sidebarWidth;
    setResizing(true);
    document.body.style.userSelect = 'none';
    document.body.style.cursor = 'col-resize';

    function onMove(ev: MouseEvent) {
      const next = Math.min(
        SIDEBAR_MAX_WIDTH,
        Math.max(SIDEBAR_MIN_WIDTH, startWidth + ev.clientX - startX),
      );
      setSidebarWidth(next);
    }

    function onUp() {
      setResizing(false);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      setSidebarWidth((w) => {
        window.localStorage.setItem(SIDEBAR_WIDTH_KEY, String(w));
        return w;
      });
    }

    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  }

  // WebSocket 长连接：服务端推送消息 / 会话变更 / 入群申请，发送也走这条连接
  useEffect(() => {
    if (!user) return;

    let socket: WebSocket | null = null;
    let stopped = false;
    // 是否成功连上过：只有重连时才需要补拉数据
    let everOpened = false;
    let retryDelay = 1000;
    let retryTimer: number | null = null;
    let conversationTimer: number | null = null;
    // 握手连续失败次数：Cookie 过期时握手直接 401，浏览器只给 1006，需要自己识别
    let handshakeFailures = 0;
    // 会话恢复后的重连退避：避免握手一直失败时每 300ms 打一次
    let authRetryDelay = 300;
    // 会话恢复只跑一次，避免 4401 与失败回执重复触发
    let recovering = false;
    let redirecting = false;

    // 本地已登录态与握手对不上：先确认浏览器里的 Cookie 是否还好用，
    // 好用就换新 Cookie 重连（socket 里存的是握手时的旧 Cookie），否则引导重新登录。
    const recoverAuth = async () => {
      if (recovering || redirecting || stopped) return;
      recovering = true;
      try {
        const peek = await fetch('/api/auth/me?peek=1', { cache: 'no-store' }).catch(() => null);
        const current = peek?.ok ? await peek.json().catch(() => null) : null;
        if (current?.id) {
          reconnectSoon();
          return;
        }
        // 游客没有账号可登录：让服务端重新签发一份游客会话后重连
        if (user?.isGuest) {
          const renew = await fetch('/api/auth/me', { cache: 'no-store' }).catch(() => null);
          if (renew?.ok) {
            reconnectSoon();
            return;
          }
        }
        // 浏览器里也确实没有会话了，只能重新登录
        redirectToLogin();
      } finally {
        recovering = false;
      }
    };

    const redirectToLogin = () => {
      if (redirecting) return;
      redirecting = true;
      stopped = true;
      socket?.close();
      if (retryTimer) window.clearTimeout(retryTimer);
      // 先让提示留在当前页面上，再跳登录，避免用户只看到登录表单不知道为什么被踢出
      showNotice('登录已过期，请重新登录', 'error');
      window.setTimeout(() => {
        window.location.href = '/login?next=%2Fchat';
      }, 900);
    };

    // 会话本身没问题、只是握手失败时逐步退避，不把用户踢去登录页
    const reconnectSoon = () => {
      if (stopped || redirecting) return;
      if (retryTimer) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(connect, authRetryDelay);
      authRetryDelay = Math.min(authRetryDelay * 2, 15000);
    };

    authRecoverRef.current = () => {
      void recoverAuth();
    };

    // 合并短时间内的多次刷新，避免连续消息导致重复请求
    const scheduleConversationRefresh = () => {
      if (conversationTimer) return;
      conversationTimer = window.setTimeout(() => {
        conversationTimer = null;
        void refreshConversationList();
      }, 250);
    };

    const syncCurrentConversation = () => {
      const convId = activeConvIdRef.current;
      if (convId) void refreshLatestMessages(convId);
    };

    // 重新连上后补拉一次，覆盖断线期间漏掉的事件
    const resync = () => {
      scheduleConversationRefresh();
      syncCurrentConversation();
      void loadPendingRequests();
    };

    const connect = () => {
      if (stopped) return;
      const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${scheme}://${window.location.host}/ws`);
      socket = ws;
      wsRef.current = ws;

      // 本次握手是否成功（重连失败时不能沿用上一次的 opened 状态）
      let openedThisAttempt = false;

      ws.onopen = () => {
        retryDelay = 1000;
        handshakeFailures = 0;
        authRetryDelay = 300;
        openedThisAttempt = true;
        if (everOpened) resync();
        everOpened = true;
      };

      ws.onmessage = (e) => {
        let event: SocketEvent | null = null;
        try {
          event = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!event) return;

        // 服务端在心跳里发现会话失效：交给恢复流程（重连或重新登录）
        if (event.type === 'session_expired') {
          void recoverAuth();
          return;
        }

        // 发送回执：交给等待中的发送流程
        if (event.type === 'send_ack') {
          const waiter = event.requestId ? wsPendingRef.current.get(event.requestId) : null;
          if (waiter && event.requestId) {
            wsPendingRef.current.delete(event.requestId);
            waiter(event);
          }
          return;
        }

        if (event.type === 'message') {
          if (event.conversationId === activeConvIdRef.current) {
            void refreshLatestMessages(event.conversationId);
          }
          scheduleConversationRefresh();
        } else if (event.type === 'conversation') {
          scheduleConversationRefresh();
          syncCurrentConversation();
        } else if (event.type === 'pending') {
          void loadPendingRequests();
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) wsRef.current = null;
        const authLost = event.code === 4401;
        // 连接断开时，正在等待回执的消息立即失败，不必等超时
        for (const [requestId, waiter] of wsPendingRef.current) {
          wsPendingRef.current.delete(requestId);
          waiter({
            ok: false,
            error: authLost ? '登录已过期，请重新登录' : '连接已断开，请重试',
          });
        }
        if (stopped || redirecting) return;

        // 4401，或握手反复失败（Cookie 过期时握手 401，浏览器只报 1006）：走会话恢复
        if (authLost) {
          void recoverAuth();
          return;
        }
        if (!openedThisAttempt) {
          handshakeFailures += 1;
          if (handshakeFailures >= 2) {
            void recoverAuth();
            return;
          }
        }
        retryTimer = window.setTimeout(connect, retryDelay);
        retryDelay = Math.min(retryDelay * 2, 15000);
      };
    };

    // 标签页从后台恢复时，补拉一次期间错过的变更
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') resync();
    };

    connect();
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      stopped = true;
      authRecoverRef.current = null;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (retryTimer) window.clearTimeout(retryTimer);
      if (conversationTimer) window.clearTimeout(conversationTimer);
      socket?.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  // 通过 WebSocket 发送消息并等待回执；连接不可用时返回 null，由调用方走 HTTP 兜底
  function sendMessageViaSocket(payload: {
    conversationId: string;
    content: string;
    imageUrl?: string | null;
    replyToId?: string | null;
  }): Promise<SocketEvent | null> {
    const socket = wsRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) return Promise.resolve(null);

    const requestId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    return new Promise((resolve) => {
      const timer = window.setTimeout(() => {
        wsPendingRef.current.delete(requestId);
        resolve({ ok: false, error: '发送超时，请重试' });
      }, 10000);

      wsPendingRef.current.set(requestId, (ack) => {
        window.clearTimeout(timer);
        resolve(ack);
      });

      socket.send(JSON.stringify({ type: 'send', requestId, ...payload }));
    });
  }

  // 输入变化时检测 @ 关键词
  function handleInputChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    setInput(value);

    if (activeConv?.type !== 'group') {
      setMentionQuery(null);
      return;
    }
    const pos = e.target.selectionStart ?? value.length;
    const match = value.slice(0, pos).match(/@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1]);
      setMentionStart(pos - match[0].length);
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }
  }

  // 插入被选中的群成员
  function insertMention(name: string) {
    const textarea = textareaRef.current;
    const caret = textarea?.selectionStart ?? input.length;
    const start = mentionStart >= 0 ? mentionStart : caret;
    const next = `${input.slice(0, start)}@${name} ${input.slice(caret)}`;
    const newPos = start + name.length + 2;
    setInput(next);
    setMentionQuery(null);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(newPos, newPos);
    });
  }

  // 点击群成员头像时直接 @ TA（追加到输入框，不影响已输入内容）
  function mentionMember(name: string) {
    const textarea = textareaRef.current;
    const focused = textarea != null && document.activeElement === textarea;
    const caret = focused ? (textarea.selectionStart ?? input.length) : input.length;
    const prefix = caret > 0 && !/\s/.test(input[caret - 1] ?? '') ? ' ' : '';
    const next = `${input.slice(0, caret)}${prefix}@${name} ${input.slice(caret)}`;
    const newPos = caret + prefix.length + name.length + 2;
    setInput(next);
    setMentionQuery(null);
    setMentionStart(-1);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(newPos, newPos);
    });
  }

  // 点击 @ 按钮时插入并展开成员列表
  function insertAtSign() {
    const textarea = textareaRef.current;
    const caret = textarea?.selectionStart ?? input.length;
    const next = `${input.slice(0, caret)}@${input.slice(caret)}`;
    setInput(next);
    setMentionStart(caret);
    setMentionQuery('');
    setMentionIndex(0);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(caret + 1, caret + 1);
    });
  }

  // 插入表情
  function insertEmoji(emoji: string) {
    const textarea = textareaRef.current;
    const caret = textarea?.selectionStart ?? input.length;
    const next = `${input.slice(0, caret)}${emoji}${input.slice(caret)}`;
    const newPos = caret + emoji.length;
    setInput(next);
    setShowEmoji(false);
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(newPos, newPos);
    });
  }

  async function postMessage(content: string, imageUrl?: string) {
    if (!activeConv || disabled) return false;
    if (sendingRef.current) return false;
    if (activeConv.banned) {
      showNotice('该群聊已被封禁，无法发送消息', 'error');
      return false;
    }
    const convId = activeConv.id;
    sendingRef.current = true;
    setSending(true);
    try {
      setMentionQuery(null);
      const payload = { content, imageUrl, replyToId: replyTo?.id };
      // 优先走 WebSocket 长连接；连接未就绪时退回 HTTP 接口
      const socketAck = await sendMessageViaSocket({ conversationId: convId, ...payload });
      let ok: boolean;
      let authExpired = false;
      let sent: SocketEvent['data'] = null;

      if (socketAck) {
        ok = !!socketAck.ok;
        authExpired = socketAck.authExpired === true;
        sent = socketAck.data ?? (socketAck.error ? { error: socketAck.error } : null);
      } else {
        const res = await fetch(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        ok = res.ok;
        authExpired = res.status === 401;
        sent = await res.json().catch(() => null);
      }

      if (authExpired) {
        showNotice(sent?.error ?? '登录已过期，请重新登录', 'error');
        authRecoverRef.current?.();
        return false;
      }

      if (ok) {
        setInput('');
        setReplyTo(null);
        clearPendingImage();
        if (sent?.moderated) showNotice('消息包含敏感内容，已自动屏蔽');
        // 自己发送消息后回到最新位置
        isAtBottomRef.current = true;
        // 重新加载消息
        const msgRes = await fetch(`/api/conversations/${convId}/messages?limit=${MESSAGE_PAGE_SIZE}`);
        if (msgRes.ok) {
          const latest: MessageWithSender[] = await msgRes.json();
          markProgrammaticUpdate();
          setMessages((prev) => mergeMessages(prev, latest));
        }
        // 更新会话列表顺序
        const convRes = await fetch('/api/conversations');
        if (convRes.ok) {
          const list: ConversationItem[] = await convRes.json();
          setConversations(
            list.map((c) =>
              c.id === convId ? { ...c, unreadCount: 0 } : c,
            ),
          );
        }
        return true;
      }
      showNotice(sent?.error ?? '发送失败', 'error');
      return false;
    } finally {
      setSending(false);
      // 短冷却，防止回车/连点在请求刚结束时立刻重复触发
      window.setTimeout(() => {
        sendingRef.current = false;
      }, 400);
    }
  }

  async function sendMessage() {
    if (sendingRef.current) return;
    const text = input.trim();
    const imageUrl = pendingImage?.url ?? null;
    if (!text && !imageUrl) return;
    if (pendingImage && !pendingImage.url) {
      showNotice('图片还在上传中，请稍候');
      return;
    }
    await postMessage(text, imageUrl ?? undefined);
  }

  // 选择 / 粘贴图片后先放入输入框上方待发送区，不立即发送
  async function stageImage(file: File) {
    if (disabled) return;
    if (!file.type.startsWith('image/')) {
      showNotice('请选择图片文件', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showNotice('图片不能超过 5MB', 'error');
      return;
    }

    const preview = URL.createObjectURL(file);
    setPendingImage((prev) => {
      if (prev?.preview.startsWith('blob:')) URL.revokeObjectURL(prev.preview);
      return { preview, url: null };
    });

    setUploading(true);
    try {
      const compressed = await compressChatImage(file);
      const form = new FormData();
      form.append('file', compressed);
      form.append('context', 'chat');
      if (activeConv) form.append('conversationId', activeConv.id);

      const res = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.url) {
        setPendingImage((prev) => {
          if (prev?.preview === preview) {
            URL.revokeObjectURL(preview);
            return null;
          }
          return prev;
        });
        showNotice(data?.error ?? '图片上传失败', 'error');
        return;
      }
      setPendingImage((prev) =>
        prev?.preview === preview ? { ...prev, url: data.url } : prev,
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/login', { method: 'DELETE' });
    window.location.href = '/';
  }

  // 群聊头像：单击 @ 对方，双击发起私聊；私聊会话保持单击进入
  function handleAvatarClick(
    e: React.MouseEvent<HTMLButtonElement>,
    sender: MessageWithSender['sender'],
  ) {
    if (!user || sender.id === user.id) return;
    // 匿名速聊中禁止通过头像 @ 或发起私聊，避免暴露真实身份
    if (activeConv?.anonymous) return;
    if (activeConv?.type !== 'group') {
      startPrivateChat(sender.id);
      return;
    }
    if (e.detail >= 2) {
      if (avatarClickTimer.current) {
        clearTimeout(avatarClickTimer.current);
        avatarClickTimer.current = null;
      }
      if (sender.isBot) {
        mentionMember(sender.name);
      } else {
        startPrivateChat(sender.id);
      }
      return;
    }
    if (avatarClickTimer.current) return;
    avatarClickTimer.current = setTimeout(() => {
      avatarClickTimer.current = null;
      mentionMember(sender.name);
    }, 260);
  }

  // 点击头像发起私聊
  async function startPrivateChat(targetUserId: number) {
    if (!user || targetUserId === user.id || privateChatRef.current) return;
    privateChatRef.current = true;
    try {
      const res = await fetch('/api/private', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId }),
      });
      if (!res.ok) {
        const data = await res.json();
        showNotice(data.error ?? '发起私聊失败', 'error');
        return;
      }
      const data = await res.json();
      const convRes = await fetch('/api/conversations');
      if (convRes.ok) {
        const list = await convRes.json();
        setConversations(list);
        // 新建的私聊还没有消息，不会出现在会话列表里，这里本地补一条用于打开聊天
        const created: ConversationItem =
          list.find((c: ConversationItem) => c.id === data.id) ?? {
            id: data.id,
            type: 'private',
            name: data.otherUser?.name ?? '私聊',
            isPublic: false,
            requireApprove: false,
            memberCount: 2,
            joined: true,
            lastMessage: null,
            unreadCount: 0,
            memberAvatars: data.otherUser
              ? [
                  {
                    id: data.otherUser.id,
                    name: data.otherUser.name,
                    avatar: data.otherUser.avatar ?? null,
                  },
                ]
              : [],
          };
        clearPendingImage();
        setActiveConv(created);
      }
      if (window.innerWidth < 768) setSidebarOpen(false);
    } finally {
      privateChatRef.current = false;
    }
  }

  // 游客点击速聊：这是最强的注册意愿信号，不要只是置灰，弹出引导卡片
  function openGuestSpeedHint() {
    setShowGuestSpeedHint(true);
    setSpeedParticipants(null);
    // 这是最强的注册意愿信号：点一次记一次，后台看「速聊被拦」次数
    trackClient('gate_speedchat', 'speed-chat');
    fetch('/api/speed-chat')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const n = Number(data?.participants);
        setSpeedParticipants(Number.isFinite(n) ? n : 0);
      })
      .catch(() => setSpeedParticipants(0));
  }

  // 漂流瓶：别人回信后在会话列表的入口上亮个红点。瓶子是异步的，不必实时推送，
  // 打开页面、关闭面板时各刷一次就够。
  function refreshDriftBadge() {
    if (!user || user.isGuest || disabled) return;
    fetch('/api/drift', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const n = Number(data?.unseenReplies);
        setDriftUnseen(Number.isFinite(n) ? n : 0);
      })
      .catch(() => {});
  }

  useEffect(() => {
    // 入口被收起来就不必再拉角标，省一次请求
    if (prefs.drift && features.drift) refreshDriftBadge();
    if (prefs.wish && features.wish) refreshWishBadge();
    if (prefs.dating && features.dating) refreshDatingBadge();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, disabled, prefs.drift, prefs.wish, prefs.dating, features.drift, features.wish, features.dating]);

  // 许愿墙：收到新回应、或是帮过的愿望有了新动静，都在入口亮角标。
  // 两类消息在面板里点开就算看过，看过之后角标自己就没了。
  function refreshWishBadge() {
    if (!user || user.isGuest || disabled) return;
    fetch('/api/wish', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const replies = Number(data?.unseenReplies);
        const helped = Number(data?.unseenHelped);
        const n = (Number.isFinite(replies) ? replies : 0) + (Number.isFinite(helped) ? helped : 0);
        setWishUnseen(n);
      })
      .catch(() => {});
  }

  // 相亲区：有人申请查看联系方式 / 在线聊天时，入口亮角标
  function refreshDatingBadge() {
    if (!user || user.isGuest || disabled) return;
    fetch('/api/dating/my', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        const n = Number(data?.pendingCount);
        setDatingUnseen(Number.isFinite(n) ? n : 0);
      })
      .catch(() => {});
  }

  // 打开功能面板时，桌面端保留左侧会话列表（面板就在右侧展示）；
  // 移动端侧栏是整屏抽屉，不收起来就看不到面板，所以只在窄屏收起。
  function closeDrawerOnMobile() {
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 767px)').matches) {
      setSidebarOpen(false);
    }
  }

  // 保存单个入口开关：先乐观更新，失败再回滚 —— 开关按下去要立刻有反应
  async function updatePref(key: UiPrefKey, value: boolean): Promise<boolean> {
    const prev = prefs;
    setPrefs({ ...prefs, [key]: value });
    // 关掉的入口如果正开着，顺手收起，避免入口没了面板还留在屏幕上
    if (!value) {
      if (key === 'drift') setShowDrift(false);
      if (key === 'wish') setShowWish(false);
      if (key === 'dating') setShowDating(false);
      if (key === 'tacit') setShowTacit(false);
    }

    try {
      const res = await fetch('/api/auth/prefs', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setPrefs(prev);
        showNotice(data.error ?? '设置没保存成功，请稍后再试', 'error');
        return false;
      }
      if (data.prefs) setPrefs(data.prefs);
      return true;
    } catch {
      setPrefs(prev);
      showNotice('网络不太顺，设置没保存成功', 'error');
      return false;
    }
  }

  // 随机匿名速聊：从当天登录过的注册用户中匹配一位，匹配不到由机器人兜底
  async function startSpeedChat() {
    if (matching || disabled || !user || user.isGuest) return;
    setMatching(true);
    try {
      const res = await fetch('/api/speed-chat', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showNotice(data.error ?? '匹配失败，请稍后再试', 'error');
        return;
      }
      const listRes = await fetch('/api/conversations');
      let list: ConversationItem[] = [];
      if (listRes.ok) {
        list = await listRes.json();
        setConversations(list);
      }
      const conv: ConversationItem =
        list.find((c) => c.id === data.id) ?? {
          id: data.id,
          type: 'private',
          name: data.name ?? '匿名速聊',
          isPublic: false,
          requireApprove: false,
          memberCount: 2,
          joined: true,
          anonymous: true,
          lastMessage: null,
          unreadCount: 0,
          memberAvatars: [{ id: -1, name: '神秘来客', avatar: null }],
        };
      openConversation(conv);
      if (data.fallback) {
        showNotice('暂时没有可匹配的伙伴，小助手先陪你聊聊～');
      } else if (data.reused) {
        showNotice('今天已经匹配过啦，继续上次的匿名聊天吧');
      } else {
        showNotice('已为你匹配到一位匿名伙伴，身份互不可见');
      }
    } finally {
      setMatching(false);
    }
  }

  // 点击会话：未加入的公开群先自动加入
  async function openConversation(c: ConversationItem) {
    // 漂流瓶 / 许愿墙 / 相亲区 / 默契测验占用整个右侧区域，切换会话时先退出这些面板
    setShowDrift(false);
    setShowWish(false);
    setShowDating(false);
    setShowTacit(false);
    if (c.type === 'group' && c.joined === false) {
      if (joiningRef.current.has(c.id)) return;
      joiningRef.current.add(c.id);
      try {
        const res = await fetch(`/api/conversations/${c.id}`, { method: 'PATCH' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showNotice(data.error ?? '加入群聊失败', 'error');
          return;
        }
        if (data.needApprove) {
          showNotice('已提交加入申请，等待群主审批');
          return;
        }
        const joinedConv = { ...c, joined: true, memberCount: c.memberCount + 1 };
        setConversations((prev) => prev.map((x) => (x.id === c.id ? joinedConv : x)));
        c = joinedConv;
      } finally {
        joiningRef.current.delete(c.id);
      }
    }
    clearPendingImage();
    setActiveConv(c);
    if (window.innerWidth < 768) setSidebarOpen(false);
    // 进入会话：无论此前积压多少条未读，全部标记为已读（强制，绕开节流）
    if (c.joined !== false) markConversationRead(c.id, true);
  }

  // 置顶 / 取消置顶会话
  async function togglePin(c: ConversationItem) {
    const res = await fetch(`/api/conversations/${c.id}/pin`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: !c.pinned }),
    });
    if (!res.ok) {
      showNotice('操作失败，请重试', 'error');
      return;
    }
    const listRes = await fetch('/api/conversations');
    if (listRes.ok) {
      const list: ConversationItem[] = await listRes.json();
      setConversations(list);
      const updated = list.find((x) => x.id === c.id);
      if (updated && activeConv?.id === c.id) setActiveConv(updated);
    }
    showNotice(c.pinned ? '已取消置顶' : '已置顶会话');
  }

  // 从我的列表中删除会话
  async function deleteConversation(c: ConversationItem) {
    const res = await fetch(`/api/conversations/${c.id}`, { method: 'DELETE' });
    if (!res.ok) {
      showNotice('删除失败，请重试', 'error');
      return;
    }
    const remaining = conversations.filter((x) => x.id !== c.id);
    setConversations(remaining);
    // 删除当前会话后自动切到默认大群或下一个可用会话，避免出现"加载失败"
    if (activeConv?.id === c.id) {
      const next =
        remaining.find((x) => x.id === 'public-firefly') ??
        remaining.find((x) => x.joined !== false) ??
        remaining[0] ??
        null;
      clearPendingImage();
      setActiveConv(next);
    }
    showNotice('已删除会话');
  }

  // 手动结束匿名速聊：销毁会话与聊天记录，双方列表同时移除
  function endSpeedChat() {
    if (!activeConv?.anonymous) return;
    const convId = activeConv.id;
    setConfirmAction({
      title: '结束匿名速聊',
      message: '结束后会话和聊天记录都会被销毁，且双方都无法找回，确定结束吗？',
      confirmText: '确认结束',
      danger: true,
      run: async () => {
        const res = await fetch('/api/speed-chat/end', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ conversationId: convId }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showNotice(data.error ?? '结束速聊失败，请重试', 'error');
          return;
        }
        const remaining = conversations.filter((x) => x.id !== convId);
        setConversations(remaining);
        const next =
          remaining.find((x) => x.id === 'public-firefly') ??
          remaining.find((x) => x.joined !== false) ??
          remaining[0] ??
          null;
        clearPendingImage();
        setActiveConv(next);
        showNotice('已结束匿名速聊，会话已销毁');
      },
    });
  }

  // 审批入群申请
  async function handleProcess(inviteId: string, action: 'approve' | 'reject') {
    const res = await fetch(`/api/groups/pending/${inviteId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(data.error ?? '操作失败', 'error');
      return;
    }
    setPending((prev) => prev.filter((p) => p.id !== inviteId));
    showNotice(action === 'approve' ? '已同意入群申请' : '已拒绝入群申请');
    const convRes = await fetch('/api/conversations');
    if (convRes.ok) setConversations(await convRes.json());
  }

  // 换一个游客身份
  async function changeIdentity() {
    if (identityRef.current) return;
    identityRef.current = true;
    try {
      const res = await fetch('/api/auth/guest', { method: 'POST' });
      if (res.ok) window.location.reload();
    } finally {
      identityRef.current = false;
    }
  }

  if (loading) {
    return (
      <div className="night-shell h-dvh flex items-center justify-center text-flame tracking-[0.2em]">
        正在进入…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="night-shell h-dvh flex items-center justify-center text-mist">
        加载失败
      </div>
    );
  }

  if (!activeConv) {
    return (
      <div className="night-shell h-dvh flex items-center justify-center text-ash text-sm">
        暂无会话
      </div>
    );
  }

  // @ 联想候选成员
  const mentionCandidates =
    mentionQuery === null || activeConv?.type !== 'group'
      ? []
      : members
          .filter(
            (m) =>
              m.id !== user?.id &&
              m.name.toLowerCase().includes(mentionQuery.toLowerCase()),
          )
          // 小助手优先展示，其余保持原顺序
          .sort((a, b) => Number(!!b.isBot) - Number(!!a.isBot))
          .slice(0, 8);

  // 执行通用确认弹窗里的动作，期间锁定按钮避免重复触发
  async function executeConfirm() {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);
    try {
      await confirmAction.run();
    } finally {
      setConfirmBusy(false);
      setConfirmAction(null);
    }
  }

  return (
    <div className="night-ui night-shell h-dvh flex relative">
      {/* 下班禁用遮罩：一屏夜林 + 一张可截图分享的归林卡片 */}
      {disabled && (
        <NightScreen
          card={nightCard}
          nextLabel={formatNextLamp(nextChangeAt, workStart.replace(/^0/, ''))}
          workStart={workStart}
          workEnd={workEnd}
        />
      )}

      {/* 侧边栏 */}
      {/* 移动端遮罩 */}
      {sidebarOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/30 z-20"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        style={
          {
            '--sw': `${sidebarWidth}px`,
            // 收起时用内联宽度：工具类在模板字符串里有可能没被 Tailwind 扫到；
            // max-width 没有过渡，能立刻把抽屉收干净，不会卡在中途挡住大厅
            width: sidebarOpen ? undefined : 0,
            maxWidth: sidebarOpen ? undefined : 0,
          } as React.CSSProperties
        }
        className={`${
          sidebarOpen ? 'w-full md:w-[var(--sw)]' : 'w-[0px]'
        } fixed md:relative inset-y-0 left-0 z-30 md:z-auto ${
          resizing ? '' : 'transition-[width] duration-300 ease-out'
        } bg-white border-r border-gray-100 flex flex-col overflow-hidden flex-shrink-0`}
        onMouseEnter={() => setEdgeHover(true)}
        onMouseLeave={() => setEdgeHover(false)}
      >
        {/* 用户头部：头像 + 昵称；hover 头像展开设置菜单（游客无设置项） */}
        <div className="relative px-4 pt-3.5 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <div
              className={`relative flex-shrink-0 ${user.isGuest ? '' : 'cursor-pointer'}`}
              onMouseEnter={() => {
                if (!user.isGuest) setSettingsHover(true);
              }}
              onMouseLeave={() => setSettingsHover(false)}
              role={user.isGuest ? undefined : 'button'}
              tabIndex={user.isGuest ? undefined : 0}
              aria-haspopup={user.isGuest ? undefined : 'menu'}
              aria-expanded={user.isGuest ? undefined : settingsHover || showSettingsMenu}
              aria-label={user.isGuest ? undefined : '设置'}
              onClick={() => {
                if (!user.isGuest) setShowSettingsMenu((v) => !v);
              }}
              onKeyDown={(e) => {
                if (user.isGuest) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setShowSettingsMenu((v) => !v);
                }
              }}
            >
              <UserAvatar
                name={user.name}
                avatar={user.avatar}
                className="w-10 h-10 rounded-xl text-sm font-bold"
              />
              {/* 状态圆点：hover 显示当前上班/下班状态 */}
              <span
                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white transition ${
                  disabled ? 'bg-gray-400' : 'bg-emerald-500'
                }`}
                data-tip={disabled ? disabledText : `上班时间中 · 下班 ${workEnd}`}
              />

              {/* 设置菜单：hover 头像即展开，菜单是头像容器的子节点，移到菜单上不会收起；
                  触屏 / 无 hover 时点头像切换。点空白处收起。
                  遮罩只在「点击打开」时挂载：hover 态若铺一层全屏遮罩，鼠标移出永远
                  触发不到 mouseleave，菜单会一直挂着关不掉。 */}
              {!user.isGuest && (settingsHover || showSettingsMenu) && (
                <>
                  {showSettingsMenu && (
                    <div
                      className="fixed inset-0 z-30"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                      }}
                    />
                  )}
                  <div
                    className="ff-menu pop-in absolute left-0 top-full z-40"
                    style={{ '--pop-origin': 'top left' } as React.CSSProperties}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* 内置管理员账号资料由系统维护，不提供资料编辑入口 */}
                    {user.phone !== '8888' && (
                      <button
                        onClick={() => {
                          setShowSettingsMenu(false);
                          setSettingsHover(false);
                          setShowProfileModal(true);
                        }}
                        className="ff-menu__item"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        编辑资料
                      </button>
                    )}
                    <a
                      href="/change-password"
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                      }}
                      className="ff-menu__item"
                    >
                      <KeyRound className="w-3.5 h-3.5" />
                      修改密码
                    </a>
                    <button
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                        setShowSettings(true);
                      }}
                      className="ff-menu__item"
                    >
                      <Settings2 className="w-3.5 h-3.5" />
                      设置
                    </button>
                    <div className="ff-menu__sep" />
                    <button
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                        setShowBlacklistModal(true);
                      }}
                      className="ff-menu__item"
                    >
                      <Ban className="w-3.5 h-3.5" />
                      黑名单
                    </button>
                    <div className="ff-menu__sep" />
                    <button
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                        setFeedbackModal('feedback');
                      }}
                      className="ff-menu__item"
                    >
                      <LifeBuoy className="w-3.5 h-3.5" />
                      反馈与举报
                    </button>
                    <div className="ff-menu__sep" />
                    <button
                      onClick={() => {
                        setShowSettingsMenu(false);
                        setSettingsHover(false);
                        handleLogout();
                      }}
                      className="ff-menu__item ff-menu__item--danger"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      退出登录
                    </button>
                  </div>
                </>
              )}
            </div>
            <div className="flex-1 min-w-0">
              <span className="block font-semibold text-gray-900 truncate">{user.name}</span>
            </div>
          </div>

          {/* 第二行：游客身份胶囊按钮，占满整行不再挤压换行 */}
          {user.isGuest && (
            <div className="flex items-center gap-2 mt-2.5">
              <span className="text-[10px] px-2 py-0.5 bg-amber-50 text-amber-600 border border-amber-200/70 rounded-full font-medium whitespace-nowrap">
                游客
              </span>
              <button
                onClick={changeIdentity}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 text-[11px] font-medium whitespace-nowrap hover:bg-gray-200 hover:text-gray-800 transition"
              >
                <RefreshCw className="w-3 h-3" />
                换身份
              </button>
              <a
                href="/login"
                className="inline-flex items-center px-3 py-1 rounded-full border border-amber-300 bg-amber-50 text-amber-700 text-[11px] font-medium whitespace-nowrap hover:bg-amber-100 hover:border-amber-400 transition"
              >
                登录
              </a>
            </div>
          )}
        </div>

        {/* 会话列表 */}
        <div ref={convListRef} className="flex-1 overflow-y-auto hover-scroll px-3 pb-3 pt-3">
          {conversations.map((c) => (
            <div
              key={c.id}
              data-conv-id={c.id}
              role="button"
              tabIndex={0}
              onClick={() => openConversation(c)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') openConversation(c);
              }}
              className={`group/conv relative w-full text-left px-3 py-2.5 rounded-xl mb-0.5 flex items-center gap-2.5 transition cursor-pointer ${
                activeConv?.id === c.id
                  ? 'bg-amber-50 text-amber-900'
                  : c.pinned
                    ? 'bg-gray-100/90 text-gray-700 hover:bg-gray-200/70'
                    : 'hover:bg-gray-50 text-gray-700'
              }`}
            >
              {c.id === 'public-firefly' ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src="/icon.svg"
                  alt="景天"
                  width={32}
                  height={32}
                  className="w-8 h-8 flex-shrink-0"
                />
              ) : c.type === 'group' ? (
                <GroupAvatar members={c.memberAvatars} size={32} />
              ) : isAnonymousPartner(c) ? (
                // 匿名速聊：不展示对方真实头像
                <div
                  className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-900 to-slate-800 ring-1 ring-violet-300/40 flex items-center justify-center flex-shrink-0"
                  data-tip="匿名速聊，身份保密"
                >
                  <Sparkles className="w-4 h-4 text-violet-200" />
                </div>
              ) : c.memberAvatars?.[0] ? (
                <UserAvatar
                  name={c.memberAvatars[0].name}
                  avatar={c.memberAvatars[0].avatar}
                  className="w-8 h-8 rounded-lg text-xs font-semibold flex-shrink-0"
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-700 to-teal-900 flex items-center justify-center text-moss text-xs flex-shrink-0"
                >
                  <User className="w-4 h-4" />
                </div>
              )}
              {/* 移动端 hover 操作常显，右侧按按钮数量预留宽度，避免压住文字 */}
              <div
                className={`flex-1 min-w-0 ${
                  canEditGroupSettings(c) ? 'max-md:pr-[88px]' : 'max-md:pr-14'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-sm truncate flex items-center gap-1 min-w-0">
                    <span className="truncate">{c.name}</span>
                    {c.banned && (
                      <span className="flex-shrink-0 text-[10px] px-1 py-0.5 rounded bg-red-50 text-red-500">
                        封禁
                      </span>
                    )}
                  </div>
                  <div className="text-[10px] text-gray-400 flex-shrink-0 tabular-nums md:group-hover/conv:opacity-0 transition">
                    {c.joined !== false
                      ? formatConvTime(c.lastMessage?.createdAt)
                      : ''}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <div className="text-[11px] text-gray-400 flex-1 min-w-0 flex items-center gap-2">
                    <div className="truncate min-w-0 flex-1">
                      {c.joined === false ? (
                        <span className="flex items-center gap-1">
                          {c.id !== 'public-firefly' && (
                            <>
                              <Users className="w-2.5 h-2.5" />
                              {c.memberCount} 人
                            </>
                          )}
                          {c.requireApprove && <EyeOff className="w-2.5 h-2.5 ml-1" />}
                        </span>
                      ) : c.lastMessage ? (
                        <span className="truncate">
                          <span className="text-gray-500">{c.lastMessage.senderName}：</span>
                          {c.lastMessage.content}
                        </span>
                      ) : (
                        <span className="italic">暂无消息</span>
                      )}
                    </div>
                    {/* 已加入的群同样显示成员数：游客视角（未加入）本就有，登录后不该消失。
                        景天大群是系统大群，人数没有意义，不显示。 */}
                    {c.type === 'group' &&
                      c.joined !== false &&
                      c.id !== 'public-firefly' && (
                        <span className="flex-shrink-0 tabular-nums text-gray-400">
                          · {c.memberCount} 人
                        </span>
                      )}
                  </div>
                  {c.joined !== false && (c.unreadCount ?? 0) > 0 && (
                    <span className="flex-shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-medium flex items-center justify-center">
                      {c.unreadCount! > 99 ? '99+' : c.unreadCount}
                    </span>
                  )}
                  {c.joined === false && (
                    <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700">
                      未加入
                    </span>
                  )}
                </div>
              </div>

              {/* hover 操作：群设置（仅自己建的群）/ 置顶 / 删除（未加入的公开群不显示） */}
              {c.joined !== false && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2 md:top-2 md:translate-y-0 flex items-center gap-1 md:gap-0.5 opacity-100 md:opacity-0 md:pointer-events-none md:group-hover/conv:opacity-100 md:group-hover/conv:pointer-events-auto transition">
                  {canEditGroupSettings(c) && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setSettingsConv(c);
                      }}
                      data-tip="群设置"
                      className="w-6 h-6 md:w-5 md:h-5 rounded flex items-center justify-center text-gray-400 hover:text-amber-600 transition"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePin(c);
                    }}
                    data-tip={c.pinned ? '取消置顶' : '置顶会话'}
                    className={`w-6 h-6 md:w-5 md:h-5 rounded flex items-center justify-center transition ${
                      c.pinned ? 'text-amber-500' : 'text-gray-400'
                    } hover:text-amber-600`}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(c);
                    }}
                    data-tip="删除会话"
                    className="w-6 h-6 md:w-5 md:h-5 rounded flex items-center justify-center text-gray-400 hover:text-red-500 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 漂流瓶 / 许愿墙 / 相亲区 / 默契测验入口：常驻在会话列表下方，像几条「特殊会话」。
            不排进会话列表、不跟着列表滚动，位置稳定才不会被消息顶走。
            被用户在「设置」里关掉时整块收起，全部关掉就不占位置。 */}
        {((prefs.drift && features.drift) ||
          (prefs.wish && features.wish) ||
          (prefs.dating && features.dating) ||
          (prefs.tacit && features.tacit)) && (
          <div className="mt-1 space-y-1.5 border-t border-gray-100 px-3 pb-2 pt-2.5">
            {prefs.drift && features.drift && (
              <button
                type="button"
                onClick={() => {
                  // 再次点击同一入口则收起，否则切到该面板
                  if (showDrift) {
                    setShowDrift(false);
                  } else {
                    setShowDrift(true);
                    setShowWish(false);
                    setShowDating(false);
                    setShowTacit(false);
                    closeDrawerOnMobile();
                  }
                  refreshDriftBadge();
                }}
                aria-haspopup="dialog"
                data-active={showDrift}
                className="ff-side-entry ff-side-entry--sky flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left"
              >
                <div className="ff-side-entry__icon flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg">
                  <Waves className="h-[15px] w-[15px]" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="ff-side-entry__title truncate text-sm">漂流瓶</span>
                    {driftUnseen > 0 && (
                      <span className="flex h-[18px] min-w-[18px] flex-shrink-0 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-medium text-white">
                        {driftUnseen > 99 ? '99+' : driftUnseen}
                      </span>
                    )}
                  </div>
                </div>
                {user.isGuest && (
                  <span className="flex-shrink-0 text-[10px] text-ash">需登录</span>
                )}
              </button>
            )}

            {prefs.wish && features.wish && (
              <button
                type="button"
                onClick={() => {
                  if (showWish) {
                    setShowWish(false);
                  } else {
                    setShowWish(true);
                    setShowDrift(false);
                    setShowDating(false);
                    setShowTacit(false);
                    closeDrawerOnMobile();
                  }
                  refreshWishBadge();
                }}
                aria-haspopup="dialog"
                data-active={showWish}
                className="ff-side-entry ff-side-entry--amber flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left"
              >
                <div className="ff-side-entry__icon flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg">
                  <HeartHandshake className="h-[15px] w-[15px]" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="ff-side-entry__title truncate text-sm">许愿墙</span>
                    {wishUnseen > 0 && (
                      <span className="flex h-[18px] min-w-[18px] flex-shrink-0 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-medium text-white">
                        {wishUnseen > 99 ? '99+' : wishUnseen}
                      </span>
                    )}
                  </div>
                </div>
                {user.isGuest && (
                  <span className="flex-shrink-0 text-[10px] text-ash">需登录</span>
                )}
              </button>
            )}

            {prefs.dating && features.dating && (
              <button
                type="button"
                onClick={() => {
                  if (showDating) {
                    setShowDating(false);
                  } else {
                    setShowDating(true);
                    setShowDrift(false);
                    setShowWish(false);
                    setShowTacit(false);
                    closeDrawerOnMobile();
                  }
                  refreshDatingBadge();
                }}
                aria-haspopup="dialog"
                data-active={showDating}
                className="ff-side-entry ff-side-entry--rose flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left"
              >
                <div className="ff-side-entry__icon flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg">
                  <Heart className="h-[15px] w-[15px]" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="ff-side-entry__title truncate text-sm">同频</span>
                    {datingUnseen > 0 && (
                      <span className="flex h-[18px] min-w-[18px] flex-shrink-0 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-medium text-white">
                        {datingUnseen > 99 ? '99+' : datingUnseen}
                      </span>
                    )}
                  </div>
                </div>
                {user.isGuest && (
                  <span className="flex-shrink-0 text-[10px] text-ash">需登录</span>
                )}
              </button>
            )}
            {prefs.tacit && features.tacit && (
              <button
                type="button"
                onClick={() => {
                  if (showTacit) {
                    setShowTacit(false);
                  } else {
                    setShowTacit(true);
                    setShowDrift(false);
                    setShowWish(false);
                    setShowDating(false);
                    closeDrawerOnMobile();
                  }
                }}
                aria-haspopup="dialog"
                data-active={showTacit}
                className="ff-side-entry ff-side-entry--violet flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left"
              >
                <div className="ff-side-entry__icon flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg">
                  <Puzzle className="h-[15px] w-[15px]" strokeWidth={1.8} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="ff-side-entry__title truncate text-sm">默契测验</span>
                  </div>
                </div>
                {user.isGuest && (
                  <span className="flex-shrink-0 text-[10px] text-ash">需登录</span>
                )}
              </button>
            )}
          </div>
        )}

        {/* 底部工具按钮：仅图标，hover 显示文字提示 */}
        {/* 悬浮提示统一走 GlobalTooltip（data-tip 挂在容器上）：
            容器而非按钮承载提示，按钮 disabled 时也能正常出现；disabled 按钮
            设为 pointer-events-none，避免吞掉指针事件导致提示不触发。 */}
        <div
          className={`border-t border-gray-100 p-3 grid ${
            prefs.speedChat ? 'grid-cols-4' : 'grid-cols-3'
          } gap-1.5`}
        >
          <div
            className="relative"
            data-tip={user.isGuest ? '登录后才可使用' : '新建群'}
          >
            <button
              onClick={() => setShowCreateModal(true)}
              className={`w-full h-9 flex items-center justify-center gap-1.5 rounded-xl transition text-xs font-medium ${
                user.isGuest
                  ? 'text-gray-400 cursor-not-allowed'
                  : 'text-amber-600 hover:bg-gray-100'
              } disabled:opacity-50 disabled:pointer-events-none`}
              disabled={disabled || user.isGuest}
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span className="md:hidden">新建群</span>
            </button>
          </div>
          <div className="relative" data-tip="发现群">
            <button
              onClick={() => setShowGroupsModal(true)}
              className="w-full h-9 flex items-center justify-center gap-1.5 rounded-xl text-indigo-600 hover:bg-gray-100 transition text-xs font-medium disabled:pointer-events-none"
              disabled={disabled}
            >
              <Users className="w-4 h-4" />
              <span className="md:hidden">发现群</span>
            </button>
          </div>
          <div className="relative" data-tip="私聊">
            <button
              onClick={() => setShowFindUserModal(true)}
              className="w-full h-9 flex items-center justify-center gap-1.5 rounded-xl text-emerald-600 hover:bg-gray-100 transition text-xs font-medium disabled:pointer-events-none"
              disabled={disabled}
            >
              <MessageCircle className="w-4 h-4" />
              <span className="md:hidden">私聊</span>
            </button>
          </div>
          {prefs.speedChat && (
            <div
              className="relative"
              data-tip={user.isGuest ? '注册后即可匹配' : '随机匿名速聊'}
            >
              <button
                onClick={() => (user.isGuest ? openGuestSpeedHint() : startSpeedChat())}
                className={`w-full h-9 flex items-center justify-center gap-1.5 rounded-xl transition text-xs font-medium ${
                  user.isGuest
                    ? 'text-gray-400 hover:bg-gray-100'
                    : 'text-violet-600 hover:bg-gray-100'
                } disabled:opacity-50 disabled:pointer-events-none`}
                disabled={disabled || matching}
              >
                {matching ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span className="md:hidden">{matching ? '匹配中' : '速聊'}</span>
              </button>
            </div>
          )}
        </div>

        {/* 右侧拖拽调整宽度：hover / 拖拽时显示 1px 边界线，中间实、两端淡出 */}
        <div
          onMouseDown={startSidebarResize}
          className="hidden md:block absolute right-0 inset-y-0 w-1.5 cursor-col-resize z-20 group/resize"
        >
          <div
            className={`absolute right-0 inset-y-0 w-px opacity-0 transition-opacity duration-200 group-hover/resize:opacity-100 ${
              resizing ? 'opacity-100' : ''
            }`}
            style={{
              background:
                'linear-gradient(to bottom, rgba(251,191,36,0) 0%, rgba(251,191,36,0.32) 22%, rgba(251,191,36,0.95) 50%, rgba(251,191,36,0.32) 78%, rgba(251,191,36,0) 100%)',
            }}
          />
        </div>
      </aside>

      {/* 侧栏收起时的左侧感应区：鼠标靠近左边缘才显示展开按钮 */}
      {!sidebarOpen && (
        <div
          onMouseEnter={() => setEdgeHover(true)}
          onMouseLeave={() => setEdgeHover(false)}
          className="hidden md:block absolute inset-y-0 left-0 w-3 z-40"
        />
      )}

      {/* 折叠按钮：贴在侧栏边界线上，悬停侧栏或按钮时才显示 */}
      <button
        onClick={() => setSidebarOpen(!sidebarOpen)}
        onMouseEnter={() => setEdgeHover(true)}
        onMouseLeave={() => setEdgeHover(false)}
        aria-label={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
        className={`hidden md:flex absolute z-40 top-1/2 -translate-y-1/2 w-6 h-6 items-center justify-center rounded-full bg-white/95 border border-gray-200 text-gray-400 shadow-sm hover:text-gray-600 hover:border-gray-300 transition-opacity duration-200 ${
          sidebarOpen
            ? 'left-[calc(18rem-12px)] md:left-[calc(var(--sw)-12px)]'
            : 'left-1'
        } ${edgeHover ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
        style={{ '--sw': `${sidebarWidth}px` } as React.CSSProperties}
      >
        {sidebarOpen ? (
          <ChevronLeft className="w-4 h-4" />
        ) : (
          <ChevronRight className="w-4 h-4" />
        )}
      </button>

      {/* 主聊天区 */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* 漂流瓶 / 许愿墙：占用整个右侧对话区域（非弹窗） */}
        {showDrift && (
          <DriftBottlePanel
            variant="inline"
            onClose={() => {
              setShowDrift(false);
              refreshDriftBadge();
            }}
            onUnseenChange={setDriftUnseen}
          />
        )}
        {showWish && (
          <WishWallPanel
            variant="inline"
            onClose={() => {
              setShowWish(false);
              refreshWishBadge();
            }}
            onUnseenChange={setWishUnseen}
          />
        )}
        {showDating && (
          <DatingPanel
            variant="inline"
            onClose={() => {
              setShowDating(false);
              refreshDatingBadge();
            }}
            onPendingChange={setDatingUnseen}
          />
        )}
        {showTacit && (
          <TacitPanel
            onClose={() => {
              setShowTacit(false);
            }}
          />
        )}

        {chatViewVisible && (
        <>
        {/* 顶部 */}
        <header className="h-14 md:h-16 bg-white border-b border-gray-100 px-3 md:px-6 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
            {/* 移动端：返回会话列表 */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden flex-shrink-0 w-8 h-8 -ml-1 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 transition"
              data-tip="会话列表"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            {activeConv.id === 'public-firefly' ? (
              // 景天大群固定使用景天图标
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/icon.svg"
                alt="景天"
                width={40}
                height={40}
                className="w-8 h-8 md:w-10 md:h-10 flex-shrink-0"
              />
            ) : activeConv.type === 'group' ? (
              <GroupAvatar members={activeConv.memberAvatars} size={40} />
            ) : isAnonymousPartner(activeConv) ? (
              // 匿名速聊：头部同样不展示对方真实头像
              <div
                className="w-8 h-8 md:w-10 md:h-10 rounded-lg bg-gradient-to-br from-indigo-900 to-slate-800 ring-1 ring-violet-300/40 flex items-center justify-center flex-shrink-0"
                data-tip="匿名速聊，身份保密"
              >
                <Sparkles className="w-4 h-4 md:w-5 md:h-5 text-violet-200" />
              </div>
            ) : (
              <UserAvatar
                name={activeConv.name}
                avatar={activeConv.memberAvatars?.[0]?.avatar}
                className="w-8 h-8 md:w-10 md:h-10 rounded-lg text-xs font-bold"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2 min-w-0">
                <h2 className="font-bold text-gray-900 truncate text-sm md:text-base min-w-0">
                  {activeConv.name}
                </h2>
                {activeConv.anonymous && (
                  <span className="flex-shrink-0 text-[10px] px-1.5 py-0.5 rounded bg-violet-50 text-violet-600 border border-violet-100 whitespace-nowrap">
                    匿名 · 当天有效
                  </span>
                )}
                {activeConv.type === 'group' && (
                  <span
                    data-tip={`今日 ${activeConv.todaySpeakers ?? 0} 人发言`}
                    className="flex-shrink-0 text-[10px] text-gray-400 whitespace-nowrap cursor-default"
                  >
                    {activeConv.todaySpeakers ?? 0}人
                  </span>
                )}
              </div>
              {/* 群简介：紧贴群名下方，字号比群名小一档；没有简介时不占位（保持原样） */}
              {activeConv.type === 'group' && activeConv.description?.trim() && (
                <p className="mt-0.5 truncate text-[11px] leading-tight text-gray-400">
                  {activeConv.description.trim()}
                </p>
              )}
            </div>
            {activeConv.banned && (
              <span className="hidden sm:inline flex-shrink-0 text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-red-600 font-medium whitespace-nowrap">
                该群已被封禁
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 md:gap-3 flex-shrink-0">
            {activeConv.anonymous && (
              <button
                onClick={endSpeedChat}
                data-tip="结束匿名速聊并销毁会话"
                className="flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-full bg-gray-100 text-gray-500 hover:bg-gray-200 hover:text-gray-700 text-xs font-medium transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">结束速聊</span>
              </button>
            )}
            {activeConv.type === 'group' &&
              (activeConv.announcement || canPublishAnnouncement(activeConv)) && (
                <button
                  onClick={openAnnouncement}
                  data-tip={activeConv.announcement ? '查看群公告' : '发布群公告'}
                  className="relative flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-full bg-orange-50 text-orange-600 text-xs font-medium hover:bg-orange-100 transition"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {activeConv.announcement ? '群公告' : '发公告'}
                  </span>
                  {isAnnouncementUnread(activeConv, seenAnnouncements[activeConv.id]) && (
                    <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-orange-500" />
                  )}
                </button>
              )}
            {pending.length > 0 && (
              <button
                onClick={() => setShowPendingModal(true)}
                className="flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-xs font-medium hover:bg-amber-100 transition"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">入群申请</span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-white text-[10px] leading-none">
                  {pending.length}
                </span>
              </button>
            )}
            <div className="flex text-xs text-gray-400 items-center gap-1 whitespace-nowrap">
              {nextChangeAt && (
                <span
                  className="tabular-nums relative group cursor-default text-left"
                  data-tip={`上班时间 ${workStart} · 下班时间 ${workEnd}`}
                >
                  <span
                    className={`font-medium inline-flex items-baseline ${
                      !disabled &&
                      new Date(nextChangeAt).getTime() - nowMs < 30 * 60 * 1000
                        ? 'text-orange-500'
                        : 'text-gray-500'
                    }`}
                  >
                    {/* 移动端只显示时间本身，给群名留出空间 */}
                    <span className="hidden md:inline">下班倒计时 </span>
                    {/* 逐字符固定宽度：当前字体数字宽度不等，整串宽度变化会
                        导致每个字符位置漂移，用等宽格子锁住可彻底消除晃动 */}
                    <span className="inline-flex tabular-nums">
                      {formatCountdown(nextChangeAt, nowMs)
                        .split('')
                        .map((ch, i) => (
                          <span
                            key={i}
                            className={`inline-block text-center ${
                              ch === ':' ? 'w-[0.4em]' : 'w-[0.62em]'
                            }`}
                          >
                            {ch}
                          </span>
                        ))}
                    </span>
                  </span>
                </span>
              )}
            </div>
            <ThemeToggle />
          </div>
        </header>

        {/* 消息区 */}
        <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          onWheel={handleUserScrollIntent}
          onTouchMove={handleUserScrollIntent}
          className={`msg-scroll flex-1 overflow-y-auto p-3 md:p-6 bg-gray-50 ${
            isScrolling ? 'is-scrolling' : ''
          }`}
        >
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-gray-400">
              <img
                src="/icon.svg"
                alt="景天"
                className="w-16 h-16 mb-3 opacity-90"
              />
              <div className="text-sm">还没有人发言，打个招呼吧~</div>
            </div>
          )}
          <div ref={messagesContentRef} className="space-y-3 md:space-y-4">
          {hasMore && (
            <div className="flex justify-center py-1">
              <button
                type="button"
                onClick={() => void loadOlderMessages()}
                disabled={loadingOlder}
                className="px-3 py-1 text-[11px] text-gray-500 bg-white border border-gray-200 rounded-full hover:bg-gray-50 disabled:opacity-60 transition"
              >
                {loadingOlder ? '加载中…' : '加载更早的消息'}
              </button>
            </div>
          )}
          {messages.map((msg, idx) => {
            const isMine = msg.senderId === user.id;
            // 头衔仅在大群展示，且游客 / 机器人不展示
            const titleExp =
              activeConv?.id === 'public-firefly' &&
              !msg.sender.isBot &&
              !msg.sender.isGuest &&
              typeof msg.sender.exp === 'number'
                ? msg.sender.exp
                : null;
            // 普通用户仅能撤回自己 2 分钟内的消息；最高权限可撤回任意消息
            const canRecall =
              !!user.isSuperAdmin ||
              (isMine && Date.now() - new Date(msg.createdAt).getTime() <= RECALL_WINDOW_MS);
            const showDateDivider = idx === 0 || isDifferentDay(messages[idx - 1].createdAt, msg.createdAt);
            return (
              <React.Fragment key={msg.id}>
                {showDateDivider && (
                  <div className="flex items-center justify-center my-3 md:my-4">
                    <div className="px-3 py-1 text-[11px] text-gray-400 bg-gray-200/60 rounded-full select-none">
                      {formatDateDivider(msg.createdAt)}
                    </div>
                  </div>
                )}
                <div
                  className={`group flex gap-3 ${isMine ? 'flex-row-reverse' : ''}`}
                >
                  {isMine ? (
                    <div className="relative w-9 h-9 flex-shrink-0" data-tip={user.name}>
                      <div className="w-full h-full rounded-md overflow-hidden">
                        <UserAvatar
                          name={user.name}
                          avatar={user.avatar}
                          fallback="#F8B500"
                          className="w-full h-full text-xs font-bold"
                        />
                      </div>
                      {user.isGuest && (
                        <span className="guest-badge">游</span>
                      )}
                    </div>
                  ) : msg.sender.isBot && !isAmbientSender(msg.sender) ? (
                    <button
                      onClick={(e) => handleAvatarClick(e, msg.sender)}
                      disabled={disabled}
                      data-tip="单击 @ TA"
                      className="w-9 h-9 rounded-md overflow-hidden flex-shrink-0 hover:opacity-80 transition"
                    >
                      <BotAvatar size={36} />
                    </button>
                  ) : msg.sender.isBot ? (
                    // 陪聊机器人：头像与昵称都按真人展示，只在后台可识别
                    <button
                      onClick={(e) => handleAvatarClick(e, msg.sender)}
                      disabled={disabled}
                      data-tip="单击 @ TA"
                      className="w-9 h-9 rounded-md overflow-hidden flex-shrink-0 hover:opacity-80 transition"
                    >
                      <UserAvatar
                        name={msg.sender.name}
                        avatar={msg.sender.avatar}
                        fallback={AMB_BOT_COLORS[msg.senderId % AMB_BOT_COLORS.length]}
                        className="w-full h-full rounded-md text-xs font-bold"
                      />
                    </button>
                  ) : isAnonymousPartner(activeConv) ? (
                    // 匿名速聊：对方消息不展示真实头像，也不可点击
                    <div
                      className="w-9 h-9 rounded-md bg-gradient-to-br from-indigo-900 to-slate-800 ring-1 ring-violet-300/40 flex items-center justify-center flex-shrink-0"
                      data-tip="匿名速聊，身份保密"
                    >
                      <Sparkles className="w-4 h-4 text-violet-200" />
                    </div>
                  ) : (
                    <div className="relative w-9 h-9 flex-shrink-0">
                      <button
                        onClick={(e) => handleAvatarClick(e, msg.sender)}
                        disabled={disabled}
                        data-tip={
                          activeConv?.type === 'group'
                            ? '单击 @ TA，双击私聊'
                            : '和 TA 私聊'
                        }
                        className="w-full h-full rounded-md overflow-hidden hover:opacity-80 transition"
                      >
                        <UserAvatar
                          name={msg.sender.name}
                          avatar={msg.sender.avatar}
                          className="w-full h-full rounded-md text-xs font-bold"
                        />
                      </button>
                      {msg.sender.isGuest && (
                        <span className="guest-badge">游</span>
                      )}
                    </div>
                  )}
                  <div className={`max-w-[85%] sm:max-w-[70%] w-fit ${isMine ? 'items-end' : 'items-start'} flex flex-col`}>
                    {!isMine && (
                      <div className="flex items-center gap-1 mb-1">
                        <span className="text-xs text-gray-500">
                          {msg.sender.name}
                        </span>
                        {titleExp !== null && <TitleBadge exp={titleExp} />}
                        {msg.sender.isBot && !isAmbientSender(msg.sender) && (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-violet-700">
                            <Bot className="w-2.5 h-2.5" />
                            AI 机器人
                          </span>
                        )}
                      </div>
                    )}
                    {isMine && titleExp !== null && (
                      <div className="flex items-center justify-end gap-1 mb-1">
                        <TitleBadge exp={titleExp} />
                      </div>
                    )}
                    {msg.replyTo && (
                      <button
                        onClick={() => {
                          const el = document.getElementById(`msg-${msg.replyTo!.id}`);
                          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          el?.classList.add('ring-2', 'ring-amber-400');
                          setTimeout(() => el?.classList.remove('ring-2', 'ring-amber-400'), 2000);
                        }}
                        className={`quote-chip ${isMine ? 'is-mine' : ''}`}
                      >
                        <span className="quote-chip-name">
                          {msg.replyTo.sender.name}
                        </span>
                        <span className="quote-chip-text">
                          {msg.replyTo.content || '[图片]'}
                        </span>
                      </button>
                    )}
                    <div
                      id={`msg-${msg.id}`}
                      className={`max-w-full flex flex-col gap-1 ${
                        isMine ? 'items-end' : 'items-start'
                      }`}
                    >
                      {msg.imageUrl && (
                        <div
                          onClick={() => setViewerImage(msg.imageUrl!)}
                          className="rounded-lg overflow-hidden border border-gray-100 bg-gray-100 cursor-zoom-in transition hover:opacity-95"
                          data-tip="点击放大"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={msg.imageUrl}
                            alt="图片消息"
                            loading="lazy"
                            decoding="async"
                            className="block max-w-[200px] md:max-w-[240px] max-h-[240px] object-contain rounded-lg"
                          />
                        </div>
                      )}
                      {msg.content && msg.content !== '[图片]' && (
                        <div
                          className={`msg-bubble transition min-w-0 ${
                            isMine
                              ? 'bg-firefly text-gray-900 rounded-br-sm cursor-pointer'
                              : msg.sender.isBot && !isAmbientSender(msg.sender)
                                ? 'bg-violet-50 text-gray-800 rounded-bl-sm border border-violet-100 cursor-pointer'
                                : 'bg-white text-gray-800 rounded-bl-sm border border-gray-100 cursor-pointer'
                          }`}
                          onClick={() => setReplyTo(msg)}
                        >
                          {renderMentionContent(msg.content, isMine)}
                        </div>
                      )}
                    </div>
                    <div className={`flex items-center gap-0.5 mt-0.5 px-1 transition-opacity opacity-0 group-hover:opacity-100 ${isMine ? 'flex-row-reverse' : ''}`}>
                      {user.isSuperAdmin && !isMine && !msg.sender.isBot && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            banSender(msg);
                          }}
                          data-tip="封禁该用户"
                          className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 transition"
                        >
                          <Ban className="w-3 h-3" />
                        </button>
                      )}
                      {canRecall && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            recallMessage(msg);
                          }}
                          data-tip={user.isSuperAdmin ? '撤回消息' : '撤回（2 分钟内有效）'}
                          className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-red-500 hover:bg-red-50 transition"
                        >
                          <Undo2 className="w-3 h-3" />
                        </button>
                      )}
                      {msg.content && msg.content !== '[图片]' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            copyMessage(msg.content);
                          }}
                          data-tip="复制消息"
                          className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setReplyTo(msg);
                          textareaRef.current?.focus();
                        }}
                        data-tip="引用回复"
                        className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
                      >
                        <Quote className="w-3 h-3" />
                      </button>
                      <span className="text-[11px] text-gray-400 leading-none">
                        {formatMsgHoverTime(msg.createdAt)}
                      </span>
                    </div>
                    {replyTo?.id === msg.id && (
                      <button
                        onClick={() => setReplyTo(null)}
                        className="text-[11px] text-gray-400 hover:text-red-500 mt-1"
                      >
                        取消引用
                      </button>
                    )}
                  </div>
                </div>
              </React.Fragment>
            );
          })}
            <div ref={messagesEndRef} />
          </div>
        </div>
          {/* 上翻较远时：一键回到最新消息 */}
          {showJumpLatest && (
            <button
              type="button"
              onClick={jumpToLatest}
              data-tip="回到最新消息"
              aria-label="回到最新消息"
              className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10 w-9 h-9 flex items-center justify-center rounded-full bg-white/95 border border-gray-200 text-gray-500 shadow-md hover:text-gray-700 hover:border-gray-300 transition"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* 输入区 */}
        <div className="p-3 md:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:pb-4 border-t border-gray-100 bg-white flex-shrink-0">
          {replyTo && (
            <div className="mb-2 flex items-center gap-2 rounded-lg bg-gray-50 px-3 py-2">
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-medium text-gray-700">
                  回复 {replyTo.sender.name}
                </div>
                <div className="truncate text-gray-500">
                  {replyTo.content.slice(0, 40) || '[图片]'}
                  {replyTo.content.length > 40 ? '…' : ''}
                </div>
              </div>
              <button
                onClick={() => setReplyTo(null)}
                aria-label="取消引用"
                className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-200/70 transition"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          {pendingImage && (
            <div className="mb-2 flex items-end gap-2">
              <div className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={pendingImage.preview}
                  alt="待发送图片"
                  className="h-20 w-20 object-cover rounded-lg border border-gray-200 bg-gray-50"
                />
                {!pendingImage.url && (
                  <div className="absolute inset-0 rounded-lg bg-black/40 flex items-center justify-center">
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  </div>
                )}
                <button
                  type="button"
                  onClick={clearPendingImage}
                  data-tip="移除图片"
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 flex items-center justify-center rounded-full bg-gray-700 text-white text-xs leading-none hover:bg-red-500 transition"
                >
                  ×
                </button>
              </div>
              <span className="text-[11px] text-gray-400 pb-1">
                {pendingImage.url ? '图片已添加，输入文字后一起发送' : '图片上传中…'}
              </span>
            </div>
          )}
          <div className="flex gap-2 items-end">
            <div className="flex-1 min-w-0 relative">
              {showEmoji && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setShowEmoji(false)}
                  />
                  <div
                    className="pop-in absolute bottom-full right-0 mb-2 w-[300px] max-w-[calc(100vw-2rem)] bg-white rounded-xl shadow-xl border border-gray-100 p-2 z-30"
                    style={{ '--pop-origin': 'bottom right' } as React.CSSProperties}
                  >
                    <div className="grid grid-cols-8 gap-0.5 max-h-56 overflow-y-auto overflow-x-hidden">
                      {EMOJIS.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => insertEmoji(emoji)}
                          className="w-full h-8 flex items-center justify-center rounded-lg text-lg hover:bg-amber-50 transition"
                          aria-label={emoji}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
              {mentionCandidates.length > 0 && (
                <div
                  className="pop-in absolute bottom-full left-0 mb-2 w-64 max-h-56 overflow-y-auto bg-white rounded-xl shadow-xl border border-gray-100 py-1 z-30"
                  style={{ '--pop-origin': 'bottom left' } as React.CSSProperties}
                >
                  <div className="px-3 py-1.5 text-[11px] text-gray-400">选择群成员</div>
                  {mentionCandidates.map((m, i) => (
                    <button
                      key={m.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => insertMention(m.name)}
                      className={`w-full flex items-center gap-2 px-3 py-2 text-left text-sm transition ${
                        i === mentionIndex
                          ? 'bg-amber-50 text-amber-700'
                          : 'text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {m.isBot && !isAmbientSender(m) ? (
                        <BotAvatar size={24} />
                      ) : (
                        <UserAvatar
                          name={m.name}
                          avatar={m.avatar}
                          fallback={
                            m.isBot ? AMB_BOT_COLORS[m.id % AMB_BOT_COLORS.length] : '#F8B500'
                          }
                          className="w-6 h-6 rounded-lg text-[10px] font-bold flex-shrink-0"
                        />
                      )}
                      <span className="truncate">{m.name}</span>
                    </button>
                  ))}
                </div>
              )}
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleInputChange}
                onPaste={(e) => {
                  const file = Array.from(e.clipboardData.items)
                    .find((item) => item.kind === 'file' && item.type.startsWith('image/'))
                    ?.getAsFile();
                  if (file) {
                    e.preventDefault();
                    stageImage(file);
                  }
                }}
                onCompositionStart={() => {
                  composingRef.current = true;
                }}
                onCompositionEnd={() => {
                  composingRef.current = false;
                  compositionEndAt.current = Date.now();
                }}
                onKeyDown={(e) => {
                  // 拼音/五笔还没选字时，回车与上下键都归输入法：第一次回车只负责上屏，
                  // 不能顺手把半截拼音发出去。isComposing 覆盖主流浏览器，keyCode 229 兜底；
                  // Safari 会先结束拼写再派发这记回车，用极短时间窗拦住它。
                  if (
                    composingRef.current ||
                    e.nativeEvent.isComposing ||
                    e.keyCode === 229 ||
                    Date.now() - compositionEndAt.current < 100
                  ) {
                    return;
                  }
                  if (mentionCandidates.length > 0) {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setMentionIndex((i) => (i + 1) % mentionCandidates.length);
                      return;
                    }
                    if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setMentionIndex(
                        (i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length,
                      );
                      return;
                    }
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const target =
                        mentionCandidates[
                          Math.min(mentionIndex, mentionCandidates.length - 1)
                        ];
                      if (target) insertMention(target.name);
                      return;
                    }
                    if (e.key === 'Escape') {
                      setMentionQuery(null);
                      return;
                    }
                  }
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder={
                  activeConv.banned
                    ? '该群聊已被封禁，无法发送消息'
                    : disabled
                      ? '下班啦，工具已禁用 🌙'
                      : activeConv.anonymous
                        ? '匿名速聊中，对方看不到你的真实身份…'
                        : isMobile
                          ? '输入消息…'
                          : '输入消息… (Enter 发送)'
                }
                disabled={disabled || activeConv.banned}
                rows={1}
                className="composer-input w-full pl-3 md:pl-4 pr-24 md:pr-36 py-3 rounded-xl bg-gray-50 border border-gray-100 focus:border-amber-300 focus:ring-2 focus:ring-amber-100 outline-none resize-none text-sm transition disabled:bg-gray-100 disabled:text-gray-400"
                style={{ minHeight: '48px', maxHeight: '120px' }}
              />
              <div className="absolute right-1 md:right-2 top-1/2 -translate-y-1/2 flex items-center gap-0.5 md:gap-1">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) stageImage(file);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={disabled || uploading || sending || activeConv.banned}
                  className="w-7 h-7 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-amber-500 hover:bg-amber-50 disabled:opacity-30 transition"
                  aria-label={uploading ? '图片上传中' : '发送图片'}
                >
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <ImagePlus className="w-4 h-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowEmoji((v) => !v);
                    setMentionQuery(null);
                  }}
                  disabled={disabled || activeConv.banned}
                  className="w-7 h-7 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-amber-500 hover:bg-amber-50 disabled:opacity-30 transition"
                  aria-label="表情"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={insertAtSign}
                  disabled={disabled || activeConv.banned}
                  className="w-7 h-7 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-amber-500 hover:bg-amber-50 disabled:opacity-30 transition"
                  aria-label="提及群成员"
                >
                  <AtSign className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={sendMessage}
                  disabled={
                    disabled ||
                    activeConv.banned ||
                    (!input.trim() && !pendingImage?.url) ||
                    sending ||
                    (!!pendingImage && !pendingImage.url)
                  }
                  className="press w-8 h-8 flex items-center justify-center rounded-lg bg-[var(--yellow)] text-[var(--on-yellow)] hover:bg-[var(--yellow-hover)] disabled:opacity-30 transition"
                  aria-label="发送"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
        </>
        )}
      </main>

      {/* 新建群聊弹窗 */}
      {showCreateModal && (
        <CreateGroupModal
          onClose={() => setShowCreateModal(false)}
          onNotice={showNotice}
          onCreated={(conv) => {
            setConversations((prev) => [conv, ...prev]);
            clearPendingImage();
            setActiveConv(conv);
            setShowCreateModal(false);
          }}
        />
      )}

      {/* 群设置弹窗：群主编辑自己创建的群 */}
      {settingsConv && (
        <GroupSettingsModal
          conv={settingsConv}
          onClose={() => setSettingsConv(null)}
          onSaved={applyGroupSettings}
          onNotice={showNotice}
        />
      )}

      {/* 发现群聊弹窗 */}
      {showGroupsModal && (
        <DiscoverGroupsModal
          userId={user.id}
          currentGroups={conversations.filter((c) => c.joined !== false).map((c) => c.id)}
          onNotice={showNotice}
          onClose={() => setShowGroupsModal(false)}
          onJoined={(conv) => {
            setConversations((prev) => [conv, ...prev.filter((p) => p.id !== conv.id)]);
            setShowGroupsModal(false);
          }}
        />
      )}

      {/* 发起私聊弹窗 */}
      {showFindUserModal && (
        <FindUserModal
          onClose={() => setShowFindUserModal(false)}
          onPick={async (targetUserId) => {
            setShowFindUserModal(false);
            await startPrivateChat(targetUserId);
          }}
        />
      )}

      {/* 游客点击速聊：用引导卡片替代无反应的置灰按钮 */}
      {showGuestSpeedHint && (
        <Modal
          title="匿名速聊"
          subtitle="随机匹配一位同事，双方身份互不可见"
          size="auto"
          icon={<Sparkles className="w-[18px] h-[18px]" strokeWidth={1.7} />}
          onClose={() => setShowGuestSpeedHint(false)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setShowGuestSpeedHint(false)}
                className="ff-btn ff-btn--quiet"
              >
                稍后再说
              </button>
              <button
                type="button"
                onClick={() => {
                  trackClient('gate_register', 'speed-chat');
                  window.location.href = '/register?from=speed-chat';
                }}
                className="ff-btn ff-btn--primary ff-btn--cta"
              >
                去注册
              </button>
            </>
          }
        >
          <p className="text-sm leading-relaxed text-mist">
            注册即可随机匹配一位同事，
            {speedParticipants === null
              ? '正在看看今天有多少同事来过…'
              : speedParticipants > 0
                ? `今天已有 ${speedParticipants} 位同事来过。`
                : '今天还没人来过，来做第一个吧。'}
          </p>
          <p className="mt-2 text-xs leading-relaxed text-ash">
            游客不能参与匹配。注册时可以勾选保留现在的身份，勾选后历史消息和群都不会丢。
          </p>
        </Modal>
      )}

      {/* 设置：入口开关（随机密聊 / 漂流瓶 / 许愿墙） */}
      {viewerImage && (
        <ImageViewer src={viewerImage} onClose={() => setViewerImage(null)} />
      )}

      {showSettings && (
        <SettingsPanel
          prefs={prefs}
          features={features}
          onToggle={updatePref}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* 编辑个人资料弹窗 */}
      {showProfileModal && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfileModal(false)}
          onNotice={showNotice}
          onSaved={(u) => {
            setUser((prev) => (prev ? { ...prev, ...u } : prev));
            setShowProfileModal(false);
            showNotice('资料已更新');
          }}
        />
      )}

      {/* 黑名单管理弹窗 */}
      {showBlacklistModal && (
        <BlacklistModal
          onClose={() => setShowBlacklistModal(false)}
          onNotice={showNotice}
        />
      )}

      {/* 入群申请弹窗 */}
      {showPendingModal && (
        <Modal
          title="入群申请"
          subtitle="等待你的审批"
          size="md"
          icon={<UserCheck className="w-[18px] h-[18px]" strokeWidth={1.7} />}
          onClose={() => setShowPendingModal(false)}
        >
          {pending.length === 0 ? (
            <p className="ff-empty">暂无待审批的申请</p>
          ) : (
            <div className="space-y-2">
              {pending.map((p) => (
                <div key={p.id} className="ff-row">
                  <UserAvatar
                    name={p.joiner.name}
                    avatar={p.joiner.avatar}
                    fallback="#F8B500"
                    className="w-8 h-8 rounded-full text-xs flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="ff-row__name">{p.joiner.name}</div>
                    <div className="ff-row__meta truncate">申请加入「{p.conversationName}」</div>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      onClick={() => handleProcess(p.id, 'reject')}
                      className="ff-btn ff-btn--ghost ff-btn--sm"
                    >
                      拒绝
                    </button>
                    <button
                      onClick={() => handleProcess(p.id, 'approve')}
                      className="ff-btn ff-btn--primary ff-btn--sm"
                    >
                      同意
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {/* 群公告弹窗：成员查看，群主 / 管理员可编辑发布 */}
      {showAnnouncement && activeConv && (
        <Modal
          title="群公告"
          subtitle={activeConv.name ?? '本群'}
          size="auto"
          icon={<Megaphone className="w-[18px] h-[18px]" strokeWidth={1.7} />}
          footer={
            canPublishAnnouncement(activeConv) ? (
              <>
                <button
                  type="button"
                  onClick={() => setShowAnnouncement(false)}
                  disabled={savingAnnouncement}
                  className="ff-btn ff-btn--quiet"
                >
                  关闭
                </button>
                <button
                  type="button"
                  onClick={saveAnnouncement}
                  disabled={savingAnnouncement || !announcementDraft.trim()}
                  className="ff-btn ff-btn--primary ff-btn--cta"
                >
                  {savingAnnouncement && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {savingAnnouncement ? '发布中…' : '发布公告'}
                </button>
              </>
            ) : undefined
          }
          onClose={() => setShowAnnouncement(false)}
        >
          {activeConv.announcement ? (
            <div>
              <div className="text-sm text-mist leading-relaxed whitespace-pre-wrap">
                {activeConv.announcement.content}
              </div>
              <div className="mt-3 ff-row__meta">
                {activeConv.announcement.by ?? '管理员'}
                {activeConv.announcement.createdAt
                  ? ` · ${new Date(activeConv.announcement.createdAt).toLocaleString('zh-CN', { hour12: false })}`
                  : ''}
              </div>
            </div>
          ) : (
            <p className="ff-empty">本群暂无公告</p>
          )}

          {canPublishAnnouncement(activeConv) && (
            <div className="mt-4 pt-4 border-t border-hair">
              <label className="ff-label">发布新公告</label>
              <textarea
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                rows={4}
                maxLength={500}
                placeholder="输入公告内容，发布后全群可见"
                className="ff-field"
              />
              <p className="ff-hint mt-2">
                {announcementDraft.length}/500 · 再次发布将覆盖原公告
              </p>
            </div>
          )}

        </Modal>
      )}

      {/* 反馈与举报弹窗 */}
      {feedbackModal && (
        <FeedbackModal
          onClose={() => setFeedbackModal(null)}
          onNotice={showNotice}
        />
      )}

      {/* 通用确认弹窗（封禁 / 结束速聊等） */}
      {confirmAction && (
        <ConfirmDialog
          title={confirmAction.title}
          message={confirmAction.message}
          confirmText={confirmAction.confirmText}
          danger={confirmAction.danger}
          busy={confirmBusy}
          onConfirm={executeConfirm}
          onClose={() => !confirmBusy && setConfirmAction(null)}
        />
      )}

      {/* 轻提示 */}
      {notice && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 top-5 z-[60] px-4 py-2.5 rounded-xl text-sm text-white shadow-lg ${
            notice.type === 'error' ? 'bg-rose-500' : 'bg-emerald-500'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* 全局即时提示：fixed 定位，脱离 overflow 容器，不会被遮挡 */}
      <GlobalTooltip />
    </div>
  );
}

/* ========= 弹窗组件 ========= */

function CreateGroupModal({
  onClose,
  onCreated,
  onNotice,
}: {
  onClose: () => void;
  onCreated: (c: ConversationItem) => void;
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [requireApprove, setRequireApprove] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);

  async function handleSubmit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/conversations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description, isPublic, requireApprove }),
      });
      if (res.ok) {
        onCreated(await res.json());
      } else {
        const data = await res.json();
        onNotice(data.error ?? '创建失败', 'error');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="新建群聊"
      subtitle="点亮一盏灯，召集同伴"
      size="md"
      icon={<Users className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={submitting} className="ff-btn ff-btn--quiet">
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={name.trim().length < 2 || submitting}
            className="ff-btn ff-btn--primary ff-btn--cta"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {submitting ? '创建中…' : '创建'}
          </button>
        </>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        <div>
          <label className="ff-label">群名称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="给你的群起个名字"
            className="ff-field"
          />
        </div>
        <div>
          <label className="ff-label">简介（可选）</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="简单描述一下这个群是干嘛的"
            rows={3}
            className="ff-field min-h-[96px]"
          />
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center justify-between">
            <span className="text-sm text-mist-2">公开群（任何人可发现）</span>
            <button
              type="button"
              onClick={() => setIsPublic(!isPublic)}
              className="ff-switch"
              data-on={isPublic}
              aria-pressed={isPublic}
            />
          </label>
          {isPublic && (
            <label className="flex items-center justify-between">
              <span className="text-sm text-mist-2">加入需要审批</span>
              <button
                type="button"
                onClick={() => setRequireApprove(!requireApprove)}
                className="ff-switch"
                data-on={requireApprove}
                aria-pressed={requireApprove}
              />
            </label>
          )}
        </div>
      </div>
    </Modal>
  );
}

/* ========= 群设置（仅群主，编辑自己创建的群） ========= */
function GroupSettingsModal({
  conv,
  onClose,
  onSaved,
  onNotice,
}: {
  conv: ConversationItem;
  onClose: () => void;
  onSaved: (updated: {
    id: string;
    name: string;
    description: string;
    isPublic: boolean;
    requireApprove: boolean;
  }) => void;
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState(conv.name ?? '');
  const [description, setDescription] = useState(conv.description ?? '');
  const [isPublic, setIsPublic] = useState(conv.isPublic);
  const [requireApprove, setRequireApprove] = useState(conv.requireApprove);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const dirty =
    name.trim() !== (conv.name ?? '') ||
    description.trim() !== (conv.description ?? '') ||
    isPublic !== conv.isPublic ||
    requireApprove !== conv.requireApprove;

  async function handleSubmit() {
    if (savingRef.current) return;
    if (name.trim().length < 2) {
      onNotice('群名至少 2 个字', 'error');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      const res = await fetch(`/api/conversations/${conv.id}/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          isPublic,
          // 非公开群不保留审批开关，避免出现「私密但需审批」的矛盾状态
          requireApprove: isPublic ? requireApprove : false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onSaved({
          id: conv.id,
          name: data.name ?? name.trim(),
          description: data.description ?? description.trim(),
          isPublic: data.isPublic ?? isPublic,
          requireApprove: data.requireApprove ?? (isPublic ? requireApprove : false),
        });
        onNotice('群设置已更新');
        onClose();
      } else {
        onNotice(data.error ?? '保存失败', 'error');
      }
    } catch {
      onNotice('保存失败，请稍后再试', 'error');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <Modal
      title="群设置"
      subtitle="仅群主可见，保存后立即生效"
      size="md"
      icon={<Pencil className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} disabled={saving} className="ff-btn ff-btn--quiet">
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || !dirty || name.trim().length < 2}
            className="ff-btn ff-btn--primary ff-btn--cta"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="ff-label">群名称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={30}
            placeholder="给你的群起个名字"
            className="ff-field"
          />
        </div>
        <div>
          <label className="ff-label">简介（可选）</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="简单描述一下这个群是干嘛的"
            rows={3}
            maxLength={120}
            className="ff-field min-h-[96px]"
          />
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center justify-between">
            <span className="text-sm text-mist-2">公开群（任何人可发现）</span>
            <button
              type="button"
              onClick={() => setIsPublic(!isPublic)}
              className="ff-switch"
              data-on={isPublic}
              aria-pressed={isPublic}
            />
          </label>
          {isPublic && (
            <label className="flex items-center justify-between">
              <span className="text-sm text-mist-2">加入需要审批</span>
              <button
                type="button"
                onClick={() => setRequireApprove(!requireApprove)}
                className="ff-switch"
                data-on={requireApprove}
                aria-pressed={requireApprove}
              />
            </label>
          )}
          <p className="ff-hint pt-1">
            关闭公开后，群不再出现在「发现群」列表，已加入的成员不受影响。
          </p>
        </div>
      </div>
    </Modal>
  );
}

function DiscoverGroupsModal({
  onClose,
  onJoined,
  currentGroups,
  onNotice,
}: {
  onClose: () => void;
  onJoined: (c: ConversationItem) => void;
  userId: number;
  currentGroups: string[];
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  const [groups, setGroups] = useState<ConversationItem[]>([]);
  const [query, setQuery] = useState('');
  const [joiningId, setJoiningId] = useState<string | null>(null);
  const joiningRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    fetch(`/api/groups?q=${encodeURIComponent(query)}`)
      .then((r) => r.json())
      .then((d) => setGroups(d))
      .catch(() => {});
  }, [query]);

  async function joinGroup(g: ConversationItem) {
    if (joiningRef.current.has(g.id)) return;
    joiningRef.current.add(g.id);
    setJoiningId(g.id);
    try {
      const res = await fetch(`/api/conversations/${g.id}`, { method: 'PATCH' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotice(data.error ?? '加入失败', 'error');
        return;
      }
      if (data.needApprove) {
        onNotice('已提交加入申请，等待群主审批');
        return;
      }
      // 直接用已知信息更新，避免再发一次请求造成延迟
      onJoined({ ...g, joined: true, memberCount: g.memberCount + 1 });
    } finally {
      joiningRef.current.delete(g.id);
      setJoiningId(null);
    }
  }

  return (
    <Modal
      title="发现群聊"
      subtitle="找到属于你的那片林子"
      size="md"
      icon={<Search className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
    >
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索群聊名称"
          className="ff-field ff-field--lead"
        />
      </div>
      <div className="space-y-2">
        {groups.map((g) => (
          <div key={g.id} className="ff-row">
            <div className="flex-1 min-w-0">
              <div className="ff-row__name flex items-center gap-2">
                <span className="truncate">{g.name}</span>
                {g.requireApprove && <span className="ff-tag ff-tag--amber">需审批</span>}
              </div>
              <div className="ff-row__meta mt-0.5">
                {g.description || '暂无简介'}
                {/* 景天大群是系统大群，人数没有意义，不显示 */}
                {g.id !== 'public-firefly' && ` · ${g.memberCount} 人`}
              </div>
            </div>
            {currentGroups.includes(g.id) ? (
              <span className="ff-tag ff-tag--moss">已加入</span>
            ) : (
              <button
                onClick={() => joinGroup(g)}
                disabled={joiningId === g.id}
                className="ff-btn ff-btn--primary ff-btn--sm"
              >
                {joiningId === g.id ? '加入中…' : '加入'}
              </button>
            )}
          </div>
        ))}
        {groups.length === 0 && <div className="ff-empty">没有找到群聊</div>}
      </div>
    </Modal>
  );
}

// 发起私聊：搜索并选择用户
function FindUserModal({
  onClose,
  onPick,
}: {
  onClose: () => void;
  onPick: (userId: number) => void;
}) {
  type UserItem = { id: number; name: string; avatar?: string | null; isGuest: boolean };
  const [users, setUsers] = useState<UserItem[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/users?q=${encodeURIComponent(query)}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setUsers(Array.isArray(d) ? d : []))
      .catch(() => setUsers([]))
      .finally(() => setLoading(false));
  }, [query]);

  return (
    <Modal
      title="发起私聊"
      subtitle="找个人，悄悄说两句"
      size="md"
      icon={<MessageCircle className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      onClose={onClose}
    >
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索昵称"
          autoFocus
          className="ff-field ff-field--lead"
        />
      </div>
      <div className="space-y-1">
        {loading ? (
          <div className="ff-empty">加载中…</div>
        ) : users.length === 0 ? (
          <div className="ff-empty">{query ? '没有找到相关用户' : '暂无用户'}</div>
        ) : (
          users.map((u) => (
            <button key={u.id} onClick={() => onPick(u.id)} className="ff-row w-full text-left">
              <UserAvatar
                name={u.name}
                avatar={u.avatar}
                fallback="#10B981"
                className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="ff-row__name">{u.name}</div>
                <div className="ff-row__meta">{u.isGuest ? '游客' : '注册用户'}</div>
              </div>
              <MessageCircle className="w-4 h-4 text-moss flex-shrink-0" />
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}

// 黑名单管理：搜索用户拉黑、查看已拉黑用户并解除拉黑
function BlacklistModal({
  onClose,
  onNotice,
}: {
  onClose: () => void;
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  type BlockItem = {
    id: string;
    user: { id: number; name: string; avatar?: string | null; isGuest: boolean };
    createdAt: string;
  };
  type UserItem = { id: number; name: string; avatar?: string | null; isGuest: boolean };
  const [items, setItems] = useState<BlockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [removing, setRemoving] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<UserItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [blocking, setBlocking] = useState<number | null>(null);
  // 拉黑二次确认：使用应用内弹窗，不再调用浏览器原生 confirm
  const [pendingBlock, setPendingBlock] = useState<UserItem | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await fetch('/api/blocks');
      setItems(res.ok ? await res.json() : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  // 有关键词时搜索可拉黑用户（接口已自动排除有拉黑关系的用户）
  useEffect(() => {
    if (!query.trim()) {
      setUsers([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    fetch(`/api/users?q=${encodeURIComponent(query.trim())}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setUsers(Array.isArray(d) ? d : []))
      .catch(() => setUsers([]))
      .finally(() => setSearching(false));
  }, [query]);

  // 点击拉黑：先弹出应用内二次确认，确认后再真正提交
  function requestBlock(u: UserItem) {
    if (blocking) return;
    setPendingBlock(u);
  }

  async function confirmBlock() {
    const u = pendingBlock;
    if (!u || blocking) return;
    setPendingBlock(null);
    setBlocking(u.id);
    try {
      const res = await fetch('/api/blocks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: u.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        onNotice(data.error ?? '拉黑失败，请重试', 'error');
        return;
      }
      onNotice(`已拉黑「${u.name}」`);
      setQuery('');
      await load();
    } finally {
      setBlocking(null);
    }
  }

  async function unblock(targetUserId: number) {
    if (removing) return;
    setRemoving(targetUserId);
    try {
      const res = await fetch('/api/blocks', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId }),
      });
      if (!res.ok) {
        onNotice('解除失败，请重试', 'error');
        return;
      }
      onNotice('已移出黑名单');
      await load();
    } finally {
      setRemoving(null);
    }
  }

  const showSearch = query.trim().length > 0;

  return (
    <>
      <Modal
        title="黑名单"
        subtitle="管理你不想再接触的用户"
        size="md"
        icon={<Ban className="w-[18px] h-[18px]" strokeWidth={1.7} />}
        onClose={onClose}
      >
        <p className="ff-hint mb-3">
          拉黑后你们将互相搜索不到，也无法发送私聊消息，群聊不受影响；解除后恢复正常。
        </p>
        <div className="relative mb-3">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ash" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称进行拉黑"
            autoFocus
            className="ff-field ff-field--lead"
          />
        </div>
        <div className="mb-1.5 text-[11px] font-medium text-ash">
          {showSearch ? '搜索结果' : '已拉黑用户'}
        </div>
        <div className="space-y-1">
          {showSearch ? (
            searching ? (
              <div className="ff-empty">搜索中…</div>
            ) : users.length === 0 ? (
              <div className="ff-empty">没有找到相关用户</div>
            ) : (
              users.map((u) => (
                <div key={u.id} className="ff-row">
                  <UserAvatar
                    name={u.name}
                    avatar={u.avatar}
                    className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="ff-row__name">{u.name}</div>
                    <div className="ff-row__meta">{u.isGuest ? '游客' : '注册用户'}</div>
                  </div>
                  <button
                    onClick={() => requestBlock(u)}
                    disabled={blocking === u.id}
                    className="ff-btn ff-btn--danger ff-btn--sm"
                  >
                    <Ban className="w-3 h-3" />
                    {blocking === u.id ? '拉黑中…' : '拉黑'}
                  </button>
                </div>
              ))
            )
          ) : loading ? (
            <div className="ff-empty">加载中…</div>
          ) : items.length === 0 ? (
            <div className="ff-empty">暂无拉黑用户，可在上方搜索昵称进行拉黑</div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="ff-row">
                <UserAvatar
                  name={item.user.name}
                  avatar={item.user.avatar}
                  className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="ff-row__name">{item.user.name}</div>
                  <div className="ff-row__meta">{item.user.isGuest ? '游客' : '注册用户'}</div>
                </div>
                <button
                  onClick={() => unblock(item.user.id)}
                  disabled={removing === item.user.id}
                  className="ff-btn ff-btn--ghost ff-btn--sm"
                >
                  {removing === item.user.id ? '解除中…' : '解除'}
                </button>
              </div>
            ))
          )}
        </div>
      </Modal>
      {pendingBlock && (
        <ConfirmDialog
          title="拉黑用户"
          subtitle="此操作会立即生效"
          danger
          confirmText="确定拉黑"
          busy={blocking === pendingBlock.id}
          message={
            <>
              确定拉黑 <strong>{pendingBlock.name}</strong> 吗？拉黑后你们将互相搜索不到，也无法再发送任何私聊消息。
            </>
          }
          onConfirm={confirmBlock}
          onClose={() => setPendingBlock(null)}
        />
      )}
    </>
  );
}

// 编辑个人资料（仅注册用户）：头像、昵称、性别、真实姓名、手机号
function ProfileModal({
  user,
  onClose,
  onSaved,
  onNotice,
}: {
  user: CurrentUser;
  onClose: () => void;
  onSaved: (u: Partial<CurrentUser>) => void;
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  const [name, setName] = useState(user.name);
  const [realName, setRealName] = useState(user.realName ?? '');
  const [gender, setGender] = useState(user.gender ?? 'unknown');
  const [phone, setPhone] = useState(user.phone ?? '');
  const [avatar, setAvatar] = useState(user.avatar ?? '');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  // 选择本地图片后先上传，点击保存时再与资料一起提交
  async function handleAvatarFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      onNotice('仅支持 PNG / JPG / GIF / WEBP 图片', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotice('图片不能超过 5MB', 'error');
      return;
    }
    setUploadingAvatar(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const up = await fetch('/api/upload', { method: 'POST', body: form });
      const upData = await up.json().catch(() => null);
      if (!up.ok) {
        onNotice(upData?.error ?? '图片上传失败', 'error');
        return;
      }
      setAvatar(upData.url);
    } finally {
      setUploadingAvatar(false);
    }
  }

  async function handleSubmit() {
    if (!name.trim() || !realName.trim() || !phone.trim()) {
      onNotice('昵称、真实姓名和手机号必填', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, realName, phone, gender, avatar: avatar || null }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        onNotice(data?.error ?? '保存失败', 'error');
        return;
      }
      onSaved({ ...data, avatar: avatar || undefined });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title="编辑个人资料"
      subtitle="让大家更容易认出你"
      size="auto"
      icon={<User className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      footer={
        <>
          <button type="button" onClick={onClose} className="ff-btn ff-btn--quiet">
            取消
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={saving || uploadingAvatar}
            className="ff-btn ff-btn--primary ff-btn--cta"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {saving ? '保存中…' : '保存'}
          </button>
        </>
      }
      onClose={onClose}
    >
      <div className="space-y-4">
        {/* 头像：上传后即时预览，保存时一并提交 */}
        <div className="flex items-center gap-3 pb-1">
          <UserAvatar
            name={name || user.name}
            avatar={avatar || null}
            className="w-16 h-16 rounded-2xl text-lg font-bold shadow-md flex-shrink-0"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                disabled={uploadingAvatar}
                className="ff-btn ff-btn--ghost ff-btn--sm"
              >
                {uploadingAvatar ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
                {uploadingAvatar ? '上传中…' : '更换头像'}
              </button>
              {isImageAvatar(avatar) && (
                <button
                  type="button"
                  onClick={() => setAvatar('')}
                  className="text-xs text-ash hover:text-mist transition"
                >
                  恢复默认
                </button>
              )}
            </div>
            <p className="ff-hint mt-1.5">PNG / JPG / GIF / WEBP，不超过 5MB</p>
          </div>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            className="hidden"
            onChange={handleAvatarFile}
          />
        </div>

        <div>
          <label className="ff-label">昵称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            className="ff-field"
          />
        </div>
        <div>
          <label className="ff-label">性别</label>
          <div className="ff-seg ff-seg--full">
            {[
              { value: 'male', label: '男' },
              { value: 'female', label: '女' },
              { value: 'unknown', label: '未知' },
            ].map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setGender(item.value)}
                data-active={gender === item.value}
                className="ff-seg__item"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="ff-label">真实姓名</label>
          <input
            value={realName}
            onChange={(e) => setRealName(e.target.value)}
            placeholder="用于找回密码"
            className="ff-field"
          />
        </div>
        <div>
          <label className="ff-label">手机号</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="登录与找回密码"
            className="ff-field"
          />
        </div>
      </div>
    </Modal>
  );
}

/* ========= 问题反馈 / 举报弹窗 ========= */

function FeedbackModal({
  onClose,
  onNotice,
}: {
  onClose: () => void;
  onNotice: (text: string, type?: 'info' | 'error') => void;
}) {
  const [tab, setTab] = useState<'submit' | 'records'>('submit');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const fbFileInputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [loadingItems, setLoadingItems] = useState(false);
  const loadingRef = useRef(false);

  async function loadRecords() {
    if (loadingRef.current) return;
    loadingRef.current = true;
    setLoadingItems(true);
    try {
      const res = await fetch('/api/feedback');
      const data = await res.json().catch(() => ({}));
      if (res.ok) setItems(data.items ?? []);
      else setItems((prev) => prev ?? []);
    } catch {
      setItems((prev) => prev ?? []);
    } finally {
      loadingRef.current = false;
      setLoadingItems(false);
    }
  }

  // 弹窗打开即后台预取：等用户切到「我的记录」时数据通常已就位，不再现场等接口
  useEffect(() => {
    void loadRecords();
  }, []);

  function switchTab(next: 'submit' | 'records') {
    setTab(next);
    // 预取失败（items 仍为 null）时补一次，已有结果（含空数组）直接用缓存
    if (next === 'records' && items === null && !loadingRef.current) void loadRecords();
  }

  async function handleUpload(file: File) {
    if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) {
      onNotice('仅支持 PNG / JPG / GIF / WEBP 图片', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      onNotice('图片不能超过 5MB', 'error');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await fetch('/api/feedback/upload', { method: 'POST', body: form });
      const data = await res.json().catch(() => ({}));
      if (res.ok) setImageUrl(data.url);
      else onNotice(data.error ?? '图片上传失败', 'error');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmit() {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'feedback', title, content, imageUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        onNotice('已提交，我们会尽快处理');
        setTitle('');
        setContent('');
        setImageUrl('');
        setItems(null);
        setTab('records');
        loadRecords();
      } else {
        onNotice(data.error ?? '提交失败', 'error');
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title="反馈与举报"
      subtitle="你的每一条声音，我们都会认真看"
      size="lg"
      icon={<LifeBuoy className="w-[18px] h-[18px]" strokeWidth={1.7} />}
      footer={
        tab === 'submit' ? (
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="ff-btn ff-btn--quiet"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleSubmit}
              disabled={title.trim().length < 2 || content.trim().length < 5 || submitting || uploading}
              className="ff-btn ff-btn--primary ff-btn--cta"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {submitting ? '提交中…' : '提交'}
            </button>
          </>
        ) : undefined
      }
      onClose={onClose}
    >
      <div className="flex flex-col h-full">
        {/* 提交 / 记录 切换：固定在顶部，切换不引起布局跳动 */}
        <div className="ff-seg mb-4">
          <button
            onClick={() => switchTab('submit')}
            data-active={tab === 'submit'}
            className="ff-seg__item"
          >
            提交
          </button>
          <button
            onClick={() => switchTab('records')}
            data-active={tab === 'records'}
            className="ff-seg__item"
          >
            我的记录
          </button>
        </div>

        {tab === 'submit' ? (
          <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto pr-1">
            <div>
              <label className="ff-label">标题</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={50}
                placeholder="一句话描述问题或要举报的内容"
                className="ff-field"
              />
            </div>
            <div className="flex flex-col flex-1 min-h-0">
              <label className="ff-label">详细描述</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={2000}
                rows={4}
                placeholder="详细描述问题或要举报的情况，可附截图说明（5~2000 字）"
                className="ff-field flex-1 min-h-[96px]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="ff-label !mb-0">图片附件（可选）</label>
                <button
                  onClick={() => fbFileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 text-xs text-flame hover:text-flame-soft disabled:opacity-50 transition"
                >
                  {uploading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <ImagePlus className="w-3 h-3" />
                  )}
                  {uploading ? '上传中…' : '添加图片'}
                </button>
              </div>
              <input
                ref={fbFileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleUpload(file);
                  e.target.value = '';
                }}
              />
              {imageUrl ? (
                <div className="relative inline-block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={imageUrl}
                    alt="附件"
                    className="w-24 h-24 object-cover rounded-xl border border-hair-strong"
                  />
                  <button
                    onClick={() => setImageUrl('')}
                    data-tip="移除图片"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-night-deep text-mist text-xs flex items-center justify-center hover:bg-ember transition"
                  >
                    <X className="w-3 h-3" strokeWidth={2} />
                  </button>
                </div>
              ) : (
                <p className="ff-hint">截图/照片有助于我们更快定位问题</p>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-3 flex-1 min-h-0 overflow-y-auto pr-1">
            {loadingItems && !items ? (
              // 骨架屏：结构先到位，避免空白 + 转圈再突然换内容
              <div className="space-y-3">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="p-3 rounded-xl border border-hair bg-panel-2">
                    <div className="flex items-center gap-2 mb-2.5">
                      <span className="ff-skeleton h-4 w-11 flex-shrink-0" />
                      <span className="ff-skeleton h-3.5 w-[45%]" />
                    </div>
                    <span className="ff-skeleton block h-3 w-full mb-2" />
                    <span className="ff-skeleton block h-3 w-4/5" />
                  </div>
                ))}
              </div>
            ) : items && items.length > 0 ? (
              items.map((item) => (
                <div key={item.id} className="p-3 rounded-xl border border-hair bg-panel-2">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`ff-tag ${item.type === 'report' ? 'ff-tag--danger' : 'ff-tag--muted'}`}>
                      {item.type === 'report' ? '举报' : '反馈'}
                    </span>
                    <span className="ff-row__name flex-1 min-w-0">{item.title}</span>
                    <span className={`ff-tag ${item.status === 'replied' ? 'ff-tag--moss' : 'ff-tag--amber'} flex-shrink-0`}>
                      {item.status === 'replied' ? '已回复' : '待回复'}
                    </span>
                  </div>
                  <p className="text-xs text-mist-2 break-words whitespace-pre-wrap line-clamp-3">
                    {item.content}
                  </p>
                  {item.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt="附件"
                      className="mt-2 w-16 h-16 object-cover rounded-lg border border-hair-strong"
                    />
                  )}
                  {item.status === 'replied' && item.reply && (
                    <div className="mt-2 p-2.5 rounded-lg bg-panel border border-hair">
                      <div className="text-[10px] text-moss font-medium mb-1">官方回复</div>
                      <p className="text-xs text-mist-2 break-words whitespace-pre-wrap">
                        {item.reply}
                      </p>
                    </div>
                  )}
                  <div className="ff-row__meta mt-1.5">
                    {new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false })}
                  </div>
                </div>
              ))
            ) : (
              <div className="ff-empty">
                <div className="text-mist-2 mb-1.5">暂无记录</div>
                <div className="text-[11px] leading-relaxed">
                  你提交的反馈与举报会显示在这里，处理后会标注回复
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

// 自定义确认弹窗：替代浏览器原生 confirm，风格与其它弹窗一致
function ConfirmDialog({
  title = '请确认',
  subtitle,
  message,
  confirmText = '确定',
  danger = false,
  busy = false,
  onConfirm,
  onClose,
}: {
  title?: string;
  subtitle?: string;
  message: React.ReactNode;
  confirmText?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      title={title}
      subtitle={subtitle}
      size="xs"
      onClose={busy ? () => {} : onClose}
      icon={danger ? <Ban className="w-[18px] h-[18px]" strokeWidth={1.7} /> : undefined}
    >
      <p className="ff-confirm-text">{message}</p>
      <div className="ff-confirm-actions">
        <button type="button" className="ff-btn ff-btn--ghost" onClick={onClose} disabled={busy}>
          取消
        </button>
        <button
          type="button"
          className={`ff-btn ${danger ? 'ff-btn--danger' : 'ff-btn--primary'}`}
          onClick={onConfirm}
          disabled={busy}
        >
          {busy ? '处理中…' : confirmText}
        </button>
      </div>
    </Modal>
  );
}
