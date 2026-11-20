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
  Settings,
  Megaphone,
  Bot,
  X,
  MoonStar,
  Sparkles,
} from 'lucide-react';
import UserAvatar, { isImageAvatar } from '@/components/UserAvatar';
import ThemeToggle from '@/components/ThemeToggle';
import type { MessageWithSender } from './types';
import { getTitle } from '@/lib/title-ladder';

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
};

// WebSocket 下发的事件与发送回执
type SocketEvent = {
  type?: string;
  conversationId?: string;
  requestId?: string;
  ok?: boolean;
  status?: number;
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

type MentionMember = { id: number; name: string; avatar?: string | null; isBot?: boolean };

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
function renderMentionContent(text: string, mine: boolean): React.ReactNode[] {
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
        key={start}
        className={`font-medium ${mine ? 'text-blue-700' : 'text-sky-600'}`}
      >
        {match[2]}
      </span>,
    );
    last = start + match[2].length;
  }

  if (last < text.length) nodes.push(text.slice(last));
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
      title={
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
      title="AI 机器人"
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
  const [notice, setNotice] = useState<{ text: string; type: 'info' | 'error' } | null>(null);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const messagesContentRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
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
  // 已发出、等待服务端回执的消息：requestId -> 回调
  const wsPendingRef = useRef(new Map<string, (ack: SocketEvent) => void>());
  const scrollTimerRef = useRef<number | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  // 上翻较远时显示“回到最新消息”按钮
  const [showJumpLatest, setShowJumpLatest] = useState(false);
  // 群公告弹窗：查看 + 群主/管理员编辑
  const [showAnnouncement, setShowAnnouncement] = useState(false);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [savingAnnouncement, setSavingAnnouncement] = useState(false);
  // 已读公告：convId -> 已查看的公告发布时间，用于控制未读红点
  const [seenAnnouncements, setSeenAnnouncements] = useState<Record<string, string>>({});
  const textareaRef = useRef<HTMLTextAreaElement>(null);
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
  async function banSender(msg: MessageWithSender) {
    if (!window.confirm(`确定永久封禁「${msg.sender.name}」？封禁后该用户将无法登录和使用聊天。`)) {
      return;
    }
    const res = await fetch(`/api/users/${msg.sender.id}/ban`, { method: 'POST' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showNotice(data.error ?? '封禁失败', 'error');
      return;
    }
    showNotice(`已封禁「${msg.sender.name}」`);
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
      const workRes = await fetch('/api/work-status');
      if (workRes.ok) {
        const ws = await workRes.json();
        setDisabled(!ws.isWorking);
        setDisabledText(ws.text);
        setNextChangeAt(ws.nextChangeAt ?? null);
        if (ws.workStart) setWorkStart(ws.workStart);
        if (ws.workEnd) setWorkEnd(ws.workEnd);
      }

      // 获取用户
      const userRes = await fetch('/api/auth/me');
      if (userRes.ok) {
        const u = await userRes.json();
        setUser(u);
      }

      // 获取会话列表
      const convRes = await fetch('/api/conversations');
      if (convRes.ok) {
        const data = await convRes.json();
        setConversations(data);
        // 默认进入萤火虫大群，避免落在未加入的群上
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
    fetch('/api/work-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((ws) => {
        if (!ws) return;
        setDisabled(!ws.isWorking);
        setDisabledText(ws.text);
        setNextChangeAt(ws.nextChangeAt ?? null);
      })
      .catch(() => {});
  }, [nowMs, nextChangeAt]);

  // 待审批的入群申请：首次加载由 SSE 推送后续变更
  useEffect(() => {
    void loadPendingRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        setMessages(data);
        setHasMore(data.length >= MESSAGE_PAGE_SIZE);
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

  // 是否有权发布该群公告：仅群主 / 管理员，萤火虫大群只能后台发布
  function canPublishAnnouncement(conv: ConversationItem | null) {
    if (!conv || conv.type !== 'group' || conv.id === 'public-firefly' || conv.banned) {
      return false;
    }
    return conv.myRole === 'owner' || conv.myRole === 'admin';
  }

  function openAnnouncement() {
    setAnnouncementDraft(activeConv?.announcement?.content ?? '');
    setShowAnnouncement(true);
    // 点开即视为已读：记录当前公告的发布时间，红点消失；新公告发布后时间变化会再次出现
    const at = activeConv?.announcement?.createdAt;
    if (activeConv && at) {
      setSeenAnnouncements((prev) => {
        const next = { ...prev, [activeConv.id]: at };
        try {
          localStorage.setItem('firefly_seen_announcements', JSON.stringify(next));
        } catch {
          // localStorage 不可用时仅本次会话内生效
        }
        return next;
      });
    }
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

  // 切换会话时回到最新消息位置
  useEffect(() => {
    isAtBottomRef.current = true;
    setShowJumpLatest(false);
    setShowAnnouncement(false);
  }, [activeConv?.id]);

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
    let opened = false;
    let retryDelay = 1000;
    let retryTimer: number | null = null;
    let conversationTimer: number | null = null;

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

      ws.onopen = () => {
        retryDelay = 1000;
        if (opened) resync();
        opened = true;
      };

      ws.onmessage = (e) => {
        let event: SocketEvent | null = null;
        try {
          event = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!event) return;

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

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        // 连接断开时，正在等待回执的消息立即失败，不必等超时
        for (const [requestId, waiter] of wsPendingRef.current) {
          wsPendingRef.current.delete(requestId);
          waiter({ ok: false, error: '连接已断开，请重试' });
        }
        if (stopped) return;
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
      let sent: SocketEvent['data'] = null;

      if (socketAck) {
        ok = !!socketAck.ok;
        sent = socketAck.data ?? (socketAck.error ? { error: socketAck.error } : null);
      } else {
        const res = await fetch(`/api/conversations/${convId}/messages`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        ok = res.ok;
        sent = await res.json().catch(() => null);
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
          memberAvatars: [{ id: -1, name: '神秘萤火虫', avatar: null }],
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
    // 标记已读
    if (c.joined !== false) {
      fetch(`/api/conversations/${c.id}/read`, { method: 'POST' }).catch(() => {});
      setConversations((prev) =>
        prev.map((x) => (x.id === c.id ? { ...x, unreadCount: 0 } : x)),
      );
    }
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
  async function endSpeedChat() {
    if (!activeConv?.anonymous) return;
    if (!window.confirm('结束速聊后，会话和聊天记录都会被销毁，且双方都无法找回，确定结束吗？')) {
      return;
    }
    const convId = activeConv.id;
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
        点亮萤火中…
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

  return (
    <div className="night-ui night-shell h-dvh flex relative">
      {/* 下班禁用遮罩 */}
      {disabled && (
        <div className="absolute inset-0 z-50 disabled-overlay flex flex-col items-center justify-center text-mist">
          <MoonStar className="w-14 h-14 mb-5 text-flame moon-glow" strokeWidth={1.4} />
          <div className="text-3xl font-medium mb-2 tracking-wide">萤火虫已归林</div>
          <div className="text-mist-2 mb-6">{disabledText}</div>
          <div className="text-ash text-sm max-w-md text-center leading-relaxed">
            工具仅限上班时间（8:30-17:30）可用<br />
            现在是下班时间，请好好陪陪家人~
          </div>
        </div>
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
        style={{ '--sw': `${sidebarWidth}px` } as React.CSSProperties}
        className={`${
          sidebarOpen ? 'w-full md:w-[var(--sw)]' : 'w-0'
        } fixed md:relative inset-y-0 left-0 z-30 md:z-auto ${
          resizing ? '' : 'transition-[width] duration-300 ease-out'
        } bg-white border-r border-gray-100 flex flex-col overflow-hidden flex-shrink-0`}
        onMouseEnter={() => setEdgeHover(true)}
        onMouseLeave={() => setEdgeHover(false)}
      >
        {/* 用户头部：头像 + 昵称 + 设置 */}
        <div className="relative px-4 pt-3.5 pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5 pr-7">
            <div className="relative flex-shrink-0">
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
                title={disabled ? disabledText : `上班时间中 · 下班 ${workEnd}`}
              />
            </div>
            <div className="flex-1 min-w-0">
              <span className="block font-semibold text-gray-900 truncate">{user.name}</span>
            </div>
          </div>

          {/* 设置入口：右下角（仅登录用户） */}
          {!user.isGuest && (
            <div className="absolute right-3 bottom-3">
              <div className="relative flex-shrink-0">
                <button
                  onClick={() => setShowSettingsMenu((v) => !v)}
                  title="设置"
                  className={`w-7 h-7 rounded-lg flex items-center justify-center transition ${
                    showSettingsMenu
                      ? 'bg-amber-50 text-amber-600'
                      : 'text-gray-400 hover:text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" />
                </button>
                {showSettingsMenu && (
                  <>
                    {/* 点击空白处关闭菜单 */}
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setShowSettingsMenu(false)}
                    />
                    <div
                      className="pop-in absolute right-0 top-9 z-40 w-36 py-1.5 rounded-xl bg-white border border-gray-100 shadow-lg"
                      style={{ '--pop-origin': 'top right' } as React.CSSProperties}
                    >
                      {/* 内置管理员账号资料由系统维护，不提供资料编辑入口 */}
                      {user.phone !== '8888' && (
                        <button
                          onClick={() => {
                            setShowSettingsMenu(false);
                            setShowProfileModal(true);
                          }}
                          className="w-full px-3 py-2 flex items-center gap-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition"
                        >
                          <Pencil className="w-3.5 h-3.5 text-gray-400" />
                          编辑资料
                        </button>
                      )}
                      <a
                        href="/change-password"
                        onClick={() => setShowSettingsMenu(false)}
                        className="w-full px-3 py-2 flex items-center gap-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition"
                      >
                        <KeyRound className="w-3.5 h-3.5 text-gray-400" />
                        修改密码
                      </a>
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        onClick={() => {
                          setShowSettingsMenu(false);
                          setShowBlacklistModal(true);
                        }}
                        className="w-full px-3 py-2 flex items-center gap-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition"
                      >
                        <Ban className="w-3.5 h-3.5 text-gray-400" />
                        黑名单
                      </button>
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        onClick={() => {
                          setShowSettingsMenu(false);
                          setFeedbackModal('feedback');
                        }}
                        className="w-full px-3 py-2 flex items-center gap-2 text-sm text-gray-700 hover:bg-gray-50 hover:text-gray-900 transition"
                      >
                        <LifeBuoy className="w-3.5 h-3.5 text-gray-400" />
                        反馈与举报
                      </button>
                      <div className="my-1 border-t border-gray-100" />
                      <button
                        onClick={() => {
                          setShowSettingsMenu(false);
                          handleLogout();
                        }}
                        className="w-full px-3 py-2 flex items-center gap-2 text-sm text-rose-600 hover:bg-rose-50 transition"
                      >
                        <LogOut className="w-3.5 h-3.5" />
                        退出登录
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 第二行：游客身份胶囊按钮，占满整行不再挤压换行 */}
          {user.isGuest && (
            <div className="flex items-center gap-2 mt-2.5">
              <span className="text-[10px] px-2 py-0.5 bg-amber-50 text-amber-600 border border-amber-200/70 rounded-full font-medium whitespace-nowrap">
                游客
              </span>
              <button
                onClick={changeIdentity}
                title="随机换一个新的游客身份"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 text-[11px] font-medium whitespace-nowrap hover:bg-gray-200 hover:text-gray-800 transition"
              >
                <RefreshCw className="w-3 h-3" />
                换身份
              </button>
              <a
                href="/login"
                className="inline-flex items-center px-3 py-1 rounded-full bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 text-[11px] font-semibold whitespace-nowrap shadow-sm hover:shadow hover:from-amber-300 hover:to-yellow-300 transition"
              >
                登录
              </a>
            </div>
          )}
        </div>

        {/* 会话列表 */}
        <div className="flex-1 overflow-y-auto hover-scroll px-3 pb-3 pt-3">
          {conversations.map((c) => (
            <div
              key={c.id}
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
                  alt="萤火虫"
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
                  title="匿名速聊，身份保密"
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
              <div className="flex-1 min-w-0 max-md:pr-14">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-medium text-sm truncate flex items-center gap-1 min-w-0">
                    <span className="truncate">{c.name}</span>
                    {c.type === 'group' && c.joined !== false && (c.todaySpeakers ?? 0) > 0 && (
                      <span className="flex-shrink-0 text-[10px] px-1 py-0.5 rounded bg-emerald-50 text-emerald-600 whitespace-nowrap">
                        {c.todaySpeakers} 人发言
                      </span>
                    )}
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
                  <div className="text-[11px] text-gray-400 truncate flex-1 min-w-0">
                    {c.joined === false ? (
                      <span className="flex items-center gap-1">
                        <Users className="w-2.5 h-2.5" />
                        {c.memberCount} 人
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

              {/* hover 操作：置顶 / 删除（未加入的公开群不显示，需先加入） */}
              {c.joined !== false && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2 md:top-2 md:translate-y-0 flex items-center gap-1 md:gap-0.5 opacity-100 md:opacity-0 md:pointer-events-none md:group-hover/conv:opacity-100 md:group-hover/conv:pointer-events-auto transition">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePin(c);
                    }}
                    title={c.pinned ? '取消置顶' : '置顶会话'}
                    className={`w-6 h-6 md:w-5 md:h-5 rounded flex items-center justify-center bg-white/90 transition ${
                      c.pinned ? 'text-amber-500' : 'text-gray-400'
                    } hover:text-amber-600 hover:bg-amber-50`}
                  >
                    <Pin className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(c);
                    }}
                    title="删除会话"
                    className="w-6 h-6 md:w-5 md:h-5 rounded flex items-center justify-center bg-white/90 text-gray-400 hover:text-red-500 hover:bg-red-50 transition"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>

        {/* 底部工具按钮：仅图标，hover 显示文字提示 */}
        <div className="border-t border-gray-100 p-3 grid grid-cols-4 gap-1.5">
          <div className="relative group/btn">
            <button
              onClick={() => setShowCreateModal(true)}
              className={`w-full h-9 flex items-center justify-center gap-1.5 rounded-xl transition text-xs font-medium ${
                user.isGuest
                  ? 'text-gray-400 cursor-not-allowed'
                  : 'text-amber-600 hover:bg-gray-100'
              } disabled:opacity-50`}
              disabled={disabled || user.isGuest}
            >
              <MessageSquarePlus className="w-4 h-4" />
              <span className="md:hidden">新建群</span>
            </button>
            <span className="hidden md:block pointer-events-none absolute -top-8 left-0 px-2 py-1 rounded-md bg-gray-900/90 text-white text-[11px] whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition">
              {user.isGuest ? '登录后才可使用' : '新建群'}
            </span>
          </div>
          <div className="relative group/btn">
            <button
              onClick={() => setShowGroupsModal(true)}
              className="w-full h-9 flex items-center justify-center gap-1.5 rounded-xl text-indigo-600 hover:bg-gray-100 transition text-xs font-medium"
              disabled={disabled}
            >
              <Users className="w-4 h-4" />
              <span className="md:hidden">发现群</span>
            </button>
            <span className="hidden md:block pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md bg-gray-900/90 text-white text-[11px] whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition">
              发现群
            </span>
          </div>
          <div className="relative group/btn">
            <button
              onClick={() => setShowFindUserModal(true)}
              className="w-full h-9 flex items-center justify-center gap-1.5 rounded-xl text-emerald-600 hover:bg-gray-100 transition text-xs font-medium"
              disabled={disabled}
            >
              <MessageCircle className="w-4 h-4" />
              <span className="md:hidden">私聊</span>
            </button>
            <span className="hidden md:block pointer-events-none absolute -top-8 left-1/2 -translate-x-1/2 px-2 py-1 rounded-md bg-gray-900/90 text-white text-[11px] whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition">
              私聊
            </span>
          </div>
          <div className="relative group/btn">
            <button
              onClick={startSpeedChat}
              title="随机匿名速聊"
              className={`w-full h-9 flex items-center justify-center gap-1.5 rounded-xl transition text-xs font-medium ${
                user.isGuest
                  ? 'text-gray-400 cursor-not-allowed'
                  : 'text-violet-600 hover:bg-gray-100'
              } disabled:opacity-50`}
              disabled={disabled || user.isGuest || matching}
            >
              {matching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span className="md:hidden">{matching ? '匹配中' : '速聊'}</span>
            </button>
            <span className="hidden md:block pointer-events-none absolute -top-8 right-0 px-2 py-1 rounded-md bg-gray-900/90 text-white text-[11px] whitespace-nowrap opacity-0 group-hover/btn:opacity-100 transition">
              {user.isGuest ? '注册后才可使用' : '随机匿名速聊'}
            </span>
          </div>
        </div>

        {/* 右侧拖拽调整宽度：hover 时只显示 1px 边界线 */}
        <div
          onMouseDown={startSidebarResize}
          title="拖动调整侧栏宽度"
          className="hidden md:block absolute right-0 inset-y-0 w-1.5 cursor-col-resize z-20 group/resize"
        >
          <div className="absolute right-0 inset-y-0 w-px bg-amber-400 opacity-0 group-hover/resize:opacity-100 transition-opacity" />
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
        title={sidebarOpen ? '收起侧边栏' : '展开侧边栏'}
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
        {/* 顶部 */}
        <header className="h-14 md:h-16 bg-white border-b border-gray-100 px-3 md:px-6 flex items-center justify-between gap-2 flex-shrink-0">
          <div className="flex items-center gap-2 md:gap-3 min-w-0 flex-1">
            {/* 移动端：返回会话列表 */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden flex-shrink-0 w-8 h-8 -ml-1 flex items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100 transition"
              title="会话列表"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            {activeConv.id === 'public-firefly' ? (
              // 萤火虫大群固定使用萤火虫图标
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src="/icon.svg"
                alt="萤火虫"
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
                title="匿名速聊，身份保密"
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
                  title={`今日 ${activeConv.todaySpeakers ?? 0} 人发言`}
                  className="flex-shrink-0 text-[10px] text-gray-400 whitespace-nowrap cursor-default"
                >
                  {activeConv.todaySpeakers ?? 0}人
                </span>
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
                title="结束匿名速聊并销毁会话"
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
                  title={activeConv.announcement ? '查看群公告' : '发布群公告'}
                  className="relative flex items-center gap-1.5 px-2 md:px-3 py-1.5 rounded-full bg-orange-50 text-orange-600 text-xs font-medium hover:bg-orange-100 transition"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">
                    {activeConv.announcement ? '群公告' : '发公告'}
                  </span>
                  {activeConv.announcement?.createdAt &&
                    (!seenAnnouncements[activeConv.id] ||
                      new Date(seenAnnouncements[activeConv.id]).getTime() !==
                        new Date(activeConv.announcement.createdAt).getTime()) && (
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
                  title={`上班时间 ${workStart} · 下班时间 ${workEnd}`}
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
                    <span className="hidden md:inline">归林倒计时 </span>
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
                alt="萤火虫"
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
                    <div className="relative w-9 h-9 flex-shrink-0" title={user.name}>
                      <div className="w-full h-full rounded-md overflow-hidden">
                        <UserAvatar
                          name={user.name}
                          avatar={user.avatar}
                          fallback="#F8B500"
                          className="w-full h-full text-xs font-bold"
                        />
                      </div>
                      {user.isGuest && (
                        <span
                          className="guest-badge"
                          title="游客身份"
                        >
                          游
                        </span>
                      )}
                    </div>
                  ) : msg.sender.isBot ? (
                    <button
                      onClick={(e) => handleAvatarClick(e, msg.sender)}
                      disabled={disabled}
                      title="单击 @ TA"
                      className="w-9 h-9 rounded-md overflow-hidden flex-shrink-0 hover:opacity-80 transition"
                    >
                      <BotAvatar size={36} />
                    </button>
                  ) : isAnonymousPartner(activeConv) ? (
                    // 匿名速聊：对方消息不展示真实头像，也不可点击
                    <div
                      className="w-9 h-9 rounded-md bg-gradient-to-br from-indigo-900 to-slate-800 ring-1 ring-violet-300/40 flex items-center justify-center flex-shrink-0"
                      title="匿名速聊，身份保密"
                    >
                      <Sparkles className="w-4 h-4 text-violet-200" />
                    </div>
                  ) : (
                    <div className="relative w-9 h-9 flex-shrink-0">
                      <button
                        onClick={(e) => handleAvatarClick(e, msg.sender)}
                        disabled={disabled}
                        title={
                          activeConv?.type === 'group'
                            ? '单击 @ TA，双击私聊'
                            : '和 TA 私聊'
                        }
                        className="w-full h-full rounded-md overflow-hidden hover:opacity-80 transition"
                      >
                        <UserAvatar
                          name={msg.sender.name}
                          avatar={msg.sender.avatar}
                          className="w-full h-full text-xs font-bold"
                        />
                      </button>
                      {msg.sender.isGuest && (
                        <span
                          className="guest-badge"
                          title="游客身份"
                        >
                          游
                        </span>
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
                        {msg.sender.isBot && (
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
                          onClick={() => window.open(msg.imageUrl!, '_blank')}
                          className="rounded-lg overflow-hidden border border-gray-100 bg-gray-100 cursor-zoom-in transition hover:opacity-95"
                          title="查看大图"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={msg.imageUrl}
                            alt="图片消息"
                            loading="lazy"
                            decoding="async"
                            className="block max-w-[200px] md:max-w-[240px] max-h-[240px] object-contain"
                          />
                        </div>
                      )}
                      {msg.content && msg.content !== '[图片]' && (
                        <div
                          className={`msg-bubble transition min-w-0 ${
                            isMine
                              ? 'bg-firefly text-gray-900 rounded-br-sm cursor-pointer'
                              : msg.sender.isBot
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
                          title="封禁该用户"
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
                          title={user.isSuperAdmin ? '撤回消息' : '撤回（2 分钟内有效）'}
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
                          title="复制消息"
                          className="flex-shrink-0 p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                      )}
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
              title="回到最新消息"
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
            <div className="mb-2 flex items-center gap-2 rounded-lg border-l-[3px] border-amber-400 bg-gray-50 px-3 py-2">
              <div className="min-w-0 flex-1 text-xs">
                <div className="font-medium text-amber-600">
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
                  title="移除图片"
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
                          title={emoji}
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
                      {m.isBot ? (
                        <BotAvatar size={24} />
                      ) : (
                        <UserAvatar
                          name={m.name}
                          avatar={m.avatar}
                          fallback="#F8B500"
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
                onKeyDown={(e) => {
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
                  title={uploading ? '图片上传中…' : '发送图片'}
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
                  title="表情"
                >
                  <Smile className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={insertAtSign}
                  disabled={disabled || activeConv.banned}
                  className="w-7 h-7 md:w-8 md:h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-amber-500 hover:bg-amber-50 disabled:opacity-30 transition"
                  title="提及群成员"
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
                  className="press w-8 h-8 flex items-center justify-center rounded-lg bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 shadow-sm hover:shadow-md hover:shadow-amber-400/30 disabled:opacity-30 disabled:shadow-none transition"
                  title="发送"
                >
                  <Send className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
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
        <Modal title="入群申请" onClose={() => setShowPendingModal(false)}>
          {pending.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-400">暂无待审批的申请</p>
          ) : (
            <div className="space-y-3">
              {pending.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-gray-50"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar
                      name={p.joiner.name}
                      avatar={p.joiner.avatar}
                      fallback="#F8B500"
                      className="w-8 h-8 rounded-full text-xs flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-gray-800 truncate">
                        {p.joiner.name}
                      </div>
                      <div className="text-xs text-gray-400 truncate">
                        申请加入「{p.conversationName}」
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 flex-shrink-0">
                    <button
                      onClick={() => handleProcess(p.id, 'reject')}
                      className="px-3 py-1.5 text-xs rounded-lg text-gray-600 bg-white border border-gray-200 hover:bg-gray-50"
                    >
                      拒绝
                    </button>
                    <button
                      onClick={() => handleProcess(p.id, 'approve')}
                      className="px-3 py-1.5 text-xs rounded-lg text-white bg-emerald-500 hover:bg-emerald-600"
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
        <Modal title="群公告" onClose={() => setShowAnnouncement(false)}>
          {activeConv.announcement ? (
            <div>
              <div className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                {activeConv.announcement.content}
              </div>
              <div className="mt-3 text-xs text-gray-400">
                {activeConv.announcement.by ?? '管理员'}
                {activeConv.announcement.createdAt
                  ? ` · ${new Date(activeConv.announcement.createdAt).toLocaleString('zh-CN', { hour12: false })}`
                  : ''}
              </div>
            </div>
          ) : (
            <p className="py-6 text-center text-sm text-gray-400">本群暂无公告</p>
          )}

          {canPublishAnnouncement(activeConv) && (
            <div className="mt-4 pt-4 border-t border-gray-100">
              <textarea
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                rows={4}
                maxLength={500}
                placeholder="输入公告内容，发布后全群可见"
                className="w-full px-3 py-2 text-sm rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-orange-200 resize-none"
              />
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="text-[11px] text-gray-400">
                  {announcementDraft.length}/500 · 再次发布将覆盖原公告
                </span>
                <button
                  onClick={saveAnnouncement}
                  disabled={savingAnnouncement || !announcementDraft.trim()}
                  className="px-4 py-1.5 text-xs font-medium rounded-lg text-white bg-orange-500 hover:bg-orange-600 disabled:opacity-50 transition"
                >
                  {savingAnnouncement ? '发布中…' : '发布公告'}
                </button>
              </div>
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
    <Modal title="新建群聊" onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">群名称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="给你的群起个名字"
            className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">简介（可选）</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="简单描述一下这个群是干嘛的"
            rows={2}
            className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none resize-none"
          />
        </div>

        <div className="space-y-2 pt-2">
          <label className="flex items-center justify-between">
            <span className="text-sm text-gray-700">公开群（任何人可发现）</span>
            <button
              onClick={() => setIsPublic(!isPublic)}
              className={`w-11 h-6 rounded-full transition ${isPublic ? 'bg-amber-400' : 'bg-gray-200'} relative`}
            >
              <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition ${isPublic ? 'left-5' : 'left-0.5'}`} />
            </button>
          </label>
          {isPublic && (
            <label className="flex items-center justify-between">
              <span className="text-sm text-gray-700">加入需要审批</span>
              <button
                onClick={() => setRequireApprove(!requireApprove)}
                className={`w-11 h-6 rounded-full transition ${requireApprove ? 'bg-amber-400' : 'bg-gray-200'} relative`}
              >
                <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition ${requireApprove ? 'left-5' : 'left-0.5'}`} />
              </button>
            </label>
          )}
        </div>

        <div className="flex gap-2 pt-4">
          <button
            onClick={onClose}
            disabled={submitting}
            className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50"
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={name.trim().length < 2 || submitting}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold disabled:opacity-50"
          >
            {submitting ? '创建中…' : '创建'}
          </button>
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
    <Modal title="发现群聊" onClose={onClose}>
      <div className="mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索群聊名称"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none"
          />
        </div>
      </div>
      <div className="space-y-2 max-h-80 overflow-y-auto">
        {groups.map((g) => (
          <div
            key={g.id}
            className="p-3 rounded-xl border border-gray-100 hover:border-amber-200 hover:bg-amber-50/30 transition"
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-medium text-gray-900 flex items-center gap-2">
                  {g.name}
                  {g.requireApprove && (
                    <span className="text-[10px] px-1.5 py-0.5 bg-amber-100 text-amber-700 rounded">
                      需审批
                    </span>
                  )}
                </div>
                <div className="text-xs text-gray-500">
                  {g.description || '暂无简介'} · {g.memberCount} 人
                </div>
              </div>
              {currentGroups.includes(g.id) ? (
                <span className="text-xs text-emerald-600">已加入</span>
              ) : (
                <button
                  onClick={() => joinGroup(g)}
                  disabled={joiningId === g.id}
                  className="px-3 py-1.5 text-xs rounded-lg bg-amber-400 text-indigo-950 font-medium hover:bg-amber-500 disabled:opacity-50"
                >
                  {joiningId === g.id ? '加入中…' : '加入'}
                </button>
              )}
            </div>
          </div>
        ))}
        {groups.length === 0 && (
          <div className="text-center py-8 text-gray-400 text-sm">
            没有找到群聊
          </div>
        )}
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
    <Modal title="发起私聊" onClose={onClose}>
      <div className="mb-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称"
            autoFocus
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100 outline-none"
          />
        </div>
      </div>
      <div className="space-y-1 max-h-80 overflow-y-auto">
        {loading ? (
          <div className="text-center py-8 text-gray-400 text-sm">加载中…</div>
        ) : users.length === 0 ? (
          <div className="text-center py-8 text-gray-400 text-sm">
            {query ? '没有找到相关用户' : '暂无用户'}
          </div>
        ) : (
          users.map((u) => (
            <button
              key={u.id}
              onClick={() => onPick(u.id)}
              className="w-full flex items-center gap-3 p-2.5 rounded-xl hover:bg-emerald-50 transition text-left"
            >
              <UserAvatar
                name={u.name}
                avatar={u.avatar}
                fallback="#10B981"
                className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
              />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-900 truncate">
                  {u.name}
                </div>
                <div className="text-[11px] text-gray-400">
                  {u.isGuest ? '游客' : '注册用户'}
                </div>
              </div>
              <MessageCircle className="w-4 h-4 text-emerald-500 flex-shrink-0" />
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

  async function block(u: UserItem) {
    if (blocking) return;
    if (
      !window.confirm(
        `拉黑「${u.name}」后，你们将互相搜索不到，也无法再发送任何私聊消息。确定拉黑吗？`,
      )
    ) {
      return;
    }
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
    <Modal title="黑名单" onClose={onClose}>
      {/* 固定高度：列表长短、搜索切换都不改变弹窗大小 */}
      <div className="h-[420px] flex flex-col">
        <p className="mb-3 text-xs text-gray-400 leading-relaxed">
          拉黑后你们将互相搜索不到，也无法发送任何私聊消息，群聊不受影响。解除后恢复正常。
        </p>
        <div className="relative mb-3 flex-shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索昵称进行拉黑"
            autoFocus
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 focus:border-rose-300 focus:ring-2 focus:ring-rose-100 outline-none text-sm"
          />
        </div>
        <div className="mb-1 flex-shrink-0 text-[11px] font-medium text-gray-400">
          {showSearch ? '搜索结果' : '已拉黑用户'}
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto space-y-1">
          {showSearch ? (
            searching ? (
              <div className="text-center py-8 text-gray-400 text-sm">搜索中…</div>
            ) : users.length === 0 ? (
              <div className="text-center py-8 text-gray-400 text-sm">
                没有找到相关用户
              </div>
            ) : (
              users.map((u) => (
                <div
                  key={u.id}
                  className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-gray-50 transition"
                >
                  <UserAvatar
                    name={u.name}
                    avatar={u.avatar}
                    className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900 truncate">
                      {u.name}
                    </div>
                    <div className="text-[11px] text-gray-400">
                      {u.isGuest ? '游客' : '注册用户'}
                    </div>
                  </div>
                  <button
                    onClick={() => block(u)}
                    disabled={blocking === u.id}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-gray-100 text-gray-600 text-xs font-medium hover:bg-rose-50 hover:text-rose-600 transition disabled:opacity-60"
                  >
                    <Ban className="w-3 h-3" />
                    {blocking === u.id ? '拉黑中…' : '拉黑'}
                  </button>
                </div>
              ))
            )
          ) : loading ? (
            <div className="text-center py-8 text-gray-400 text-sm">加载中…</div>
          ) : items.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm">
              暂无拉黑用户，可在上方搜索昵称进行拉黑
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-3 p-2.5 rounded-xl hover:bg-gray-50 transition"
              >
                <UserAvatar
                  name={item.user.name}
                  avatar={item.user.avatar}
                  className="w-9 h-9 rounded-xl text-xs font-semibold flex-shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-900 truncate">
                    {item.user.name}
                  </div>
                  <div className="text-[11px] text-gray-400">
                    {item.user.isGuest ? '游客' : '注册用户'}
                  </div>
                </div>
                <button
                  onClick={() => unblock(item.user.id)}
                  disabled={removing === item.user.id}
                  className="px-3 py-1.5 rounded-full bg-gray-100 text-gray-600 text-xs font-medium hover:bg-emerald-50 hover:text-emerald-600 transition disabled:opacity-60"
                >
                  {removing === item.user.id ? '解除中…' : '解除'}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </Modal>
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
    <Modal title="编辑个人资料" onClose={onClose}>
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
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 text-xs font-medium hover:bg-gray-200 disabled:opacity-50 transition"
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
                  className="text-xs text-gray-400 hover:text-gray-600 transition"
                >
                  恢复默认
                </button>
              )}
            </div>
            <p className="text-[11px] text-gray-400 mt-1.5">
              PNG / JPG / GIF / WEBP，不超过 5MB
            </p>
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
          <label className="block text-sm font-medium text-gray-700 mb-1.5">昵称</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={20}
            className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">性别</label>
          <div className="grid grid-cols-3 gap-2">
            {[
              { value: 'male', label: '男' },
              { value: 'female', label: '女' },
              { value: 'unknown', label: '未知' },
            ].map((item) => (
              <button
                key={item.value}
                type="button"
                onClick={() => setGender(item.value)}
                className={`py-2.5 rounded-xl border text-sm transition ${
                  gender === item.value
                    ? 'border-amber-400 bg-amber-50 text-amber-700 font-semibold'
                    : 'border-gray-200 text-gray-600 hover:border-amber-200 hover:bg-gray-50'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">真实姓名</label>
          <input
            value={realName}
            onChange={(e) => setRealName(e.target.value)}
            placeholder="用于找回密码"
            className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none"
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">手机号</label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="登录与找回密码"
            className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none"
          />
        </div>

        <div className="flex gap-2 pt-2">
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200"
          >
            取消
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || uploadingAvatar}
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存'}
          </button>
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

  async function loadRecords() {
    setLoadingItems(true);
    try {
      const res = await fetch('/api/feedback');
      const data = await res.json().catch(() => ({}));
      if (res.ok) setItems(data.items ?? []);
    } finally {
      setLoadingItems(false);
    }
  }

  function switchTab(next: 'submit' | 'records') {
    setTab(next);
    if (next === 'records' && items === null) loadRecords();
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
    <Modal title="反馈与举报" onClose={onClose}>
      <div className="flex flex-col h-[460px]">
        {/* 提交 / 记录 切换 */}
        <div className="flex gap-1 mb-4 p-1 rounded-xl bg-gray-100 w-fit flex-shrink-0">
          <button
            onClick={() => switchTab('submit')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === 'submit' ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            提交
          </button>
          <button
            onClick={() => switchTab('records')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              tab === 'records' ? 'bg-white shadow-sm text-gray-800' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            我的记录
          </button>
        </div>

        {tab === 'submit' ? (
          <div className="flex flex-col gap-4 flex-1 min-h-0 overflow-y-auto hover-scroll pr-1">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">标题</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={50}
                placeholder="一句话描述问题或要举报的内容"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none text-sm"
              />
            </div>
            <div className="flex flex-col flex-1 min-h-0">
              <label className="block text-sm font-medium text-gray-700 mb-1.5">详细描述</label>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                maxLength={2000}
                rows={4}
                placeholder="详细描述问题或要举报的情况，可附截图说明（5~2000 字）"
                className="w-full px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none resize-none text-sm flex-1 min-h-[96px]"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-sm font-medium text-gray-700">图片附件（可选）</label>
                <button
                  onClick={() => fbFileInputRef.current?.click()}
                  disabled={uploading}
                  className="inline-flex items-center gap-1 text-xs text-amber-600 hover:text-amber-700 disabled:opacity-50"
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
                    className="w-24 h-24 object-cover rounded-xl border border-gray-200"
                  />
                  <button
                    onClick={() => setImageUrl('')}
                    title="移除图片"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gray-900/80 text-white text-xs flex items-center justify-center hover:bg-red-500 transition"
                  >
                    ×
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-gray-400">截图/照片有助于我们更快定位问题</p>
              )}
            </div>
            <div className="flex gap-2 pt-2">
              <button
                onClick={onClose}
                disabled={submitting}
                className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 hover:bg-gray-200 disabled:opacity-50"
              >
                取消
              </button>
              <button
                onClick={handleSubmit}
                disabled={title.trim().length < 2 || content.trim().length < 5 || submitting || uploading}
                className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold disabled:opacity-50"
              >
                {submitting ? '提交中…' : '提交'}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 flex-1 overflow-y-auto hover-scroll pr-1">
            {loadingItems ? (
              <div className="py-8 text-center text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin inline" />
              </div>
            ) : items && items.length > 0 ? (
              items.map((item) => (
                <div key={item.id} className="p-3 rounded-xl bg-gray-50 border border-gray-100">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                        item.type === 'report'
                          ? 'bg-rose-50 text-rose-600'
                          : 'bg-indigo-50 text-indigo-600'
                      }`}
                    >
                      {item.type === 'report' ? '举报' : '反馈'}
                    </span>
                    <span className="text-sm font-medium text-gray-800 truncate flex-1 min-w-0">
                      {item.title}
                    </span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded flex-shrink-0 ${
                        item.status === 'replied'
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-gray-200 text-gray-500'
                      }`}
                    >
                      {item.status === 'replied' ? '已回复' : '待回复'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-600 break-words whitespace-pre-wrap line-clamp-3">
                    {item.content}
                  </p>
                  {item.imageUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt="附件"
                      className="mt-2 w-16 h-16 object-cover rounded-lg border border-gray-200"
                    />
                  )}
                  {item.status === 'replied' && item.reply && (
                    <div className="mt-2 p-2.5 rounded-lg bg-emerald-50 border border-emerald-100">
                      <div className="text-[10px] text-emerald-600 font-medium mb-1">官方回复</div>
                      <p className="text-xs text-emerald-800 break-words whitespace-pre-wrap">
                        {item.reply}
                      </p>
                    </div>
                  )}
                  <div className="text-[10px] text-gray-400 mt-1.5">
                    {new Date(item.createdAt).toLocaleString('zh-CN', { hour12: false })}
                  </div>
                </div>
              ))
            ) : (
              <p className="py-8 text-center text-sm text-gray-400">暂无记录</p>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}

function Modal({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  // 记录按下时是否落在遮罩上：移动端键盘收起会引起布局位移，
  // 避免点弹窗内部（如“我的记录”）时 click 落到遮罩上误关弹窗
  const backdropDown = useRef(false);

  return (
    <div
      className="modal-backdrop-in fixed inset-0 z-40 bg-black/40 backdrop-blur-sm flex items-center justify-center p-3 md:p-4"
      onMouseDown={(e) => {
        backdropDown.current = e.target === e.currentTarget;
      }}
      onTouchStart={(e) => {
        backdropDown.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropDown.current && e.target === e.currentTarget) onClose();
        backdropDown.current = false;
      }}
    >
      <div
        className="modal-card-in bg-white rounded-3xl shadow-2xl w-full max-w-md p-4 md:p-6 max-h-[90dvh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h3 className="font-bold text-lg text-gray-900">{title}</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
