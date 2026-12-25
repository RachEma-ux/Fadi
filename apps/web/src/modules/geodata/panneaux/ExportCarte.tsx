/**
 * Export de la carte enregistrée (GEO-105, GEO-107, GEO-108) : image PNG à la taille de la vue ou à une taille choisie,
 * feuille SVG ou PDF en millimètres à l'échelle. Ce qui empêche l'export se lit avant le bouton ; la taille de l'image et
 * l'écart d'échelle annoncés après l'export sont relus dans le fichier produit.
 */
import { useId, useRef, useState } from "react";
import {
  ecartFeuille, centreVue, echelleVue, echellesProches, formatNombre, miseEnPageCarte, texteCentimetre, texteEcart, texteEchelle,
  type EmpriseFeuille, type FormatFeuilleCarte, type Orientation, type Papier,
} from "@parcours/geodata-model";
import type { CarteRecue, CoucheRecue, ExportRecu, FeuilleRecue, Fond } from "../client";
import { COTE_IMAGE_MAX, COTE_IMAGE_MIN, tailleImageValide, TAILLES_IMAGE, type TailleImage } from "../taille-image";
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
}

const FORMATS = [
  { format: "png", icone: "file-type-png", libelle: "PNG", aide: "Une image de la vue affichée, avec le titre, la légende, l'échelle et les attributions." },
  { format: "svg", icone: "file-type-svg", libelle: "SVG", aide: "Une feuille vectorielle, un groupe par couche. Le fond n'est pas inclus." },
  { format: "pdf", icone: "file-type-pdf", libelle: "PDF", aide: "Une feuille vectorielle, police incorporée. Le fond n'est pas inclus." },
] as const;
/** Nombre et dimensions sans coupure en fin de ligne. */
const nombre = (n: number) => formatNombre(n, 0).replace(/\s/g, "\u00a0");
const dimensions = (t: TailleImage) => `${nombre(t.largeur)}\u00a0×\u00a0${nombre(t.hauteur)}`;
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
  const entiere = prep.vue && echelleVue({ papier, orientation }, prep.vue);
  const proches = entiere ? echellesProches(entiere) : [];
  // Une échelle choisie avant de déplacer la carte peut ne plus être proposée : la vue entière reprend alors.
  const echelle = proches.find((n) => String(n) === choixEchelle) ?? entiere;
  const cadrage = prep.vue && echelle ? { papier, orientation, centre: centreVue(prep.vue), echelle } : null;
  const page = miseEnPageCarte({ papier, orientation });
  const bloque = format === "png" ? !tailleValide || hauteurMin !== null : prep.matricielles.length > 0 || !!prep.empechement || !cadrage;
  const lancer = async () => {
    setEnvoi(true); setErreur(null); setResultat(null);
    try {
      setResultat(await p.onExporter(inclure ? p.analyses : [], format === "png" ? { format, taille } : { format, papier, orientation, echelle: echelle!, vue: prep.vue! }));
    } catch (e) { setErreur(message(e)); } finally { setEnvoi(false); requestAnimationFrame(() => bouton.current?.focus()); }
  };
  const recu = resultat?.recu;
  return (
    <>
      <p>Les droits de chaque couche et du fond sont vérifiés par le serveur avant tout export.</p>
      <div className="gd-export">
        <fieldset disabled={envoi}>
          <legend>Format</legend>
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
            <legend>Taille de l'image</legend>
            <select aria-label="Taille de l'image" value={choixTaille} onChange={(e) => changer(() => setChoixTaille(e.target.value))} data-gd-export-taille>
              <option value="vue">{prep.tailleVue ? `Taille de la vue (${dimensions(prep.tailleVue)} pixels)` : "Taille de la vue"}</option>
              {TAILLES_IMAGE.map((t, i) => <option key={i} value={i}>{`${dimensions(t)} pixels`}</option>)}
              <option value="autre">Autre taille</option>
            </select>
            {choixTaille === "autre" && <div className="gd-export-paire">
              {(["largeur", "hauteur"] as const).map((cote) => (
                <label key={cote}>{cote === "largeur" ? "Largeur (pixels)" : "Hauteur (pixels)"}
                  <input type="number" inputMode="numeric" min={COTE_IMAGE_MIN} max={COTE_IMAGE_MAX} step={1} value={saisie[cote]} data-gd-export-cote={cote}
                    onChange={(e) => { const v = e.target.value; changer(() => setSaisie((s) => ({ ...s, [cote]: v }))); }} /></label>
              ))}
            </div>}
            <small>{taille ? "Le fichier mesure exactement cette taille, légende et attributions comprises. Toute la vue affichée y figure."
              : "La légende et les attributions s'ajoutent autour de la vue : le fichier est plus grand qu'elle."}</small>
          </fieldset>
        ) : (
          <fieldset disabled={envoi}>
            <legend>Feuille</legend>
            <div className="gd-export-paire">
              <label>Papier
                <select value={papier} onChange={(e) => changer(() => setPapier(e.target.value as Papier))} data-gd-export-papier translate="no"><option>A4</option><option>A3</option></select></label>
              <label>Orientation
                <select value={orientation} onChange={(e) => changer(() => setOrientation(e.target.value as Orientation))} data-gd-export-orientation>
                  <option value="portrait">Portrait</option><option value="paysage">Paysage</option></select></label>
            </div>
            {entiere && <label>Échelle
              <select value={String(echelle) === choixEchelle ? choixEchelle : "vue"} onChange={(e) => changer(() => setChoixEchelle(e.target.value))} data-gd-export-echelle>
                <option value="vue">{`Vue entière (${texteEchelle(entiere, "fr")})`}</option>
                {proches.map((n) => <option key={n} value={n}>{texteEchelle(n, "fr")}</option>)}
              </select></label>}
            {cadrage && <small data-gd-export-cadrage>
              <span>{`Feuille de ${page.largeur}\u00a0×\u00a0${page.hauteur}\u00a0mm.`}</span>{" "}
              <span>{`1\u00a0cm sur le papier vaut ${texteCentimetre(cadrage.echelle, "fr")} sur le terrain.`}</span>{" "}
              <span>{`Écart d'échelle le plus grand sur cette feuille : ${texteEcart(ecartFeuille(cadrage), "fr")}.`}</span>
              {cadrage.echelle !== entiere && <>{" "}<span>La feuille montre le milieu de la vue.</span></>}
              {prep.etiquettes && <>{" "}<span>Étiquettes non incluses.</span></>}
              {prep.colorgram && <>{" "}<span>Palette Colorgram non appliquée.</span></>}
            </small>}
          </fieldset>
        )}
      </div>
      {p.analyses.length > 0 && <label className="gd-case"><input type="checkbox" disabled={envoi} checked={inclure} onChange={(e) => { const v = e.target.checked; changer(() => setInclure(v)); }} />Inclure la provenance des analyses dans la fiche</label>}
      {bloque && (
        <div role="alert" className="gd-alerte" data-gd-export-bloque>
          {format === "png" && !tailleValide && <p>{`Chaque côté doit faire de ${nombre(COTE_IMAGE_MIN)} à ${nombre(COTE_IMAGE_MAX)} pixels.`}</p>}
          {hauteurMin !== null && taille && (hauteurMin <= COTE_IMAGE_MAX ? <>
            <p>{`La légende ne tient pas dans cette taille : il faut au moins ${nombre(hauteurMin)}\u00a0pixels de haut.`}</p>
            <button type="button" onClick={() => changer(() => { setChoixTaille("autre"); setSaisie({ largeur: String(taille.largeur), hauteur: String(hauteurMin) }); })} data-gd-export-hauteur>
              <IconeTabler nom="arrows-vertical" />{`Choisir ${dimensions({ largeur: taille.largeur, hauteur: hauteurMin })} pixels`}</button>
          </> : <p>La légende est trop longue pour une image : masquez des couches.</p>)}
          {format !== "png" && (prep.matricielles.length > 0 ? <>
            <p>{prep.matricielles.length > 1 ? "Ces couches matricielles ne s'exportent pas en vectoriel :" : "Cette couche matricielle ne s'exporte pas en vectoriel :"}</p>
            <ul>{prep.matricielles.map((t) => <li key={t} translate="no">{t}</li>)}</ul>
            <p>{prep.matricielles.length > 1 ? "Masquez-les et enregistrez la carte, ou choisissez le format PNG." : "Masquez-la et enregistrez la carte, ou choisissez le format PNG."}</p>
          </> : prep.empechement ? <p>{prep.empechement}</p> : !cadrage ? <p>La vue est trop large pour une feuille : rapprochez la carte.</p> : null)}
        </div>
      )}
      <button ref={bouton} type="button" className="gd-action-style" disabled={envoi || bloque} onClick={() => void lancer()} data-gd-exporter><IconeTabler nom="file-download" />{envoi ? "Export en cours…" : "Exporter la carte"}</button>
      {erreur && <p role="alert" className="gd-alerte">{erreur}</p>}
      {recu?.etat === "refuse" && (
        <div role="alert" className="gd-alerte" data-gd-export-refuse>
          <p className="gd-case"><IconeTabler nom="alert-triangle" />Export refusé :</p>
          <ul>{recu.refus.map((r, i) => <li key={i}><span translate="no">{r.titre}</span>{" : "}<span>{r.motif}</span></li>)}</ul>
          <p>Retirez ou masquez la couche concernée (nouvelle révision de la carte), puis relancez l'export.</p>
        </div>
      )}
      {recu?.etat === "autorise" && (
        <div role="status" className="gd-succes" data-gd-export-ok>
          {resultat?.image && <p>{`Export autorisé (révision ${recu.carteRevision}) : image de ${dimensions(resultat.image)} pixels téléchargée.`}</p>}
          {resultat?.feuille && <>
            <p>{`Export autorisé (révision ${recu.carteRevision}) : feuille de ${nombre(resultat.feuille.largeurMm)}\u00a0×\u00a0${nombre(resultat.feuille.hauteurMm)}\u00a0mm téléchargée, au ${texteEchelle(resultat.feuille.echelle, "fr")}.`}</p>
            <p data-gd-export-ecart>{`Écart d'échelle mesuré dans le fichier : ${texteEcart(resultat.feuille.ecart, "fr")}.`}</p>
          </>}
          {recu.fiche && <a className="gd-action-style" href={recu.fiche} download><IconeTabler nom="file-description" />Télécharger la fiche de sources</a>}
          <p className="gd-discret" translate="no">{recu.attributions.join(", ")}</p>
          <SourcesExportees sources={recu.sources} />
        </div>
      )}
      <SourcesCarte carte={p.carte} fond={p.fond} couches={p.couches} />
    </>
  );
}
