'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';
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
          <h1 className="text-3xl text-mist font-medium">找回密码</h1>
          <div className="hairline w-16" />
          <p className="text-sm text-mist-2/85 leading-relaxed">
            手机号与真实姓名匹配，
            <br />
            即可重新点亮你的灯。
          </p>
          <p className="mt-auto text-[11px] tracking-[0.24em] text-ash/70 uppercase pt-10">
            Firefly · 限时提灯
          </p>
        </div>

        {/* 右侧：重置表单 */}
        <div className="auth-body">
          {/* 移动端标题 */}
          <div className="md:hidden text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={48} height={48} className="w-full h-full" />
            </div>
            <h1 className="text-xl text-mist font-medium">找回密码</h1>
            <p className="text-ash text-sm mt-1">手机号与真实姓名匹配即可重置</p>
          </div>

          {done ? (
            <div className="space-y-5">
              <div className="auth-ok">密码重置成功，请使用新密码登录。</div>
              <Link href="/login" className="btn-flame">
                去登录
              </Link>
            </div>
          ) : (
            <form onSubmit={handleReset} noValidate className="space-y-4">
              <div>
                <label className="auth-label" htmlFor="forgot-phone">
                  手机号
                </label>
                <input
                  id="forgot-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="auth-input"
                  placeholder="注册时填写的手机号"
                />
              </div>
              <div>
                <label className="auth-label" htmlFor="forgot-realname">
                  真实姓名
                </label>
                <input
                  id="forgot-realname"
                  type="text"
                  required
                  value={realName}
                  onChange={(e) => setRealName(e.target.value)}
                  className="auth-input"
                  placeholder="注册时填写的真实姓名"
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
                {loading ? '重置中…' : '重置密码'}
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-sm text-ash">
            想起密码了？
            <Link href="/login" className="auth-link font-medium ml-1">
              去登录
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
