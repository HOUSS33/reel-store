/** The Reel Store logo: a market basket with a play button (option B3). */
export function LogoMark({
  size = 28,
  color = "currentColor",
  knockout = "#ffffff",
  className,
}: {
  size?: number;
  color?: string;
  knockout?: string;
  className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={className}>
      <g transform="rotate(-9 32 36)">
        <path d="M13 27C13 6 51 6 51 27" fill="none" stroke={color} strokeWidth="4.5" strokeLinecap="round" />
        <rect x="4" y="24" width="56" height="9.8" rx="4.5" fill={color} />
        <path d="M9 33h46l-5 21a5 5 0 0 1-5 4H19a5 5 0 0 1-5-4z" fill={color} stroke={color} strokeWidth="2" strokeLinejoin="round" />
        <path d="M28.5 37.5v14l12-7z" fill={knockout} stroke={knockout} strokeWidth="2" strokeLinejoin="round" />
      </g>
    </svg>
  );
}

export function Logo({ size = 30, dark = false }: { size?: number; dark?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <LogoMark size={size} color={dark ? "#ffffff" : "#111111"} knockout={dark ? "#111111" : "#ffffff"} />
      <span
        className="font-display font-semibold tracking-[-0.03em] leading-none"
        style={{ fontSize: Math.round(size * 0.62), color: dark ? "#ffffff" : "#111111" }}
      >
        the reel store
      </span>
      <span className="sr-only">The Reel Store</span>
    </span>
  );
}
