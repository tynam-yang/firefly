// IP 封禁：管理员封禁用户时，同步限制其最近使用的 IP，到期后自动恢复

import { prisma } from './prisma';
import { NextResponse } from 'next/server';

// 封禁天数
export const IP_BAN_DAYS = 3;
// 单个用户最多封禁的 IP 数量（取最近登录日志去重）
const MAX_IPS_PER_USER = 5;

// 从请求头解析真实客户端 IP（兼容反向代理）
export function getClientIp(headers: Headers): string | null {
  const forwarded = headers.get('x-forwarded-for') ?? '';
  const ip = forwarded.split(',')[0].trim() || headers.get('x-real-ip');
  return ip ? ip.trim() : null;
}

function remainingText(expiresAt: Date) {
  const ms = expiresAt.getTime() - Date.now();
  const hours = Math.max(1, Math.ceil(ms / 3600_000));
  return hours >= 24 ? `${Math.ceil(hours / 24)} 天` : `${hours} 小时`;
}

/**
 * 命中 IP 封禁时返回 403 响应，否则返回 null。
 * 到期记录会顺手清理。
 */
export async function blockIfIpBanned(headers: Headers): Promise<NextResponse | null> {
  const ip = getClientIp(headers);
  if (!ip) return null;

  const ban = await prisma.ipBan.findUnique({ where: { ip } });
  if (!ban) return null;

  if (ban.expiresAt.getTime() <= Date.now()) {
    await prisma.ipBan.delete({ where: { id: ban.id } }).catch(() => {});
    return null;
  }

  return NextResponse.json(
    { error: `当前网络已被限制访问，请 ${remainingText(ban.expiresAt)}后再试` },
    { status: 403 },
  );
}

/** 封禁单个 IP（已有更长的封禁期则保留） */
export async function banIp(ip: string, userId?: string, reason = '关联用户被封禁') {
  const expiresAt = new Date(Date.now() + IP_BAN_DAYS * 24 * 3600_000);
  const existing = await prisma.ipBan.findUnique({ where: { ip } });
  if (!existing) {
    await prisma.ipBan.create({ data: { ip, userId, reason, expiresAt } });
  } else if (existing.expiresAt.getTime() < expiresAt.getTime()) {
    await prisma.ipBan.update({ where: { ip }, data: { userId, reason, expiresAt } });
  }
}

/** 封禁某个用户最近登录使用过的 IP，返回被封禁的 IP 列表 */
export async function banIpsOfUser(userId: string): Promise<string[]> {
  const logs = await prisma.loginLog.findMany({
    where: { userId, ip: { not: null } },
    orderBy: { createdAt: 'desc' },
    take: 10,
    select: { ip: true },
  });

  const ips = Array.from(
    new Set(logs.map((l) => l.ip).filter((ip): ip is string => Boolean(ip))),
  ).slice(0, MAX_IPS_PER_USER);

  if (ips.length === 0) return [];

  const expiresAt = new Date(Date.now() + IP_BAN_DAYS * 24 * 3600_000);
  const reason = '关联用户被封禁';
  await Promise.all(
    ips.map(async (ip) => {
      const existing = await prisma.ipBan.findUnique({ where: { ip } });
      if (!existing) {
        await prisma.ipBan.create({ data: { ip, userId, reason, expiresAt } });
      } else if (existing.expiresAt.getTime() < expiresAt.getTime()) {
        // 已有更长的封禁期则保留原到期时间
        await prisma.ipBan.update({ where: { ip }, data: { userId, reason, expiresAt } });
      }
    }),
  );

  return ips;
}

/** 解除某个用户名下的 IP 封禁（管理员解封用户时调用） */
export async function liftIpsOfUser(userId: string) {
  await prisma.ipBan.deleteMany({ where: { userId } });
}
