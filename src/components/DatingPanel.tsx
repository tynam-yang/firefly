'use client';

// 相亲区：发布交友资料，联系方式隐匿（**），主人同意后才能查看。
// 支持公开留言、申请在线聊天（主人同意后建立一对一会话）。
// 只留大厅（脱敏卡片流）；我的资料 / 收到的申请 / 详情 / 编辑都走弹窗。

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ChevronRight,
  Eye,
  Flag,
  Heart,
  Inbox,
  Info,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Trash2,
  UserRound,
  X,
} from 'lucide-react';
import FfSelect from './FfSelect';
import GuestGate from './GuestGate';
import Modal from './Modal';
import PanelHallHeader from './PanelHallHeader';
import ReportDialog, { type ReportPayload, reportReasonText } from './ReportDialog';

type Gender = 'male' | 'female';

/** 联系方式可见性：公开 / 同意后可见 / 保密 */
type ContactVisibility = 'public' | 'request' | 'secret';

type DatingCard = {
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
  photos: string[];
  commentCount: number;
  createdAt: string;
  contactVisibility: ContactVisibility;
  hasContact: boolean;
  isMine?: boolean;
};

type DatingDetail = {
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
  houseCar: string | null;
  income: string | null;
  maritalStatus: string | null;
  family: string | null;
  intro: string;
  criteria: string | null;
  photos: string[];
  status: string;
  hiddenAt: string | null;
  removedAt: string | null;
  removedReason: string | null;
  createdAt: string;
  isOwner: boolean;
  contactVisibility: ContactVisibility;
  contact: { wechat?: string; qq?: string; phone?: string; email?: string } | null;
  hasContact: boolean;
  commentCount: number;
  comments: { id: string; authorId: number; content: string; createdAt: string }[];
};

type MyProfile = {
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
  houseCar: string | null;
  income: string | null;
  maritalStatus: string | null;
  family: string | null;
  intro: string;
  criteria: string | null;
  photos: string[];
  contacts: { wechat: string; qq: string; phone: string; email: string };
  contactVisibility: ContactVisibility;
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
  // 未读申请数（比上次打开列表更新的那些），用于入口角标
  pendingCount?: number;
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
  return '保密';
}

/** 出生年月：1981.3 / 1981-03 / 1981年3月 都认，归一成 1981-03 */
function normalizeBirthMonth(raw: string): string | null {
  const text = raw.trim().replace(/[年月/／.]/g, '-').replace(/\s+/g, '');
  const m = /^(\d{4})-?(\d{1,2})(?:-\d{1,2})?$/.exec(text);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!Number.isInteger(year) || month < 1 || month > 12) return null;
  const now = new Date();
  let age = now.getFullYear() - year;
  if (now.getMonth() + 1 < month) age -= 1;
  if (age < 18 || age > 80) return null;
  return `${year}-${String(month).padStart(2, '0')}`;
}

/** 出生年月展示：1981-03 → 1981.3 */
function birthLabel(value: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})$/.exec(value ?? '');
  return m ? `${m[1]}.${Number(m[2])}` : '保密';
}

const EMPTY_CONTACT = { wechat: '', qq: '', phone: '', email: '' };

type FormState = {
  name: string;
  gender: Gender | '';
  birthYear: string;
  birthMonth: string;
  hometown: string;
  residence: string;
  education: string;
  height: string;
  weight: string;
  occupation: string;
  houseCar: string;
  income: string;
  maritalStatus: string;
  family: string;
  intro: string;
  criteria: string;
  contactVisibility: ContactVisibility;
} & typeof EMPTY_CONTACT;

const EMPTY_FORM: FormState = {
  name: '',
  // 性别给个默认值：两个选项里选一个总比空着更省事，选错了点一下就能改
  gender: 'male',
  birthYear: '',
  birthMonth: '',
  hometown: '',
  residence: '',
  education: '',
  height: '',
  weight: '',
  occupation: '',
  houseCar: '',
  income: '',
  maritalStatus: '',
  family: '',
  intro: '',
  criteria: '',
  contactVisibility: 'request',
  ...EMPTY_CONTACT,
};

const EDU_OPTIONS = ['高中及以下', '中专', '大专', '本科', '硕士', '博士', '其他'];
const MARITAL_OPTIONS = ['未婚', '离异', '丧偶'];

// 相亲资料的举报类型：比漂流瓶多两类资料特有的问题
const REPORT_TYPES = ['资料不实', '色情低俗', '广告骚扰', '索要财物', '其他'];

const VISIBILITY_OPTIONS: { value: ContactVisibility; label: string }[] = [
  { value: 'public', label: '公开' },
  { value: 'request', label: '申请可见' },
  { value: 'secret', label: '保密' },
];

function visibilityLabel(value: string): string {
  if (value === 'public') return '公开';
  if (value === 'request') return '申请可见';
  return '保密';
}

/** 联系方式的可见性说明：编辑表单与详情页共用同一套文案 */
const VISIBILITY_HINT: Record<ContactVisibility, string> = {
  public: '大厅与详情页直接展示，谁都能看到',
  request: '资料页只显示「申请可见」，别人申请、你同意后才看得到',
  secret: '任何人都看不到，只有你自己能看',
};

/** 小问号：走系统统一的 data-tip 提示，不再自己画浮层 */
function VisibilityHint({ text }: { text: string }) {
  return (
    <Info
      className="h-3.5 w-3.5 flex-shrink-0 cursor-help text-gray-400"
      data-tip={text}
      aria-label={text}
    />
  );
}

/** 详情页的资料表：选填项为空时前端统一显示「保密」 */
function detailRows(d: DatingDetail): [string, string | null | undefined][] {
  return [
    ['出生年月', birthLabel(d.birthMonth)],
    ['籍贯', d.hometown],
    ['现居', d.residence],
    ['学历', d.education],
    ['身高', d.height ? `${d.height}cm` : ''],
    ['体重', d.weight ? `${d.weight}kg` : ''],
    ['职业', d.occupation],
    ['婚姻状态', d.maritalStatus],
    ['年收入', d.income],
    ['房车', d.houseCar],
    ['家庭情况', d.family],
  ];
}

/* ——— 省 / 市 / 区县 ———
   数据放在 public/data/regions.json（约 50KB），表单打开时才拉一次，
   不进首屏 bundle。存库仍是一整串「江苏省苏州市相城区」。 */

type RegionProvince = { name: string; cities: { name: string; areas: string[] }[] };

/** 把「江苏省苏州市相城区」拆成三级；拆不出来（老数据、自由填写）返回 null */
function splitRegion(raw: string, regions: RegionProvince[]) {
  const text = raw.trim();
  if (!text) return { province: '', city: '', area: '' };
  const province = regions.find((r) => text.startsWith(r.name));
  if (!province) return null;
  const rest = text.slice(province.name.length);
  const city = province.cities.find((c) => rest.startsWith(c.name));
  if (!city) {
    // 直辖市存的是「上海市浦东新区」：市这一级和省份同名，落库时省掉了
    const muni = province.cities.find((c) => c.name === province.name);
    if (muni) {
      const area = muni.areas.find((a) => rest.startsWith(a)) ?? '';
      return { province: province.name, city: muni.name, area };
    }
    return { province: province.name, city: '', area: '' };
  }
  const area = city.areas.find((a) => rest.slice(city.name.length).startsWith(a)) ?? '';
  return { province: province.name, city: city.name, area };
}

function RegionField({
  label,
  value,
  regions,
  onChange,
}: {
  label: string;
  value: string;
  regions: RegionProvince[] | null;
  onChange: (next: string) => void;
}) {
  const parts = regions ? splitRegion(value, regions) : null;
  const province = parts?.province ?? '';
  const city = parts?.city ?? '';
  const area = parts?.area ?? '';
  const cities = regions?.find((r) => r.name === province)?.cities ?? [];
  const areas = cities.find((c) => c.name === city)?.areas ?? [];
  const join = (p: string, c: string, a: string) =>
    // 直辖市的市名和省份同名，只留一份
    c && c === p ? [p, a].filter(Boolean).join('') : [p, c, a].filter(Boolean).join('');

  return (
    <div className="col-span-2">
      <label className="mb-1 block text-[12px] text-gray-500">
        {label} <span className="text-rose-500">*</span>
      </label>
      {/* 固定三层：省 / 市 / 区县。上一级没选时下面两级先占住位置，只是点不动，
          免得选省之后整块从两列变三列、右边字段跟着跳。
          窄屏一行放不下三个（「黑龙江省」这类会被省略），省占整行、市和区县并排。 */}
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        <div className="col-span-2 sm:col-span-1">
          <FfSelect
            value={province}
            onChange={(v) => {
              // 直辖市只有同名一个「市」，选完省直接把市带出来，省一步点击
              const only = regions?.find((r) => r.name === v)?.cities ?? [];
              const autoCity = only.length === 1 && only[0].name === v ? only[0].name : '';
              onChange(join(v, autoCity, ''));
            }}
            options={(regions ?? []).map((r) => r.name)}
            placeholder={regions ? '省 / 直辖市' : '加载中…'}
            ariaLabel={`${label}：省`}
            disabled={!regions}
          />
        </div>
        <FfSelect
          value={city}
          onChange={(v) => onChange(join(province, v, ''))}
          options={cities.map((c) => c.name)}
          placeholder={province ? '市' : '先选省'}
          ariaLabel={`${label}：市`}
          disabled={!province}
        />
        <FfSelect
          value={area}
          onChange={(v) => onChange(join(province, city, v))}
          options={areas}
          placeholder={city ? '区 / 县' : '先选市'}
          ariaLabel={`${label}：区县`}
          disabled={!city || areas.length === 0}
        />
      </div>
      {/* 老数据（比如只写了「湖北」）拆不出三级，把原文摆出来，别让人以为丢了 */}
      {value && !parts && (
        <p className="mt-1 text-[11px] text-gray-400">原来填的是「{value}」，重新选一下会更清楚</p>
      )}
    </div>
  );
}

/** 出生年月：只列 18–80 岁，避免填出不可能的年龄 */
const NOW_YEAR = new Date().getFullYear();
const YEAR_OPTIONS = Array.from({ length: 63 }, (_, i) => String(NOW_YEAR - 18 - i));
const MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => String(i + 1));

export default function DatingPanel({
  variant = 'inline',
  initialTab = 'hall',
  onPendingChange,
  onClose,
}: {
  variant?: 'modal' | 'inline';
  // 打开时落在哪个页签：有没处理的申请时直接进「收到的申请」
  initialTab?: 'hall' | 'mine' | 'requests';
  // 待处理申请数变化时回传，用于侧栏入口角标
  onPendingChange?: (count: number) => void;
  // 退出面板：窄屏顶栏的返回键用它回到会话
  onClose?: () => void;
}) {
  // 大厅是唯一页面；我的资料 / 收到的申请 / 详情 / 编辑都走弹窗
  const [sheet, setSheet] = useState<null | 'mine' | 'requests'>(
    initialTab === 'hall' ? null : initialTab,
  );
  const [list, setList] = useState<DatingCard[] | null>(null);
  // 「收到的申请」是否正开着：开着的时候角标恒为 0，避免慢一步的响应把数字点回来
  const requestsOpenRef = useRef(false);
  const [my, setMy] = useState<MyData | null>(null);
  const [loading, setLoading] = useState(true);
  // 游客 / 封禁 / 下班：接口回 guest 标记，大厅整块换成注册提示
  const [gate, setGate] = useState<{
    reason: 'disabled' | 'banned' | 'guest' | 'closed';
    error: string;
  } | null>(null);
  const [notice, setNotice] = useState<{ text: string; bad?: boolean } | null>(null);

  // 详情弹层
  const [detail, setDetail] = useState<DatingDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [myRequest, setMyRequest] = useState<{ contact: string | null; chat: string | null } | null>(
    null,
  );

  // 发布/编辑表单
  const [editing, setEditing] = useState<MyProfile | null | 'new'>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  // 头像：必填，单独一张，大厅卡片与详情页都用它
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  // 省市区数据：第一次打开表单时拉一次，之后一直复用
  const [regions, setRegions] = useState<RegionProvince[] | null>(null);

  // 留言
  const [commentText, setCommentText] = useState('');
  const [commenting, setCommenting] = useState(false);
  // 输入法拼写中：拼音没选字时回车是上屏，不能当成发送留言
  const commentComposingRef = useRef(false);
  const commentCompositionEndAt = useRef(0);

  // 举报：点开弹窗选类型（补充说明选填），提交后按钮变灰
  const [reportOpen, setReportOpen] = useState(false);
  const [reported, setReported] = useState(false);

  const fileRef = useRef<HTMLInputElement | null>(null);
  const avatarRef = useRef<HTMLInputElement | null>(null);

  // 顶部轻提示：2.6 秒后自动消失，与漂流瓶、许愿墙保持同一套提示语言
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

  // 省市区只在要填表时才拉：50KB 的静态数据，不占首屏
  useEffect(() => {
    if (!editing || regions) return;
    let alive = true;
    fetch('/data/regions.json')
      .then((r) => r.json())
      .then((data) => {
        if (alive && Array.isArray(data) && data.length) setRegions(data as RegionProvince[]);
      })
      .catch(() => {
        // 拉不到就退化成空下拉，不影响其他字段填写
      });
    return () => {
      alive = false;
    };
  }, [editing, regions]);

  const loadHall = useCallback(async () => {
    try {
      const res = await fetch('/api/dating', { cache: 'no-store' });
      const json = await res.json();
      if (json?.guest) {
        setGate({ reason: json.reason ?? 'guest', error: json.error ?? '' });
        return;
      }
      if (!res.ok) {
        flash(json?.error ?? '读取失败', true);
        return;
      }
      setGate(null);
      setList(json.list ?? []);
    } catch {
      flash('读取失败，请稍后再试', true);
    }
  }, []);

  const loadMy = useCallback(async () => {
    try {
      const res = await fetch('/api/dating/my', { cache: 'no-store' });
      const json = await res.json();
      if (json?.guest) {
        setGate({ reason: json.reason ?? 'guest', error: json.error ?? '' });
        return;
      }
      if (!res.ok) {
        flash(json?.error ?? '读取失败', true);
        return;
      }
      setMy(json);
      // 角标用服务端算的「未读」数（打开列表后就归零），不是待处理总数。
      // 列表正开着时，即使这次响应比上报慢，也别把数字重新点亮。
      const pending = requestsOpenRef.current ? 0 : Number(json?.pendingCount ?? 0);
      onPendingChange?.(Number.isFinite(pending) ? pending : 0);
    } catch {
      flash('读取失败，请稍后再试', true);
    }
  }, [onPendingChange]);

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
        if (hall?.guest) {
          setGate({ reason: hall.reason ?? 'guest', error: hall.error ?? '' });
        } else if (hall?.list) {
          setList(hall.list);
        }
        if (mine?.profiles) {
          setMy(mine);
          const pending = Number(mine?.pendingCount ?? 0);
          onPendingChange?.(Number.isFinite(pending) ? pending : 0);
        }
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
    setReportOpen(false);
    setReported(false);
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
    setForm(EMPTY_FORM);
    setPhotos([]);
    setAvatarUrl('');
    setFormError(null);
    setNotice(null);
    void prefillName();
  }

  // 昵称默认用你自己在站内的名字：改起来只是微调，比从空白开始省事
  async function prefillName() {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (!res.ok) return;
      const me = await res.json();
      const nick = typeof me?.name === 'string' ? me.name.trim().slice(0, 16) : '';
      if (!nick) return;
      // 只在还是空的时候填，别盖掉已经敲进去的字
      setForm((f) => (f.name ? f : { ...f, name: nick }));
    } catch {
      // 拉不到就留空，用户自己填
    }
  }

  function startEdit(p: MyProfile) {
    setEditing(p);
    setForm({
      name: p.name ?? '',
      gender: (p.gender as Gender) ?? '',
      // 1981-03 → 年 1981 / 月 3，和两个下拉的取值对齐
      birthYear: p.birthMonth ? p.birthMonth.slice(0, 4) : '',
      birthMonth: p.birthMonth ? String(Number(p.birthMonth.slice(5, 7))) : '',
      hometown: p.hometown ?? '',
      residence: p.residence ?? '',
      education: p.education ?? '',
      height: p.height ? String(p.height) : '',
      weight: p.weight ? String(p.weight) : '',
      occupation: p.occupation ?? '',
      houseCar: p.houseCar ?? '',
      income: p.income ?? '',
      maritalStatus: p.maritalStatus ?? '',
      family: p.family ?? '',
      intro: p.intro ?? '',
      criteria: p.criteria ?? '',
      contactVisibility: p.contactVisibility ?? 'secret',
      wechat: p.contacts?.wechat ?? '',
      qq: p.contacts?.qq ?? '',
      phone: p.contacts?.phone ?? '',
      email: p.contacts?.email ?? '',
    });
    setPhotos(p.photos ?? []);
    setAvatarUrl(p.avatarUrl ?? '');
    setFormError(null);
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

  // 头像单独上传：和照片同一个接口，发布前必须有一张
  async function uploadAvatar(file: File) {
    setAvatarUploading(true);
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
      setAvatarUrl(json.url);
    } catch {
      flash('上传失败', true);
    } finally {
      setAvatarUploading(false);
    }
  }

  async function submitForm() {
    if (busy) return;
    setFormError(null);

    // 必填项逐条校验，报错落到表单顶部而不是一闪而过的提示条
    const fail = (msg: string) => {
      setFormError(msg);
      flash(msg, true);
      return false;
    };
    const name = form.name.trim();
    if (!name) return void fail('请填写昵称');
    if (name.length > 16) return void fail('昵称最多 16 个字');
    if (!avatarUrl) return void fail('请上传一张头像');
    if (!form.gender) return void fail('请选择性别');

    const birthMonth =
      form.birthYear && form.birthMonth
        ? normalizeBirthMonth(`${form.birthYear}-${form.birthMonth}`)
        : null;
    if (!birthMonth) return void fail('请选择出生年月（18–80 岁）');
    if (!form.hometown.trim()) return void fail('请选择籍贯');
    if (!form.residence.trim()) return void fail('请选择现居地');
    if (!form.education) return void fail('请选择学历');

    const height = Number(form.height);
    if (!height || height < 130 || height > 220) return void fail('身高请填 130–220 之间的数字（cm）');
    const weight = Number(form.weight);
    if (!weight || weight < 30 || weight > 200) return void fail('体重请填 30–200 之间的数字（kg）');
    if (!form.occupation.trim()) return void fail('请填写职业');
    if (!form.maritalStatus) return void fail('请选择婚姻状态');
    if (form.intro.trim().length < 5) return void fail('自我描述至少写 5 个字');
    if (form.criteria.trim().length < 2) return void fail('请写一下你的择偶标准');

    setBusy(true);
    try {
      const payload = {
        name,
        avatarUrl,
        gender: form.gender,
        birthMonth,
        hometown: form.hometown.trim(),
        residence: form.residence.trim(),
        education: form.education,
        height,
        weight,
        occupation: form.occupation.trim(),
        houseCar: form.houseCar.trim(),
        income: form.income.trim(),
        maritalStatus: form.maritalStatus,
        family: form.family.trim(),
        intro: form.intro.trim(),
        criteria: form.criteria.trim(),
        contactVisibility: form.contactVisibility,
        contacts: {
          wechat: form.wechat.trim(),
          qq: form.qq.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
        },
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
        setFormError(json?.error ?? '保存失败');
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

  // 举报：弹窗里选类型 + 可选补充说明，返回 null 表示成功
  async function submitReport({ type, detail: note }: ReportPayload): Promise<string | null> {
    const target = detail;
    if (!target) return '这份资料已经不在了';
    try {
      const res = await fetch(`/api/dating/${target.id}/report`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: reportReasonText({ type, detail: note }) }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.status === 409) {
        // 已经举报过：当成成功处理，别让人反复点
        setReported(true);
        flash('你已经举报过这份资料了');
        return null;
      }
      if (!res.ok) return json?.error ?? '举报失败';
      setReported(true);
      flash('已收到举报，管理员会尽快处理');
      return null;
    } catch {
      return '举报失败';
    }
  }

  const contactRequestLabel = useMemo(() => {    if (!myRequest?.contact) return null;
    if (myRequest.contact === 'approved') return '已同意，可查看联系方式';
    if (myRequest.contact === 'rejected') return '申请被拒绝';
    return '申请已提交，等待主人同意';
  }, [myRequest]);

  // 打开「收到的申请」就算看过：进入时把两处角标清掉，并把时间记到服务端，
  // 刷新后也不会再冒出来。申请本身不动，列表里还在，同意 / 拒绝照旧。
  function openRequests() {
    setNotice(null);
    // 点开这一刻数字就归零；本地先清，服务端由下面的 effect 记账
    setMy((prev) => (prev ? { ...prev, pendingCount: 0 } : prev));
    setSheet('requests');
  }

  useEffect(() => {
    requestsOpenRef.current = sheet === 'requests';
    if (sheet !== 'requests') return;
    onPendingChange?.(0);
    void fetch('/api/dating/requests/seen', { method: 'POST' }).catch(() => {});
  }, [sheet, onPendingChange]);

  // ——— 渲染 ———
  const pendingCount = my?.pendingCount ?? 0;

  const header = (
    <PanelHallHeader
      onBack={onClose}
      icon={Heart}
      tone="rose"
      title="同频"
      subtitle="先聊得来，再决定要不要交换联系方式"
      showTheme
      // 游客连操作按钮都不给：生成的都是必然被接口拒掉的请求
      actions={
        gate
          ? []
          : [
              {
                key: 'create',
                icon: Plus,
                accent: true,
                tip: '发布一份资料',
                onClick: () => {
                  setNotice(null);
                  startCreate();
                },
              },
              {
                key: 'mine',
                icon: UserRound,
                tip: '我的资料',
                onClick: () => {
                  setNotice(null);
                  setSheet('mine');
                },
              },
              {
                key: 'requests',
                icon: Inbox,
                tip: pendingCount > 0 ? `${pendingCount} 个新申请` : '收到的申请',
                badge: pendingCount,
                onClick: openRequests,
              },
            ]
      }
    />
  );

  // 游客态和许愿墙、漂流瓶走同一套版式：外层撑满滚动区，提示才会在正中间
  const body = gate ? (
    <div className="relative flex min-h-full w-full flex-col">
      <GuestGate
        icon={Heart}
        title={
          gate.reason === 'banned'
            ? '账号已被封禁，暂时不能查看或发布资料。'
            : gate.reason === 'disabled'
              ? '同频暂时关闭了，过阵子再来看看。'
              : gate.reason === 'closed'
                ? '下班了，这里也一起打烊了。'
                : '登录后就能发布资料、给心仪的人留言。'
        }
        description={
          gate.reason === 'banned'
            ? '如有疑问，可以在「反馈」里联系管理员。'
            : gate.reason === 'disabled'
              ? '已发布的资料都还在，重新开启后会继续展示。'
              : gate.reason === 'closed'
                ? undefined
                : '游客身份是一次性的，出了问题无从追溯，所以这里只对登录用户开放。'
        }
        href={gate.reason === 'guest' ? '/login?next=/chat' : undefined}
      />
    </div>
  ) : (
    <div className="mx-auto w-full max-w-[620px] space-y-3 px-5 py-5 lg:max-w-[1000px]">
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-ash">
          <Loader2 className="h-4 w-4 animate-spin" />
          正在加载…
        </div>
      ) : (
        <>
          {/* 只留一个 TONIGHT 的小标：总数「今夜有 N 份资料」会随进出人变动，多一层数字反而像统计面板 */}
          <header className="ff-meet-head">
            <span className="ff-meet-head__bar" aria-hidden="true" />
            <p className="ff-meet-head__eyebrow">TONIGHT</p>
          </header>
          {!list?.length ? (
            <p className="ff-meet-empty py-12 text-center">大厅还空着，来做第一个吧。</p>
          ) : (
            // 宽屏排两列：卡片高度本来就一致，一列铺满会让中间空出一条长廊
            <div className="ff-meet-grid grid grid-cols-1 gap-3 lg:grid-cols-2">
              {list.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openDetail(p.id)}
                  data-accent={i % 4}
                  className="ff-meet-card motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  <span className="ff-meet-card__no" aria-hidden="true">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  {/* 头像优先用上传的那张，老资料回落到第一张照片，再没有就用名字首字兜底 */}
                  <span className="ff-meet-card__avatar">
                    <span className="ff-dating-avatar flex h-full w-full items-center justify-center overflow-hidden rounded-full text-[17px] font-semibold">
                      {p.avatarUrl || p.photos[0] ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.avatarUrl || p.photos[0]}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        (p.name || '?').slice(0, 1)
                      )}
                    </span>
                  </span>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="ff-meet-card__name truncate text-sm">{p.name}</span>
                      <span className="ff-meet-chip">
                        {genderLabel(p.gender)}
                        {p.age ? ` · ${p.age}岁` : ''}
                      </span>
                      {p.isMine ? (
                        <span className="ff-meet-chip ff-meet-chip--mine">我的</span>
                      ) : p.contactVisibility === 'public' ? (
                        <span className="ff-meet-chip ff-meet-chip--mint">公开</span>
                      ) : p.contactVisibility === 'request' ? (
                        <span className="ff-meet-chip ff-meet-chip--rose">申请可见</span>
                      ) : null}
                    </div>

                    <div className="ff-meet-card__meta mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]">
                      {p.residence && <span className="truncate">{p.residence}</span>}
                      {p.education && <span>{p.education}</span>}
                      {p.height && <span>{p.height}cm</span>}
                      {p.occupation && <span className="truncate">{p.occupation}</span>}
                    </div>

                    <p className="ff-meet-card__intro mt-1.5 line-clamp-2 break-words text-[13px] leading-relaxed">
                      {p.intro}
                    </p>

                    <div className="ff-meet-card__meta mt-2 flex items-center gap-3 text-[11px]">
                      <span className="inline-flex items-center gap-1">
                        <MessageSquare className="h-3 w-3" />
                        {p.commentCount}
                      </span>
                      {p.photos.length > 1 && <span>{p.photos.length} 张照片</span>}
                      <span className="ml-auto flex-shrink-0">{timeAgo(p.createdAt)}</span>
                      <ChevronRight
                        className="ff-meet-card__go h-3.5 w-3.5 flex-shrink-0"
                        aria-hidden="true"
                      />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );

  // 我的资料：编辑、下架都在这里，发布入口放在弹窗底部
  const mineSheet = sheet === 'mine' && (
    <Modal
      title="我的资料"
      subtitle="大厅里展示的那份，随时可以改"
      size="lg"
      icon={<UserRound className="h-[18px] w-[18px]" strokeWidth={1.7} />}
      onClose={() => setSheet(null)}
      footer={
        <button
          type="button"
          onClick={() => {
            setSheet(null);
            startCreate();
          }}
          className="ff-btn ff-btn--primary ml-auto"
        >
          <Plus className="h-3.5 w-3.5" />
          发布新资料
        </button>
      }
    >
      <div className="space-y-2">
        {!my?.profiles?.length ? (
          <p className="py-8 text-center text-[12px] text-ash">
            你还没有发布过资料。写一份自我介绍，等有缘人。
          </p>
        ) : (
          my.profiles.map((p) => (
            <div key={p.id} className="rounded-xl border border-gray-100 bg-white p-3">
              <div className="flex items-center gap-2">
                <span className="ff-dating-avatar flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full text-[12px] font-semibold">
                  {p.avatarUrl || p.photos[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={p.avatarUrl || p.photos[0]}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    (p.name || '?').slice(0, 1)
                  )}
                </span>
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
              <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-gray-400">
                <span className="inline-flex items-center gap-1">
                  <MessageSquare className="h-3 w-3" />
                  {p.commentCount} 条留言
                </span>
                <span>联系方式：{visibilityLabel(p.contactVisibility)}</span>
                <span className="ml-auto">{timeAgo(p.createdAt)}</span>
              </div>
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
                    className="inline-flex items-center gap-1 text-[11px] text-amber-600 hover:text-amber-500"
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
    </Modal>
  );

  // 收到的申请：同意后才给出联系方式 / 建立聊天
  const requestsSheet = sheet === 'requests' && (
    <Modal
      title="收到的申请"
      subtitle="同意之后对方才看得到，拒绝也不会通知"
      size="lg"
      icon={<Inbox className="h-[18px] w-[18px]" strokeWidth={1.7} />}
      onClose={() => setSheet(null)}
    >
      <div className="space-y-2">
        {!my?.requests?.contact?.length && !my?.requests?.chat?.length ? (
          <p className="py-8 text-center text-[12px] text-ash">还没有人申请，慢慢来。</p>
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
    </Modal>
  );
  // 详情弹层：通栏封面 + 大字号抬头 +（宽屏）双栏正文，按「看一个人」排而不是「填一张表」
  const detailSheet = detail && (
    <Modal
      bare
      title={`${detail.name} 的资料`}
      size="2xl"
      onClose={() => {
        setDetail(null);
      }}
    >
        {detailLoading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ash">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在加载…
          </div>
        ) : (
          <div className="ff-profile">
            {/* 封面：模糊人像 + 玫金渐变，底部收进面板色，和正文无缝；纯装饰 */}
            <div className="ff-profile-cover">
              {(detail.avatarUrl || detail.photos[0]) && (
                <span
                  className="ff-profile-cover__photo"
                  style={{ backgroundImage: `url(${detail.avatarUrl || detail.photos[0]})` }}
                  aria-hidden="true"
                />
              )}
              <span className="ff-profile-cover__label" aria-hidden="true">
                {detail.isOwner ? '我的资料' : '同频 · 资料'}
              </span>
            </div>

            <div className="ff-profile-body">
              {/* 抬头：头像压在封面下沿，名字给足字号 */}
              <header className="ff-profile-id">
                <span className="ff-profile-id__avatar">
                  {detail.avatarUrl || detail.photos[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={detail.avatarUrl || detail.photos[0]} alt="" />
                  ) : (
                    (detail.name || '?').slice(0, 1)
                  )}
                </span>

                <div className="ff-profile-id__text">
                  <h2 className="ff-profile-id__name">{detail.name}</h2>
                  <p className="ff-profile-id__line">
                    {[
                      genderLabel(detail.gender),
                      detail.age ? `${detail.age} 岁` : '',
                      detail.height ? `${detail.height}cm` : '',
                      detail.education,
                    ]
                      .filter(Boolean)
                      .join(' · ') || '资料待补充'}
                  </p>
                  <div className="ff-profile-id__chips">
                    {detail.occupation && <span>{detail.occupation}</span>}
                    {detail.residence && <span>{detail.residence}</span>}
                    {detail.maritalStatus && <span>{detail.maritalStatus}</span>}
                    <span className="ff-profile-id__time">{timeAgo(detail.createdAt)}</span>
                  </div>
                </div>
              </header>

              {/* 宽屏双栏：左边硬指标，右边大段文字，读起来不拖沓 */}
              <div className="ff-profile-grid">
                <div className="ff-profile-col">
                  <section className="ff-profile-sec ff-profile-sec--first">
                    <h4 className="ff-profile-sec__title">基本资料</h4>
                    <dl className="ff-profile-facts">
                      {detailRows(detail).map(([label, value]) => (
                        <div key={label} className="ff-profile-facts__item">
                          <dt>{label}</dt>
                          <dd data-empty={value ? undefined : 'true'}>{value || '保密'}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>

                  {detail.photos.length > 0 && (
                    <section className="ff-profile-sec">
                      <h4 className="ff-profile-sec__title">生活照</h4>
                      <div className="ff-profile-shots">
                        {detail.photos.map((ph) => (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img key={ph} src={ph} alt="" />
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                <div className="ff-profile-col">
                  <section className="ff-profile-sec ff-profile-sec--first">
                    <h4 className="ff-profile-sec__title">自我描述</h4>
                    <p className="ff-profile-text">{detail.intro}</p>
                  </section>

                  <section className="ff-profile-sec">
                    <h4 className="ff-profile-sec__title">择偶标准</h4>
                    <p className="ff-profile-text" data-empty={detail.criteria ? undefined : 'true'}>
                      {detail.criteria || '保密'}
                    </p>
                  </section>
                </div>
              </div>

              {/* 联系方式：按可见性决定给不给、要不要申请 */}
              <section className="ff-profile-sec">
                <h4 className="ff-profile-sec__title">
                  联系方式
                  <span className="ff-profile-sec__tag">
                    {detail.contactVisibility === 'public' ? (
                      <Eye className="h-2.5 w-2.5" />
                    ) : detail.contactVisibility === 'request' ? (
                      <Check className="h-2.5 w-2.5" />
                    ) : (
                      <Lock className="h-2.5 w-2.5" />
                    )}
                    {visibilityLabel(detail.contactVisibility)}
                  </span>
                </h4>

                {detail.contact ? (
                  <div className="ff-profile-contact">
                    {detail.contact.wechat && <p>微信：{detail.contact.wechat}</p>}
                    {detail.contact.qq && <p>QQ：{detail.contact.qq}</p>}
                    {detail.contact.phone && <p>电话：{detail.contact.phone}</p>}
                    {detail.contact.email && <p>邮箱：{detail.contact.email}</p>}
                    {detail.isOwner && (
                      <p className="ff-profile-contact__hint">只有你自己看得到，可见性可在编辑里改</p>
                    )}
                  </div>
                ) : !detail.hasContact ? (
                  <p className="ff-profile-hint">
                    {detail.isOwner ? '你还没有填写联系方式（可在编辑里补充）' : '对方没有填写联系方式。'}
                  </p>
                ) : detail.contactVisibility === 'secret' ? (
                  <p className="ff-profile-hint">对方把联系方式设为保密了，暂时看不到。</p>
                ) : detail.isOwner ? (
                  <p className="ff-profile-hint">
                    设置了「申请可见」，有人申请后可在「收到的申请」里同意。
                  </p>
                ) : (
                  <>
                    <p className="ff-profile-hint ff-profile-hint--row">
                      对方设置了「申请可见」，申请并通过后才能看到
                      <VisibilityHint text={VISIBILITY_HINT.request} />
                    </p>
                    <button
                      type="button"
                      onClick={() => applyContact(detail.id)}
                      disabled={busy || myRequest?.contact === 'pending'}
                      className="ff-profile-btn ff-profile-btn--primary"
                    >
                      <Eye className="h-4 w-4" />
                      {myRequest?.contact === 'pending'
                        ? '申请已提交'
                        : myRequest?.contact === 'approved'
                          ? '查看联系方式'
                          : myRequest?.contact === 'rejected'
                            ? '重新申请'
                            : '申请查看联系方式'}
                    </button>
                    {contactRequestLabel && <p className="ff-profile-hint">{contactRequestLabel}</p>}
                  </>
                )}

                {/* 在线聊天申请 */}
                {!detail.isOwner && (
                  <button
                    type="button"
                    onClick={() => applyChat(detail.id)}
                    disabled={busy || myRequest?.chat === 'pending'}
                    className="ff-profile-btn ff-profile-btn--ghost"
                  >
                    <MessageSquare className="h-4 w-4" />
                    {myRequest?.chat === 'pending'
                      ? '聊天申请已提交'
                      : myRequest?.chat === 'approved'
                        ? '聊天已建立'
                        : '申请在线聊天'}
                  </button>
                )}
              </section>

              {/* 留言区 */}
              <section className="ff-profile-sec">
                <h4 className="ff-profile-sec__title">留言 · {detail.commentCount}</h4>
                <div className="ff-profile-comments">
                  {!detail.comments.length && <p className="ff-profile-hint">还没有留言，来说一句吧。</p>}
                  {detail.comments.map((c) => (
                    <div key={c.id} className="ff-profile-comment">
                      <p>{c.content}</p>
                      <span>{timeAgo(c.createdAt)}</span>
                    </div>
                  ))}
                </div>
                <div className="ff-profile-compose">
                  <input
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onCompositionStart={() => {
                      commentComposingRef.current = true;
                    }}
                    onCompositionEnd={() => {
                      commentComposingRef.current = false;
                      commentCompositionEndAt.current = Date.now();
                    }}
                    onKeyDown={(e) => {
                      // 拼音没上屏时，这一下回车归输入法；Safari 会先结束拼写再派发回车，用时间窗兜底
                      if (
                        commentComposingRef.current ||
                        e.nativeEvent.isComposing ||
                        e.keyCode === 229 ||
                        Date.now() - commentCompositionEndAt.current < 100
                      ) {
                        return;
                      }
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        submitComment();
                      }
                    }}
                    placeholder="写下你的留言…"
                  />
                  <button
                    type="button"
                    onClick={submitComment}
                    disabled={commenting || !commentText.trim()}
                    aria-label="发送留言"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </section>

              {/* 举报：放在弹窗最末尾，字小、颜色淡，看到不当内容时再往下找 */}
              {!detail.isOwner && (
                <div className="ff-profile-report">
                  {reported ? (
                    <p className="ff-profile-report__note">已举报，管理员会尽快处理</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setReportOpen(true)}
                      className="ff-profile-report__btn"
                    >
                      <Flag className="h-3 w-3" strokeWidth={1.7} />
                      举报这份资料
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
    </Modal>
  );

  // 编辑/发布表单：弹窗形态，保存按钮留在表单末尾
  const editSheet = editing && (
    <Modal
      title={editing === 'new' ? '发布新资料' : '编辑资料'}
      size="lg"
      icon={<Heart className="h-[18px] w-[18px]" strokeWidth={1.7} />}
      onClose={() => setEditing(null)}
    >
        {formError && (
          <p className="mb-3 rounded-lg bg-rose-50 px-3 py-2 text-[12px] leading-relaxed text-rose-600">
            {formError}
          </p>
        )}

        <div className="space-y-3">
          {/* 基本资料：两列排开，必填项标红点 */}
          <section className="rounded-xl border border-gray-100 bg-white p-3">
            <h3 className="mb-2 text-[12px] font-medium text-gray-700">基本资料</h3>

            {/* 头像：单独一张，必填；用圆形预览，和大厅卡片里的展示一致 */}
            <div className="mb-3 flex items-center gap-3">
              <button
                type="button"
                onClick={() => avatarRef.current?.click()}
                disabled={avatarUploading}
                aria-label={avatarUrl ? '更换头像' : '上传头像'}
                className="flex h-16 w-16 flex-shrink-0 items-center justify-center overflow-hidden rounded-full border border-dashed border-gray-300 bg-gray-50 text-gray-400 transition hover:border-rose-300 hover:text-rose-500 disabled:opacity-60"
              >
                {avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={avatarUrl} alt="头像" className="h-full w-full object-cover" />
                ) : avatarUploading ? (
                  <Loader2 className="h-5 w-5 animate-spin" />
                ) : (
                  <Camera className="h-5 w-5" />
                )}
              </button>

              <div className="min-w-0">
                <p className="text-[12px] text-gray-500">
                  头像 <span className="text-rose-500">*</span>
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-gray-400">
                  {avatarUploading
                    ? '上传中…'
                    : avatarUrl
                      ? '点一下可以换一张'
                      : '上传一张正面照，大厅与详情页都会展示'}
                </p>
              </div>

              {avatarUrl && !avatarUploading && (
                <button
                  type="button"
                  onClick={() => setAvatarUrl('')}
                  className="ml-auto flex-shrink-0 text-[11px] text-gray-400 hover:text-rose-500"
                >
                  移除
                </button>
              )}

              <input
                ref={avatarRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) uploadAvatar(file);
                  e.target.value = '';
                }}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  昵称 <span className="text-rose-500">*</span>
                </label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="别人看到的名字"
                  maxLength={16}
                  className="ff-field text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  性别 <span className="text-rose-500">*</span>
                </label>
                <div className="ff-seg ff-seg--full">
                  {(['male', 'female'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, gender: value }))}
                      data-active={form.gender === value}
                      className="ff-seg__item"
                    >
                      {value === 'male' ? '男' : '女'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="col-span-2">
                <label className="mb-1 block text-[12px] text-gray-500">
                  出生年月 <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <FfSelect
                    value={form.birthYear}
                    onChange={(v) => setForm((f) => ({ ...f, birthYear: v }))}
                    options={YEAR_OPTIONS}
                    placeholder="年"
                    ariaLabel="出生年份"
                  />
                  <FfSelect
                    value={form.birthMonth}
                    onChange={(v) => setForm((f) => ({ ...f, birthMonth: v }))}
                    options={MONTH_OPTIONS}
                    placeholder="月"
                    ariaLabel="出生月份"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  学历 <span className="text-rose-500">*</span>
                </label>
                <FfSelect
                  value={form.education}
                  onChange={(v) => setForm((f) => ({ ...f, education: v }))}
                  options={EDU_OPTIONS}
                  ariaLabel="学历"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  身高（cm） <span className="text-rose-500">*</span>
                </label>
                <input
                  value={form.height}
                  onChange={(e) => setForm((f) => ({ ...f, height: e.target.value.replace(/\D/g, '') }))}
                  placeholder="如 175"
                  inputMode="numeric"
                  maxLength={3}
                  className="ff-field text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  体重（kg） <span className="text-rose-500">*</span>
                </label>
                <input
                  value={form.weight}
                  onChange={(e) => setForm((f) => ({ ...f, weight: e.target.value.replace(/\D/g, '') }))}
                  placeholder="如 80"
                  inputMode="numeric"
                  maxLength={3}
                  className="ff-field text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  婚姻状态 <span className="text-rose-500">*</span>
                </label>
                <FfSelect
                  value={form.maritalStatus}
                  onChange={(v) => setForm((f) => ({ ...f, maritalStatus: v }))}
                  options={MARITAL_OPTIONS}
                  ariaLabel="婚姻状态"
                />
              </div>

              <div>
                <label className="mb-1 block text-[12px] text-gray-500">
                  职业 <span className="text-rose-500">*</span>
                </label>
                <input
                  value={form.occupation}
                  onChange={(e) => setForm((f) => ({ ...f, occupation: e.target.value }))}
                  placeholder="如 一级教师"
                  maxLength={20}
                  className="ff-field text-sm"
                />
              </div>
            </div>
          </section>

          {/* 所在地与家庭：没填的项在展示时统一是「保密」 */}
          <section className="rounded-xl border border-gray-100 bg-white p-3">
            <h3 className="mb-2 text-[12px] font-medium text-gray-700">所在地与家庭</h3>
            <div className="grid grid-cols-2 gap-3">
              <RegionField
                label="籍贯"
                value={form.hometown}
                regions={regions}
                onChange={(v) => setForm((f) => ({ ...f, hometown: v }))}
              />
              <RegionField
                label="现居地"
                value={form.residence}
                regions={regions}
                onChange={(v) => setForm((f) => ({ ...f, residence: v }))}
              />
              <div>
                <label className="mb-1 block text-[12px] text-gray-500">年收入（选填）</label>
                <input
                  value={form.income}
                  onChange={(e) => setForm((f) => ({ ...f, income: e.target.value }))}
                  placeholder="如 27+ 万"
                  maxLength={20}
                  className="ff-field text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-gray-500">房车（选填）</label>
                <input
                  value={form.houseCar}
                  onChange={(e) => setForm((f) => ({ ...f, houseCar: e.target.value }))}
                  placeholder="如 相城区有房，有车"
                  maxLength={60}
                  className="ff-field text-sm"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-[12px] text-gray-500">家庭情况（选填）</label>
                <input
                  value={form.family}
                  onChange={(e) => setForm((f) => ({ ...f, family: e.target.value }))}
                  placeholder="如 父母职工，家庭和睦"
                  maxLength={60}
                  className="ff-field text-sm"
                />
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-gray-100 bg-white p-3">
            <h3 className="mb-2 text-[12px] font-medium text-gray-700">自我介绍与择偶</h3>

            <label className="mb-1 block text-[12px] text-gray-500">
              自我描述 <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={form.intro}
              onChange={(e) => setForm((f) => ({ ...f, intro: e.target.value }))}
              placeholder="性格、爱好、生活状态，写清楚一点更容易被回应（5–300 字）"
              rows={4}
              maxLength={300}
              className="ff-field text-sm"
            />
            <p className="mt-0.5 text-right text-[11px] text-gray-400">{form.intro.length}/300</p>

            <label className="mb-1 mt-2 block text-[12px] text-gray-500">
              择偶标准 <span className="text-rose-500">*</span>
            </label>
            <textarea
              value={form.criteria}
              onChange={(e) => setForm((f) => ({ ...f, criteria: e.target.value }))}
              placeholder="如 大专以上，定居苏州或吴江，35–45 岁，160 以上"
              rows={3}
              maxLength={200}
              className="ff-field text-sm"
            />
            <p className="mt-0.5 text-right text-[11px] text-gray-400">{form.criteria.length}/200</p>
          </section>

          {/* 联系方式：可见性决定大厅/详情页怎么展示，空号码一律按保密处理 */}
          <section className="rounded-xl border border-gray-100 bg-white p-3">
            <h3 className="mb-2 text-[12px] font-medium text-gray-700">联系方式（选填）</h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                value={form.wechat}
                onChange={(e) => setForm((f) => ({ ...f, wechat: e.target.value }))}
                placeholder="微信号"
                maxLength={50}
                className="ff-field text-sm"
              />
              <input
                value={form.qq}
                onChange={(e) => setForm((f) => ({ ...f, qq: e.target.value }))}
                placeholder="QQ 号"
                maxLength={50}
                className="ff-field text-sm"
              />
              <input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="电话"
                maxLength={50}
                className="ff-field text-sm"
              />
              <input
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="邮箱"
                maxLength={50}
                className="ff-field text-sm"
              />
            </div>

            <div className="mt-3 flex items-center gap-1.5">
              <span className="text-[12px] text-gray-500">谁可以看到</span>
              <VisibilityHint text={VISIBILITY_HINT[form.contactVisibility]} />
            </div>
            <div className="ff-seg ff-seg--full mt-1.5">
              {VISIBILITY_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, contactVisibility: opt.value }))}
                  data-active={form.contactVisibility === opt.value}
                  className="ff-seg__item"
                >
                  {opt.value === 'public' ? (
                    <Eye className="mr-1 inline h-3 w-3" />
                  ) : opt.value === 'request' ? (
                    <Check className="mr-1 inline h-3 w-3" />
                  ) : (
                    <Lock className="mr-1 inline h-3 w-3" />
                  )}
                  {opt.label}
                </button>
              ))}
            </div>
          </section>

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
    </Modal>
  );

  return (
    <div
      data-variant={variant}
      className="ff-meet relative flex h-full min-h-0 flex-1 flex-col bg-gray-50"
    >
      {/* 夜景背景：两团呼吸的灯晕 + 远处林线，纯装饰，不接事件 */}
      <div className="ff-meet__sky" aria-hidden="true">
        <span className="ff-meet__glow ff-meet__glow--a" />
        <span className="ff-meet__glow ff-meet__glow--b" />
        <svg
          className="ff-meet__ridge"
          viewBox="0 0 1440 260"
          preserveAspectRatio="none"
          focusable="false"
        >
          <path d="M0 172 C120 146 208 138 318 156 C420 172 468 122 578 112 C688 102 718 148 828 152 C938 156 978 116 1088 110 C1198 104 1248 144 1358 148 C1392 149 1416 154 1440 158 L1440 260 L0 260 Z" />
          <path d="M0 212 C110 198 190 180 300 192 C410 204 450 170 560 172 C670 174 720 202 830 204 C940 206 990 176 1100 174 C1210 172 1260 198 1370 200 C1396 200 1420 202 1440 204 L1440 260 L0 260 Z" />
        </svg>
      </div>
      {header}
      {/* 大厅背景挂在根节点上（不随内容滚动），内容这一层抬起来压住它 */}
      <div className="relative z-10 min-h-0 flex-1 overflow-y-auto">{body}</div>
      {mineSheet}
      {requestsSheet}
      {detailSheet}
      {editSheet}
      {/* 顶部轻提示：宽度随文字走，2.6 秒后自动消失 */}
      {notice && (
        <div
          role="status"
          className={`fixed left-1/2 top-5 z-[70] -translate-x-1/2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm text-white shadow-lg ${
            notice.bad ? 'bg-rose-500' : 'bg-emerald-500'
          }`}
        >
          {notice.text}
        </div>
      )}
      {/* 举报弹窗放在弹窗层级的最外层：详情弹窗带 transform，嵌在里面 fixed 会失效 */}
      {detail && reportOpen && (
        <ReportDialog
          title="举报这份资料"
          subtitle="会送到管理员那里，对方看不到是谁报的"
          types={REPORT_TYPES}
          maxDetail={80}
          onSubmit={submitReport}
          onClose={() => setReportOpen(false)}
        />
      )}
    </div>
  );
}
