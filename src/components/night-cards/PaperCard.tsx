'use client';

// 模板二「宣纸」：米色纸面 + 墨色字，居中排版，右下角一方朱印。
// 与其它三套暗色模板形成明暗对比，适合发朋友圈那种安静一点的图。

import { SANS, SERIF, splitQuote, summaryText, type NightCardData } from './shared';

const PAPER = '#F4EDE0';
const INK = '#2C2823';
const INK_SOFT = '#6E6353';
const INK_MUTED = '#9A8A70';
const SEAL = '#B24A33';

export default function PaperCard({
  data,
  svgRef,
}: {
  data: NightCardData;
  svgRef: (el: SVGSVGElement | null) => void;
}) {
  const { people, messages, line, dateLabel, nextLabel } = data;
  const quoteRows = splitQuote(line, 14);
  const QUOTE_LINE = 44;

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 600 800"
      role="img"
      aria-label={`今日提灯 ${people} 人。${line} ${nextLabel}`}
      className="block h-full w-full"
    >
      <defs>
        <radialGradient id="nc-paper-wash" cx="50%" cy="0%" r="80%">
          <stop offset="0" stopColor="#FFF9EE" />
          <stop offset="0.55" stopColor={PAPER} />
          <stop offset="1" stopColor="#EADFCB" />
        </radialGradient>
        <linearGradient id="nc-paper-shade" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#000000" stopOpacity="0.04" />
          <stop offset="0.45" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.07" />
        </linearGradient>
      </defs>

      <rect width="600" height="800" fill="url(#nc-paper-wash)" />
      <rect width="600" height="800" fill="url(#nc-paper-shade)" />

      {/* 纸面上的细框与四角短线，像一张裁好的信笺 */}
      <rect x="28" y="28" width="544" height="744" fill="none" stroke="#C9B593" strokeOpacity="0.55" />
      <rect x="36" y="36" width="528" height="728" fill="none" stroke="#C9B593" strokeOpacity="0.22" />
      <path d="M28 76 L28 28 L76 28" fill="none" stroke="#8C7A5E" strokeOpacity="0.45" strokeWidth="1.5" />
      <path d="M524 772 L572 772 L572 724" fill="none" stroke="#8C7A5E" strokeOpacity="0.45" strokeWidth="1.5" />

      {/* 页眉 */}
      <text x="64" y="86" fontFamily={SANS} fontSize="14" letterSpacing="4" fill="#8C7A5E">
        今日提灯
      </text>
      <text x="536" y="86" textAnchor="end" fontFamily={SANS} fontSize="13" fill={INK_MUTED}>
        {dateLabel}
      </text>
      <line x1="64" y1="108" x2="536" y2="108" stroke="#8C7A5E" strokeOpacity="0.28" />

      {/* 人数 */}
      <text x="64" y="248" fontFamily={SERIF} fontSize="132" fill={INK}>
        {people}
        <tspan fontFamily={SANS} fontSize="26" fill={INK_SOFT} dx="10" dy="-10">
          人
        </tspan>
      </text>
      <text x="66" y="290" fontFamily={SANS} fontSize="15" fill={INK_SOFT}>
        {summaryText(people, messages)}
      </text>
      <line x1="64" y1="322" x2="536" y2="322" stroke="#8C7A5E" strokeOpacity="0.22" />

      {/* 今日热梗：居中双栏，留给文案本身 */}
      <text x="64" y="368" fontFamily={SANS} fontSize="13" letterSpacing="4" fill={INK_MUTED}>
        今日热梗
      </text>
      {quoteRows.map((row, i) => (
        <text
          key={i}
          x="300"
          y={426 + i * QUOTE_LINE}
          textAnchor="middle"
          fontFamily={SERIF}
          fontSize="30"
          fill="#35302A"
        >
          {row}
        </text>
      ))}

      {/* 朱印：两字竖排，落在右下角 */}
      <g>
        <rect x="476" y="530" width="66" height="66" rx="7" fill={SEAL} />
        <rect
          x="482"
          y="536"
          width="54"
          height="54"
          rx="4"
          fill="none"
          stroke="#F6E9DC"
          strokeOpacity="0.55"
        />
        <text
          x="509"
          y="560"
          textAnchor="middle"
          fontFamily={SERIF}
          fontSize="18"
          fill="#F8EEE2"
        >
          萤
        </text>
        <text
          x="509"
          y="582"
          textAnchor="middle"
          fontFamily={SERIF}
          fontSize="18"
          fill="#F8EEE2"
        >
          火
        </text>
      </g>

      {/* 页脚 */}
      <line x1="64" y1="616" x2="536" y2="616" stroke="#8C7A5E" strokeOpacity="0.22" />
      <text x="64" y="678" fontFamily={SERIF} fontSize="34" fill="#8A4B34">
        {nextLabel}
      </text>
      <text x="64" y="710" fontFamily={SANS} fontSize="15" fill={INK_SOFT}>
        下班之后，各自归林
      </text>
      <text
        x="300"
        y="766"
        textAnchor="middle"
        fontFamily={SANS}
        fontSize="12"
        letterSpacing="2.4"
        fill={INK_MUTED}
      >
        萤火虫 · 限时提灯
      </text>
    </svg>
  );
}
