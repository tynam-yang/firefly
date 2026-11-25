'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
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
  ScrollText,
  RotateCcw,
  Eye,
  PencilLine,
  ExternalLink,
} from 'lucide-react';
import { maskPhone } from '@/lib/utils';
import { renderMarkdown } from '@/lib/markdown';
import { AGREEMENT_META } from '@/lib/agreement-meta';
import { validatePassword } from '@/lib/validate';
import ThemeToggle from '@/components/ThemeToggle';

const PAGE_SIZE = 20;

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

type Notice = { type: 'success' | 'error'; text: string } | null;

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

type Stats = {
  users: number;
  registered: number;
  guests: number;
  groups: number;
  messages: number;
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
  dating: '相亲区',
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
    desc: '每天在萤火虫大群发一次自我介绍（只发一条）',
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
    desc: '新成员首次加入萤火虫大群时，机器人自动发一条欢迎语',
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
  const [tab, setTab] = useState<
    | 'users'
    | 'analytics'
    | 'messages'
    | 'feedback'
    | 'words'
    | 'drift'
    | 'wish'
    | 'dating'
    | 'reports'
    | 'agreement'
    | 'bot'
  >('users');

  // 运营看板：事件聚合 + 留存，按天数切换
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
  const [analyticsDays, setAnalyticsDays] = useState(14);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  // 漂流瓶监管：列表 + 统计，默认只看待处理
  const [drift, setDrift] = useState<{ stats: DriftStats; items: DriftItem[]; page: number } | null>(
    null,
  );
  const [driftStatus, setDriftStatus] = useState<'all' | 'pool' | 'fished' | 'removed'>('all');
  const [driftPending, setDriftPending] = useState(false);
  const [driftQ, setDriftQ] = useState('');
  const [driftPage, setDriftPage] = useState(1);
  const [loadingDrift, setLoadingDrift] = useState(false);

  // 许愿墙监管：与漂流瓶同一套交互
  const [wish, setWish] = useState<{ stats: WishStats; items: WishItem[]; page: number } | null>(
    null,
  );
  const [wishStatus, setWishStatus] = useState<'all' | 'open' | 'done' | 'removed'>('all');
  const [wishPending, setWishPending] = useState(false);
  const [wishQ, setWishQ] = useState('');
  const [wishPage, setWishPage] = useState(1);
  const [loadingWish, setLoadingWish] = useState(false);

  // 相亲区监管：与上面两个同一套交互，多一列「已同意的联系方式申请」
  const [dating, setDating] = useState<{
    stats: DatingStats;
    items: DatingItem[];
    page: number;
  } | null>(null);
  const [datingStatus, setDatingStatus] = useState<'all' | 'open' | 'removed'>('all');
  const [datingPending, setDatingPending] = useState(false);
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
  // 发布/修改群公告（萤火虫大群公告只能由后台发布）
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

  function flash(type: 'success' | 'error', text: string) {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((current) => (current && current.text === text ? null : current));
    }, 4000);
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
      // 举报角标要在标签栏上直接可见，进后台就把待处理数拉一次
      loadReports(1, 'all', 'pending', '');
    })();
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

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

  async function deleteUser(user: AdminUser) {
    if (!window.confirm(`确定删除用户「${user.name}」？该操作不可恢复。`)) return;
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

  function switchTab(
    next:
      | 'users'
      | 'analytics'
      | 'messages'
      | 'feedback'
      | 'words'
      | 'drift'
      | 'wish'
      | 'dating'
      | 'reports'
      | 'agreement'
      | 'bot',
  ) {
    setTab(next);
    if (next === 'users') loadUsers(userPage, userQ);
    else if (next === 'analytics') loadAnalytics(analyticsDays);
    else if (next === 'feedback') loadFeedback(fbPage, fbStatus);
    else if (next === 'words') loadBlockedWords();
    else if (next === 'drift') loadDrift(1);
    else if (next === 'wish') loadWish(1);
    else if (next === 'dating') loadDating(1);
    else if (next === 'reports') loadReports(1);
    else if (next === 'agreement') loadAgreements();
    else if (next === 'bot') loadBot();
    else {
      loadConversations(convPage, msgQ);
      loadAlerts();
    }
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
    pendingOnly = driftPending,
    q = driftQ,
  ) {
    setLoadingDrift(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(pendingOnly ? { pending: '1' } : {}),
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
    setDriftPending(pendingOnly);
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
    pendingOnly = wishPending,
    q = wishQ,
  ) {
    setLoadingWish(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(pendingOnly ? { pending: '1' } : {}),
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
    setWishPending(pendingOnly);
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
    pendingOnly = datingPending,
    q = datingQ,
  ) {
    setLoadingDating(true);
    const params = new URLSearchParams({
      status,
      page: String(page),
      ...(pendingOnly ? { pending: '1' } : {}),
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
      flash('error', data.error ?? '加载相亲区失败');
      return;
    }
    setDating({ stats: data.stats, items: data.items ?? [], page: data.page ?? page });
    setDatingPage(page);
    setDatingStatus(status);
    setDatingPending(pendingOnly);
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
  async function reportAction(
    item: ReportTarget,
    action: 'remove' | 'dismiss' | 'restore',
  ) {
    const label = REPORT_KIND_LABEL[item.kind];
    const hints: Record<typeof action, string> = {
      remove: `确定下架这条${label}内容？该内容 ${item.pendingCount} 条待处理举报会一并结案。`,
      dismiss: `确定忽略这些举报？内容会恢复展示，举报记录保留为「已忽略」。`,
      restore: `确定恢复展示这条${label}内容？`,
    };
    if (!window.confirm(hints[action])) return;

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
    setBot(data as BotSettings);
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
    { label: '用户总数', value: stats?.users ?? 0, icon: <Users className="w-5 h-5" />, color: 'bg-indigo-50 text-indigo-600' },
    { label: '注册用户', value: stats?.registered ?? 0, icon: <UserCheck className="w-5 h-5" />, color: 'bg-emerald-50 text-emerald-600' },
    { label: '游客', value: stats?.guests ?? 0, icon: <UserX className="w-5 h-5" />, color: 'bg-amber-50 text-amber-600' },
    { label: '群聊数', value: stats?.groups ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-purple-50 text-purple-600' },
    { label: '群消息数', value: stats?.messages ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-rose-50 text-rose-600' },
  ];

  // 看板辅助：百分比、漏斗与趋势的归一化高度
  const ana = analytics;
  const pct = (v: number | null) => (v === null ? '—' : `${v}%`);
  const maxFunnel = Math.max(1, ana?.funnel[0]?.value ?? 1);
  const maxSeries = Math.max(1, ...(ana?.series.map((s) => s.active) ?? [1]));

  return (
    <div className="night-ui night-shell min-h-screen">
      {/* 顶部栏 */}
      <header className="night-header text-white">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={40} height={40} className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold leading-tight truncate">萤火虫管理后台</h1>
              <p className="text-[10px] sm:text-xs text-indigo-300 truncate">用户、群消息与运营数据</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <ThemeToggle />
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-2 px-3 md:px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-medium transition flex-shrink-0"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">退出登录</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 md:px-6 py-4 md:py-6 space-y-6">
        {/* 提示 */}
        {notice && (
          <div
            className={`px-4 py-3 rounded-xl text-sm border ${
              notice.type === 'success'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-red-50 text-red-600 border-red-200'
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* 统计卡片 */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 md:gap-4">
          {statCards.map((card) => (
            <div
              key={card.label}
              className="bg-white border border-gray-200 rounded-2xl px-4 py-4 shadow-sm"
            >
              <div className={`inline-flex items-center justify-center w-9 h-9 rounded-xl ${card.color}`}>
                {card.icon}
              </div>
              <div className="mt-3 text-2xl font-bold text-gray-900">{card.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{card.label}</div>
            </div>
          ))}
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
            <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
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

        {/* 标签页 */}
        <div className="-mx-1 px-1 flex gap-2 overflow-x-auto">
          <button
            onClick={() => switchTab('users')}
            className={`px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'users'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            用户管理
          </button>
          <button
            onClick={() => switchTab('analytics')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'analytics'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            运营看板
            {analytics && analytics.today.gateSpeedchat > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {analytics.today.gateSpeedchat}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('messages')}
            className={`px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'messages'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            群消息
          </button>
          <button
            onClick={() => switchTab('feedback')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'feedback'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <LifeBuoy className="w-4 h-4" />
            反馈举报
            {fbPending > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-500 text-white text-[10px] font-semibold">
                {fbPending}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('reports')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'reports'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <Flag className="w-4 h-4" />
            举报处理
            {reports && reports.stats.pending > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {reports.stats.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('drift')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'drift'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <Waves className="w-4 h-4" />
            漂流瓶
            {drift && drift.stats.pending > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {drift.stats.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('wish')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'wish'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <HeartHandshake className="w-4 h-4" />
            许愿墙
            {wish && wish.stats.pending > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {wish.stats.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('dating')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'dating'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <Heart className="w-4 h-4" />
            相亲区
            {dating && dating.stats.pending > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-semibold">
                {dating.stats.pending}
              </span>
            )}
          </button>
          <button
            onClick={() => switchTab('agreement')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'agreement'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <ScrollText className="w-4 h-4" />
            协议
          </button>
          <button
            onClick={() => switchTab('words')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'words'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <Ban className="w-4 h-4" />
            屏蔽词
          </button>
          <button
            onClick={() => switchTab('bot')}
            className={`inline-flex items-center gap-2 px-4 md:px-5 py-2.5 rounded-xl text-sm font-medium transition flex-shrink-0 whitespace-nowrap ${
              tab === 'bot'
                ? 'bg-amber-400 text-indigo-950 shadow-sm'
                : 'bg-white text-gray-600 border border-gray-200 hover:border-amber-300'
            }`}
          >
            <Bot className="w-4 h-4" />
            机器人
          </button>
        </div>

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
                      <p className="text-[11px] leading-relaxed text-rose-700/80 mt-1">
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
                  <div className="flex items-end gap-1 h-32">
                    {ana.series.map((s, idx) => (
                      <div
                        key={s.day}
                        className="flex-1 h-full flex items-end justify-center gap-[2px]"
                        title={`${s.day}：活跃 ${s.active} · 新增游客 ${s.guestEnter} · 游客开口 ${s.guestMessage} · 速聊被拦 ${s.gateSpeedchat} · 注册 ${s.registerComplete}`}
                      >
                        <div
                          className="w-1/3 min-w-[2px] rounded-t bg-amber-400"
                          style={{ height: `${(s.active / maxSeries) * 100}%`, minHeight: s.active ? 3 : 0 }}
                        />
                        <div
                          className="w-1/4 min-w-[2px] rounded-t bg-rose-400"
                          style={{
                            height: `${(s.gateSpeedchat / maxSeries) * 100}%`,
                            minHeight: s.gateSpeedchat ? 3 : 0,
                          }}
                        />
                        <div
                          className="w-1/4 min-w-[2px] rounded-t bg-emerald-400"
                          style={{
                            height: `${(s.registerComplete / maxSeries) * 100}%`,
                            minHeight: s.registerComplete ? 3 : 0,
                          }}
                        />
                      </div>
                    ))}
                  </div>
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
                <select
                  value={userType}
                  onChange={(e) => {
                    const next = e.target.value as 'all' | 'guest' | 'registered';
                    setUserType(next);
                    loadUsers(1, userQ, next, userStatus);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-600 outline-none focus:border-amber-400 transition"
                >
                  <option value="all">全部类型</option>
                  <option value="guest">游客</option>
                  <option value="registered">注册用户</option>
                </select>
                <select
                  value={userStatus}
                  onChange={(e) => {
                    const next = e.target.value as 'all' | 'normal' | 'banned';
                    setUserStatus(next);
                    loadUsers(1, userQ, userType, next);
                  }}
                  className="px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm text-gray-600 outline-none focus:border-amber-400 transition"
                >
                  <option value="all">全部状态</option>
                  <option value="normal">正常</option>
                  <option value="banned">已封禁</option>
                </select>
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
                    <th className="text-left font-medium px-4 py-3">真实姓名</th>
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
                        <td className="px-4 py-3 text-gray-600">{user.realName ?? '—'}</td>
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
        {/* 举报处理：漂流瓶 / 许愿墙 / 相亲区三处举报汇总 */}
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
                  ['相亲区', reports?.stats.dating ?? 0, 'text-rose-500'],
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
                    ['dating', '相亲区', reports?.stats.dating ?? 0],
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
                                className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 transition"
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
                <button
                  onClick={() => loadDrift(driftPage)}
                  disabled={loadingDrift}
                  className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {loadingDrift ? '刷新中…' : '刷新'}
                </button>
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
                    onClick={() => loadDrift(1, value, driftPending, driftQ)}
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
              <button
                onClick={() => loadDrift(1, driftStatus, !driftPending, driftQ)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  driftPending
                    ? 'bg-rose-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:border-rose-300'
                }`}
              >
                只看待处理
              </button>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={driftQ}
                  onChange={(e) => setDriftQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadDrift(1, driftStatus, driftPending, driftQ);
                  }}
                  placeholder="搜索内容"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-40 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadDrift(1, driftStatus, driftPending, driftQ)}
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
                  {driftPending ? '没有待处理的瓶子' : '没有符合条件的瓶子'}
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
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 transition"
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
                <button
                  onClick={() => loadWish(wishPage)}
                  disabled={loadingWish}
                  className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {loadingWish ? '刷新中…' : '刷新'}
                </button>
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
                    onClick={() => loadWish(1, value, wishPending, wishQ)}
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
              <button
                onClick={() => loadWish(1, wishStatus, !wishPending, wishQ)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  wishPending
                    ? 'bg-rose-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:border-rose-300'
                }`}
              >
                只看待处理
              </button>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={wishQ}
                  onChange={(e) => setWishQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadWish(1, wishStatus, wishPending, wishQ);
                  }}
                  placeholder="搜索内容"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-40 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadWish(1, wishStatus, wishPending, wishQ)}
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
                  {wishPending ? '没有待处理的愿望' : '没有符合条件的愿望'}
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
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 transition"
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

        {tab === 'dating' && (
          <div className="space-y-4">
            <div className="bg-white border border-gray-200 rounded-2xl shadow-sm p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-500" />
                  <h3 className="font-bold text-gray-900">相亲区监管</h3>
                  <span className="text-[11px] text-gray-400">
                    联系方式默认打码，下架不删记录
                  </span>
                </div>
                <button
                  onClick={() => loadDating(datingPage)}
                  disabled={loadingDating}
                  className="px-3 py-1.5 rounded-lg text-xs text-gray-500 hover:bg-gray-100 transition disabled:opacity-50"
                >
                  {loadingDating ? '刷新中…' : '刷新'}
                </button>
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
                    onClick={() => loadDating(1, value, datingPending, datingQ)}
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
              <button
                onClick={() => loadDating(1, datingStatus, !datingPending, datingQ)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  datingPending
                    ? 'bg-rose-500 text-white'
                    : 'bg-white text-gray-600 border border-gray-200 hover:border-rose-300'
                }`}
              >
                只看待处理
              </button>
              <div className="ml-auto flex items-center gap-2">
                <input
                  value={datingQ}
                  onChange={(e) => setDatingQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') loadDating(1, datingStatus, datingPending, datingQ);
                  }}
                  placeholder="搜索昵称或简介"
                  className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs w-44 focus:outline-none focus:border-amber-300"
                />
                <button
                  onClick={() => loadDating(1, datingStatus, datingPending, datingQ)}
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
                  {datingPending ? '没有待处理的资料' : '没有符合条件的资料'}
                </div>
              ) : (
                dating.items.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {/* 头像缩略图：审核时先看人像，老资料回落到第一张照片 */}
                          <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-gray-100 text-[12px] font-semibold text-gray-400">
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
                            className="px-2.5 py-1.5 rounded-lg text-xs bg-gray-100 text-gray-700 hover:bg-gray-200 transition"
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
          <div className="bg-white border border-gray-200 rounded-2xl shadow-sm overflow-hidden">
            <div className="flex items-center gap-3 p-4 border-b border-gray-100">
              <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center shrink-0">
                <Bot className="w-5 h-5 text-amber-600" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h3 className="font-bold text-gray-900">萤火虫小助手</h3>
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
          </div>
        )}
        {/* 群公告编辑弹窗：萤火虫大群公告只能在此发布 */}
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
      </main>
    </div>
  );
}
