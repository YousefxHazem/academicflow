import { ResponsiveContainer, LineChart, Line, AreaChart, Area, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell, ReferenceLine, LabelList } from 'recharts';
import { label, fmtShort } from '../format';
import { usePrefs } from '../prefs/prefs';

// Categorical order validated for colour-vision deficiency (blue, amber, violet, green).
// Categorical order validated for colour-vision deficiency (amber, blue, green, violet).
export const SERIES = ['#E8960C', '#2F6FB0', '#3E9E5A', '#8B6CC9'];
const FONT = 'Readex Pro, sans-serif';
let GRID = '#E6EBF2', AXIS = '#C9D0D9', TICK = { fontSize: 12, fill: '#5B6B86', fontFamily: FONT }, INK = '#1C2B4A', MUTED = '#5B6B86';
// Charts re-read their colours when the theme changes.
function useChartTheme() {
  const { theme } = usePrefs();
  const dark = theme === 'dark';
  GRID = dark ? '#25324A' : '#E6EBF2'; AXIS = dark ? '#3A4A64' : '#C9D0D9'; INK = dark ? '#E7EDF6' : '#1C2B4A'; MUTED = dark ? '#A3B0C4' : '#5B6B86';
  TICK = { fontSize: 12, fill: MUTED, fontFamily: FONT };
  return dark;
}
const SPARE = '#2F6FB0', SHORT = '#E5484D';
const short = (d) => fmtShort(`${d}T12:00:00Z`);

function Tip({ active, payload, label: l, unit = '', fmt }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: 'var(--sf)', border: '1.5px solid var(--ln)', borderRadius: 10, padding: '8px 10px', fontSize: 13, fontFamily: FONT, minWidth: 150, color: 'var(--ink)', boxShadow: 'var(--shadow)' }}>
      <div style={{ color: 'var(--mu)', marginBottom: 4 }}>{l}</div>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ display: 'flex', alignItems: 'center', gap: 8, justifyContent: 'space-between' }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span style={{ width: 10, height: 3, background: p.color || p.payload.fill, display: 'inline-block', borderRadius: 2 }} />
            <span style={{ color: 'var(--mu)' }}>{p.name}</span>
          </span>
          <b style={{ color: 'var(--ink)', fontVariantNumeric: 'tabular-nums' }}>{fmt ? fmt(p.value) : `${p.value}${unit}`}</b>
        </div>
      ))}
    </div>
  );
}

export function Legend({ items }) {
  const { t } = usePrefs();
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 18px', fontSize: 13, color: 'var(--mu)', padding: '2px 0 10px' }}>
      {items.map(([name, color, kind]) => (
        <span key={name} style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
          <span style={kind === 'box'
            ? { width: 10, height: 10, background: color, borderRadius: 2, display: 'inline-block' }
            : { width: 18, height: 3, background: color, borderRadius: 2, display: 'inline-block' }} />
          {t(name)}
        </span>
      ))}
    </div>
  );
}

const EndDot = (color) => (props) => {
  const { cx, cy, index, points } = props;
  const last = (points?.length ?? 0) - 1;
  if (index !== last || cx == null) return null;
  return <circle cx={cx} cy={cy} r={4.5} fill={color} stroke="#fff" strokeWidth={2} />;
};

export function TrendChart({ series, height = 270, target = 90, highlight = 0, yMin }) {
  useChartTheme();
  // series: [{ name, points: [{ date, rate }] }]
  const dates = series[0]?.points.map((p) => p.date) || [];
  const rows = dates.map((d, i) => Object.fromEntries([['date', short(d)], ...series.map((s) => [s.name, s.points[i]?.rate ?? null])]));
  const vals = series.flatMap((s) => s.points.map((p) => p.rate)).filter((v) => v != null && v > 0);
  const lo = yMin ?? Math.max(0, Math.floor((Math.min(target, ...vals) - 5) / 5) * 5);
  const ticks = []; for (let v = lo; v <= 100; v += lo >= 60 ? 5 : 25) ticks.push(v);
  const last = rows.length ? rows[rows.length - 1].date : null;
  const one = series.length === 1;
  return (
    <>
      {!one && <Legend items={series.map((s, i) => [s.name, SERIES[i % SERIES.length]])} />}
      <div className="chart">
        <ResponsiveContainer width="100%" height={height}>
          <LineChart data={rows} margin={{ top: 14, right: 28, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} vertical={false} />
            <XAxis dataKey="date" tick={TICK} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={24} reversed={document.documentElement.dir === 'rtl'} />
            <YAxis domain={[lo, 100]} ticks={ticks} tickFormatter={(v) => `${v}%`} tick={TICK} tickLine={false} axisLine={false} width={46} orientation={document.documentElement.dir === 'rtl' ? 'right' : 'left'} />
            <Tooltip content={<Tip unit="%" />} cursor={{ stroke: AXIS, strokeWidth: 1 }} />
            {target != null && <ReferenceLine y={target} stroke={INK} strokeDasharray="6 5" strokeWidth={1.5} label={{ value: `${target}%`, position: 'insideTopLeft', fill: INK, fontSize: 12.5, fontWeight: 600, fontFamily: FONT }} />}
            {last && <ReferenceLine x={last} stroke="#E5484D" strokeWidth={1.5} />}
            {series.map((s, i) => (
              <Line isAnimationActive={false} key={s.name} type="linear" dataKey={s.name} stroke={SERIES[i % SERIES.length]} strokeWidth={i === highlight ? 3.5 : 2.2} strokeOpacity={i === highlight || one ? 1 : 0.85}
                dot={EndDot(SERIES[i % SERIES.length])} activeDot={{ r: 4.5, stroke: '#fff', strokeWidth: 2 }} connectNulls />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

const labelWidth = (names) => Math.min(190, Math.max(...names.map((n) => String(n).length)) * 8 + 22);
export const BALANCE_KEY = [['Spare working units', SPARE, 'box'], ['Shortage', SHORT, 'box']];
const fmtBal = (v) => (v > 0 ? `+${v}` : v < 0 ? `−${-v}` : '0');

// Horizontal bars, one series. Values are written at the bar tips, so no value axis is drawn.
// `rows` lets two charts placed side by side share the same height and bar spacing.
export function CountBars({ data, rows: minRows = 0, color }) {
  useChartTheme();
  const { t } = usePrefs();
  const rows = data.map((d) => ({ name: t(label(d.key)), count: d.count }));
  const n = Math.max(rows.length, minRows);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <div className="chart">
      <ResponsiveContainer width="100%" height={n * 38 + 8}>
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 36, left: 0, bottom: 4 }} barCategoryGap={0} maxBarSize={18}>
          <XAxis type="number" hide domain={[0, max]} reversed={document.documentElement.dir === 'rtl'} />
          <YAxis type="category" dataKey="name" width={labelWidth(rows.map((r) => r.name))} tick={{ ...TICK, fill: INK, fontSize: 13 }} tickLine={false} axisLine={{ stroke: AXIS }} interval={0} orientation={document.documentElement.dir === 'rtl' ? 'right' : 'left'} />
          <Tooltip content={<Tip />} cursor={{ fill: 'var(--sf3)' }} />
          <Bar isAnimationActive={false} dataKey="count" name={t('Count')} fill={color || SERIES[1]} barSize={18} radius={[0, 4, 4, 0]}>
            <LabelList dataKey="count" position="right" offset={8} style={{ fontSize: 13, fill: INK, fontWeight: 600, fontFamily: FONT }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// Diverging horizontal bars around a zero line: spare working units (blue) to the right, shortage (amber) to the left.
// For small multiples pass the same `range`, `names` and `rows` to every chart so the zero lines and bar spacing line up.
export function BalanceBars({ data, legend = true, range, names, rows = 0 }) {
  useChartTheme();
  const lo = range ? range[0] : Math.min(0, ...data.map((d) => d.balance));
  const hi = range ? range[1] : Math.max(0, ...data.map((d) => d.balance));
  const span = Math.max(1, hi - lo);
  const pad = span * 0.12;
  return (
    <>
      {legend && <Legend items={BALANCE_KEY} />}
      <div className="chart">
        <ResponsiveContainer width="100%" height={Math.max(data.length, rows) * 40 + 12}>
          <BarChart data={data} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 4 }} barCategoryGap={0}>
            <XAxis type="number" hide domain={[lo - (lo < 0 ? pad : 0), hi + (hi > 0 ? pad : 0)]} />
            <YAxis type="category" dataKey="name" width={labelWidth(names || data.map((d) => d.name))} tick={{ ...TICK, fill: INK, fontSize: 13 }} tickLine={false} axisLine={false} interval={0} orientation={document.documentElement.dir === 'rtl' ? 'right' : 'left'} />
            <Tooltip content={<Tip fmt={(v) => (v < 0 ? `${-v} short` : `${v} spare`)} />} cursor={{ fill: 'var(--sf3)' }} />
            <ReferenceLine x={0} stroke={AXIS} strokeWidth={1.5} />
            <Bar isAnimationActive={false} dataKey="balance" name="Balance" barSize={18}>
              {data.map((d, i) => <Cell key={i} fill={d.balance < 0 ? SHORT : SPARE} radius={d.balance < 0 ? [4, 0, 0, 4] : [0, 4, 4, 0]} />)}
              <LabelList dataKey="balance" content={({ x, y, width, height, value }) => {
                const left = Math.min(x, x + width), right = Math.max(x, x + width);
                return <text x={value < 0 ? left - 7 : right + 7} y={y + height / 2 + 4.5} textAnchor={value < 0 ? 'end' : 'start'} fontSize={13} fontWeight={600} fill={INK} fontFamily={FONT}>{fmtBal(value)}</text>;
              }} />
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  );
}

// Small multiples: one compact chart per institution on the same 0 to 100% scale.
export function TrendSmall({ series }) {
  useChartTheme();
  return (
    <div className="small-multiples">
      {series.map((s, i) => {
        const color = SERIES[i % SERIES.length];
        const rows = s.points.map((p) => ({ date: short(p.date), [s.name]: p.rate }));
        const vals = s.points.map((p) => p.rate).filter((v) => v != null);
        const last = vals[vals.length - 1];
        const low = Math.min(...vals);
        return (
          <div className="sm-cell" key={s.name}>
            <div className="sm-head">
              <span className="sm-name"><span className="sm-key" style={{ background: color }} />{s.name}</span>
              <span className="sm-val">{s.avg != null ? `${s.avg}%` : ''}<small>average</small></span>
            </div>
            <div className="sm-note">Latest {last}% · lowest {low}%</div>
            <ResponsiveContainer width="100%" height={130}>
              <AreaChart data={rows} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                <CartesianGrid stroke={GRID} vertical={false} />
                <XAxis dataKey="date" tick={{ ...TICK, fontSize: 11 }} tickLine={false} axisLine={{ stroke: AXIS }} interval="preserveStartEnd" minTickGap={40} />
                <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v) => `${v}%`} tick={{ ...TICK, fontSize: 11 }} tickLine={false} axisLine={false} width={38} />
                <Tooltip content={<Tip unit="%" />} cursor={{ stroke: AXIS, strokeWidth: 1 }} />
                <Area isAnimationActive={false} type="linear" dataKey={s.name} stroke={color} strokeWidth={2} fill={color} fillOpacity={0.1} dot={EndDot(color)} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        );
      })}
    </div>
  );
}
