// 默契测验的分类配色：五个分类各自一套静态类名（Tailwind 只认源码里出现的完整类）。
// 面板里的分类卡片、结果卡片和答题页共用这一份，保证「不同分类一眼能区分」。

export type TacitTone = 'emerald' | 'sky' | 'rose' | 'pink' | 'violet';

export type TacitToneStyle = {
  /** 分类徽章 */
  chip: string;
  /** 分类小圆点 / 进度条填充 */
  dot: string;
  bar: string;
  /** 选中态卡片边框与底色 */
  active: string;
  /** 浅色底块，用于结果逐题对比 */
  soft: string;
  /** 大标题图标渐变 */
  grad: string;
  /** 强调文字 */
  text: string;
  /** 卡片左侧色条 */
  edge: string;
};

export const TACIT_TONE: Record<TacitTone, TacitToneStyle> = {
  emerald: {
    chip: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
    bar: 'bg-emerald-500',
    active: 'border-emerald-300 bg-emerald-50',
    soft: 'bg-emerald-50 border-emerald-200',
    grad: 'from-emerald-400 to-teal-500',
    text: 'text-emerald-600',
    edge: 'border-l-emerald-400',
  },
  sky: {
    chip: 'bg-sky-50 text-sky-700 border-sky-200',
    dot: 'bg-sky-500',
    bar: 'bg-sky-500',
    active: 'border-sky-300 bg-sky-50',
    soft: 'bg-sky-50 border-sky-200',
    grad: 'from-sky-400 to-cyan-500',
    text: 'text-sky-600',
    edge: 'border-l-sky-400',
  },
  rose: {
    chip: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
    bar: 'bg-rose-500',
    active: 'border-rose-300 bg-rose-50',
    soft: 'bg-rose-50 border-rose-200',
    grad: 'from-rose-400 to-pink-500',
    text: 'text-rose-600',
    edge: 'border-l-rose-400',
  },
  pink: {
    chip: 'bg-pink-50 text-pink-700 border-pink-200',
    dot: 'bg-pink-500',
    bar: 'bg-pink-500',
    active: 'border-pink-300 bg-pink-50',
    soft: 'bg-pink-50 border-pink-200',
    grad: 'from-pink-400 to-rose-500',
    text: 'text-pink-600',
    edge: 'border-l-pink-400',
  },
  violet: {
    chip: 'bg-violet-50 text-violet-700 border-violet-200',
    dot: 'bg-violet-500',
    bar: 'bg-violet-500',
    active: 'border-violet-300 bg-violet-50',
    soft: 'bg-violet-50 border-violet-200',
    grad: 'from-violet-400 to-purple-500',
    text: 'text-violet-600',
    edge: 'border-l-violet-400',
  },
};
