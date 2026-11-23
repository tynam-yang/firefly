'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { RefreshCw, Check } from 'lucide-react';
import PasswordInput from '@/components/PasswordInput';
import IcpFooter from '@/components/IcpFooter';
import ThemeToggle from '@/components/ThemeToggle';
import { generateRandomName } from '@/lib/guest';
import { getClientInfo } from '@/lib/client-info';
import { validatePhone, validatePassword } from '@/lib/validate';
import { AGREEMENT_LINKS } from '@/lib/agreement-meta';

export default function RegisterPage() {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [realName, setRealName] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submittingRef = useRef(false);
  // 游客身份：有值时可以选择「保留」（原地升级）或「不保留」（注册成新用户）
  const [upgrade, setUpgrade] = useState<{ name: string; days: number } | null>(null);
  // 是否保留游客身份：默认勾选，取消即按全新用户注册
  const [keepIdentity, setKeepIdentity] = useState(true);
  // 身份判断完成前不允许提交，避免游客抢在判断之前被当成新用户注册（会丢历史数据）
  const [checkingUpgrade, setCheckingUpgrade] = useState(true);
  // 提交时用哪个接口：勾选保留走原地升级，否则走普通注册
  const useUpgrade = !!upgrade && keepIdentity;
  // 协议同意：默认不勾选，注册必须主动勾选（不做默认勾选，避免「被同意」）
  const [agreed, setAgreed] = useState(false);
  const [agreeMissing, setAgreeMissing] = useState(false);
  const agreeRef = useRef<HTMLInputElement | null>(null);

  // 随机昵称放到挂载后生成，避免预渲染阶段读取 Math.random() 导致构建报错
  useEffect(() => {
    setName(generateRandomName());
  }, []);

  // 已经是游客的话，昵称沿用游客身份，注册后还是同一个人
  useEffect(() => {
    let active = true;
    fetch('/api/auth/upgrade')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.eligible) return;
        setUpgrade({ name: data.name, days: Number(data.days) || 0 });
        setName(data.name);
        // 运营埋点：游客真的打开了注册页（注册页到达率的分母）
        void fetch('/api/analytics', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          keepalive: true,
          body: JSON.stringify({
            event: 'register_view',
            source: new URLSearchParams(window.location.search).get('from') ?? 'direct',
          }),
        }).catch(() => {});
      })
      .catch(() => {
        // 读取失败按普通注册处理
      })
      .finally(() => {
        if (active) setCheckingUpgrade(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // 勾选框切换：取消保留时，如果昵称还是游客名，换一个，避免新账号沿用旧代号
  function changeKeepIdentity(next: boolean) {
    setKeepIdentity(next);
    if (!next && upgrade && name === upgrade.name) {
      setName(generateRandomName());
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current || checkingUpgrade) return;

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
    if (!agreed) {
      setAgreeMissing(true);
      setError('请先阅读并勾选同意《平台服务协议》和《隐私协议》');
      agreeRef.current?.focus();
      return;
    }

    submittingRef.current = true;
    setError('');
    setLoading(true);

    try {
      const res = await fetch(useUpgrade ? '/api/auth/upgrade' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone, realName, password, name, agree: agreed, ...getClientInfo() }),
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
            {/* 游客注册：用勾选框决定要不要保留当前身份（默认保留） */}
            {upgrade && (
              <label className="auth-check">
                <input
                  type="checkbox"
                  checked={keepIdentity}
                  onChange={(e) => changeKeepIdentity(e.target.checked)}
                  disabled={loading}
                />
                <span className="auth-check__box" aria-hidden="true">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
                <span className="min-w-0">
                  <span className="auth-check__title">
                    {keepIdentity
                      ? `保留「${upgrade.name}」这个身份`
                      : '以新用户身份注册'}
                  </span>
                  <span className="auth-check__desc">
                    {keepIdentity
                      ? '游客期间的消息、群和私聊都会一起带过来。'
                      : '会创建一个全新账号，之前的游客消息不会带过来。'}
                  </span>
                </span>
              </label>
            )}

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

            {/* 协议同意：必须勾选才能注册，两个链接都在新窗口打开，不打断填写 */}
            <label
              className="auth-check auth-check--agree"
              data-invalid={agreeMissing && !agreed ? 'true' : undefined}
            >
              <input
                ref={agreeRef}
                type="checkbox"
                checked={agreed}
                onChange={(e) => {
                  setAgreed(e.target.checked);
                  if (e.target.checked) {
                    setAgreeMissing(false);
                    setError('');
                  }
                }}
                disabled={loading}
                aria-describedby="reg-agree-desc"
              />
              <span className="auth-check__box" aria-hidden="true">
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
              <span className="min-w-0">
                <span className="auth-check__title">我已阅读并同意以下两份协议</span>
                <span className="auth-check__desc" id="reg-agree-desc">
                  {AGREEMENT_LINKS.map((item, index) => (
                    <span key={item.kind}>
                      {index > 0 && '和'}
                      <a
                        href={item.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="auth-check__link"
                      >
                        {item.label}
                      </a>
                    </span>
                  ))}
                  ，点击可在新窗口阅读。
                </span>
              </span>
            </label>

            {error && <div className="auth-error">{error}</div>}

            <button type="submit" disabled={loading || checkingUpgrade} className="btn-flame">
              {checkingUpgrade
                ? '读取身份中…'
                : loading
                  ? useUpgrade
                    ? '保存中…'
                    : '注册中…'
                  : useUpgrade
                    ? '留住这个身份'
                    : '创建并点亮萤火'}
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
