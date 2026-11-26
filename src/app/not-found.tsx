import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-indigo-950 via-purple-950 to-indigo-900 text-center px-6">
      <div className="text-6xl mb-4">🌙</div>
      <h1 className="text-3xl font-bold text-white mb-2">这里没有景天</h1>
      <p className="text-indigo-200 mb-8">页面走丢了，或者它已经下班打烊</p>
      <Link
        href="/"
        className="px-6 py-3 rounded-full bg-gradient-to-r from-yellow-300 to-amber-400 text-indigo-950 font-semibold hover:shadow-lg hover:shadow-amber-400/30 transition-all"
      >
        回到首页
      </Link>
    </div>
  );
}
