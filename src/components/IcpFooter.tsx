// 备案号：环境变量优先，但必须有一个兜底。
// NEXT_PUBLIC_ICP 是构建期变量，.env 又不进仓库；部署机上漏配时，
// 所有页面的备案号会一起消失。备案属于合规信息，不能因为漏配就整块不见。
const DEFAULT_ICP = '陕ICP备2024039764号-1';

export default function IcpFooter({ className = '' }: { className?: string }) {
  const icp = (process.env.NEXT_PUBLIC_ICP || '').trim() || DEFAULT_ICP;

  return (
    <a
      href="https://beian.miit.gov.cn/"
      target="_blank"
      rel="noopener noreferrer"
      className={`text-xs text-ash/80 hover:text-flame transition ${className}`}
    >
      {icp}
    </a>
  );
}
