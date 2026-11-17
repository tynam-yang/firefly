export default function IcpFooter({ className = '' }: { className?: string }) {
  const icp = process.env.NEXT_PUBLIC_ICP;
  if (!icp) return null;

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
