// 默契测验的分类元信息（纯展示数据，无题库内容）。
//
// 单独拆出来的原因：分类常量被聊天页面板、答题页、管理后台三个客户端组件引用，
// 而题库（三千余道题）只该留在服务端。放同一个模块会让整份题库被打进浏览器包。

export type TacitCategory = 'friend' | 'brother' | 'sister' | 'couple' | 'net';

export type TacitCategoryMeta = {
  key: TacitCategory;
  label: string;
  /** 一句话说明这类测验适合谁 */
  desc: string;
  /** 颜色基调，组件据此映射对应的静态样式类 */
  tone: 'emerald' | 'sky' | 'rose' | 'pink' | 'violet';
  /** 分类小图标，管理部门之外也用来区分结果卡片 */
  emoji: string;
};

export const TACIT_CATEGORIES: readonly TacitCategoryMeta[] = [
  { key: 'friend', label: '朋友', desc: '日常相处、吃喝玩乐与边界感', tone: 'emerald', emoji: '🍻' },
  { key: 'brother', label: '兄弟', desc: '义气、担当与那些不用说的默契', tone: 'sky', emoji: '🤝' },
  { key: 'sister', label: '姐妹', desc: '逛街、心事与互相撑腰的瞬间', tone: 'rose', emoji: '💅' },
  { key: 'couple', label: '情侣', desc: '约会、仪式感与两个人的未来', tone: 'pink', emoji: '💞' },
  { key: 'net', label: '网友', desc: '隔着屏幕也能聊到一块儿', tone: 'violet', emoji: '💻' },
] as const;

export const TACIT_CATEGORY_KEYS = TACIT_CATEGORIES.map((c) => c.key);

export function isTacitCategory(value: unknown): value is TacitCategory {
  return typeof value === 'string' && TACIT_CATEGORY_KEYS.includes(value as TacitCategory);
}

export function tacitCategoryMeta(key: string): TacitCategoryMeta {
  return TACIT_CATEGORIES.find((c) => c.key === key) ?? TACIT_CATEGORIES[0];
}
