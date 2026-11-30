import { Suspense } from 'react';
import { connection } from 'next/server';
import TacitQuizPage from '@/components/TacitQuizPage';

// 默契测验分享页：/tacit/[token]
// 链接直接发给对方即可打开；token 属于运行时数据，放进 Suspense 里读，
// 否则构建 / 预渲染阶段会因读取 params 报 blocking-prerender 警告。
export default function TacitPage({ params }: { params: Promise<{ token: string }> }) {
  return (
    <Suspense fallback={<PageFallback />}>
      <TacitEntry params={params} />
    </Suspense>
  );
}

async function TacitEntry({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  return <TacitQuizPage token={token} />;
}

function PageFallback() {
  return (
    <div className="night-ui night-shell flex min-h-dvh items-center justify-center text-sm text-ash">
      正在打开测验…
    </div>
  );
}
