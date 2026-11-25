// 归林卡片的公共部分：四套模板共用同一份数据与同一套排版工具，
// 差异只在版式（配色、构图、字号），导出成 PNG 的流程也完全一致。

export type NightCardData = {
  people: number;
  messages: number;
  line: string;
  dateLabel: string;
  nextLabel: string;
};

export const SANS =
  '"PingFang SC", "Hiragino Sans GB", "Noto Sans CJK SC", "Microsoft YaHei", "Helvetica Neue", sans-serif';
export const SERIF =
  '"Songti SC", "Noto Serif CJK SC", "Source Han Serif SC", "Source Han Serif CN", "SimSun", Georgia, serif';
export const MONO =
  '"SFMono-Regular", Menlo, Consolas, "Liberation Mono", "Courier New", monospace';

/** 卡片主文案：人数为 0 / 有消息 / 只是来过，三种说法 */
export function summaryText(people: number, messages: number): string {
  if (people === 0) return '今天林子里很安静，明天再来点亮。';
  if (messages > 0) return `今天有 ${messages} 条消息，热闹过一阵。`;
  return `今天有 ${people} 个人来过。`;
}

/** 按行数均分，避免最后一行只剩一两个字；标点不落在行首 */
export function splitQuote(text: string, max = 15): string[] {
  const chars = Array.from(text);
  if (chars.length === 0) return [''];

  const rowCount = Math.ceil(chars.length / max);
  const perRow = Math.ceil(chars.length / rowCount);
  const rows: string[] = [];
  for (let i = 0; i < chars.length; i += perRow) {
    rows.push(chars.slice(i, i + perRow).join(''));
  }

  const punctuation = '，。、！？；：」』…';
  for (let i = 1; i < rows.length; i++) {
    if (!punctuation.includes(rows[i][0])) continue;
    const prev = rows[i - 1];
    rows[i] = prev.slice(-1) + rows[i];
    rows[i - 1] = prev.slice(0, -1);
  }
  return rows;
}

/**
 * 把当前 SVG 导出成 1200×1600 的 PNG 并触发下载。
 * 四套模板都是纯内联样式（无外链图片、无 CSS 变量），所以克隆出来的
 * SVG 直接画进 canvas 就能得到与屏幕一致的图。
 */
export async function downloadNightCard(svg: SVGSVGElement, filename: string) {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', '1200');
  clone.setAttribute('height', '1600');

  const source = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));

  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('svg render failed'));
      img.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1600;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas unavailable');
    ctx.drawImage(img, 0, 0, 1200, 1600);

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('png failed');

    const href = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = href;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 2000);
  } finally {
    URL.revokeObjectURL(url);
  }
}
