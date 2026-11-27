'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';

export default function AdminLoginPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [captcha, setCaptcha] = useState<{ id: string; image: string } | null>(null);
  const [captchaCode, setCaptchaCode] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  // 拉取一张新的图形验证码（每次登录失败后也要换，防止重复使用）
  async function loadCaptcha() {
    try {
      const res = await fetch('/api/admin/captcha', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (data?.id && data?.image) {
        setCaptcha({ id: data.id, image: data.image });
        setCaptchaCode('');
      }
    } catch {
      // 网络异常时保留上一张，用户可点击图片重试
    }
  }

  useEffect(() => {
    loadCaptcha();
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    if (!captcha) {
      setError('验证码加载失败，请点击图片刷新后重试');
      return;
    }
    if (captchaCode.trim().length !== 5) {
      setError('请输入 5 位验证码');
      return;
    }
    submittingRef.current = true;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password,
          captchaId: captcha.id,
          captchaCode: captchaCode.trim(),
        }),
      });

      if (res.ok) {
        router.push('/admin');
      } else {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? '登录失败');
        // 验证码一次性使用，失败后立即换一张
        await loadCaptcha();
      }
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell night-shell flex-col">
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>
      <div className="auth-frame auth-frame--single my-auto reveal">
        <div className="auth-body">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 mb-4 firefly-glow rounded-2xl overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="景天" width={56} height={56} className="w-full h-full" />
            </div>
            <h1 className="text-2xl text-mist font-medium">景天管理后台</h1>
            <div className="hairline w-16 mx-auto mt-5" />
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="auth-label">管理员密码</label>
              <PasswordInput
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            <div>
              <label className="auth-label">图形验证码</label>
              <div className="flex items-center gap-2">
                <input
                  required
                  value={captchaCode}
                  onChange={(e) =>
                    setCaptchaCode(e.target.value.replace(/\s/g, '').toUpperCase().slice(0, 5))
                  }
                  maxLength={5}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="5 位字符"
                  className="auth-input flex-1 min-w-0 tracking-widest uppercase"
                />
                <button
                  type="button"
                  onClick={loadCaptcha}
                  title="看不清？换一张"
                  className="shrink-0 h-[50px] w-[150px] rounded-xl border border-hair-strong bg-white/[0.03] overflow-hidden flex items-center justify-center hover:border-flame/50 transition-colors cursor-pointer"
                >
                  {captcha ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={captcha.image}
                      alt="验证码，点击换一张"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-ash">加载中…</span>
                  )}
                </button>
              </div>
              <p className="text-xs text-ash/80 mt-1.5">看不清？点击图片换一张</p>
            </div>

            {error && <div className="auth-error">{error}</div>}

            <button type="submit" disabled={loading} className="btn-flame">
              {loading ? '登录中…' : '登录后台'}
            </button>
          </form>

          <div className="mt-6 text-center">
            <Link href="/" className="auth-muted-link">
              ← 返回首页
            </Link>
          </div>
        </div>
      </div>
      <div className="relative z-10 pb-1 pt-4 text-center">
        <IcpFooter />
      </div>
    </div>
  );
}
