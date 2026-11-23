// 协议的元信息：前后端共用，不引入 prisma，避免把数据库依赖打进客户端包

export type AgreementKind = 'privacy' | 'terms';

export const AGREEMENT_META: Record<
  AgreementKind,
  { title: string; short: string; path: string; tagline: string; en: string }
> = {
  privacy: {
    title: '萤火虫隐私协议',
    short: '隐私协议',
    path: '/agreement/privacy',
    tagline: '我们收集什么、怎么用、谁能看到',
    en: 'Privacy Policy',
  },
  terms: {
    title: '萤火虫平台服务协议',
    short: '平台服务协议',
    path: '/agreement/terms',
    tagline: '怎么用这个平台，以及不能做什么',
    en: 'Terms of Service',
  },
};

export const AGREEMENT_KINDS: AgreementKind[] = ['privacy', 'terms'];

export function isAgreementKind(value: string | undefined | null): value is AgreementKind {
  return value === 'privacy' || value === 'terms';
}

/** 注册页那句提示里的协议链接 */
export const AGREEMENT_LINKS: { kind: AgreementKind; label: string; href: string }[] = [
  { kind: 'terms', label: '《平台服务协议》', href: AGREEMENT_META.terms.path },
  { kind: 'privacy', label: '《隐私协议》', href: AGREEMENT_META.privacy.path },
];
