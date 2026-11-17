// 图片内容初筛：基于肤色占比的轻量启发式检测
// 说明：这不是完整的 NSFW 模型，只用于拦截明显的色情图片；
// 阈值偏高以减少误判，可通过 NSFW_SKIN_THRESHOLD 环境变量调整。

import sharp from 'sharp';

const DEFAULT_THRESHOLD = 0.62;
// 过于纯净（墙面、纯色图、截图底色）的图片不参与判定，避免误伤
const MIN_LUMA_STD = 10;

export type ImageScanResult = {
  flagged: boolean;
  score: number;
};

export async function scanImageForNsfw(buffer: Buffer): Promise<ImageScanResult> {
  const threshold = Number(process.env.NSFW_SKIN_THRESHOLD ?? DEFAULT_THRESHOLD);

  try {
    const { data, info } = await sharp(buffer, { animated: false })
      .rotate()
      .resize(72, 72, { fit: 'inside' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const channels = info.channels;
    const total = Math.floor(data.length / channels);
    if (total < 1000) return { flagged: false, score: 0 };

    let skin = 0;
    let sumLuma = 0;
    let sumLumaSq = 0;

    for (let i = 0; i < data.length; i += channels) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      sumLuma += y;
      sumLumaSq += y * y;

      // YCbCr 肤色范围
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
      if (y > 50 && cb >= 77 && cb <= 132 && cr >= 133 && cr <= 178) {
        skin += 1;
      }
    }

    const score = skin / total;
    const meanLuma = sumLuma / total;
    const stdLuma = Math.sqrt(Math.max(0, sumLumaSq / total - meanLuma * meanLuma));

    return {
      flagged: score >= threshold && stdLuma >= MIN_LUMA_STD,
      score,
    };
  } catch {
    // 无法解析的图片不做判定，交给其他校验处理
    return { flagged: false, score: 0 };
  }
}
