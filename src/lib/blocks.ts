// 用户拉黑：拉黑后双方互相搜索不到，任何形式的私聊都会被拦截
import { prisma } from './prisma';

/** 双方之间是否存在拉黑关系（任一方向） */
export async function hasBlockBetween(a: number, b: number) {
  const count = await prisma.userBlock.count({
    where: {
      OR: [
        { blockerId: a, blockedId: b },
        { blockerId: b, blockedId: a },
      ],
    },
  });
  return count > 0;
}

/** 指定用户是否拉黑了另一个用户 */
export async function isBlockedBy(blockerId: number, blockedId: number) {
  const row = await prisma.userBlock.findUnique({
    where: { blockerId_blockedId: { blockerId, blockedId } },
    select: { id: true },
  });
  return !!row;
}
