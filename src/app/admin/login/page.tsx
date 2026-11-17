'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';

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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-950 via-purple-950 to-indigo-900 p-4 sm:p-6">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 sm:p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="萤火虫" width={64} height={64} className="w-full h-full" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">萤火虫管理后台</h1>
          <p className="text-gray-500 text-sm mt-1">请输入管理员密码和验证码</p>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">管理员密码</label>
            <PasswordInput
              required
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">图形验证码</label>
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
                className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-gray-200 focus:border-amber-300 focus:ring-2 focus:ring-amber-100 outline-none text-sm tracking-widest uppercase"
              />
              <button
                type="button"
                onClick={loadCaptcha}
                title="看不清？换一张"
                className="shrink-0 h-[50px] w-[150px] rounded-xl border border-gray-200 bg-gray-50 overflow-hidden flex items-center justify-center hover:border-amber-300 transition-colors"
              >
                {captcha ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={captcha.image}
                    alt="验证码，点击换一张"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-gray-400">加载中…</span>
                )}
              </button>
            </div>
            <p className="text-xs text-gray-400 mt-1.5">看不清？点击图片换一张</p>
          </div>

          {error && (
            <div className="px-4 py-3 bg-red-50 text-red-600 rounded-xl text-sm">{error}</div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold rounded-xl hover:shadow-lg hover:shadow-amber-400/30 transition-all disabled:opacity-50"
          >
            {loading ? '登录中…' : '登录后台'}
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">
            ← 返回首页
          </Link>
        </div>
      </div>
    </div>
  );
}
