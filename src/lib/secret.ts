// 统一密钥来源：优先环境变量；缺失时使用随机密钥并告警，避免使用硬编码弱密钥
import { randomBytes } from 'crypto';

let cachedFallback: Uint8Array | null = null;

export function getAuthSecret(): Uint8Array {
  const value = process.env.AUTH_SECRET;
  if (value && value.trim()) {
    return new TextEncoder().encode(value);
  }

  if (!cachedFallback) {
    cachedFallback = new Uint8Array(randomBytes(48));
    console.warn(
      '[安全警告] 未配置 AUTH_SECRET，本次启动使用随机密钥：重启后所有登录状态都会失效，请在 .env 中配置固定的强随机密钥。',
    );
  }
  return cachedFallback;
}
