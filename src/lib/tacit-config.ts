// 默契测验的后台配置：题量 + 分类开关。
// 与漂流瓶/许愿墙的总开关分开：总开关在 FeatureConfig，这里管「出几道、哪几类能出」。
// 读失败一律回默认值（8 题、五类全开），不让配置表出问题挡住用户答题。

import { prisma } from './prisma';
import { TACIT_CATEGORY_KEYS, type TacitCategory } from './tacit';

export const TACIT_QUESTION_CHOICES = [6, 8, 10, 12] as const;
export type TacitQuestionCount = (typeof TACIT_QUESTION_CHOICES)[number];

export type TacitConfig = {
  /** 每卷抽几道题 */
  questions: number;
  /** 五类各自是否开放 */
  categories: Record<TacitCategory, boolean>;
  /** 当前开放的分类，按固定顺序 */
  enabled: TacitCategory[];
};

const DEFAULT_CATEGORIES: Record<TacitCategory, boolean> = {
  friend: true,
  brother: true,
  sister: true,
  couple: true,
  net: true,
};

export const DEFAULT_TACIT_CONFIG: TacitConfig = {
  questions: 8,
  categories: { ...DEFAULT_CATEGORIES },
  enabled: [...TACIT_CATEGORY_KEYS],
};

function normalizeQuestions(value: unknown): number {
  const n = Number(value);
  return (TACIT_QUESTION_CHOICES as readonly number[]).includes(n) ? n : 8;
}

function buildConfig(row: {
  questions: number;
  friend: boolean;
  brother: boolean;
  sister: boolean;
  couple: boolean;
  net: boolean;
} | null): TacitConfig {
  if (!row) return { ...DEFAULT_TACIT_CONFIG, categories: { ...DEFAULT_CATEGORIES }, enabled: [...TACIT_CATEGORY_KEYS] };
  const categories: Record<TacitCategory, boolean> = {
    friend: row.friend,
    brother: row.brother,
    sister: row.sister,
    couple: row.couple,
    net: row.net,
  };
  const enabled = TACIT_CATEGORY_KEYS.filter((key) => categories[key]);
  return { questions: normalizeQuestions(row.questions), categories, enabled };
}

export async function getTacitConfig(): Promise<TacitConfig> {
  try {
    const row = await prisma.tacitConfig.findUnique({ where: { id: 'tacit' } });
    return buildConfig(row);
  } catch {
    return buildConfig(null);
  }
}

/** 后台写入：只改请求里出现的项，缺行时先补一条默认记录 */
export async function updateTacitConfig(patch: {
  questions?: unknown;
  categories?: Partial<Record<TacitCategory, unknown>>;
}): Promise<TacitConfig> {
  const data: Record<string, boolean | number> = {};
  if (patch.questions !== undefined) data.questions = normalizeQuestions(patch.questions);
  for (const key of TACIT_CATEGORY_KEYS) {
    const value = patch.categories?.[key];
    if (typeof value === 'boolean') data[key] = value;
  }

  // 至少留一个分类：全关掉等于这个功能不可用，应该去动总开关
  const row = await prisma.tacitConfig.upsert({
    where: { id: 'tacit' },
    create: { id: 'tacit', questions: 8, ...DEFAULT_CATEGORIES, ...data },
    update: data,
  });

  let config = buildConfig(row);
  if (!config.enabled.length) {
    config = buildConfig(
      await prisma.tacitConfig.update({
        where: { id: 'tacit' },
        data: { friend: true },
      }),
    );
  }
  return config;
}
