import { ResultatsRecherche } from "./ResultatsRecherche";
import { SourcesGlobe } from "./SourcesGlobe";
import { cameraBornee, cameraOrigine, memeCamera, projeter, troncons, type Camera, type EtatGlobe } from "./etat-globe";
import { useEffect, useRef, useState, type KeyboardEvent, type SetStateAction } from "react";
import { Icon } from "../../../components/Icon";
import { MESSAGES_GLOBE as M } from "./messages-globe";
import { useQuery } from "@tanstack/react-query";
import type {
  PaysTerritorial,
  RechercheTerritoriale,
  UniteTerritoriale,
  UniteTrouvee,
} from "@parcours/geodata-model";

export async function lireGeo<T>(
  path: string,
  signal: AbortSignal,
  position?: { lon: number; lat: number },
): Promise<T> {
  const response = await fetch("/geodata/api/" + path, {
    signal,
    credentials: "include",
    // Une position part dans le corps : dans l'adresse, elle resterait dans les journaux d'accès.
    ...(position
      ? { method: "POST", body: JSON.stringify(position), headers: { Accept: "application/json", "Content-Type": "application/json" } }
      : { headers: { Accept: "application/json" } }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}

/** Pause dans le mouvement après laquelle l'étude reçoit la caméra : pas une écriture par image. */
const PAUSE_CAMERA = 200;
/** Pause dans la saisie avant de chercher une ville ou un lieu dans la base. */
const PAUSE_SAISIE = 250;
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
  const [cherche, setCherche] = useState("");
  useEffect(() => {
    const attente = setTimeout(() => setCherche(texte.trim()), PAUSE_SAISIE);
    return () => clearTimeout(attente);
  }, [texte]);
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
  // Une ville peut être d'un niveau que la liste ne montre pas : l'unité retenue se relit par son code seul.
  const detail = useQuery({
    queryKey: ["studio05", "contour", code, marqueur],
    enabled: Boolean(code && marqueur),
    queryFn: ({ signal }) =>
      lireGeo<{
        nom?: string;
        emprise?: UniteTerritoriale["emprise"];
        ancetres?: { nom: string }[];
        attribution: string;
        contour:
          | { type: "Polygon"; coordinates: [number, number][][] }
          | { type: "MultiPolygon"; coordinates: [number, number][][][] };
      }>(
        "territoires/" +
          encodeURIComponent(code) +
          "/unites/" +
          encodeURIComponent(marqueur),
        signal,
      ),
  });
  const [viseur, setViseur] = useState<"" | "cherche" | "vide" | "echec">("");
  const visee = useRef<AbortController | null>(null);
  function arreterVisee() {
    visee.current?.abort();
    setViseur("");
  }
  // Une réponse tardive ne vaut plus dès que le centre bouge ou qu'un autre territoire est retenu.
  useEffect(() => () => {
    visee.current?.abort();
    setViseur("");
  }, [vue.lon, vue.lat, code, marqueur]);
  /**
   * Entrée ou Espace : territoire placé au centre du globe, d'après les contours chargés. Un autre pays se choisit d'abord ;
   * dans le pays choisi, c'est l'unité que montre la liste. La vue ne bouge pas.
   */
  async function choisirAuCentre() {
    visee.current?.abort();
    const { signal } = (visee.current = new AbortController());
    setViseur("cherche");
    try {
      const { lon, lat } = vue;
      const liste = pays.data ?? (await pays.refetch({ throwOnError: true })).data;
      if (signal.aborted) return;
      const codes = (liste?.pays ?? []).map((p) => p.code).sort((a, b) => Number(b === code) - Number(a === code));
      for (const lu of codes) {
        const { unites } = await lireGeo<{ unites: { code: string }[] }>(`territoires/${encodeURIComponent(lu)}/point`, signal, { lon, lat });
        if (signal.aborted) return;
        if (!unites.length) continue;
        const montree = lu === code ? zones.data?.unites.find((z) => unites.some((u) => u.code === z.code)) : undefined;
        modifier({ code: lu, marqueur: montree?.code ?? (lu === code && !zones.data ? marqueur : "") });
        return setViseur("");
      }
      setViseur("vide");
    } catch {
      if (!signal.aborted) setViseur("echec");
    }
  }
  const champRecherche = useRef<HTMLInputElement>(null);
  const [remises, setRemises] = useState(0);
  /** Vide le territoire, la source et leurs filtres ; la vue reste où elle est et la recherche reprend la main. */
  function toutesLesSources() {
    arreterVisee();
    setTexte("");
    setRemises((n) => n + 1);
    modifier({ code: "", marqueur: "", categorie: undefined, pays: "", notice: "", catalogue: null });
    champRecherche.current?.focus();
  }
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
  const [auClavier, setAuClavier] = useState(false);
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
    const loin = detail.data?.emprise;
    if (loin && !zones.data?.unites.some((z) => z.code === marqueur)) {
      const p = projeter(vue, w, h, (loin[0] + loin[2]) / 2, (loin[1] + loin[3]) / 2);
      if (p.visible) {
        ctx.fillStyle = "#efa15c";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, 2 * Math.PI);
        ctx.fill();
      }
    }
    // Conduit au clavier, le globe marque d'une croix le centre que vise Entrée.
    if (auClavier) {
      ctx.strokeStyle = "#f3e7dc";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 11, h / 2);
      ctx.lineTo(w / 2 + 11, h / 2);
      ctx.moveTo(w / 2, h / 2 - 11);
      ctx.lineTo(w / 2, h / 2 + 11);
      ctx.stroke();
    }
  }, [vue, size, zones.data, marqueur, detail.data, auClavier]);
  const trouves = useQuery({
    queryKey: ["studio05", "recherche-territoire", cherche],
    enabled: cherche.length >= 2,
    queryFn: ({ signal }) =>
      lireGeo<RechercheTerritoriale>("territoires/recherche?q=" + encodeURIComponent(cherche), signal),
  });
  /** Ville ou lieu trouvé : le globe s'y centre, le territoire retenu est l'unité qui le contient. */
  function aller(unite: UniteTrouvee | null, point?: readonly [number, number]) {
    arreterVisee();
    if (unite) modifier({ code: unite.pays, marqueur: unite.code });
    const [w, s, e, n] = unite?.emprise ?? [0, 0, 0, 0];
    const [lon, lat] = point ?? [(w + e) / 2, (s + n) / 2];
    setVue({ lon, lat, zoom: point || (unite && unite.ancetres.length > 0) ? 5 : 2.2 });
  }
  /** Flèches entre le champ et les résultats, Entrée dans le champ prend le premier, Échap referme la recherche. */
  function clavierRecherche(e: KeyboardEvent<HTMLDivElement>) {
    const champ = e.currentTarget.querySelector("input"), choix = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const place = choix.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" && texte) {
      setTexte("");
      champ?.focus();
    } else if (e.key === "ArrowDown") choix[Math.min(place + 1, choix.length - 1)]?.focus();
    else if (e.key === "ArrowUp") (place > 0 ? choix[place - 1] : champ)?.focus();
    else if (e.key === "Enter" && !e.nativeEvent.isComposing && e.target === champ && texte.trim()) choix[0]?.click();
    else return;
    e.preventDefault();
  }
  function selection(zone: UniteTerritoriale) {
    arreterVisee();
    const [w, s, e, n] = zone.emprise;
    setVue({ lon: (w + e) / 2, lat: (s + n) / 2, zoom: 2.2 });
    modifier({ marqueur: zone.code });
  }
  // Le choix se lit dans l'état du globe : rouvrir l'étude le montre de nouveau, sans rien écrire dans Cadrer.
  const dans = detail.data?.ancetres?.at(-1)?.nom;
  const nomDetail = detail.data?.nom && (dans ? `${detail.data.nom}, ${dans}` : detail.data.nom);
  const choisi = zones.data?.unites.find((z) => z.code === marqueur)?.nom ?? (marqueur ? nomDetail : undefined)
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
            aria-label="Globe interactif : flèches pour tourner, + et − pour zoomer, Origine pour recentrer, Entrée pour choisir le territoire au centre"
            onFocus={(e) => setAuClavier(e.currentTarget.matches(":focus-visible"))}
            onBlur={() => setAuClavier(false)}
            onKeyDown={(e) => {
              setAuClavier(true);
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (!e.repeat) void choisirAuCentre();
                return;
              }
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
          <p role="status" hidden={!viseur}>{viseur && M.viseur[viseur]}</p>
          <button type="button" data-globe-toutes="" onClick={toutesLesSources}>
            <Icon name="map" size={16} />{M.toutesLesSources}
          </button>
          {choisi && (
            <div className="as-globe-choix" data-globe-choix="">
              <p role="status">{M.territoireChoisi} <strong translate="no">{choisi}</strong></p>
              {territoire !== choisi && territoire.trim() !== "" && (
                <p>{M.remplacera} <span translate="no">{territoire}</span></p>
              )}
              <button type="button" className="as-primary" onClick={() => reprendre(choisi)}>
                <Icon name="arrow-right" size={16} />{M.reprendre}
              </button>
            </div>
          )}
          <div onKeyDown={clavierRecherche}>
            <label>
              Rechercher un pays, une ville ou un lieu
              <input ref={champRecherche} value={texte} onChange={(e) => setTexte(e.target.value)} />
            </label>
            {pays.isPending ? (
              <p>Chargement des territoires…</p>
            ) : pays.isError ? (
              <button onClick={() => void pays.refetch()}>
                Réessayer le chargement
              </button>
            ) : !resultats.length ? (
              cherche.length < 2 && <p>Aucun territoire disponible.</p>
            ) : null}
            {resultats.map((p) => (
              <button
                key={p.code}
                aria-pressed={code === p.code}
                onClick={() => {
                  arreterVisee();
                  modifier({ code: p.code, marqueur: "" });
                }}
              >
                {p.nom}
              </button>
            ))}
            {texte.trim().length >= 2 && (
              <ResultatsRecherche texte={texte.trim()} lu={cherche === texte.trim() ? trouves.data : undefined} echec={trouves.isError}
                reessayer={() => void trouves.refetch()} pays={pays.data?.pays ?? []} paysTrouve={resultats.length > 0}
                marqueur={code + " " + marqueur} aller={aller} />
            )}
          </div>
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
          <SourcesGlobe key={remises} etat={etat} modifier={modifier} />
        </aside>
      </div>
    </>
  );
}
