// 自定义屏蔽词：由管理员在后台维护，命中后按 * 屏蔽
// 使用短缓存，避免每条消息都查库，同时让后台修改能在十几秒内生效

import { prisma } from './prisma';

const CACHE_TTL = 15_000; // 15 秒

let cache: { words: string[]; at: number } | null = null;

export async function getCustomBlockedWords(): Promise<string[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL) return cache.words;

  try {
    const rows = await prisma.blockedWord.findMany({
      select: { word: true },
      orderBy: { createdAt: 'asc' },
    });
    const words = rows.map((r) => r.word);
    cache = { words, at: Date.now() };
    return words;
  } catch {
    // 查询失败时不阻断消息发送
    return cache?.words ?? [];
  }
}

export function invalidateBlockedWordsCache() {
  cache = null;
}
