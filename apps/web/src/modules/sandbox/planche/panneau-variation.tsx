import { ChampNombre } from "./champ-nombre";
import { useEffect, useState, type ReactNode } from "react";
import {
  appliquer, appliquerDispersionNative, appliquerVariationOccurrences, contexte, dispersionNative, positionsFace,
  peutVarierDansVariante, preparerOccurrencesPourVariation, proposerVariationFaces, proposerVariationOccurrences, pousserTirerFaces, type Modele, type Vec3,
} from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

export type ModeVariation = "disperser" | "varier" | "loi";
export interface MarqueVariation { readonly position: Vec3; readonly retiree?: boolean }
type Apercu = { readonly avant: Modele; readonly cle: string; readonly apres: Modele; readonly marques: readonly MarqueVariation[]; readonly idsAvant: readonly string[]; readonly contexteAvant: string; readonly resume: string; readonly selection: readonly string[] };
type Chiffre = "quantite" | "ecart" | "r0" | "r1" | "e0" | "e1" | "dx" | "dy" | "dz" | "h0" | "h1" | "retirer" | "proportion";
const etiquettes = {
  quantite: "planche.varier.quantite", ecart: "planche.varier.ecart", r0: "planche.varier.r0", r1: "planche.varier.r1",
  e0: "planche.varier.e0", e1: "planche.varier.e1", dx: "planche.varier.dx", dy: "planche.varier.dy", dz: "planche.varier.dz",
  h0: "planche.varier.h0", h1: "planche.varier.h1", retirer: "planche.varier.retirer", proportion: "planche.varier.proportion",
} as const;
const erreurs = {
  selection: "planche.varier.err.selection", reglages: "planche.varier.err.reglages", plafond: "planche.varier.err.plafond",
  budget: "planche.varier.err.budget", ecart: "planche.varier.err.ecart", faces: "planche.varier.err.faces", triangulation: "planche.varier.err.faces",
  triangles: "planche.varier.err.plafond", coordonnees: "planche.varier.err.faces", quantite: "planche.varier.err.reglages",
  quotas: "planche.varier.err.quotas",
} as const;
/** Transformation neutre : choisie explicitement (bouton), jamais pré-remplie (revue F2 #877). Seuls les champs vides la reçoivent. */
const NEUTRE: Partial<Record<Chiffre, string>> = { ecart: "0", r0: "0", r1: "0", e0: "1", e1: "1", dx: "0", dy: "0", dz: "0", retirer: "0" };
const nombre = (s: string) => /^-?(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN;

/** Le même panneau dynamique héberge hasard, dispersion et la rubrique de variation déterministe. */
export function PanneauVariation({ mode, rubriqueLoi, ...props }: { mode: ModeVariation; rubriqueLoi?: ReactNode } & Omit<Parameters<typeof PanneauVariationHistorique>[0], "mode">) {
  return mode === "loi"
    ? <section className="planche-controle" data-planche-variation="loi">{rubriqueLoi}</section>
    : <PanneauVariationHistorique {...props} mode={mode} />;
}

function PanneauVariationHistorique({ mode, modele, dans, ids, cleContexte, lecture, afficher, appliquerResultat, retour }: {
  readonly mode: Exclude<ModeVariation, "loi">; readonly modele: Modele; readonly dans: string | undefined; readonly ids: readonly string[];
  readonly cleContexte: string; readonly lecture: boolean; readonly afficher: (marques: readonly MarqueVariation[]) => void;
  readonly appliquerResultat: (a: Apercu) => boolean; readonly retour: () => void;
}) {
  const [source, setSource] = useState("");
  const [graine, setGraine] = useState("");
  const [densite, setDensite] = useState(false);
  const [normale, setNormale] = useState(false);
  const [matieres, setMatieres] = useState<readonly string[]>([]);
  const [definition, setDefinition] = useState("");
  const [champs, setChamps] = useState<Record<Chiffre, string>>({ quantite: "", ecart: "", r0: "", r1: "", e0: "", e1: "", dx: "", dy: "", dz: "", h0: "", h1: "", retirer: "", proportion: "" });
  const [apercu, setApercu] = useState<Apercu | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const c = contexte(modele, dans);
  const faces = ids.filter((x) => c.faces[x] !== undefined);
  const objets = ids.filter((x) => c.occurrences[x] !== undefined);
  const sources = [...new Map(Object.values(c.occurrences).filter((o) => !o.masquee && modele.definitions[o.definition]?.genre === "composant").sort((a, b) => a.id < b.id ? -1 : 1).map((o) => [o.definition, o])).values()];
  const definitions = Object.values(modele.definitions).filter((d) => d.genre === "composant");
  const cle = JSON.stringify([mode, cleContexte, ids, source, graine, densite, normale, matieres, definition, champs]);
  const courant = apercu?.avant === modele && apercu.cle === cle ? apercu : null;
  const enFaces = mode === "varier" && ids.length === faces.length && faces.length > 0;
  const titre = mode === "disperser" ? "planche.varier.disperser" : "planche.varier.varier";
  useEffect(() => {
    afficher(courant?.marques ?? []);
    return () => afficher([]);
  }, [courant, afficher]);
  useEffect(() => setMessage(null), [cle, modele]);
  const apercevoir = () => {
    setApercu(null);
    setMessage(null);
    const champ = (k: Chiffre) => nombre(champs[k]);
    if (!graine.trim()) { setMessage(t("planche.varier.err.reglages")); return; }
    // Chaque réglage lu doit avoir été saisi (ou reçu par « Transformation neutre ») : aucune valeur supposée.
    const requis: readonly Chiffre[] = mode === "disperser" ? ["quantite", "ecart", "r0", "r1", "e0", "e1"]
      : enFaces ? ["h0", "h1"] : ["dx", "dy", "dz", "retirer", "r0", "r1", "e0", "e1", ...(definition ? ["proportion" as const] : [])];
    if (requis.some((k) => !champs[k].trim())) { setMessage(t("planche.varier.err.reglages")); return; }
    const retenir = (apres: Modele, marques: readonly MarqueVariation[], resume: string, selection: readonly string[]) => setApercu({ avant: modele, apres, marques, idsAvant: [...ids], contexteAvant: cleContexte, resume, selection, cle });
    if ((mode === "disperser" || enFaces) && !peutVarierDansVariante(modele, ids, mode, dans)) return setMessage(t("planche.varier.err.variante"));
    try {
      if (mode === "disperser") {
        const o = sources.find((x) => x.definition === source);
        if (!o || faces.length === 0 || faces.length !== ids.length) return setMessage(t("planche.varier.err.selection"));
        const p = dispersionNative(modele, faces, { graine, quantite: { genre: densite ? "densite" : "nombre", valeur: champ("quantite") }, ecart: champ("ecart"), angle: [champ("r0"), champ("r1")], echelle: [champ("e0"), champ("e1")], normale }, dans);
        if (!p.ok) return setMessage(t(erreurs[p.raison], { n: "attendu" in p ? String(p.attendu) : "—", k: "disponible" in p ? String(p.disponible) : "—" }));
        const r = appliquerDispersionNative(modele, o.id, p.poses, dans);
        if (!r) return setMessage(t("planche.varier.err.selection"));
        retenir(r.modele, p.poses.map((x) => ({ position: x.position })), t("planche.varier.fait.dispersion", { n: String(p.attendu) }), r.rapport.crees.filter((x) => x.startsWith("o")));
      } else if (enFaces) {
        const p = proposerVariationFaces(faces, graine, [champ("h0"), champ("h1")]);
        if (!p.ok) return setMessage(t(erreurs[p.raison]));
        const r = pousserTirerFaces(modele, p.faces, p.hauteurs, dans ? { dans } : {});
        const marques = p.faces.flatMap((f, i) => {
          const face = c.faces[f]!, pt = positionsFace(c, face).exterieur[0], h = p.hauteurs[i]!;
          return pt ? [{ position: { x: pt.x + h * face.normale.x, y: pt.y + h * face.normale.y, z: pt.z + h * face.normale.z } }] : [];
        });
        retenir(r.modele, marques, t("planche.varier.fait.faces", { n: String(p.faces.length) }), []);
      } else {
        if (objets.length === 0 || objets.length !== ids.length) return setMessage(t("planche.varier.err.selection"));
        const p = proposerVariationOccurrences(objets, { graine, translation: [[-champ("dx"), champ("dx")], [-champ("dy"), champ("dy")], [-champ("dz"), champ("dz")]], rotation: [champ("r0"), champ("r1")], echelle: [champ("e0"), champ("e1")], materiaux: matieres, retirerPourcent: champ("retirer"), ...(definition ? { remplacement: { definition, pourcent: champ("proportion") } } : {}) });
        if (!p.ok) return setMessage(t(erreurs[p.raison]));
        const base = preparerOccurrencesPourVariation(modele, objets, dans);
        if (!base) return setMessage(t("planche.varier.err.variante"));
        const variantes = p.modifications.map((x) => ({ ...x, id: base.associer(x.id) }));
        const r = appliquerVariationOccurrences(base.modele, variantes, p.retires.map(base.associer), dans ? { dans } : {});
        const nouveau = contexte(r.modele, dans);
        const marquer = (id: string, retiree: boolean): MarqueVariation[] => {
          const o = retiree ? c.occurrences[id] : nouveau.occurrences[base.associer(id)];
          return o ? [{ position: appliquer(o.transformation, {x:0,y:0,z:0}), retiree }] : [];
        };
        retenir(r.modele, [...p.modifications.flatMap((x) => marquer(x.id,false)), ...p.retires.flatMap((x) => marquer(x,true))], t("planche.varier.fait.objets", { n: String(p.modifications.length), r: String(p.retires.length), p: String(p.remplacement) }), variantes.map((x) => x.id));
      }
    } catch {
      setMessage(t("planche.varier.err.appliquer"));
    }
  };
  const champ = (k: Chiffre) => <label key={k}>{t(etiquettes[k])}{" "}<ChampNombre data-varier-champ={k} inputMode="decimal" maxLength={18} onKeyDown={(e) => e.stopPropagation()} value={champs[k]} onChange={(e) => setChamps({ ...champs, [k]: e.currentTarget.value })} /></label>;
  const stop = (e: { stopPropagation(): void }) => e.stopPropagation();
  return <section className="planche-controle" data-planche-variation={mode}>
    <h4>{t(titre)}</h4>
    <button type="button" onClick={retour}>{t("planche.varier.retour")}</button>
    <p>{t("planche.varier.resume", { faces: String(faces.length), objets: String(objets.length) })}</p>
    <label>{t("planche.varier.graine")} <input data-varier-graine value={graine} maxLength={100} onKeyDown={stop} onChange={(e) => setGraine(e.currentTarget.value)} /></label>
    {mode === "disperser" ? <>
      <label>{t("planche.varier.source")} <select data-varier-source value={source} onKeyDown={stop} onChange={(e) => setSource(e.currentTarget.value)}>
        <option value="">{t("planche.varier.choisir")}</option>{sources.map((o) => <option key={o.definition} value={o.definition}>{o.nom ?? modele.definitions[o.definition]?.nom ?? o.id}</option>)}
      </select></label>
      <label>{t("planche.varier.unite")} <select value={densite ? "densite" : "nombre"} onKeyDown={stop} onChange={(e) => setDensite(e.currentTarget.value === "densite")}><option value="nombre">{t("planche.varier.nombre")}</option><option value="densite">{t("planche.varier.densite")}</option></select></label>
      {champ("quantite")}{champ("ecart")}
      <label><input type="checkbox" data-varier-normale checked={normale} onChange={(e) => setNormale(e.currentTarget.checked)} />{t("planche.varier.normale")}</label>
    </> : enFaces ? <>{champ("h0")}{champ("h1")}</> : <>
      {(["dx","dy","dz","retirer"] as const).map(champ)}
      <label>{t("planche.varier.matieres")} <select multiple onKeyDown={stop} value={[...matieres]} onChange={(e) => setMatieres(Array.from(e.currentTarget.selectedOptions, (o) => o.value))}>
        {Object.values(modele.annotations?.materiaux ?? {}).map((m) => <option key={m.id} value={m.id} translate="no">{m.nom}</option>)}
      </select></label>
      <label>{t("planche.varier.remplacement")} <select data-varier-remplacement value={definition} onKeyDown={stop} onChange={(e) => setDefinition(e.currentTarget.value)}>
        <option value="">{t("planche.varier.aucun")}</option>{definitions.map((d) => <option key={d.id} value={d.id} translate="no">{d.nom}</option>)}
      </select></label>
      {definition && champ("proportion")}
    </>}
    {!enFaces && (["r0","r1","e0","e1"] as const).map(champ)}
    {!enFaces && <button type="button" data-varier-neutre onClick={() => setChamps(Object.fromEntries(Object.entries(champs).map(([k, v]) => [k, v.trim() ? v : NEUTRE[k as Chiffre] ?? v])) as Record<Chiffre, string>)}><IconeSandbox nom="transformationNeutre" /> {t("planche.varier.neutre")}</button>}
    <p>{t("planche.varier.aide")}</p>
    <button type="button" data-varier-apercu disabled={lecture} onClick={apercevoir}>{t("planche.varier.apercu")}</button>
    {courant && <output data-varier-resultat>{courant.resume}</output>}
    {message && <p role="alert">{message}</p>}
    <button type="button" data-varier-appliquer disabled={!courant || lecture} onClick={() => {
      if (!courant) return;
      if (!appliquerResultat(courant)) setMessage(t("planche.varier.err.appliquer"));
      setApercu(null);
    }}>{t("planche.varier.appliquer")}</button>
  </section>;
}
