'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';
import { getClientInfo } from '@/lib/client-info';
import { validatePhone, validatePassword } from '@/lib/validate';

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  // 非上班时间（含周末与法定节假日）不开放登录，提前告知，避免填完表单才被拒
  const [closedHint, setClosedHint] = useState('');
  const submittingRef = useRef(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/work-status', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!alive || !data || data.isWorking) return;
        setClosedHint(
          `现在是非上班时间，${data.workStart}-${data.workEnd} 才能登录，先好好休息吧～`,
        );
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  // 登录后回到来源页；只接受站内路径，避免被拼成外站跳转
  function safeNextPath(): string {
    const next = new URLSearchParams(window.location.search).get('next');
    if (next && next.startsWith('/') && !next.startsWith('//')) return next;
    return '/chat';
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    const phoneError = validatePhone(phone);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }

    submittingRef.current = true;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, password, ...getClientInfo() }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        router.push(safeNextPath());
      } else {
        setError(data.error ?? '登录失败，请稍后重试');
      }
    } catch {
      setError('网络异常，请检查网络后重试');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell night-shell">
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>
      <div className="auth-frame auth-frame--single reveal">
        <div className="auth-body">
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-14 h-14 mb-4 firefly-glow rounded-2xl overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={56} height={56} className="w-full h-full" />
            </div>
            <h1 className="text-2xl text-mist font-medium">欢迎回来</h1>
            <p className="text-ash text-sm mt-2">登录你的萤火虫账号</p>
            <div className="hairline w-16 mx-auto mt-5" />
          </div>

          <form onSubmit={handleLogin} noValidate className="space-y-4">
            {closedHint && <div className="auth-error">{closedHint}</div>}
            <div>
              <label className="auth-label" htmlFor="login-phone">
                手机号
              </label>
              <input
                id="login-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="auth-input"
                placeholder="请输入手机号"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="auth-label mb-0" htmlFor="login-password">
                  密码
                </label>
                <Link href="/forgot" className="auth-link text-xs">
                  忘记密码？
                </Link>
              </div>
              <PasswordInput
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            {error && <div className="auth-error">{error}</div>}

            <button
              type="submit"
              disabled={loading || !!closedHint}
              title={closedHint || undefined}
              className="btn-flame"
            >
              {loading ? '登录中…' : '登 录'}
            </button>
          </form>

          <div className="mt-7 text-center text-sm text-ash">
            还没有账号？
            <Link href="/register" className="auth-link font-medium ml-1">
              注册一个
            </Link>
          </div>
          <div className="mt-3 text-center">
            <Link href="/" className="auth-muted-link">
              ← 返回首页
            </Link>
          </div>
        </div>
      </div>
      <div className="absolute bottom-5 left-0 right-0 text-center z-10">
        <IcpFooter />
      </div>
    </div>
  );
}
