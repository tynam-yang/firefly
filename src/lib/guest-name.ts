// 游客昵称去重（服务端）：30 天内已用过的昵称不再重复生成

import { prisma } from './prisma';
import { generateRandomName } from './guest';

export const GUEST_NAME_REUSE_DAYS = 30;

/**
 * 挑选一个最近 30 天内没有被使用过的游客昵称
 */
export async function pickUniqueGuestName(): Promise<string> {
  const since = new Date(Date.now() - GUEST_NAME_REUSE_DAYS * 24 * 60 * 60 * 1000);

  const recent = await prisma.user.findMany({
    where: { createdAt: { gte: since } },
    select: { name: true },
  });

  return generateRandomName(new Set(recent.map((u) => u.name)));
}
