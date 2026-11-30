// 功能总开关的「纯数据」部分：类型、键名、默认值。
// 单独放一个不引 prisma 的文件，客户端组件（聊天页、后台页面）也能直接用。

export type FeatureKey = 'drift' | 'wish' | 'dating' | 'tacit';
export type FeatureFlags = Record<FeatureKey, boolean>;

export const FEATURE_KEYS: readonly FeatureKey[] = ['drift', 'wish', 'dating', 'tacit'] as const;

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  drift: '漂流瓶',
  wish: '许愿墙',
  dating: '同频',
  tacit: '默契测验',
};

export const DEFAULT_FEATURE_FLAGS: FeatureFlags = {
  drift: true,
  wish: true,
  dating: true,
  tacit: true,
};

/** 接口返回的总开关：字段缺失或类型不对时按「开启」处理，不留半开半关的状态 */
export function parseFeatureFlags(raw: unknown): FeatureFlags {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_FEATURE_FLAGS };
  const data = raw as Record<string, unknown>;
  return {
    drift: data.drift !== false,
    wish: data.wish !== false,
    dating: data.dating !== false,
    tacit: data.tacit !== false,
  };
}
