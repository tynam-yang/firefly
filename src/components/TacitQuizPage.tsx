'use client';

// 默契测验答题页：/tacit/[token] 的唯一内容。
// 四种状态：填写 → 等待对方 → 出结果；第三人打开已出结果的卷会被接口挡掉。
// 出卷人与参加人看到的是同一个页面，区别只在文案和「等对方」这一步。

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Loader2,
  PartyPopper,
  Puzzle,
  RefreshCw,
  Share2,
  X,
} from 'lucide-react';
import GuestGate from './GuestGate';
import ThemeToggle from './ThemeToggle';
import { tacitCategoryMeta } from '@/lib/tacit-meta';
import { TACIT_TONE } from './tacit-theme';

type Question = { id: string; text: string; options: string[] };

type ResultPayload = {
  score: number;
  total: number;
  percent: number;
  rows: { text: string; aText: string; bText: string; match: boolean }[];
  creatorName: string;
  partnerName: string;
  category: string;
  verdict: { band: string; title: string; text: string };
};

type QuizPayload = {
  token: string;
  category: string;
  createdAt: string;
  completedAt: string | null;
  creatorName: string;
  partnerName: string | null;
  role: 'creator' | 'partner' | 'new';
  questions: Question[];
  myAnswers: number[];
  creatorDone: boolean;
  partnerDone: boolean;
  completed: boolean;
  result: ResultPayload | null;
};

type Stage = 'loading' | 'error' | 'intro' | 'answering' | 'waiting' | 'result';

export default function TacitQuizPage({ token }: { token: string }) {
  return <TacitQuizBody token={token} />;
}

/**
 * 答题主体：独立页与聊天页内嵌两种壳子共用一份逻辑。
 * embedded 时不带自己的顶栏与大背景，交给聊天页的面板头部，左侧菜单栏因此不会消失。
 */
export function TacitQuizBody({
  token,
  embedded = false,
  onExit,
}: {
  token: string;
  embedded?: boolean;
  onExit?: () => void;
}) {
  const [stage, setStage] = useState<Stage>('loading');
  const [quiz, setQuiz] = useState<QuizPayload | null>(null);
  const [error, setError] = useState<{ message: string; guest: boolean }>({
    message: '',
    guest: false,
  });
  const [answers, setAnswers] = useState<number[]>([]);
  const [index, setIndex] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [copied, setCopied] = useState(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flash = (text: string) => {
    setNotice(text);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(''), 2600);
  };

  useEffect(
    () => () => {
      if (noticeTimer.current) clearTimeout(noticeTimer.current);
      if (copiedTimer.current) clearTimeout(copiedTimer.current);
    },
    [],
  );

  const applyQuiz = useCallback((next: QuizPayload) => {
    setQuiz(next);
    if (next.completed) {
      setStage('result');
    } else if (next.role === 'creator') {
      if (next.creatorDone) {
        setStage('waiting');
      } else {
        // 出卷人还没交卷：直接进入填写，沿用已有答案（正常为空）
        setAnswers(
          next.myAnswers.length === next.questions.length
            ? next.myAnswers
            : Array.from({ length: next.questions.length }, () => -1),
        );
        setIndex(0);
        setStage('answering');
      }
    } else if (next.role === 'partner') {
      // 被邀请的一方：还没交卷就直接进答题，交过卷才等对方
      if (next.partnerDone) {
        setStage('waiting');
      } else {
        setAnswers(
          next.myAnswers.length === next.questions.length
            ? next.myAnswers
            : Array.from({ length: next.questions.length }, () => -1),
        );
        setIndex(0);
        setStage('answering');
      }
    } else {
      setStage('intro');
    }
  }, []);

  const load = useCallback(
    async (silent = false) => {
      try {
        const res = await fetch(`/api/tacit/${token}`, { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          if (silent) return;
          setError({ message: data?.error ?? '链接打不开，请稍后再试', guest: !!data?.guest });
          setStage('error');
          return;
        }
        applyQuiz(data.quiz as QuizPayload);
      } catch {
        if (!silent) {
          setError({ message: '网络不太顺，请稍后再试', guest: false });
          setStage('error');
        }
      }
    },
    [token, applyQuiz],
  );

  useEffect(() => {
    // 首次读取也走 then 回调，避免在 effect 体内同步 setState
    let alive = true;
    fetch(`/api/tacit/${token}`, { cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (!alive) return;
        if (!res.ok) {
          setError({ message: data?.error ?? '链接打不开，请稍后再试', guest: !!data?.guest });
          setStage('error');
          return;
        }
        applyQuiz(data.quiz as QuizPayload);
      })
      .catch(() => {
        if (!alive) return;
        setError({ message: '网络不太顺，请稍后再试', guest: false });
        setStage('error');
      });
    return () => {
      alive = false;
    };
  }, [token, applyQuiz]);

  // 等待对方时每 8 秒静默刷新一次：对方答完，这边不刷新也能出结果
  useEffect(() => {
    if (stage !== 'waiting') return;
    const timer = setInterval(() => void load(true), 8000);
    return () => clearInterval(timer);
  }, [stage, load]);

  const link =
    typeof window === 'undefined' ? `/tacit/${token}` : `${window.location.origin}/tacit/${token}`;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      // 老浏览器 / 非安全上下文：退回到临时文本框
      const area = document.createElement('textarea');
      area.value = link;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      try {
        document.execCommand('copy');
      } catch {
        flash('复制失败，请手动复制链接');
        return;
      } finally {
        document.body.removeChild(area);
      }
    }
    setCopied(true);
    if (copiedTimer.current) clearTimeout(copiedTimer.current);
    copiedTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  async function submit() {
    if (!quiz || submitting) return;
    const firstMissing = answers.findIndex((a) => a < 0);
    if (firstMissing >= 0) {
      setIndex(firstMissing);
      flash(`第 ${firstMissing + 1} 题还没选`);
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/tacit/${token}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answers }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.quiz) {
        flash(data?.error ?? '提交失败，请稍后再试');
        return;
      }
      applyQuiz(data.quiz as QuizPayload);
    } catch {
      flash('网络不太顺，请稍后再试');
    } finally {
      setSubmitting(false);
    }
  }

  const meta = tacitCategoryMeta(quiz?.category ?? 'friend');
  const tone = TACIT_TONE[meta.tone];
  const question = quiz?.questions[index];
  const answeredCount = answers.filter((a) => a >= 0).length;

  return (
    <div
      className={
        embedded
          ? 'night-ui ff-quiz text-mist'
          : 'night-ui night-shell ff-quiz min-h-dvh text-mist'
      }
    >
      {!embedded && (
      <header className="ff-quiz__top sticky top-0 z-30 border-b border-[var(--hair)] bg-[var(--night-900)]/85 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-3 px-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="" width={26} height={26} />
          <span className="text-sm font-semibold">景天 · 默契测验</span>
          <div className="ml-auto flex items-center gap-2">
            <Link
              href="/chat"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-[var(--ash)] transition hover:text-[var(--mist)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              回聊天
            </Link>
            <ThemeToggle />
          </div>
        </div>
      </header>
      )}

      <main
        className={
          embedded
            ? 'mx-auto w-full max-w-2xl px-4 py-4 md:py-5'
            : 'mx-auto w-full max-w-2xl px-4 pb-20 pt-6 md:pt-10'
        }
      >
        {/* 内嵌在聊天页时，答题 / 等待 / 结果任何一步都要能回大厅：
            否则生成问卷之后整个人就卡在这套题里，找不到出口。 */}
        {embedded && onExit && stage !== 'loading' && (
          <button
            type="button"
            onClick={onExit}
            className="mb-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs text-ash transition hover:text-mist"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            返回默契测验大厅
          </button>
        )}
        {stage === 'loading' && (
          <div className="flex flex-col items-center justify-center gap-3 py-24 text-sm text-ash">
            <Loader2 className="h-5 w-5 animate-spin" />
            正在打开测验…
          </div>
        )}

        {stage === 'error' &&
          (error.guest ? (
            <GuestGate
              icon={Puzzle}
              title="登录后参加这场默契测验"
              description="这份问卷由对方生成，登录或注册后即可开始作答。"
              href={`/login?next=${encodeURIComponent(`/tacit/${token}`)}`}
              actionLabel="登录"
            />
          ) : (
            <div className="flex flex-col items-center py-20 text-center">
              <Puzzle className="h-9 w-9 text-[var(--ash)]" strokeWidth={1.6} />
              <p className="mt-4 text-sm text-mist">{error.message || '链接打不开'}</p>
              <div className="mt-6 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStage('loading');
                    void load();
                  }}
                  className="ff-btn ff-btn--quiet inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  重新加载
                </button>
                {onExit ? (
                  <button type="button" onClick={onExit} className="ff-btn ff-btn--primary">
                    返回
                  </button>
                ) : (
                  <Link href="/chat" className="ff-btn ff-btn--primary">
                    回到聊天
                  </Link>
                )}
              </div>
            </div>
          ))}

        {stage === 'intro' && quiz && (
          <div className="space-y-4">
            <CategoryHero quiz={quiz} meta={meta} />
            <section className="rounded-3xl border border-gray-200 bg-white p-6 shadow-sm">
              <h2 className="text-lg font-bold text-gray-900">TA 邀请你测一测默契</h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                {quiz.creatorName} 已经按自己的想法答完了 {quiz.questions.length} 道题。
                你也按自己的真实想法作答，答案一致的题目越多，默契分越高。
              </p>
              <ul className="mt-4 space-y-1.5 text-xs text-gray-400">
                <li>· 一共 {quiz.questions.length} 道选择题，两三分钟就能答完</li>
                <li>· 你提交之后立刻出结果，答案会逐题对比</li>
                <li>· 结果只对你们两个人可见</li>
              </ul>
              <button
                type="button"
                onClick={() => {
                  setAnswers(Array.from({ length: quiz.questions.length }, () => -1));
                  setIndex(0);
                  setStage('answering');
                }}
                className="ff-btn ff-btn--primary ff-btn--cta mt-5 w-full"
              >
                开始答题
              </button>
            </section>
          </div>
        )}

        {stage === 'answering' && quiz && question && (
          <div className="space-y-4">
            <CategoryHero quiz={quiz} meta={meta} />

            <section className="ff-quiz-card rounded-3xl border border-gray-200 bg-white p-5 shadow-sm md:p-6">
              <div className="flex items-center justify-between text-[11.5px] text-gray-400">
                <span>
                  第 {index + 1} / {quiz.questions.length} 题
                </span>
                <span>
                  {quiz.role === 'creator' ? '按你最真实的想法选' : '按你自己的真实想法选'}
                </span>
              </div>
              {/* 进度做成一段一段：答过一段就点亮一段，比一根长条更像在走格子 */}
              <div className="mt-2.5 flex items-center gap-1">
                {quiz.questions.map((q, i) => (
                  <span
                    key={q.id}
                    className={`h-1.5 flex-1 rounded-full transition-colors ${
                      answers[i] >= 0
                        ? 'bg-violet-400'
                        : i === index
                          ? 'bg-violet-400/40'
                          : 'bg-gray-200'
                    }`}
                  />
                ))}
              </div>

              <h2 className="mt-5 text-lg font-semibold leading-relaxed text-gray-900 md:text-xl">
                {question.text}
              </h2>
              {/* 一道虚线加一个点：两个人各答一遍，答案在中间碰头 */}
              <div className="ff-quiz-pair" aria-hidden="true">
                <span />
              </div>

              <div className="mt-4 space-y-2">
                {question.options.map((option, i) => {
                  const active = answers[index] === i;
                  return (
                    <button
                      key={option}
                      type="button"
                      onClick={() => {
                        setAnswers((prev) => {
                          const next = [...prev];
                          next[index] = i;
                          return next;
                        });
                        // 选完自动进入下一题，最后一题停住等提交
                        if (index < quiz.questions.length - 1) {
                          setTimeout(() => setIndex((v) => Math.min(v + 1, quiz.questions.length - 1)), 140);
                        }
                      }}
                      className={`flex w-full items-center gap-3 rounded-2xl border px-4 py-3 text-left text-sm transition active:scale-[0.995] ${
                        active
                          ? `${tone.active} ${tone.text} font-medium`
                          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50'
                      }`}
                    >
                      <span
                        className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border text-[11px] ${
                          active ? 'border-current' : 'border-gray-200 text-gray-400'
                        }`}
                      >
                        {String.fromCharCode(65 + i)}
                      </span>
                      {option}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => setIndex((v) => Math.max(0, v - 1))}
                  className="ff-btn ff-btn--quiet disabled:opacity-40"
                >
                  上一题
                </button>
                {index < quiz.questions.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setIndex((v) => Math.min(v + 1, quiz.questions.length - 1))}
                    className="ff-btn ff-btn--primary"
                  >
                    下一题
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    disabled={submitting || answeredCount < quiz.questions.length}
                    className="ff-btn ff-btn--primary inline-flex items-center gap-1.5"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" />
                    )}
                    提交答案
                  </button>
                )}
              </div>
            </section>
          </div>
        )}

        {stage === 'waiting' && quiz && (
          <div className="space-y-4">
            <CategoryHero quiz={quiz} meta={meta} />
            <section className="ff-quiz-card rounded-3xl border border-gray-200 bg-white p-6 text-center shadow-sm">
              <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${tone.soft} border`}>
                <Loader2 className={`h-6 w-6 animate-spin ${tone.text}`} />
              </div>
              <h2 className="mt-4 text-lg font-bold text-gray-900">你已经交卷啦</h2>
              <p className="mt-2 text-sm leading-relaxed text-gray-500">
                把这个链接发给 TA。TA 答完之后，你们就能看到默契分和逐题对比。
              </p>

              <div className="mt-4 flex items-center gap-2 rounded-2xl border border-gray-200 bg-gray-50 p-2">
                <input
                  readOnly
                  value={link}
                  onFocus={(e) => e.currentTarget.select()}
                  className="min-w-0 flex-1 bg-transparent px-2 py-1 text-xs text-gray-600 outline-none"
                  aria-label="测验链接"
                />
                <button
                  type="button"
                  onClick={copyLink}
                  className="ff-btn ff-btn--primary flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? '已复制' : '复制链接'}
                </button>
              </div>

              <p className="mt-4 text-[11px] text-gray-400">
                页面会自动刷新；对方答完，这里会直接出现结果。
              </p>
            </section>
          </div>
        )}

        {stage === 'result' && quiz?.result && (
          <div className="space-y-4">
            <section
              className={`ff-quiz-card overflow-hidden rounded-3xl bg-gradient-to-br ${tone.grad} p-5 text-white shadow-lg md:p-6`}
            >
              {/* 压一层夜色：类别色别整块糊在脸上，和底下的夜空接得上 */}
              <span aria-hidden className="ff-quiz-result__veil" />
              <div className="flex items-center gap-2 text-xs text-white/80">
                <Puzzle className="h-4 w-4" />
                {meta.label}默契测验 · {meta.emoji}
              </div>
              <div className="mt-4 flex flex-col items-start gap-5 sm:flex-row sm:items-center">
                {/* 一圈进度环：黄的那段就是「答到一块儿」的比例 */}
                <div
                  className="ff-quiz-ring"
                  style={{ '--pct': quiz.result.percent } as React.CSSProperties}
                >
                  <span>
                    <span className="ff-quiz-ring__value">{quiz.result.percent}</span>
                    <span className="ff-quiz-ring__unit">%</span>
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="text-base font-semibold">{quiz.result.verdict.title}</p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-white/85">
                    {quiz.result.verdict.text}
                  </p>
                  <p className="mt-3 text-[11.5px] text-white/75">
                    {quiz.result.total} 题中一致 {quiz.result.score} 题 ·{' '}
                    {quiz.result.creatorName} × {quiz.result.partnerName}
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-3xl border border-gray-200 bg-white p-4 shadow-sm md:p-5">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-gray-900">逐题对比</h3>
                <span className="text-[11px] text-gray-400">一致的题目会标出来</span>
              </div>
              <div className="mt-3 space-y-2">
                {quiz.result.rows.map((row, i) => (
                  <div
                    key={`${i}-${row.text}`}
                    className={`rounded-2xl border px-3.5 py-3 ${
                      row.match ? tone.soft : 'border-gray-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <span
                        className={`mt-0.5 flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[10px] ${
                          row.match ? `${tone.bar} text-white` : 'bg-gray-100 text-gray-400'
                        }`}
                      >
                        {row.match ? <Check className="h-3 w-3" /> : i + 1}
                      </span>
                      <p className="text-[13px] font-medium leading-relaxed text-gray-800">
                        {row.text}
                      </p>
                      {!row.match && (
                        <span className="ml-auto flex flex-shrink-0 items-center gap-1 text-[10.5px] text-gray-400">
                          <X className="h-3 w-3" />
                          不同
                        </span>
                      )}
                    </div>
                    <div className="mt-2 grid grid-cols-2 gap-2 pl-7">
                      <div className="rounded-xl bg-gray-50 px-2.5 py-1.5">
                        <div className="text-[10px] text-gray-400">{quiz.result.creatorName}</div>
                        <div className="mt-0.5 text-xs font-medium text-gray-700">{row.aText}</div>
                      </div>
                      <div className="rounded-xl bg-gray-50 px-2.5 py-1.5">
                        <div className="text-[10px] text-gray-400">{quiz.result.partnerName}</div>
                        <div className="mt-0.5 text-xs font-medium text-gray-700">{row.bText}</div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={copyLink}
                className="ff-btn ff-btn--quiet inline-flex items-center gap-1.5"
              >
                {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                {copied ? '链接已复制' : '复制测验链接'}
              </button>
              {onExit ? (
                <button
                  type="button"
                  onClick={onExit}
                  className="ff-btn ff-btn--primary inline-flex items-center gap-1.5"
                >
                  <PartyPopper className="h-4 w-4" />
                  返回
                </button>
              ) : (
                <Link href="/chat" className="ff-btn ff-btn--primary inline-flex items-center gap-1.5">
                  <PartyPopper className="h-4 w-4" />
                  回到聊天
                </Link>
              )}
            </div>
          </div>
        )}
      </main>

      {notice && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[var(--panel-2)] px-4 py-2 text-xs text-mist shadow-lg ring-1 ring-[var(--hair-strong)]">
          {notice}
        </div>
      )}
    </div>
  );
}

function CategoryHero({
  quiz,
  meta,
}: {
  quiz: QuizPayload;
  meta: ReturnType<typeof tacitCategoryMeta>;
}) {
  return (
    <section className="ff-quiz-hero">
      <span className="ff-quiz-hero__emoji" aria-hidden="true">
        {meta.emoji}
      </span>
      <div className="min-w-0">
        <p className="ff-quiz-hero__kicker">TACIT · {meta.label}</p>
        <h1 className="mt-0.5 truncate text-sm font-bold text-mist">{meta.label}默契测验</h1>
        <p className="mt-0.5 truncate text-[11px] text-ash">
          {quiz.role === 'creator'
            ? `我出的卷${quiz.partnerName ? ` · ${quiz.partnerName} 已参加` : ''}`
            : `由 ${quiz.creatorName} 发起`}
        </p>
      </div>
      <span className="ff-quiz-hero__count">{quiz.questions.length} 题</span>
    </section>
  );
}
