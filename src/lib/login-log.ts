// 登录日志：解析客户端信息并落库

import { prisma } from './prisma';
import { getClientIp } from './ip-ban';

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
  userId: number;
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

/**
 * 按 IP + 登录设备（User-Agent）查找最近一次游客登录对应的账号。
 * 用于让同一网络、同一设备的游客保持同一身份：
 *   - 命中且账号仍可用（游客、未注销、未被封禁）→ 复用，返回 userId
 *   - 未命中或账号不可用 → 返回 null，由调用方新建游客
 * 主动点击「换个身份」会创建新账号，新账号即成为下一次命中的最新记录。
 */
export async function findReusableGuest(headers: Headers): Promise<number | null> {
  const ip = getClientIp(headers);
  const ua = headers.get('user-agent');
  if (!ip || !ua) return null;

  const log = await prisma.loginLog.findFirst({
    where: { method: 'guest', ip, userAgent: ua },
    orderBy: { createdAt: 'desc' },
    include: {
      user: {
        select: { id: true, isGuest: true, deletedAt: true, banned: true, bannedUntil: true },
      },
    },
  });

  const user = log?.user;
  if (!user || !user.isGuest || user.deletedAt) return null;
  // 被封禁（含未到期的临时封禁）的游客不复用，让其换一个新身份
  if (user.banned && (!user.bannedUntil || user.bannedUntil.getTime() > Date.now())) return null;
  return user.id;
}
