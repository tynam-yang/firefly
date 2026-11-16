import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: '萤火虫 · 限时提灯，入夜归林',
  description: '萤火虫 —— 打工人专属在线聊天，仅上班时间可用，下班后自动归林',
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
