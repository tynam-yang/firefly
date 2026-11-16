'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Sparkles, LogIn, UserPlus } from 'lucide-react';
import IcpFooter from '@/components/IcpFooter';

// 装饰萤火虫位置：固定公式生成，避免服务端与客户端随机值不一致导致水合报错
const FIREFLIES = Array.from({ length: 30 }).map((_, i) => ({
  left: `${(i * 37.3) % 100}%`,
  top: `${(i * 61.7) % 100}%`,
  delay: `${((i * 47) % 300) / 100}s`,
  opacity: 0.35 + ((i * 13) % 45) / 100,
}));

export default function HomePage() {
  const router = useRouter();
  const [entering, setEntering] = useState(false);
  // 已登录用户直接进入对话页，避免首页闪现
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/me?peek=1')
      .then((res) => (res.ok ? res.json() : null))
      .then((u) => {
        if (!active) return;
        if (u && !u.isGuest) {
          router.replace('/chat');
          return;
        }
        setChecking(false);
      })
      .catch(() => {
        if (active) setChecking(false);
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
      <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950 via-purple-950 to-indigo-900">
        <div className="w-16 h-16 rounded-2xl overflow-hidden firefly-glow">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon.svg" alt="萤火虫" width={64} height={64} className="w-full h-full" />
        </div>
        <p className="mt-4 text-amber-300 text-sm tracking-[0.2em]">正在点亮萤火…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-950 via-purple-950 to-indigo-900 relative overflow-hidden">
      {/* 装饰萤火虫 */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {FIREFLIES.map((f, i) => (
          <div
            key={i}
            className="absolute w-2 h-2 rounded-full bg-yellow-300 firefly-glow"
            style={{
              left: f.left,
              top: f.top,
              animationDelay: f.delay,
              opacity: f.opacity,
            }}
          />
        ))}
      </div>

      <div className="relative z-10 text-center px-5 py-10">
        {/* Logo */}
        <div className="mb-6 md:mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 md:w-24 md:h-24 rounded-3xl shadow-2xl firefly-glow mb-4 md:mb-6 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="萤火虫" width={96} height={96} className="w-full h-full" />
          </div>
          <h1 className="text-4xl md:text-5xl font-bold text-white mb-3 tracking-wide">
            萤火虫
          </h1>
          <p className="text-amber-300 text-sm md:text-base tracking-[0.3em] font-light">
            打工人专属在线聊天
          </p>
        </div>

        {/* Slogan */}
        <p className="text-lg md:text-xl text-indigo-200 mb-8 md:mb-12 font-light italic">
          「限时提灯，入夜归林」
        </p>

        {/* 功能介绍 */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4 max-w-xs sm:max-w-lg mx-auto mb-8 md:mb-10">
          {[
            { emoji: '🕯️', label: '仅上班可用' },
            { emoji: '🎲', label: '游客身份随机刷新' },
            { emoji: '🔒', label: '下班后自动归林' },
          ].map((f) => (
            <div
              key={f.label}
              className="bg-white/5 backdrop-blur-sm rounded-xl px-4 py-3 sm:p-4 border border-white/10 flex sm:block items-center gap-3 sm:gap-0"
            >
              <div className="text-xl sm:text-2xl sm:mb-2">{f.emoji}</div>
              <div className="text-indigo-200 text-sm">{f.label}</div>
            </div>
          ))}
        </div>

        {/* 按钮 */}
        <div className="flex items-center justify-center gap-4">
          <button
            onClick={enterAsGuest}
            disabled={entering}
            className="px-6 md:px-8 py-3 bg-gradient-to-r from-yellow-300 to-amber-400 text-indigo-950 font-semibold rounded-full hover:shadow-lg hover:shadow-amber-400/30 transition-all hover:-translate-y-0.5 flex items-center gap-2 disabled:opacity-60 disabled:hover:translate-y-0"
          >
            <Sparkles className="w-5 h-5" />
            {entering ? '正在点亮萤火…' : '点亮萤火 · 游客进入'}
          </button>
        </div>

        <div className="mt-6 flex items-center justify-center gap-4 text-indigo-300 text-sm">
          <Link href="/login" className="hover:text-white transition flex items-center gap-1">
            <LogIn className="w-4 h-4" /> 已有账号登录
          </Link>
          <span className="text-indigo-500">·</span>
          <Link href="/register" className="hover:text-white transition flex items-center gap-1">
            <UserPlus className="w-4 h-4" /> 注册新账号
          </Link>
        </div>
      </div>

      <div className="absolute bottom-5 left-0 right-0 text-center">
        <IcpFooter />
      </div>
    </div>
  );
}
