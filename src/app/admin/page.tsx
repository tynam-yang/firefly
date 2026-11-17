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
  Megaphone,
} from 'lucide-react';
import { maskPhone } from '@/lib/utils';

const PAGE_SIZE = 20;

type Notice = { type: 'success' | 'error'; text: string } | null;

type Stats = {
  users: number;
  registered: number;
  guests: number;
  groups: number;
  messages: number;
};

type AdminUser = {
  id: string;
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
  browser: string | null;
  os: string | null;
  device: string | null;
  screen: string | null;
  language: string | null;
  timezone: string | null;
  platform: string | null;
  createdAt: string;
  user: { id: string; name: string; isGuest: boolean };
};

type ConvAlert = {
  id: string;
  content: string;
  severity: 'normal' | 'danger' | 'extreme' | 'political';
  senderName: string;
  createdAt: string;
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
  sender: { id: string; name: string };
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
  user: { id: string; name: string; isGuest: boolean; banned: boolean };
};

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
  const [tab, setTab] = useState<'users' | 'messages' | 'feedback'>('users');
  const [notice, setNotice] = useState<Notice>(null);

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

  function switchTab(next: 'users' | 'messages' | 'feedback') {
    setTab(next);
    if (next === 'users') loadUsers(userPage, userQ);
    else if (next === 'feedback') loadFeedback(fbPage, fbStatus);
    else {
      loadConversations(convPage, msgQ);
      loadAlerts();
    }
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
      <div className="min-h-screen flex items-center justify-center bg-[#FAFBFC]">
        <Loader2 className="w-6 h-6 text-amber-500 animate-spin" />
      </div>
    );
  }

  const userTotalPages = Math.max(1, Math.ceil(userTotal / PAGE_SIZE));
  const convTotalPages = Math.max(1, Math.ceil(convTotal / PAGE_SIZE));
  const logTotalPages = Math.max(1, Math.ceil(logTotal / PAGE_SIZE));

  const statCards = [
    { label: '用户总数', value: stats?.users ?? 0, icon: <Users className="w-5 h-5" />, color: 'bg-indigo-50 text-indigo-600' },
    { label: '注册用户', value: stats?.registered ?? 0, icon: <UserCheck className="w-5 h-5" />, color: 'bg-emerald-50 text-emerald-600' },
    { label: '游客', value: stats?.guests ?? 0, icon: <UserX className="w-5 h-5" />, color: 'bg-amber-50 text-amber-600' },
    { label: '群聊数', value: stats?.groups ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-purple-50 text-purple-600' },
    { label: '群消息数', value: stats?.messages ?? 0, icon: <MessagesSquare className="w-5 h-5" />, color: 'bg-rose-50 text-rose-600' },
  ];

  return (
    <div className="min-h-screen bg-[#FAFBFC]">
      {/* 顶部栏 */}
      <header className="bg-gradient-to-r from-indigo-950 to-indigo-900 text-white">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={40} height={40} className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm sm:text-lg font-bold leading-tight truncate">萤火虫管理后台</h1>
              <p className="text-[10px] sm:text-xs text-indigo-300 truncate">用户与群消息管理</p>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="inline-flex items-center gap-2 px-3 md:px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-medium transition flex-shrink-0"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">退出登录</span>
          </button>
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
        </div>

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
                  className="px-4 py-2.5 rounded-xl bg-indigo-950 text-white text-sm font-medium hover:bg-indigo-900 transition flex-shrink-0 whitespace-nowrap"
                >
                  搜索
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[1000px] text-sm">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs whitespace-nowrap">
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
                      <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                        <Loader2 className="w-5 h-5 animate-spin inline" />
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                        暂无用户
                      </td>
                    </tr>
                  ) : (
                    users.map((user) => (
                      <tr key={user.id} className="hover:bg-gray-50/70">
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
                            <button
                              onClick={() => openLogs(user)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-50 text-slate-600 hover:bg-slate-100 text-xs font-medium whitespace-nowrap transition"
                            >
                              <History className="w-3.5 h-3.5" />
                              登录日志
                            </button>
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
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => setLogUser(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-gray-200 rounded-2xl shadow-xl overflow-hidden w-full max-w-5xl max-h-[85vh] flex flex-col"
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
              <table className="w-full min-w-[760px] text-sm">
                <thead>
                  <tr className="bg-gray-50 text-gray-500 text-xs whitespace-nowrap">
                    <th className="text-left font-medium px-4 py-3">方式</th>
                    <th className="text-left font-medium px-4 py-3">IP 地址</th>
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
                      <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                        <Loader2 className="w-5 h-5 animate-spin inline" />
                      </td>
                    </tr>
                  ) : logs.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-10 text-center text-gray-400">
                        暂无登录日志
                      </td>
                    </tr>
                  ) : (
                    logs.map((log) => (
                      <tr key={log.id} className="hover:bg-gray-50/70">
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${
                              log.method === 'register'
                                ? 'bg-emerald-50 text-emerald-700'
                                : log.method === 'guest'
                                  ? 'bg-amber-50 text-amber-700'
                                  : 'bg-indigo-50 text-indigo-700'
                            }`}
                          >
                            {log.method === 'register'
                              ? '注册'
                              : log.method === 'guest'
                                ? '游客进入'
                                : '密码登录'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-gray-600 whitespace-nowrap">
                          {log.ip ?? '—'}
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
                  className="px-4 py-2.5 rounded-xl bg-indigo-950 text-white text-sm font-medium hover:bg-indigo-900 transition flex-shrink-0 whitespace-nowrap"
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
                        ? 'bg-indigo-950 text-white'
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

                    <div className="mt-3 flex gap-2">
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
                        className="flex-1 px-3 py-2 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none resize-none text-sm"
                      />
                      <button
                        onClick={() => replyFeedback(item)}
                        disabled={fbReplyingId === item.id || !(fbReplies[item.id] ?? '').trim()}
                        className="self-stretch px-4 rounded-xl bg-indigo-950 text-white text-sm font-medium hover:bg-indigo-900 disabled:opacity-40 transition"
                      >
                        {fbReplyingId === item.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : item.status === 'replied' ? (
                          '更新回复'
                        ) : (
                          '回复'
                        )}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="flex items-center justify-between px-4 py-3 border-t border-gray-100">
              <span className="text-xs text-gray-500">
                共 {fbTotal} 条 · 第 {fbPage} / {Math.max(1, Math.ceil(fbTotal / PAGE_SIZE))} 页
              </span>
              <div className="flex items-center gap-2">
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
                  disabled={fbPage >= Math.max(1, Math.ceil(fbTotal / PAGE_SIZE))}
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
        {/* 群公告编辑弹窗：萤火虫大群公告只能在此发布 */}
        {announcementConv && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => {
              if (!announcementSaving) setAnnouncementConv(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-lg max-h-[90dvh] overflow-y-auto p-6"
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
        {/* 封禁群确认弹窗：点击确认后才调用封禁接口 */}
        {banConfirm && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 px-4"
            onClick={() => {
              if (!banSubmitting) setBanConfirm(null);
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="bg-white border border-gray-200 rounded-2xl shadow-xl w-full max-w-sm max-h-[90dvh] overflow-y-auto p-6"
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
