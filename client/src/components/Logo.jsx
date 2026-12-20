// Wordmark: "Academic" with "Flow" on a highlighter-yellow tab. Always left to right.
export default function Logo({ inverse = false, className = '' }) {
  return <span className={`logo ${inverse ? 'inverse' : ''} ${className}`} aria-label="AcademicFlow">Academic<b>Flow</b></span>;
}
export function LogoMark({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <rect x="4" y="4" width="40" height="40" rx="10" fill="#FFE45C" />
      <path d="M14 15h16M14 22h20M14 29h12" stroke="#1C2B4A" strokeWidth="3.5" strokeLinecap="round" />
      <path d="M30 34l8-8" stroke="#E5484D" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}
