'use client';

import ThemeToggle from './ThemeToggle';
import NightCard from './NightCard';
import IcpFooter from './IcpFooter';

type CardData = {
  people: number;
  messages: number;
  line: string;
  dateLabel: string;
};

type Props = {
  card: CardData | null;
  nextLabel: string;
  workStart: string;
  workEnd: string;
};

// 装饰萤火：固定公式生成，避免服务端与客户端随机值不一致导致水合报错。
// 上半屏加密、下半屏留白，视线会自然落到卡片上。
const FIREFLIES = Array.from({ length: 30 }).map((_, i) => ({
  left: `${(i * 37.3 + 4) % 100}%`,
  top: `${(i * 61.7 + 3) % 86}%`,
  delay: `${((i * 43) % 360) / 100}s`,
  size: 3 + ((i * 5) % 4),
  opacity: 0.18 + ((i * 17) % 46) / 100,
}));

export default function NightScreen({ card, nextLabel, workStart, workEnd }: Props) {
  return (
    <div
      className="disabled-overlay ff-night absolute inset-0 z-50 overflow-y-auto text-mist"
      role="region"
      aria-label="下班时间"
    >
      {/* 背景：三层呼吸光斑，周期互质，永远不会同时亮到最满 */}
      <div className="ff-night__glow" aria-hidden="true">
        <span className="ff-night__orb ff-night__orb--a" />
        <span className="ff-night__orb ff-night__orb--b" />
        <span className="ff-night__orb ff-night__orb--c" />
      </div>

      {/* 呼吸萤火：沿用首页那套闪烁节奏 */}
      <div className="firefly-field ff-night__flies" aria-hidden="true">
        {FIREFLIES.map((f, i) => (
          <span
            key={i}
            className="ff-night__fly firefly-glow"
            style={{
              left: f.left,
              top: f.top,
              width: f.size,
              height: f.size,
              opacity: f.opacity,
              animationDelay: f.delay,
            }}
          />
        ))}
      </div>

      {/* 主题切换：遮罩盖住了聊天页顶栏，这里单独给一个入口 */}
      <div className="ff-night__actions">
        <ThemeToggle />
      </div>

      <div className="relative z-10 flex min-h-full flex-col items-center justify-center px-4 py-3">
        <div className="ff-night__stage">
          <span className="ff-night__halo" aria-hidden="true" />
          {card ? (
            <NightCard
              people={card.people}
              messages={card.messages}
              line={card.line}
              dateLabel={card.dateLabel}
              nextLabel={nextLabel}
            />
          ) : (
            <div
              className="aspect-[3/4] w-[min(88vw,342px)] animate-pulse rounded-[26px] bg-panel-2/80 ring-1 ring-hair sm:w-[392px] lg:w-[min(460px,56vh)]"
              aria-hidden="true"
            />
          )}
        </div>

        {/* 卡片下方：呼吸萤火（高度约等于两行说明） + 左对齐的两行文字 */}
        <div className="ff-night__foot">
          <div className="ff-night__emblem firefly-glow" aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" width={48} height={48} className="h-full w-full" />
          </div>
          <div className="ff-night__note">
            <p>
              工具仅限上班时间（{workStart}-{workEnd}）可用
            </p>
            <p>现在是下班时间，好好陪陪家人</p>
          </div>
        </div>

        {/* 下班屏同样是用户能看到的页面，备案号跟着一起展示 */}
        <div className="mt-4 text-center">
          <IcpFooter className="text-[11px] text-ash/70" />
        </div>
      </div>
    </div>
  );
}
