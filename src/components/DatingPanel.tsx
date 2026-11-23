'use client';

// 相亲区：发布交友资料，联系方式隐匿（**），主人同意后才能查看。
// 支持公开留言、申请在线聊天（主人同意后建立一对一会话）。
// 三页签：大厅（脱敏卡片流）/ 我的资料（发布·编辑·下架）/ 收到的申请（同意·拒绝）。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Eye,
  Heart,
  Loader2,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  Send,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';

type Gender = 'male' | 'female' | 'unknown';

type DatingCard = {
  id: string;
  name: string;
  gender: string;
  age: number | null;
  intro: string;
  photos: string[];
  commentCount: number;
  createdAt: string;
  hasContact: boolean;
};

type DatingDetail = {
  id: string;
  name: string;
  gender: string;
  age: number | null;
  intro: string;
  photos: string[];
  status: string;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  createdAt: string;
  isOwner: boolean;
  contact: { wechat?: string; qq?: string; phone?: string; email?: string } | null;
  hasContact: boolean;
  commentCount: number;
  comments: { id: string; authorId: number; content: string; createdAt: string }[];
};

type MyProfile = {
  id: string;
  name: string;
  gender: string;
  age: number | null;
  intro: string;
  photos: string[];
  status: string;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  createdAt: string;
  commentCount: number;
};

type RequestRow = {
  id: string;
  profileId: string;
  profileName: string;
  requesterId: number;
  requesterName: string;
  createdAt: string;
};

type MyData = {
  profiles: MyProfile[];
  requests: { contact: RequestRow[]; chat: RequestRow[] };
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

function genderLabel(g: string): string {
  if (g === 'male') return '男';
  if (g === 'female') return '女';
  return '未填写';
}

const EMPTY_CONTACT = { wechat: '', qq: '', phone: '', email: '' };

export default function DatingPanel({
  onClose,
  variant = 'inline',
}: {
  onClose: () => void;
  variant?: 'modal' | 'inline';
}) {
  const [tab, setTab] = useState<'hall' | 'mine' | 'requests'>('hall');
  const [list, setList] = useState<DatingCard[] | null>(null);
  const [my, setMy] = useState<MyData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  // 详情弹层
  const [detail, setDetail] = useState<DatingDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [myRequest, setMyRequest] = useState<{ contact: string | null; chat: string | null } | null>(
    null,
  );

  // 发布/编辑表单
  const [editing, setEditing] = useState<MyProfile | null | 'new'>(null);
  const [form, setForm] = useState({
    name: '',
    gender: 'unknown' as Gender,
    age: '',
    intro: '',
    wechat: '',
    qq: '',
    phone: '',
    email: '',
  });
  const [photos, setPhotos] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  // 留言
  const [commentText, setCommentText] = useState('');
  const [commenting, setCommenting] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);

  const flash = (text: string, bad = false) => setNotice({ text, bad });

  const loadHall = useCallback(async () => {
    try {
      const res = await fetch('/api/dating', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '读取失败', true);
        return;
      }
      setList(json.list ?? []);
    } catch {
      flash('读取失败，请稍后再试', true);
    }
  }, []);

  const loadMy = useCallback(async () => {
    try {
      const res = await fetch('/api/dating/my', { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '读取失败', true);
        return;
      }
      setMy(json);
    } catch {
      flash('读取失败，请稍后再试', true);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadHall(), loadMy()]);
    setLoading(false);
  }, [loadHall, loadMy]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      fetch('/api/dating', { cache: 'no-store' }).then((r) => r.json()),
      fetch('/api/dating/my', { cache: 'no-store' }).then((r) => r.json()),
    ])
      .then(([hall, mine]) => {
        if (!alive) return;
        if (hall?.list) setList(hall.list);
        if (mine?.profiles) setMy(mine);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function openDetail(id: string) {
    setDetailLoading(true);
    setDetail(null);
    try {
      const res = await fetch(`/api/dating/${id}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '读取失败', true);
        return;
      }
      setDetail(json.detail);
      setMyRequest(json.myRequest ?? null);
    } catch {
      flash('读取失败', true);
    } finally {
      setDetailLoading(false);
    }
  }

  function startCreate() {
    setEditing('new');
    setForm({ name: '', gender: 'unknown', age: '', intro: '', ...EMPTY_CONTACT });
    setPhotos([]);
    setNotice(null);
  }

  function startEdit(p: MyProfile) {
    setEditing(p);
    setForm({
      name: p.name,
      gender: (p.gender as Gender) ?? 'unknown',
      age: p.age ? String(p.age) : '',
      intro: p.intro,
      wechat: '',
      qq: '',
      phone: '',
      email: '',
    });
    setPhotos(p.photos ?? []);
    setNotice(null);
  }

  async function uploadPhoto(file: File) {
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('context', 'dating');
      const res = await fetch('/api/upload', { method: 'POST', body: fd });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '上传失败', true);
        return;
      }
      setPhotos((prev) => {
        if (prev.length >= 5) return prev;
        return [...prev, json.url];
      });
    } catch {
      flash('上传失败', true);
    } finally {
      setUploading(false);
    }
  }

  async function submitForm() {
    if (busy) return;
    if (form.name.trim().length < 1) {
      flash('请填一个展示昵称', true);
      return;
    }
    if (form.intro.trim().length < 5) {
      flash('自我介绍至少写 5 个字', true);
      return;
    }
    setBusy(true);
    try {
      const contacts = {
        wechat: form.wechat.trim(),
        qq: form.qq.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
      };
      const age = form.age.trim() ? Number(form.age.trim()) : null;
      const payload = {
        name: form.name.trim(),
        gender: form.gender,
        age,
        intro: form.intro.trim(),
        contacts,
        photos,
      };
      const url = editing === 'new' ? '/api/dating' : `/api/dating/${editing.id}`;
      const res = await fetch(url, {
        method: editing === 'new' ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '保存失败', true);
        return;
      }
      flash(editing === 'new' ? '资料已发布' : '资料已更新');
      setEditing(null);
      await loadAll();
    } catch {
      flash('保存失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function removeProfile(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/dating/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '下架失败', true);
        return;
      }
      flash('已下架');
      await loadAll();
    } catch {
      flash('下架失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function applyContact(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/dating/${id}/contact-request`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '申请失败', true);
        return;
      }
      flash('已提交申请，等主人同意');
      setMyRequest((prev) => ({ ...(prev ?? { chat: null }), contact: 'pending' }));
    } catch {
      flash('申请失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function applyChat(id: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/dating/${id}/chat-request`, { method: 'POST' });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '申请失败', true);
        return;
      }
      flash('已提交申请，等主人同意');
      setMyRequest((prev) => ({ ...(prev ?? { contact: null }), chat: 'pending' }));
    } catch {
      flash('申请失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function respondRequest(kind: 'contact' | 'chat', id: string, action: 'approve' | 'reject') {
    if (busy) return;
    setBusy(true);
    try {
      const base = kind === 'contact' ? 'requests' : 'chat-requests';
      const res = await fetch(`/api/dating/${base}/${id}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '操作失败', true);
        return;
      }
      flash(action === 'approve' ? '已同意' : '已拒绝');
      await loadAll();
    } catch {
      flash('操作失败', true);
    } finally {
      setBusy(false);
    }
  }

  async function submitComment() {
    if (!detail || commenting) return;
    const text = commentText.trim();
    if (!text) return;
    setCommenting(true);
    try {
      const res = await fetch(`/api/dating/${detail.id}/comment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: text }),
      });
      const json = await res.json();
      if (!res.ok) {
        flash(json?.error ?? '留言失败', true);
        return;
      }
      setCommentText('');
      await openDetail(detail.id);
    } catch {
      flash('留言失败', true);
    } finally {
      setCommenting(false);
    }
  }

  const contactRequestLabel = useMemo(() => {
    if (!myRequest?.contact) return null;
    if (myRequest.contact === 'approved') return '已同意，可查看联系方式';
    if (myRequest.contact === 'rejected') return '申请被拒绝';
    return '申请已提交，等待主人同意';
  }, [myRequest]);

  // ——— 渲染 ———
  const head = (
    <div className="flex h-14 flex-shrink-0 items-center gap-3 border-b border-gray-100 bg-white px-4">
      <button
        type="button"
        onClick={onClose}
        aria-label="返回"
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100"
      >
        <ArrowLeft className="h-5 w-5" />
      </button>
      <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-rose-400 to-pink-500 text-white">
        <Heart className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-sm font-semibold text-gray-900">相亲区</h2>
        <p className="truncate text-[11px] text-gray-400">认识新朋友，联系方式需主人同意才可见</p>
      </div>
    </div>
  );

  const tabs = (
    <div className="ff-seg ff-seg--full shrink-0 px-5 pt-4">
      {(
        [
          ['hall', '大厅'],
          ['mine', '我的资料'],
          ['requests', `收到的申请${my?.requests?.contact?.length || my?.requests?.chat?.length ? ` · ${(my?.requests?.contact?.length ?? 0) + (my?.requests?.chat?.length ?? 0)}` : ''}`],
        ] as const
      ).map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => {
            setTab(value);
            setNotice(null);
            setDetail(null);
            setEditing(null);
          }}
          data-active={tab === value}
          className="ff-seg__item"
        >
          {label}
        </button>
      ))}
    </div>
  );

  const body = (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
      {notice && (
        <p
          role="status"
          className={`mb-3 rounded-lg px-3 py-2 text-[12px] leading-relaxed ${
            notice.bad ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
          }`}
        >
          {notice.text}
        </p>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-ash">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在加载…
        </div>
      ) : tab === 'hall' ? (
        <div className="space-y-3">
          {!list?.length ? (
            <p className="py-10 text-center text-[12px] text-ash">大厅还空着，来做第一个吧。</p>
          ) : (
            list.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => openDetail(p.id)}
                className="block w-full rounded-xl border border-gray-100 bg-white p-3 text-left transition hover:border-rose-200"
              >
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-gray-900">{p.name}</span>
                  <span className="flex-shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">
                    {genderLabel(p.gender)}
                    {p.age ? ` · ${p.age}岁` : ''}
                  </span>
                  {p.hasContact && (
                    <span className="flex-shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] text-rose-500">
                      有联系方式
                    </span>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-gray-600">
                  {p.intro}
                </p>
                <div className="mt-2 flex items-center gap-3 text-[11px] text-gray-400">
                  <span className="inline-flex items-center gap-1">
                    <MessageSquare className="h-3 w-3" />
                    {p.commentCount} 条留言
                  </span>
                  <span className="ml-auto">{timeAgo(p.createdAt)}</span>
                </div>
              </button>
            ))
          )}
        </div>
      ) : tab === 'mine' ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={startCreate}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-gray-200 bg-white py-3 text-sm text-gray-500 transition hover:border-rose-300 hover:text-rose-500"
          >
            <Plus className="h-4 w-4" />
            发布一份新资料
          </button>

          {!my?.profiles?.length ? (
            <p className="py-6 text-center text-[12px] text-ash">
              你还没有发布过资料。写一份自我介绍，等有缘人。
            </p>
          ) : (
            my.profiles.map((p) => (
              <div key={p.id} className="rounded-xl border border-gray-100 bg-white p-3">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-gray-900">{p.name}</span>
                  <span className="flex-shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-[10px] text-gray-500">
                    {genderLabel(p.gender)}
                    {p.age ? ` · ${p.age}岁` : ''}
                  </span>
                  {p.removedAt ? (
                    <span className="ml-auto flex-shrink-0 text-[11px] text-gray-400">
                      {p.removedReason === '作者撤回' ? '已下架' : p.removedReason ?? '已下架'}
                    </span>
                  ) : p.hiddenAt ? (
                    <span className="ml-auto flex-shrink-0 text-[11px] text-rose-500">举报过多已隐藏</span>
                  ) : (
                    <span className="ml-auto flex-shrink-0 text-[11px] text-emerald-500">展示中</span>
                  )}
                </div>
                <p className="mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed text-gray-600">
                  {p.intro}
                </p>
                {p.photos.length > 0 && (
                  <div className="mt-2 flex gap-1.5">
                    {p.photos.slice(0, 5).map((ph) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={ph} src={ph} alt="" className="h-12 w-12 rounded-lg object-cover" />
                    ))}
                  </div>
                )}
                {!p.removedAt && (
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => startEdit(p)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-200"
                    >
                      <Pencil className="h-3 w-3" />
                      编辑
                    </button>
                    <button
                      type="button"
                      onClick={() => removeProfile(p.id)}
                      disabled={busy}
                      className="inline-flex items-center gap-1 text-[11px] text-ash hover:text-mist"
                    >
                      <Trash2 className="h-3 w-3" />
                      下架
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {!my?.requests?.contact?.length && !my?.requests?.chat?.length ? (
            <p className="py-10 text-center text-[12px] text-ash">还没有人申请，慢慢来。</p>
          ) : (
            <>
              {my.requests.contact.map((r) => (
                <div key={r.id} className="rounded-xl border border-gray-100 bg-white p-3">
                  <p className="text-[13px] text-gray-700">
                    <span className="font-medium">{r.requesterName}</span> 申请查看
                    <span className="font-medium">「{r.profileName}」</span>的联系方式
                  </p>
                  <p className="mt-1 text-[11px] text-gray-400">{timeAgo(r.createdAt)}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => respondRequest('contact', r.id, 'approve')}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] text-white hover:bg-emerald-600 disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" />
                      同意
                    </button>
                    <button
                      type="button"
                      onClick={() => respondRequest('contact', r.id, 'reject')}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      拒绝
                    </button>
                  </div>
                </div>
              ))}
              {my.requests.chat.map((r) => (
                <div key={r.id} className="rounded-xl border border-gray-100 bg-white p-3">
                  <p className="text-[13px] text-gray-700">
                    <span className="font-medium">{r.requesterName}</span> 想和你
                    <span className="font-medium">在线聊天</span>（资料「{r.profileName}」）
                  </p>
                  <p className="mt-1 text-[11px] text-gray-400">{timeAgo(r.createdAt)}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => respondRequest('chat', r.id, 'approve')}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] text-white hover:bg-emerald-600 disabled:opacity-50"
                    >
                      <Check className="h-3 w-3" />
                      同意并聊天
                    </button>
                    <button
                      type="button"
                      onClick={() => respondRequest('chat', r.id, 'reject')}
                      disabled={busy}
                      className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1 text-[11px] text-gray-500 hover:bg-gray-50 disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />
                      拒绝
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );

  // 详情弹层
  const detailOverlay = detail && (
    <div className="absolute inset-0 z-40 flex flex-col bg-gray-50">
      <div className="flex h-14 flex-shrink-0 items-center gap-3 border-b border-gray-100 bg-white px-4">
        <button
          type="button"
          onClick={() => setDetail(null)}
          aria-label="返回"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="truncate text-sm font-semibold text-gray-900">{detail.name}</h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
        {detailLoading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-ash">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在加载…
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span className="rounded bg-gray-100 px-2 py-0.5 text-[11px] text-gray-600">
                {genderLabel(detail.gender)}
                {detail.age ? ` · ${detail.age}岁` : ''}
              </span>
              <span className="text-[11px] text-gray-400">{timeAgo(detail.createdAt)}</span>
            </div>

            {detail.photos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2">
                {detail.photos.map((ph) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={ph} src={ph} alt="" className="aspect-square w-full rounded-lg object-cover" />
                ))}
              </div>
            )}

            <p className="mt-3 break-words text-[14px] leading-relaxed text-gray-700">{detail.intro}</p>

            {/* 联系方式 */}
            <div className="mt-4 rounded-xl border border-gray-100 bg-white p-3">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-gray-700">
                <Phone className="h-3.5 w-3.5" />
                联系方式
              </div>
              {detail.contact ? (
                <div className="mt-2 space-y-1 text-[13px] text-gray-600">
                  {detail.contact.wechat && <p>微信：{detail.contact.wechat}</p>}
                  {detail.contact.qq && <p>QQ：{detail.contact.qq}</p>}
                  {detail.contact.phone && <p>电话：{detail.contact.phone}</p>}
                  {detail.contact.email && <p>邮箱：{detail.contact.email}</p>}
                </div>
              ) : detail.isOwner ? (
                <p className="mt-2 text-[12px] text-gray-400">你还没有填写联系方式（可在编辑里补充）</p>
              ) : detail.hasContact ? (
                <>
                  <p className="mt-2 text-[12px] text-gray-400">
                    联系方式已隐藏，需主人同意后可见。
                  </p>
                  <button
                    type="button"
                    onClick={() => applyContact(detail.id)}
                    disabled={busy || myRequest?.contact === 'pending'}
                    className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-[12px] text-white hover:bg-rose-600 disabled:opacity-50"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {myRequest?.contact === 'pending'
                      ? '申请已提交'
                      : myRequest?.contact === 'approved'
                        ? '查看联系方式'
                        : myRequest?.contact === 'rejected'
                          ? '重新申请'
                          : '申请查看联系方式'}
                  </button>
                  {contactRequestLabel && (
                    <p className="mt-1.5 text-[11px] text-gray-400">{contactRequestLabel}</p>
                  )}
                </>
              ) : (
                <p className="mt-2 text-[12px] text-gray-400">对方没有填写联系方式。</p>
              )}
            </div>

            {/* 在线聊天申请 */}
            {!detail.isOwner && (
              <button
                type="button"
                onClick={() => applyChat(detail.id)}
                disabled={busy || myRequest?.chat === 'pending'}
                className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] text-gray-600 hover:border-emerald-300 disabled:opacity-50"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {myRequest?.chat === 'pending'
                  ? '聊天申请已提交'
                  : myRequest?.chat === 'approved'
                    ? '聊天已建立'
                    : '申请在线聊天'}
              </button>
            )}

            {/* 留言区 */}
            <div className="mt-5">
              <div className="flex items-center gap-1.5 text-[12px] font-medium text-gray-700">
                <MessageSquare className="h-3.5 w-3.5" />
                留言（{detail.commentCount}）
              </div>
              <div className="mt-2 space-y-2">
                {!detail.comments.length && (
                  <p className="text-[12px] text-gray-400">还没有留言，来说一句吧。</p>
                )}
                {detail.comments.map((c) => (
                  <div key={c.id} className="rounded-lg bg-gray-100 px-3 py-2">
                    <p className="break-words text-[13px] leading-relaxed text-gray-700">{c.content}</p>
                    <p className="mt-0.5 text-[10px] text-gray-400">{timeAgo(c.createdAt)}</p>
                  </div>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      submitComment();
                    }
                  }}
                  placeholder="写下你的留言…"
                  className="flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
                />
                <button
                  type="button"
                  onClick={submitComment}
                  disabled={commenting || !commentText.trim()}
                  className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-500 text-white hover:bg-rose-600 disabled:opacity-40"
                  aria-label="发送留言"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );

  // 编辑/发布表单
  const editOverlay = editing && (
    <div className="absolute inset-0 z-40 flex flex-col bg-gray-50">
      <div className="flex h-14 flex-shrink-0 items-center gap-3 border-b border-gray-100 bg-white px-4">
        <button
          type="button"
          onClick={() => setEditing(null)}
          aria-label="返回"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-500 transition hover:bg-gray-100"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h2 className="truncate text-sm font-semibold text-gray-900">
          {editing === 'new' ? '发布新资料' : '编辑资料'}
        </h2>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-4">
        {notice && (
          <p
            role="status"
            className={`mb-3 rounded-lg px-3 py-2 text-[12px] ${
              notice.bad ? 'bg-rose-50 text-rose-600' : 'bg-emerald-50 text-emerald-600'
            }`}
          >
            {notice.text}
          </p>
        )}

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[12px] text-gray-500">展示昵称</label>
            <input
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="一个别人看到的名字（可与账号昵称不同）"
              maxLength={16}
              className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
            />
          </div>

          <div className="flex gap-2">
            <div className="flex-1">
              <label className="mb-1 block text-[12px] text-gray-500">性别</label>
              <div className="ff-seg ff-seg--full">
                {(
                  [
                    ['male', '男'],
                    ['female', '女'],
                    ['unknown', '保密'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, gender: value }))}
                    data-active={form.gender === value}
                    className="ff-seg__item"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="w-24">
              <label className="mb-1 block text-[12px] text-gray-500">年龄（选填）</label>
              <input
                value={form.age}
                onChange={(e) => setForm((f) => ({ ...f, age: e.target.value.replace(/\D/g, '') }))}
                placeholder="如 25"
                inputMode="numeric"
                maxLength={2}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] text-gray-500">自我介绍</label>
            <textarea
              value={form.intro}
              onChange={(e) => setForm((f) => ({ ...f, intro: e.target.value }))}
              placeholder="介绍一下自己，5–300 字"
              rows={4}
              maxLength={300}
              className="w-full resize-none rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
            />
            <p className="mt-0.5 text-right text-[11px] text-gray-400">{form.intro.length}/300</p>
          </div>

          <div>
            <label className="mb-1 block text-[12px] text-gray-500">
              联系方式（选填，仅主人同意后才展示）
            </label>
            <div className="space-y-2">
              <input
                value={form.wechat}
                onChange={(e) => setForm((f) => ({ ...f, wechat: e.target.value }))}
                placeholder="微信号"
                maxLength={50}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
              />
              <input
                value={form.qq}
                onChange={(e) => setForm((f) => ({ ...f, qq: e.target.value }))}
                placeholder="QQ 号"
                maxLength={50}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
              />
              <input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="电话"
                maxLength={50}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
              />
              <input
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="邮箱"
                maxLength={50}
                className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-rose-300"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[12px] text-gray-500">
              照片（选填，最多 5 张）
            </label>
            <div className="flex flex-wrap gap-2">
              {photos.map((ph) => (
                <div key={ph} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={ph} alt="" className="h-16 w-16 rounded-lg object-cover" />
                  <button
                    type="button"
                    onClick={() => setPhotos((prev) => prev.filter((x) => x !== ph))}
                    aria-label="删除照片"
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-gray-700 text-white hover:bg-red-500"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
              {photos.length < 5 && (
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  disabled={uploading}
                  className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-gray-300 text-gray-400 hover:border-rose-300 hover:text-rose-500 disabled:opacity-50"
                  aria-label="添加照片"
                >
                  {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Plus className="h-5 w-5" />}
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) uploadPhoto(file);
                e.target.value = '';
              }}
            />
          </div>

          <button
            type="button"
            onClick={submitForm}
            disabled={busy}
            className="w-full rounded-lg bg-rose-500 py-2.5 text-sm font-medium text-white hover:bg-rose-600 disabled:opacity-50"
          >
            {busy ? '保存中…' : editing === 'new' ? '发布' : '保存修改'}
          </button>
        </div>
      </div>
    </div>
  );

  const content = (
    <div className="flex h-full min-h-0 flex-col bg-gray-50">
      {head}
      {tabs}
      {body}
      {detailOverlay}
      {editOverlay}
    </div>
  );

  if (variant === 'inline') {
    return <div className="relative flex h-full min-h-0 flex-col">{content}</div>;
  }

  // 弹窗形态（保留，供其它入口复用）
  return <div className="relative flex h-full min-h-0 flex-col">{content}</div>;
}
