import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowLeft, Clock3, FileText, ShieldCheck, TriangleAlert } from 'lucide-react';
import ThemeToggle from '@/components/ThemeToggle';
import IcpFooter from '@/components/IcpFooter';
import AgreementReadingTools from '@/components/AgreementReadingTools';
import { extractHeadings, readingMinutes, renderMarkdown } from '@/lib/markdown';
import { AGREEMENT_META, isAgreementKind } from '@/lib/agreement-meta';
import { getCurrentAgreement } from '@/lib/agreements';

// 协议阅读页：正文在服务端渲染，打开就能读，不依赖客户端请求。
// cacheComponents 要求运行时数据必须在 Suspense 边界内取，所以正文单独下沉成子组件：
// 外壳先给出骨架，正文随后流式送达。
export default function AgreementPage({ params }: { params: Promise<{ kind: string }> }) {
  return (
    <div className="agreement-page min-h-screen bg-[var(--night-900)] text-[var(--mist)]">
      <AgreementReadingTools />

      <header className="sticky top-0 z-40 border-b border-[var(--hair)] bg-[var(--night-900)]/88 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-3 px-5">
          <Link
            href="/register"
            className="inline-flex items-center gap-1.5 rounded-full px-2 py-1 text-[13px] text-[var(--ash)] transition hover:text-[var(--mist)]"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.8} />
            返回
          </Link>
          <div className="ml-auto flex items-center gap-2 text-[11px] text-[var(--ash)]">
            <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.8} />
            <span className="hidden sm:inline">景天 · 协议中心</span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-5 pb-20 pt-10 md:pt-14">
        <Suspense fallback={<ArticleSkeleton />}>
          <AgreementArticle params={params} />
        </Suspense>
      </main>

      <footer className="border-t border-[var(--hair)] py-6">
        {/* 和正文同一列、同一内边距，备案号居中收在内容区里，不会甩到窗口最左边 */}
        <div className="mx-auto w-full max-w-3xl px-5 text-center">
          <IcpFooter />
        </div>
      </footer>
    </div>
  );
}

function ArticleSkeleton() {
  return (
    <div className="animate-pulse space-y-4">
      <div className="h-3 w-24 rounded bg-[var(--hair)]" />
      <div className="h-9 w-2/3 rounded bg-[var(--hair)]" />
      <div className="h-3 w-40 rounded bg-[var(--hair)]" />
      <div className="mt-8 space-y-2.5">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="h-3 rounded bg-[var(--hair)]"
            style={{ width: `${92 - (i % 4) * 8}%` }}
          />
        ))}
      </div>
    </div>
  );
}

async function AgreementArticle({ params }: { params: Promise<{ kind: string }> }) {
  await connection();
  const { kind } = await params;

  if (!isAgreementKind(kind)) {
    return (
      <div className="flex flex-col items-center py-16 text-center">
        <TriangleAlert className="h-8 w-8 text-[var(--flame)]" strokeWidth={1.6} />
        <h1 className="mt-4 font-[family-name:var(--font-display)] text-2xl">没有找到这份协议</h1>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--ash)]">
          它可能已经改名或被移除。你可以返回注册页，或回到首页重新进入。
        </p>
        <div className="mt-6 flex items-center gap-3">
          <Link
            href="/register"
            className="rounded-full bg-[var(--flame)] px-5 py-2 text-sm font-medium text-[#191207]"
          >
            返回注册
          </Link>
          <Link
            href="/"
            className="rounded-full border border-[var(--hair-strong)] px-5 py-2 text-sm text-[var(--mist-2)]"
          >
            回到首页
          </Link>
        </div>
      </div>
    );
  }

  const doc = await getCurrentAgreement(kind);
  const meta = AGREEMENT_META[kind];
  const other = kind === 'privacy' ? AGREEMENT_META.terms : AGREEMENT_META.privacy;
  const headings = extractHeadings(doc.content);
  const html = renderMarkdown(doc.content);
  const minutes = readingMinutes(doc.content);
  const updated = new Date(doc.updatedAt);
  const updatedText = `${updated.getFullYear()} 年 ${updated.getMonth() + 1} 月 ${updated.getDate()} 日`;

  return (
    <article>
      {/* 标题区 */}
      <div className="text-[11px] uppercase tracking-[0.28em] text-[var(--flame)]">{meta.en}</div>
      <h1 className="mt-3 font-[family-name:var(--font-display)] text-[26px] leading-tight text-[var(--mist)] md:text-4xl">
        {doc.title}
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--ash)]">{meta.tagline}</p>

      <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-y border-[var(--hair)] py-2.5 text-[11.5px] text-[var(--ash)]">
        <span className="inline-flex items-center gap-1.5">
          <FileText className="h-3.5 w-3.5" strokeWidth={1.8} />
          版本 v{doc.version}
        </span>
        <span>更新于 {updatedText}</span>
        <span className="inline-flex items-center gap-1.5">
          <Clock3 className="h-3.5 w-3.5" strokeWidth={1.8} />
          约 {minutes} 分钟读完
        </span>
      </div>

      {/* 目录：短文档不显示，避免占掉首屏 */}
      {headings.length >= 3 && (
        <nav className="mt-7 rounded-2xl border border-[var(--hair)] bg-[var(--panel)] px-4 py-4 md:px-5">
          <div className="text-[11px] uppercase tracking-[0.2em] text-[var(--ash)]">目录</div>
          <ol className="mt-2.5 grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {headings.map((h, i) => (
              <li key={h.id}>
                <a
                  href={`#${h.id}`}
                  className="group flex items-baseline gap-2 rounded px-1 py-0.5 text-[13px] text-[var(--mist-2)] transition hover:text-[var(--flame)]"
                >
                  <span className="w-4 flex-shrink-0 text-[11px] tabular-nums text-[var(--ash)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 border-b border-transparent group-hover:border-[var(--flame)]/40">
                    {h.text}
                  </span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
      )}

      {/* 正文 */}
      <div className="agreement-prose mt-8" dangerouslySetInnerHTML={{ __html: html }} />

      <div className="mt-12 rounded-2xl border border-[var(--hair)] bg-[var(--panel)] px-5 py-4">
        <p className="text-[13px] leading-relaxed text-[var(--mist-2)]">
          本协议自发布之日起生效。你注册时同意的具体版本会被记录；如对内容有疑问，可通过站内「反馈与举报」联系管理员。
        </p>
        <div className="mt-3.5 flex flex-wrap items-center gap-3 text-[12.5px]">
          <Link
            href={other.path}
            className="text-[var(--flame)] underline decoration-[var(--flame)]/30 underline-offset-4 transition hover:decoration-[var(--flame)]"
          >
            阅读{other.short}
          </Link>
          <span className="text-[var(--hair-strong)]">·</span>
          <Link href="/register" className="text-[var(--ash)] transition hover:text-[var(--mist)]">
            返回注册
          </Link>
          <Link href="/" className="text-[var(--ash)] transition hover:text-[var(--mist)]">
            回到首页
          </Link>
        </div>
      </div>
    </article>
  );
}
