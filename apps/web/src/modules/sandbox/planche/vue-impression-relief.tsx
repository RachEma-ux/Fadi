import { useEffect, useRef, useState } from "react";
import {
  echelleProposeeRelief, exporterStlImpression, solideDuRelief, tailleImprimeeRelief, type GrilleRelief, type Triplet,
} from "@parcours/sandbox-planche-model";
import { t, tn, type CleMessage } from "../messages";
import { SectionPliable } from "./section-pliable";
import "./vue-impression-relief.css";

/**
 * G21-a (visa du 22.12.2026) : impression 3D du relief du site, dans la vue Impression 3D de la Planche. Sections pliées,
 * dans l'ordre Relief, Socle, Plateau et échelle, Bilan, Références techniques ; le refus d'abord dans chaque résumé.
 * L'épaisseur du socle est saisie, sans valeur par défaut. Le bilan propose une échelle quand le relief dépasse le
 * plateau ; il ne la change jamais.
 */
export type MotifReliefG21 = "site" | "droits" | "echelle" | "profil" | "raccord" | "contours" | "terrain" | "couverture"
  | "controle" | "plateau" | "epaisseurs" | "socle" | "document" | "annule";
export type ResultatControleRelief =
  | { readonly ok: true; readonly dimensionsMm: readonly number[] }
  | { readonly ok: false; readonly motif: MotifReliefG21; readonly manquants?: number; readonly total?: number };

export interface PropsRelief {
  /** Qualification du relief posé (relu et comparé au site du dessin) ; `null` : aucun relief posé. */
  readonly qualification: {
    readonly source: string | null; readonly versionId: string; readonly empreinteVersion: string;
    readonly manquants: number | null; readonly total: number | null;
  } | null;
  readonly controler: (demande: { echelle: number; plateauMm: Triplet; seuilMm: number; socleMm: number }, signal: AbortSignal) =>
    Promise<{ readonly resultat: ResultatControleRelief; readonly grille: GrilleRelief | null }>;
  /** Repère du dessin au moment du contrôle : un changement (±0,00, nord…) périme le bilan. */
  readonly empreinteDessin: string;
  /** Téléchargement du STL du relief sous un nom neutre (ni site ni projet). */
  readonly exporter: (texte: string) => void;
}

const nombreSaisi = (s: string) => /^\d+(?:[.,]\d+)?$/.test(s.trim()) ? Number(s.trim().replace(",", ".")) : NaN;
const valide = (v: number) => Number.isFinite(v) && v >= 0.000001 && v <= 1_000_000;
/** Nombres d'interface écrits en fr-FR (espace insécable : 39 601 ne se coupe jamais) ; le traducteur les convertit. */
const nb = (v: number, decimales = 1) => v.toLocaleString("fr-FR", { maximumFractionDigits: decimales });

const CLE_BILAN: Partial<Record<MotifReliefG21, CleMessage>> = {
  droits: "planche.impression.bilan.droits",
  site: "planche.impression.bilan.site",
  document: "planche.impression.bilan.document",
  terrain: "planche.impression.bilan.terrain",
  epaisseurs: "planche.impression.bilan.epaisseurs",
};

export function VueImpressionRelief({ relief, champs, champSaisi }: {
  relief: PropsRelief;
  champs: { readonly x: string; readonly y: string; readonly z: string; readonly echelle: string; readonly seuil: string };
  champSaisi: (cle: "x" | "y" | "z" | "echelle" | "seuil", valeur: string) => void;
}) {
  const [socle, setSocle] = useState("");
  const [etat, setEtat] = useState<{ cle: string; resultat: ResultatControleRelief; grille: GrilleRelief | null } | null>(null);
  const [enCours, setEnCours] = useState(false);
  const arret = useRef<AbortController | null>(null);
  useEffect(() => () => arret.current?.abort(), []);
  const [x, y, z, echelle, seuilMm] = (["x", "y", "z", "echelle", "seuil"] as const).map((k) => nombreSaisi(champs[k])) as [number, number, number, number, number];
  const socleMm = nombreSaisi(socle);
  const plateauOk = [x, y, z, echelle, seuilMm].every(valide);
  const socleOk = valide(socleMm);
  const cle = JSON.stringify([champs, socle, relief.qualification?.versionId, relief.empreinteDessin]);
  const courant = etat?.cle === cle ? etat : null;
  const q = relief.qualification;
  const lacunes = q && q.manquants !== null && q.total !== null && q.manquants > 0 ? { manquants: q.manquants, total: q.total } : null;

  const controler = () => {
    arret.current?.abort();
    const a = new AbortController();
    arret.current = a;
    setEnCours(true);
    void relief.controler({ echelle, plateauMm: [x, y, z], seuilMm, socleMm }, a.signal).then(
      (r) => { if (!a.signal.aborted) setEtat({ cle, ...r }); },
      () => { if (!a.signal.aborted) setEtat({ cle, resultat: { ok: false, motif: "document" }, grille: null }); },
    ).finally(() => { if (arret.current === a) setEnCours(false); });
  };

  // Taille imprimée et échelle proposée, recalculées du solide relu (jamais de l'échelle changée d'office).
  const solide = courant?.grille && socleOk && valide(echelle) ? solideDuRelief(courant.grille, socleMm * echelle / 1000) : null;
  const taille = solide?.ok ? tailleImprimeeRelief(solide.empriseM, solide.hauteurReliefM, echelle, socleMm) : null;
  const proposee = solide?.ok && courant?.resultat.ok === false && courant.resultat.motif === "plateau"
    ? echelleProposeeRelief(solide.empriseM, solide.hauteurReliefM, [x, y, z], socleMm) : null;
  const r = courant?.resultat;
  const lacunesBilan = r && !r.ok && r.motif === "couverture" && r.manquants !== undefined && r.total !== undefined ? { manquants: r.manquants, total: r.total } : null;
  const resumeLacunes = (l: { manquants: number; total: number }) => tn("planche.impression.relief.lacunes", l.manquants, { manquants: nb(l.manquants, 0), total: nb(l.total, 0) });
  const resumeBilan = enCours ? t("planche.impression.bilan.encours") : !r ? t("planche.impression.bilan.non-controle")
    : r.ok ? t("planche.impression.bilan.ok")
    : lacunesBilan ? resumeLacunes(lacunesBilan)
    : r.motif === "plateau" ? (proposee !== null ? t("planche.impression.bilan.depasse", { n: nb(proposee, 0) }) : t("planche.impression.bilan.depasse-sans"))
    : t(CLE_BILAN[r.motif] ?? "planche.impression.bilan.controle");
  const bilanAlerte = !!r && !r.ok;
  const [refusStl, setRefusStl] = useState<string | null>(null);
  const stl = () => {
    setRefusStl(null);
    if (!solide?.ok || !r?.ok) { setRefusStl(cle); return; }
    const e = exporterStlImpression({ maillages: [solide.maillage], omis: { aretesLibres: 0, annotations: 0 } }, echelle);
    if (e.ok) relief.exporter(e.export.contenu);
    else setRefusStl(cle);
  };

  return (
    <div className="planche-impression-relief" data-impression-relief="">
      <SectionPliable nom="impression-relief" titre={t("planche.impression.relief")} alerte={!!lacunes} resultat={lacunes ? "lacunes" : undefined}
        resume={<span className="planche-impression-ligne">{lacunes ? resumeLacunes(lacunes)
          : t("planche.impression.relief.conforme", { source: q?.source ?? t("planche.impression.relief.source-inconnue"), points: q?.total != null ? nb(q.total, 0) : "-" })}</span>}>
        {lacunes && <p role="status">{t("planche.impression.relief.lacunes-aide")}</p>}
        <p className="inspecteur-aide">{t("planche.impression.relief.droits-aide")}</p>
      </SectionPliable>
      <SectionPliable nom="impression-socle" titre={t("planche.impression.socle")} alerte={!socleOk}
        resume={<span className="planche-impression-ligne">{socleOk ? t("planche.impression.socle.valeur", { mm: nb(socleMm, 2) }) : t("planche.impression.socle.a-saisir")}</span>}>
        <label>{t("planche.impression.socle.champ")}{" "}
          <input data-impression-socle inputMode="decimal" maxLength={18} value={socle} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => setSocle(e.target.value)} />
        </label>
        <p className="inspecteur-aide">{t("planche.impression.socle.aide")}</p>
      </SectionPliable>
      <SectionPliable nom="impression-plateau" titre={t("planche.impression.parametres")} alerte={!plateauOk}
        resume={<span className="planche-impression-ligne">{plateauOk ? t("planche.impression.plateau.resume", { x: nb(x), y: nb(y), z: nb(z), n: nb(echelle, 0) }) : t("planche.impression.plateau.a-saisir")}</span>}>
        {(["x", "y", "z", "echelle", "seuil"] as const).map((k) => <label key={k}>{t(`planche.impression.${k}`)}{" "}
          <input data-impression-champ={k} inputMode="decimal" maxLength={18} value={champs[k]} onKeyDown={(e) => e.stopPropagation()} onChange={(e) => champSaisi(k, e.target.value)} /></label>)}
      </SectionPliable>
      <SectionPliable nom="impression-bilan" titre={t("planche.impression.bilan")} alerte={bilanAlerte} resultat={r ? cle + JSON.stringify(r) : undefined}
        resume={<span className="planche-impression-ligne" data-impression-bilan-resume="">{resumeBilan}</span>}>
        {taille && <output data-impression-taille>{t("planche.impression.bilan.taille", { x: nb(taille[0]), y: nb(taille[1]), z: nb(taille[2]) })}</output>}
        {r && !r.ok && r.motif === "plateau" && <p className="inspecteur-aide">{t("planche.impression.bilan.proposition-aide")}</p>}
        {r && !r.ok && r.motif === "epaisseurs" && <p className="inspecteur-aide">{t("planche.impression.bilan.epaisseurs-aide")}</p>}
        {r && !r.ok && r.motif === "droits" && <p role="alert">{t("planche.impression.bilan.droits-aide")}</p>}
        {lacunesBilan && <p role="status">{t("planche.impression.relief.lacunes-aide")}</p>}
      </SectionPliable>
      {q && <SectionPliable nom="impression-references" titre={t("planche.impression.references")} resume={<span className="planche-impression-ligne">{t("planche.impression.references.resume")}</span>}>
        <code translate="no" className="planche-impression-reference">{q.versionId} / {q.empreinteVersion}</code>
      </SectionPliable>}
      <div className="planche-impression-actions">
        <button type="button" data-impression-controler disabled={!plateauOk || !socleOk || !!lacunes || enCours} onClick={controler}>{t("planche.impression.controler")}</button>
        <button type="button" data-impression-exporter-relief disabled={!r?.ok || !solide?.ok} onClick={stl}>{t("planche.impression.stl")}</button>
      </div>
      {refusStl === cle && <p className="inspecteur-aide" role="alert" data-impression-stl-refus="">{t("planche.impression.relief.stl-refus")}</p>}
    </div>
  );
}
