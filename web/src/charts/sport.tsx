import {
  Bar,
  BarChart,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";
import { formatPace, formatShortDay } from "../lib/format";
import type { PacePoint } from "../lib/training";

type Tip = TooltipContentProps<ValueType, NameType>;
const month = new Intl.DateTimeFormat("fr-FR", { month: "short" });
const axis = { fill: "var(--label-2)", fontSize: 12 };

/** Pace at equal heart rate: one dot per run, the 4-week trend as a line. Faster is up. */
export function PaceChart({ points, height = 190, bare = false }: { points: PacePoint[]; height?: number; bare?: boolean }) {
  const data = points.map((p) => ({ ...p, x: p.date.getTime() }));
  const [first, last] = [data[0].x, data[data.length - 1].x];
  const ticks: number[] = [];
  for (let d = new Date(points[0].date.getFullYear(), points[0].date.getMonth() + 1, 1); d.getTime() < last; d = new Date(d.getFullYear(), d.getMonth() + 1, 1))
    ticks.push(d.getTime());
  // One run far off (ill, on holiday) must not flatten the others.
  const paces = data.flatMap((p) => [p.pace, p.trend]).sort((a, b) => a - b);
  const [low, high] = [paces[Math.floor(paces.length * 0.03)], paces[Math.ceil(paces.length * 0.97) - 1]];
  const bounds: [number, number] = [Math.floor((low - 5) / 10) * 10, Math.ceil((high + 5) / 10) * 10];

  const tip = ({ active, payload }: Tip) => {
    const p = payload?.[0]?.payload as PacePoint | undefined;
    if (!active || !p) return null;
    return (
      <div className="chart-tooltip">
        <span className="secondary">{formatShortDay(p.date)}</span>
        <b>{formatPace(p.pace)} /km</b>
        <span className="secondary">tendance {formatPace(p.trend)}</span>
      </div>
    );
  };
  return (
    <div
      className="chart"
      style={{ height }}
      role="img"
      aria-label={`Allure à fréquence cardiaque égale, de ${formatPace(data[0].trend)} à ${formatPace(data[data.length - 1].trend)} par kilomètre`}
    >
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }}>
          <XAxis
            dataKey="x"
            type="number"
            domain={[first, last]}
            ticks={ticks}
            tickFormatter={(t) => month.format(new Date(t)).replace(".", "")}
            axisLine={false}
            tickLine={false}
            tick={axis}
            hide={bare}
          />
          <YAxis
            reversed
            orientation="right"
            width={40}
            domain={bounds}
            allowDataOverflow
            ticks={graduations(...bounds, [10, 15, 30, 60], 4)}
            interval={0}
            tickFormatter={(v) => formatPace(v)}
            axisLine={false}
            tickLine={false}
            tick={axis}
            hide={bare}
          />
          <Tooltip content={tip} cursor={{ stroke: "var(--label-3)", strokeDasharray: "3 3" }} />
          <Scatter dataKey="pace" fill="var(--sport)" fillOpacity={0.35} isAnimationActive={false} />
          <Line
            dataKey="trend"
            type="monotone"
            stroke="var(--sport)"
            strokeWidth={2.5}
            dot={false}
            activeDot={{ r: 5, stroke: "var(--card)", strokeWidth: 2 }}
            animationDuration={700}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface VolumePoint {
  label: string;
  title: string;
  value: number;
  text: string;
}

/** One bar per week or month, the one in progress solid, the average of the others dashed. */
export function VolumeBars({ data, height = 170 }: { data: VolumePoint[]; height?: number }) {
  const past = data.slice(0, -1);
  const average = past.length ? past.reduce((s, d) => s + d.value, 0) / past.length : 0;
  const tip = ({ active, payload }: Tip) => {
    const p = payload?.[0]?.payload as VolumePoint | undefined;
    if (!active || !p) return null;
    return (
      <div className="chart-tooltip">
        <span className="secondary">{p.title}</span>
        <b>{p.text}</b>
      </div>
    );
  };
  return (
    <div className="chart" style={{ height }} role="img" aria-label={data.map((d) => `${d.title} : ${d.text}`).join(", ")}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap="22%">
          <XAxis dataKey="label" axisLine={false} tickLine={false} interval={data.length > 8 ? 1 : 0} tick={axis} />
          {average > 0 && <ReferenceLine y={average} stroke="var(--label-3)" strokeDasharray="4 4" />}
          <Tooltip content={tip} cursor={{ fill: "var(--fill)" }} />
          <Bar dataKey="value" radius={[4, 4, 0, 0]} maxBarSize={36} animationDuration={600}>
            {data.map((d, i) => (
              <Cell key={d.title} fill="var(--sport)" fillOpacity={i === data.length - 1 ? 1 : 0.4} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export interface CurvePoint {
  /** Minutes. */
  t: number;
  hr: number | null;
  pace: number | null;
  cad: number | null;
}

/** Round graduations inside [low, high], about `count` of them. */
function graduations(low: number, high: number, steps: number[], count: number): number[] {
  const step = steps.find((s) => (high - low) / s <= count) ?? steps[steps.length - 1];
  const out: number[] = [];
  for (let v = Math.ceil(low / step) * step; v <= high; v += step) out.push(v);
  return out;
}

/** One curve of a session. Several of them share the same cursor through `syncId`. */
export function SessionCurve({
  data,
  field,
  color,
  bands,
  reversed = false,
  format,
  height = 120,
}: {
  data: CurvePoint[];
  field: "hr" | "pace" | "cad";
  color: string;
  bands: [number, number][];
  reversed?: boolean;
  format: (v: number) => string;
  height?: number;
}) {
  const values = data.flatMap((p) => (p[field] === null ? [] : [p[field]!])).sort((a, b) => a - b);
  if (values.length < 10) return null;
  const low = values[Math.floor(values.length * 0.02)];
  const high = values[Math.ceil(values.length * 0.98) - 1];
  const pad = Math.max(2, (high - low) * 0.08);
  const domain: [number, number] = [Math.floor(low - pad), Math.ceil(high + pad)];
  const end = data[data.length - 1].t;
  const tip = ({ active, payload, label }: Tip) => {
    const v = payload?.[0]?.value;
    if (!active || v == null) return null;
    return (
      <div className="chart-tooltip">
        <span className="secondary">{Math.floor(Number(label))} min</span>
        <b>{format(Number(v))}</b>
      </div>
    );
  };
  return (
    <div className="chart session-curve" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} syncId="session" margin={{ top: 6, right: 4, bottom: 0, left: 4 }}>
          {bands.map(([from, to]) => (
            <ReferenceArea key={from} x1={from} x2={to} fill="var(--fill)" fillOpacity={1} stroke="none" ifOverflow="hidden" />
          ))}
          <XAxis
            dataKey="t"
            type="number"
            domain={["dataMin", "dataMax"]}
            ticks={graduations(0, end * 0.97, [5, 10, 15, 20, 30, 60], 5)}
            tickFormatter={(v) => `${Math.round(v)} min`}
            axisLine={false}
            tickLine={false}
            tick={axis}
          />
          <YAxis
            orientation="right"
            width={40}
            reversed={reversed}
            domain={domain}
            allowDataOverflow
            ticks={graduations(...domain, field === "pace" ? [5, 10, 15, 30, 60, 120] : [5, 10, 20, 50], 4)}
            interval={0}
            tickFormatter={(v) => format(v).split(" ")[0]}
            axisLine={false}
            tickLine={false}
            tick={axis}
          />
          <Tooltip content={tip} cursor={{ stroke: "var(--label-3)" }} />
          <Line
            dataKey={field}
            type="monotone"
            stroke={color}
            strokeWidth={2}
            dot={false}
            activeDot={{ r: 4, stroke: "var(--card)", strokeWidth: 2 }}
            isAnimationActive={false}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
