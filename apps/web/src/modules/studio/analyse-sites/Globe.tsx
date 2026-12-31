import { SourcesGlobe } from "./SourcesGlobe";
import { cameraBornee, cameraOrigine, memeCamera, projeter, troncons, type Camera, type EtatGlobe } from "./etat-globe";
import { useEffect, useRef, useState, type SetStateAction } from "react";
import { Icon } from "../../../components/Icon";
import { MESSAGES_GLOBE as M } from "./messages-globe";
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

/** Pause dans le mouvement après laquelle l'étude reçoit la caméra : pas une écriture par image. */
const PAUSE_CAMERA = 200;
const normaliser = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** `etat` appartient à l'étude : le globe se rouvre tel qu'il a été laissé. `modifier` n'y écrit que ce qui a été changé. */
export default function Globe({ etat, modifier, territoire, reprendre }: {
  etat: EtatGlobe;
  modifier: (changement: Partial<EtatGlobe>) => void;
  /** Territoire écrit dans Cadrer. */
  territoire: string;
  /** Porte le territoire choisi dans Cadrer et y conduit. */
  reprendre: (nom: string) => void;
}) {
  const { code, marqueur } = etat;
  const [vue, setCamera] = useState(etat.camera);
  const [bouge, setBouge] = useState(false);
  const [sansCanvas, setSansCanvas] = useState(false);
  const [texte, setTexte] = useState("");
  function setVue(suite: SetStateAction<Camera>) {
    setCamera(v => cameraBornee(typeof suite === "function" ? suite(v) : suite));
    setBouge(true);
  }
  // Une étude ouverte entre-temps apporte sa propre caméra.
  const [connue, setConnue] = useState(etat.camera);
  if (etat.camera !== connue) {
    setConnue(etat.camera);
    if (!bouge) setCamera(etat.camera);
  }
  // La caméra bouge ici ; l'étude la reçoit à la pause, ou en quittant l'onglet.
  const aEcrire = useRef<(() => void) | null>(null);
  aEcrire.current = bouge && !memeCamera(vue, etat.camera) ? () => modifier({ camera: vue }) : null;
  useEffect(() => {
    if (!bouge) return;
    const attente = setTimeout(() => {
      aEcrire.current?.();
      setBouge(false);
    }, PAUSE_CAMERA);
    return () => clearTimeout(attente);
  }, [bouge, vue]);
  useEffect(() => () => aEcrire.current?.(), []);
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
    setVue((v) => ({ ...v, zoom: v.zoom * k }));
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
    setSansCanvas(Boolean(el) && !ctx);
    if (!el || !ctx) return;
    const { w, h } = size,
      dpr = window.devicePixelRatio || 1;
    el.width = Math.ceil(w * dpr);
    el.height = Math.ceil(h * dpr);
    ctx.scale(dpr, dpr);
    const r = Math.min(w, h) * 0.42 * vue.zoom;
    if (r <= 0) return;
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
      for (const troncon of troncons(points, vue, w, h))
        troncon.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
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
      const p = projeter(vue, w, h, (west + east) / 2, (south + north) / 2);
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
    modifier({ marqueur: zone.code });
  }
  // Le choix se lit dans l'état du globe : rouvrir l'étude le montre de nouveau, sans rien écrire dans Cadrer.
  const choisi = zones.data?.unites.find((z) => z.code === marqueur)?.nom
    ?? (marqueur ? undefined : pays.data?.pays.find((p) => p.code === code)?.nom);
  const resultats = (pays.data?.pays ?? [])
    .filter((p) => normaliser(p.nom + " " + p.code).includes(normaliser(texte)))
    .slice(0, 24);
  return (
    <>
      <h1>Données du monde entier</h1>
      <p>
        Explorez les territoires disponibles dans GeoData et choisissez le
        contexte de votre étude.
      </p>
      {!sansCanvas && (
        <p className="as-guide-tactile">
          Faites glisser le globe pour le tourner. Pincez avec deux doigts pour
          zoomer.
        </p>
      )}
      <div className="as-globe">
        <div className="as-sphere">
          <canvas
            ref={canvas}
            tabIndex={0}
            hidden={sansCanvas}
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
              if (["Home", "0"].includes(e.key)) setVue(cameraOrigine);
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
                  lat:
                    v.lat +
                    (e.key === "ArrowUp"
                      ? step
                      : e.key === "ArrowDown"
                        ? -step
                        : 0),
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
                lat: v.lat + (y * 0.35) / v.zoom,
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
          {sansCanvas && (
            <p role="status">
              Le globe ne peut pas s’afficher sur cet appareil. Choisissez un territoire dans la liste.
            </p>
          )}
          <div className="as-tools" hidden={sansCanvas}>
            <button aria-label="Zoom avant" onClick={() => zoomer(1.2)}>
              +
            </button>
            <button aria-label="Zoom arrière" onClick={() => zoomer(1 / 1.2)}>
              −
            </button>
            <button onClick={() => setVue(cameraOrigine)}>Recentrer</button>
          </div>
        </div>
        <aside>
          <h2>Territoires</h2>
          {choisi && (
            <div className="as-globe-choix" data-globe-choix="">
              <p>{M.territoireChoisi} <strong translate="no">{choisi}</strong></p>
              {territoire !== choisi && territoire.trim() !== "" && (
                <p>{M.remplacera} <span translate="no">{territoire}</span></p>
              )}
              <button type="button" className="as-primary" onClick={() => reprendre(choisi)}>
                <Icon name="arrow-right" size={16} />{M.reprendre}
              </button>
            </div>
          )}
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
              onClick={() => modifier({ code: p.code, marqueur: "" })}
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
          <SourcesGlobe etat={etat} modifier={modifier} />
        </aside>
      </div>
    </>
  );
}
