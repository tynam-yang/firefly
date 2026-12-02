'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import type { LucideIcon } from 'lucide-react';
import {
  Menu,
  LayoutDashboard,
  LogOut,
  Users,
  UserCheck,
  UserX,
  MessagesSquare,
  Search,
  Ban,
  Unlock,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  History,
  LifeBuoy,
  Flag,
  Waves,
  Megaphone,
  Plus,
  Pencil,
  Check,
  X,
  Lock,
  KeyRound,
  Send,
  Bot,
  Power,
  MessageCircle,
  Gamepad2,
  Coins,
  BookOpen,
  Clock,
  Inbox,
  CloudSun,
  CalendarDays,
  Sparkles,
  BarChart3,
  UserPlus,
  Activity,
  TrendingUp,
  AlertTriangle,
  HeartHandshake,
  Heart,
  Puzzle,
  ScrollText,
  RotateCcw,
  Eye,
  PencilLine,
  ExternalLink,
  CalendarClock,
} from 'lucide-react';
import { maskPhone, maskRealName } from '@/lib/utils';
import FfSelect from '@/components/FfSelect';
import { renderMarkdown } from '@/lib/markdown';
import { AGREEMENT_META } from '@/lib/agreement-meta';
import { validatePassword } from '@/lib/validate';
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_LABELS,
  parseFeatureFlags,
  type FeatureFlags,
  type FeatureKey,
} from '@/lib/features-shared';
import { TACIT_CATEGORIES } from '@/lib/tacit-meta';
import ThemeToggle from '@/components/ThemeToggle';
import SystemToast, { type ToastItem, type ToastKind } from '@/components/SystemToast';
import TodayBoard, { type TodaySnapshot } from '@/components/admin/TodayBoard';
import ScheduleSettings from '@/components/admin/ScheduleSettings';

const PAGE_SIZE = 20;

// 用户管理的两个筛选项：下拉框只认字符串，这里做「显示文案 ↔ 取值」的映射
const USER_TYPE_OPTIONS = ['全部类型', '游客', '注册用户'];
const USER_TYPE_LABELS: Record<'all' | 'guest' | 'registered', string> = {
  all: '全部类型',
  guest: '游客',
  registered: '注册用户',
};
const USER_TYPE_BY_LABEL: Record<string, 'all' | 'guest' | 'registered'> = {
  全部类型: 'all',
  游客: 'guest',
  注册用户: 'registered',
};
const USER_STATUS_OPTIONS = ['全部状态', '正常', '已封禁'];
const USER_STATUS_LABELS: Record<'all' | 'normal' | 'banned', string> = {
  all: '全部状态',
  normal: '正常',
  banned: '已封禁',
};
const USER_STATUS_BY_LABEL: Record<string, 'all' | 'normal' | 'banned'> = {
  全部状态: 'all',
  正常: 'normal',
  已封禁: 'banned',
};

// 后台所有可切换的页面：左侧导航按业务分组，一组一级、组内二级
type AdminTab =
  | 'overview'
  | 'users'
  | 'messages'
  | 'feedback'
  | 'reports'
  | 'drift'
  | 'wish'
  | 'dating'
  | 'tacit'
  | 'words'
  | 'analytics'
  | 'bot'
  | 'ambient'
  | 'schedule'
  | 'agreement';

type NavItem = { tab: AdminTab; label: string; icon: LucideIcon };
type NavGroup = { key: string; label: string; items: NavItem[] };

const NAV_GROUPS: NavGroup[] = [
  {
    key: 'overview',
    label: '总览',
    items: [{ tab: 'overview', label: '今日概览', icon: LayoutDashboard }],
  },
  {
    key: 'community',
    label: '用户与社群',
    items: [
      { tab: 'users', label: '用户管理', icon: Users },
      { tab: 'messages', label: '群消息', icon: MessagesSquare },
      { tab: 'feedback', label: '反馈建议', icon: LifeBuoy },
    ],
  },
  {
    key: 'moderation',
    label: '内容审核',
    items: [
      { tab: 'reports', label: '举报处理', icon: Flag },
      { tab: 'drift', label: '漂流瓶', icon: Waves },
      { tab: 'wish', label: '许愿墙', icon: HeartHandshake },
      { tab: 'dating', label: '同频', icon: Heart },
      { tab: 'tacit', label: '默契测验', icon: Puzzle },
    ],
  },
  {
    key: 'ops',
    label: '运营',
    items: [
      { tab: 'analytics', label: '运营看板', icon: BarChart3 },
      { tab: 'bot', label: '景天小助手', icon: Bot },
      { tab: 'ambient', label: '群聊陪聊', icon: MessagesSquare },
    ],
  },
  {
    key: 'system',
    label: '系统设置',
    items: [
      { tab: 'schedule', label: '开放时间', icon: CalendarClock },
      { tab: 'words', label: '屏蔽词', icon: Ban },
      { tab: 'agreement', label: '协议管理', icon: ScrollText },
    ],
  },
];

// 顶栏标题：进哪个页面就说清在管什么，不用再靠猜
const PAGE_META: Record<AdminTab, { title: string; subtitle: string }> = {
  overview: { title: '今日概览', subtitle: '关键数字、风险预警与待处理事项' },
  users: { title: '用户管理', subtitle: '检索、封禁与登录记录' },
  messages: { title: '群消息', subtitle: '会话检索、风险预警与公告' },
  feedback: { title: '反馈建议', subtitle: '用户反馈的处理与回复' },
  reports: { title: '举报处理', subtitle: '漂流瓶、许愿墙与同频的举报汇总' },
  drift: { title: '漂流瓶', subtitle: '投放与捞取记录，可下架或恢复' },
  wish: { title: '许愿墙', subtitle: '许愿内容与祝福记录' },
  dating: { title: '同频', subtitle: '资料审核与联系方式申请' },
  tacit: { title: '默契测验', subtitle: '题量、分类开关与作答数据' },
  words: { title: '屏蔽词', subtitle: '系统词库与自定义词' },
  analytics: { title: '运营看板', subtitle: '活跃、漏斗与留存' },
  bot: { title: '景天小助手', subtitle: '自动回复、群内提示与每日提醒' },
  ambient: { title: '群聊陪聊', subtitle: '冷场时由几个人设把话接下去' },
  schedule: { title: '开放时间', subtitle: '平台什么时候开放、什么时候休息' },
  agreement: { title: '协议管理', subtitle: '隐私政策与服务条款的版本' },
};

// 页码跳转：输入页码后回车或点击跳转
function PageJump({
  totalPages,
  onJump,
}: {
  totalPages: number;
  onJump: (page: number) => void;
}) {
  const [value, setValue] = useState('');

  function jump() {
    const page = Number(value);
    if (!value || !Number.isInteger(page) || page < 1) return;
    onJump(Math.min(page, Math.max(1, totalPages)));
    setValue('');
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        jump();
      }}
      className="flex items-center gap-1.5"
    >
      <span className="text-xs text-gray-400">跳至</span>
      <input
        value={value}
        onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
        inputMode="numeric"
        placeholder={String(totalPages)}
        aria-label="跳转页码"
        className="w-12 px-2 py-1.5 rounded-lg border border-gray-200 text-xs text-center focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition"
      />
      <span className="text-xs text-gray-400">页</span>
      <button
        type="submit"
        disabled={!value}
        className="px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
      >
        跳转
      </button>
    </form>
  );
}

// 用户操作菜单：把重置密码、登录日志收进一个下拉按钮，避免操作列过宽
function UserActionsMenu({
  user,
  onReset,
  onLogs,
}: {
  user: AdminUser;
  onReset: (user: AdminUser) => void;
  onLogs: (user: AdminUser) => void;
}) {
  // 用 fixed 定位，避免被表格的横向滚动容器裁掉
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const MENU_WIDTH = 132;

  const itemClass =
    'w-full flex items-center gap-2 px-3 py-2 text-xs text-gray-600 hover:bg-gray-50 transition text-left whitespace-nowrap';

  return (
    <>
      <button
        onClick={(e) => {
          if (pos) {
            setPos(null);
            return;
          }
          const rect = e.currentTarget.getBoundingClientRect();
          setPos({
            top: rect.bottom + 4,
            left: Math.max(8, rect.right - MENU_WIDTH),
          });
        }}
        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-gray-50 text-gray-600 hover:bg-gray-100 text-xs font-medium whitespace-nowrap transition"
      >
        操作
        <ChevronDown
          className={`w-3.5 h-3.5 transition-transform ${pos ? 'rotate-180' : ''}`}
        />
      </button>
      {pos && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setPos(null)} />
          <div
            className="fixed z-50 rounded-xl border border-gray-200 bg-white shadow-lg py-1"
            style={{ top: pos.top, left: pos.left, width: MENU_WIDTH }}
          >
            {!user.isGuest && (
              <button
                onClick={() => {
                  setPos(null);
                  onReset(user);
                }}
                className={itemClass}
              >
                <KeyRound className="w-3.5 h-3.5" />
                重置密码
              </button>
            )}
            <button
              onClick={() => {
                setPos(null);
                onLogs(user);
              }}
              className={itemClass}
            >
              <History className="w-3.5 h-3.5" />
              登录日志
            </button>
          </div>
        </>
      )}
    </>
  );
}

// 开关按钮
function Toggle({
  on,
  disabled,
  label,
  onToggle,
}: {
  on: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative w-11 h-6 rounded-full transition shrink-0 disabled:cursor-not-allowed disabled:opacity-60 ${
        on ? 'bg-amber-400' : 'bg-gray-200'
      }`}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          on ? 'translate-x-5' : ''
        }`}
      />
    </button>
  );
}

// 后台总览：四类维度一次返回（人 / 内容 / 审核 / 互动）
type Stats = {
  generatedAt: string;
  users: {
    total: number;
    registered: number;
    guests: number;
    bots: number;
    banned: number;
    deleted: number;
    newToday: number;
    registeredToday: number;
    newWeek: number;
    checkinToday: number;
    gender: { male: number; female: number; unknown: number };
  };
  messages: {
    total: number;
    today: number;
    week: number;
    images: number;
    privateTotal: number;
    privateToday: number;
    groups: number;
    groupsBanned: number;
    activeGroupsToday: number;
    speakersToday: number;
  };
  drift: {
    total: number;
    pool: number;
    fished: number;
    removed: number;
    todayThrows: number;
    todayFishes: number;
    todayReplies: number;
    todayThreads: number;
    reportPending: number;
    fishRate: number | null;
  };
  wish: {
    total: number;
    open: number;
    done: number;
    removed: number;
    todayWishes: number;
    todayReplies: number;
    reportPending: number;
    doneRate: number | null;
  };
  dating: {
    total: number;
    open: number;
    removed: number;
    todayCreated: number;
    comments: number;
    todayComments: number;
    contactPending: number;
    contactApproved: number;
    chatPending: number;
    reportPending: number;
    gender: { male: number; female: number; unknown: number };
  };
  tacit: {
    total: number;
    waiting: number;
    done: number;
    today: number;
    todayDone: number;
    participants: number;
    doneRate: number | null;
  };
  moderation: {
    alertsTotal: number;
    alertsToday: number;
    alertsPending: number;
    alertGroups: number;
    bySeverity: { normal: number; danger: number; extreme: number; political: number };
    blockedWords: number;
    ipBans: number;
    reportsPending: { drift: number; wish: number; dating: number; total: number };
  };
  feedback: { total: number; pending: number; today: number };
  points: { todayGranted: number; totalGranted: number };
  login: { today: number; todayFailed: number };
  devices: { name: string; count: number }[];
  cities: { name: string; count: number }[];
  hours: number[];
  trend: {
    day: string;
    label: string;
    messages: number;
    users: number;
    guests: number;
    drift: number;
    wish: number;
    alerts: number;
    newUsers: number;
  }[];
};

// 运营看板：只含聚合数字
type AdminAnalytics = {
  days: number;
  today: {
    active: number;
    registeredActive: number;
    guestActive: number;
    guestEnter: number;
    guestMessage: number;
    registerView: number;
    gateSpeedchat: number;
    gateSpeedchatUsers: number;
    gateRegister: number;
    registerComplete: number;
  };
  range: {
    active: number;
    guestEnter: number;
    guestMessage: number;
    registerView: number;
    gateSpeedchat: number;
    gateSpeedchatUsers: number;
    gateRegister: number;
    registerComplete: number;
    upgradeComplete: number;
  };
  funnel: { key: string; label: string; value: number }[];
  retention: {
    d1: { rate: number | null; size: number; retained: number };
    d7: { rate: number | null; size: number; retained: number };
    rows: { day: string; size: number; d1: number; d7: number; mature1: boolean; mature7: boolean }[];
  };
  checkin: { activeRegistered: number; checkedIn: number; rate: number | null };
  series: {
    day: string;
    label: string;
    active: number;
    guestEnter: number;
    guestMessage: number;
    gateSpeedchat: number;
    registerComplete: number;
  }[];
};

type AdminUser = {
  id: number;
  name: string;
  phone: string | null;
  realName: string | null;
  isGuest: boolean;
  banned: boolean;
  createdAt: string;
  loginLogs: {
    createdAt: string;
    ip: string | null;
    browser: string | null;
    os: string | null;
    method: string;
  }[];
};

type LoginLog = {
  id: string;
  phone: string | null;
  method: string;
  ip: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  screen: string | null;
  language: string | null;
  timezone: string | null;
  platform: string | null;
  createdAt: string;
  user: { id: number; name: string; isGuest: boolean };
};

type ConvAlert = {
  id: string;
  content: string;
  severity: 'normal' | 'danger' | 'extreme' | 'political';
  senderName: string;
  imageUrl: string | null;
  createdAt: string;
};

type DriftItem = {
  id: string;
  content: string;
  status: 'pool' | 'fished' | 'removed';
  riskLevel: string;
  createdAt: string;
  expiresAt: string;
  fishedAt: string | null;
  repliedAt: string | null;
  reply: string | null;
  reportCount: number;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  author: { id: number; name: string; phone: string | null; isGuest: boolean; banned: boolean } | null;
  reports: { reporterId: number; reason: string; createdAt: string }[];
};

type DriftStats = {
  pool: number;
  todayThrows: number;
  todayFishes: number;
  todayReplies: number;
  pending: number;
  removed: number;
  total: number;
};

type WishItem = {
  id: string;
  content: string;
  category: string;
  status: 'open' | 'done' | 'removed';
  riskLevel: string;
  createdAt: string;
  expiresAt: string;
  doneAt: string | null;
  replyCount: number;
  reportCount: number;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  author: { id: number; name: string; phone: string | null; isGuest: boolean; banned: boolean } | null;
  reports: { reporterId: number; reason: string; createdAt: string }[];
  replies: { content: string; createdAt: string }[];
};

const WISH_CAT_LABEL: Record<string, string> = {
  song: '求首歌',
  cheer: '求鼓励',
  advice: '求建议',
  other: '随便聊聊',
};

type WishStats = {
  wall: number;
  todayWishes: number;
  todayHelps: number;
  pending: number;
  done: number;
  removed: number;
  total: number;
};

type DatingItem = {
  id: string;
  name: string;
  avatarUrl: string | null;
  gender: string;
  birthMonth: string | null;
  age: number | null;
  hometown: string | null;
  residence: string | null;
  education: string | null;
  height: number | null;
  weight: number | null;
  occupation: string | null;
  maritalStatus: string | null;
  intro: string;
  criteria: string | null;
  contactVisibility: string;
  hasContact?: boolean;
  photoList: string[];
  status: 'open' | 'removed';
  createdAt: string;
  reportCount: number;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  approvedContacts: number;
  reportTotal: number;
  commentTotal: number;
  author: { id: number; name: string; phone: string | null; isGuest: boolean; banned: boolean } | null;
  reports: { reporterId: number; reason: string; createdAt: string }[];
  comments: { authorId: number; content: string; createdAt: string }[];
};

type DatingStats = {
  open: number;
  todayCreated: number;
  pending: number;
  removed: number;
  comments: number;
  contactRequests: number;
  total: number;
};

const DATING_GENDER_LABEL: Record<string, string> = {
  male: '男',
  female: '女',
  unknown: '保密',
};

type ReportTarget = {
  kind: 'drift' | 'wish' | 'dating';
  id: string;
  title: string | null;
  text: string;
  extra: string | null;
  status: string;
  createdAt: string;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  reportCount: number;
  pendingCount: number;
  handledCount: number;
  latestAt: string;
  author: { id: number; name: string; phone: string | null; isGuest: boolean; banned: boolean } | null;
  reports: {
    id: string;
    reason: string;
    status: string;
    createdAt: string;
    handledAt: string | null;
    reporter: { id: number; name: string; isGuest: boolean; banned: boolean } | null;
  }[];
};

type ReportStats = { pending: number; drift: number; wish: number; dating: number };

const REPORT_KIND_LABEL: Record<ReportTarget['kind'], string> = {
  drift: '漂流瓶',
  wish: '许愿墙',
  dating: '同频',
};

const REPORT_KIND_TONE: Record<ReportTarget['kind'], string> = {
  drift: 'bg-sky-50 text-sky-600',
  wish: 'bg-amber-50 text-amber-700',
  dating: 'bg-rose-50 text-rose-600',
};

const REPORT_STATUS_LABEL: Record<string, string> = {
  pending: '待处理',
  removed: '已下架内容',
  dismissed: '已忽略',
};

type AgreementVersionRow = {
  version: number;
  title: string;
  content: string;
  note: string | null;
  createdAt: string;
  accepted: number;
};

type AgreementDoc = {
  kind: 'privacy' | 'terms';
  title: string;
  version: number;
  updatedAt: string;
  content: string;
  accepted: number;
  totalAccepted: number;
  history: AgreementVersionRow[];
};

type AdminConversation = {
  id: string;
  name: string | null;
  banned: boolean;
  updatedAt: string;
  announcement: { content: string; createdAt: string | null; by: string | null } | null;
  memberCount: number;
  messageCount: number;
  lastMessage: { content: string; createdAt: string; senderName: string } | null;
  alertCount: number;
  maxSeverity: 'normal' | 'danger' | 'extreme' | null;
  alerts: ConvAlert[];
};

type ConvMessage = {
  id: string;
  content: string;
  imageUrl: string | null;
  createdAt: string;
  sender: { id: number; name: string };
};

type AlertItem = {
  id: string;
  conversationId: string;
  conversationName: string | null;
  senderName: string;
  content: string;
  severity: 'normal' | 'danger' | 'extreme' | 'political';
  imageUrl: string | null;
  createdAt: string;
  banned: boolean;
};

type FeedbackItem = {
  id: string;
  type: 'feedback' | 'report';
  title: string;
  content: string;
  imageUrl: string | null;
  status: 'pending' | 'replied';
  reply: string | null;
  replyAt: string | null;
  createdAt: string;
  user: { id: number; name: string; isGuest: boolean; banned: boolean };
};

type BlockedWord = {
  id: string;
  word: string;
  createdAt: string;
};

type BotSettings = {
  enabled: boolean;
  chat: boolean;
  games: boolean;
  points: boolean;
  featureGuide: boolean;
  timeReport: boolean;
  collectIssue: boolean;
  dailyHint: boolean;
  weather: boolean;
  calendar: boolean;
  fortune: boolean;
  activity: boolean;
  welcome: boolean;
};

// 陪聊机器人的人设（一条 = 群里的一个「同事」，最多 10 个）
type PersonaDraft = { id?: string; name: string; style: string; enabled: boolean };
type PersonaStyleOption = { value: string; label: string; hint: string };

// 陪聊相关字段来自 /api/admin/bot，和上面的景天小助手设置共用一份响应
type AmbientPayload = {
  ambientEnabled?: boolean;
  ambientCount?: number;
  ambientIdleMinutes?: number;
  personas?: { id: string; name: string; style: string; enabled: boolean }[];
  styles?: PersonaStyleOption[];
  limits?: { maxCount: number; idleMin: number; idleMax: number; nameMax: number };
};

const AMBIENT_COUNT_MAX = 10;
const AMBIENT_IDLE_MIN = 5;
const AMBIENT_IDLE_MAX = 180;
const PERSONA_NAME_MAX = 8;
const IDLE_PRESETS = [10, 20, 30, 60];

// 机器人各项能力：图标 + 名称 + 说明，与后端开关一一对应
const BOT_FEATURES: {
  key: Exclude<keyof BotSettings, 'enabled'>;
  label: string;
  desc: string;
  icon: typeof MessageCircle;
}[] = [
  {
    key: 'chat',
    label: '陪你唠嗑 / 打招呼',
    desc: '问好、情绪安抚、吃饭摸鱼等日常闲聊',
    icon: MessageCircle,
  },
  {
    key: 'games',
    label: '成语接龙 / 脑筋急转弯 / 笑话',
    desc: '群内接龙与猜谜游戏，3 分钟无人接自动结束，说「停止」可提前结束',
    icon: Gamepad2,
  },
  {
    key: 'points',
    label: '积分指令',
    desc: '签到、送好友积分、每天 5 次打劫、积分排行',
    icon: Coins,
  },
  {
    key: 'featureGuide',
    label: '介绍群功能',
    desc: '发图、引用、@成员、群公告的用法说明',
    icon: BookOpen,
  },
  {
    key: 'timeReport',
    label: '报时 / 下班倒计时',
    desc: '回复当前时间，并提醒距离下班还有多久',
    icon: Clock,
  },
  {
    key: 'collectIssue',
    label: '收集问题转告管理员',
    desc: '群内提问自动记入「反馈举报」，管理员可回复',
    icon: Inbox,
  },
  {
    key: 'dailyHint',
    label: '每日群提示',
    desc: '每天在景天大群发一次自我介绍（只发一条）',
    icon: Megaphone,
  },
  {
    key: 'weather',
    label: '天气查询',
    desc: '说「北京天气」查指定城市，或直接「天气」按 IP 归属地查询',
    icon: CloudSun,
  },
  {
    key: 'calendar',
    label: '日历 / 节假日倒计时',
    desc: '回复日期、节日倒计时、放假安排与周末倒计时',
    icon: CalendarDays,
  },
  {
    key: 'fortune',
    label: '今日运势 / 抽签',
    desc: '每人每天稳定结果，仅供群内娱乐',
    icon: Sparkles,
  },
  {
    key: 'activity',
    label: '群活跃度速览',
    desc: '回复今日消息数、发言人数与发言榜',
    icon: BarChart3,
  },
  {
    key: 'welcome',
    label: '新成员入群欢迎',
    desc: '新成员首次加入景天大群时，机器人自动发一条欢迎语',
    icon: UserPlus,
  },
];

const SEVERITY_META: Record<
  AlertItem['severity'],
  { label: string; badge: string; dot: string }
> = {
  normal: { label: '一般', badge: 'bg-amber-50 text-amber-700', dot: 'bg-amber-400' },
  danger: { label: '危险', badge: 'bg-rose-50 text-rose-600', dot: 'bg-rose-500' },
  extreme: { label: '极度危险', badge: 'bg-red-50 text-red-600', dot: 'bg-red-600' },
  political: { label: '涉政敏感', badge: 'bg-purple-50 text-purple-700', dot: 'bg-purple-500' },
};

function formatTime(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('zh-CN', { hour12: false });
}

// 违规证据图：blocked/ 下的图片公开通道是关的，要走后台鉴权接口才能看到
function evidenceSrc(url: string) {
  return url.startsWith('/uploads/blocked/')
    ? `/api/admin/blocked-image/${url.slice('/uploads/'.length)}`
    : url;
}

/* ---------------- 图表 hover 提示 ----------------
 * 折线 / 柱状图上的数字只画了形状，具体值靠 hover 才看得到。
 * 提示用 fixed 定位跟着指针走：卡片没有 overflow-hidden，但表格横向滚动区、
 * 侧栏抽屉这类容器会裁掉 absolute 的东西，fixed 一劳永逸。
 * hover 状态放在各图表组件内部，指针移动只重渲染那一张图，不牵动整页。
 */
type HoverTipState = { x: number; y: number; node: ReactNode } | null;

function useHoverTip() {
  const [tip, setTip] = useState<HoverTipState>(null);
  // 内容随所悬停的数据点变化，位置随指针走
  const show = (e: ReactMouseEvent, node: ReactNode) =>
    setTip({ x: e.clientX, y: e.clientY, node });
  const close = () => setTip(null);
  return { tip, show, close };
}

function HoverTip({ tip }: { tip: HoverTipState }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // 先渲染再测量：按真实宽高把提示夹在视口内，指针贴近屏幕边缘也不会被切掉
  useLayoutEffect(() => {
    if (!tip) return;
    const el = ref.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(8, Math.min(tip.x - box.width / 2, vw - box.width - 8));
    const above = tip.y - box.height - 16;
    const top = above >= 8 ? above : Math.min(tip.y + 20, vh - box.height - 8);
    setPos((prev) =>
      prev && prev.left === left && prev.top === top ? prev : { left, top },
    );
  }, [tip]);

  if (!tip) return null;
  return (
    <div
      ref={ref}
      role="tooltip"
      className="ff-charttip tabular-nums"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
    >
      {tip.node}
    </div>
  );
}

// 提示的小标题：一般放日期 / 时段
function TipTitle({ children }: { children: ReactNode }) {
  return <div className="mb-1.5 font-semibold text-white">{children}</div>;
}

// 提示的一行：色点 + 指标名 + 数值
function TipRow({
  color,
  label,
  value,
  unit,
}: {
  color?: string;
  label: string;
  value: number | string;
  unit?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-[1px]">
      <span className="flex items-center gap-1.5 text-white/65">
        {color && (
          <i
            className="h-1.5 w-1.5 shrink-0 rounded-[1px]"
            style={{ background: color }}
            aria-hidden="true"
          />
        )}
        {label}
      </span>
      <span className="font-semibold tabular-nums">
        {value}
        {unit && <span className="ml-0.5 font-normal text-white/50">{unit}</span>}
      </span>
    </div>
  );
}

type TrendPoint = Stats['trend'][number];

// 近 14 天双折线：hover 出竖线，两根线各打一个点，提示给当天的明细
function TrendLineChart({ series }: { series: TrendPoint[] }) {
  const { tip, show, close } = useHoverTip();
  const [hover, setHover] = useState<number | null>(null);

  const n = series.length;
  const max = Math.max(1, ...series.map((s) => Math.max(s.messages, s.newUsers)));
  // SVG 坐标系：宽 560、高 124，线画在 14~120 之间，上下各留一点余量
  const px = (i: number) => (n > 1 ? (i / (n - 1)) * 560 : 280);
  const py = (v: number) => 120 - (v / max) * 106;
  // 覆盖层用百分比定位，才能和 stretch 后的 svg 对齐
  const leftPct = (i: number) => (n > 1 ? (i / (n - 1)) * 100 : 50);
  const topPct = (v: number) => (py(v) / 124) * 100;
  const points = (key: 'messages' | 'newUsers') =>
    series
      .map((s, i) => `${px(i).toFixed(1)},${py(s[key]).toFixed(1)}`)
      .join(' ');

  const tipNode = (s: TrendPoint) => (
    <>
      <TipTitle>{s.day}</TipTitle>
      <TipRow color="#f2c14e" label="群消息" value={s.messages} unit="条" />
      <TipRow color="#2f9e79" label="新增用户" value={s.newUsers} unit="人" />
      <TipRow color="#7aa6d6" label="漂流瓶" value={s.drift} unit="个" />
      <TipRow color="#d98aa8" label="许愿" value={s.wish} unit="条" />
    </>
  );

  return (
    <>
      <div className="relative mt-3 h-[124px]" onMouseLeave={close}>
        <svg
          viewBox="0 0 560 124"
          className="h-full w-full"
          preserveAspectRatio="none"
          role="img"
          aria-label="近 14 天群消息与新增用户趋势"
        >
          {[0, 30, 60, 90, 120].map((y) => (
            <line
              key={y}
              x1="0"
              x2="560"
              y1={y}
              y2={y}
              // 用主题的发丝线颜色：暗色下原本的 gray-100 接近纯白，线比数据还抢眼
              stroke="var(--hair)"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polyline
            points={points('messages')}
            fill="none"
            stroke="#f2c14e"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
          <polyline
            points={points('newUsers')}
            fill="none"
            stroke="#2f9e79"
            strokeWidth="2.2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>

        {hover !== null && (
          <div className="pointer-events-none absolute inset-0">
            <div
              className="absolute inset-y-0 w-px bg-gray-300"
              style={{ left: `${leftPct(hover)}%` }}
            />
            <span
              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f2c14e] ring-2 ring-white"
              style={{
                left: `${leftPct(hover)}%`,
                top: `${topPct(series[hover].messages)}%`,
              }}
            />
            <span
              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#2f9e79] ring-2 ring-white"
              style={{
                left: `${leftPct(hover)}%`,
                top: `${topPct(series[hover].newUsers)}%`,
              }}
            />
          </div>
        )}

        {/* 每格一条隐形感应带：指针落在整列任意高度都能命中那一天 */}
        <div className="absolute inset-0 flex">
          {series.map((s, i) => (
            <div
              key={s.day}
              className="h-full flex-1 cursor-crosshair"
              onMouseEnter={(e) => {
                setHover(i);
                show(e, tipNode(s));
              }}
              onMouseMove={(e) => show(e, tipNode(s))}
            />
          ))}
        </div>
      </div>

      <div className="mt-1 flex justify-between text-[10px] text-gray-400">
        {series.map((s, i) => (
          <span key={s.day} className={i % 2 === 0 ? '' : 'opacity-0'}>
            {s.label}
          </span>
        ))}
      </div>
      <HoverTip tip={tip} />
    </>
  );
}

// 今日活跃时段：24 根柱子，hover 给这一小时的消息数与占比
function HourBarChart({ hours }: { hours: number[] }) {
  const { tip, show, close } = useHoverTip();
  const max = Math.max(1, ...hours);
  const total = hours.reduce((sum, v) => sum + v, 0);

  return (
    <>
      <div className="mt-4 flex h-[112px] items-stretch gap-[2px]" onMouseLeave={close}>
        {hours.map((v, h) => (
          <div
            key={h}
            className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            onMouseEnter={(e) =>
              show(
                e,
                <>
                  <TipTitle>
                    {String(h).padStart(2, '0')}:00 — {String(h).padStart(2, '0')}:59
                  </TipTitle>
                  <TipRow color="#2f9e79" label="群消息" value={v} unit="条" />
                  <TipRow
                    label="占今日"
                    value={total > 0 ? `${Math.round((v / total) * 1000) / 10}%` : '—'}
                  />
                </>,
              )
            }
            onMouseMove={(e) =>
              show(
                e,
                <>
                  <TipTitle>
                    {String(h).padStart(2, '0')}:00 — {String(h).padStart(2, '0')}:59
                  </TipTitle>
                  <TipRow color="#2f9e79" label="群消息" value={v} unit="条" />
                  <TipRow
                    label="占今日"
                    value={total > 0 ? `${Math.round((v / total) * 1000) / 10}%` : '—'}
                  />
                </>,
              )
            }
          >
            <div
              className={`w-full rounded-t-[3px] transition ${
                v > 0
                  ? 'bg-gradient-to-t from-emerald-200/70 to-emerald-500/90 group-hover:from-emerald-300 group-hover:to-emerald-600'
                  : 'bg-gray-100 group-hover:bg-gray-200'
              }`}
              style={{ height: `${Math.max(3, Math.round((v / max) * 100))}%` }}
            />
          </div>
        ))}
      </div>
      <div className="relative mt-1.5 h-3 text-[10px] text-gray-400">
        {[0, 3, 6, 9, 12, 15, 18, 21].map((h) => (
          <span
            key={h}
            className="absolute top-0 -translate-x-1/2"
            style={{ left: `${(h / 23) * 100}%` }}
          >
            {String(h).padStart(2, '0')}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-gray-400">
        柱高按今日最高的一小时归一化。夜里和午休的凹陷是正常作息，如果白天空档明显，说明群里的消息还没接上。
      </p>
      <HoverTip tip={tip} />
    </>
  );
}

// 近 7 天活跃：单色柱，柱顶已有数字，hover 再给拆分
function DigestBarChart({ series }: { series: AdminAnalytics['series'] }) {
  const { tip, show, close } = useHoverTip();
  const max = Math.max(1, ...series.map((s) => s.active));

  return (
    <div className="mt-4 flex items-end gap-2" onMouseLeave={close}>
      {series.map((s) => (
        <div
          key={s.day}
          className="group flex min-w-0 flex-1 cursor-default flex-col items-center justify-end gap-1.5"
          onMouseEnter={(e) =>
            show(
              e,
              <>
                <TipTitle>{s.label}</TipTitle>
                <TipRow color="#f2c14e" label="活跃" value={s.active} unit="人" />
                <TipRow color="#2f9e79" label="新增游客" value={s.guestEnter} unit="人" />
                <TipRow color="#7aa6d6" label="游客开口" value={s.guestMessage} unit="次" />
                <TipRow color="#d98aa8" label="速聊进入" value={s.gateSpeedchat} unit="次" />
              </>,
            )
          }
          onMouseMove={(e) =>
            show(
              e,
              <>
                <TipTitle>{s.label}</TipTitle>
                <TipRow color="#f2c14e" label="活跃" value={s.active} unit="人" />
                <TipRow color="#2f9e79" label="新增游客" value={s.guestEnter} unit="人" />
                <TipRow color="#7aa6d6" label="游客开口" value={s.guestMessage} unit="次" />
                <TipRow color="#d98aa8" label="速聊进入" value={s.gateSpeedchat} unit="次" />
              </>,
            )
          }
        >
          <span className="text-[10px] font-medium text-gray-400 tabular-nums">
            {s.active || ''}
          </span>
          <div
            className="mx-auto w-full max-w-[34px] rounded-t-[5px] bg-gradient-to-t from-amber-200/60 to-amber-400/90 transition group-hover:from-amber-300 group-hover:to-amber-500"
            style={{ height: `${Math.max(4, Math.round((s.active / max) * 64))}px` }}
          />
          <span className="truncate text-[10px] text-gray-400">{s.label}</span>
        </div>
      ))}
      <HoverTip tip={tip} />
    </div>
  );
}

// 看板近 N 天趋势：每天三根柱（活跃 / 速聊被拦 / 注册完成）
function SeriesBarChart({ series }: { series: AdminAnalytics['series'] }) {
  const { tip, show, close } = useHoverTip();
  // 三根柱子共用一条刻度：取三个指标的最大值，否则「注册完成」比「活跃」多时
  // 会算出 200% 的高度，直接捅出卡片
  const max = Math.max(
    1,
    ...series.flatMap((s) => [s.active, s.gateSpeedchat, s.registerComplete]),
  );
  const barHeight = (value: number) => Math.min(100, (value / max) * 100);

  return (
    <>
      <div className="flex h-32 items-end gap-1" onMouseLeave={close}>
        {series.map((s) => (
          <div
            key={s.day}
            className="flex h-full flex-1 cursor-default items-end justify-center gap-[2px] rounded-t transition hover:bg-gray-50"
            onMouseEnter={(e) =>
              show(
                e,
                <>
                  <TipTitle>{s.day}</TipTitle>
                  <TipRow color="#fbbf24" label="活跃" value={s.active} unit="人" />
                  <TipRow color="#fb7185" label="速聊被拦" value={s.gateSpeedchat} unit="次" />
                  <TipRow color="#34d399" label="注册完成" value={s.registerComplete} unit="人" />
                  <TipRow color="#93c5fd" label="新增游客" value={s.guestEnter} unit="人" />
                  <TipRow color="#c4b5fd" label="游客开口" value={s.guestMessage} unit="次" />
                </>,
              )
            }
            onMouseMove={(e) =>
              show(
                e,
                <>
                  <TipTitle>{s.day}</TipTitle>
                  <TipRow color="#fbbf24" label="活跃" value={s.active} unit="人" />
                  <TipRow color="#fb7185" label="速聊被拦" value={s.gateSpeedchat} unit="次" />
                  <TipRow color="#34d399" label="注册完成" value={s.registerComplete} unit="人" />
                  <TipRow color="#93c5fd" label="新增游客" value={s.guestEnter} unit="人" />
                  <TipRow color="#c4b5fd" label="游客开口" value={s.guestMessage} unit="次" />
                </>,
              )
            }
          >
            <div
              className="w-1/3 min-w-[2px] rounded-t bg-amber-400"
              style={{
                height: `${barHeight(s.active)}%`,
                minHeight: s.active ? 3 : 0,
              }}
            />
            <div
              className="w-1/4 min-w-[2px] rounded-t bg-rose-400"
              style={{
                height: `${barHeight(s.gateSpeedchat)}%`,
                minHeight: s.gateSpeedchat ? 3 : 0,
              }}
            />
            <div
              className="w-1/4 min-w-[2px] rounded-t bg-emerald-400"
              style={{
                height: `${barHeight(s.registerComplete)}%`,
                minHeight: s.registerComplete ? 3 : 0,
              }}
            />
          </div>
        ))}
      </div>
      <HoverTip tip={tip} />
    </>
  );
}

// 最近登录：按距今时间归为几个区间展示
function formatLoginBucket(value: string) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return '当日';
  const diffDays = (now.getTime() - d.getTime()) / 86400000;
  if (diffDays <= 3) return '近三天';
  if (diffDays <= 7) return '近一周';
  if (diffDays <= 30) return '近一个月';
  if (diffDays <= 365) return '近一年';
  return '一年以前';
}

export default function AdminPage() {
  const router = useRouter();

  const [ready, setReady] = useState(false);
  const [stats, setStats] = useState<Stats | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  // 手机端抽屉：宽屏时这个状态不起作用
  const [sideOpen, setSideOpen] = useState(false);
  // 宽屏侧栏收起成图标条：偏好记在本地，下次进来保持
  const [sideCollapsed, setSideCollapsed] = useState(false);
  // 一级菜单折叠状态，默认全开，找东西不用先点开
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(NAV_GROUPS.map((g) => [g.key, true])),
  );

  // 侧栏收起偏好：首屏读回，之后每次切换都写回本地
  useEffect(() => {
    try {
      setSideCollapsed(localStorage.getItem('ff-admin-side-collapsed') === '1');
    } catch {
      /* 隐私模式下 localStorage 不可用，保持默认展开 */
    }
  }, []);
  const toggleSideCollapsed = () => {
    setSideCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('ff-admin-side-collapsed', next ? '1' : '0');
      } catch {
        /* 忽略写入失败 */
      }
      return next;
    });
  };

  // 运营看板：事件聚合 + 留存，按天数切换
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(14);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  // 概览页自己的轻量数据：只拉 7 天，单独存一份，不和看板的 14/30 天互相覆盖
  const [digest, setDigest] = useState<AdminAnalytics | null>(null);
  // 今日运营四维度快照：人气 / 对话 / 玩法 / 风控，独立接口，比看板更细
  const [todaySnapshot, setTodaySnapshot] = useState<TodaySnapshot | null>(null);
  const [loadingToday, setLoadingToday] = useState(false);
  // 轻提示栈：右下角浮层，不占正文位置，也不把整页顶下去
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const dismissToast = useCallback(
    (id: number) => setToasts((prev) => prev.filter((t) => t.id !== id)),
    [],
  );

  // 统一确认卡片：危险操作先问一句，样式跟站内一致
  const [confirmAsk, setConfirmAsk] = useState<{
    text: string;
    confirmLabel: string;
    danger: boolean;
    onConfirm: () => void | Promise<void>;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  // 功能总开关（漂流瓶 / 许愿墙 / 同频）：默认全开，关掉后聊天页入口与
  // 个人设置里的开关一起消失，接口也会拒绝
  const [features, setFeatures] = useState<FeatureFlags>({ ...DEFAULT_FEATURE_FLAGS });
  const [featureBusy, setFeatureBusy] = useState<FeatureKey | null>(null);
  // 默契测验设置：题量、分类开关与体量数据
  type TacitAdminState = {
    enabled: boolean;
    questions: number;
    categories: Record<string, boolean>;
    stats: { total: number; completed: number; todayCreated: number; todayCompleted: number };
  };
  const [tacitAdmin, setTacitAdmin] = useState<TacitAdminState | null>(null);
  const [loadingTacit, setLoadingTacit] = useState(false);
  const [tacitBusy, setTacitBusy] = useState(false);

  // 漂流瓶监管：列表 + 统计，审核三态（待处理 / 已处理 / 全部）
  const [drift, setDrift] = useState<{ stats: DriftStats; items: DriftItem[]; page: number } | null>(
    null,
  );
  const [driftStatus, setDriftStatus] = useState<'all' | 'pool' | 'fished' | 'removed'>('all');
  const [driftReview, setDriftReview] = useState<'pending' | 'handled' | 'all'>('all');
  const [driftQ, setDriftQ] = useState('');
  const [driftPage, setDriftPage] = useState(1);
  const [loadingDrift, setLoadingDrift] = useState(false);

  // 许愿墙监管：与漂流瓶同一套交互
  const [wish, setWish] = useState<{ stats: WishStats; items: WishItem[]; page: number } | null>(
    null,
  );
  const [wishStatus, setWishStatus] = useState<'all' | 'open' | 'done' | 'removed'>('all');
  const [wishReview, setWishReview] = useState<'pending' | 'handled' | 'all'>('all');
  const [wishQ, setWishQ] = useState('');
  const [wishPage, setWishPage] = useState(1);
  const [loadingWish, setLoadingWish] = useState(false);

  // 同频监管：与上面两个同一套交互，多一列「已同意的联系方式申请」
  const [dating, setDating] = useState<{
    stats: DatingStats;
    items: DatingItem[];
    page: number;
  } | null>(null);
  const [datingStatus, setDatingStatus] = useState<'all' | 'open' | 'removed'>('all');
  const [datingReview, setDatingReview] = useState<'pending' | 'handled' | 'all'>('all');
  const [datingQ, setDatingQ] = useState('');
  const [datingPage, setDatingPage] = useState(1);
  const [loadingDating, setLoadingDating] = useState(false);

  // 内容举报处理台：三处举报汇总，可按来源与处理状态筛选
  const [reports, setReports] = useState<{
    stats: ReportStats;
    items: ReportTarget[];
    total: number;
    page: number;
  } | null>(null);
  const [reportKind, setReportKind] = useState<'all' | 'drift' | 'wish' | 'dating'>('all');
  const [reportStatus, setReportStatus] = useState<'pending' | 'removed' | 'dismissed' | 'all'>(
    'pending',
  );
  const [reportQ, setReportQ] = useState('');
  const [reportPage, setReportPage] = useState(1);
  const [loadingReports, setLoadingReports] = useState(false);

  // 协议管理：两份协议各自版本化，保存即追加新版本
  const [agreements, setAgreements] = useState<AgreementDoc[] | null>(null);
  const [agreementKind, setAgreementKind] = useState<'privacy' | 'terms'>('privacy');
  const [agreementDraft, setAgreementDraft] = useState('');
  const [agreementNote, setAgreementNote] = useState('');
  const [agreementMode, setAgreementMode] = useState<'edit' | 'preview'>('edit');
  const [viewVersion, setViewVersion] = useState<number | null>(null);
  const [restoreConfirm, setRestoreConfirm] = useState<number | null>(null);
  const [loadingAgreement, setLoadingAgreement] = useState(false);
  const [savingAgreement, setSavingAgreement] = useState(false);

  const [userQ, setUserQ] = useState('');
  const [userType, setUserType] = useState<'all' | 'guest' | 'registered'>('all');
  const [userStatus, setUserStatus] = useState<'all' | 'normal' | 'banned'>('all');
  const [userPage, setUserPage] = useState(1);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userTotal, setUserTotal] = useState(0);
  const [loadingUsers, setLoadingUsers] = useState(false);

  const [msgQ, setMsgQ] = useState('');
  const [convPage, setConvPage] = useState(1);
  const [convList, setConvList] = useState<AdminConversation[]>([]);
  const [convTotal, setConvTotal] = useState(0);
  const [loadingConvs, setLoadingConvs] = useState(false);
  // 仅触发预警的群可展开查看完整会话内容
  const [expandedConvId, setExpandedConvId] = useState<string | null>(null);
  const [convMessages, setConvMessages] = useState<Record<string, ConvMessage[]>>({});
  const [loadingConvId, setLoadingConvId] = useState<string | null>(null);

  const [logPage, setLogPage] = useState(1);
  const [logs, setLogs] = useState<LoginLog[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logUser, setLogUser] = useState<AdminUser | null>(null);

  // 重置密码弹窗
  const [resetUser, setResetUser] = useState<AdminUser | null>(null);
  const [resetPwd, setResetPwd] = useState('');
  const [resetSaving, setResetSaving] = useState(false);

  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  // 封禁群二次确认：确认后才真正调用封禁接口
  const [banConfirm, setBanConfirm] = useState<{ id: string; name: string } | null>(null);
  const [banSubmitting, setBanSubmitting] = useState(false);
  // 发布/修改群公告（景天大群公告只能由后台发布）
  const [announcementConv, setAnnouncementConv] = useState<AdminConversation | null>(null);
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [announcementSaving, setAnnouncementSaving] = useState(false);
  const [alertCounts, setAlertCounts] = useState({ normal: 0, danger: 0, extreme: 0, political: 0 });

  // 反馈举报
  const [fbPage, setFbPage] = useState(1);
  const [fbList, setFbList] = useState<FeedbackItem[]>([]);
  const [fbTotal, setFbTotal] = useState(0);
  const [fbPending, setFbPending] = useState(0);
  const [fbStatus, setFbStatus] = useState<'all' | 'pending' | 'replied'>('all');
  const [loadingFeedback, setLoadingFeedback] = useState(false);
  const [fbReplies, setFbReplies] = useState<Record<string, string>>({});
  const [fbReplyingId, setFbReplyingId] = useState<string | null>(null);

  // 自定义屏蔽词
  const [bwList, setBwList] = useState<BlockedWord[]>([]);
  const [bwSystem, setBwSystem] = useState<string[]>([]);
  const [bwSystemQuery, setBwSystemQuery] = useState('');
  const [bwInput, setBwInput] = useState('');
  const [loadingWords, setLoadingWords] = useState(false);
  const [savingWord, setSavingWord] = useState(false);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editingWordValue, setEditingWordValue] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  // 机器人设置
  const [bot, setBot] = useState<BotSettings | null>(null);
  const [loadingBot, setLoadingBot] = useState(false);
  const [savingBot, setSavingBot] = useState(false);

  // 陪聊机器人（群冷场兜底）：开关 + 启动数量 + 人设名单
  const [ambientEnabled, setAmbientEnabled] = useState(false);
  const [ambientCount, setAmbientCount] = useState(0);
  const [ambientIdle, setAmbientIdle] = useState(25);
  const [personaDraft, setPersonaDraft] = useState<PersonaDraft[]>([]);
  const [personaStyles, setPersonaStyles] = useState<PersonaStyleOption[]>([]);
  const [ambientDirty, setAmbientDirty] = useState(false);
  const [savingAmbient, setSavingAmbient] = useState(false);
  const [testingAmbient, setTestingAmbient] = useState(false);
  const [newPersonaName, setNewPersonaName] = useState('');

  function flash(type: ToastKind, text: string) {
    const id = ++toastSeq.current;
    // 最多同时挂四条，再多就把最早的挤掉，避免堆满屏幕
    setToasts((prev) => [...prev.slice(-3), { id, kind: type, text }]);
  }

  function handleUnauthorized(res: Response) {
    if (res.status === 401) {
      router.replace('/admin/login');
      return true;
    }
    return false;
  }

  async function loadStats() {
    const res = await fetch('/api/admin/stats');
    if (handleUnauthorized(res)) return;
    if (res.ok) setStats(await res.json());
  }

  async function loadUsers(
    page = userPage,
    q = userQ,
    type: 'all' | 'guest' | 'registered' = userType,
    status: 'all' | 'normal' | 'banned' = userStatus,
  ) {
    setLoadingUsers(true);
    const params = new URLSearchParams({
      q,
      page: String(page),
      ...(type !== 'all' ? { type } : {}),
      ...(status !== 'all' ? { status } : {}),
    });
    const res = await fetch(`/api/admin/users?${params.toString()}`);
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingUsers(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载用户失败');
      return;
    }
    setUsers(data.users ?? []);
    setUserTotal(data.total ?? 0);
    setUserPage(data.page ?? page);
  }

  async function loadConversations(page = convPage, q = msgQ) {
    setLoadingConvs(true);
    const res = await fetch(
      `/api/admin/conversations?q=${encodeURIComponent(q)}&page=${page}`,
    );
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingConvs(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载群会话失败');
      return;
    }
    setConvList(data.conversations ?? []);
    setConvTotal(data.total ?? 0);
    setConvPage(data.page ?? page);
    setExpandedConvId(null);
  }

  // 展开预警群的完整会话内容（仅预警群可取证）
  async function toggleConvMessages(conv: AdminConversation) {
    if (expandedConvId === conv.id) {
      setExpandedConvId(null);
      return;
    }
    setExpandedConvId(conv.id);
    if (convMessages[conv.id]) return;
    setLoadingConvId(conv.id);
    const res = await fetch(
      `/api/admin/messages?conversationId=${encodeURIComponent(conv.id)}`,
    );
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingConvId(null);
    if (!res.ok) {
      flash('error', data.error ?? '加载会话内容失败');
      return;
    }
    setConvMessages((prev) => ({ ...prev, [conv.id]: data.messages ?? [] }));
  }

  async function loadLogs(page = logPage, userId = logUser?.id ?? '') {
    setLoadingLogs(true);
    const res = await fetch(
      `/api/admin/login-logs?userId=${encodeURIComponent(userId)}&page=${page}`,
    );
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingLogs(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载登录日志失败');
      return;
    }
    setLogs(data.logs ?? []);
    setLogTotal(data.total ?? 0);
    setLogPage(data.page ?? page);
  }

  function openLogs(user: AdminUser) {
    setLogUser(user);
    setLogs([]);
    setLogTotal(0);
    setLogPage(1);
    loadLogs(1, user.id);
  }


  async function handleLogout() {
    await fetch('/api/admin/login', { method: 'DELETE' });
    router.replace('/admin/login');
  }

  async function toggleBan(user: AdminUser) {
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: user.id, banned: !user.banned }),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      if (!user.banned) {
        const ips: string[] = Array.isArray(data.bannedIps) ? data.bannedIps : [];
        flash(
          'success',
          ips.length > 0
            ? `已封禁用户，并同步封禁其 IP ${data.days ?? 3} 天（${ips.join('、')}）`
            : '已封禁用户（该用户暂无登录 IP 记录，未封禁 IP）',
        );
      } else {
        flash('success', '已解封用户，同时解除其 IP 封禁');
      }
      await Promise.all([loadUsers(userPage, userQ), loadStats()]);
    } else {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '操作失败');
    }
  }

  // 危险操作统一走这里的确认卡片，不再用浏览器原生 confirm
  function askConfirm(
    text: string,
    onConfirm: () => void | Promise<void>,
    opts?: { confirmLabel?: string; danger?: boolean },
  ) {
    setConfirmAsk({
      text,
      onConfirm,
      confirmLabel: opts?.confirmLabel ?? '确定',
      danger: opts?.danger ?? false,
    });
  }

  async function deleteUser(user: AdminUser) {
    askConfirm(
      `确定删除用户「${user.name}」？该操作不可恢复。`,
      async () => {
        const res = await fetch(`/api/admin/users?id=${encodeURIComponent(user.id)}`, {
          method: 'DELETE',
        });
        if (handleUnauthorized(res)) return;
        if (res.ok) {
          flash('success', '用户已删除');
          const nextPage = users.length === 1 && userPage > 1 ? userPage - 1 : userPage;
          await Promise.all([loadUsers(nextPage, userQ), loadStats()]);
        } else {
          const data = await res.json().catch(() => ({}));
          flash('error', data.error ?? '删除失败');
        }
      },
      { confirmLabel: '删除', danger: true },
    );
  }

  function openResetPassword(user: AdminUser) {
    setResetUser(user);
    setResetPwd('');
  }

  async function submitResetPassword() {
    if (!resetUser || resetSaving) return;
    const passwordError = validatePassword(resetPwd);
    if (passwordError) {
      flash('error', passwordError);
      return;
    }

    setResetSaving(true);
    try {
      const res = await fetch('/api/admin/users/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: resetUser.id, password: resetPwd }),
      });
      if (handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        flash('success', `已重置「${resetUser.name}」的密码`);
        setResetUser(null);
        setResetPwd('');
      } else {
        flash('error', data.error ?? '重置失败');
      }
    } finally {
      setResetSaving(false);
    }
  }

  async function loadAlerts() {
    const res = await fetch('/api/admin/alerts');
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return;
    setAlerts(data.alerts ?? []);
    setAlertCounts(data.counts ?? { normal: 0, danger: 0, extreme: 0, political: 0 });
  }

  async function dismissAlert(alert: AlertItem) {
    const res = await fetch('/api/admin/alerts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: alert.id }),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      setAlerts((prev) => prev.filter((a) => a.id !== alert.id));
      setAlertCounts((prev) => ({
        ...prev,
        [alert.severity]: Math.max(0, prev[alert.severity] - 1),
      }));
    } else {
      flash('error', '操作失败');
    }
  }

  async function updateGroupBan(id: string, banned: boolean) {
    const res = await fetch('/api/admin/conversations', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, banned }),
    });
    if (handleUnauthorized(res)) return;
    if (res.ok) {
      flash('success', banned ? '已封禁群聊' : '已解封群聊');
      await Promise.all([loadAlerts(), loadConversations(convPage, msgQ)]);
    } else {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '操作失败');
    }
  }

  // 封禁需先弹窗确认；解封无需二次确认
  function requestGroupBan(id: string, name: string | null) {
    setBanConfirm({ id, name: name ?? '未命名群聊' });
  }

  async function confirmGroupBan() {
    if (!banConfirm || banSubmitting) return;
    setBanSubmitting(true);
    try {
      await updateGroupBan(banConfirm.id, true);
      setBanConfirm(null);
    } finally {
      setBanSubmitting(false);
    }
  }

  function banGroupFromAlert(alert: AlertItem) {
    if (alert.banned) {
      void updateGroupBan(alert.conversationId, false);
    } else {
      requestGroupBan(alert.conversationId, alert.conversationName);
    }
  }

  function toggleGroupBan(conv: AdminConversation) {
    if (conv.banned) {
      void updateGroupBan(conv.id, false);
    } else {
      requestGroupBan(conv.id, conv.name);
    }
  }

  // 打开公告编辑：带入已有公告内容
  function openAnnouncement(conv: AdminConversation) {
    setAnnouncementConv(conv);
    setAnnouncementDraft(conv.announcement?.content ?? '');
  }

  // 发布 / 更新群公告（每个群仅保留一条）
  async function saveAnnouncement() {
    if (!announcementConv || announcementSaving) return;
    const content = announcementDraft.trim();
    if (!content) {
      flash('error', '公告内容不能为空');
      return;
    }
    setAnnouncementSaving(true);
    try {
      const res = await fetch('/api/admin/conversations', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: announcementConv.id, announcement: content }),
      });
      const data = await res.json().catch(() => ({}));
      if (handleUnauthorized(res)) return;
      if (!res.ok) {
        flash('error', data.error ?? '发布公告失败');
        return;
      }
      flash('success', '公告已发布，群内右上角可查看');
      setAnnouncementConv(null);
      loadConversations(convPage, msgQ);
    } finally {
      setAnnouncementSaving(false);
    }
  }

  // 当前选中的协议与正在查看的历史版本（派生值，避免在 JSX 里写临时变量）
  const currentAgreementDoc = agreements?.find((d) => d.kind === agreementKind) ?? null;
  const viewedAgreement =
    viewVersion !== null
      ? (currentAgreementDoc?.history.find((h) => h.version === viewVersion) ?? null)
      : null;

  async function loadAgreements(selectKind?: 'privacy' | 'terms') {
    setLoadingAgreement(true);
    const res = await fetch('/api/admin/agreements');
    if (handleUnauthorized(res)) {
      setLoadingAgreement(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingAgreement(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载协议失败');
      return;
    }
    const list = (data.agreements ?? []) as AgreementDoc[];
    setAgreements(list);
    const doc = list.find((d) => d.kind === (selectKind ?? agreementKind)) ?? list[0];
    if (doc) {
      setAgreementKind(doc.kind);
      setAgreementDraft(doc.content);
      setAgreementMode('edit');
      setViewVersion(null);
      setRestoreConfirm(null);
    }
  }

  function selectAgreement(kind: 'privacy' | 'terms') {
    const doc = agreements?.find((d) => d.kind === kind);
    setAgreementKind(kind);
    setAgreementDraft(doc?.content ?? '');
    setAgreementNote('');
    setAgreementMode('edit');
    setViewVersion(null);
    setRestoreConfirm(null);
  }

  async function saveAgreement() {
    if (savingAgreement) return;
    if (agreementDraft.trim().length < 50) {
      flash('error', '正文太短了，至少 50 个字');
      return;
    }
    setSavingAgreement(true);
    try {
      const res = await fetch(`/api/admin/agreements/${agreementKind}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: agreementDraft, note: agreementNote }),
      });
      const data = await res.json().catch(() => ({}));
      if (handleUnauthorized(res)) return;
      if (!res.ok) {
        flash('error', data.error ?? '保存失败');
        return;
      }
      flash('success', `已发布 v${data.version}，新注册的用户会记录这个版本`);
      setAgreementNote('');
      await loadAgreements();
    } finally {
      setSavingAgreement(false);
    }
  }

  async function restoreAgreement(version: number) {
    const res = await fetch(`/api/admin/agreements/${agreementKind}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restoreVersion: version }),
    });
    const data = await res.json().catch(() => ({}));
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      flash('error', data.error ?? '恢复失败');
      return;
    }
    flash('success', `已把 v${version} 的内容发布为 v${data.version}`);
    setRestoreConfirm(null);
    await loadAgreements();
  }

  function switchTab(next: AdminTab) {
    setTab(next);
    setSideOpen(false);
    if (next === 'overview') {
      loadStats();
      loadAlerts();
      loadDigest();
      loadToday();
      loadFeatures();
      loadReports(1, 'all', 'pending', '');
    } else if (next === 'users') loadUsers(userPage, userQ);
    else if (next === 'analytics') loadAnalytics(analyticsDays);
    else if (next === 'feedback') loadFeedback(fbPage, fbStatus);
    else if (next === 'words') loadBlockedWords();
    else if (next === 'drift') loadDrift(1);
    else if (next === 'wish') loadWish(1);
    else if (next === 'dating') loadDating(1);
    else if (next === 'tacit') loadTacit();
    else if (next === 'reports') loadReports(1);
    else if (next === 'agreement') loadAgreements();
    else if (next === 'bot' || next === 'ambient') loadBot();
    else {
      loadConversations(convPage, msgQ);
      loadAlerts();
    }
  }

  // 功能总开关：进后台拉一次，三页共用同一份状态
  async function loadFeatures() {
    const res = await fetch('/api/admin/features');
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (res.ok) setFeatures(parseFeatureFlags(data.features));
  }

  async function toggleFeature(key: FeatureKey) {
    if (featureBusy) return;
    const next = !features[key];
    setFeatureBusy(key);
    // 先动 UI 再等接口：开关要跟手，失败再回滚
    setFeatures((prev) => ({ ...prev, [key]: next }));
    try {
      const res = await fetch('/api/admin/features', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [key]: next }),
      });
      if (handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeatures((prev) => ({ ...prev, [key]: !next }));
        flash('error', data.error ?? '切换失败');
        return;
      }
      setFeatures(parseFeatureFlags(data.features));
      flash('success', `${FEATURE_LABELS[key]}已${next ? '开启' : '关闭'}`);
    } catch {
      setFeatures((prev) => ({ ...prev, [key]: !next }));
      flash('error', '网络异常，开关未保存');
    } finally {
      setFeatureBusy(null);
    }
  }

  async function loadTacit() {
    setLoadingTacit(true);
    try {
      const res = await fetch('/api/admin/tacit');
      if (handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        flash('error', data.error ?? '加载默契测验设置失败');
        return;
      }
      setTacitAdmin({
        enabled: !!data.enabled,
        questions: Number(data.config?.questions ?? 8),
        categories: (data.config?.categories ?? {}) as Record<string, boolean>,
        stats: data.stats ?? { total: 0, completed: 0, todayCreated: 0, todayCompleted: 0 },
      });
    } catch {
      flash('error', '网络异常，设置没加载出来');
    } finally {
      setLoadingTacit(false);
    }
  }

  // 分类开关：至少留一个，全关掉等于功能不可用
  async function toggleTacitCategory(key: string) {
    if (!tacitAdmin || tacitBusy) return;
    const next = !tacitAdmin.categories[key];
    const enabledCount = Object.values(tacitAdmin.categories).filter(Boolean).length;
    if (!next && enabledCount <= 1) {
      flash('error', '至少留一个分类，否则就没有题可出了');
      return;
    }
    setTacitBusy(true);
    setTacitAdmin((prev) =>
      prev ? { ...prev, categories: { ...prev.categories, [key]: next } } : prev,
    );
    try {
      const res = await fetch('/api/admin/tacit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ categories: { [key]: next } }),
      });
      if (handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTacitAdmin((prev) =>
          prev ? { ...prev, categories: { ...prev.categories, [key]: !next } } : prev,
        );
        flash('error', data.error ?? '保存失败');
        return;
      }
      if (data.config?.categories) {
        setTacitAdmin((prev) => (prev ? { ...prev, categories: data.config.categories } : prev));
      }
    } catch {
      setTacitAdmin((prev) =>
        prev ? { ...prev, categories: { ...prev.categories, [key]: !next } } : prev,
      );
      flash('error', '网络异常，开关未保存');
    } finally {
      setTacitBusy(false);
    }
  }

  async function setTacitQuestions(count: number) {
    if (!tacitAdmin || tacitBusy || tacitAdmin.questions === count) return;
    setTacitBusy(true);
    const prevCount = tacitAdmin.questions;
    setTacitAdmin((prev) => (prev ? { ...prev, questions: count } : prev));
    try {
      const res = await fetch('/api/admin/tacit', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questions: count }),
      });
      if (handleUnauthorized(res)) return;
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setTacitAdmin((prev) => (prev ? { ...prev, questions: prevCount } : prev));
        flash('error', data.error ?? '保存失败');
        return;
      }
      flash('success', `每卷改为 ${count} 道题`);
    } catch {
      setTacitAdmin((prev) => (prev ? { ...prev, questions: prevCount } : prev));
      flash('error', '网络异常，设置未保存');
    } finally {
      setTacitBusy(false);
    }
  }

  // 概览用：7 天趋势 + 今日数字，失败就静默留空，不弹提示打扰
  async function loadDigest() {
    const res = await fetch('/api/admin/analytics?days=7');
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (res.ok) setDigest(data as AdminAnalytics);
  }

  // 今日运营快照：四个维度的今日 / 昨日 / 近 7 天，失败同样静默
  async function loadToday() {
    setLoadingToday(true);
    const res = await fetch('/api/admin/today');
    if (handleUnauthorized(res)) {
      setLoadingToday(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingToday(false);
    if (res.ok) setTodaySnapshot(data as TodaySnapshot);
  }

  async function loadAnalytics(days = analyticsDays) {
    setAnalyticsDays(days);
    setLoadingAnalytics(true);
    const res = await fetch(`/api/admin/analytics?days=${days}`);
    if (handleUnauthorized(res)) {
      setLoadingAnalytics(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingAnalytics(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载运营数据失败');
      return;
    }
    setAnalytics(data as AdminAnalytics);
  }

  // 漂流瓶：默认按「举报数」排序，待处理的排在最前面
  async function loadDrift(
    page = driftPage,
    status = driftStatus,
    review = driftReview,
    q = driftQ,
  ) {
    setLoadingDrift(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(review === 'pending' ? { pending: '1' } : {}),
      ...(review === 'handled' ? { handled: '1' } : {}),
      ...(q ? { q } : {}),
    });
    const res = await fetch(`/api/admin/drift?${params.toString()}`);
    if (handleUnauthorized(res)) {
      setLoadingDrift(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingDrift(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载漂流瓶失败');
      return;
    }
    setDrift({ stats: data.stats, items: data.items ?? [], page: data.page ?? page });
    setDriftPage(page);
    setDriftStatus(status);
    setDriftReview(review);
    setDriftQ(q);
  }

  async function driftAction(id: string, action: 'remove' | 'restore') {
    const res = await fetch('/api/admin/drift', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      flash('error', data.error ?? '操作失败');
      return;
    }
    flash('success', action === 'remove' ? '已下架，作者与回信记录保留' : '已恢复');
    await loadDrift(driftPage);
  }

  async function driftBanAuthor(authorId: number, name: string) {
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: authorId, banned: true }),
    });
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '封禁失败');
      return;
    }
    flash('success', `已封禁 ${name}，其 IP 一并封禁 3 天`);
    await Promise.all([loadDrift(driftPage), loadStats()]);
  }


  async function loadWish(
    page = wishPage,
    status = wishStatus,
    review = wishReview,
    q = wishQ,
  ) {
    setLoadingWish(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(review === 'pending' ? { pending: '1' } : {}),
      ...(review === 'handled' ? { handled: '1' } : {}),
      ...(q ? { q } : {}),
    });
    const res = await fetch(`/api/admin/wish?${params.toString()}`);
    if (handleUnauthorized(res)) {
      setLoadingWish(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingWish(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载许愿墙失败');
      return;
    }
    setWish({ stats: data.stats, items: data.items ?? [], page: data.page ?? page });
    setWishPage(page);
    setWishStatus(status);
    setWishReview(review);
    setWishQ(q);
  }

  async function wishAction(id: string, action: 'remove' | 'restore') {
    const res = await fetch('/api/admin/wish', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      flash('error', data.error ?? '操作失败');
      return;
    }
    flash('success', action === 'remove' ? '已下架，作者与回应记录保留' : '已恢复');
    await loadWish(wishPage);
  }

  async function wishBanAuthor(authorId: number, name: string) {
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: authorId, banned: true }),
    });
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '封禁失败');
      return;
    }
    flash('success', `已封禁 ${name}，其 IP 一并封禁 3 天`);
    await Promise.all([loadWish(wishPage), loadStats()]);
  }

  async function loadDating(
    page = datingPage,
    status = datingStatus,
    review = datingReview,
    q = datingQ,
  ) {
    setLoadingDating(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(review === 'pending' ? { pending: '1' } : {}),
      ...(review === 'handled' ? { handled: '1' } : {}),
      ...(q ? { q } : {}),
    });
    const res = await fetch(`/api/admin/dating?${params.toString()}`);
    if (handleUnauthorized(res)) {
      setLoadingDating(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingDating(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载同频资料失败');
      return;
    }
    setDating({ stats: data.stats, items: data.items ?? [], page: data.page ?? page });
    setDatingPage(page);
    setDatingStatus(status);
    setDatingReview(review);
    setDatingQ(q);
  }

  async function datingAction(id: string, action: 'remove' | 'restore') {
    const res = await fetch('/api/admin/dating', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      flash('error', data.error ?? '操作失败');
      return;
    }
    flash('success', action === 'remove' ? '已下架，资料与举报记录都保留' : '已恢复展示');
    await loadDating(datingPage);
  }

  async function datingBanAuthor(authorId: number, name: string) {
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: authorId, banned: true }),
    });
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '封禁失败');
      return;
    }
    flash('success', `已封禁 ${name}，其 IP 一并封禁 3 天`);
    await Promise.all([loadDating(datingPage), loadStats()]);
  }

  async function loadReports(
    page = reportPage,
    kind = reportKind,
    status = reportStatus,
    q = reportQ,
  ) {
    setLoadingReports(true);
    const params = new URLSearchParams({
      type: kind,
      status,
      page: String(page),
      ...(q ? { q } : {}),
    });
    const res = await fetch(`/api/admin/reports?${params.toString()}`);
    if (handleUnauthorized(res)) {
      setLoadingReports(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingReports(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载举报失败');
      return;
    }
    setReports({ stats: data.stats, items: data.items ?? [], total: data.total ?? 0, page: data.page ?? page });
    setReportPage(page);
    setReportKind(kind);
    setReportStatus(status);
    setReportQ(q);
  }

  // 举报处置：remove 下架并结案 / dismiss 忽略并恢复展示 / restore 恢复展示
  function reportAction(item: ReportTarget, action: 'remove' | 'dismiss' | 'restore') {
    const label = REPORT_KIND_LABEL[item.kind];
    const hints: Record<typeof action, string> = {
      remove: `确定下架这条${label}内容？该内容 ${item.pendingCount} 条待处理举报会一并结案。`,
      dismiss: `确定忽略这些举报？内容会恢复展示，举报记录保留为「已忽略」。`,
      restore: `确定恢复展示这条${label}内容？`,
    };
    askConfirm(
      hints[action],
      () => runReportAction(item, action),
      {
        confirmLabel: action === 'remove' ? '下架' : action === 'dismiss' ? '忽略举报' : '恢复展示',
        danger: action === 'remove',
      },
    );
  }

  async function runReportAction(item: ReportTarget, action: 'remove' | 'dismiss' | 'restore') {
    const res = await fetch('/api/admin/reports', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: item.kind, id: item.id, action }),
    });
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      flash('error', data.error ?? '操作失败');
      return;
    }
    flash(
      'success',
      action === 'remove'
        ? '已下架，举报已结案，原始记录保留'
        : action === 'dismiss'
          ? '已忽略举报，内容恢复展示'
          : '已恢复展示',
    );
    await loadReports(reportPage);
  }

  async function reportBanAuthor(authorId: number, name: string) {
    const res = await fetch('/api/admin/users', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: authorId, banned: true }),
    });
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '封禁失败');
      return;
    }
    flash('success', `已封禁 ${name}，其 IP 一并封禁 3 天`);
    await Promise.all([loadReports(reportPage), loadStats()]);
  }

  async function loadBot() {
    setLoadingBot(true);
    const res = await fetch('/api/admin/bot');
    if (handleUnauthorized(res)) {
      setLoadingBot(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setLoadingBot(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载机器人设置失败');
      return;
    }
    applyBotPayload(data as BotSettings & AmbientPayload);
  }

  // 把接口返回的陪聊配置灌进本地草稿（保存成功后也走这里）
  function applyBotPayload(data: BotSettings & AmbientPayload) {
    setBot(data as BotSettings);
    setAmbientEnabled(Boolean(data.ambientEnabled));
    setAmbientCount(Number(data.ambientCount ?? 0));
    setAmbientIdle(Number(data.ambientIdleMinutes ?? 25));
    if (Array.isArray(data.styles)) setPersonaStyles(data.styles);
    if (Array.isArray(data.personas)) {
      setPersonaDraft(
        data.personas.map((p) => ({
          id: p.id,
          name: p.name,
          style: p.style,
          enabled: p.enabled !== false,
        })),
      );
    }
    setAmbientDirty(false);
  }

  function touchPersona(index: number, patch: Partial<PersonaDraft>) {
    setPersonaDraft((prev) => prev.map((p, i) => (i === index ? { ...p, ...patch } : p)));
    setAmbientDirty(true);
  }

  function addPersona() {
    const name = newPersonaName.trim();
    if (!name) return;
    if (personaDraft.length >= AMBIENT_COUNT_MAX) {
      flash('error', `最多只能有 ${AMBIENT_COUNT_MAX} 个陪聊机器人`);
      return;
    }
    if (personaDraft.some((p) => p.name.trim() === name)) {
      flash('error', `名称重复：「${name}」`);
      return;
    }
    if (name.length > PERSONA_NAME_MAX) {
      flash('error', `名称最多 ${PERSONA_NAME_MAX} 个字`);
      return;
    }
    setPersonaDraft((prev) => [...prev, { name, style: 'warm', enabled: true }]);
    setNewPersonaName('');
    setAmbientDirty(true);
  }

  function removePersona(index: number) {
    setPersonaDraft((prev) => prev.filter((_, i) => i !== index));
    setAmbientDirty(true);
  }

  // 保存陪聊配置：开关 / 数量 / 冷场阈值 / 人设名单一次性提交
  async function saveAmbient() {
    if (savingAmbient) return;
    for (const p of personaDraft) {
      const name = p.name.trim();
      if (!name) {
        flash('error', '机器人名称不能为空');
        return;
      }
      if (name.length > PERSONA_NAME_MAX) {
        flash('error', `名称最多 ${PERSONA_NAME_MAX} 个字：「${name}」`);
        return;
      }
    }
    const names = personaDraft.map((p) => p.name.trim());
    if (new Set(names).size !== names.length) {
      flash('error', '机器人名称不能重复');
      return;
    }

    setSavingAmbient(true);
    const res = await fetch('/api/admin/bot', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ambientEnabled,
        ambientCount,
        ambientIdleMinutes: ambientIdle,
        personas: personaDraft.map((p) => ({
          id: p.id,
          name: p.name.trim(),
          style: p.style,
          enabled: p.enabled,
        })),
      }),
    });
    if (handleUnauthorized(res)) {
      setSavingAmbient(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setSavingAmbient(false);
    if (!res.ok) {
      flash('error', data.error ?? '保存陪聊设置失败');
      return;
    }
    applyBotPayload(data as BotSettings & AmbientPayload);
    flash(
      'success',
      ambientEnabled && ambientCount > 0
        ? `已保存，${ambientCount} 个陪聊机器人已上岗`
        : '已保存，陪聊机器人当前不发言',
    );
  }

  async function toggleBot(key: keyof BotSettings) {
    if (!bot || savingBot) return;
    const next = { ...bot, [key]: !bot[key] };
    const previous = bot;
    setBot(next);
    setSavingBot(true);

    const res = await fetch('/api/admin/bot', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [key]: next[key] }),
    });
    if (handleUnauthorized(res)) {
      setSavingBot(false);
      return;
    }

    const data = await res.json().catch(() => ({}));
    setSavingBot(false);

    if (!res.ok) {
      setBot(previous);
      flash('error', data.error ?? '保存失败');
      return;
    }
    setBot(data as BotSettings);
  }

  // 立即跑一轮扫描：不用等 60 秒定时器，保存后可当场验证效果
  async function tryAmbientTick() {
    if (testingAmbient) return;
    setTestingAmbient(true);
    const res = await fetch('/api/admin/bot/tick', { method: 'POST' });
    if (handleUnauthorized(res)) {
      setTestingAmbient(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setTestingAmbient(false);
    if (!res.ok) {
      flash('error', data.error ?? '试跑失败');
      return;
    }
    flash('success', `已扫描 ${data.scanned ?? 0} 个群：${data.message ?? '完成'}`);
  }

  async function loadFeedback(page = fbPage, status: 'all' | 'pending' | 'replied' = fbStatus) {
    setLoadingFeedback(true);
    setFbStatus(status);
    const res = await fetch(
      `/api/admin/feedback?status=${status}&page=${page}`,
    );
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingFeedback(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载反馈失败');
      return;
    }
    setFbList(data.items ?? []);
    setFbTotal(data.total ?? 0);
    setFbPending(data.pendingCount ?? 0);
    setFbPage(data.page ?? page);
  }

  async function loadBlockedWords() {
    setLoadingWords(true);
    const res = await fetch('/api/admin/blocked-words');
    if (handleUnauthorized(res)) return;
    const data = await res.json().catch(() => ({}));
    setLoadingWords(false);
    if (!res.ok) {
      flash('error', data.error ?? '加载屏蔽词失败');
      return;
    }
    setBwList(data.words ?? []);
    setBwSystem(data.systemWords ?? []);
  }

  async function addBlockedWord() {
    const word = bwInput.trim();
    if (!word) {
      flash('error', '请输入屏蔽词');
      return;
    }
    if (savingWord) return;
    setSavingWord(true);
    const res = await fetch('/api/admin/blocked-words', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ word }),
    });
    if (handleUnauthorized(res)) {
      setSavingWord(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setSavingWord(false);
    if (!res.ok) {
      flash('error', data.error ?? '添加失败');
      return;
    }
    setBwInput('');
    flash('success', `已添加屏蔽词「${word}」`);
    await loadBlockedWords();
  }

  function startEditWord(item: BlockedWord) {
    setEditingWordId(item.id);
    setEditingWordValue(item.word);
  }

  async function saveBlockedWord() {
    if (!editingWordId || savingEdit) return;
    const word = editingWordValue.trim();
    if (!word) {
      flash('error', '请输入屏蔽词');
      return;
    }
    setSavingEdit(true);
    const res = await fetch('/api/admin/blocked-words', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: editingWordId, word }),
    });
    if (handleUnauthorized(res)) {
      setSavingEdit(false);
      return;
    }
    const data = await res.json().catch(() => ({}));
    setSavingEdit(false);
    if (!res.ok) {
      flash('error', data.error ?? '修改失败');
      return;
    }
    setBwList((prev) =>
      prev.map((item) =>
        item.id === editingWordId ? { ...item, word: data.word.word } : item,
      ),
    );
    setEditingWordId(null);
    setEditingWordValue('');
    flash('success', `已修改为「${word}」`);
  }

  async function deleteBlockedWord(item: BlockedWord) {
    const res = await fetch(
      `/api/admin/blocked-words?id=${encodeURIComponent(item.id)}`,
      { method: 'DELETE' },
    );
    if (handleUnauthorized(res)) return;
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '删除失败');
      return;
    }
    setBwList((prev) => prev.filter((w) => w.id !== item.id));
    flash('success', `已删除屏蔽词「${item.word}」`);
  }

  async function replyFeedback(item: FeedbackItem) {
    const reply = (fbReplies[item.id] ?? '').trim();
    if (!reply) {
      flash('error', '请填写回复内容');
      return;
    }
    if (fbReplyingId) return;
    setFbReplyingId(item.id);
    const res = await fetch('/api/admin/feedback', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, reply }),
    });
    if (handleUnauthorized(res)) return;
    setFbReplyingId(null);
    if (res.ok) {
      flash('success', '已回复');
      setFbReplies((prev) => ({ ...prev, [item.id]: '' }));
      await loadFeedback(fbPage, fbStatus);
    } else {
      const data = await res.json().catch(() => ({}));
      flash('error', data.error ?? '回复失败');
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch('/api/admin/me');
      const data = await res.json().catch(() => ({ admin: false }));
      if (!active) return;
      if (!data.admin) {
        router.replace('/admin/login');
        return;
      }
      setReady(true);
      loadStats();
      loadUsers(1, '');
      loadAlerts();
      loadDigest();
      loadToday();
      // 三个功能页顶部的总开关要一进后台就是真实状态
      loadFeatures();
      // 举报角标要在导航上直接可见，进后台就把待处理数拉一次
      loadReports(1, 'all', 'pending', '');
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  // 换页回到顶部：长表格滚到底再切页时，不该停在上一页的中间
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [tab]);

  // 手机抽屉和确认卡片都支持 Esc 关掉
  useEffect(() => {
    if (!sideOpen && !confirmAsk) return;
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      if (confirmAsk && !confirmBusy) setConfirmAsk(null);
      else if (sideOpen) setSideOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [sideOpen, confirmAsk, confirmBusy]);

  if (!ready) {
    return (
      <div className="night-ui night-shell min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 text-flame animate-spin" />
      </div>
    );
  }

  const userTotalPages = Math.max(1, Math.ceil(userTotal / PAGE_SIZE));
  const convTotalPages = Math.max(1, Math.ceil(convTotal / PAGE_SIZE));
  const logTotalPages = Math.max(1, Math.ceil(logTotal / PAGE_SIZE));
  const fbTotalPages = Math.max(1, Math.ceil(fbTotal / PAGE_SIZE));

  const statCards = [
    { label: '用户总数', value: stats?.users.total ?? 0, icon: <Users className="w-5 h-5" />, color: 'bg-indigo-50 text-indigo-600' },
    { label: '注册用户', value: stats?.users.registered ?? 0, icon: <UserCheck className="w-5 h-5" />, color: 'bg-emerald-50 text-emerald-600' },
    { label: '游客', value: stats?.users.guests ?? 0, icon: <UserX className="w-5 h-5" />, color: 'bg-amber-50 text-amber-600' },
    { label: '群聊数', value: stats?.messages.groups ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-purple-50 text-purple-600' },
    { label: '群消息数', value: stats?.messages.total ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-rose-50 text-rose-600' },
    { label: '图片消息', value: stats?.messages.images ?? 0, icon: <Eye className="w-5 h-5" />, color: 'bg-sky-50 text-sky-600' },
  ];

  // 概览趋势：消息量与新增用户两条线，画法与 hover 都在 TrendLineChart 里
  const ecoTrend = stats?.trend ?? [];
  const regRatio =
    stats && stats.users.registered + stats.users.guests > 0
      ? Math.round(
          (stats.users.registered / (stats.users.registered + stats.users.guests)) * 1000,
        ) / 10
      : 0;

  // 看板辅助：百分比、漏斗与趋势的归一化高度
  const ana = analytics;
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  const maxFunnel = Math.max(1, ana?.funnel[0]?.value ?? 1);

  // 导航角标：有数字才显示，取的是各页自己那份数据的待处理数
  const navBadges: Partial<Record<AdminTab, number>> = {    reports: reports?.stats.pending ?? 0,
    drift: drift?.stats.pending ?? 0,
    wish: wish?.stats.pending ?? 0,
    dating: dating?.stats.pending ?? 0,
    feedback: fbPending,
  };

  // 概览的待办入口：只有真有活儿时才出现，不摆一排 0 占地方
  const pendingTiles = [
    { tab: 'reports' as AdminTab, label: '待处理举报', hint: '三区举报汇总', icon: Flag },
    { tab: 'feedback' as AdminTab, label: '未回反馈', hint: '用户留言与建议', icon: LifeBuoy },
    { tab: 'drift' as AdminTab, label: '待审漂流瓶', hint: '被举报的瓶子', icon: Waves },
    { tab: 'wish' as AdminTab, label: '待审许愿', hint: '被举报的愿望', icon: HeartHandshake },
    { tab: 'dating' as AdminTab, label: '待审资料', hint: '被举报的同频资料', icon: Heart },
  ].filter((tile) => (navBadges[tile.tab] ?? 0) > 0);

  return (
    <div className="night-ui night-shell ff-admin">
      {/* 左侧导航：一级分组可折叠，组内是二级页面；宽屏还能整体收成图标条 */}
      <aside
        className="ff-admin__side"
        data-open={sideOpen ? 'true' : undefined}
        data-collapsed={sideCollapsed ? 'true' : undefined}
      >
        <div className="ff-admin__brand">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={34} height={34} />
          <div className="min-w-0">
            <p className="ff-admin__brand-name">景天管理后台</p>
            <p className="ff-admin__brand-sub">FIREFLY · ADMIN</p>
          </div>
          <button
            type="button"
            onClick={toggleSideCollapsed}
            className="ff-admin__side-toggle"
            aria-label={sideCollapsed ? '展开菜单' : '收起菜单'}
            title={sideCollapsed ? '展开菜单' : '收起菜单'}
            aria-pressed={sideCollapsed}
          >
            {sideCollapsed ? (
              <ChevronsRight className="w-4 h-4" />
            ) : (
              <ChevronsLeft className="w-4 h-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setSideOpen(false)}
            className="ff-admin__brand-close"
            aria-label="收起菜单"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav
          className="ff-admin__nav"
          aria-label="后台导航"
          onMouseDown={(e) => {
            // 菜单项不让鼠标点击抢焦点：聚焦会让滚动容器自动把该项滚进视野，
            // 侧栏一滚动整列文字就跟着上下跳，看起来像布局抖动。键盘 Tab 不受影响。
            if ((e.target as HTMLElement).closest('button')) e.preventDefault();
          }}
        >
          {NAV_GROUPS.map((group) => {
            // 只有一个子项的组不摆「一级标题 + 一个二级」，直接当一个菜单用，少一层点击
            if (group.items.length === 1) {
              const item = group.items[0];
              const Icon = item.icon;
              const badge = navBadges[item.tab] ?? 0;
              const active = tab === item.tab;
              return (
                <div key={group.key} className="ff-admin__group">
                  <button
                    type="button"
                    onClick={() => switchTab(item.tab)}
                    data-active={active ? 'true' : undefined}
                    aria-current={active ? 'page' : undefined}
                    className="ff-admin__item ff-admin__item--solo"
                    title={item.label}
                  >
                    <Icon strokeWidth={1.8} aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                    {badge > 0 && (
                      <span className="ff-admin__badge">{badge > 99 ? '99+' : badge}</span>
                    )}
                  </button>
                </div>
              );
            }

            const open = openGroups[group.key] ?? true;
            const hasBadge = group.items.some((item) => (navBadges[item.tab] ?? 0) > 0);
            return (
              <div key={group.key} className="ff-admin__group">
                <button
                  type="button"
                  onClick={() => setOpenGroups((prev) => ({ ...prev, [group.key]: !open }))}
                  aria-expanded={open}
                  data-open={open ? 'true' : undefined}
                  className="ff-admin__group-btn"
                >
                  <span>{group.label}</span>
                  {!open && hasBadge && <span className="ff-admin__group-hint" aria-hidden="true" />}
                  <ChevronRight aria-hidden="true" />
                </button>

                <div className="ff-admin__sub" data-open={open ? 'true' : undefined}>
                  <div>
                    <div className="ff-admin__sub-inner">
                      {group.items.map((item) => {
                        const Icon = item.icon;
                        const badge = navBadges[item.tab] ?? 0;
                        const active = tab === item.tab;
                        return (
                          <button
                            key={item.tab}
                            type="button"
                            onClick={() => switchTab(item.tab)}
                            data-active={active ? 'true' : undefined}
                            aria-current={active ? 'page' : undefined}
                            className="ff-admin__item"
                            title={item.label}
                          >
                            <Icon strokeWidth={1.8} aria-hidden="true" />
                            <span className="truncate">{item.label}</span>
                            {badge > 0 && (
                              <span className="ff-admin__badge">{badge > 99 ? '99+' : badge}</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </nav>

        <div className="ff-admin__side-foot">
          <ThemeToggle />
          <button type="button" onClick={handleLogout} className="ff-admin__logout">
            <LogOut className="w-4 h-4" />
            退出登录
          </button>
        </div>
      </aside>

      <button
        type="button"
        className="ff-admin__scrim"
        data-open={sideOpen ? 'true' : undefined}
        aria-label="关闭菜单"
        onClick={() => setSideOpen(false)}
      />

      <div className="ff-admin__main">
        <header className="ff-admin__top">
          <button
            type="button"
            className="ff-admin__menu-btn"
            onClick={() => setSideOpen(true)}
            aria-label="打开菜单"
          >
            <Menu className="w-[18px] h-[18px]" strokeWidth={1.8} />
          </button>
          <div className="ff-admin__titles">
            <h1 className="ff-admin__title">{PAGE_META[tab].title}</h1>
            <p className="ff-admin__subtitle">{PAGE_META[tab].subtitle}</p>
          </div>
        </header>

        <main className="ff-admin__content">
          <div className="ff-admin__page" key={tab}>
            {tab === 'overview' && (
              <div className="space-y-6">
                {pendingTiles.length > 0 && (
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
                    {pendingTiles.map((tile) => {
                      const Icon = tile.icon;
                      return (
                        <button
                          key={tile.tab}
                          type="button"
                          onClick={() => switchTab(tile.tab)}
                          title={tile.hint}
                          className="group flex items-center gap-3 rounded-2xl border border-rose-100 bg-white px-4 py-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-md"
                        >
                          <span className="inline-flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-500">
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-lg font-bold leading-tight text-gray-900 tabular-nums">
                              {navBadges[tile.tab]}
                            </span>
                            <span className="block truncate text-xs text-gray-500">{tile.label}</span>
                          </span>
                          <ChevronRight className="ml-auto w-4 h-4 flex-shrink-0 text-gray-300 transition group-hover:text-rose-400" />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* 统计卡片 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 md:gap-4">
          {statCards.map((card) => (
            <div
              key={card.label}
              className="bg-white border border-gray-200 rounded-2xl px-4 py-4 shadow-sm"
            >
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-xl ${card.color}`}>
                {card.icon}
              </div>
              <div className="mt-3 text-2xl font-bold text-gray-900 tabular-nums">{card.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{card.label}</div>
            </div>
          ))}
        </div>

        {/* 今日一览：每条业务线当天的增量，和总量分开看才知道在涨还是在躺 */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <Clock className="w-4 h-4 text-amber-500" />
              今日一览
            </h3>
            <span className="text-[11px] text-gray-400">按本地日切分，每天 0 点归零</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {[
              {
                label: '今日新增用户',
                value: stats?.users.newToday ?? 0,
                note: `其中注册 ${stats?.users.registeredToday ?? 0}`,
              },
              {
                label: '今日群消息',
                value: stats?.messages.today ?? 0,
                note: `发言 ${stats?.messages.speakersToday ?? 0} 人 · 活跃群 ${stats?.messages.activeGroupsToday ?? 0}`,
              },
              {
                label: '今日投放瓶子',
                value: stats?.drift.todayThrows ?? 0,
                note: `捞取 ${stats?.drift.todayFishes ?? 0} · 回信 ${stats?.drift.todayReplies ?? 0}`,
              },
              {
                label: '今日许愿',
                value: stats?.wish.todayWishes ?? 0,
                note: `回应 ${stats?.wish.todayReplies ?? 0}`,
              },
              {
                label: '今日同频发布',
                value: stats?.dating.todayCreated ?? 0,
                note: `留言 ${stats?.dating.todayComments ?? 0}`,
              },
              {
                label: '今日默契测验',
                value: stats?.tacit.today ?? 0,
                note: `出结果 ${stats?.tacit.todayDone ?? 0} · 等作答 ${stats?.tacit.waiting ?? 0}`,
              },
              {
                label: '今日审核预警',
                value: stats?.moderation.alertsToday ?? 0,
                note: `累计待处理 ${stats?.moderation.alertsPending ?? 0}`,
              },
            ].map((row) => (
              <div
                key={row.label}
                className="rounded-2xl border border-gray-200 bg-white px-3.5 py-3 shadow-sm"
              >
                <div className="text-xl font-bold tabular-nums text-gray-900">{row.value}</div>
                <div className="text-xs text-gray-500">{row.label}</div>
                <div className="mt-0.5 truncate text-[11px] text-gray-400">{row.note}</div>
              </div>
            ))}
          </div>
        </div>

        {/* 内容生态：三个大厅各自的家底与转化 */}
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
              <Sparkles className="w-4 h-4 text-amber-500" />
              内容生态
            </h3>
            <span className="text-[11px] text-gray-400">池子有多大、转得动不动，一眼看完</span>
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {[
              {
                title: '漂流瓶',
                Icon: Waves,
                tone: 'bg-sky-50 text-sky-600',
                badge: 'text-sky-600',
                total: stats?.drift.total ?? 0,
                totalLabel: '累计瓶子',
                rows: [
                  ['池中漂着', stats?.drift.pool ?? 0],
                  ['已被捞走', stats?.drift.fished ?? 0],
                  [
                    '捞取率',
                    stats?.drift.fishRate == null ? '—' : `${stats.drift.fishRate}%`,
                  ],
                  ['今日往来消息', stats?.drift.todayThreads ?? 0],
                  ['待处理举报', stats?.drift.reportPending ?? 0],
                ],
              },
              {
                title: '许愿墙',
                Icon: HeartHandshake,
                tone: 'bg-amber-50 text-amber-600',
                badge: 'text-amber-600',
                total: stats?.wish.total ?? 0,
                totalLabel: '累计许愿',
                rows: [
                  ['墙上挂着', stats?.wish.open ?? 0],
                  ['已实现', stats?.wish.done ?? 0],
                  [
                    '实现率',
                    stats?.wish.doneRate == null ? '—' : `${stats.wish.doneRate}%`,
                  ],
                  ['今日愿望 / 回应', `${stats?.wish.todayWishes ?? 0} / ${stats?.wish.todayReplies ?? 0}`],
                  ['待处理举报', stats?.wish.reportPending ?? 0],
                ],
              },
              {
                title: '同频',
                Icon: Heart,
                tone: 'bg-rose-50 text-rose-600',
                badge: 'text-rose-600',
                total: stats?.dating.total ?? 0,
                totalLabel: '累计资料',
                rows: [
                  ['展示中', stats?.dating.open ?? 0],
                  ['男 / 女', `${stats?.dating.gender.male ?? 0} / ${stats?.dating.gender.female ?? 0}`],
                  ['累计留言', stats?.dating.comments ?? 0],
                  [
                    '联系方式待处理',
                    `${stats?.dating.contactPending ?? 0}（已同意 ${stats?.dating.contactApproved ?? 0}）`,
                  ],
                  ['待处理举报', stats?.dating.reportPending ?? 0],
                ],
              },
              {
                title: '默契测验',
                Icon: Puzzle,
                tone: 'bg-violet-50 text-violet-600',
                badge: 'text-violet-600',
                total: stats?.tacit.total ?? 0,
                totalLabel: '累计问卷',
                rows: [
                  ['已出结果', stats?.tacit.done ?? 0],
                  ['等对方作答', stats?.tacit.waiting ?? 0],
                  [
                    '出结果率',
                    stats?.tacit.doneRate == null ? '—' : `${stats.tacit.doneRate}%`,
                  ],
                  ['参与人数', stats?.tacit.participants ?? 0],
                  ['今日新增 / 出结果', `${stats?.tacit.today ?? 0} / ${stats?.tacit.todayDone ?? 0}`],
                ],
              },
            ].map((card) => {
              const Icon = card.Icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex h-8 w-8 items-center justify-center rounded-xl ${card.tone}`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="text-sm font-bold text-gray-900">{card.title}</span>
                    <span className="ml-auto text-right">
                      <span className={`block text-lg font-bold leading-none tabular-nums ${card.badge}`}>
                        {card.total}
                      </span>
                      <span className="block text-[10px] text-gray-400">{card.totalLabel}</span>
                    </span>
                  </div>
                  <dl className="mt-3 space-y-1.5">
                    {card.rows.map(([label, value]) => (
                      <div key={label} className="flex items-baseline justify-between gap-2">
                        <dt className="text-[11px] text-gray-500">{label}</dt>
                        <dd className="text-xs font-semibold tabular-nums text-gray-800">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              );
            })}
          </div>
        </div>

        {/* 用户结构 + 审核与安全：一边看人，一边看风险 */}
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <Users className="w-4 h-4 text-indigo-500" />
                用户结构
              </h3>
              <span className="text-[11px] text-gray-400">
                注册占比 {regRatio}% · 近 7 天新增 {stats?.users.newWeek ?? 0}
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: '注册', value: stats?.users.registered ?? 0, tone: 'text-emerald-600' },
                { label: '游客', value: stats?.users.guests ?? 0, tone: 'text-amber-600' },
                { label: '机器人', value: stats?.users.bots ?? 0, tone: 'text-sky-600' },
                { label: '封禁中', value: stats?.users.banned ?? 0, tone: 'text-rose-600' },
                { label: '今日签到', value: stats?.users.checkinToday ?? 0, tone: 'text-violet-600' },
                { label: '今日登录', value: stats?.login.today ?? 0, tone: 'text-gray-800' },
                { label: '登录失败', value: stats?.login.todayFailed ?? 0, tone: 'text-orange-600' },
                { label: '今日发积分', value: stats?.points.todayGranted ?? 0, tone: 'text-amber-600' },
              ].map((row) => (
                <div key={row.label} className="rounded-xl bg-gray-50 px-2.5 py-2">
                  <div className={`text-base font-bold leading-tight tabular-nums ${row.tone}`}>
                    {row.value}
                  </div>
                  <div className="text-[11px] text-gray-500">{row.label}</div>
                </div>
              ))}
            </div>
            {/* 性别比例：只在有注册用户时有意义 */}
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[11px] text-gray-400">
                <span>注册用户性别</span>
                <span>
                  男 {stats?.users.gender.male ?? 0} · 女 {stats?.users.gender.female ?? 0} · 未知{' '}
                  {stats?.users.gender.unknown ?? 0}
                </span>
              </div>
              <div className="flex h-2 overflow-hidden rounded-full bg-gray-100">
                {(() => {
                  const m = stats?.users.gender.male ?? 0;
                  const f = stats?.users.gender.female ?? 0;
                  const u = stats?.users.gender.unknown ?? 0;
                  const sum = Math.max(1, m + f + u);
                  return (
                    <>
                      <div className="bg-sky-400" style={{ width: `${(m / sum) * 100}%` }} />
                      <div className="bg-rose-400" style={{ width: `${(f / sum) * 100}%` }} />
                      <div className="bg-gray-300" style={{ width: `${(u / sum) * 100}%` }} />
                    </>
                  );
                })()}
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-gray-400">
              <span>已注销 {stats?.users.deleted ?? 0}</span>
              <span>图片消息 {stats?.messages.images ?? 0}</span>
              <span>私聊消息 {stats?.messages.privateTotal ?? 0}</span>
              <span>今日私聊 {stats?.messages.privateToday ?? 0}</span>
              <span>私密群 {stats?.messages.groupsBanned ?? 0}</span>
            </div>
            {/* 登录画像：近 30 天的浏览器与城市，给运营判断该适配谁 */}
            <div className="mt-3 space-y-1.5 border-t border-gray-100 pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-gray-400">近 30 天设备</span>
                {(stats?.devices ?? []).length > 0 ? (
                  (stats?.devices ?? []).map((d) => (
                    <span
                      key={d.name}
                      className="rounded-full bg-gray-50 px-2 py-0.5 text-[11px] text-gray-600"
                    >
                      {d.name} <span className="text-gray-400">{d.count}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-gray-300">暂无登录记录</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-gray-400">近 30 天地区</span>
                {(stats?.cities ?? []).length > 0 ? (
                  (stats?.cities ?? []).map((c) => (
                    <span
                      key={c.name}
                      className="rounded-full bg-gray-50 px-2 py-0.5 text-[11px] text-gray-600"
                    >
                      {c.name} <span className="text-gray-400">{c.count}</span>
                    </span>
                  ))
                ) : (
                  <span className="text-[11px] text-gray-300">暂无地区数据</span>
                )}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <AlertTriangle className="w-4 h-4 text-rose-500" />
                审核与安全
              </h3>
              <span className="text-[11px] text-gray-400">
                累计预警 {stats?.moderation.alertsTotal ?? 0} 条 · 涉及 {stats?.moderation.alertGroups ?? 0} 个群
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                { label: '一般', value: stats?.moderation.bySeverity.normal ?? 0, tone: 'text-amber-600' },
                { label: '危险', value: stats?.moderation.bySeverity.danger ?? 0, tone: 'text-rose-600' },
                { label: '极度危险', value: stats?.moderation.bySeverity.extreme ?? 0, tone: 'text-red-600' },
                { label: '涉政敏感', value: stats?.moderation.bySeverity.political ?? 0, tone: 'text-purple-700' },
              ].map((row) => (
                <div key={row.label} className="rounded-xl bg-gray-50 px-2.5 py-2">
                  <div className={`text-base font-bold leading-tight tabular-nums ${row.tone}`}>
                    {row.value}
                  </div>
                  <div className="text-[11px] text-gray-500">{row.label}</div>
                </div>
              ))}
            </div>
            <dl className="mt-3 space-y-1.5">
              {[
                ['三区举报待处理', `${stats?.moderation.reportsPending.total ?? 0} 条`, '（瓶 ' + (stats?.moderation.reportsPending.drift ?? 0) + ' / 愿 ' + (stats?.moderation.reportsPending.wish ?? 0) + ' / 亲 ' + (stats?.moderation.reportsPending.dating ?? 0) + '）'],
                ['屏蔽词库', `${stats?.moderation.blockedWords ?? 0} 条`, ''],
                ['生效 IP 封禁', `${stats?.moderation.ipBans ?? 0} 个`, ''],
                ['未回反馈', `${stats?.feedback.pending ?? 0} 条`, `（今日新增 ${stats?.feedback.today ?? 0}）`],
              ].map(([label, value, note]) => (
                <div key={label} className="flex items-baseline justify-between gap-2">
                  <dt className="text-[11px] text-gray-500">{label}</dt>
                  <dd className="text-xs font-semibold tabular-nums text-gray-800">
                    {value}
                    {note ? <span className="ml-1 font-normal text-gray-400">{note}</span> : null}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* 近 14 天趋势 + 今日时段分布 */}
        <div className="grid gap-3 lg:grid-cols-[1.45fr_1fr]">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <TrendingUp className="w-4 h-4 text-amber-500" />
                近 14 天内容趋势
              </h3>
              <div className="flex items-center gap-3 text-[11px] text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 rounded bg-amber-400" />
                  群消息
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-0.5 w-3 rounded bg-emerald-500" />
                  新增用户
                </span>
              </div>
            </div>
            {ecoTrend.length > 1 ? (
              <TrendLineChart series={ecoTrend} />
            ) : (
              <p className="mt-6 mb-4 text-xs text-gray-400">还没有足够的数据画出趋势。</p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {[
                {
                  label: '14 天消息',
                  value: ecoTrend.reduce((sum, s) => sum + s.messages, 0),
                },
                {
                  label: '14 天新增用户',
                  value: ecoTrend.reduce((sum, s) => sum + s.newUsers, 0),
                },
                {
                  label: '14 天瓶子',
                  value: ecoTrend.reduce((sum, s) => sum + s.drift, 0),
                },
                {
                  label: '14 天许愿',
                  value: ecoTrend.reduce((sum, s) => sum + s.wish, 0),
                },
              ].map((row) => (
                <div key={row.label} className="rounded-xl bg-gray-50 px-2.5 py-2">
                  <div className="text-base font-bold leading-tight tabular-nums text-gray-900">
                    {row.value}
                  </div>
                  <div className="text-[11px] text-gray-500">{row.label}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-bold text-gray-900">
                <Activity className="w-4 h-4 text-emerald-500" />
                今日活跃时段
              </h3>
              <span className="text-[11px] text-gray-400">按群消息时间分布</span>
            </div>
            <HourBarChart hours={stats?.hours ?? Array.from({ length: 24 }, () => 0)} />
          </div>
        </div>

        {/* 风险言论预警 */}
        {alerts.length > 0 && (
          <div className="bg-white border border-rose-100 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-rose-50 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-60" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
                </span>
                <h3 className="font-bold text-gray-900">风险言论预警</h3>
                <span className="text-xs text-gray-400">{alerts.length} 条待处理</span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700">
                  一般 {alertCounts.normal}
                </span>
                <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-600">
                  危险 {alertCounts.danger}
                </span>
                <span className="px-2 py-0.5 rounded bg-red-50 text-red-600">
                  极度危险 {alertCounts.extreme}
                </span>
                <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-700">
                  涉政敏感 {alertCounts.political}
                </span>
                <button
                  onClick={loadAlerts}
                  className="px-2 py-1 rounded-lg text-gray-500 hover:bg-gray-100 transition"
                >
                  刷新
                </button>
              </div>
            </div>
            <div className="divide-y divide-gray-100 max-h-96 overflow-y-auto">
              {alerts.map((alert) => {
                const meta = SEVERITY_META[alert.severity] ?? SEVERITY_META.normal;
                return (
                  <div key={alert.id} className="px-4 py-3 flex items-start gap-3">
                    <span className={`mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${meta.dot}`} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`px-1.5 py-0.5 rounded font-medium ${meta.badge}`}>
                          {meta.label}
                        </span>
                        <span className="text-gray-500">
                          {alert.conversationName ?? '未命名群聊'}
                        </span>
                        <span className="text-gray-400">{alert.senderName}</span>
                        <span className="text-gray-300">{formatTime(alert.createdAt)}</span>
                      </div>
                      <p className="text-sm text-gray-700 mt-1 break-words">{alert.content}</p>
                      {/* 触发预警的图片：自动拦截的存隔离图，带图的违规消息存原图 */}
                      {alert.imageUrl && (
                        <a
                          href={evidenceSrc(alert.imageUrl)}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-2 inline-block"
                          data-tip="点开看原图"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={evidenceSrc(alert.imageUrl)}
                            alt="违规图片证据"
                            className="h-28 w-28 rounded-xl border border-rose-100 object-cover transition hover:opacity-85"
                          />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <button
                        onClick={() => banGroupFromAlert(alert)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                          alert.banned
                            ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                        }`}
                      >
                        {alert.banned ? '解封群' : '封禁群'}
                      </button>
                      <button
                        onClick={() => dismissAlert(alert)}
                        className="px-2 py-1.5 rounded-lg text-xs text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition"
                      >
                        忽略
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

                {/* 近 7 天活跃 + 今日数字：概览不能只有几个静态总数，得能看出势头 */}
                <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
                  <div className="bg-white border border-gray-200 rounded-2xl px-4 py-4 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TrendingUp className="w-4 h-4 text-amber-500" />
                        <h3 className="text-sm font-bold text-gray-900">近 7 天活跃</h3>
                      </div>
                      <span className="text-[11px] text-gray-400">
                        {digest ? `合计 ${digest.range.active} 人次` : '加载中…'}
                      </span>
                    </div>

                    {digest ? (
                      <DigestBarChart series={digest.series} />
                    ) : (
                      <p className="mt-6 mb-4 text-xs text-gray-400">还没有数据，埋点启用后开始累计。</p>
                    )}
                  </div>

                  <div className="bg-white border border-gray-200 rounded-2xl px-4 py-4 shadow-sm">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-500" />
                      <h3 className="text-sm font-bold text-gray-900">今日</h3>
                    </div>
                    <dl className="mt-3 space-y-2.5">
                      {[
                        { label: '活跃人数', value: digest?.today.active },
                        { label: '注册用户活跃', value: digest?.today.registeredActive },
                        { label: '速聊进入', value: digest?.today.gateSpeedchat },
                      ].map((row) => (
                        <div key={row.label} className="flex items-baseline justify-between gap-2">
                          <dt className="text-xs text-gray-500">{row.label}</dt>
                          <dd className="text-lg font-bold leading-none text-gray-900 tabular-nums">
                            {row.value ?? '—'}
                          </dd>
                        </div>
                      ))}
                    </dl>
                    <button
                      type="button"
                      onClick={() => switchTab('analytics')}
                      className="mt-3 inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-700"
                    >
                      查看完整看板
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>

              </div>
            )}

        {/* 运营看板 */}
        {tab === 'analytics' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-gray-900">运营看板</h3>
                <span className="text-[11px] text-gray-400">
                  埋点启用后开始累计，越早开越早有对比
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[7, 14, 30].map((d) => (
                  <button
                    key={d}
                    onClick={() => loadAnalytics(d)}
                    disabled={loadingAnalytics}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 ${
                      ana?.days === d
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    近 {d} 天
                  </button>
                ))}
                <button
                  onClick={() => loadAnalytics(ana?.days ?? analyticsDays)}
                  disabled={loadingAnalytics}
                  className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {loadingAnalytics ? '刷新中…' : '刷新'}
                </button>
              </div>
            </div>

            {!ana ? (
              <div className="bg-white border border-gray-200 rounded-2xl shadow-sm py-16 flex flex-col items-center gap-2">
                {loadingAnalytics ? (
                  <>
                    <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
                    <p className="text-sm text-gray-500">正在聚合数据…</p>
                  </>
                ) : (
                  <>
                    <BarChart3 className="w-8 h-8 text-gray-300" />
                    <p className="text-sm text-gray-500">还没有数据，等第一位访客进来</p>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* 最关键的一项：速聊被拦 = 直接损失的注册量 */}
                <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 md:p-5 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center flex-shrink-0">
                      <AlertTriangle className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-2xl font-bold text-rose-600">
                          {ana.today.gateSpeedchat}
                        </span>
                        <span className="text-xs font-medium text-rose-500">次 · 今日速聊被拦</span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-rose-700 mt-1">
                        每一次都是想用速聊、却被注册墙挡住的游客——这就是你正在损失的注册量。
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-5 md:gap-6 text-center flex-shrink-0">
                    <div>
                      <div className="text-lg font-bold text-rose-700">
                        {ana.today.gateSpeedchatUsers}
                      </div>
                      <div className="text-[11px] text-rose-500">今日人数</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold text-rose-700">
                        {ana.range.gateSpeedchat}
                      </div>
                      <div className="text-[11px] text-rose-500">近 {ana.days} 天次数</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold text-emerald-700">
                        {ana.range.registerComplete}
                      </div>
                      <div className="text-[11px] text-emerald-600">同期注册完成</div>
                    </div>
                  </div>
                </div>

                {/* 今日指标 */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    {
                      label: '今日活跃',
                      value: ana.today.active,
                      note: `游客 ${ana.today.guestActive} · 注册 ${ana.today.registeredActive}`,
                      icon: <Activity className="w-4 h-4" />,
                      color: 'bg-indigo-50 text-indigo-600',
                    },
                    {
                      label: '今日新增游客',
                      value: ana.today.guestEnter,
                      note: '创建一个新游客身份',
                      icon: <UserPlus className="w-4 h-4" />,
                      color: 'bg-amber-50 text-amber-600',
                    },
                    {
                      label: '今日游客开口',
                      value: ana.today.guestMessage,
                      note: `打开注册页 ${ana.today.registerView} 人`,
                      icon: <MessagesSquare className="w-4 h-4" />,
                      color: 'bg-sky-50 text-sky-600',
                    },
                    {
                      label: '今日注册完成',
                      value: ana.today.registerComplete,
                      note: `注册入口点击 ${ana.today.gateRegister} 次`,
                      icon: <UserCheck className="w-4 h-4" />,
                      color: 'bg-emerald-50 text-emerald-600',
                    },
                  ].map((c) => (
                    <div
                      key={c.label}
                      className="bg-white border border-gray-200 rounded-2xl px-4 py-3.5 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-gray-500">{c.label}</span>
                        <span className={`inline-flex items-center justify-center w-7 h-7 rounded-lg ${c.color}`}>
                          {c.icon}
                        </span>
                      </div>
                      <div className="mt-1.5 text-2xl font-bold text-gray-900">{c.value}</div>
                      <div className="text-[11px] text-gray-400 mt-0.5 truncate">{c.note}</div>
                    </div>
                  ))}
                </div>

                <div className="grid lg:grid-cols-2 gap-4">
                  {/* 转化漏斗 */}
                  <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 md:p-5">
                    <div className="flex items-center justify-between mb-4">
                      <h4 className="font-bold text-gray-900 text-sm">注册转化漏斗</h4>
                      <span className="text-[11px] text-gray-400">近 {ana.days} 天 · 新游客口径</span>
                    </div>
                    <div className="space-y-3.5">
                      {ana.funnel.map((f, i) => {
                        const prev = i === 0 ? f.value : ana.funnel[i - 1].value;
                        const step = prev > 0 ? Math.round((f.value / prev) * 1000) / 10 : null;
                        return (
                          <div key={f.key}>
                            <div className="flex items-baseline justify-between text-xs mb-1.5">
                              <span className="text-gray-600">{f.label}</span>
                              <span className="text-gray-900 font-semibold tabular-nums">
                                {f.value}
                                <span className="ml-1.5 font-normal text-gray-400">
                                  {i === 0 ? '' : `转化 ${pct(step)}`}
                                </span>
                              </span>
                            </div>
                            <div className="h-2.5 rounded-full bg-gray-100 overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500"
                                style={{ width: `${Math.max(2, (f.value / maxFunnel) * 100)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="mt-4 text-[11px] leading-relaxed text-gray-400">
                      逐层取交集：只看同一批新游客里有多少人走到下一步。若「触达注册墙」明显多于「注册完成」，说明引导到位但表单或信任门槛还有阻力。
                    </p>
                  </div>

                  <div className="space-y-4">
                    {/* 留存 */}
                    <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 md:p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-bold text-gray-900 text-sm">留存</h4>
                        <span className="text-[11px] text-gray-400">仅统计已到期人群</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="rounded-xl bg-gray-50 px-3 py-3">
                          <div className="text-[11px] text-gray-500">次日留存</div>
                          <div className="text-xl font-bold text-gray-900 tabular-nums">
                            {pct(ana.retention.d1.rate)}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {ana.retention.d1.retained}/{ana.retention.d1.size} 人回来
                          </div>
                        </div>
                        <div className="rounded-xl bg-gray-50 px-3 py-3">
                          <div className="text-[11px] text-gray-500">7 日留存</div>
                          <div className="text-xl font-bold text-gray-900 tabular-nums">
                            {pct(ana.retention.d7.rate)}
                          </div>
                          <div className="text-[11px] text-gray-400">
                            {ana.retention.d7.retained}/{ana.retention.d7.size} 人回来
                          </div>
                        </div>
                      </div>
                      <p className="mt-3 text-[11px] text-gray-400">
                        口径：以首次打开聊天页为 cohort，当天有任意访问即算留存。
                      </p>
                    </div>

                    {/* 签到率 */}
                    <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 md:p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h4 className="font-bold text-gray-900 text-sm">今日签到率</h4>
                        <span className="text-[11px] text-gray-400">签到人数 / 活跃注册用户</span>
                      </div>
                      <div className="flex items-end gap-3">
                        <div className="text-2xl font-bold text-gray-900 tabular-nums">
                          {pct(ana.checkin.rate)}
                        </div>
                        <div className="pb-1 text-[11px] text-gray-400">
                          {ana.checkin.checkedIn} / {ana.checkin.activeRegistered} 人
                        </div>
                      </div>
                      <div className="mt-2.5 h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-400"
                          style={{ width: `${Math.min(100, ana.checkin.rate ?? 0)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 趋势 */}
                <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4 md:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <h4 className="font-bold text-gray-900 text-sm">近 {ana.days} 天趋势</h4>
                    <div className="flex items-center gap-3 text-[11px] text-gray-500">
                      <span className="inline-flex items-center gap-1">
                        <i className="w-2 h-2 rounded-sm bg-amber-400" /> 活跃
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <i className="w-2 h-2 rounded-sm bg-rose-400" /> 速聊被拦
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <i className="w-2 h-2 rounded-sm bg-emerald-400" /> 注册完成
                      </span>
                    </div>
                  </div>
                  <SeriesBarChart series={ana.series} />
                  {/* 日期单独一行：柱子里塞标签在窄屏会互相压住；手机只留首尾 */}
                  <div className="mt-1.5 hidden sm:flex gap-1 text-[9px] text-gray-400">
                    {ana.series.map((s, idx) => (
                      <div key={s.day} className="flex-1 text-center truncate">
                        {idx % Math.max(1, Math.ceil(ana.series.length / 5)) === 0 ? s.label : ''}
                      </div>
                    ))}
                  </div>
                  <div className="mt-1.5 flex sm:hidden justify-between text-[10px] text-gray-400">
                    <span>{ana.series[0]?.label}</span>
                    <span>{ana.series[ana.series.length - 1]?.label}</span>
                  </div>
                </div>

                {/* 留存明细 */}
                {ana.retention.rows.length > 0 && (
                  <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
                    <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                      <h4 className="font-bold text-gray-900 text-sm">分日留存明细</h4>
                      <span className="text-[11px] text-gray-400">按首次活跃日分组</span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead className="bg-gray-50 text-gray-500">
                          <tr>
                            <th className="text-left font-medium px-4 py-2">首次活跃日</th>
                            <th className="text-right font-medium px-3 py-2">新增活跃</th>
                            <th className="text-right font-medium px-3 py-2">次日留存</th>
                            <th className="text-right font-medium px-4 py-2">7 日留存</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-100">
                          {ana.retention.rows.slice(0, 10).map((r) => (
                            <tr key={r.day}>
                              <td className="px-4 py-2 text-gray-700">{r.day}</td>
                              <td className="px-3 py-2 text-right text-gray-700 tabular-nums">{r.size}</td>
                              <td className="px-3 py-2 text-right tabular-nums">
                                {r.mature1 ? (
                                  <span className="text-gray-700">
                                    {r.d1}
                                    <span className="text-gray-400 ml-1">
                                      {r.size ? `${Math.round((r.d1 / r.size) * 100)}%` : '—'}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-gray-300">未到期</span>
                                )}
                              </td>
                              <td className="px-4 py-2 text-right tabular-nums">
                                {r.mature7 ? (
                                  <span className="text-gray-700">
                                    {r.d7}
                                    <span className="text-gray-400 ml-1">
                                      {r.size ? `${Math.round((r.d7 / r.size) * 100)}%` : '—'}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-gray-300">未到期</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* 用户管理 */}
        {tab === 'users' && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadUsers(1, userQ);
                }}
                className="flex flex-wrap items-center gap-2 max-w-3xl"
              >
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={userQ}
                    onChange={(e) => setUserQ(e.target.value)}
                    placeholder="搜索昵称 / 手机号 / 真实姓名"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition text-sm"
                  />
                </div>
                <FfSelect
                  className="w-[7.75rem]"
                  value={USER_TYPE_LABELS[userType]}
                  onChange={(label) => {
                    const next = USER_TYPE_BY_LABEL[label] ?? 'all';
                    setUserType(next);
                    loadUsers(1, userQ, next, userStatus);
                  }}
                  options={USER_TYPE_OPTIONS}
                  ariaLabel="用户类型"
                />
                <FfSelect
                  className="w-[7.75rem]"
                  value={USER_STATUS_LABELS[userStatus]}
                  onChange={(label) => {
                    const next = USER_STATUS_BY_LABEL[label] ?? 'all';
                    setUserStatus(next);
                    loadUsers(1, userQ, userType, next);
                  }}
                  options={USER_STATUS_OPTIONS}
                  ariaLabel="用户状态"
                />
                <button
                  type="submit"
                  className="press px-4 py-2.5 rounded-xl bg-flame text-[#1b1406] text-sm font-semibold hover:bg-flame-soft transition flex-shrink-0 whitespace-nowrap"
                >
                  搜索
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1120px] text-sm">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs whitespace-nowrap">
                    <th className="text-left font-medium px-4 py-3">用户 ID</th>
                    <th className="text-left font-medium px-4 py-3">昵称</th>
                    <th className="text-left font-medium px-4 py-3">手机号</th>
                    <th className="text-left font-medium px-4 py-3">
                      真实姓名
                      <span className="ml-1 font-normal text-gray-400">（脱敏）</span>
                    </th>
                    <th className="text-left font-medium px-4 py-3">类型</th>
                    <th className="text-left font-medium px-4 py-3">状态</th>
                    <th className="text-left font-medium px-4 py-3">注册时间</th>
                    <th className="text-left font-medium px-4 py-3">最近登录</th>
                    <th className="text-right font-medium px-4 py-3">操作</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadingUsers ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                        <Loader2 className="w-5 h-5 animate-spin inline" />
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                        暂无用户
                      </td>
                    </tr>
                  ) : (
                    users.map((user) => (
                      <tr key={user.id} className="hover:bg-gray-50/70">
                        <td
                          className="px-4 py-3 text-gray-500 font-mono text-xs whitespace-nowrap"
                          title={String(user.id)}
                        >
                          {user.id}
                        </td>
                        <td className="px-4 py-3 font-medium text-gray-900 min-w-[140px] whitespace-nowrap">
                          {user.name}
                        </td>
                        <td className="px-4 py-3 text-gray-600">{maskPhone(user.phone) ?? '—'}</td>
                        <td className="px-4 py-3 text-gray-600">{maskRealName(user.realName) ?? '—'}</td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${
                              user.isGuest
                                ? 'bg-amber-50 text-amber-700'
                                : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {user.isGuest ? '游客' : '注册用户'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium whitespace-nowrap ${
                              user.banned
                                ? 'bg-red-50 text-red-600'
                                : 'bg-emerald-50 text-emerald-700'
                            }`}
                          >
                            {user.banned ? '已封禁' : '正常'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                          {formatTime(user.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                          {user.loginLogs[0] ? (
                            <span title={formatTime(user.loginLogs[0].createdAt)}>
                              {formatLoginBucket(user.loginLogs[0].createdAt)}
                            </span>
                          ) : user.isGuest ? (
                            // 历史游客没有登录日志时，以注册时间作为首次进入时间
                            <span title={formatTime(user.createdAt)}>
                              {formatLoginBucket(user.createdAt)}
                            </span>
                          ) : (
                            <span className="text-gray-300">从未登录</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center justify-end gap-2 flex-nowrap">
                            <UserActionsMenu
                              user={user}
                              onReset={openResetPassword}
                              onLogs={openLogs}
                            />
                            <button
                              onClick={() => toggleBan(user)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition ${
                                user.banned
                                  ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                              }`}
                            >
                              {user.banned ? (
                                <>
                                  <Unlock className="w-3.5 h-3.5" />
                                  解封
                                </>
                              ) : (
                                <>
                                  <Ban className="w-3.5 h-3.5" />
                                  封禁
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => deleteUser(user)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-xs font-medium whitespace-nowrap transition"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              删除
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {userTotal} 条 · 第 {userPage} / {userTotalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <PageJump
                  totalPages={userTotalPages}
                  onJump={(p) => loadUsers(p, userQ)}
                />
                <button
                  disabled={userPage <= 1}
                  onClick={() => loadUsers(userPage - 1, userQ)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  上一页
                </button>
                <span className="text-xs text-gray-500 min-w-[2rem] text-center">{userPage}</span>
                <button
                  disabled={userPage >= userTotalPages}
                  onClick={() => loadUsers(userPage + 1, userQ)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  下一页
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 登录日志弹窗 */}
        {logUser && (
          <div
            className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => setLogUser(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-card-in bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden w-full max-w-5xl max-h-[85vh] flex flex-col"
            >
            <div className="p-4 border-b border-gray-100 flex items-center justify-between gap-3">
              <div>
                <div className="font-bold text-gray-900">
                  {logUser.name} 的登录日志
                </div>
                <div className="text-xs text-gray-400 mt-0.5">
                  {maskPhone(logUser.phone) ?? (logUser.isGuest ? '游客' : '—')} · 共 {logTotal} 条
                </div>
              </div>
              <button
                onClick={() => setLogUser(null)}
                className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition"
              >
                关闭
              </button>
            </div>

            <div className="overflow-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs whitespace-nowrap">
                    <th className="text-left font-medium px-4 py-3">方式</th>
                    <th className="text-left font-medium px-4 py-3">IP 地址</th>
                    <th className="text-left font-medium px-4 py-3">城市</th>
                    <th className="text-left font-medium px-4 py-3">浏览器</th>
                    <th className="text-left font-medium px-4 py-3">操作系统</th>
                    <th className="text-left font-medium px-4 py-3">设备</th>
                    <th className="text-left font-medium px-4 py-3">分辨率</th>
                    <th className="text-left font-medium px-4 py-3">语言 / 时区</th>
                    <th className="text-left font-medium px-4 py-3">登录时间</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                        <Loader2 className="w-5 h-5 animate-spin inline" />
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-gray-400">
                        暂无登录日志
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-medium ${
                              log.method === 'register'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.method === 'upgrade'
                                  ? 'bg-violet-50 text-violet-700'
                                  : log.method === 'guest'
                                    ? 'bg-amber-50 text-amber-700'
                                    : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {log.method === 'register'
                              ? '注册'
                              : log.method === 'upgrade'
                                ? '升级注册'
                                : log.method === 'guest'
                                  ? '游客进入'
                                  : '密码登录'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.ip ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.city ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.browser ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.os ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.device ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.screen ?? '—'}
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          <div>{log.language ?? '—'}</div>
                          <div className="text-[11px] text-gray-400">{log.timezone ?? ''}</div>
                        </td>
                        <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                          {formatTime(log.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {logTotal} 条 · 第 {logPage} / {logTotalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <PageJump
                  totalPages={logTotalPages}
                  onJump={(p) => loadLogs(p, logUser.id)}
                />
                <button
                  disabled={logPage <= 1}
                  onClick={() => loadLogs(logPage - 1, logUser.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  上一页
                </button>
                <span className="text-xs text-gray-500 min-w-[2rem] text-center">{logPage}</span>
                <button
                  disabled={logPage >= logTotalPages}
                  onClick={() => loadLogs(logPage + 1, logUser.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  下一页
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            </div>
          </div>
        )}

        {/* 群消息：仅展示群会话，群消息内容默认不展示 */}
        {tab === 'messages' && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  loadConversations(1, msgQ);
                }}
                className="flex gap-2 max-w-xl"
              >
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    value={msgQ}
                    onChange={(e) => setMsgQ(e.target.value)}
                    placeholder="搜索群名称"
                    className="w-full pl-9 pr-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="press px-4 py-2.5 rounded-xl bg-flame text-[#1b1406] text-sm font-semibold hover:bg-flame-soft transition flex-shrink-0 whitespace-nowrap"
                >
                  搜索
                </button>
              </form>
              <p className="text-xs text-gray-400 mt-2">
                默认只展示群会话概要；仅当群内出现违法乱纪内容并触发预警时，才截取该群完整会话供查看。
              </p>
            </div>

            <div className="divide-y divide-gray-100">
              {loadingConvs ? (
                <div className="px-4 py-10 text-center text-gray-400">
                  <Loader2 className="w-5 h-5 animate-spin inline" />
                </div>
              ) : convList.length === 0 ? (
                <div className="px-4 py-10 text-center text-gray-400">暂无群会话</div>
              ) : (
                convList.map((conv) => {
                  const meta = conv.maxSeverity ? SEVERITY_META[conv.maxSeverity] : null;
                  const expanded = expandedConvId === conv.id;
                  const msgs = convMessages[conv.id];
                  return (
                    <div key={conv.id}>
                      <div
                        className={`px-4 py-3 flex flex-wrap items-start gap-2 md:gap-4 ${
                          conv.alertCount > 0 ? 'bg-rose-50/40' : 'hover:bg-gray-50/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="text-sm font-medium text-indigo-900">
                              {conv.name ?? '未命名群聊'}
                            </span>
                            {conv.banned && (
                              <span className="text-[11px] px-1.5 py-0.5 rounded bg-red-50 text-red-600 font-medium">
                                已封禁
                              </span>
                            )}
                            {conv.alertCount > 0 && meta && (
                              <span
                                className={`text-[11px] px-1.5 py-0.5 rounded font-medium ${meta.badge}`}
                              >
                                告警 · {meta.label} {conv.alertCount}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-gray-400">
                            {conv.memberCount} 人 · {conv.messageCount} 条消息 · 更新于{' '}
                            {formatTime(conv.updatedAt)}
                          </div>
                          {conv.alertCount > 0 ? (
                            <div className="mt-2 space-y-1">
                              {conv.alerts.map((alert) => (
                                <div
                                  key={alert.id}
                                  className="text-sm text-red-600 break-words whitespace-pre-wrap"
                                >
                                  <span className="text-xs text-gray-400 mr-1">
                                    {alert.senderName}：
                                  </span>
                                  {alert.content}
                                  {alert.imageUrl && (
                                    <a
                                      href={evidenceSrc(alert.imageUrl)}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="mt-1.5 block w-fit"
                                      data-tip="点开看原图"
                                    >
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={evidenceSrc(alert.imageUrl)}
                                        alt="违规图片证据"
                                        className="h-20 w-20 rounded-lg border border-rose-100 object-cover transition hover:opacity-85"
                                      />
                                    </a>
                                  )}
                                </div>
                              ))}
                              <div className="text-[11px] text-gray-400">
                                已截取该群会话内容，可展开查看
                              </div>
                            </div>
                          ) : (
                            <div className="text-xs text-gray-400 mt-1">
                              正常会话，群消息内容不在后台展示
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {conv.alertCount > 0 && (
                            <button
                              onClick={() => toggleConvMessages(conv)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-medium transition"
                            >
                              {expanded ? (
                                <>
                                  收起会话
                                  <ChevronUp className="w-3.5 h-3.5" />
                                </>
                              ) : (
                                <>
                                  查看会话内容
                                  <ChevronDown className="w-3.5 h-3.5" />
                                </>
                              )}
                            </button>
                          )}
                          {conv.id === 'public-firefly' && (
                            <button
                              onClick={() => openAnnouncement(conv)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-50 text-orange-600 hover:bg-orange-100 text-xs font-medium transition"
                            >
                              <Megaphone className="w-3.5 h-3.5" />
                              {conv.announcement ? '修改公告' : '发布公告'}
                            </button>
                          )}
                          <button
                            onClick={() => toggleGroupBan(conv)}
                            className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                              conv.banned
                                ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-amber-50 text-amber-700 hover:bg-amber-100'
                            }`}
                          >
                            {conv.banned ? (
                              <>
                                <Unlock className="w-3.5 h-3.5" />
                                解封群
                              </>
                            ) : (
                              <>
                                <Ban className="w-3.5 h-3.5" />
                                封禁群
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {expanded && (
                        <div className="border-t border-rose-100 bg-gray-50 px-4 py-3">
                          {loadingConvId === conv.id ? (
                            <div className="py-6 text-center text-gray-400">
                              <Loader2 className="w-5 h-5 animate-spin inline" />
                            </div>
                          ) : (
                            <>
                              <div className="text-xs text-gray-500 mb-2">
                                该群完整会话（共 {msgs?.length ?? 0} 条）
                              </div>
                              <div className="max-h-80 overflow-y-auto space-y-2 rounded-xl bg-white border border-gray-100 p-3">
                                {msgs && msgs.length > 0 ? (
                                  msgs.map((m) => (
                                    <div key={m.id} className="text-sm">
                                      <div className="text-xs text-gray-400">
                                        <span className="text-gray-600 font-medium">
                                          {m.sender?.name ?? '未知用户'}
                                        </span>{' '}
                                        · {formatTime(m.createdAt)}
                                      </div>
                                      <div className="text-gray-700 break-words whitespace-pre-wrap">
                                        {m.content}
                                      </div>
                                    </div>
                                  ))
                                ) : (
                                  <div className="text-sm text-gray-400">暂无消息</div>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {convTotal} 个群 · 第 {convPage} / {convTotalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <PageJump
                  totalPages={convTotalPages}
                  onJump={(p) => loadConversations(p, msgQ)}
                />
                <button
                  disabled={convPage <= 1}
                  onClick={() => loadConversations(convPage - 1, msgQ)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  上一页
                </button>
                <span className="text-xs text-gray-500 min-w-[2rem] text-center">{convPage}</span>
                <button
                  disabled={convPage >= convTotalPages}
                  onClick={() => loadConversations(convPage + 1, msgQ)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  下一页
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
        {/* 反馈举报 */}
        {tab === 'feedback' && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs">
                {(
                  [
                    ['all', '全部'],
                    ['pending', '待回复'],
                    ['replied', '已回复'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    onClick={() => loadFeedback(1, key)}
                    className={`px-3 py-1.5 rounded-lg font-medium transition ${
                      fbStatus === key
                        ? 'bg-flame text-[#1b1406]'
                        : 'text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <button
                  onClick={() => loadFeedback(fbPage, fbStatus)}
                  className="px-2 py-1.5 rounded-lg text-gray-500 hover:bg-gray-100 transition"
                >
                  刷新
                </button>
              </div>
              {fbPending > 0 && (
                <span className="text-xs text-red-500">{fbPending} 条待处理</span>
              )}
            </div>

            <div className="divide-y divide-gray-100">
              {loadingFeedback ? (
                <div className="px-4 py-10 text-center text-gray-400">
                  <Loader2 className="w-5 h-5 animate-spin inline" />
                </div>
              ) : fbList.length === 0 ? (
                <div className="px-4 py-10 text-center text-gray-400">暂无反馈举报</div>
              ) : (
                fbList.map((item) => (
                  <div key={item.id} className="px-4 py-4">
                    <div className="flex items-start gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 mb-1.5">
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded font-medium ${
                              item.type === 'report'
                                ? 'bg-rose-50 text-rose-600'
                                : 'bg-indigo-50 text-indigo-600'
                            }`}
                          >
                            {item.type === 'report' ? (
                              <Flag className="w-3 h-3" />
                            ) : (
                              <LifeBuoy className="w-3 h-3" />
                            )}
                            {item.type === 'report' ? '举报' : '反馈'}
                          </span>
                          <span className="text-sm font-semibold text-gray-900 break-words">
                            {item.title}
                          </span>
                          <span
                            className={`text-[11px] px-1.5 py-0.5 rounded ${
                              item.status === 'replied'
                                ? 'bg-emerald-50 text-emerald-600'
                                : 'bg-amber-50 text-amber-700'
                            }`}
                          >
                            {item.status === 'replied' ? '已回复' : '待回复'}
                          </span>
                        </div>
                        <p className="text-sm text-gray-700 break-words whitespace-pre-wrap">
                          {item.content}
                        </p>
                        {item.imageUrl && (
                          <a href={item.imageUrl} target="_blank" rel="noreferrer">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={item.imageUrl}
                              alt="附件"
                              className="mt-2 w-24 h-24 object-cover rounded-xl border border-gray-200 hover:opacity-80 transition"
                            />
                          </a>
                        )}
                        <div className="text-xs text-gray-400 mt-1.5">
                          {item.user?.name ?? '未知用户'}
                          {item.user?.isGuest && ' · 游客'}
                          {item.user?.banned && ' · 已封禁'} · {formatTime(item.createdAt)}
                        </div>
                      </div>
                    </div>

                    {item.status === 'replied' && item.reply && (
                      <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-100">
                        <div className="text-[11px] text-emerald-600 font-medium mb-1">
                          已回复 · {item.replyAt ? formatTime(item.replyAt) : ''}
                        </div>
                        <p className="text-sm text-emerald-800 break-words whitespace-pre-wrap">
                          {item.reply}
                        </p>
                      </div>
                    )}

                    <div className="mt-3 flex items-end gap-2">
                      <textarea
                        value={fbReplies[item.id] ?? ''}
                        onChange={(e) =>
                          setFbReplies((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        rows={2}
                        maxLength={1000}
                        placeholder={
                          item.status === 'replied' ? '修改回复内容…' : '填写回复，提交后用户可见'
                        }
                        className="flex-1 px-3 py-2 rounded-lg border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none resize-none text-sm"
                      />
                      <button
                        onClick={() => replyFeedback(item)}
                        disabled={fbReplyingId === item.id || !(fbReplies[item.id] ?? '').trim()}
                        className="press inline-flex items-center gap-1.5 shrink-0 h-8 px-3 rounded-lg bg-flame text-[#1b1406] text-xs font-semibold hover:bg-flame-soft disabled:opacity-40 disabled:cursor-not-allowed transition"
                      >
                        {fbReplyingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <>
                            <Send className="w-3.5 h-3.5" />
                            {item.status === 'replied' ? '更新' : '回复'}
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {fbTotal} 条 · 第 {fbPage} / {fbTotalPages} 页
              </span>
              <div className="flex items-center gap-2">
                <PageJump
                  totalPages={fbTotalPages}
                  onJump={(p) => loadFeedback(p, fbStatus)}
                />
                <button
                  disabled={fbPage <= 1}
                  onClick={() => loadFeedback(fbPage - 1, fbStatus)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  上一页
                </button>
                <span className="text-xs text-gray-500 min-w-[2rem] text-center">{fbPage}</span>
                <button
                  disabled={fbPage >= fbTotalPages}
                  onClick={() => loadFeedback(fbPage + 1, fbStatus)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-gray-200 text-xs text-gray-600 hover:border-amber-300 disabled:opacity-40 disabled:cursor-not-allowed transition"
                >
                  下一页
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}
        {/* 屏蔽词 */}
        {tab === 'words' && (
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="p-4 border-b border-gray-100">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addBlockedWord();
                }}
                className="flex flex-wrap items-center gap-2 max-w-2xl"
              >
                <input
                  value={bwInput}
                  onChange={(e) => setBwInput(e.target.value)}
                  maxLength={30}
                  placeholder="输入需要屏蔽的词语或短句，例如：拖延症"
                  className="flex-1 min-w-[220px] px-4 py-2.5 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition text-sm"
                />
                <button
                  type="submit"
                  disabled={savingWord || !bwInput.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-400 text-indigo-950 text-sm font-semibold hover:bg-amber-300 disabled:opacity-50 transition"
                >
                  {savingWord ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  添加
                </button>
              </form>
              <p className="text-xs text-gray-400 mt-2">
                系统内置词只读；自定义词可修改和删除。命中后会自动替换为 *，不区分大小写，约 15 秒内生效。
              </p>
            </div>

            {/* 系统屏蔽词 */}
            <div className="border-b border-gray-100">
              <div className="flex flex-wrap items-center gap-2 px-4 pt-4">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-xs font-semibold">
                  <Lock className="w-3 h-3" />
                  系统屏蔽词
                </span>
                <span className="text-xs text-gray-400">
                  共 {bwSystem.length} 个 · 内置只读，不可修改
                </span>
                <input
                  value={bwSystemQuery}
                  onChange={(e) => setBwSystemQuery(e.target.value)}
                  placeholder="搜索系统屏蔽词"
                  className="ml-auto w-44 px-3 py-1.5 rounded-lg border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition text-xs"
                />
              </div>
              {loadingWords && bwSystem.length === 0 ? (
                <div className="px-4 py-6 text-center text-gray-400">
                  <Loader2 className="w-5 h-5 animate-spin inline" />
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 px-4 py-3 max-h-48 overflow-y-auto hover-scroll">
                  {bwSystem.filter(
                    (word) =>
                      !bwSystemQuery.trim() ||
                      word.includes(bwSystemQuery.trim()),
                  ).length === 0 ? (
                    <span className="text-xs text-gray-400 py-1">
                      没有匹配的系统屏蔽词
                    </span>
                  ) : (
                    bwSystem
                      .filter(
                        (word) =>
                          !bwSystemQuery.trim() ||
                          word.includes(bwSystemQuery.trim()),
                      )
                      .map((word) => (
                        <span
                          key={word}
                          title="系统内置屏蔽词，不可修改"
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500"
                        >
                          <Lock className="w-3 h-3 text-slate-400" />
                          {word}
                        </span>
                      ))
                  )}
                </div>
              )}
            </div>

            {/* 自定义屏蔽词 */}
            <div className="flex items-center gap-2 px-4 pt-4">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-xs font-semibold">
                自定义屏蔽词
              </span>
              <span className="text-xs text-gray-400">
                共 {bwList.length} 个 · 可修改和删除
              </span>
            </div>

            {loadingWords ? (
              <div className="px-4 py-10 text-center text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin inline" />
              </div>
            ) : bwList.length === 0 ? (
              <div className="px-4 py-8 text-center text-gray-400">
                还没有自定义屏蔽词，添加后会对所有聊天消息生效
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 p-4">
                {bwList.map((item) =>
                  editingWordId === item.id ? (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 pl-2.5 pr-1 py-1 rounded-lg bg-amber-50 border border-amber-300 text-sm text-gray-700"
                    >
                      <input
                        autoFocus
                        value={editingWordValue}
                        onChange={(e) => setEditingWordValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveBlockedWord();
                          if (e.key === 'Escape') {
                            setEditingWordId(null);
                            setEditingWordValue('');
                          }
                        }}
                        maxLength={30}
                        className="w-24 bg-transparent outline-none text-sm"
                      />
                      <button
                        onClick={saveBlockedWord}
                        disabled={savingEdit}
                        title="保存修改"
                        className="p-0.5 rounded text-emerald-600 hover:bg-emerald-50 disabled:opacity-50 transition"
                      >
                        {savingEdit ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Check className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        onClick={() => {
                          setEditingWordId(null);
                          setEditingWordValue('');
                        }}
                        title="取消"
                        className="p-0.5 rounded text-gray-400 hover:bg-gray-100 transition"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ) : (
                    <span
                      key={item.id}
                      className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200 text-sm text-gray-700"
                    >
                      {item.word}
                      <button
                        onClick={() => startEditWord(item)}
                        title="修改屏蔽词"
                        className="p-0.5 rounded text-gray-400 hover:text-amber-600 hover:bg-amber-50 transition"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => deleteBlockedWord(item)}
                        title="删除屏蔽词"
                        className="p-0.5 rounded text-gray-400 hover:text-red-500 hover:bg-red-50 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </span>
                  ),
                )}
              </div>
            )}
          </div>
        )}
        {/* 举报处理：漂流瓶 / 许愿墙 / 同频三处举报汇总 */}
        {tab === 'reports' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Flag className="w-4 h-4 text-rose-500" />
                  <h3 className="font-bold text-gray-900">举报处理</h3>
                  <span className="text-[11px] text-gray-400">
                    下架即结案，忽略则恢复展示，处理记录永久保留
                  </span>
                </div>
                <button
                  onClick={() => loadReports(reportPage)}
                  disabled={loadingReports}
                  className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {loadingReports ? '刷新中…' : '刷新'}
                </button>
              </div>

              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                {[
                  ['待处理举报', reports?.stats.pending ?? 0, 'text-rose-600'],
                  ['漂流瓶', reports?.stats.drift ?? 0, 'text-sky-600'],
                  ['许愿墙', reports?.stats.wish ?? 0, 'text-amber-600'],
                  ['同频', reports?.stats.dating ?? 0, 'text-rose-500'],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2.5">
                    <div className="text-[11px] text-gray-500">{label}</div>
                    <div className={`text-xl font-bold ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', '全部来源', reports?.stats.pending ?? 0],
                    ['drift', '漂流瓶', reports?.stats.drift ?? 0],
                    ['wish', '许愿墙', reports?.stats.wish ?? 0],
                    ['dating', '同频', reports?.stats.dating ?? 0],
                  ] as const
                ).map(([value, label, count]) => (
                  <button
                    key={value}
                    onClick={() => loadReports(1, value, reportStatus, reportQ)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      reportKind === value
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {label}
                    {count > 0 && (
                      <span
                        className={`rounded-full px-1.5 text-[10px] ${
                          reportKind === value
                            ? 'bg-indigo-950/10 text-indigo-950'
                            : 'bg-rose-50 text-rose-600'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                ))}
              </div>

              <span className="mx-1 h-4 w-px bg-gray-200" />

              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['pending', '待处理'],
                    ['removed', '已下架'],
                    ['dismissed', '已忽略'],
                    ['all', '全部'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadReports(1, reportKind, value, reportQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      reportStatus === value
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="ml-auto flex items-center gap-2">
                <input
                  value={reportQ}
                  onChange={(e) => setReportQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadReports(1, reportKind, reportStatus, reportQ);
                  }}
                  placeholder="搜索内容或昵称"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-44 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadReports(1, reportKind, reportStatus, reportQ)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                >
                  搜索
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">
              {loadingReports && !reports ? (
                <div className="p-8 text-center text-sm text-gray-400">加载中…</div>
              ) : !reports?.items.length ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  {reportStatus === 'pending' ? '没有待处理的举报' : '没有符合条件的举报'}
                </div>
              ) : (
                reports.items.map((item) => {
                  const contentState = item.removedAt
                    ? {
                        label: `已下架${item.removedReason ? ` · ${item.removedReason}` : ''}`,
                        tone: 'text-gray-500',
                      }
                    : item.hiddenAt
                      ? { label: '举报过多已隐藏', tone: 'text-rose-600' }
                      : item.kind === 'drift'
                        ? {
                            label:
                              item.status === 'pool'
                                ? '池中'
                                : item.status === 'fished'
                                  ? '已被捞走'
                                  : '展示中',
                            tone: 'text-sky-600',
                          }
                        : item.kind === 'wish'
                          ? {
                              label: item.status === 'done' ? '已实现' : '挂在墙上',
                              tone: 'text-amber-700',
                            }
                          : { label: '展示中', tone: 'text-rose-500' };

                  return (
                    <div key={`${item.kind}-${item.id}`} className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${
                                REPORT_KIND_TONE[item.kind]
                              }`}
                            >
                              <Flag className="w-3 h-3" />
                              {REPORT_KIND_LABEL[item.kind]}
                            </span>
                            {item.title && (
                              <span className="text-sm font-semibold text-gray-900">
                                {item.title}
                              </span>
                            )}
                            {item.pendingCount > 0 && (
                              <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700">
                                待处理 {item.pendingCount}
                              </span>
                            )}
                            {item.handledCount > 0 && (
                              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-600">
                                已处理 {item.handledCount}
                              </span>
                            )}
                          </div>

                          <p className="mt-2 text-sm text-gray-900 break-words whitespace-pre-wrap">
                            {item.text}
                          </p>
                          {item.extra && (
                            <p className="mt-1 text-[11px] text-gray-500">{item.extra}</p>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                            <span>
                              作者：{item.author?.name ?? '已注销'}
                              {item.author ? `（#${item.author.id}）` : ''}
                              {item.author?.banned && (
                                <span className="ml-1 text-rose-600">已封禁</span>
                              )}
                            </span>
                            <span>{formatTime(item.createdAt)}</span>
                            <span className={contentState.tone}>{contentState.label}</span>
                            <span className="text-rose-600">
                              累计举报 {item.reportCount}
                            </span>
                          </div>

                          <div className="mt-2 space-y-1.5 rounded-xl bg-gray-50 px-3 py-2">
                            {item.reports.map((r) => (
                              <div
                                key={r.id}
                                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]"
                              >
                                <span
                                  className={`rounded px-1.5 py-0.5 font-medium ${
                                    r.status === 'pending'
                                      ? 'bg-amber-50 text-amber-700'
                                      : r.status === 'removed'
                                        ? 'bg-rose-50 text-rose-600'
                                        : 'bg-gray-200 text-gray-500'
                                  }`}
                                >
                                  {REPORT_STATUS_LABEL[r.status] ?? r.status}
                                </span>
                                <span className="text-gray-700 break-words">
                                  {r.reason}
                                </span>
                                <span className="text-gray-400">
                                  {r.reporter?.name ?? '已注销'}
                                  {r.reporter?.isGuest ? ' · 游客' : ''} ·{' '}
                                  {formatTime(r.createdAt)}
                                </span>
                                {r.handledAt && (
                                  <span className="text-gray-400">
                                    · 处理于 {formatTime(r.handledAt)}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>

                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {item.pendingCount > 0 && (
                              <>
                                {!item.removedAt && (
                                  <button
                                    onClick={() => reportAction(item, 'remove')}
                                    className="px-2.5 py-1.5 rounded-lg text-xs bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                                  >
                                    下架内容
                                  </button>
                                )}
                                <button
                                  onClick={() => reportAction(item, 'dismiss')}
                                  className="px-2.5 py-1.5 rounded-lg text-xs border border-gray-200 text-gray-600 hover:border-gray-300 hover:bg-gray-50 transition"
                                >
                                  忽略举报（不处理）
                                </button>
                              </>
                            )}
                            {item.removedAt && (
                              <button
                                onClick={() => reportAction(item, 'restore')}
                                className="px-2.5 py-1.5 rounded-lg text-xs bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 transition"
                              >
                                恢复展示
                              </button>
                            )}
                            {item.author && !item.author.banned && (
                              <button
                                onClick={() =>
                                  reportBanAuthor(item.author!.id, item.author!.name)
                                }
                                className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                              >
                                封禁作者
                              </button>
                            )}
                            <span className="ml-auto text-[11px] text-gray-400">
                              最近举报 {formatTime(item.latestAt)}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {reports && reports.total > 0 && (
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  共 {reports.total} 条内容 · 第 {reports.page} /{' '}
                  {Math.max(1, Math.ceil(reports.total / PAGE_SIZE))} 页
                </span>
                <div className="flex items-center gap-2">
                  <PageJump
                    totalPages={Math.max(1, Math.ceil(reports.total / PAGE_SIZE))}
                    onJump={(p) => loadReports(p, reportKind, reportStatus, reportQ)}
                  />
                  <button
                    onClick={() => loadReports(reports.page - 1)}
                    disabled={reports.page <= 1 || loadingReports}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    onClick={() => loadReports(reports.page + 1)}
                    disabled={
                      reports.page * PAGE_SIZE >= reports.total || loadingReports
                    }
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {/* 漂流瓶监管 */}
        {tab === 'drift' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Waves className="w-4 h-4 text-sky-500" />
                  <h3 className="font-bold text-gray-900">漂流瓶监管</h3>
                  <span className="text-[11px] text-gray-400">
                    内容与处置全部留痕，下架不删记录
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-[11px] ${features.drift ? 'text-gray-500' : 'text-rose-500'}`}
                    title="关闭后聊天页侧栏入口、个人设置里的开关以及相关接口一起失效"
                  >
                    {features.drift ? '功能已开启' : '功能已关闭'}
                  </span>
                  <Toggle
                    on={features.drift}
                    disabled={featureBusy === 'drift'}
                    label="漂流瓶功能开关"
                    onToggle={() => toggleFeature('drift')}
                  />
                  <button
                    onClick={() => loadDrift(driftPage)}
                    disabled={loadingDrift}
                    className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {loadingDrift ? '刷新中…' : '刷新'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 md:grid-cols-5 gap-2">
                {[
                  ['池中漂着', drift?.stats.pool ?? 0, 'text-sky-600'],
                  ['今日投放', drift?.stats.todayThrows ?? 0, 'text-amber-600'],
                  ['今日捞取', drift?.stats.todayFishes ?? 0, 'text-emerald-600'],
                  ['今日回信', drift?.stats.todayReplies ?? 0, 'text-violet-600'],
                  ['待处理', drift?.stats.pending ?? 0, 'text-rose-600'],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2.5">
                    <div className="text-[11px] text-gray-500">{label}</div>
                    <div className={`text-xl font-bold ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', '全部'],
                    ['pool', '漂着'],
                    ['fished', '已捞'],
                    ['removed', '已下架'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadDrift(1, value, driftReview, driftQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      driftStatus === value
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="mx-1 h-4 w-px bg-gray-200" />

              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['pending', '待处理'],
                    ['handled', '已处理'],
                    ['all', '全部'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadDrift(1, driftStatus, value, driftQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      driftReview === value
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={driftQ}
                  onChange={(e) => setDriftQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadDrift(1, driftStatus, driftReview, driftQ);
                  }}
                  placeholder="搜索内容"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-40 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadDrift(1, driftStatus, driftReview, driftQ)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                >
                  搜索
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">
              {loadingDrift && !drift ? (
                <div className="p-8 text-center text-sm text-gray-400">加载中…</div>
              ) : !drift?.items.length ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  {driftReview === 'pending'
                    ? '没有待处理的瓶子'
                    : driftReview === 'handled'
                      ? '没有已处理的瓶子'
                      : '没有符合条件的瓶子'}
                </div>
              ) : (
                drift.items.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-gray-900 break-words whitespace-pre-wrap">
                          {item.content}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                          <span>
                            作者：{item.author?.name ?? '已注销'}
                            {item.author ? `（#${item.author.id}）` : ''}
                            {item.author?.banned && (
                              <span className="ml-1 text-rose-600">已封禁</span>
                            )}
                          </span>
                          <span>{new Date(item.createdAt).toLocaleString('zh-CN')}</span>
                          <span
                            className={
                              item.removedAt
                                ? 'text-gray-500'
                                : item.hiddenAt
                                  ? 'text-rose-600'
                                  : item.status === 'pool'
                                    ? 'text-sky-600'
                                    : 'text-emerald-600'
                            }
                          >
                            {item.removedAt
                              ? `已下架${item.removedReason ? ` · ${item.removedReason}` : ''}`
                              : item.hiddenAt
                                ? '举报过多已隐藏'
                                : item.status === 'pool'
                                  ? '池中'
                                  : item.repliedAt
                                    ? '已被捞并回信'
                                    : '已被捞，未回信'}
                          </span>
                          {item.reportCount > 0 && (
                            <span className="text-rose-600">举报 {item.reportCount}</span>
                          )}
                        </div>
                        {item.reply && (
                          <div className="mt-2 border-l-2 border-amber-300 pl-2 text-[12px] text-gray-600">
                            回信：{item.reply}
                          </div>
                        )}
                        {item.reports.length > 0 && (
                          <div className="mt-1 text-[11px] text-rose-500">
                            举报理由：{item.reports.map((r) => r.reason).join('、')}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.removedAt ? (
                          <button
                            onClick={() => driftAction(item.id, 'restore')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 transition"
                          >
                            恢复
                          </button>
                        ) : (
                          <button
                            onClick={() => driftAction(item.id, 'remove')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                          >
                            下架
                          </button>
                        )}
                        {item.author && !item.author.banned && (
                          <button
                            onClick={() => driftBanAuthor(item.author!.id, item.author!.name)}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                          >
                            封禁作者
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {drift && drift.stats.total > 20 && (
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  共 {drift.stats.total} 条 · 第 {drift.page} 页
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => loadDrift(Math.max(1, driftPage - 1))}
                    disabled={driftPage <= 1 || loadingDrift}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    onClick={() => loadDrift(driftPage + 1)}
                    disabled={driftPage * 20 >= drift.stats.total || loadingDrift}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 许愿墙监管 */}
        {tab === 'wish' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <HeartHandshake className="w-4 h-4 text-amber-500" />
                  <h3 className="font-bold text-gray-900">许愿墙监管</h3>
                  <span className="text-[11px] text-gray-400">
                    匿名但留痕，下架不删记录
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-[11px] ${features.wish ? 'text-gray-500' : 'text-rose-500'}`}
                    title="关闭后聊天页侧栏入口、个人设置里的开关以及相关接口一起失效"
                  >
                    {features.wish ? '功能已开启' : '功能已关闭'}
                  </span>
                  <Toggle
                    on={features.wish}
                    disabled={featureBusy === 'wish'}
                    label="许愿墙功能开关"
                    onToggle={() => toggleFeature('wish')}
                  />
                  <button
                    onClick={() => loadWish(wishPage)}
                    disabled={loadingWish}
                    className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {loadingWish ? '刷新中…' : '刷新'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 md:grid-cols-6 gap-2">
                {[
                  ['墙上挂着', wish?.stats.wall ?? 0, 'text-amber-600'],
                  ['今日许愿', wish?.stats.todayWishes ?? 0, 'text-sky-600'],
                  ['今日回应', wish?.stats.todayHelps ?? 0, 'text-emerald-600'],
                  ['已实现', wish?.stats.done ?? 0, 'text-violet-600'],
                  ['待处理', wish?.stats.pending ?? 0, 'text-rose-600'],
                  ['已下架', wish?.stats.removed ?? 0, 'text-gray-500'],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2.5">
                    <div className="text-[11px] text-gray-500">{label}</div>
                    <div className={`text-xl font-bold ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', '全部'],
                    ['open', '挂着'],
                    ['done', '已实现'],
                    ['removed', '已下架'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadWish(1, value, wishReview, wishQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      wishStatus === value
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="mx-1 h-4 w-px bg-gray-200" />

              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['pending', '待处理'],
                    ['handled', '已处理'],
                    ['all', '全部'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadWish(1, wishStatus, value, wishQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      wishReview === value
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={wishQ}
                  onChange={(e) => setWishQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadWish(1, wishStatus, wishReview, wishQ);
                  }}
                  placeholder="搜索内容"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-40 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadWish(1, wishStatus, wishReview, wishQ)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                >
                  搜索
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">
              {loadingWish && !wish ? (
                <div className="p-8 text-center text-sm text-gray-400">加载中…</div>
              ) : !wish?.items.length ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  {wishReview === 'pending'
                    ? '没有待处理的愿望'
                    : wishReview === 'handled'
                      ? '没有已处理的愿望'
                      : '没有符合条件的愿望'}
                </div>
              ) : (
                wish.items.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-gray-900 break-words whitespace-pre-wrap">
                          {item.content}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                          <span className="text-amber-600">
                            {WISH_CAT_LABEL[item.category] ?? '随便聊聊'}
                          </span>
                          <span>
                            作者：{item.author?.name ?? '已注销'}
                            {item.author ? `（#${item.author.id}）` : ''}
                            {item.author?.banned && (
                              <span className="ml-1 text-rose-600">已封禁</span>
                            )}
                          </span>
                          <span>{new Date(item.createdAt).toLocaleString('zh-CN')}</span>
                          <span
                            className={
                              item.removedAt
                                ? 'text-gray-500'
                                : item.hiddenAt
                                  ? 'text-rose-600'
                                  : item.status === 'done'
                                    ? 'text-violet-600'
                                    : 'text-amber-600'
                            }
                          >
                            {item.removedAt
                              ? `已下架${item.removedReason ? ` · ${item.removedReason}` : ''}`
                              : item.hiddenAt
                                ? '举报过多已隐藏'
                                : item.status === 'done'
                                  ? '已实现'
                                  : '挂在墙上'}
                          </span>
                          <span>{item.replyCount} 条回应</span>
                          {item.reportCount > 0 && (
                            <span className="text-rose-600">举报 {item.reportCount}</span>
                          )}
                        </div>
                        {item.replies.length > 0 && (
                          <div className="mt-2 space-y-1 border-l-2 border-amber-300 pl-2 text-[12px] text-gray-600">
                            {item.replies.map((r, i) => (
                              <div key={i} className="break-words">
                                回应：{r.content}
                              </div>
                            ))}
                          </div>
                        )}
                        {item.reports.length > 0 && (
                          <div className="mt-1 text-[11px] text-rose-500">
                            举报理由：{item.reports.map((r) => r.reason).join('、')}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.removedAt ? (
                          <button
                            onClick={() => wishAction(item.id, 'restore')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 transition"
                          >
                            恢复
                          </button>
                        ) : (
                          <button
                            onClick={() => wishAction(item.id, 'remove')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                          >
                            下架
                          </button>
                        )}
                        {item.author && !item.author.banned && (
                          <button
                            onClick={() => wishBanAuthor(item.author!.id, item.author!.name)}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                          >
                            封禁作者
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {wish && wish.stats.total > 20 && (
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  共 {wish.stats.total} 条 · 第 {wish.page} 页
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => loadWish(Math.max(1, wishPage - 1))}
                    disabled={wishPage <= 1 || loadingWish}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    onClick={() => loadWish(wishPage + 1)}
                    disabled={wishPage * 20 >= wish.stats.total || loadingWish}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'tacit' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Puzzle className="w-4 h-4 text-violet-500" />
                  <h3 className="font-bold text-gray-900">默契测验</h3>
                  <span className="text-[11px] text-gray-400">
                    一出一答，按答案一致数算默契分
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-[11px] ${features.tacit ? 'text-gray-500' : 'text-rose-500'}`}
                    title="关闭后聊天页侧栏入口、个人设置里的开关以及相关接口一起失效"
                  >
                    {features.tacit ? '功能已开启' : '功能已关闭'}
                  </span>
                  <Toggle
                    on={features.tacit}
                    disabled={featureBusy === 'tacit'}
                    label="默契测验功能开关"
                    onToggle={() => toggleFeature('tacit')}
                  />
                  <button
                    onClick={loadTacit}
                    disabled={loadingTacit}
                    className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {loadingTacit ? '刷新中…' : '刷新'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                {[
                  ['测验总数', tacitAdmin?.stats.total ?? 0, 'text-violet-600'],
                  ['已完成', tacitAdmin?.stats.completed ?? 0, 'text-emerald-600'],
                  ['今日新建', tacitAdmin?.stats.todayCreated ?? 0, 'text-sky-600'],
                  ['今日完成', tacitAdmin?.stats.todayCompleted ?? 0, 'text-rose-600'],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2.5">
                    <div className="text-[11px] text-gray-500">{label}</div>
                    <div className={`text-xl font-bold ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <h3 className="font-bold text-gray-900">每卷题量</h3>
              <p className="mt-1 text-[11px] text-gray-400">
                只影响新生成的问卷，已经发出去的问卷仍按原来的题数结算。
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {[6, 8, 10, 12].map((n) => (
                  <button
                    key={n}
                    onClick={() => setTacitQuestions(n)}
                    disabled={tacitBusy}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition disabled:opacity-50 ${
                      tacitAdmin?.questions === n
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {n} 道
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-gray-900">开放分类</h3>
                <span className="text-[11px] text-gray-400">关掉的分类不再出现在出卷页</span>
              </div>
              <div className="mt-3 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {TACIT_CATEGORIES.map((meta) => (
                  <div
                    key={meta.key}
                    className="flex items-center gap-3 rounded-xl border border-gray-200 px-3 py-2.5"
                  >
                    <span className="text-lg leading-none">{meta.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium text-gray-900">{meta.label}</div>
                      <div className="truncate text-[11px] text-gray-400">{meta.desc}</div>
                    </div>
                    <Toggle
                      on={tacitAdmin?.categories?.[meta.key] !== false}
                      disabled={tacitBusy}
                      label={`${meta.label}分类开关`}
                      onToggle={() => toggleTacitCategory(meta.key)}
                    />
                  </div>
                ))}
              </div>
            </div>

            {loadingTacit && !tacitAdmin && (
              <div className="py-10 text-center text-sm text-gray-400">正在加载设置…</div>
            )}
          </div>
        )}

        {tab === 'dating' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <h3 className="font-bold text-gray-900">同频监管</h3>
                  <span className="text-[11px] text-gray-400">
                    联系方式默认打码，下架不删记录
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-[11px] ${features.dating ? 'text-gray-500' : 'text-rose-500'}`}
                    title="关闭后聊天页侧栏入口、个人设置里的开关以及相关接口一起失效"
                  >
                    {features.dating ? '功能已开启' : '功能已关闭'}
                  </span>
                  <Toggle
                    on={features.dating}
                    disabled={featureBusy === 'dating'}
                    label="同频功能开关"
                    onToggle={() => toggleFeature('dating')}
                  />
                  <button
                    onClick={() => loadDating(datingPage)}
                    disabled={loadingDating}
                    className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                  >
                    {loadingDating ? '刷新中…' : '刷新'}
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 md:grid-cols-6 gap-2">
                {[
                  ['展示中', dating?.stats.open ?? 0, 'text-rose-600'],
                  ['今日发布', dating?.stats.todayCreated ?? 0, 'text-sky-600'],
                  ['留言总数', dating?.stats.comments ?? 0, 'text-emerald-600'],
                  ['联系方式申请', dating?.stats.contactRequests ?? 0, 'text-violet-600'],
                  ['待处理', dating?.stats.pending ?? 0, 'text-rose-600'],
                  ['已下架', dating?.stats.removed ?? 0, 'text-gray-500'],
                ].map(([label, value, tone]) => (
                  <div key={label as string} className="rounded-xl bg-gray-50 px-3 py-2.5">
                    <div className="text-[11px] text-gray-500">{label}</div>
                    <div className={`text-xl font-bold ${tone}`}>{value}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-3 flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['all', '全部'],
                    ['open', '展示中'],
                    ['removed', '已下架'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadDating(1, value, datingReview, datingQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      datingStatus === value
                        ? 'bg-amber-400 text-indigo-950'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <span className="mx-1 h-4 w-px bg-gray-200" />

              <div className="flex items-center gap-1.5">
                {(
                  [
                    ['pending', '待处理'],
                    ['handled', '已处理'],
                    ['all', '全部'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    onClick={() => loadDating(1, datingStatus, value, datingQ)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                      datingReview === value
                        ? 'bg-gray-900 text-white'
                        : 'bg-white text-gray-600 border border-gray-200 hover:border-gray-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={datingQ}
                  onChange={(e) => setDatingQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadDating(1, datingStatus, datingReview, datingQ);
                  }}
                  placeholder="搜索昵称或简介"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-44 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadDating(1, datingStatus, datingReview, datingQ)}
                  className="px-3 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                >
                  搜索
                </button>
              </div>
            </div>

            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm divide-y divide-gray-100">
              {loadingDating && !dating ? (
                <div className="p-8 text-center text-sm text-gray-400">加载中…</div>
              ) : !dating?.items.length ? (
                <div className="p-8 text-center text-sm text-gray-400">
                  {datingReview === 'pending'
                    ? '没有待处理的资料'
                    : datingReview === 'handled'
                      ? '没有已处理的资料'
                      : '没有符合条件的资料'}
                </div>
              ) : (
                dating.items.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* 头像缩略图：审核时先看人像，老资料回落到第一张照片 */}
                          <span
                            className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-[12px] font-semibold"
                            style={{ background: 'var(--panel-2)', color: 'var(--mist-2)' }}
                          >
                            {item.avatarUrl || item.photoList[0] ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.avatarUrl || item.photoList[0]}
                                alt=""
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              (item.name || '?').slice(0, 1)
                            )}
                          </span>
                          <span className="text-sm font-semibold text-gray-900">{item.name}</span>
                          <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">
                            {DATING_GENDER_LABEL[item.gender] ?? '保密'}
                            {item.age ? ` · ${item.age}岁` : ''}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-gray-500">
                          {[
                            item.birthMonth?.replace('-', '.'),
                            item.hometown,
                            item.residence,
                            item.education,
                            item.height ? `${item.height}cm` : '',
                            item.weight ? `${item.weight}kg` : '',
                            item.occupation,
                            item.maritalStatus,
                            `联系方式：${
                              item.contactVisibility === 'public'
                                ? '公开'
                                : item.contactVisibility === 'request'
                                  ? '申请可见'
                                  : '保密'
                            }`,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <p className="mt-1.5 text-sm text-gray-900 break-words whitespace-pre-wrap">
                          {item.intro}
                        </p>
                        {item.criteria && (
                          <p className="mt-1 text-[12px] text-gray-600 break-words whitespace-pre-wrap">
                            择偶标准：{item.criteria}
                          </p>
                        )}
                        {item.photoList.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {item.photoList.map((ph) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={ph}
                                src={ph}
                                alt=""
                                className="h-14 w-14 rounded-lg object-cover"
                              />
                            ))}
                          </div>
                        )}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-500">
                          <span>
                            作者：{item.author?.name ?? '已注销'}
                            {item.author ? `（#${item.author.id}）` : ''}
                            {item.author?.banned && (
                              <span className="ml-1 text-rose-600">已封禁</span>
                            )}
                          </span>
                          <span>{new Date(item.createdAt).toLocaleString('zh-CN')}</span>
                          <span
                            className={
                              item.removedAt
                                ? 'text-gray-500'
                                : item.hiddenAt
                                  ? 'text-rose-600'
                                  : 'text-rose-500'
                            }
                          >
                            {item.removedAt
                              ? `已下架${item.removedReason ? ` · ${item.removedReason}` : ''}`
                              : item.hiddenAt
                                ? '举报过多已隐藏'
                                : '展示中'}
                          </span>
                          <span>{item.commentTotal} 条留言</span>
                          <span>同意联系方式 {item.approvedContacts}</span>
                          {item.reportCount > 0 && (
                            <span className="text-rose-600">举报 {item.reportCount}</span>
                          )}
                        </div>
                        {item.comments.length > 0 && (
                          <div className="mt-2 space-y-1 border-l-2 border-rose-300 pl-2 text-[12px] text-gray-600">
                            {item.comments.map((c, i) => (
                              <div key={i} className="break-words">
                                留言：{c.content}
                              </div>
                            ))}
                          </div>
                        )}
                        {item.reports.length > 0 && (
                          <div className="mt-1 text-[11px] text-rose-500">
                            举报理由：{item.reports.map((r) => r.reason).join('、')}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {item.removedAt ? (
                          <button
                            onClick={() => datingAction(item.id, 'restore')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-white text-gray-700 border border-gray-200 hover:bg-gray-50 transition"
                          >
                            恢复
                          </button>
                        ) : (
                          <button
                            onClick={() => datingAction(item.id, 'remove')}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-rose-50 text-rose-600 hover:bg-rose-100 transition"
                          >
                            下架
                          </button>
                        )}
                        {item.author && !item.author.banned && (
                          <button
                            onClick={() => datingBanAuthor(item.author!.id, item.author!.name)}
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-900 text-white hover:bg-gray-800 transition"
                          >
                            封禁作者
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            {dating && dating.stats.total > 20 && (
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>
                  共 {dating.stats.total} 条 · 第 {dating.page} 页
                </span>
                <div className="flex gap-2">
                  <button
                    onClick={() => loadDating(Math.max(1, datingPage - 1))}
                    disabled={datingPage <= 1 || loadingDating}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    上一页
                  </button>
                  <button
                    onClick={() => loadDating(datingPage + 1)}
                    disabled={datingPage * 20 >= dating.stats.total || loadingDating}
                    className="px-3 py-1.5 rounded-lg border border-gray-200 disabled:opacity-40"
                  >
                    下一页
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 机器人设置 */}
        {tab === 'schedule' && <ScheduleSettings flash={flash} />}

        {tab === 'agreement' && (
          <div className="space-y-4">
            {/* 两份协议总览：点卡片切换编辑对象 */}
            <div className="grid gap-3 md:grid-cols-2">
              {(['privacy', 'terms'] as const).map((kind) => {
                const doc = agreements?.find((d) => d.kind === kind);
                const active = agreementKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => selectAgreement(kind)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      active
                        ? 'border-amber-400 bg-gray-50 shadow-sm ring-1 ring-amber-200'
                        : 'border-gray-200 bg-white hover:border-amber-300'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <ScrollText
                        className={`w-4 h-4 ${active ? 'text-amber-600' : 'text-gray-400'}`}
                      />
                      <span className="font-semibold text-gray-900">
                        {AGREEMENT_META[kind].short}
                      </span>
                      <span className="ml-auto rounded-full bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                        v{doc?.version ?? 1}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[11.5px] leading-relaxed text-gray-500">
                      {AGREEMENT_META[kind].tagline}
                    </p>
                    <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
                      <span>更新于 {doc ? formatTime(doc.updatedAt) : '—'}</span>
                      <span>当前版本 {doc?.accepted ?? 0} 人同意</span>
                      <span>{doc ? `${doc.content.length} 字` : ''}</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 编辑器 */}
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <PencilLine className="w-4 h-4 text-amber-500" />
                  <h3 className="font-bold text-gray-900">
                    编辑{AGREEMENT_META[agreementKind].short}
                  </h3>
                  <span className="text-[11px] text-gray-400">
                    保存后生成 v{(currentAgreementDoc?.version ?? 0) + 1}，旧版本原样保留
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <a
                    href={AGREEMENT_META[agreementKind].path}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-gray-500 transition hover:bg-gray-100"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    前台查看
                  </a>
                  <div className="flex items-center gap-1 rounded-lg bg-gray-100 p-0.5">
                    {(
                      [
                        ['edit', '编辑'],
                        ['preview', '预览'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setAgreementMode(mode);
                          if (mode === 'edit') setViewVersion(null);
                        }}
                        className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition ${
                          agreementMode === mode && viewVersion === null
                            ? 'bg-white text-gray-900 shadow-sm'
                            : 'text-gray-500 hover:text-gray-700'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {viewedAgreement && (
                <div className="flex flex-wrap items-center gap-2 border-b border-amber-100 bg-amber-50 px-4 py-2 text-[11.5px] text-amber-800">
                  <Eye className="w-3.5 h-3.5" />
                  正在查看 v{viewedAgreement.version}（只读）
                  <button
                    type="button"
                    onClick={() => setViewVersion(null)}
                    className="ml-auto rounded-lg px-2 py-1 text-[11px] text-amber-800 transition hover:bg-amber-100"
                  >
                    返回编辑
                  </button>
                  <button
                    type="button"
                    onClick={() => restoreAgreement(viewedAgreement.version)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-medium text-indigo-950 transition hover:bg-amber-300"
                  >
                    <RotateCcw className="w-3 h-3" />
                    恢复为新版本
                  </button>
                </div>
              )}

              <div className="p-4">
                {viewedAgreement ? (
                  <div
                    className="agreement-prose max-h-[560px] overflow-y-auto rounded-xl border border-gray-200 bg-gray-50/70 px-5 py-4 text-left"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(viewedAgreement.content) }}
                  />
                ) : agreementMode === 'preview' ? (
                  <div
                    className="agreement-prose max-h-[560px] overflow-y-auto rounded-xl border border-gray-200 bg-gray-50/70 px-5 py-4 text-left"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(agreementDraft) }}
                  />
                ) : (
                  <textarea
                    value={agreementDraft}
                    onChange={(e) => setAgreementDraft(e.target.value)}
                    spellCheck={false}
                    aria-label={`${AGREEMENT_META[agreementKind].short}正文`}
                    className="h-[520px] w-full resize-y rounded-xl border border-gray-200 bg-white px-4 py-3 font-mono text-[12.5px] leading-relaxed text-gray-800 outline-none transition placeholder:text-gray-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                    placeholder="在这里写协议正文，支持 Markdown 语法"
                  />
                )}

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input
                    value={agreementNote}
                    onChange={(e) => setAgreementNote(e.target.value)}
                    maxLength={120}
                    placeholder="这次改了什么？（选填，会记进版本历史）"
                    className="min-w-0 flex-1 rounded-xl border border-gray-200 px-3 py-2 text-xs text-gray-700 outline-none transition placeholder:text-gray-300 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
                  />
                  <span className="text-[11px] tabular-nums text-gray-400">
                    {agreementDraft.length} 字
                  </span>
                  <button
                    type="button"
                    onClick={saveAgreement}
                    disabled={savingAgreement || loadingAgreement}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-medium text-indigo-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {savingAgreement ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    {savingAgreement ? '保存中…' : '保存并发布'}
                  </button>
                </div>

                <p className="mt-2.5 text-[11px] leading-relaxed text-gray-400">
                  支持 Markdown：<code>##</code> 章节（会进目录）、<code>###</code> 小节、
                  <code>- </code>要点、<code>**加粗**</code>、<code>&gt; </code>导读卡片。
                  段落之间空一行即可，阅读页会自动排版。
                </p>
              </div>
            </div>

            {/* 版本历史 */}
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 px-4 py-3">
                <History className="w-4 h-4 text-amber-500" />
                <h3 className="font-bold text-gray-900">版本历史</h3>
                <span className="text-[11px] text-gray-400">
                  共 {currentAgreementDoc?.history.length ?? 0} 个版本，每次保存都会留下记录
                </span>
                <button
                  type="button"
                  onClick={() => loadAgreements()}
                  disabled={loadingAgreement}
                  className="ml-auto rounded-lg px-3 py-1.5 text-xs text-gray-500 transition hover:bg-gray-100 disabled:opacity-50"
                >
                  {loadingAgreement ? '刷新中…' : '刷新'}
                </button>
              </div>

              {!agreements && loadingAgreement && (
                <div className="px-4 py-8 text-center text-xs text-gray-400">加载中…</div>
              )}

              <div className="divide-y divide-gray-100">
                {(currentAgreementDoc?.history ?? []).map((h) => (
                  <div key={h.version} className="flex flex-wrap items-center gap-2 px-4 py-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                        h.version === currentAgreementDoc?.version
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      v{h.version}
                    </span>
                    <span className="min-w-0 text-xs text-gray-700">
                      {h.note || '未填写说明'}
                    </span>
                    <span className="text-[11px] text-gray-400">{formatTime(h.createdAt)}</span>
                    <span className="text-[11px] text-gray-400">{h.accepted} 人同意</span>
                    {h.version === currentAgreementDoc?.version && (
                      <span className="text-[10px] text-emerald-600">当前生效</span>
                    )}

                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setViewVersion(h.version);
                          setRestoreConfirm(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-gray-500 transition hover:bg-gray-100"
                      >
                        <Eye className="w-3 h-3" />
                        查看
                      </button>
                      {restoreConfirm === h.version ? (
                        <>
                          <button
                            type="button"
                            onClick={() => restoreAgreement(h.version)}
                            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-medium text-indigo-950 transition hover:bg-amber-300"
                          >
                            确认恢复
                          </button>
                          <button
                            type="button"
                            onClick={() => setRestoreConfirm(null)}
                            className="rounded-lg px-2 py-1 text-[11px] text-gray-400 transition hover:bg-gray-100"
                          >
                            取消
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setRestoreConfirm(h.version)}
                          disabled={h.version === currentAgreementDoc?.version}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-gray-500 transition hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <RotateCcw className="w-3 h-3" />
                          恢复
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {currentAgreementDoc && currentAgreementDoc.history.length === 0 && (
                <div className="px-4 py-8 text-center text-xs text-gray-400">还没有版本记录</div>
              )}
            </div>
          </div>
        )}

        {tab === 'bot' && (
          <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-gray-100">
              <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-gray-900">景天小助手</h3>
                  {bot && (
                    <span
                      className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                        bot.enabled
                          ? 'bg-emerald-50 text-emerald-600'
                          : 'bg-gray-100 text-gray-500'
                      }`}
                    >
                      {bot.enabled ? '运行中' : '已关闭'}
                    </span>
                  )}
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  默认全部开启。关闭某项能力后，群内触发相关指令将不再回复。
                </p>
              </div>
            </div>

            {loadingBot && !bot ? (
              <div className="py-12 text-center text-gray-400">
                <Loader2 className="w-5 h-5 animate-spin inline" />
              </div>
            ) : bot ? (
              <>
                {/* 总开关 */}
                <div className="flex items-start gap-3 p-4 border-b border-gray-100 bg-amber-50/40">
                  <div className="w-9 h-9 rounded-lg bg-white border border-amber-200 flex items-center justify-center shrink-0">
                    <Power className="w-4 h-4 text-amber-600" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900">机器人总开关</p>
                    <p className="text-xs text-gray-500 mt-0.5">
                      关闭后小助手不再回复任何群消息，也不再发每日提示
                    </p>
                  </div>
                  <Toggle
                    on={bot.enabled}
                    disabled={savingBot}
                    label="机器人总开关"
                    onToggle={() => toggleBot('enabled')}
                  />
                </div>

                {/* 各项能力 */}
                <div className={`divide-y divide-gray-100 ${bot.enabled ? '' : 'opacity-45'}`}>
                  {BOT_FEATURES.map(({ key, label, desc, icon: Icon }) => (
                    <div key={key} className="flex items-start gap-3 px-4 py-3.5">
                      <div className="w-8 h-8 rounded-lg bg-gray-50 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 text-gray-500" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium text-gray-800">{label}</p>
                        <p className="text-xs text-gray-400 mt-0.5">{desc}</p>
                      </div>
                      <Toggle
                        on={bot[key]}
                        disabled={!bot.enabled || savingBot}
                        label={label}
                        onToggle={() => toggleBot(key)}
                      />
                    </div>
                  ))}
                </div>

                <p className="px-4 py-3 text-xs text-gray-400 border-t border-gray-100">
                  保存后立即写入数据库，群内最多 15 秒内生效；关闭某功能只影响新的回复，不影响已有聊天记录。
                </p>
              </>
            ) : (
              <div className="py-12 text-center text-sm text-gray-400">
                加载失败，请切换到其他标签页后重试
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3">
              <span className="text-xs text-gray-500">
                群里冷场时需要有人接话，另有一套「群聊陪聊」机器人
              </span>
              <button
                type="button"
                onClick={() => switchTab('ambient')}
                className="ml-auto inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-xs font-medium text-gray-600 transition hover:border-amber-300 hover:text-amber-700"
              >
                去群聊陪聊
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          </div>
        )}

        {/* 群聊陪聊机器人：冷场时由几个「同事」把话接下去 */}
        {tab === 'ambient' && (
          <div className="space-y-4">
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-gray-100">
              <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                <MessagesSquare className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-gray-900">群聊陪聊机器人</h3>
                  <span
                    className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                      ambientEnabled && ambientCount > 0
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'bg-gray-100 text-gray-500'
                    }`}
                  >
                    {ambientEnabled && ambientCount > 0
                      ? `${ambientCount} 个在聊`
                      : ambientEnabled
                        ? '已开启·未派人'
                        : '已关闭'}
                  </span>
                </div>
                <p className="text-xs text-gray-400 mt-0.5">
                  几个拟人账号在景天大群里陪聊：没人说话时先开个话题，其他人隔几秒跟着搭两句，聊得热时偶尔插一句，匿名聊天也会用这些口吻兜底。其它群不出现。
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3 p-4 border-b border-gray-100 bg-amber-50/40">
              <div className="w-9 h-9 rounded-lg bg-white border border-amber-200 flex items-center justify-center shrink-0">
                <Power className="w-4 h-4 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-gray-900">陪聊总开关</p>
                <p className="text-xs text-gray-500 mt-0.5">
                  关闭后群里不会再有陪聊发言，已有聊天记录保留
                </p>
              </div>
              <Toggle
                on={ambientEnabled}
                disabled={savingAmbient}
                label="陪聊总开关"
                onToggle={() => {
                  setAmbientEnabled((v) => !v);
                  setAmbientDirty(true);
                }}
              />
            </div>

            {/* 启动数量 */}
            <div className={`px-4 py-3.5 border-b border-gray-100 ${ambientEnabled ? '' : 'opacity-45'}`}>
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-gray-800">启动数量</p>
                <span className="text-[11px] text-gray-400">
                  最多 {AMBIENT_COUNT_MAX} 个，设为 0 表示不派任何人
                </span>
                <span className="ml-auto text-sm font-semibold tabular-nums text-gray-900">
                  {ambientCount}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Array.from({ length: AMBIENT_COUNT_MAX + 1 }, (_, n) => n).map((n) => (
                  <button
                    key={n}
                    type="button"
                    disabled={!ambientEnabled || savingAmbient}
                    onClick={() => {
                      setAmbientCount(n);
                      setAmbientDirty(true);
                    }}
                    className={`h-8 w-8 rounded-lg text-xs font-medium tabular-nums transition disabled:cursor-not-allowed ${
                      ambientCount === n
                        ? 'bg-amber-400 text-indigo-950 shadow-sm'
                        : 'border border-gray-200 text-gray-600 hover:border-amber-300 hover:text-amber-700'
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                按下面名单的顺序取前 {ambientCount} 个启用中的人设上岗，人设不够时会少发，不会重复占位。
              </p>
            </div>

            {/* 冷场阈值 */}
            <div className={`px-4 py-3.5 border-b border-gray-100 ${ambientEnabled ? '' : 'opacity-45'}`}>
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-gray-800">冷场判定</p>
                <span className="text-[11px] text-gray-400">
                  群里多久没有真人发言就算冷场（{AMBIENT_IDLE_MIN}-{AMBIENT_IDLE_MAX} 分钟）
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {IDLE_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!ambientEnabled || savingAmbient}
                    onClick={() => {
                      setAmbientIdle(m);
                      setAmbientDirty(true);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11.5px] font-medium transition disabled:cursor-not-allowed ${
                      ambientIdle === m
                        ? 'bg-amber-400 text-indigo-950'
                        : 'border border-gray-200 text-gray-600 hover:border-amber-300 hover:text-amber-700'
                    }`}
                  >
                    {m} 分钟
                  </button>
                ))}
                <div className="ml-1 flex items-center gap-1 rounded-lg border border-gray-200 px-2 py-1">
                  <input
                    type="number"
                    min={AMBIENT_IDLE_MIN}
                    max={AMBIENT_IDLE_MAX}
                    step={5}
                    value={ambientIdle}
                    disabled={!ambientEnabled || savingAmbient}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      setAmbientIdle(Number.isFinite(n) ? n : AMBIENT_IDLE_MIN);
                      setAmbientDirty(true);
                    }}
                    className="w-14 bg-transparent text-center text-xs tabular-nums text-gray-800 outline-none"
                    aria-label="冷场分钟数"
                  />
                  <span className="text-[11px] text-gray-400">分钟</span>
                </div>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-gray-400">
                只在上班时间内、且只在景天大群活动，下班后不再发言；冷场开话题后会有 1-3 个人接着搭话，真人一插话就收住。没人回应时，隔 15-25 分钟换个人设再嗨一次（最多两次）。同一群 10 分钟内最多开一次话题，每群每天 4-12 句，避免刷屏。
              </p>
            </div>

            {/* 人设名单 */}
            <div className={`px-4 py-3.5 ${ambientEnabled ? '' : 'opacity-45'}`}>
              <div className="flex items-center gap-2">
                <p className="text-sm font-medium text-gray-800">机器人名单</p>
                <span className="text-[11px] text-gray-400">
                  共 {personaDraft.length} 个 · 名称 1-{PERSONA_NAME_MAX} 字，在群里就是一个普通成员
                </span>
                <button
                  type="button"
                  onClick={() => void loadBot()}
                  disabled={loadingBot}
                  className="ml-auto text-[11px] text-gray-500 rounded-lg px-2 py-1 hover:bg-gray-100 disabled:opacity-50"
                >
                  {loadingBot ? '刷新中…' : '重新加载'}
                </button>
              </div>

              <div className="mt-2 divide-y divide-gray-100 rounded-xl border border-gray-200">
                {personaDraft.length === 0 && (
                  <div className="px-3 py-6 text-center text-xs text-gray-400">
                    还没有机器人，下面添加一个；也可以不添加，陪聊则不发言
                  </div>
                )}
                {personaDraft.map((p, i) => (
                  <div key={p.id ?? `new-${i}`} className="flex flex-wrap items-center gap-2 px-3 py-2">
                    <span className="w-5 text-[11px] tabular-nums text-gray-400">{i + 1}</span>
                    <input
                      value={p.name}
                      maxLength={PERSONA_NAME_MAX}
                      disabled={!ambientEnabled || savingAmbient}
                      onChange={(e) => touchPersona(i, { name: e.target.value })}
                      className="w-24 rounded-lg border border-gray-200 px-2 py-1.5 text-xs text-gray-800 outline-none transition focus:border-amber-400"
                      aria-label={`机器人 ${i + 1} 名称`}
                    />
                    <FfSelect
                      size="sm"
                      className="w-[5.5rem]"
                      value={personaStyles.find((s) => s.value === p.style)?.label ?? ''}
                      onChange={(label) => {
                        const hit = personaStyles.find((s) => s.label === label);
                        if (hit) touchPersona(i, { style: hit.value });
                      }}
                      options={personaStyles.map((s) => s.label)}
                      ariaLabel={`机器人 ${i + 1} 风格`}
                      disabled={!ambientEnabled || savingAmbient}
                    />
                    <span className="hidden min-w-0 flex-1 truncate text-[11px] text-gray-400 sm:block">
                      {personaStyles.find((s) => s.value === p.style)?.hint ?? ''}
                    </span>
                    <label className="flex items-center gap-1.5 text-[11px] text-gray-500">
                      <input
                        type="checkbox"
                        checked={p.enabled}
                        disabled={!ambientEnabled || savingAmbient}
                        onChange={(e) => touchPersona(i, { enabled: e.target.checked })}
                        className="h-3.5 w-3.5 rounded border-gray-300 text-amber-500 focus:ring-amber-200"
                      />
                      启用
                    </label>
                    <button
                      type="button"
                      onClick={() => removePersona(i)}
                      disabled={!ambientEnabled || savingAmbient}
                      className="rounded-lg p-1.5 text-gray-400 transition hover:bg-rose-50 hover:text-rose-500 disabled:cursor-not-allowed"
                      aria-label={`删除 ${p.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  value={newPersonaName}
                  onChange={(e) => setNewPersonaName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addPersona();
                    }
                  }}
                  maxLength={PERSONA_NAME_MAX}
                  disabled={!ambientEnabled || savingAmbient || personaDraft.length >= AMBIENT_COUNT_MAX}
                  placeholder="新机器人名字，如「小满」"
                  className="w-40 rounded-xl border border-gray-200 px-3 py-1.5 text-xs text-gray-800 outline-none transition placeholder:text-gray-300 focus:border-amber-400 disabled:opacity-50"
                />
                <button
                  type="button"
                  onClick={addPersona}
                  disabled={
                    !ambientEnabled ||
                    savingAmbient ||
                    !newPersonaName.trim() ||
                    personaDraft.length >= AMBIENT_COUNT_MAX
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:border-amber-300 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  添加
                </button>
                <span className="text-[11px] text-gray-400">
                  改名字 / 换风格后点右侧保存，群里立刻生效
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 px-4 py-3">
              <button
                type="button"
                onClick={saveAmbient}
                disabled={savingAmbient || !ambientDirty}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-sm font-medium text-indigo-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {savingAmbient ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Check className="h-4 w-4" />
                )}
                {savingAmbient ? '保存中…' : ambientDirty ? '保存陪聊设置' : '已是最新'}
              </button>
              <button
                type="button"
                onClick={tryAmbientTick}
                disabled={testingAmbient || savingAmbient || !ambientEnabled}
                className="inline-flex items-center gap-1.5 rounded-xl border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 transition hover:border-amber-300 hover:text-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {testingAmbient ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                {testingAmbient ? '试跑中…' : '立即试跑'}
              </button>
              <span className="text-[11px] text-gray-400">
                保存后最多 15 秒生效；机器人只有在自己发言的群里才会成为该群成员。
              </span>
              <button
                type="button"
                onClick={() => switchTab('bot')}
                className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 transition hover:text-amber-700"
              >
                去景天小助手
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          </div>
        )}
        {/* 群公告编辑弹窗：景天大群公告只能在此发布 */}
        {announcementConv && (
          <div
            className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => {
              if (!announcementSaving) setAnnouncementConv(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-card-in bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-6"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-orange-50 flex items-center justify-center shrink-0">
                  <Megaphone className="w-5 h-5 text-orange-500" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-900">
                    {announcementConv.announcement ? '修改群公告' : '发布群公告'}
                  </h3>
                  <p className="text-sm text-gray-500 mt-1 break-words">
                    「{announcementConv.name ?? '未命名群聊'}」· 每个群只保留一条公告，发布后覆盖原公告。
                  </p>
                </div>
              </div>

              <textarea
                value={announcementDraft}
                onChange={(e) => setAnnouncementDraft(e.target.value)}
                rows={5}
                maxLength={500}
                placeholder="输入公告内容，发布后群成员可在群消息右上角查看"
                className="mt-4 w-full px-3 py-2.5 text-sm rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none resize-none"
              />
              <div className="mt-1 text-[11px] text-gray-400 text-right">
                {announcementDraft.length}/500
              </div>

              <div className="flex gap-2 mt-5">
                <button
                  onClick={() => setAnnouncementConv(null)}
                  disabled={announcementSaving}
                  className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 disabled:opacity-50 transition"
                >
                  取消
                </button>
                <button
                  onClick={saveAnnouncement}
                  disabled={announcementSaving || !announcementDraft.trim()}
                  className="flex-1 py-2.5 rounded-xl bg-orange-500 text-white text-sm font-semibold hover:bg-orange-600 disabled:opacity-50 transition"
                >
                  {announcementSaving ? '发布中…' : '确认发布'}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* 统一确认卡片 */}
        {confirmAsk && (
          <div
            className="modal-backdrop-in fixed inset-0 z-[70] flex items-center justify-center bg-black/40 px-4"
            onClick={() => {
              if (!confirmBusy) setConfirmAsk(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="操作确认"
              className="modal-card-in bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-sm p-6"
            >
              <div className="flex items-start gap-3">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                    confirmAsk.danger ? 'bg-rose-50' : 'bg-amber-50'
                  }`}
                >
                  <AlertTriangle
                    className={`w-5 h-5 ${confirmAsk.danger ? 'text-rose-500' : 'text-amber-600'}`}
                  />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-900">请确认</h3>
                  <p className="text-sm text-gray-500 mt-1 break-words leading-relaxed">
                    {confirmAsk.text}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmAsk(null)}
                  disabled={confirmBusy}
                  className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 disabled:opacity-50 transition"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (confirmBusy) return;
                    setConfirmBusy(true);
                    try {
                      await confirmAsk.onConfirm();
                      setConfirmAsk(null);
                    } finally {
                      setConfirmBusy(false);
                    }
                  }}
                  disabled={confirmBusy}
                  className={`flex-1 py-2.5 rounded-xl text-white text-sm font-semibold disabled:opacity-50 transition ${
                    confirmAsk.danger
                      ? 'bg-red-500 hover:bg-red-600'
                      : 'bg-amber-500 hover:bg-amber-600'
                  }`}
                >
                  {confirmBusy ? '处理中…' : confirmAsk.confirmLabel}
                </button>
              </div>
            </div>
          </div>
        )}
        {/* 重置密码弹窗 */}
        {resetUser && (
          <div
            className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => {
              if (!resetSaving) setResetUser(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-card-in bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-sm p-6"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                  <KeyRound className="w-5 h-5 text-amber-600" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-900">重置密码</h3>
                  <p className="text-sm text-gray-500 mt-1 break-words">
                    为「{resetUser.name}」设置新的登录密码。
                  </p>
                </div>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submitResetPassword();
                }}
              >
                <input
                  value={resetPwd}
                  onChange={(e) => setResetPwd(e.target.value)}
                  type="password"
                  autoFocus
                  autoComplete="new-password"
                  placeholder="请输入新密码（至少 6 位）"
                  className="mt-5 w-full px-3.5 py-2.5 rounded-xl border border-gray-200 text-sm focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition"
                />
                <div className="flex gap-2 mt-6">
                  <button
                    type="button"
                    onClick={() => setResetUser(null)}
                    disabled={resetSaving}
                    className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 disabled:opacity-50 transition"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    disabled={resetSaving}
                    className="flex-1 py-2.5 rounded-xl bg-amber-400 text-[#1b1406] text-sm font-semibold hover:bg-amber-300 disabled:opacity-50 transition"
                  >
                    {resetSaving ? '处理中…' : '确认重置'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* 封禁群确认弹窗：点击确认后才调用封禁接口 */}
        {banConfirm && (
          <div
            className="modal-backdrop-in fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => {
              if (!banSubmitting) setBanConfirm(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="modal-card-in bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto p-6"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5 text-red-500" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-gray-900">封禁群聊</h3>
                  <p className="text-sm text-gray-500 mt-1 break-words">
                    确定封禁「{banConfirm.name}」？封禁后群成员将无法发送消息。
                  </p>
                </div>
              </div>
              <div className="flex gap-2 mt-6">
                <button
                  onClick={() => setBanConfirm(null)}
                  disabled={banSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-gray-100 text-gray-600 text-sm font-medium hover:bg-gray-200 disabled:opacity-50 transition"
                >
                  取消
                </button>
                <button
                  onClick={confirmGroupBan}
                  disabled={banSubmitting}
                  className="flex-1 py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 disabled:opacity-50 transition"
                >
                  {banSubmitting ? '处理中…' : '确认封禁'}
                </button>
              </div>
            </div>
          </div>
        )}
          </div>
        </main>
      </div>

      <SystemToast items={toasts} onDismiss={dismissToast} />
    </div>
  );
}
