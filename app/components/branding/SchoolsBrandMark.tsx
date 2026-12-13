export default function SchoolsBrandMark({
  size,
  className,
  accent = false,
}: {
  size: number;
  className?: string;
  accent?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
    >
      <rect x="1.5" y="1.5" width="97" height="97" rx="19" fill="#fff" stroke="#dde4e9" className={`fill-white dark:fill-black ${accent ? "" : "stroke-[#dde4e9] dark:stroke-[#303030]"}`} style={accent ? { stroke: "var(--primary-color, #2563eb)" } : undefined} />
      <polyline points="72,24 32,24 26,35" stroke="#FFB51A" strokeWidth="10.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="26,35 26,43 36,50" stroke="#0872C5" strokeWidth="10.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="36,50 64,50 74,58" stroke="#70C849" strokeWidth="10.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <polyline points="74,58 74,70 65,76 26,76" stroke="#00B6A3" strokeWidth="10.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
