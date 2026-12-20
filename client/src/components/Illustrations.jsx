// Small hand-drawn style illustrations in the brand colours, used on sign-in and empty states.
const S = { fill: 'none', stroke: '#1C2B4A', strokeWidth: 2.5, strokeLinejoin: 'round', strokeLinecap: 'round' };

export function Notebook({ width = 420 }) {
  return (
    <svg width={width} viewBox="0 0 420 300" {...S} aria-hidden="true" style={{ maxWidth: '100%', height: 'auto' }}>
      <ellipse cx="210" cy="272" rx="170" ry="14" fill="#16223A" stroke="none" />
      <g transform="rotate(-6 210 150)">
        <rect x="70" y="50" width="280" height="200" rx="10" fill="#FFFFFF" strokeWidth="3" />
        <path d="M210 50v200" strokeWidth="3" />
        <g stroke="#DCE8F3" strokeWidth="2"><path d="M86 90h108M86 114h108M86 138h108M86 162h108M86 186h108M226 90h108M226 114h108M226 138h108M226 162h108M226 186h108" /></g>
        <rect x="226" y="66" width="56" height="16" rx="4" fill="#FFE45C" stroke="none" />
        <path d="M90 96h70M90 120h90M90 144h50" stroke="#6FA8DC" strokeWidth="4" />
        <path d="M232 120l12 12 22-26" stroke="#1F7A4D" strokeWidth="5" />
        <path d="M232 168h80" stroke="#E5484D" strokeWidth="4" />
        <g fill="#F1F4F8">{[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x="200" y={64 + i * 26} width="20" height="9" rx="4.5" />)}</g>
      </g>
      <g transform="rotate(38 330 120)">
        <rect x="300" y="40" width="22" height="150" rx="4" fill="#FFE45C" strokeWidth="3" />
        <path d="M300 190l11 26 11-26z" fill="#F6D9B0" strokeWidth="3" />
        <path d="M308 206l3 10 3-10z" fill="#1C2B4A" />
        <rect x="300" y="40" width="22" height="18" rx="4" fill="#E5484D" strokeWidth="3" />
      </g>
      <circle cx="60" cy="70" r="7" fill="#7BC47F" stroke="none" />
      <rect x="360" y="230" width="14" height="14" rx="3" fill="#B39DDB" stroke="none" transform="rotate(20 367 237)" />
      <path d="M40 190l10-10M380 60l12 4" stroke="#6FA8DC" />
    </svg>
  );
}

const ART = {
  envelope: (
    <svg width="170" height="122" viewBox="0 0 170 122" {...S}><ellipse cx="85" cy="112" rx="62" ry="7" fill="var(--ln2)" stroke="none" />
      <path d="M30 46h110v58H30z" fill="#fff" /><path d="M30 46l55 34 55-34" fill="#FFF6BF" /><path d="M48 36h74v30H48z" fill="#fff" />
      <path d="M58 48l10 10 18-20" stroke="#1F7A4D" strokeWidth="4" /><circle cx="140" cy="26" r="6" fill="#FFE45C" /><path d="M20 26l6 6M152 66l8 2" stroke="#6FA8DC" /></svg>
  ),
  notebook: (
    <svg width="150" height="118" viewBox="0 0 150 118" {...S}><ellipse cx="75" cy="108" rx="56" ry="7" fill="var(--ln2)" stroke="none" />
      <rect x="28" y="16" width="86" height="84" rx="6" fill="#fff" /><path d="M42 36h56M42 50h56M42 64h40" stroke="#C9D8EA" />
      <path d="M28 16v84" stroke="#E5484D" /><path d="M100 84l26-26 8 8-26 26-11 3z" fill="#FFE45C" /><circle cx="128" cy="22" r="5" fill="#7BC47F" stroke="none" /></svg>
  ),
  calendar: (
    <svg width="150" height="118" viewBox="0 0 150 118" {...S}><ellipse cx="75" cy="108" rx="56" ry="7" fill="var(--ln2)" stroke="none" />
      <rect x="30" y="20" width="90" height="80" rx="8" fill="#fff" /><path d="M30 42h90" /><rect x="30" y="20" width="90" height="22" rx="8" fill="#B39DDB" />
      <path d="M52 12v16M98 12v16" /><rect x="46" y="54" width="14" height="12" rx="3" fill="#FFE45C" stroke="none" /><path d="M70 60h34M50 80h54" stroke="#C9D8EA" /></svg>
  ),
  wrench: (
    <svg width="150" height="118" viewBox="0 0 150 118" {...S}><ellipse cx="75" cy="108" rx="56" ry="7" fill="var(--ln2)" stroke="none" />
      <rect x="34" y="18" width="82" height="82" rx="10" fill="#fff" /><path d="M58 46l12 12 24-26" stroke="#1F7A4D" strokeWidth="4" /><path d="M50 76h50M50 88h32" stroke="#C9D8EA" />
      <circle cx="124" cy="22" r="6" fill="#F59E62" stroke="none" /></svg>
  ),
  books: (
    <svg width="150" height="118" viewBox="0 0 150 118" {...S}><ellipse cx="75" cy="108" rx="56" ry="7" fill="var(--ln2)" stroke="none" />
      <rect x="30" y="34" width="22" height="68" rx="3" fill="#6FA8DC" /><rect x="54" y="24" width="22" height="78" rx="3" fill="#7BC47F" />
      <rect x="80" y="40" width="22" height="62" rx="3" fill="#FFE45C" transform="rotate(-10 91 71)" /><path d="M110 36l12 6M114 24l6-6" stroke="#E5484D" /></svg>
  ),
  pencil: (
    <svg width="44" height="44" viewBox="0 0 44 44" fill="none" aria-hidden="true"><rect x="8" y="6" width="26" height="32" rx="3" fill="#FFE45C" stroke="#1C2B4A" strokeWidth="2" /><path d="M14 14h14M14 20h14M14 26h9" stroke="#1C2B4A" strokeWidth="2" strokeLinecap="round" /><path d="M30 30l8-8 3 3-8 8-4 1z" fill="#E5484D" stroke="#1C2B4A" strokeWidth="2" strokeLinejoin="round" /></svg>
  ),
};
export function Illustration({ name }) { return <span aria-hidden="true">{ART[name] || ART.notebook}</span>; }
