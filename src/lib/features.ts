// 功能总开关：漂流瓶 / 许愿墙 / 同频 / 默契测验（服务端读写）。
//
// 管理员在后台对应页面直接开关，一次生效三处：聊天页的侧栏入口、
// 个人头像菜单里的设置开关、以及功能自身的接口。默认全开 —— 表里没有行、
// 库异常、字段缺失，都按「开启」处理，宁可多显示一个入口也不要让功能平白消失。

import { prisma } from './prisma';
import {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_KEYS,
  type FeatureFlags,
  type FeatureKey,
} from './features-shared';

export {
  DEFAULT_FEATURE_FLAGS,
  FEATURE_KEYS,
  FEATURE_LABELS,
  type FeatureFlags,
  type FeatureKey,
} from './features-shared';

/** 读一次总开关；任何异常都回落全开，不因为配置表出问题挡住用户 */
export async function getFeatureFlags(): Promise<FeatureFlags> {
  try {
    const row = await prisma.featureConfig.findUnique({ where: { id: 'features' } });
    if (!row) return { ...DEFAULT_FEATURE_FLAGS };
    return { drift: row.drift, wish: row.wish, dating: row.dating, tacit: row.tacit };
  } catch {
    return { ...DEFAULT_FEATURE_FLAGS };
  }
}

export async function isFeatureEnabled(key: FeatureKey): Promise<boolean> {
  const flags = await getFeatureFlags();
  return flags[key];
}

/** 后台写入：只更新请求里出现的键，缺行时按默认值补一条 */
export async function updateFeatureFlags(patch: Partial<FeatureFlags>): Promise<FeatureFlags> {
  const data: Partial<Record<FeatureKey, boolean>> = {};
  for (const key of FEATURE_KEYS) {
    const value = patch[key];
    if (typeof value === 'boolean') data[key] = value;
  }

  const row = await prisma.featureConfig.upsert({
    where: { id: 'features' },
    create: { id: 'features', ...DEFAULT_FEATURE_FLAGS, ...data },
    update: data,
  });

  return { drift: row.drift, wish: row.wish, dating: row.dating, tacit: row.tacit };
}
