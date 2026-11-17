// 图形验证码：服务端生成 SVG，一次性使用，2 分钟过期
// 目的：增加脚本撞库成本（密码已有限流，这里再加一道人机校验）
// 强度：5 位字符 + 随机字体/字号/旋转/重叠 + 干扰线、曲线、噪点、底纹网格

import { randomBytes, randomInt } from 'crypto';
import sharp from 'sharp';

// 去掉 0/O、1/I 等易混淆字符，避免管理员输错
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const TTL_MS = 2 * 60 * 1000;
// 内存中最多保留的验证码数量，超过时先清理过期项
const MAX_ENTRIES = 5000;

const WIDTH = 150;
const HEIGHT = 50;
// 通用字体族：librsvg 会映射到系统可用字体，避免非 macOS 环境缺字体
const FONTS = ['monospace', 'serif', 'sans-serif'];

type Entry = { code: string; expires: number };

// 生产构建中每个路由是独立 bundle，模块级变量可能各自一份；
// 挂到 globalThis 上保证「生成验证码」与「校验验证码」共用同一份存储
const globalStore = globalThis as unknown as { __fireflyCaptcha?: Map<string, Entry> };
const store = (globalStore.__fireflyCaptcha ??= new Map<string, Entry>());

function cleanup() {
  if (store.size < MAX_ENTRIES) return;
  const now = Date.now();
  for (const [id, entry] of store) {
    if (entry.expires <= now) store.delete(id);
  }
}

function randomColor(min: number, max: number) {
  const span = max - min;
  const channel = () => min + randomInt(span + 1);
  return `rgb(${channel()}, ${channel()}, ${channel()})`;
}

function pick<T>(list: T[]): T {
  return list[randomInt(list.length)];
}

function renderSvg(code: string) {
  const parts: string[] = [];

  // 背景
  parts.push(`<rect width="${WIDTH}" height="${HEIGHT}" fill="#f8fafc"/>`);

  // 底纹网格：干扰整体字符切割
  for (let i = 0; i < 4; i++) {
    const x = randomInt(WIDTH);
    parts.push(
      `<line x1="${x}" y1="0" x2="${x + randomInt(21) - 10}" y2="${HEIGHT}" stroke="${randomColor(170, 210)}" stroke-width="1" opacity="0.35"/>`,
    );
  }
  for (let i = 0; i < 3; i++) {
    const y = randomInt(HEIGHT);
    parts.push(
      `<line x1="0" y1="${y}" x2="${WIDTH}" y2="${y + randomInt(11) - 5}" stroke="${randomColor(170, 210)}" stroke-width="1" opacity="0.35"/>`,
    );
  }

  // 噪点
  for (let i = 0; i < 55; i++) {
    parts.push(
      `<circle cx="${randomInt(WIDTH)}" cy="${randomInt(HEIGHT)}" r="${1 + randomInt(2)}" fill="${randomColor(120, 200)}" opacity="0.5"/>`,
    );
  }

  // 干扰线（直线 + 曲线）
  for (let i = 0; i < 6; i++) {
    parts.push(
      `<line x1="${randomInt(WIDTH)}" y1="${randomInt(HEIGHT)}" x2="${randomInt(WIDTH)}" y2="${randomInt(HEIGHT)}" stroke="${randomColor(100, 190)}" stroke-width="${1 + randomInt(2)}" opacity="0.55"/>`,
    );
  }
  for (let i = 0; i < 2; i++) {
    const x1 = randomInt(20);
    const y1 = randomInt(HEIGHT);
    const x2 = WIDTH - randomInt(20);
    const y2 = randomInt(HEIGHT);
    const cx = 40 + randomInt(WIDTH - 80);
    const cy = randomInt(HEIGHT);
    parts.push(
      `<path d="M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}" fill="none" stroke="${randomColor(90, 170)}" stroke-width="1.4" opacity="0.5"/>`,
    );
  }

  // 背景干扰字符：无意义字母，弱化但不影响人眼识别主字符
  for (let i = 0; i < 2; i++) {
    const x = randomInt(WIDTH - 10);
    const y = 12 + randomInt(HEIGHT - 16);
    parts.push(
      `<text x="${x}" y="${y}" font-family="${pick(FONTS)}" font-size="${12 + randomInt(6)}" fill="${randomColor(150, 200)}" opacity="0.45" transform="rotate(${-30 + randomInt(61)} ${x} ${y})">${pick(CHARS.split(''))}</text>`,
    );
  }

  // 主字符：随机字体、字号、旋转、基线抖动、轻微重叠，并叠加一层偏移描影
  const step = (WIDTH - 16) / CODE_LENGTH;
  code.split('').forEach((char, index) => {
    const x = 8 + index * step + randomInt(5);
    const y = 34 + randomInt(5) - 2;
    const rotate = -28 + randomInt(57);
    const family = pick(FONTS);
    const size = 26 + randomInt(5);
    const color = randomColor(25, 110);
    const shadowX = x + (Math.random() < 0.5 ? 1.5 : -1.5);
    const shadowY = y + (Math.random() < 0.5 ? 1 : -1);

    // 描影：让字符边缘更碎，纯 OCR 切分更难
    parts.push(
      `<text x="${shadowX}" y="${shadowY}" font-family="${family}" font-size="${size}" font-weight="700" fill="${randomColor(120, 180)}" opacity="0.55" transform="rotate(${rotate} ${shadowX} ${shadowY})">${char}</text>`,
    );
    parts.push(
      `<text x="${x}" y="${y}" font-family="${family}" font-size="${size}" font-weight="700" fill="${color}" stroke="${color}" stroke-width="0.6" transform="rotate(${rotate} ${x} ${y})">${char}</text>`,
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">${parts.join('')}</svg>`;
}

/** 生成一张验证码，返回 id 与可直接用于 <img src> 的 data URI */
export async function createCaptcha() {
  cleanup();
  const id = randomBytes(18).toString('base64url');
  const code = Array.from(
    { length: CODE_LENGTH },
    () => CHARS[randomInt(CHARS.length)],
  ).join('');

  store.set(id, { code, expires: Date.now() + TTL_MS });

  // 先画 SVG 再转成 PNG：避免验证码字符以文本形式出现在响应中，被脚本直接读取
  const png = await sharp(Buffer.from(renderSvg(code))).png().toBuffer();
  const image = `data:image/png;base64,${png.toString('base64')}`;
  return { id, image };
}

/** 校验验证码：无论成功与否都立即作废，防止同一张图重复提交 */
export function verifyCaptcha(id: string, code: string): boolean {
  if (!id || !code) return false;
  const entry = store.get(id);
  store.delete(id);

  if (!entry) return false;
  if (entry.expires <= Date.now()) return false;
  return entry.code === code.trim().toUpperCase();
}
