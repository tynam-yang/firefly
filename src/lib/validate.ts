// 登录 / 注册相关表单校验规则，前后端共用，保证提示文案一致

export const PHONE_PATTERN = /^1[3-9]\d{9}$/;
// 系统内置管理员使用固定短号，允许登录（普通用户不占用该号码）
export const ADMIN_PHONE = '8888';
export const PASSWORD_MIN_LENGTH = 6;

/** 校验手机号，通过返回 null，否则返回错误提示 */
export function validatePhone(phone: unknown): string | null {
  const tel = typeof phone === 'string' ? phone.trim() : '';
  if (!tel) return '请输入手机号';
  if (tel !== ADMIN_PHONE && !PHONE_PATTERN.test(tel)) return '请输入正确的 11 位手机号';
  return null;
}

/** 校验密码，通过返回 null，否则返回错误提示 */
export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || !password) return '请输入密码';
  if (password.length < PASSWORD_MIN_LENGTH) return `密码至少 ${PASSWORD_MIN_LENGTH} 位`;
  if (!password.trim()) return '密码不能全是空格';
  return null;
}
