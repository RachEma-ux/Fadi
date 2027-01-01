import { budgetNavigateur } from "../../../lib/calcul/budget";
import { useEffect, useRef, useState } from "react";
import { BUDGET_IMPRESSION, NOM_STL_IMPRESSION, enteteStl, exporterStlImpression, type CibleImpression, type MaillageImpression, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { CreditsHorsFichier } from "./credits-hors-fichier";
import { MAX_PROFILS_IMPRESSION, lireProfilsImpression, enregistrerProfilImpression, supprimerProfilImpression, cleProfilImpression, type ProfilImpression } from "./profils-impression";
import type { DemandeImpression, ReponseImpression } from "./impression-3d.worker";
import { VueImpressionRelief, type PropsRelief } from "./vue-impression-relief";
import { SectionPliable } from "./section-pliable";

type Rapport = Extract<ReponseImpression, { genre: "fini" }>["rapport"];
/** Refus que la personne peut lever après lecture du motif. */
type RefusForcable = "ouvert" | "non-mesurable";
const forcable = (r: string): r is RefusForcable => r === "ouvert" || r === "non-mesurable";
type MotifRefusStl = Exclude<Extract<ReturnType<typeof exporterStlImpression>, { ok: false }>["raison"], RefusForcable>;
type Champ = "x" | "y" | "z" | "echelle" | "seuil";
type Champs = Record<Champ, string>;
type Phase = "maillage" | "rayons" | "trop-long" | "erreur";
const CHAMPS = ["x", "y", "z", "echelle", "seuil"] as const;
const TITRES = { x: "planche.impression.x", y: "planche.impression.y", z: "planche.impression.z", echelle: "planche.impression.echelle", seuil: "planche.impression.seuil" } as const;
const nombre = (s: string) => /^\d+(?:[.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN;
const valide = (v: number) => Number.isFinite(v) && v >= 0.000001 && v <= 1_000_000;
const fmt = (x: number, sep: "." | ",") => String(Number(x.toFixed(5))).replace(".", sep);
const delaiMs = 5000;
const CLE_PHASE = { maillage: "planche.impression.maillage", rayons: "planche.impression.rayons", "trop-long": "planche.impression.trop-long", erreur: "planche.impression.erreur" } as const;
const CLE_REFUS_STL = {
  echelle: "planche.impression.erreur",
  vide: "planche.impression.erreur",
  coordonnees: "planche.impression.erreur",
  "volume-nul": "planche.impression.refus-volume-nul",
  degenerescence: "planche.impression.refus-degenerescence",
} as const;

export function compterFacesParois(parois: Rapport["parois"] | undefined) {
  const comptes = { fines: 0, inconnues: 0, partielles: 0 };
  if (!parois?.ok) return comptes;
  for (const objet of parois.objets) {
    for (const face of objet.faces) {
      if (face.fine) comptes.fines++;
      if (face.mm === null) comptes.inconnues++;
      else if (face.sansMesure > 0) comptes.partielles++;
    }
  }
  return comptes;
}

export interface PropsImpression {
  readonly modele: Modele;
  readonly selection: readonly CibleImpression[];
  readonly compte: string | null;
  readonly montrer: (mesh: MaillageImpression) => void;
  readonly surligner: (contours: readonly { readonly mesh: MaillageImpression; readonly ids: readonly string[] }[]) => void;
  readonly exporter: (texte: string) => void;
  /** G21-a : relief du site posé et comparé au dessin ; `null` : la portée « Relief du site » n'est pas proposée. */
  readonly relief?: PropsRelief | null;
}

/** `ouverture` change à chaque appel de la commande : la section « Impression 3D » s'ouvre et vient en haut du panneau. */
export function VueImpression({ modele, selection, compte, montrer, surligner, exporter, sep, relief = null, ouverture }: PropsImpression & { sep: "." | ","; ouverture?: number }) {
  const [champs, setChamps] = useState<Champs>({ x: "", y: "", z: "", echelle: "", seuil: "" });
  const [tout, setTout] = useState(false);
  const [portee, setPortee] = useState<"selection" | "tout" | "relief">("selection");
  const surRelief = portee === "relief" && relief !== null;
  const [nom, setNom] = useState("");
  const [profilsUi, setProfilsUi] = useState<{ compte: string; profils: readonly ProfilImpression[] } | null>(null);
  const [profilRefuse, setProfilRefuse] = useState(false);
  const [profilEnCours, setProfilEnCours] = useState(false);
  const sessionProfils = useRef<{ compte: string; arret: AbortController; ecriture: boolean } | null>(null);
  const profils = profilsUi?.compte === compte ? profilsUi.profils : [];
  const profilsLus = compte !== null && profilsUi?.compte === compte;
  useEffect(() => {
    setProfilRefuse(false); setProfilEnCours(false); setNom(""); setProfilsUi(null);
    if (compte === null) return;
    const session = { compte, arret: new AbortController(), ecriture: false };
    sessionProfils.current = session;
    void lireProfilsImpression(compte, session.arret.signal).then(
      (p) => { if (sessionProfils.current === session) setProfilsUi({ compte, profils: p }); },
      () => { if (sessionProfils.current === session) setProfilRefuse(true); },
    );
    return () => { sessionProfils.current = null; session.arret.abort(); };
  }, [compte]);
  const modifierProfils = (modifier: (compte: string, signal: AbortSignal) => Promise<readonly ProfilImpression[]>) => {
    const session = sessionProfils.current;
    if (!profilsLus || !session || session.compte !== compte || session.ecriture) return;
    session.ecriture = true;
    setProfilEnCours(true); setProfilRefuse(false);
    void modifier(session.compte, session.arret.signal).then(
      (p) => { if (sessionProfils.current === session) setProfilsUi({ compte: session.compte, profils: p }); },
      () => { if (sessionProfils.current === session) setProfilRefuse(true); },
    ).finally(() => {
      session.ecriture = false;
      if (sessionProfils.current === session) setProfilEnCours(false);
    });
  };
  const [phase, setPhase] = useState<Phase | null>(null);
  const [forcer, setForcer] = useState<RefusForcable | null>(null);
  const [affiche, setAffiche] = useState(false);
  const [refus, setRefus] = useState<MotifRefusStl | null>(null);
  const [termine, setTermine] = useState<{ rapport: Rapport; cle: string; modele: Modele } | null>(null);
  const actif = useRef<(() => void) | null>(null);
  const [x, y, z, echelle, seuilMm] = CHAMPS.map((k) => nombre(champs[k])) as [number, number, number, number, number];
  const ok = [x, y, z, echelle, seuilMm].every(valide);
  const cle = JSON.stringify([champs, tout ? "tout" : selection]);
  const rapport = termine?.cle === cle && termine.modele === modele ? termine.rapport : null;
  const bilan = rapport?.encombrement;
  const omis = rapport?.omis;
  const parois = rapport?.parois;
  const occupe = phase === "maillage" || phase === "rayons";
  const compteParois = compterFacesParois(parois);

  useEffect(() => {
    setPhase(null); setTermine(null); setForcer(null); setAffiche(false); setRefus(null);
    return () => actif.current?.();
  }, [cle, modele]);

  useEffect(() => {
    if (!affiche || !rapport?.parois?.ok) { surligner([]); return; }
    const faces = rapport.parois.objets;
    surligner(rapport.maillages.map((mesh, i) => ({ mesh, ids: faces[i]?.faces.filter((f) => f.fine).map((f) => f.id) ?? [] })));
    return () => surligner([]);
  }, [affiche, rapport, surligner]);

  const lancer = () => {
    actif.current?.();
    setTermine(null); setForcer(null); setAffiche(false); setRefus(null);
    if (!ok) return;
    if (typeof Worker === "undefined") { setPhase("erreur"); return; }
    let w: Worker | undefined, horloge: ReturnType<typeof setTimeout> | undefined;
    let rendrePlace: () => void = () => {};
    const clore = () => {
      if (actif.current !== clore) return;
      actif.current = null;
      clearTimeout(horloge);
      w?.terminate();
      rendrePlace();
    };
    actif.current = clore;
    setPhase("maillage");
    // Le délai part avec le calcul, une fois une place obtenue parmi les calculs de la page.
    const renoncer = budgetNavigateur.prendre((rendre) => {
      rendrePlace = rendre;
      horloge = setTimeout(() => { clore(); setPhase("trop-long"); }, delaiMs);
      try {
        w = new Worker(new URL("./impression-3d.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-impression" });
        w.onmessage = ({ data }: MessageEvent<ReponseImpression>) => {
          if (actif.current !== clore) return;
          if (data.genre === "fini") { clore(); setPhase(null); setTermine({ rapport: data.rapport, cle, modele }); }
          else setPhase(data.genre);
        };
        w.onerror = () => { if (actif.current === clore) { clore(); setPhase("erreur"); } };
        w.postMessage({ modele, cibles: tout ? "tout" : selection, plateauMm: [x, y, z], echelle, seuilMm } satisfies DemandeImpression);
      } catch { clore(); setPhase("erreur"); }
    });
    if (horloge === undefined) rendrePlace = renoncer;
  };

  const stl = (accord: boolean) => {
    if (!rapport) return;
    const r = exporterStlImpression(rapport, echelle, accord);
    setForcer(!r.ok && forcable(r.raison) ? r.raison : null);
    setRefus(!r.ok && !forcable(r.raison) ? r.raison : null);
    if (r.ok) exporter(r.export.contenu);
  };
  const prendre = (p: ProfilImpression) => {
    setNom(p.nom);
    setChamps({ x: String(p.plateauMm[0]), y: String(p.plateauMm[1]), z: String(p.plateauMm[2]), echelle: String(p.echelle), seuil: String(p.seuilMm) });
  };
  const nomPropre = nom.normalize("NFC").trim();
  const memeNom = (p: ProfilImpression) => cleProfilImpression(p.nom) === cleProfilImpression(nomPropre);
  const enregistre = profils.some(memeNom);
  const enregistrable = profilsLus && !profilEnCours && ok && nomPropre.length > 0 && !/[\x00-\x1f\x7f]/.test(nomPropre) && (enregistre || profils.length < MAX_PROFILS_IMPRESSION);
  const porteeCourante = surRelief ? "relief" : tout ? "tout" : "selection";
  return (
    <SectionPliable nom="impression-3d" titre={t("planche.impression.titre")} resultat={ouverture} defiler
      resume={<span className="planche-impression-ligne">{t(`planche.impression.${porteeCourante}`)}
        {!surRelief && <>{" · "}{bilan?.ok ? t("planche.impression.dimensions", { valeurs: bilan.dimensionsMm.map((d) => fmt(d, sep)).join(" x ") }) : t("planche.decoupe.bilan.non-evalue")}</>}</span>}>
    <section className="planche-controle" data-planche-impression-3d>
      <p className="inspecteur-aide">{t("planche.impression.aide")}</p>
      <label>{t("planche.impression.portee")}{" "}
        <select data-impression-portee value={surRelief ? "relief" : tout ? "tout" : "selection"} onChange={(e) => {
          const v = e.currentTarget.value as "selection" | "tout" | "relief";
          setPortee(v);
          if (v !== "relief") setTout(v === "tout");
        }} onKeyDown={(e) => e.stopPropagation()}>
          <option value="selection">{t("planche.impression.selection")}</option><option value="tout">{t("planche.impression.tout")}</option>
          {relief && <option value="relief">{t("planche.impression.relief")}</option>}
        </select>
      </label>
      {surRelief && <VueImpressionRelief relief={relief} champs={champs}
        champSaisi={(k, v) => setChamps({ ...champs, [k]: v })} />}
      {!surRelief && <>
      <fieldset>
        <legend>{t("planche.impression.parametres")}</legend>
        {CHAMPS.map((k) => <label key={k}>{t(TITRES[k])}{" "}<input data-impression-champ={k} inputMode="decimal" maxLength={18} value={champs[k]} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setChamps({ ...champs, [k]: e.target.value })} /></label>)}
      </fieldset>
      <fieldset>
        <legend>{t("planche.impression.profil")}</legend>
        <p className="inspecteur-aide">{t(compte ? "planche.impression.profil-serveur" : "planche.impression.profil-compte")}</p>
        {profilRefuse && <p role="alert">{t("planche.impression.profil-refus")}</p>}
        {profils.length > 0 && <select aria-label={t("planche.impression.profil")} data-impression-profils value="" onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { const p = profils.find((p) => p.nom === e.target.value); if (p) prendre(p); }}>
          <option value="">{t("planche.impression.charger")}</option>{profils.map((p) => <option value={p.nom} key={p.nom} translate="no">{p.nom}</option>)}
        </select>}
        <input aria-label={t("planche.impression.nom")} data-impression-nom maxLength={60} value={nom} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setNom(e.target.value)} />
        <button type="button" data-impression-enregistrer disabled={!enregistrable} onClick={() => modifierProfils((c, signal) => enregistrerProfilImpression(c, { nom: nomPropre, plateauMm: [x, y, z], echelle, seuilMm }, signal))}>{t("planche.impression.enregistrer")}</button>
        {enregistre && <button type="button" data-impression-supprimer disabled={profilEnCours} onClick={() => modifierProfils((c, signal) => supprimerProfilImpression(c, nomPropre, signal))}>{t("planche.impression.supprimer")}</button>}
      </fieldset>
      <p>{t("planche.impression.budget", { rayons: String(BUDGET_IMPRESSION.rayons), tests: String(BUDGET_IMPRESSION.tests) })}</p>
      <button type="button" data-impression-lancer disabled={!ok || (!tout && !selection.length) || occupe} onClick={lancer}>{t("planche.impression.lancer")}</button>
      {occupe && <button type="button" data-impression-annuler onClick={() => { actif.current?.(); setPhase(null); }}>{t("planche.impression.annuler")}</button>}
      {phase && <p role="status" data-impression-phase={phase}>{t(CLE_PHASE[phase])}</p>}
      {omis && (omis.aretesLibres > 0 || omis.annotations > 0) &&
        <p role="status" data-impression-omis data-impression-omis-aretes={omis.aretesLibres} data-impression-omis-annotations={omis.annotations}>
          {t("planche.impression.omis", { aretes: String(omis.aretesLibres), annotations: String(omis.annotations) })}
        </p>}
      {bilan?.ok === false && <p role="status">{t(bilan.raison === "vide" ? "planche.impression.vide" : "planche.impression.erreur")}</p>}
      {bilan?.ok && <>
        <output data-impression-dimensions>{t("planche.impression.dimensions", { valeurs: bilan.dimensionsMm.map((d) => fmt(d, sep)).join(" x ") })}</output>
        <p data-impression-depasse>{t("planche.impression.depasse", { axes: ["X", "Y", "Z"].filter((_, i) => bilan.depasse[i]).join(", ") || "-" })}</p>
        <p data-impression-borne>{t("planche.impression.borne", { valeurs: bilan.borneParAxe.join(" / ") })}</p>
        <h4>{t("planche.impression.ouverts")}</h4>
        <ul>{bilan.ouverts.map((o) => <li key={JSON.stringify(o.chemin)}><span translate="no">{o.nom}</span>{" "}<button type="button" onClick={() => montrer(o)}>{t("planche.impression.montrer")}</button></li>)}</ul>
        {bilan.nonMesurables.length > 0 && <div data-impression-non-mesurables>
          <h4>{t("planche.impression.non-mesurables")}</h4>
          <p className="inspecteur-aide">{t("planche.impression.non-mesurables-motif")}</p>
          <ul>{bilan.nonMesurables.map((o) => <li key={JSON.stringify(o.chemin)}><span translate="no">{o.nom}</span>{" "}<button type="button" onClick={() => montrer(o)}>{t("planche.impression.montrer")}</button></li>)}</ul>
        </div>}
        {bilan.volumesNuls.length > 0 && <div data-impression-volume-nul>
          <h4>{t("planche.impression.volumes-nuls")}</h4>
          <ul>{bilan.volumesNuls.map((o) => <li key={JSON.stringify(o.chemin)}><span translate="no">{o.nom}</span>{" "}<button type="button" onClick={() => montrer(o)}>{t("planche.impression.montrer")}</button></li>)}</ul>
        </div>}
        {parois && (parois.ok ? <>
          <p data-impression-parois>
            {t("planche.impression.fines", { n: String(compteParois.fines), inconnues: String(compteParois.inconnues) })}{" "}
            {compteParois.fines > 0 && <label><input type="checkbox" checked={affiche} onChange={(e) => setAffiche(e.target.checked)} />{t("planche.impression.surligner")}</label>}
          </p>
          {compteParois.partielles > 0 && <p data-impression-parois-partielles role="status">
            {t("planche.impression.partielles", { nombre: String(compteParois.partielles) })}
          </p>}
        </> : <p role="status">{t("planche.impression.limite")}</p>)}
        <p className="inspecteur-aide">{t("planche.impression.stl-aide")}</p>
        {rapport?.credits && enteteStl(NOM_STL_IMPRESSION, rapport.credits) === null && <CreditsHorsFichier credits={rapport.credits} />}
        <button type="button" data-impression-exporter onClick={() => stl(false)}>{t("planche.impression.stl")}</button>
        {forcer && <><p role="alert">{t(forcer === "ouvert" ? "planche.impression.refus" : "planche.impression.refus-non-mesurable")}</p><button type="button" data-impression-forcer onClick={() => stl(true)}>{t("planche.impression.forcer")}</button></>}
        {refus && <p role="alert" data-impression-refus={refus}>{t(CLE_REFUS_STL[refus])}</p>}
      </>}
      </>}
    </section>
    </SectionPliable>
  );
}
