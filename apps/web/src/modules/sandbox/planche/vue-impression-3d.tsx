import { useEffect, useRef, useState } from "react";
import { BUDGET_IMPRESSION, exporterStlImpression, type CibleImpression, type MaillageImpression, type Modele } from "@parcours/sandbox-planche-model";
import { t } from "../messages";
import { MAX_PROFILS_IMPRESSION, lireProfilsImpression, enregistrerProfilsImpression, type ProfilImpression } from "./profils-impression";
import type { DemandeImpression, ReponseImpression } from "./impression-3d.worker";

type Rapport = Extract<ReponseImpression, { genre: "fini" }>["rapport"];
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

export interface PropsImpression {
  readonly modele: Modele;
  readonly selection: readonly CibleImpression[];
  readonly compte: string | null;
  readonly montrer: (mesh: MaillageImpression) => void;
  readonly surligner: (contours: readonly { readonly mesh: MaillageImpression; readonly ids: readonly string[] }[]) => void;
  readonly exporter: (texte: string) => void;
}

export function VueImpression({ modele, selection, compte, montrer, surligner, exporter, sep }: PropsImpression & { sep: "." | "," }) {
  const [champs, setChamps] = useState<Champs>({ x: "", y: "", z: "", echelle: "", seuil: "" });
  const [tout, setTout] = useState(false);
  const [nom, setNom] = useState("");
  const [profilsUi, setProfilsUi] = useState<{ compte: string; profils: readonly ProfilImpression[] } | null>(null);
  const [profilRefuse, setProfilRefuse] = useState(false);
  const profils = profilsUi?.compte === compte ? profilsUi.profils : [];
  useEffect(() => {
    setProfilRefuse(false); setNom("");
    if (compte === null) { setProfilsUi(null); return; }
    try { setProfilsUi({ compte, profils: lireProfilsImpression(window.localStorage, compte) }); }
    catch { setProfilsUi({ compte, profils: [] }); setProfilRefuse(true); }
  }, [compte]);
  const modifierProfils = (p: readonly ProfilImpression[]) => {
    if (compte === null) return;
    try { enregistrerProfilsImpression(window.localStorage, compte, p); setProfilsUi({ compte, profils: p }); setProfilRefuse(false); }
    catch { setProfilRefuse(true); }
  };
  const [phase, setPhase] = useState<Phase | null>(null);
  const [forcer, setForcer] = useState(false);
  const [affiche, setAffiche] = useState(false);
  const [refus, setRefus] = useState(false);
  const [termine, setTermine] = useState<{ rapport: Rapport; cle: string; modele: Modele } | null>(null);
  const actif = useRef<(() => void) | null>(null);
  const [x, y, z, echelle, seuilMm] = CHAMPS.map((k) => nombre(champs[k])) as [number, number, number, number, number];
  const ok = [x, y, z, echelle, seuilMm].every(valide);
  const cle = JSON.stringify([champs, tout ? "tout" : selection]);
  const rapport = termine?.cle === cle && termine.modele === modele ? termine.rapport : null;
  const bilan = rapport?.encombrement;
  const parois = rapport?.parois;
  const occupe = phase === "maillage" || phase === "rayons";
  const nbFines = parois?.ok ? parois.objets.reduce((s, o) => s + o.faces.filter((f) => f.fine).length, 0) : 0;
  const nbInconnues = parois?.ok ? parois.objets.reduce((s, o) => s + o.faces.filter((f) => f.mm === null).length, 0) : 0;

  useEffect(() => {
    setPhase(null); setTermine(null); setForcer(false); setAffiche(false); setRefus(false);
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
    setTermine(null); setForcer(false); setAffiche(false); setRefus(false);
    if (!ok) return;
    if (typeof Worker === "undefined") { setPhase("erreur"); return; }
    let w: Worker;
    try { w = new Worker(new URL("./impression-3d.worker.ts", import.meta.url), { type: "module", name: "fadi-planche-impression" }); }
    catch { setPhase("erreur"); return; }
    const clore = () => {
      if (actif.current !== clore) return;
      actif.current = null;
      clearTimeout(horloge);
      w.terminate();
    };
    const horloge = setTimeout(() => { clore(); setPhase("trop-long"); }, delaiMs);
    actif.current = clore;
    w.onmessage = ({ data }: MessageEvent<ReponseImpression>) => {
      if (actif.current !== clore) return;
      if (data.genre === "fini") { clore(); setPhase(null); setTermine({ rapport: data.rapport, cle, modele }); }
      else setPhase(data.genre);
    };
    w.onerror = () => { if (actif.current === clore) { clore(); setPhase("erreur"); } };
    setPhase("maillage");
    try { w.postMessage({ modele, cibles: tout ? "tout" : selection, plateauMm: [x, y, z], echelle, seuilMm } satisfies DemandeImpression); }
    catch { clore(); setPhase("erreur"); }
  };

  const stl = (accord: boolean) => {
    if (!rapport) return;
    const r = exporterStlImpression(modele, rapport.maillages, echelle, accord);
    setForcer(!r.ok && r.raison === "ouvert");
    setRefus(!r.ok && r.raison !== "ouvert");
    if (r.ok) exporter(r.export.contenu);
  };
  const prendre = (p: ProfilImpression) => {
    setNom(p.nom);
    setChamps({ x: String(p.plateauMm[0]), y: String(p.plateauMm[1]), z: String(p.plateauMm[2]), echelle: String(p.echelle), seuil: String(p.seuilMm) });
  };
  const nomPropre = nom.trim();
  const memeNom = (p: ProfilImpression) => p.nom.toLocaleLowerCase("fr") === nomPropre.toLocaleLowerCase("fr");
  const enregistre = profils.some(memeNom);
  const enregistrable = compte !== null && ok && nomPropre.length > 0 && !/[\x00-\x1f\x7f]/.test(nomPropre) && (enregistre || profils.length < MAX_PROFILS_IMPRESSION);
  return (
    <section className="planche-controle" data-planche-impression-3d>
      <p className="inspecteur-aide">{t("planche.impression.aide")}</p>
      <label>{t("planche.impression.portee")}{" "}
        <select data-impression-portee value={tout ? "tout" : "selection"} onChange={(e) => setTout(e.currentTarget.value === "tout")} onKeyDown={(e) => e.stopPropagation()}>
          <option value="selection">{t("planche.impression.selection")}</option><option value="tout">{t("planche.impression.tout")}</option>
        </select>
      </label>
      <fieldset>
        <legend>{t("planche.impression.parametres")}</legend>
        {CHAMPS.map((k) => <label key={k}>{t(TITRES[k])}{" "}<input data-impression-champ={k} inputMode="decimal" maxLength={18} value={champs[k]} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setChamps({ ...champs, [k]: e.target.value })} /></label>)}
      </fieldset>
      <fieldset>
        <legend>{t("planche.impression.profil")}</legend>
        <p className="inspecteur-aide">{t(compte ? "planche.impression.profil-local" : "planche.impression.profil-compte")}</p>
        {profilRefuse && <p role="alert">{t("planche.impression.profil-refus")}</p>}
        {profils.length > 0 && <select aria-label={t("planche.impression.profil")} data-impression-profils value="" onKeyDown={(e) => e.stopPropagation()} onChange={(e) => { const p = profils.find((p) => p.nom === e.target.value); if (p) prendre(p); }}>
          <option value="">{t("planche.impression.charger")}</option>{profils.map((p) => <option value={p.nom} key={p.nom}>{p.nom}</option>)}
        </select>}
        <input aria-label={t("planche.impression.nom")} data-impression-nom maxLength={60} value={nom} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setNom(e.target.value)} />
        <button type="button" data-impression-enregistrer disabled={!enregistrable} onClick={() => modifierProfils([...profils.filter((p) => !memeNom(p)), { nom: nomPropre, plateauMm: [x, y, z], echelle, seuilMm }])}>{t("planche.impression.enregistrer")}</button>
        {enregistre && <button type="button" onClick={() => modifierProfils(profils.filter((p) => !memeNom(p)))}>{t("planche.impression.supprimer")}</button>}
      </fieldset>
      <p>{t("planche.impression.budget", { rayons: String(BUDGET_IMPRESSION.rayons), tests: String(BUDGET_IMPRESSION.tests) })}</p>
      <button type="button" data-impression-lancer disabled={!ok || (!tout && !selection.length) || occupe} onClick={lancer}>{t("planche.impression.lancer")}</button>
      {occupe && <button type="button" data-impression-annuler onClick={() => { actif.current?.(); setPhase(null); }}>{t("planche.impression.annuler")}</button>}
      {phase && <p role="status" data-impression-phase={phase}>{t(CLE_PHASE[phase])}</p>}
      {bilan?.ok === false && <p role="status">{t(bilan.raison === "vide" ? "planche.impression.vide" : "planche.impression.erreur")}</p>}
      {bilan?.ok && <>
        <output data-impression-dimensions>{t("planche.impression.dimensions", { valeurs: bilan.dimensionsMm.map((d) => fmt(d, sep)).join(" × ") })}</output>
        <p data-impression-depasse>{t("planche.impression.depasse", { axes: ["X", "Y", "Z"].filter((_, i) => bilan.depasse[i]).join(", ") || "—" })}</p>
        <p data-impression-borne>{t("planche.impression.borne", { valeurs: bilan.borneParAxe.join(" / ") })}</p>
        <h4>{t("planche.impression.ouverts")}</h4>
        <ul>{bilan.ouverts.map((o) => <li key={JSON.stringify(o.chemin)}>{o.nom}{" "}<button type="button" onClick={() => montrer(o)}>{t("planche.impression.montrer")}</button></li>)}</ul>
        {parois && (parois.ok ? <p data-impression-parois>{t("planche.impression.fines", { n: String(nbFines), inconnues: String(nbInconnues) })}{" "}{nbFines > 0 && <label><input type="checkbox" checked={affiche} onChange={(e) => setAffiche(e.target.checked)} />{t("planche.impression.surligner")}</label>}</p> : <p role="status">{t("planche.impression.limite")}</p>)}
        <p className="inspecteur-aide">{t("planche.impression.stl-aide")}</p>
        <button type="button" data-impression-exporter onClick={() => stl(false)}>{t("planche.impression.stl")}</button>
        {forcer && <><p role="alert">{t("planche.impression.refus")}</p><button type="button" data-impression-forcer onClick={() => stl(true)}>{t("planche.impression.forcer")}</button></>}
        {refus && <p role="alert">{t("planche.impression.erreur")}</p>}
      </>}
    </section>
  );
}
