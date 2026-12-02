import { clsx, type ClassValue } from 'clsx';

export function cn(...inputs: ClassValue[]) {
  return clsx(inputs);
}

/** 手机号脱敏：只保留前 2 位和后 4 位，中间用 * 代替 */
export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  if (phone.length <= 6) return '*'.repeat(phone.length);
  return `${phone.slice(0, 2)}${'*'.repeat(phone.length - 6)}${phone.slice(-4)}`;
}

/** 真实姓名脱敏：只留姓，后面固定两个 *，顺带把名字长度也藏掉 */
export function maskRealName(name: string | null | undefined): string | null {
  const s = (name ?? '').trim();
  if (!s) return null;
  const chars = Array.from(s);
  // 单字名只留一个字等于没遮，整个盖住
  if (chars.length === 1) return '*';
  return `${chars[0]}**`;
}
