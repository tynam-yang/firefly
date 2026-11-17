// 图形验证码：服务端生成 SVG，一次性使用，2 分钟过期
// 目的：增加脚本撞库成本（密码已有限流，这里再加一道人机校验）

import { randomBytes, randomInt } from 'crypto';
import sharp from 'sharp';

// 去掉 0/O、1/I 等易混淆字符，避免管理员输错
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
const TTL_MS = 2 * 60 * 1000;
// 内存中最多保留的验证码数量，超过时先清理过期项
const MAX_ENTRIES = 5000;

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

function renderSvg(code: string) {
  const width = 120;
  const height = 44;
  const parts: string[] = [];

  // 背景 + 噪点
  parts.push(`<rect width="${width}" height="${height}" fill="#f8fafc"/>`);
  for (let i = 0; i < 24; i++) {
    parts.push(
      `<circle cx="${randomInt(width)}" cy="${randomInt(height)}" r="${1 + randomInt(2)}" fill="${randomColor(120, 200)}" opacity="0.5"/>`,
    );
  }
  // 干扰线
  for (let i = 0; i < 4; i++) {
    parts.push(
      `<line x1="${randomInt(width)}" y1="${randomInt(height)}" x2="${randomInt(width)}" y2="${randomInt(height)}" stroke="${randomColor(100, 190)}" stroke-width="1" opacity="0.6"/>`,
    );
  }
  // 字符：随机旋转、偏移、颜色
  code.split('').forEach((char, index) => {
    const x = 14 + index * 26 + randomInt(4);
    const y = 31 + randomInt(5);
    const rotate = -20 + randomInt(41);
    parts.push(
      `<text x="${x}" y="${y}" font-family="Menlo, Consolas, monospace" font-size="26" font-weight="700" fill="${randomColor(30, 120)}" transform="rotate(${rotate} ${x} ${y})">${char}</text>`,
    );
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${parts.join('')}</svg>`;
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
