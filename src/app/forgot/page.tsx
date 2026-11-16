'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import { validatePhone, validatePassword } from '@/lib/validate';

export default function ForgotPage() {
  const [phone, setPhone] = useState('');
  const [realName, setRealName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  async function handleReset(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;

    const phoneError = validatePhone(phone);
    if (phoneError) {
      setError(phoneError);
      return;
    }
    if (!realName.trim()) {
      setError('请输入真实姓名');
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirm) {
      setError('两次输入的密码不一致');
      return;
    }

    setError('');
    submittingRef.current = true;
    setLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, realName, password }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setDone(true);
      } else {
        setError(data.error ?? '重置失败，请稍后重试');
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
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-3xl overflow-hidden grid md:grid-cols-2">
        {/* 左侧：品牌与说明 */}
        <div className="hidden md:flex flex-col items-center justify-center text-center p-10 bg-gradient-to-br from-amber-50 via-white to-orange-50 border-r border-amber-100">
          <div className="w-28 h-28 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="萤火虫" width={112} height={112} className="w-full h-full" />
          </div>
          <h1 className="text-2xl font-bold text-gray-900 mt-6">找回密码</h1>
          <p className="text-gray-500 text-sm mt-2 leading-relaxed">
            手机号与真实姓名匹配即可重置
          </p>
        </div>

        {/* 右侧：重置表单 */}
        <div className="p-6 sm:p-8">
          {/* 移动端标题 */}
          <div className="md:hidden text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 mb-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={56} height={56} className="w-full h-full" />
            </div>
            <h1 className="text-xl font-bold text-gray-900">找回密码</h1>
            <p className="text-gray-500 text-sm mt-1">手机号与真实姓名匹配即可重置</p>
          </div>

          {done ? (
            <div className="space-y-5">
              <div className="px-4 py-4 bg-emerald-50 text-emerald-700 rounded-xl text-sm leading-relaxed">
                密码重置成功，请使用新密码登录。
              </div>
              <Link
                href="/login"
                className="block w-full py-3 text-center bg-gradient-to-r from-amber-400 to-yellow-400 text-indigo-950 font-semibold rounded-xl hover:shadow-lg hover:shadow-amber-400/30 transition-all"
              >
                去登录
              </Link>
            </div>
          ) : (
            <form onSubmit={handleReset} noValidate className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">手机号</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition"
                  placeholder="注册时填写的手机号"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">真实姓名</label>
                <input
                  type="text"
                  required
                  value={realName}
                  onChange={(e) => setRealName(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:border-amber-400 focus:ring-2 focus:ring-amber-100 outline-none transition"
                  placeholder="注册时填写的真实姓名"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">新密码</label>
                <PasswordInput
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1.5">确认新密码</label>
                <PasswordInput
                  required
                  minLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="再输入一次"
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
                {loading ? '重置中…' : '重置密码'}
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-gray-500">
            想起密码了？
            <Link href="/login" className="text-amber-600 hover:text-amber-700 font-medium ml-1">
              去登录
            </Link>
          </div>
          <div className="mt-3 text-center">
            <Link href="/" className="text-sm text-gray-400 hover:text-gray-600">
              ← 返回首页
            </Link>
          </div>
        </div>
      </div>
      <div className="absolute bottom-5 left-0 right-0 text-center">
        <IcpFooter />
      </div>
    </div>
  );
}
