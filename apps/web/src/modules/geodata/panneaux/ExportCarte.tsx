/**
 * Export de la carte enregistrée (GEO-105, GEO-107, GEO-108) : image PNG à la taille de la vue ou à une taille choisie,
 * feuille SVG ou PDF en millimètres à l'échelle. Ce qui empêche l'export se lit avant le bouton ; la taille de l'image et
 * l'écart d'échelle annoncés après l'export sont relus dans le fichier produit.
 */
import { useId, useMemo, useRef, useState } from "react";
import {
  ecartFeuille, formatNombre, miseEnPageCarte, texteCentimetre, texteEcart, texteEchelle,
  type EmpriseFeuille, type FormatFeuilleCarte, type Orientation, type Papier,
} from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, ExportRecu, FeuilleRecue, Fond } from "../client";
import { COTE_IMAGE_MAX, COTE_IMAGE_MIN, tailleImageValide, TAILLES_IMAGE, type TailleImage } from "../taille-image";
import { choixCadrageFeuille } from "./export-carte/cadrage";
import { MESSAGES_EXPORT_CARTE as messagesExport } from "./export-carte/messages";
import { IconeTabler } from "./IconeTabler";
import { SourcesCarte, SourcesExportees } from "./QualificationSorties";

export type ChoixExport =
  | { readonly format: "png"; /** `null` : taille de la vue. */ readonly taille: TailleImage | null }
  | { readonly format: FormatFeuilleCarte; readonly papier: Papier; readonly orientation: Orientation; readonly echelle: number; readonly vue: EmpriseFeuille };
/** Verdict du serveur et ce qui a été mesuré dans le fichier téléchargé. */
export interface ExportFait { readonly recu: ExportRecu; readonly image: TailleImage | null; readonly feuille: FeuilleRecue | null }
/** Ce que la page sait de l'export avant de le demander. */
export interface PreparationExport {
  readonly vue: EmpriseFeuille | null;
  /** Pixels de la carte affichée. */
  readonly tailleVue: TailleImage | null;
  /** Hauteur nécessaire à la légende si elle ne tient pas dans cette taille, sinon `null`. */
  hauteurMin(taille: TailleImage): number | null;
  /** Titres des couches matricielles visibles : elles bloquent une feuille vectorielle. */
  readonly matricielles: readonly string[];
  /** Autre raison qui empêche une feuille vectorielle. */
  readonly empechement: string | null;
  readonly etiquettes: boolean;
  readonly colorgram: boolean;
  /** Un site privé est actif : l'export le masque et arrondit le cadrage. */
  readonly sitePrive: boolean;
}

const FORMATS = [
  { format: "png", icone: "file-type-png", libelle: "PNG", aide: messagesExport.aidePng },
  { format: "svg", icone: "file-type-svg", libelle: "SVG", aide: messagesExport.aideSvg },
  { format: "pdf", icone: "file-type-pdf", libelle: "PDF", aide: messagesExport.aidePdf },
] as const;
/** Nombre et dimensions sans coupure en fin de ligne. */
const nombre = (n: number) => formatNombre(n, 0).replace(/\s/g, "\u00a0");
const dimensions = (t: TailleImage) => `${nombre(t.largeur)}\u00a0x\u00a0${nombre(t.hauteur)}`;
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ExportCarte(p: {
  carte: CarteRecue; couches: ReadonlyMap<string, CoucheRecue>; fond: Fond | undefined; analyses: string[];
  preparation: PreparationExport; onExporter(analyseIds: string[], choix: ChoixExport): Promise<ExportFait>;
}) {
  const nom = useId();
  const { preparation: prep } = p;
  const [format, setFormat] = useState<(typeof FORMATS)[number]["format"]>("png");
  const [choixTaille, setChoixTaille] = useState("vue");
  const [saisie, setSaisie] = useState({ largeur: "1920", hauteur: "1080" });
  const [papier, setPapier] = useState<Papier>("A4");
  const [orientation, setOrientation] = useState<Orientation>("paysage");
  const [choixEchelle, setChoixEchelle] = useState("vue");
  const [inclure, setInclure] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [resultat, setResultat] = useState<ExportFait | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const changer = (f: () => void) => { f(); setResultat(null); setErreur(null); };

  const taille: TailleImage | null = choixTaille === "vue" ? null
    : choixTaille === "autre" ? { largeur: Number(saisie.largeur), hauteur: Number(saisie.hauteur) } : TAILLES_IMAGE[Number(choixTaille)]!;
  const tailleValide = !taille || tailleImageValide(taille);
  const hauteurMin = format === "png" && taille && tailleValide ? prep.hauteurMin(taille) : null;
  const vueFeuille = format === "png" ? null : prep.vue;
  const { entiere, vueEntiereAdmise, proches, cadrage } = useMemo(
    () => choixCadrageFeuille({ papier, orientation }, vueFeuille, choixEchelle),
    [papier, orientation, vueFeuille, choixEchelle],
  );
  const page = miseEnPageCarte({ papier, orientation });
  const bloque = format === "png" ? !tailleValide || hauteurMin !== null : prep.matricielles.length > 0 || !!prep.empechement || !cadrage;
  const lancer = async () => {
    const choix: ChoixExport | null = format === "png" ? { format, taille }
      : cadrage && prep.vue ? { format, papier, orientation, echelle: cadrage.echelle, vue: prep.vue } : null;
    if (bloque || !choix) return;
    setEnvoi(true); setErreur(null); setResultat(null);
    try {
      setResultat(await p.onExporter(inclure ? p.analyses : [], choix));
    } catch (e) { setErreur(message(e)); } finally { setEnvoi(false); requestAnimationFrame(() => bouton.current?.focus()); }
  };
  const recu = resultat?.recu;
  return (
    <>
      <p>{messagesExport.droits}</p>
      <div className="gd-export">
        <fieldset disabled={envoi}>
          <legend>{messagesExport.format}</legend>
          <div className="gd-export-formats">
            {FORMATS.map((f) => (
              <label key={f.format}><input type="radio" name={nom} checked={format === f.format} onChange={() => changer(() => setFormat(f.format))} data-gd-export-format={f.format} />
                <IconeTabler nom={f.icone} /><span translate="no">{f.libelle}</span></label>
            ))}
          </div>
          <small>{FORMATS.find((f) => f.format === format)!.aide}</small>
        </fieldset>
        {format === "png" ? (
          <fieldset disabled={envoi}>
            <legend>{messagesExport.tailleImage}</legend>
            <select aria-label={messagesExport.tailleImage} value={choixTaille} onChange={(e) => changer(() => setChoixTaille(e.target.value))} data-gd-export-taille>
              <option value="vue">{prep.tailleVue ? messagesExport.dimensionsVue(dimensions(prep.tailleVue)) : messagesExport.tailleVue}</option>
              {TAILLES_IMAGE.map((t, i) => <option key={i} value={i}>{messagesExport.taillePixels(dimensions(t))}</option>)}
              <option value="autre">{messagesExport.autreTaille}</option>
            </select>
            {choixTaille === "autre" && <div className="gd-export-paire">
              {(["largeur", "hauteur"] as const).map((cote) => (
                <label key={cote}>{cote === "largeur" ? messagesExport.largeur : messagesExport.hauteur}
                  <input type="number" inputMode="numeric" min={COTE_IMAGE_MIN} max={COTE_IMAGE_MAX} step={1} value={saisie[cote]} data-gd-export-cote={cote}
                    onChange={(e) => { const v = e.target.value; changer(() => setSaisie((s) => ({ ...s, [cote]: v }))); }} /></label>
              ))}
            </div>}
            <small>{taille ? messagesExport.dimensionsExactes
              : messagesExport.legendeAutour}</small>
          </fieldset>
        ) : (
          <fieldset disabled={envoi}>
            <legend>{messagesExport.feuille}</legend>
            <div className="gd-export-paire">
              <label>{messagesExport.papier}
                <select value={papier} onChange={(e) => changer(() => setPapier(e.target.value as Papier))} data-gd-export-papier translate="no"><option>A4</option><option>A3</option></select></label>
              <label>{messagesExport.orientation}
                <select value={orientation} onChange={(e) => changer(() => setOrientation(e.target.value as Orientation))} data-gd-export-orientation>
                  <option value="portrait">{messagesExport.portrait}</option><option value="paysage">{messagesExport.paysage}</option></select></label>
            </div>
            {entiere && <label>{messagesExport.echelle}
              <select value={cadrage && String(cadrage.echelle) === choixEchelle ? choixEchelle : "vue"} onChange={(e) => changer(() => setChoixEchelle(e.target.value))} data-gd-export-echelle>
                <option value="vue" disabled={!vueEntiereAdmise}>{messagesExport.vueEntiere(texteEchelle(entiere, "fr"))}</option>
                {proches.map((n) => <option key={n} value={n}>{texteEchelle(n, "fr")}</option>)}
              </select></label>}
            {cadrage && <small data-gd-export-cadrage>
              <span>{messagesExport.feuilleMm(page.largeur, page.hauteur)}</span>{" "}
              <span>{messagesExport.centimetre(texteCentimetre(cadrage.echelle, "fr"))}</span>{" "}
              <span>{messagesExport.ecartMaximum(texteEcart(ecartFeuille(cadrage), "fr"))}</span>
              {cadrage.echelle !== entiere && <>{" "}<span>{messagesExport.milieuVue}</span></>}
              {prep.etiquettes && <>{" "}<span>{messagesExport.etiquettesAbsentes}</span></>}
              {prep.colorgram && <>{" "}<span>{messagesExport.colorgramAbsent}</span></>}
            </small>}
          </fieldset>
        )}
      </div>
      {p.analyses.length > 0 && <label className="gd-case"><input type="checkbox" disabled={envoi} checked={inclure} onChange={(e) => { const v = e.target.checked; changer(() => setInclure(v)); }} />{messagesExport.provenanceAnalyses}</label>}
      {prep.sitePrive && !recu && <p className="gd-case gd-export-site" data-gd-export-site><IconeTabler nom="info-circle" />{messagesExport.siteActif}</p>}
      {bloque && (
        <div role="alert" className="gd-alerte" data-gd-export-bloque>
          {format === "png" && !tailleValide && <p>{messagesExport.bornesImage(nombre(COTE_IMAGE_MIN), nombre(COTE_IMAGE_MAX))}</p>}
          {hauteurMin !== null && taille && (hauteurMin <= COTE_IMAGE_MAX ? <>
            <p>{messagesExport.hauteurMinimale(nombre(hauteurMin))}</p>
            <button type="button" onClick={() => changer(() => { setChoixTaille("autre"); setSaisie({ largeur: String(taille.largeur), hauteur: String(hauteurMin) }); })} data-gd-export-hauteur>
              <IconeTabler nom="arrows-vertical" />{messagesExport.choisirTaille(dimensions({ largeur: taille.largeur, hauteur: hauteurMin }))}</button>
          </> : <p>{messagesExport.legendeTropLongue}</p>)}
          {format !== "png" && (prep.matricielles.length > 0 ? <>
            <p>{prep.matricielles.length > 1 ? messagesExport.matricielles : messagesExport.matricielle}</p>
            <ul>{prep.matricielles.map((t) => <li key={t} translate="no">{t}</li>)}</ul>
            <p>{prep.matricielles.length > 1 ? messagesExport.masquerCouches : messagesExport.masquerCouche}</p>
          </> : prep.empechement ? <p>{prep.empechement}</p> : !cadrage ? <p>{messagesExport.vueTropLarge}</p> : null)}
        </div>
      )}
      <button ref={bouton} type="button" className="gd-action-style" disabled={envoi || bloque} onClick={() => void lancer()} data-gd-exporter><IconeTabler nom="file-download" />{envoi ? messagesExport.enCours : messagesExport.exporter}</button>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {recu?.etat === "refuse" && (
        <div role="alert" className="gd-alerte" data-gd-export-refuse>
          <p className="gd-case"><IconeTabler nom="alert-triangle" />{messagesExport.exportRefuse}</p>
          <ul>{recu.refus.map((r, i) => <li key={i}><span translate={r.titreInterface ? undefined : "no"}>{r.titre}</span>{" : "}<span>{r.motif}</span></li>)}</ul>
          <p>{messagesExport.retirerCouche}</p>
        </div>
      )}
      {recu?.etat === "autorise" && (
        <div role="status" className="gd-succes" data-gd-export-ok>
          {resultat?.image && <p>{messagesExport.imageTelechargee(recu.carteRevision, dimensions(resultat.image))}</p>}
          {resultat?.feuille && <>
            <p>{messagesExport.feuilleTelechargee(recu.carteRevision, dimensions({ largeur: resultat.feuille.largeurMm, hauteur: resultat.feuille.hauteurMm }), texteEchelle(resultat.feuille.echelle, "fr"))}</p>
            <p data-gd-export-ecart>{messagesExport.ecartMesure(texteEcart(resultat.feuille.ecart, "fr"))}</p>
          </>}
          {recu.sitePrive && <p className="gd-case" data-gd-export-site-masque><IconeTabler nom="info-circle" /><span><span>{messagesExport.siteMasque}</span>
            {recu.sitePrive.zonesMasquees.length > 0 && <>{" "}<span>{messagesExport.zoneSiteMasquee}</span></>}</span></p>}
          {recu.fiche && <a className="gd-action-style" href={recu.fiche} download><IconeTabler nom="file-description" />{messagesExport.ficheSources}</a>}
          <p className="gd-discret" translate="no">{recu.attributions.join(", ")}</p>
          <SourcesExportees sources={recu.sources} />
        </div>
      )}
      <SourcesCarte carte={p.carte} fond={p.fond} couches={p.couches} />
    </>
  );
}
