// 采集浏览器端基础信息，随登录/注册请求上报（用于登录日志）
export function getClientInfo() {
  if (typeof window === 'undefined') return {};
  return {
    screen: `${window.screen.width}x${window.screen.height}`,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: navigator.platform,
  };
}
