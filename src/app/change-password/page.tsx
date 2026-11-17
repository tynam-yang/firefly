'use client';

import { useState } from 'react';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';
import { validatePassword } from '@/lib/validate';

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;

    if (!currentPassword) {
      setError('请输入当前密码');
      return;
    }
    const passwordError = validatePassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirm) {
      setError('两次输入的新密码不一致');
      return;
    }

    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/auth/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword: password }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setDone(true);
      } else {
        setError(data.error ?? '修改失败，请稍后重试');
      }
    } catch {
      setError('网络异常，请检查网络后重试');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="auth-shell night-shell">
      <div className="absolute right-5 top-5 z-20">
        <ThemeToggle />
      </div>
      <div className="auth-frame reveal">
        {/* 左侧：品牌与说明 */}
        <div className="auth-aside">
          <div className="w-20 h-20 mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="萤火虫" width={80} height={80} className="w-full h-full" />
          </div>
          <h1 className="text-3xl text-mist font-medium">修改密码</h1>
          <div className="hairline w-16" />
          <p className="text-sm text-mist-2/85 leading-relaxed">
            需要验证当前密码，
            <br />
            新密码至少 6 位。
          </p>
          <p className="mt-auto text-[11px] tracking-[0.24em] text-ash/70 uppercase pt-10">
            Firefly · 限时提灯
          </p>
        </div>

        {/* 右侧：修改表单 */}
        <div className="auth-body">
          {/* 移动端标题 */}
          <div className="md:hidden text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={48} height={48} className="w-full h-full" />
            </div>
            <h1 className="text-xl text-mist font-medium">修改密码</h1>
            <p className="text-ash text-sm mt-1">需要验证当前密码</p>
          </div>

          {done ? (
            <div className="space-y-5">
              <div className="auth-ok">密码修改成功，下次登录请使用新密码。</div>
              <Link href="/chat" className="btn-flame">
                返回聊天
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div>
                <label className="auth-label">当前密码</label>
                <PasswordInput
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="请输入当前密码"
                />
              </div>
              <div>
                <label className="auth-label">新密码</label>
                <PasswordInput
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="至少 6 位"
                />
              </div>
              <div>
                <label className="auth-label">确认新密码</label>
                <PasswordInput
                  required
                  minLength={6}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  placeholder="再输入一次"
                />
              </div>

              {error && <div className="auth-error">{error}</div>}

              <button type="submit" disabled={loading} className="btn-flame">
                {loading ? '保存中…' : '确认修改'}
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-ash">
            忘记当前密码？
            <Link href="/forgot" className="auth-link font-medium ml-1">
              通过手机号找回
            </Link>
          </div>
          <div className="mt-3 text-center">
            <Link href="/chat" className="auth-muted-link">
              ← 返回聊天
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
