'use client';

import { useEffect, useState } from 'react';
import { ArrowUp } from 'lucide-react';

// 协议阅读页的阅读辅助：顶部进度条 + 回到顶部
// 单独拆成客户端组件，正文本身由服务端渲染，首屏就能直接读到内容
export default function AgreementReadingTools() {
  const [progress, setProgress] = useState(0);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    function onScroll() {
      const root = document.documentElement;
      const total = root.scrollHeight - window.innerHeight;
      const ratio = total > 0 ? Math.min(1, Math.max(0, window.scrollY / total)) : 1;
      setProgress(ratio);
      setShowTop(window.scrollY > 480);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        className="fixed left-0 top-0 z-50 h-[2px] bg-[var(--flame)] transition-[width] duration-150 ease-out"
        style={{ width: `${progress * 100}%` }}
      />
      {showTop && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="回到顶部"
          title="回到顶部"
          className="fixed bottom-6 right-5 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--hair-strong)] bg-[var(--panel)] text-[var(--mist-2)] shadow-lg transition hover:border-[var(--flame)]/50 hover:text-[var(--flame)]"
        >
          <ArrowUp className="h-4 w-4" strokeWidth={2} />
        </button>
      )}
    </>
  );
}
