// 登录日志：解析客户端信息并落库

import { prisma } from './prisma';

type ClientInfo = {
  screen?: string;
  language?: string;
  timezone?: string;
  platform?: string;
};

// 解析 UA 中的浏览器、系统与设备类型
export function parseUserAgent(ua: string) {
  const browser = (() => {
    if (!ua) return '未知';
    const rules: [RegExp, string][] = [
      [/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Edge'],
      [/OPR\/([\d.]+)/, 'Opera'],
      [/Firefox\/([\d.]+)/, 'Firefox'],
      [/Chrome\/([\d.]+)/, 'Chrome'],
      [/Version\/([\d.]+).*Safari/, 'Safari'],
      [/MSIE ([\d.]+)|Trident\/.*rv:([\d.]+)/, 'IE'],
    ];
    for (const [re, name] of rules) {
      const m = ua.match(re);
      if (m) return `${name} ${m[1] ?? m[2] ?? ''}`.trim();
    }
    return '未知';
  })();

  const os = (() => {
    if (!ua) return '未知';
    if (/iPhone|iPad|iPod/.test(ua)) return 'iOS';
    if (/Android/.test(ua)) {
      const m = ua.match(/Android ([\d.]+)/);
      return m ? `Android ${m[1]}` : 'Android';
    }
    if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
    if (/Windows NT 6\.3/.test(ua)) return 'Windows 8.1';
    if (/Windows/.test(ua)) return 'Windows';
    const mac = ua.match(/Mac OS X ([\d_.]+)/);
    if (mac) return `macOS ${mac[1].replace(/_/g, '.')}`;
    if (/Linux/.test(ua)) return 'Linux';
    return '未知';
  })();

  const device = /iPad|Tablet/.test(ua)
    ? '平板'
    : /Mobile|iPhone|Android/.test(ua)
      ? '手机'
      : '电脑';

  return { browser, os, device };
}

// 记录一次登录
export async function recordLogin(params: {
  userId: string;
  phone?: string | null;
  method?: string;
  headers: Headers;
  client?: ClientInfo;
}) {
  const { userId, phone, method = 'password', headers, client = {} } = params;
  const ua = headers.get('user-agent') ?? '';
  const forwarded = headers.get('x-forwarded-for') ?? '';
  const ip = forwarded.split(',')[0].trim() || headers.get('x-real-ip') || null;
  const { browser, os, device } = parseUserAgent(ua);

  try {
    await prisma.loginLog.create({
      data: {
        userId,
        phone: phone ?? null,
        method,
        ip,
        userAgent: ua || null,
        browser,
        os,
        device,
        screen: client.screen ?? null,
        language: client.language ?? null,
        timezone: client.timezone ?? null,
        platform: client.platform ?? null,
        referer: headers.get('referer'),
        acceptLanguage: headers.get('accept-language'),
      },
    });
  } catch {
    // 日志失败不影响正常登录
  }
}
