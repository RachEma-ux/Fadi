import { useEffect, useId, useMemo, useRef, useState, type PointerEvent } from "react";
import { Icon } from "../../../components/Icon";
import { ApiError, apiRequest } from "../../../lib/api";
import { LANGUE, NOMBRES, traduireAffichage } from "../../../lib/i18n";
import { longueurEchelle } from "./apercu-variantes";
import type { ZoneGeoData } from "./contexte-terrain";
import { MComparaison } from "./messages";
import { origineApres, provenanceDuDessin, type OrigineDessin } from "./provenance-dessin";
import { lireNombre } from "./saisie-criteres";
import { API_SOURCES_SCENARIOS } from "./ScenariosSite";
import { aireSite, controlerContour, geometrieDuContour, versSite, zoneSite, type PointSite, type ZoneSite } from "./repere-site";
import type { ZoneChoisissable } from "./variantes-client";
import "./dessiner-variante.css";

const M = MComparaison.dessin;
const LARGEUR = 600;
const HAUTEUR = 400;
const MARGE = 24;
const NOM_MAX = 120;
const REVISION = LANGUE === "en" ? "revision" : "révision";
const mesure = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 2 });
const surface = new Intl.NumberFormat(NOMBRES, { maximumFractionDigits: 1 });
// La valeur d'un champ n'est pas traduite à l'affichage : son séparateur suit la langue. Les deux se lisent.
const SEPARATEUR = LANGUE === "en" ? "." : ",";

type Producteur = "00" | "01";
/** Un point tel qu'il est saisi : du texte, pour ne jamais lire zéro dans un champ vide. */
interface PointSaisi { readonly id: number; readonly x: string; readonly y: string }
interface SourceDessin { id: string; nom: string; revision: string }
interface ContoursLus {
  revision: string;
  repere: { etat: "qualifie"; nordStatut: "declaree" | "estimee" } | { etat: "non_evalue"; motif: "position_absente" | "statut_nord_absent" };
  contours: { id: string; points: [number, number][]; groupe?: string }[];
  trouves: number;
  refus: { motif: keyof typeof M.refus; nombre: number; exemples: string[] }[];
}
type Lecture<T> = { etat: "chargement" | "erreur" } | { etat: "prete"; valeur: T };

const ecrire = (v: number) => (Math.round(v * 100) / 100 || 0).toFixed(2).replace(".", SEPARATEUR);
const lire = ({ x, y }: PointSaisi): PointSite | null => {
  const [lx, ly] = [lireNombre(x), lireNombre(y)];
  return lx === undefined || ly === undefined ? null : { x: lx, y: ly };
};

/** Lecture d'une adresse, abandonnée quand elle change ; `null` sans adresse. */
function useLecture<T>(chemin: string | null): Lecture<T> | null {
  const [lue, setLue] = useState<{ chemin: string; lecture: Lecture<T> } | null>(null);
  useEffect(() => {
    if (!chemin) return;
    const controleur = new AbortController();
    const poser = (lecture: Lecture<T>) => { if (!controleur.signal.aborted) setLue({ chemin, lecture }); };
    void apiRequest<T>(chemin, { cache: "no-store", signal: controleur.signal })
      .then(valeur => poser({ etat: "prete", valeur }), () => poser({ etat: "erreur" }));
    return () => controleur.abort();
  }, [chemin]);
  if (!chemin) return null;
  return lue?.chemin === chemin ? lue.lecture : { etat: "chargement" };
}

/** Contour repris d'une Planche ou du Studio. Sans repère qualifié dans la source, rien n'est placé et le motif est dit. */
function DepuisSource({ producteur, zone, poser }: {
  producteur: Producteur; zone: ZoneSite;
  poser: (points: readonly PointSite[], provenance: string, nom: string) => void;
}) {
  const [sourceId, setSourceId] = useState("");
  const [contourId, setContourId] = useState("");
  const sources = useLecture<{ sources: SourceDessin[] }>(API_SOURCES_SCENARIOS + producteur);
  const contours = useLecture<ContoursLus>(sourceId ? `${API_SOURCES_SCENARIOS}${producteur}/${encodeURIComponent(sourceId)}/contours` : null);
  const lus = contours?.etat === "prete" ? contours.valeur : null;
  const source = sources?.etat === "prete" ? sources.valeur.sources.find(s => s.id === sourceId) : undefined;
  const enSite = (points: ContoursLus["contours"][number]["points"]) => points.map(p => versSite(zone.repere, p));
  const choisir = (id: string) => {
    setContourId(id);
    const contour = lus?.contours.find(c => c.id === id);
    if (contour && source && lus) poser(enSite(contour.points), `Studio 05, contour repris de « ${source.nom} », ${lus.revision}`, contour.groupe ?? source.nom);
  };
  return <>
    <label>{M.source}
      <select value={sourceId} disabled={sources?.etat !== "prete"} onChange={e => { setSourceId(e.target.value); setContourId(""); }}>
        <option value="">{M.choisirSource}</option>
        {sources?.etat === "prete" && sources.valeur.sources.map(s => <option key={s.id} value={s.id} translate="no">
          {s.nom}{producteur === "00" && ` · ${REVISION} ${s.revision}`}
        </option>)}
      </select>
    </label>
    {(sources?.etat === "chargement" || contours?.etat === "chargement") && <p role="status">{M.lecture}</p>}
    {(sources?.etat === "erreur" || contours?.etat === "erreur") && <p role="alert">{M.erreurLecture}</p>}
    {sources?.etat === "prete" && !sources.valeur.sources.length && <p role="status">{M.aucuneSource}</p>}
    {lus && (lus.trouves === 0 ? <p role="status">{M.aucunContour}</p>
      : lus.repere.etat === "non_evalue"
        ? <p role="status">{producteur === "01" ? M.repere.sansPosition : M.repere[lus.repere.motif]}</p>
        : <>
          <label>{M.contourSource}
            <select value={contourId} onChange={e => choisir(e.target.value)}>
              <option value="">{M.choisirContour}</option>
              {lus.contours.map((c, i) => {
                const libelle = M.contourLibelle.replace("{0}", String(i + 1)).replace("{1}", surface.format(aireSite(enSite(c.points))));
                // Le nom du groupe est saisi : il ne se traduit pas.
                return <option key={c.id} value={c.id} {...(c.groupe ? { translate: "no" as const } : {})}>{c.groupe ? `${traduireAffichage(libelle)} · ${c.groupe}` : libelle}</option>;
              })}
            </select>
          </label>
          <p>{M.repere[lus.repere.nordStatut]} {M.seulsLus}</p>
          {lus.trouves > lus.contours.length && <p>{M.nonRendus.replace("{0}", mesure.format(lus.trouves - lus.contours.length))}</p>}
        </>)}
    {lus?.refus.map(({ motif, nombre, exemples }) => <p key={motif} data-refus-contours={motif}>
      {/* Insécable : le « : » ne commence jamais une ligne. */}
      <span>{M.refus[motif].replace("{0}", mesure.format(nombre)).replace(" :", "\u00a0:")}</span>
      {exemples.length > 0 && <span translate="no">{` (${exemples.join(", ")}${nombre > exemples.length ? "…" : ""})`}</span>}
    </p>)}
  </>;
}

function Plan({ zone, points, poser, deplacer }: {
  zone: ZoneSite; points: readonly (PointSite | null)[];
  poser: (point: PointSite) => void; deplacer: (index: number, point: PointSite) => void;
}) {
  const id = useId();
  const svg = useRef<SVGSVGElement>(null);
  const [saisi, setSaisi] = useState<number | null>(null);
  const echelle = Math.min((LARGEUR - 2 * MARGE) / zone.largeur, (HAUTEUR - 2 * MARGE) / zone.hauteur);
  const ecran = ({ x, y }: PointSite) => [LARGEUR / 2 + x * echelle, HAUTEUR / 2 - y * echelle] as const;
  const trace = (anneau: readonly PointSite[]) => `M${anneau.map(p => ecran(p).map(v => v.toFixed(1)).join(" ")).join("L")}Z`;
  const ici = (event: PointerEvent): PointSite | null => {
    const boite = svg.current?.getBoundingClientRect();
    if (!boite?.width) return null;
    const k = LARGEUR / boite.width / echelle;
    return { x: (event.clientX - boite.left - boite.width / 2) * k, y: (boite.top + boite.height / 2 - event.clientY) * k };
  };
  const lus = points.filter(p => p !== null);
  const barre = longueurEchelle(LARGEUR / echelle);
  return <figure className="as-dessin-plan">
    <svg ref={svg} viewBox={`0 0 ${LARGEUR} ${HAUTEUR}`} role="img" aria-labelledby={id}
      onPointerDown={event => {
        if (event.button !== 0) return;
        const point = ici(event);
        if (point) poser(point);
      }}
      onPointerMove={event => {
        const point = saisi === null ? null : ici(event);
        if (point) deplacer(saisi!, point);
      }}
      onPointerUp={() => setSaisi(null)} onPointerCancel={() => setSaisi(null)}>
      <title id={id}>{M.plan}</title>
      <path className="as-apercu-etude" fillRule="evenodd" d={zone.anneaux.map(trace).join("")} />
      <path className="as-dessin-origine" d={`M${LARGEUR / 2 - 6} ${HAUTEUR / 2}h12M${LARGEUR / 2} ${HAUTEUR / 2 - 6}v12`} />
      {lus.length > 1 && <path className="as-apercu-variante" d={trace(lus)} />}
      {points.map((point, i) => {
        if (!point) return null;
        const [cx, cy] = ecran(point);
        return <g key={i} className="as-dessin-point" onPointerDown={event => {
          event.stopPropagation();
          svg.current?.setPointerCapture(event.pointerId);
          setSaisi(i);
        }}>
          <circle className="as-dessin-prise" cx={cx} cy={cy} r="22" />
          <circle cx={cx} cy={cy} r="6" />
          <text x={cx + 10} y={cy - 10} aria-hidden="true">{i + 1}</text>
        </g>;
      })}
    </svg>
    <div className="as-apercu-repere" aria-hidden="true">
      <span className="as-apercu-echelle"><i style={{ inlineSize: `${100 * barre * echelle / LARGEUR}%` }} />{mesure.format(barre)} m</span>
      <span className="as-apercu-nord"><svg width="12" height="18" viewBox="0 0 12 18"><path d="M6 1 11 17 6 13 1 17Z" /></svg>{M.nord}</span>
    </div>
  </figure>;
}

/** Dessin d'une variante dans le repère du site : au doigt, à la souris ou au clavier, ou depuis un contour existant. */
export function DessinerVariante({ zoneEtude, fermer, creee }: {
  zoneEtude: ZoneChoisissable; fermer: () => void; creee: (zone: ZoneChoisissable) => void;
}) {
  const zone = useMemo(() => zoneSite(zoneEtude.geometrie), [zoneEtude.geometrie]);
  const [depart, setDepart] = useState<"" | Producteur>("");
  const [saisis, setSaisis] = useState<readonly PointSaisi[]>([]);
  const [nom, setNom] = useState("");
  const [origine, setOrigine] = useState<OrigineDessin | null>(null);
  const [auDoigt] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const [envoi, setEnvoi] = useState<{ etat: "repos" | "creation" } | { etat: "refus"; motif: string | null }>({ etat: "repos" });
  const suivant = useRef(0);
  const demande = useRef<{ corps: string; cle: string } | null>(null);
  const titre = useRef<HTMLHeadingElement>(null);
  const monte = useRef(true);
  useEffect(() => { monte.current = true; titre.current?.focus(); return () => { monte.current = false; }; }, []);

  const saisir = ({ x, y }: PointSite): PointSaisi => ({ id: suivant.current++, x: ecrire(x), y: ecrire(y) });
  const changer = (points: readonly PointSaisi[]) => { setSaisis(points); setOrigine(o => origineApres(o, points)); setEnvoi({ etat: "repos" }); };
  const points = saisis.map(lire);
  const lus = points.filter(p => p !== null);
  const motif = !zone ? null : lus.length < points.length ? "nombre" : controlerContour(lus, zone) ?? (nom.trim() ? null : "nom");
  const occupe = envoi.etat === "creation";

  async function creer() {
    if (!zone || motif || occupe) return;
    const corps = JSON.stringify({
      nature: "zone", nom: nom.trim(), geometrie: geometrieDuContour(lus, zone.repere),
      provenance: "dessin", provenanceDetail: provenanceDuDessin(origine, saisis),
    });
    // La même demande renvoyée après une coupure rend la zone déjà créée, sans double.
    if (demande.current?.corps !== corps) demande.current = { corps, cle: globalThis.crypto.randomUUID() };
    setEnvoi({ etat: "creation" });
    try {
      const { id, revision, nom: cree } = await apiRequest<ZoneGeoData>("/geodata/api/zones",
        { method: "POST", cache: "no-store", body: corps, headers: { "Idempotency-Key": demande.current.cle } });
      if (monte.current) creee({ id, revision, nom: cree });
    } catch (erreur) {
      if (monte.current) setEnvoi({ etat: "refus", motif: erreur instanceof ApiError && erreur.status >= 400 && erreur.status < 500 ? erreur.serverMessage ?? null : null });
    }
  }

  return <section className="as-dessin" data-testid="studio05-dessin-variante" aria-label={M.titre}>
    <h3 ref={titre} tabIndex={-1}>{M.titre}</h3>
    {!zone ? <p role="status">{M.indisponible}</p> : <>
      <p>{auDoigt ? M.aideAuDoigt : M.aide}</p>
      <div className="as-critere-champs">
        <label>{M.depart}
          <select value={depart} disabled={occupe} onChange={e => setDepart(e.target.value as "" | Producteur)}>
            <option value="">{M.libre}</option>
            <option value="00">{M.planche}</option>
            <option value="01">{M.studio}</option>
          </select>
        </label>
        {depart && <DepuisSource key={depart} producteur={depart} zone={zone} poser={(contour, detail, propose) => {
          const repris = contour.map(saisir);
          changer(repris);
          setOrigine({ detail, points: repris });
          if (!nom.trim()) setNom(propose.slice(0, NOM_MAX));
        }} />}
      </div>
      <Plan zone={zone} points={points}
        poser={point => { if (!occupe) changer([...saisis, saisir(point)]); }}
        deplacer={(index, point) => { if (!occupe) changer(saisis.map((s, i) => i === index ? { ...saisir(point), id: s.id } : s)); }} />
      <fieldset disabled={occupe}>
        <legend>{M.points}</legend>
        {!saisis.length && <p>{M.aucunPoint}</p>}
        <ol className="as-dessin-points">
          {saisis.map((saisi, index) => <li key={saisi.id}>
            <b>{M.point.replace("{0}", String(index + 1))}</b>
            {(["x", "y"] as const).map(axe => <label key={axe}>{axe === "x" ? M.est : M.nordM}
              <input type="text" inputMode="text" value={saisi[axe]} {...(lireNombre(saisi[axe]) === undefined ? { "aria-invalid": true } : {})}
                onChange={e => changer(saisis.map((s, i) => i === index ? { ...s, [axe]: e.target.value } : s))} />
            </label>)}
            <button type="button" aria-label={M.retirer.replace("{0}", String(index + 1))}
              onClick={() => changer(saisis.filter((_, i) => i !== index))}><Icon name="studio-delete" size={16} /></button>
          </li>)}
        </ol>
        <div className="as-dessin-gestes">
          <button type="button" onClick={() => changer([...saisis, { id: suivant.current++, x: "", y: "" }])}><Icon name="plus" size={16} />{M.ajouter}</button>
          {saisis.length > 0 && <button type="button" onClick={() => changer([])}>{M.effacer}</button>}
        </div>
      </fieldset>
      <label className="as-dessin-nom">{M.nom}
        <input type="text" value={nom} maxLength={NOM_MAX} disabled={occupe} onChange={e => { setNom(e.target.value); setEnvoi({ etat: "repos" }); }} />
      </label>
      <p>{M.indicative}</p>
    </>}
    <div className="as-criteres-pied">
      <span role="status">
        {envoi.etat === "creation" ? M.creation
          : envoi.etat === "refus" ? envoi.motif ?? M.echec
          : motif ? M.motifs[motif]
          : zone && M.aire.replace("{0}", surface.format(aireSite(lus)))}
      </span>
      <button type="button" disabled={occupe} onClick={fermer}>{M.fermer}</button>
      <button type="button" className="as-primary" disabled={!zone || motif !== null || occupe} onClick={() => void creer()}>{M.creer}</button>
    </div>
  </section>;
}
