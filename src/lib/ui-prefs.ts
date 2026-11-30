// 界面偏好：目前是「轻功能入口」开关（随机密聊 / 漂流瓶 / 许愿墙 / 同频 / 默契测验）。
//
// 存在 User.uiPrefs 的 JSON 里，跟着账号走，换设备也一致；字段为空、JSON 坏掉、
// 或者老账号没有这个字段时，一律按「全部开启」处理 —— 宁可多显示一个入口，
// 也不要让用户突然找不到功能。只有显式 false 才算关闭。

export type UiPrefs = {
  speedChat: boolean;
  drift: boolean;
  wish: boolean;
  dating: boolean;
  tacit: boolean;
};

export const UI_PREF_KEYS = ['speedChat', 'drift', 'wish', 'dating', 'tacit'] as const;
export type UiPrefKey = (typeof UI_PREF_KEYS)[number];

export const DEFAULT_UI_PREFS: UiPrefs = {
  speedChat: true,
  drift: true,
  wish: true,
  dating: true,
  tacit: true,
};

export function parseUiPrefs(raw?: string | null): UiPrefs {
  if (!raw) return { ...DEFAULT_UI_PREFS };
  try {
    const data = JSON.parse(raw) as Partial<Record<UiPrefKey, unknown>> | null;
    if (!data || typeof data !== 'object') return { ...DEFAULT_UI_PREFS };
    return {
      speedChat: data.speedChat !== false,
      drift: data.drift !== false,
      wish: data.wish !== false,
      dating: data.dating !== false,
      tacit: data.tacit !== false,
    };
  } catch {
    return { ...DEFAULT_UI_PREFS };
  }
}

export function serializeUiPrefs(prefs: UiPrefs): string {
  return JSON.stringify(prefs);
}
