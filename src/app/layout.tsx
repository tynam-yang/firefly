import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '萤火虫 · 限时提灯，入夜归林',
  description: '萤火虫 —— 打工人专属在线聊天，仅上班时间可用，下班后自动归林',
};

export const viewport: Viewport = {
  themeColor: '#0A110D',
  colorScheme: 'dark light',
};

// 首屏应用已保存的主题，避免深色页面闪成浅色
const THEME_INIT = `(function(){try{if(localStorage.getItem('firefly-theme')==='light'){document.documentElement.dataset.theme='light'}}catch(e){}})()`;

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
