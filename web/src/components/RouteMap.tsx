import { MapTrifold } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Streams } from "../data/types";
import { decodePolyline, fitRoute, valueAlong } from "../lib/route-map";
import { Segmented } from "./Segmented";

const HEIGHT = 280;
const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
/** Slow to fast, one hue. */
const PACE_COLORS = [35, 55, 78, 100].map((p) => `color-mix(in srgb, var(--blue) ${p}%, var(--card))`);
const ZONE_COLORS = ["var(--z1)", "var(--z2)", "var(--z3)", "var(--z4)", "var(--z5)"];

/**
 * The route over an OpenStreetMap background, coloured by pace or heart rate. Closed
 * until asked for: opening it is what fetches the map images, and so tells their
 * server which area is being looked at.
 */
export function RouteMap({ streams, zoneBounds, reps }: { streams: Partial<Streams>; zoneBounds: number[]; reps: { startS: number }[] }) {
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<"pace" | "hr">("pace");
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open || !box.current) return;
    const observer = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [open]);

  const points = useMemo(() => decodePolyline(streams.poly ?? ""), [streams.poly]);
  const view = useMemo(() => (width && points.length > 1 ? fitRoute(points, width, HEIGHT) : null), [points, width]);
  const hasHr = !!streams.hr?.some((v) => v > 40);
  const curves = !!streams.d?.length && !!streams.v?.length;

  const parts = useMemo(() => {
    if (!view) return [];
    if (!curves) return [{ d: `M${view.path.map((p) => p.join(" ")).join("L")}`, color: "var(--sport)" }];
    // Smoothed, or the colour would flicker with the GPS.
    const smooth = (values: number[]) => values.map((_, i) => mean(values.slice(Math.max(0, i - 3), i + 4)));
    const raw = streams as Streams;
    const s = { ...raw, v: smooth(raw.v), hr: smooth(raw.hr ?? []) };
    const speeds = [...s.v].filter((v) => v > 1.4).sort((a, b) => a - b);
    const cuts = [0.25, 0.5, 0.75].map((q) => speeds[Math.floor(speeds.length * q)]);
    const colorAt = (share: number) => {
      if (by === "hr") return ZONE_COLORS[Math.max(0, zoneBounds.filter((b) => valueAlong(s, s.hr, share) >= b).length - 1)];
      return PACE_COLORS[cuts.filter((c) => valueAlong(s, s.v, share) >= c).length];
    };
    const out: { d: string; color: string }[] = [];
    for (let i = 1; i < view.path.length; i++) {
      const color = colorAt((view.along[i - 1] + view.along[i]) / 2);
      const last = out[out.length - 1];
      const [a, b] = [view.path[i - 1], view.path[i]];
      if (last?.color === color) last.d += `L${b[0]} ${b[1]}`;
      else out.push({ d: `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`, color });
    }
    return out;
  }, [view, streams, curves, by, zoneBounds]);

  const marks = useMemo(() => {
    if (!view || !curves || !streams.t?.length) return [];
    const total = streams.d![streams.d!.length - 1] || 1;
    return reps.map((r) => {
      let i = streams.t!.findIndex((t) => t >= r.startS);
      if (i < 0) i = streams.t!.length - 1;
      const share = streams.d![i] / total;
      const k = Math.max(
        0,
        view.along.findIndex((x) => x >= share),
      );
      return view.path[k];
    });
  }, [view, curves, streams, reps]);

  if (points.length < 2) return null;
  if (!open) {
    return (
      <button className="card more-button map-open" onClick={() => setOpen(true)}>
        <MapTrifold size={20} weight="fill" aria-hidden /> Voir le parcours
      </button>
    );
  }
  const [start, end] = view ? [view.path[0], view.path[view.path.length - 1]] : [null, null];
  return (
    <section className="section">
      <div className="section-header">
        <h2>Parcours</h2>
      </div>
      <div className="card map-card">
        {curves && hasHr && (
          <Segmented
            id="map-by"
            label="Couleur du tracé"
            options={[
              { id: "pace", label: "Allure" },
              { id: "hr", label: "FC" },
            ]}
            value={by}
            onChange={setBy}
          />
        )}
        <div className="map" ref={box} style={{ height: HEIGHT }} role="img" aria-label="Tracé de la séance sur une carte">
          {view && (
            <>
              <div className="map-tiles" aria-hidden>
                {view.tiles.map((t) => (
                  <img
                    key={`${t.x}/${t.y}`}
                    src={`https://tile.openstreetmap.org/${view.zoom}/${t.x}/${t.y}.png`}
                    alt=""
                    onError={(e) => void (e.currentTarget.style.visibility = "hidden")}
                    width={256}
                    height={256}
                    style={{ left: t.left, top: t.top }}
                  />
                ))}
              </div>
              <svg width={width} height={HEIGHT} aria-hidden>
                <path d={`M${view.path.map((p) => p.join(" ")).join("L")}`} className="map-casing" />
                {parts.map((p, i) => (
                  <path key={i} d={p.d} style={{ stroke: p.color }} />
                ))}
                {marks.map((m, i) => (
                  <g key={i} transform={`translate(${m[0]} ${m[1]})`}>
                    <circle r={9} className="map-mark" />
                    <text textAnchor="middle" dominantBaseline="central">
                      {i + 1}
                    </text>
                  </g>
                ))}
                {end && <circle cx={end[0]} cy={end[1]} r={6} className="map-end" />}
                {start && <circle cx={start[0]} cy={start[1]} r={6} className="map-start" />}
              </svg>
              <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                © OpenStreetMap
              </a>
            </>
          )}
        </div>
        <p className="map-legend">
          {curves && by === "pace" && (
            <>
              Lent
              {PACE_COLORS.map((c) => (
                <i key={c} style={{ background: c }} />
              ))}
              Rapide
            </>
          )}
          {curves && by === "hr" && (
            <>
              {ZONE_COLORS.map((c, i) => (
                <span key={c}>
                  <i style={{ background: c }} />Z{i + 1}
                </span>
              ))}
            </>
          )}
          <span className="map-ends">
            <i className="start" /> départ <i className="end" /> arrivée
          </span>
        </p>
      </div>
    </section>
  );
}
