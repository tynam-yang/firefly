'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import { getClientInfo } from '@/lib/client-info';
import { validatePhone, validatePassword } from '@/lib/validate';

export default function LoginPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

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
        router.push('/chat');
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
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-indigo-950 via-purple-950 to-indigo-900 p-4 sm:p-6 relative">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md p-6 sm:p-8">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 mb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="萤火虫" width={64} height={64} className="w-full h-full" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900">欢迎回来</h1>
          <p className="text-gray-500 text-sm mt-1">登录你的萤火虫账号</p>
        </div>

        <form onSubmit={handleLogin} noValidate className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">手机号</label>
            <input
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition"
              placeholder="请输入手机号"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-sm font-medium text-gray-700">密码</label>
              <Link href="/forgot" className="text-xs text-amber-600 hover:text-amber-700">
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

          {error && (
            <div className="px-4 py-3 bg-red-50 text-red-600 rounded-xl text-sm">{error}</div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold rounded-xl hover:shadow-lg hover:shadow-amber-400/30 transition-all disabled:opacity-50"
          >
            {loading ? '登录中…' : '登 录'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm text-gray-500">
          还没有账号？
          <Link href="/register" className="text-amber-600 hover:text-amber-700 font-medium ml-1">
            注册一个
          </Link>
        </div>
        <div className="mt-3 text-center">
          <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">
            ← 返回首页
          </Link>
        </div>
      </div>
      <div className="absolute bottom-5 left-0 right-0 text-center">
        <IcpFooter />
      </div>
    </div>
  );
}
