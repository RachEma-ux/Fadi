import { t } from "../messages";
import { AxesSurTerrain, voirieOsm } from "./axes-sur-terrain";
import type { ZoneAxes } from "@parcours/sandbox-planche-model";
import { LignesPonts } from "./bati-du-site-vue";
import { useEffect, useMemo, useRef, useState } from "react";
import { axesDuContexte, batiDuContexte, cadreDansDessin, contexteSiteDe, ecartAuCentre, emplacementDansEmprise, chargerContexteSite, type ContexteLu, type Emplacement, type Modele } from "@parcours/sandbox-planche-model";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import type { IconeInterface } from "../pictogrammes/interface";
import { couchesParRole, etatJeuPlanche, importerJeuPlanche, ligneCouchePlanche, lireEtatJeuPlanche, listerJeuxPlanche, resumeJeuPlanche, roleRetenu, texteJeuChange, texteRole,
  type CouchePlanche, type EtatJeuPlanche, type JeuPlanche, type RolePlanche } from "./jeu-contexte-planche";
import { ErreurTerrainGeoData } from "./terrain-geodata";

/** Lecture des jeux et de l'état d'un jeu, injectable pour les rendus statiques des tests. */
export interface DepartJeu { readonly jeux?: readonly JeuPlanche[] | "erreur"; readonly jeuId?: string; readonly etat?: EtatJeuPlanche; readonly choix?: Readonly<Record<string, RolePlanche>> }

interface Props {
  readonly e: Emplacement | null;
  readonly modele: Modele;
  readonly lecture: boolean;
  readonly titre: string;
  readonly appliquer: (avant: Modele, apres: Modele, titre: string) => boolean;
  readonly depart?: DepartJeu;
}

const ICONE_ETAT: Readonly<Record<CouchePlanche["etat"], IconeInterface>> = { prete: "couchePrete", depassement: "coucheDepassement", "non-evaluee": "coucheNonEvaluee" };
// Nombres écrits en français, langue source (D-163) : en anglais, la traduction de l'affichage les convertit (virgule
// décimale en point). Un format anglais ici serait relu comme français : « 1,000 » deviendrait « 1.000 ».
const metres = (n: number) => Math.round(n).toLocaleString("fr-FR");
/** Côté du jeu affiché exact (750,5 m reste 750,5 m). */
const coteExact = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 6 });

/**
 * T12-6 · contexte du site depuis un jeu de contexte GeoData : bornage, couches et plafonds viennent du jeu ; la Planche
 * ne choisit plus de couche dans le catalogue. Le jeu n'est utilisable que si l'Emplacement est dans son bornage. Une
 * couche sans rôle déclaré n'est posée qu'après le choix d'un rôle compatible. Lecture, puis pose en un seul pas.
 */
export function ContexteJeu({ e, modele, lecture, titre, appliquer, depart }: Props) {
  const [jeux, setJeux] = useState<readonly JeuPlanche[] | "lecture" | "erreur">(depart?.jeux ?? "lecture");
  const pose = contexteSiteDe(modele)?.info.origine ?? null;
  const [jeuId, setJeuId] = useState(depart?.jeuId ?? pose?.jeuId ?? "");
  const [etat, setEtat] = useState<{ id: string; etat: EtatJeuPlanche | "lecture" | "erreur" | "inaccessible" } | null>(depart?.etat && depart.jeuId ? { id: depart.jeuId, etat: depart.etat } : null);
  const [choix, setChoix] = useState<Readonly<Record<string, RolePlanche>>>(depart?.choix ?? {});
  const [voirieId, setVoirieId] = useState("");
  const [batiId, setBatiId] = useState<string | null>(null);
  const [releve, setReleve] = useState<{ cle: string; revision: number; nom: string | null; voirie: ContexteLu; bati: ContexteLu | null } | null>(null);
  const [action, setAction] = useState<null | "lecture" | "revision" | "etat-change" | "erreur" | "vide" | "pose">(null);
  const demande = useRef(0);

  async function lireEtat(id: string) {
    const n = ++demande.current;
    setEtat({ id, etat: "lecture" }); setReleve(null); setAction(null);
    try { const r = await etatJeuPlanche(id); if (n === demande.current) setEtat({ id, etat: r ?? "erreur" }); }
    catch (x) { if (n === demande.current) setEtat({ id, etat: x instanceof ErreurTerrainGeoData && x.code === "ferme" ? "inaccessible" : "erreur" }); }
  }
  useEffect(() => {
    if (depart?.jeux) return;
    let vivant = true;
    listerJeuxPlanche().then((r) => { if (vivant) setJeux(r ?? "erreur"); }, () => { if (vivant) setJeux("erreur"); });
    if (pose) void lireEtat(pose.jeuId);
    return () => { vivant = false; };
    // Lecture à l'ouverture seulement : rien ne se relit seul ensuite.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const jeu = Array.isArray(jeux) ? jeux.find((j) => j.id === jeuId) ?? null : null;
  const lu = etat && etat.id === jeuId && typeof etat.etat === "object" ? etat.etat : null;
  const parRole = lu ? couchesParRole(lu, choix) : { voirie: [], bati: [] };
  const voirie = parRole.voirie.find((c) => c.coucheId === voirieId) ?? (parRole.voirie.length === 1 ? parRole.voirie[0] : undefined);
  const bati = batiId === null ? (parRole.bati.length === 1 ? parRole.bati[0] : undefined) : parRole.bati.find((c) => c.coucheId === batiId);
  const dedans = !!(e && lu?.emprise && emplacementDansEmprise(e, lu.emprise));
  const cle = `${jeuId}/${lu?.revision}/${voirie?.coucheId}/${bati?.coucheId ?? ""}`;
  const actuel = releve && releve.cle === cle ? releve : null;
  const axes = useMemo(() => (e && actuel ? axesDuContexte(e, actuel.voirie.objets, voirie && roleRetenu(voirie, choix[voirie.coucheId])?.origine) : null), [e, actuel, voirie, choix]);
  const batiLu = useMemo(() => (e && actuel?.bati && bati ? batiDuContexte(e, actuel.bati.objets, roleRetenu(bati, choix[bati.coucheId])?.origine) : null), [e, actuel, bati, choix]);
  const changement = pose ? (etat?.id === pose.jeuId ? (etat.etat === "inaccessible" ? texteJeuChange(pose.revision, null) : typeof etat.etat === "object" ? texteJeuChange(pose.revision, etat.etat.revision) : null) : null) : null;

  const effacer = () => { demande.current++; setReleve(null); setAction(null); };
  async function lire() {
    if (!lu?.emprise || !voirie || !dedans) return;
    const n = ++demande.current;
    const emprise = lu.emprise;
    setAction("lecture"); setReleve(null);
    try {
      const r = await importerJeuPlanche(jeuId, lu.revision, bati ? [voirie, bati] : [voirie], emprise);
      if (n !== demande.current) return;
      const v = r?.couches.find((c) => c.coucheId === voirie.coucheId);
      if (!r || !v) return setAction("erreur");
      setReleve({ cle, revision: r.revision, nom: r.nom, voirie: v, bati: bati ? r.couches.find((c) => c.coucheId === bati.coucheId) ?? null : null });
      setAction(null);
    } catch (x) {
      if (n !== demande.current) return;
      if (x instanceof ErreurTerrainGeoData && x.code === "conflit") {
        const recompte = lireEtatJeuPlanche(x.corps, emprise);
        if (recompte) { setEtat({ id: jeuId, etat: recompte }); return setAction("etat-change"); }
        return setAction("revision");
      }
      setAction("erreur");
    }
  }
  const osm = voirieOsm(actuel?.voirie);
  function poser(zone?: ZoneAxes) {
    if (!e || !actuel || !jeu || !voirie || lecture) return;
    const rv = roleRetenu(voirie, choix[voirie.coucheId]);
    const rb = bati ? roleRetenu(bati, choix[bati.coucheId]) : null;
    if (!rv) return;
    const r = chargerContexteSite(modele, e, actuel.voirie, jeu.coteM, actuel.bati ? "Contexte GeoData" : "Voirie GeoData", actuel.bati,
      { type: "jeu", jeuId, revision: actuel.revision, nom: actuel.nom, roles: { voirie: rv.origine, bati: rb?.origine ?? null } }, zone);
    if (!r.ok) return setAction("vide");
    setAction(appliquer(modele, r.modele, titre) ? "pose" : "erreur");
  }

  const cadre = e && lu?.emprise ? cadreDansDessin(e, lu.emprise) : [];
  const pts = [...(axes?.segments ?? []), ...(batiLu?.segments.filter(([a, b]) => a.z === 0 && b.z === 0) ?? [])];
  const xs = [...pts.flatMap(([a, b]) => [a.x, b.x]), ...cadre.map((p) => p.x)], ys = [...pts.flatMap(([a, b]) => [a.y, b.y]), ...cadre.map((p) => p.y)];
  const echelle = jeu ? jeu.coteM / 2 : 1;
  const provenances = [["", actuel?.voirie ?? null], [" du bâti", actuel?.bati ?? null]] as const;

  return <>
    {jeux === "lecture" && <p role="status">Lecture des jeux de contexte…</p>}
    {jeux === "erreur" && <p role="alert">GeoData indisponible.</p>}
    {Array.isArray(jeux) && jeux.length === 0 && <p data-c3-sans-jeu>Aucun jeu de contexte : préparez-en un dans GeoData.</p>}
    {Array.isArray(jeux) && jeux.length > 0 && <label>Jeu de contexte
      <select data-c3-jeu value={jeuId} disabled={lecture} onChange={(x) => { setJeuId(x.target.value); setChoix({}); setVoirieId(""); setBatiId(null); effacer(); if (x.target.value) void lireEtat(x.target.value); }}>
        <option value="">Choisir</option>
        {jeux.map((j) => <option translate="no" key={j.id} value={j.id}>{j.nom}</option>)}
      </select></label>}
    {jeu && <div>Bornage du jeu<span data-c3-jeu-cote>{jeu.borneParZone ? `Zone de ${coteExact(jeu.coteM)} m au plus` : `Carré de ${coteExact(jeu.coteM)} m`}</span></div>}
    {changement && <p role="alert" data-c3-jeu-change>{changement}</p>}
    {pose && <button type="button" data-c3-relire-jeu disabled={lecture || etat?.etat === "lecture"} onClick={() => { setJeuId(pose.jeuId); void lireEtat(pose.jeuId); }}>
      <IconeSandbox nom="contexteRelireJeu" />Relire le jeu</button>}
    {etat?.id === jeuId && etat.etat === "lecture" && <p role="status">Lecture de l’état du jeu…</p>}
    {etat?.id === jeuId && etat.etat === "inaccessible" && <p role="alert">Jeu non accessible</p>}
    {etat?.id === jeuId && etat.etat === "erreur" && <p role="alert">GeoData indisponible.</p>}
    {lu && <>
      <div>État recompté<span data-c3-jeu-resume>{resumeJeuPlanche(lu)}</span></div>
      {!lu.emprise && <p role="alert">Bornage du jeu non évalué : recentrez le jeu dans GeoData.</p>}
      {e && lu.emprise && <div>Écart à l’emplacement<span data-c3-jeu-ecart>{`Centre du jeu à ${metres(ecartAuCentre(e, lu.emprise))} m de l’emplacement`}</span></div>}
      {e && lu.emprise && !dedans && <p role="alert" data-c3-hors-bornage>L’emplacement de la Planche est hors du bornage de ce jeu.</p>}
      <ul className="planche-c3-couches">{lu.couches.map((c) => {
        const r = c.role;
        return <li key={c.coucheId} data-c3-couche={c.etat}>
          <IconeSandbox nom={ICONE_ETAT[c.etat]} />
          <span>{ligneCouchePlanche(c)}</span>
          {c.etat === "prete" && r?.declare && <small data-c3-role={r.declare}>{texteRole(r.declare)}</small>}
          {c.etat === "prete" && r && !r.declare && r.compatibles.length > 0 && <label data-c3-role-choix>Rôle non déclaré
            <select value={choix[c.coucheId] ?? ""} disabled={lecture} onChange={(x) => { const v = x.target.value as RolePlanche | ""; setChoix(({ [c.coucheId]: _, ...reste }) => (v ? { ...reste, [c.coucheId]: v } : reste)); effacer(); }}>
              <option value="">Choisir un rôle</option>
              {r.compatibles.map((k) => <option key={k} value={k}>{texteRole(k)}</option>)}
            </select></label>}
          {c.etat === "prete" && r && !r.declare && r.compatibles.length > 0 && !choix[c.coucheId] && <small data-c3-non-posee>Sans rôle choisi, la couche n’est pas posée.</small>}
          {c.etat === "prete" && r && !r.declare && r.compatibles.length === 0 && <small>Aucun rôle possible pour cette géométrie : couche non posée.</small>}
        </li>;
      })}</ul>
      {lu.attributionOsm && <p data-c3-jeu-attribution-osm translate="no">{lu.attributionOsm}</p>}
      {parRole.voirie.length > 1 && <label>Couche de voirie
        <select value={voirie?.coucheId ?? ""} disabled={lecture} onChange={(x) => { setVoirieId(x.target.value); effacer(); }}>
          <option value="">Choisir</option>
          {parRole.voirie.map((c) => <option translate="no" key={c.coucheId} value={c.coucheId}>{c.titre}</option>)}
        </select></label>}
      {parRole.bati.length > 1 && <label>Couche bâtie
        <select value={bati?.coucheId ?? ""} disabled={lecture} onChange={(x) => { setBatiId(x.target.value); effacer(); }}>
          <option value="">Sans bâti</option>
          {parRole.bati.map((c) => <option translate="no" key={c.coucheId} value={c.coucheId}>{c.titre}</option>)}
        </select></label>}
      {parRole.voirie.length === 0 && <p role="alert" data-c3-sans-voirie>Aucune couche de voirie prête dans ce jeu : rien n’est posé.</p>}
      <button type="button" data-c3-lire-jeu disabled={lecture || !voirie || !dedans || action === "lecture"} onClick={() => void lire()}>
        <IconeSandbox nom="contexteLireJeu" />Lire le jeu</button>
    </>}
    {action === "revision" && <p role="alert">Jeu modifié dans GeoData depuis son ouverture : relisez-le.</p>}
    {action === "etat-change" && <p role="alert" data-c3-etat-change>Une couche n’est plus prête : rien n’est lu. Les états ont été recomptés.</p>}
    {action === "erreur" && <p role="alert">GeoData indisponible.</p>}
    {actuel && provenances.map(([suffixe, c]) => c && <div key={suffixe} className="planche-c3-provenance">
      <div>{`Source${suffixe}`}<span translate={c.source ? "no" : undefined}>{c.source ?? "Non évaluée"}</span></div>
      <div>{`Version${suffixe}`}<span translate={c.libelle ? "no" : undefined}>{c.libelle ?? "Non évaluée"}</span></div>
      <div>{`Licence${suffixe}`}<span translate={c.licence ? "no" : undefined}>{c.licence ?? "Non évaluée"}</span></div>
      <div>{`Attribution${suffixe}`}<span data-c3-attribution translate={c.attribution ? "no" : undefined}>{c.attribution ?? "Non évaluée"}</span></div>
    </div>)}
    {actuel && axes && <>
      <div>Axes de voirie lus<span data-c3-axes={axes.axes}>{axes.axes}</span></div>
      {axes.ignores > 0 && <div>Objets non linéaires écartés<span>{axes.ignores}</span></div>}
      <div>Largeur des voies<span>Non évaluée</span></div>
      <LignesPonts ponts={axes.ponts} />
      {batiLu && <div>Bâti<span data-c3-bati="evalue">{`${batiLu.batiments.length} emprise(s), ${batiLu.batiments.filter((b) => b.hauteur.etat === "evaluee").length} hauteur(s) évaluée(s)`}</span></div>}
      {batiLu && <p>Hauteur lue de l’attribut height en mètres seulement ; les niveaux ne sont jamais convertis en hauteur.</p>}
      {xs.length > 0 && <svg data-c3-apercu viewBox={`${Math.min(...xs)} ${-Math.max(...ys)} ${Math.max(...xs) - Math.min(...xs)} ${Math.max(...ys) - Math.min(...ys)}`} style={{ width: "100%", height: "auto", background: "var(--plan-fond)" }} role="img" aria-label="Aperçu de la voirie">
        <g stroke="currentColor" strokeWidth={echelle / 100} fill="none">{pts.map(([a, b], i) => <line key={i} x1={a.x} y1={-a.y} x2={b.x} y2={-b.y} />)}</g>
        <polygon data-c3-bornage points={cadre.map((p) => `${p.x},${-p.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={echelle / 150} strokeDasharray={`${echelle / 30} ${echelle / 50}`} />
      </svg>}
      <p>{actuel.bati ? "Voirie et bâti seront posés en un groupe, annulable en une étape." : "La voirie sera posée au sol en un groupe, annulable en une étape."}</p>
    </>}
    {action === "vide" && <p role="alert">Aucun axe de voirie dans le bornage.</p>}
    {action === "pose" && <p role="status">{actuel?.bati ? "Voirie et bâti posés." : "Voirie posée."}</p>}
    {e && osm && jeu && voirie && dedans && actuel && <AxesSurTerrain key={cle} modele={modele} e={e} lu={actuel.voirie} cote={jeu.coteM} role={roleRetenu(voirie,choix[voirie.coucheId])?.origine} lecture={lecture || action==="pose"} bati={!!actuel.bati} poser={poser} />}
    <button type="button" className="est-principal" disabled={lecture || !actuel || !dedans || action === "pose"} onClick={()=>poser()}>{osm ? t("planche.axesTerrain.plat") : "Poser dans la Planche"}</button>
  </>;
}
