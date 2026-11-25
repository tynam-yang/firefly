'use client';

// 模板三「极光」：深靛蓝到墨绿的渐变，全部居中排版，
// 只剩数字、那句热梗和下次提灯时间，适合做手机锁屏。

import { SANS, SERIF, splitQuote, summaryText, type NightCardData } from './shared';

const MINT = '#8FE3CF';
const TEXT = '#EAF7F2';

const SPARKS = [
  [96, 176, 1.6, 0.5],
  [138, 232, 1.1, 0.3],
  [62, 300, 1.3, 0.34],
  [520, 196, 1.4, 0.4],
  [552, 268, 1.1, 0.26],
  [486, 320, 1.7, 0.44],
  [452, 700, 1.2, 0.22],
  [112, 690, 1.5, 0.3],
] as const;

export default function AuroraCard({
  data,
  svgRef,
}: {
  data: NightCardData;
  svgRef: (el: SVGSVGElement | null) => void;
}) {
  const { people, messages, line, dateLabel, nextLabel } = data;
  const quoteRows = splitQuote(line, 16);
  const QUOTE_LINE = 46;
  // 两行文案时整体上移半行，让「热梗 → 下次提灯」两段之间的留白始终均匀
  const quoteStart = 520 - ((quoteRows.length - 1) * QUOTE_LINE) / 2;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 600 800"
      role="img"
      aria-label={`今日提灯 ${people} 人。${line} ${nextLabel}`}
      className="block h-full w-full"
    >
      <defs>
        <linearGradient id="nc-aurora-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0A1024" />
          <stop offset="0.5" stopColor="#0F1F35" />
          <stop offset="1" stopColor="#0B2B2B" />
        </linearGradient>
        <radialGradient id="nc-aurora-mint" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor={MINT} stopOpacity="0.22" />
          <stop offset="1" stopColor={MINT} stopOpacity="0" />
        </radialGradient>
        <radialGradient id="nc-aurora-violet" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#7C6CF0" stopOpacity="0.2" />
          <stop offset="1" stopColor="#7C6CF0" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect width="600" height="800" fill="url(#nc-aurora-bg)" />
      <ellipse cx="300" cy="110" rx="320" ry="230" fill="url(#nc-aurora-mint)" />
      <ellipse cx="520" cy="740" rx="280" ry="220" fill="url(#nc-aurora-violet)" />

      {/* 极光弧线：两道同心圆，不抢文字 */}
      <circle cx="300" cy="352" r="212" fill="none" stroke={MINT} strokeOpacity="0.055" />
      <circle cx="300" cy="352" r="150" fill="none" stroke={MINT} strokeOpacity="0.04" />

      {SPARKS.map(([x, y, r, o], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r * 4} fill={MINT} opacity={o * 0.14} />
          <circle cx={x} cy={y} r={r} fill={MINT} opacity={o} />
        </g>
      ))}

      {/* 页眉 */}
      <text
        x="300"
        y="92"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="12"
        letterSpacing="6"
        fill={MINT}
        opacity="0.6"
      >
        FIREFLY
      </text>
      <text
        x="300"
        y="118"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="12.5"
        letterSpacing="1.5"
        fill="#7E9C98"
      >
        {dateLabel}
      </text>

      {/* 人数 */}
      <text
        x="300"
        y="330"
        textAnchor="middle"
        fontFamily={SERIF}
        fontSize="132"
        fill="#F2FCF8"
      >
        {people}
        <tspan fontFamily={SANS} fontSize="24" fill={MINT} dx="8" dy="-8" fillOpacity="0.85">
          人
        </tspan>
      </text>
      <text
        x="300"
        y="372"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="14"
        fill="#9AB9B4"
      >
        {summaryText(people, messages)}
      </text>

      <line x1="240" y1="404" x2="360" y2="404" stroke={MINT} strokeOpacity="0.24" />

      {/* 今日热梗 */}
      {quoteRows.map((row, i) => (
        <text
          key={i}
          x="300"
          y={quoteStart + i * QUOTE_LINE}
          textAnchor="middle"
          fontFamily={SERIF}
          fontSize="30"
          fill={TEXT}
        >
          {row}
        </text>
      ))}

      {/* 底部 */}
      <text
        x="300"
        y="650"
        textAnchor="middle"
        fontFamily={SERIF}
        fontSize="32"
        fill={MINT}
      >
        {nextLabel}
      </text>
      <text
        x="300"
        y="684"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="13"
        letterSpacing="1.2"
        fill="#8AA5A0"
      >
        下班之后，各自归林
      </text>
      <text
        x="300"
        y="752"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="12"
        letterSpacing="3"
        fill="#7FA9A0"
        opacity="0.65"
      >
        萤火虫 · 限时提灯
      </text>
    </svg>
  );
}
