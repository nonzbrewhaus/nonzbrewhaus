// Small server-rendered charts in the brand colors. Single series each (no legend needed);
// every bar has a hover tooltip (<title>) and the data is also listed in a table nearby.

const BROWN = "#3A2218";
const GRID = "rgba(58,34,24,.15)";

export function KpiTile({ label, value, delta, goodWhenDown = false, note }: {
  label: string;
  value: string;
  delta?: number | null;
  goodWhenDown?: boolean;
  note?: string;
}) {
  const has = delta !== undefined && delta !== null && Number.isFinite(delta);
  const up = has && delta! > 0;
  const flat = has && Math.abs(delta!) < 0.5;
  const good = has && !flat && (up !== goodWhenDown);
  return (
    <div className="rounded-2xl border-[1.5px] border-brown bg-[#FFF8F4] p-3">
      <dt className="text-xs font-semibold tracking-wider">{label.toUpperCase()}</dt>
      <dd className="font-serif text-2xl font-bold italic leading-tight">{value}</dd>
      {has ? (
        <p className={`text-xs font-semibold ${flat ? "" : good ? "text-green-800" : "text-red-800"}`}>
          {flat ? "● no change" : `${up ? "▲" : "▼"} ${Math.abs(delta!).toFixed(0)}%`} <span className="font-normal text-brown">vs previous</span>
        </p>
      ) : (
        <p className="text-xs">{note ?? (delta === null ? "– no earlier data" : "")}</p>
      )}
    </div>
  );
}

/** Vertical bars, one series. */
export function BarChart({ data, label, height = 160, format = (v: number) => String(Math.round(v)) }: {
  data: { label: string; value: number; tip: string }[];
  label: string;
  height?: number;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const w = 100 / Math.max(1, data.length);
  const step = Math.max(1, Math.ceil(data.length / 8)); // at most ~8 x-axis labels
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 100 ${height / 4}`} preserveAspectRatio="none" className="block w-full" style={{ height }} role="img" aria-label={label}>
        <line x1="0" x2="100" y1={height / 4 - 0.15} y2={height / 4 - 0.15} stroke={GRID} strokeWidth="0.3" vectorEffect="non-scaling-stroke" />
        {data.map((d, i) => {
          const h = (d.value / max) * (height / 4 - 1);
          return (
            <g key={i}>
              <rect x={i * w} y={0} width={w} height={height / 4} fill="transparent">
                <title>{d.tip}</title>
              </rect>
              {d.value > 0 && (
                <rect x={i * w + w * 0.18} y={height / 4 - h} width={w * 0.64} height={h} rx="0.6" fill={BROWN}>
                  <title>{d.tip}</title>
                </rect>
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex text-[11px]" aria-hidden>
        {data.map((d, i) => (
          <span key={i} className="flex-1 truncate text-center">{i % step === 0 ? d.label : ""}</span>
        ))}
      </div>
      <figcaption className="mt-1 text-xs">Highest: {format(max)} · hover a bar for details</figcaption>
    </figure>
  );
}

/** Horizontal bars with the value written at the end (readable without hover). */
export function HBars({ rows, label }: { rows: { label: string; value: number; display: string; sub?: string }[]; label: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-1.5" aria-label={label}>
      {rows.map((r, i) => (
        <li key={i} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-sm" title={`${r.label}: ${r.display}`}>
          <span className="truncate">{r.label}</span>
          <span className="h-3 rounded bg-brown/10">
            <span className="block h-3 rounded" style={{ width: `${Math.max(r.value > 0 ? 2 : 0, (r.value / max) * 100)}%`, background: BROWN }} />
          </span>
          <span className="text-right font-semibold tabular-nums">
            {r.display}
            {r.sub && <span className="ml-1 font-normal">{r.sub}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}
