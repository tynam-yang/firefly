'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';
import { generateRandomName } from '@/lib/guest';
import { getClientInfo } from '@/lib/client-info';
import { validatePhone, validatePassword } from '@/lib/validate';

export default function RegisterPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [realName, setRealName] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);

  // 随机昵称放到挂载后生成，避免预渲染阶段读取 Math.random() 导致构建报错
  useEffect(() => {
    setName(generateRandomName());
  }, []);

  async function handleRegister(e: React.FormEvent) {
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

    submittingRef.current = true;
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, realName, password, name, ...getClientInfo() }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        router.push('/chat');
      } else {
        setError(data.error ?? '注册失败，请稍后重试');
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
          <h1 className="text-3xl text-mist font-medium">创建账号</h1>
          <div className="hairline w-16" />
          <p className="text-sm text-mist-2/85 leading-relaxed">
            注册后你的身份将被保存，
            <br />
            手机号 + 真实姓名即可找回密码。
          </p>
          <p className="mt-auto text-[11px] tracking-[0.24em] text-ash/70 uppercase pt-10">
            Firefly · 限时提灯
          </p>
        </div>

        {/* 右侧：注册表单 */}
        <div className="auth-body">
          {/* 移动端标题 */}
          <div className="md:hidden text-center mb-6">
            <div className="inline-flex items-center justify-center w-12 h-12 mb-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/icon.svg" alt="萤火虫" width={48} height={48} className="w-full h-full" />
            </div>
            <h1 className="text-xl text-mist font-medium">创建账号</h1>
            <p className="text-ash text-sm mt-1">注册后你的身份将被保存</p>
          </div>

          <form onSubmit={handleRegister} noValidate className="space-y-4">
            <div>
              <label className="auth-label" htmlFor="reg-phone">
                手机号
              </label>
              <input
                id="reg-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="auth-input"
                placeholder="请输入手机号"
              />
            </div>
            <div>
              <label className="auth-label" htmlFor="reg-realname">
                真实姓名
              </label>
              <input
                id="reg-realname"
                type="text"
                required
                value={realName}
                onChange={(e) => setRealName(e.target.value)}
                className="auth-input"
                placeholder="请输入真实姓名"
              />
            </div>
            <div>
              <label className="auth-label" htmlFor="reg-name">
                昵称
              </label>
              <div className="relative">
                <input
                  id="reg-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="auth-input pr-12"
                  placeholder="给自己起个昵称"
                />
                <button
                  type="button"
                  onClick={() => setName(generateRandomName())}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center rounded-lg text-flame hover:bg-flame/10 transition-colors cursor-pointer"
                  title="随机换一个昵称"
                  aria-label="随机换一个昵称"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div>
              <label className="auth-label" htmlFor="reg-password">
                密码
              </label>
              <PasswordInput
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 6 位"
              />
            </div>

            {error && <div className="auth-error">{error}</div>}

            <button type="submit" disabled={loading} className="btn-flame">
              {loading ? '注册中…' : '创建并点亮萤火'}
            </button>
          </form>

          <div className="mt-6 text-center text-sm text-ash">
            已有账号？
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
