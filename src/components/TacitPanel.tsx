'use client';

// 默契测验面板：选分类 → 生成问卷 → 跳到答题页。
// 下方是「我的测验」：自己出的卷和参加过的卷都在这里，按分类配色区分。
// 答题与结果放在独立页面 /tacit/[token]，这样链接可以直接发给别人打开。

import { useEffect, useState } from 'react';
import { ChevronRight, Loader2, Plus, Puzzle } from 'lucide-react';
import GuestGate from './GuestGate';
import { TacitQuizBody } from './TacitQuizPage';
import PanelHallHeader from './PanelHallHeader';
import { TACIT_CATEGORIES, tacitCategoryMeta } from '@/lib/tacit-meta';
import { TACIT_TONE } from './tacit-theme';

type QuizItem = {
  token: string;
  category: string;
  createdAt: string;
  completedAt: string | null;
  creatorName: string;
  partnerName: string | null;
  role: 'creator' | 'partner';
  state: 'todo' | 'waiting' | 'done';
  score: number | null;
  total: number;
  percent: number | null;
};

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
}

export default function TacitPanel({ onClose }: { onClose?: () => void }) {
  const [category, setCategory] = useState<string>('friend');
  const [items, setItems] = useState<QuizItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  // 生成的问卷直接在面板里作答：跳出到独立页会把左侧菜单栏弄丢
  const [activeToken, setActiveToken] = useState<string>('');
  // 分类创建失败 / 列表读取失败都走这条提示；游客则整块换成登录引导
  const [error, setError] = useState('');
  const [guestBlocked, setGuestBlocked] = useState(false);
  // 后台可能关掉整数类或调整题量：以接口下发为准，面板不再写死
  const [disabled, setDisabled] = useState(false);
  const [enabledCats, setEnabledCats] = useState<string[]>(TACIT_CATEGORIES.map((c) => c.key));
  const [questionCount, setQuestionCount] = useState<number>(8);

  useEffect(() => {
    let alive = true;
    fetch('/api/tacit', { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) {
          setGuestBlocked(!!data?.guest);
          setDisabled(data?.reason === 'disabled');
          setError(data?.error ?? '读取测验失败，请稍后再试');
          return;
        }
        setItems(Array.isArray(data?.items) ? data.items : []);
        if (Array.isArray(data?.categories) && data.categories.length) {
          setEnabledCats(data.categories as string[]);
          setCategory((prev) =>
            (data.categories as string[]).includes(prev) ? prev : (data.categories as string[])[0],
          );
        }
        if (Number.isFinite(Number(data?.questionCount))) {
          setQuestionCount(Number(data.questionCount));
        }
      })
      .catch(() => {
        if (alive) setError('网络不太顺，稍后再试');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  async function createQuiz() {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const res = await fetch('/api/tacit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ category }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.quiz?.token) {
        setError(data?.error ?? '生成失败，请稍后再试');
        return;
      }
      setActiveToken(data.quiz.token as string);
    } catch {
      setError('网络不太顺，稍后再试');
    } finally {
      setCreating(false);
    }
  }

  const header = (
    <PanelHallHeader
      onBack={onClose}
      icon={Puzzle}
      tone="violet"
      title="默契测验"
      subtitle="出一套题，看看你们有多懂彼此"
      showTheme
    />
  );

  // 已有进行中的问卷：整个面板切成答题区，左侧菜单栏保持不动
  if (activeToken) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col bg-gray-50">
        <PanelHallHeader
          onBack={onClose}
          icon={Puzzle}
          tone="violet"
          title="默契测验"
          subtitle="答完把链接发给 TA，就能看到默契分"
          showTheme
        />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <TacitQuizBody token={activeToken} embedded onExit={() => setActiveToken('')} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-gray-50">
      {header}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-ash">
            <Loader2 className="h-4 w-4 animate-spin" />
            正在准备问卷…
          </div>
        ) : disabled ? (
          <div className="flex min-h-full flex-col">
            <GuestGate
              icon={Puzzle}
              title="默契测验暂时关闭了"
              description="已经答过的问卷和结果都还在，重新开启后可以继续查看。"
            />
          </div>
        ) : guestBlocked ? (
          // 外面这层撑满滚动区，提示块才会在上下正中，而不是贴在顶部
          <div className="flex min-h-full flex-col">
            <GuestGate
              icon={Puzzle}
              title="登录后才能玩默契测验"
              description="登录后即可创建问卷、分享链接，并把每一次结果留在「我的测验」里。"
              href="/login?next=/chat"
              actionLabel="登录"
            />
          </div>
        ) : (
          <div className="mx-auto w-full max-w-[760px] px-4 py-5 md:px-6">
            {error && (
              <div className="mb-4 rounded-xl border border-rose-100 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-600">
                {error}
              </div>
            )}

            {/* 新建：先选分类，分类决定题目与结果配色 */}
            <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
                  <Plus className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">生成一份测验</h3>
                  <p className="text-[11px] text-gray-400">
                    选好关系类型，每次抽 {questionCount} 道题
                  </p>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {TACIT_CATEGORIES.filter((meta) => enabledCats.includes(meta.key)).map((meta) => {
                  const tone = TACIT_TONE[meta.tone];
                  const active = category === meta.key;
                  return (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => setCategory(meta.key)}
                      aria-pressed={active}
                      className={`rounded-2xl border px-3 py-2.5 text-left transition active:scale-[0.98] ${
                        active
                          ? tone.active
                          : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <span className="text-lg leading-none">{meta.emoji}</span>
                      <span
                        className={`mt-1.5 block text-sm font-semibold ${
                          active ? tone.text : 'text-gray-900'
                        }`}
                      >
                        {meta.label}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] leading-relaxed text-gray-400">
                        {meta.desc}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-gray-100 pt-3">
                <p className="text-[11px] leading-relaxed text-gray-400">
                  你先按真实想法作答，把链接发给 TA；TA 答完立刻出默契分。
                </p>
                <button
                  type="button"
                  onClick={createQuiz}
                  disabled={creating}
                  className="ff-btn ff-btn--primary inline-flex items-center gap-1.5"
                >
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  生成问卷并开始答题
                </button>
              </div>
            </section>

            {/* 我的测验：出卷与参卷都在这里，靠左侧色条和徽章区分分类 */}
            <section className="mt-5">
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">我的测验</h3>
                <span className="text-[11px] text-gray-400">最近 30 份</span>
              </div>

              {items.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-gray-200 px-4 py-10 text-center">
                  <p className="text-sm text-gray-500">还没有测验</p>
                  <p className="mt-1 text-[11.5px] text-gray-400">
                    生成第一份问卷，邀请 TA 来答，看看你们的默契分
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((item) => {
                    const meta = tacitCategoryMeta(item.category);
                    const tone = TACIT_TONE[meta.tone];
                    const status =
                      item.state === 'done'
                        ? { text: `${item.score ?? 0}/${item.total} 题 · ${item.percent ?? 0}%`, className: tone.text }
                        : item.state === 'waiting'
                          ? { text: '等对方作答', className: 'text-gray-400' }
                          : { text: '继续答题', className: 'text-amber-600' };
                    return (
                      <button
                        key={item.token}
                        type="button"
                        onClick={() => setActiveToken(item.token)}
                        className={`flex w-full items-center gap-3 rounded-2xl border border-l-[3px] border-gray-200 bg-white px-3.5 py-3 text-left transition hover:bg-gray-50 ${tone.edge}`}
                      >
                        <span
                          className={`flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl border text-base ${tone.chip}`}
                        >
                          {meta.emoji}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-gray-900">
                              {meta.label}默契测验
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-[11px] text-gray-400">
                            {item.role === 'creator'
                              ? `我出的卷 · ${item.partnerName ? `${item.partnerName} 已参加` : '待对方加入'}`
                              : `由 ${item.creatorName} 发起`}
                            {' · '}
                            {shortDate(item.createdAt)}
                          </p>
                        </div>
                        <span className={`flex-shrink-0 text-xs font-semibold tabular-nums ${status.className}`}>
                          {status.text}
                        </span>
                        <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            <p className="mt-4 px-1 text-[11px] leading-relaxed text-gray-400">
              测验结果只对参与的两个人可见；每题答案会逐条对比，方便你们看看哪里最有默契。
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
