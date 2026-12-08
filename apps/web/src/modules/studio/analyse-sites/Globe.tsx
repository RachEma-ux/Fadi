import { globeInitial, type EtatGlobe } from "./configuration";
import type { Dispatch, SetStateAction } from "react";
import { SourcesGlobe } from "./SourcesGlobe";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  PaysTerritorial,
  UniteTerritoriale,
} from "@parcours/geodata-model";

export async function lireGeo<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch("/geodata/api/" + path, {
    signal,
    credentials: "include",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

const origine = globeInitial.camera;
const rad = Math.PI / 180;
const borne = (n: number, min: number, max: number) =>
  Math.max(min, Math.min(max, n));
const normaliser = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export default function Globe({ choisir, globe, setGlobe }: {
  choisir: (nom: string) => void; globe: EtatGlobe; setGlobe: Dispatch<SetStateAction<EtatGlobe>>;
}) {
  const { camera: vue, code, marqueur } = globe;
  const setVue = (next: SetStateAction<EtatGlobe["camera"]>) => setGlobe(g => {
    const camera = typeof next === "function" ? next(g.camera) : next;
    return { ...g, camera: { ...camera, lon: ((camera.lon + 180) % 360 + 360) % 360 - 180, lat: borne(camera.lat,-85,85) } };
  });
  const setCode = (valeur: string) => setGlobe(g => ({ ...g, code: valeur }));
  const setMarqueur = (valeur: string) => setGlobe(g => ({ ...g, marqueur: valeur }));
  const [texte, setTexte] = useState("");
  const pays = useQuery({
    queryKey: ["studio05", "territoires"],
    queryFn: ({ signal }) =>
      lireGeo<{ pays: PaysTerritorial[] }>("territoires", signal),
  });
  const zones = useQuery({
    queryKey: ["studio05", "unites", code],
    enabled: Boolean(code),
    queryFn: ({ signal }) =>
      lireGeo<{ unites: UniteTerritoriale[] }>(
        "territoires/" + encodeURIComponent(code) + "/unites",
        signal,
      ),
  });
  const active = zones.data?.unites.find((z) => z.code === marqueur);
  const detail = useQuery({
    queryKey: ["studio05", "contour", code, marqueur, active?.rang],
    enabled: Boolean(active),
    queryFn: ({ signal }) =>
      lireGeo<{
        attribution: string;
        contour:
          | { type: "Polygon"; coordinates: [number, number][][] }
          | { type: "MultiPolygon"; coordinates: [number, number][][][] };
      }>(
        "territoires/" +
          encodeURIComponent(code) +
          "/unites/" +
          encodeURIComponent(marqueur) +
          "?rang=" +
          active!.rang,
        signal,
      ),
  });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  function distance() {
    const [a, b] = [...pointers.current.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  }
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const positions = useRef<{ x: number; y: number; zone: UniteTerritoriale }[]>(
    [],
  );
  const [size, setSize] = useState({ w: 640, h: 560 });
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const observer = new ResizeObserver(([box]) => {
      if (box) setSize({ w: box.contentRect.width, h: box.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  const zoomer = (k: number) =>
    setVue((v) => ({ ...v, zoom: borne(v.zoom * k, 0.72, 5) }));
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomer(e.deltaY < 0 ? 1.2 : 1 / 1.2);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, []);
  useEffect(() => {
    const el = canvas.current,
      ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const { w, h } = size,
      dpr = window.devicePixelRatio || 1;
    el.width = Math.ceil(w * dpr);
    el.height = Math.ceil(h * dpr);
    ctx.scale(dpr, dpr);
    const r = Math.min(w, h) * 0.42 * vue.zoom;
    if (r <= 0) return;
    const project = (lon: number, lat: number) => {
      const a = (lon - vue.lon) * rad,
        b = lat * rad,
        c = vue.lat * rad;
      return {
        x: w / 2 + r * Math.cos(b) * Math.sin(a),
        y:
          h / 2 -
          r *
            (Math.cos(c) * Math.sin(b) -
              Math.sin(c) * Math.cos(b) * Math.cos(a)),
        visible:
          Math.sin(c) * Math.sin(b) + Math.cos(c) * Math.cos(b) * Math.cos(a) >=
          0,
      };
    };
    const fill = ctx.createRadialGradient(
      w * 0.45,
      h * 0.38,
      0,
      w / 2,
      h / 2,
      r,
    );
    fill.addColorStop(0, "#303034");
    fill.addColorStop(1, "#101012");
    ctx.fillStyle = fill;
    ctx.strokeStyle = "#4b4b50";
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    function ligne(points: [number, number][]) {
      if (!ctx) return;
      ctx.beginPath();
      let started = false;
      for (const [lon, lat] of points) {
        const p = project(lon, lat);
        if (p.visible) {
          if (started) ctx.lineTo(p.x, p.y);
          else ctx.moveTo(p.x, p.y);
        }
        started = p.visible;
      }
      ctx.stroke();
    }
    ctx.lineWidth = 0.6;
    for (let lon = -180; lon < 180; lon += 15)
      ligne(Array.from({ length: 91 }, (_, i) => [lon, 2 * i - 90]));
    for (let lat = -75; lat <= 75; lat += 15)
      ligne(Array.from({ length: 181 }, (_, i) => [2 * i - 180, lat]));
    const contour = detail.data?.contour;
    if (contour) {
      ctx.strokeStyle = "#e8802e";
      ctx.lineWidth = 1.4;
      const polygons =
        contour.type === "MultiPolygon"
          ? contour.coordinates
          : [contour.coordinates];
      for (const polygon of polygons) for (const ring of polygon) ligne(ring);
    }
    positions.current = [];
    for (const zone of zones.data?.unites ?? []) {
      const [west, south, east, north] = zone.emprise;
      const p = project((west + east) / 2, (south + north) / 2);
      if (!p.visible) continue;
      ctx.fillStyle = zone.code === marqueur ? "#efa15c" : "#d7d6d2";
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
      ctx.fill();
      positions.current.push({ ...p, zone });
    }
  }, [vue, size, zones.data, marqueur, detail.data]);
  function selection(zone: UniteTerritoriale) {
    const [w, s, e, n] = zone.emprise;
    setVue({ lon: (w + e) / 2, lat: (s + n) / 2, zoom: 2.2 });
    setMarqueur(zone.code);
    choisir(zone.nom);
  }
  const resultats = (pays.data?.pays ?? [])
    .filter((p) => normaliser(p.nom + " " + p.code).includes(normaliser(texte)))
    .slice(0, 24);
  return (
    <>
      <small>DATA / GLOBE-MAP</small>
      <h1>Data from around the world</h1>
      <p>
        Explorez les territoires disponibles dans GeoData et choisissez le
        contexte de votre étude.
      </p>
      <p className="as-guide-tactile">
        Faites glisser le globe pour le tourner. Pincez avec deux doigts pour
        zoomer.
      </p>
      <div className="as-globe">
        <div className="as-sphere">
          <canvas
            ref={canvas}
            tabIndex={0}
            aria-label="Globe interactif : flèches pour tourner, + et − pour zoomer, Origine pour recentrer"
            onKeyDown={(e) => {
              const step = e.shiftKey ? 15 : 5;
              if (
                ![
                  "ArrowLeft",
                  "ArrowRight",
                  "ArrowUp",
                  "ArrowDown",
                  "+",
                  "=",
                  "-",
                  "Home",
                  "0",
                ].includes(e.key)
              )
                return;
              e.preventDefault();
              if (["Home", "0"].includes(e.key)) setVue(origine);
              else if (["+", "=", "-"].includes(e.key))
                zoomer(e.key === "-" ? 1 / 1.2 : 1.2);
              else
                setVue((v) => ({
                  ...v,
                  lon:
                    v.lon +
                    (e.key === "ArrowLeft"
                      ? -step
                      : e.key === "ArrowRight"
                        ? step
                        : 0),
                  lat: borne(
                    v.lat +
                      (e.key === "ArrowUp"
                        ? step
                        : e.key === "ArrowDown"
                          ? -step
                          : 0),
                    -85,
                    85,
                  ),
                }));
            }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                moved: pointers.current.size > 1,
              };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || !pointers.current.has(e.pointerId)) return;
              const previous = distance();
              pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (previous > 0) {
                zoomer(distance() / previous);
                drag.current = { x: e.clientX, y: e.clientY, moved: true };
                return;
              }
              const x = e.clientX - d.x,
                y = e.clientY - d.y;
              if (!d.moved && Math.hypot(x, y) < 3) return;
              drag.current = { x: e.clientX, y: e.clientY, moved: true };
              setVue((v) => ({
                ...v,
                lon: v.lon - (x * 0.35) / v.zoom,
                lat: borne(v.lat + (y * 0.35) / v.zoom, -85, 85),
              }));
            }}
            onPointerCancel={(e) => {
              pointers.current.delete(e.pointerId);
              drag.current = null;
            }}
            onPointerUp={(e) => {
              if (drag.current && !drag.current.moved) {
                const box = e.currentTarget.getBoundingClientRect();
                const p = positions.current.find(
                  (p) =>
                    Math.hypot(
                      p.x - e.clientX + box.left,
                      p.y - e.clientY + box.top,
                    ) < 10,
                );
                if (p) selection(p.zone);
              }
              pointers.current.delete(e.pointerId);
              const remaining = [...pointers.current.values()][0];
              drag.current = remaining ? { ...remaining, moved: true } : null;
            }}
          />
          <div className="as-tools">
            <button aria-label="Zoom avant" onClick={() => zoomer(1.2)}>
              +
            </button>
            <button aria-label="Zoom arrière" onClick={() => zoomer(1 / 1.2)}>
              −
            </button>
            <button onClick={() => setVue(origine)}>Recentrer</button>
          </div>
        </div>
        <aside>
          <h2>Territoires</h2>
          <label>
            Rechercher un pays
            <input value={texte} onChange={(e) => setTexte(e.target.value)} />
          </label>
          {pays.isPending ? (
            <p>Chargement des territoires…</p>
          ) : pays.isError ? (
            <button onClick={() => void pays.refetch()}>
              Réessayer le chargement
            </button>
          ) : !resultats.length ? (
            <p>Aucun territoire disponible.</p>
          ) : null}
          {resultats.map((p) => (
            <button
              key={p.code}
              aria-pressed={code === p.code}
              onClick={() => {
                setCode(p.code);
                setMarqueur("");
                choisir(p.nom);
              }}
            >
              {p.nom}
            </button>
          ))}
          {code && (
            <>
              <h3>Unités territoriales</h3>
              {zones.isError ? (
                <button onClick={() => void zones.refetch()}>
                  Réessayer le chargement
                </button>
              ) : zones.isPending ? (
                <p>Chargement…</p>
              ) : (
                zones.data.unites.map((z) => (
                  <button
                    key={z.code}
                    aria-pressed={marqueur === z.code}
                    onClick={() => selection(z)}
                  >
                    {z.nom}
                  </button>
                ))
              )}
            </>
          )}
          {detail.data && <p>{detail.data.attribution}</p>}
          {detail.isError && <p>Contour indisponible.</p>}
          <SourcesGlobe globe={globe} setGlobe={setGlobe} />
        </aside>
      </div>
    </>
  );
}
