'use client';

import { Moon, Sun } from 'lucide-react';

// 明暗主题切换：写 html[data-theme] 并持久化到 localStorage
// 首屏由 layout.tsx 的内联脚本提前应用，避免闪烁
export const THEME_STORAGE_KEY = 'firefly-theme';

export default function ThemeToggle({ className = '' }: { className?: string }) {
  function toggleTheme() {
    const root = document.documentElement;
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // 隐私模式下写入失败时，仅在本次会话内生效
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="切换明暗主题"
      title="切换明暗主题"
      className={`theme-toggle ${className}`}
    >
      <Sun className="theme-icon-sun" strokeWidth={1.6} />
      <Moon className="theme-icon-moon" strokeWidth={1.6} />
    </button>
  );
}
