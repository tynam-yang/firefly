'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, LogIn, UserPlus, Clock3, Shuffle, MoonStar } from 'lucide-react';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';

// 装饰萤火虫位置：固定公式生成，避免服务端与客户端随机值不一致导致水合报错
const FIREFLIES = Array.from({ length: 34 }).map((_, i) => ({
  left: `${(i * 37.3) % 100}%`,
  top: `${(i * 61.7) % 100}%`,
  delay: `${((i * 47) % 300) / 100}s`,
  size: 5 + ((i * 7) % 4),
  opacity: 0.28 + ((i * 13) % 50) / 100,
}));

const FEATURES = [
  {
    icon: Clock3,
    title: '仅上班可用',
    desc: '上班开聊，下班打烊',
  },
  {
    icon: Shuffle,
    title: '游客身份随机刷新',
    desc: '不必留名，也能说两句',
  },
  {
    icon: MoonStar,
    title: '下班后自动打烊',
    desc: '把夜晚还给生活',
  },
];

export default function HomePage() {
  const router = useRouter();
  const [entering, setEntering] = useState(false);
  // 已登录用户直接进入对话页，避免首页闪现
  const [checking, setChecking] = useState(true);
  // 上下班时间来自 /api/work-status（服务端读 WORK_* env），不再写死在文案里
  const [hours, setHours] = useState<{ start: string; end: string } | null>(null);
  // 「不关闭」模式下没有上下班时间，首页文案换成「随时可用」
  const [alwaysOpen, setAlwaysOpen] = useState(false);

  useEffect(() => {
    let active = true;
    // 鉴权与工时并行请求：两者都回来再撤掉首屏骨架，避免先闪出旧的 8:30-17:30
    Promise.all([
      fetch('/api/auth/me?peek=1')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
      fetch('/api/work-status')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null),
    ]).then(([u, ws]) => {
      if (!active) return;
      if (ws?.alwaysOpen) {
        setAlwaysOpen(true);
      } else if (ws?.workStart && ws?.workEnd) {
        setHours({ start: ws.workStart, end: ws.workEnd });
      }
      if (u && !u.isGuest) {
        router.replace('/chat');
        return;
      }
      setChecking(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  async function enterAsGuest() {
    if (entering) return;
    setEntering(true);
    try {
      // 已有登录态直接进入；没有则由接口创建游客身份
      await fetch('/api/auth/me');
      router.push('/chat');
    } catch {
      setEntering(false);
    }
  }

  if (checking) {
    return (
      <div className="night-shell min-h-screen flex flex-col items-center justify-center gap-5">
        <div className="w-14 h-14 rounded-2xl overflow-hidden firefly-glow">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="景天" width={56} height={56} className="w-full h-full" />
        </div>
        <p className="font-display text-ash text-sm tracking-[0.32em]">正在进入…</p>
      </div>
    );
  }

  // 去掉小时的前导零：08:00 → 8:00，贴合原有「8:30 开聊」的语感；
  // 拿不到工时（接口失败）时退回兜底文案，不显示错误时间
  const trimHour = (t: string) => t.replace(/^0(\d):/, '$1:');
  const features = FEATURES.map((f) => {
    if (f.title !== '仅上班可用') return f;
    if (alwaysOpen) return { ...f, title: '随时可用', desc: '全天开放，随时开聊' };
    if (hours === null) return f;
    return { ...f, desc: `${trimHour(hours.start)} 开聊，${trimHour(hours.end)} 打烊` };
  });

  return (
    <div className="night-shell min-h-screen relative overflow-hidden flex flex-col">
      {/* 装饰萤火虫 */}
      <div className="firefly-field absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
        {FIREFLIES.map((f, i) => (
          <span
            key={i}
            className="absolute rounded-full bg-flame firefly-glow"
            style={{
              left: f.left,
              top: f.top,
              width: f.size,
              height: f.size,
              animationDelay: f.delay,
              opacity: f.opacity,
            }}
          />
        ))}
      </div>

      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>

      <main className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-6 md:px-8 flex items-center">
        <div className="w-full grid lg:grid-cols-[1.15fr_0.85fr] gap-12 lg:gap-20 items-center py-16 md:py-20">
          {/* 左侧：品牌与入口 */}
          <section className="reveal">
            <div className="flex items-center gap-3 mb-7">
              <span className="w-1.5 h-1.5 rounded-full bg-moss shadow-[0_0_12px_rgba(127,227,161,0.8)]" />
              <span className="text-[11px] tracking-[0.34em] text-ash uppercase">Firefly · 景天</span>
            </div>

            <h1 className="font-display text-[3.4rem] leading-[1.05] md:text-7xl lg:text-[5.25rem] text-mist font-medium">
              景天
            </h1>

            <div className="hairline w-24 my-6 md:my-7" />

            <p className="font-display text-xl md:text-2xl text-flame-soft/90 tracking-wide">
              「偷一点空闲，聊几句闲话」
            </p>

            <p className="mt-5 text-sm md:text-base leading-relaxed text-mist-2/80 max-w-md">
              打工人专属的在线闲聊角。上班时偷空说两句，下班后自动歇业——
              不把工作带进夜里，也不把夜带进工作。
            </p>

            {/* 功能 */}
            <ul className="mt-9 space-y-3.5 max-w-md">
              {features.map((f) => (
                <li key={f.title} className="flex items-start gap-3.5">
                  <span className="mt-0.5 flex w-8 h-8 flex-shrink-0 items-center justify-center rounded-lg border border-hair bg-white/[0.03] text-flame">
                    <f.icon className="w-4 h-4" strokeWidth={1.6} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm text-mist">{f.title}</span>
                    <span className="block text-xs text-ash mt-0.5">{f.desc}</span>
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-10 flex flex-wrap items-center gap-3">
              <button
                onClick={enterAsGuest}
                disabled={entering}
                className="btn-flame w-auto px-6 py-3.5"
              >
                <Sparkles className="w-4 h-4" strokeWidth={1.8} />
                {entering ? '正在进入…' : '随便逛逛 · 游客进入'}
              </button>
              {/* 移动端：登录 / 注册整体换到下一行，两个按钮等宽 */}
              <div className="flex w-full items-center gap-3 sm:w-auto">
                <Link href="/login" className="btn-ghost flex-1 sm:flex-none">
                  <LogIn className="w-4 h-4" strokeWidth={1.7} />
                  登录
                </Link>
                <Link href="/register" className="btn-ghost flex-1 sm:flex-none">
                  <UserPlus className="w-4 h-4" strokeWidth={1.7} />
                  注册
                </Link>
              </div>
            </div>
          </section>

          {/* 右侧：提灯视觉 */}
          <section className="hidden lg:flex justify-center reveal reveal-delay-2">
            <div className="relative w-[22rem] aspect-[3/4]">
              <div className="absolute inset-0 rounded-[2rem] border border-hair bg-gradient-to-b from-white/[0.045] to-transparent" />
              <div className="absolute inset-x-8 top-10 bottom-10 rounded-[1.5rem] border border-flame/15" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
                <div className="relative">
                  <div className="absolute -inset-10 rounded-full bg-flame/10 blur-3xl" aria-hidden="true" />
                  <div className="relative w-32 h-32 rounded-3xl overflow-hidden firefly-glow">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/icon.svg"
                      alt="景天"
                      width={128}
                      height={128}
                      className="w-full h-full"
                    />
                  </div>
                </div>
                <div className="text-center px-8">
                  <p className="font-display text-lg text-mist tracking-[0.28em]">偷 得 空 闲</p>
                  <p className="mt-2 text-[11px] leading-relaxed text-ash tracking-[0.12em]">
                    闲时来坐坐 · 忙时各自去
                  </p>
                </div>
              </div>
              <span className="absolute -top-2 -right-2 w-2 h-2 rounded-full bg-moss/80 firefly-glow" aria-hidden="true" />
              <span
                className="absolute bottom-8 left-6 w-1.5 h-1.5 rounded-full bg-flame firefly-glow"
                style={{ animationDelay: '0.9s' }}
                aria-hidden="true"
              />
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 pb-6 px-6 flex flex-col sm:flex-row items-center justify-between gap-3 max-w-6xl mx-auto w-full">
        <span className="text-[11px] tracking-[0.2em] text-ash/70 uppercase">
          A little leisure, a few words
        </span>
        <IcpFooter />
      </footer>
    </div>
  );
}
