/**
 * Champs de la section d'un poteau ou d'une poutre (STW-1097) : forme à choisir, dimensions de cette forme, aperçu et motif
 * de refus à côté de la saisie. Même composant à la création et dans la fiche de l'élément choisi.
 */
import { useId } from "react";
import { NOMBRES } from "../../../../lib/i18n";
import { lireSommets } from "../geometrie-2d";
import { apercuSection, LIBELLES_SECTION, type FormeSection, type SaisieSection } from "./section-ui";

/** Après un envoi refusé, amène au motif affiché près de la section ; la saisie reste telle quelle. */
export const amenerAuMotifSection = (formulaire: Element): void => { formulaire.querySelector<HTMLElement>("[data-studio-section-motif]")?.focus(); };

export function ChampsSection({ nom, attribut, poutre, valeur, hauteur, surValeur, surHauteur }: {
  /** Préfixe des noms de champ, et attribut de repérage du panneau qui les porte. */
  nom: string; attribut: string; poutre: boolean; valeur: SaisieSection; hauteur: number;
  surValeur: (v: Partial<SaisieSection>) => void; surHauteur: (v: number) => void;
}) {
  const idMotif = useId();
  const apercu = apercuSection(valeur, hauteur, lireSommets), forme = valeur.section;
  const nombre = (cle: string, libelle: string, v: number, sur: (v: number) => void) => <label>{libelle}<input type="number" step="any" required name={`${nom}-${cle}`} value={Number.isFinite(v) ? v : ""}
    onChange={(e) => sur(e.target.value === "" ? Number.NaN : e.target.valueAsNumber)} aria-describedby={apercu?.motif ? idMotif : undefined} {...{ [attribut]: `${nom}-${cle}` }} /></label>;
  const m = (v: number) => v.toLocaleString(NOMBRES, { maximumFractionDigits: 5 });
  const cadre = apercu ? Math.max(apercu.largeur, apercu.hauteur) * 1.12 || 1 : 1;
  return <>
    <label>Forme de la section<select required value={forme} onChange={(e) => surValeur({ section: e.target.value as FormeSection | "" })} {...{ [attribut]: `${nom}-section` }}>
      {!forme && <option value="">Choisir…</option>}
      {(Object.keys(LIBELLES_SECTION) as FormeSection[]).map((f) => <option key={f} value={f}>{LIBELLES_SECTION[f]}</option>)}
    </select></label>
    {forme === "round" && nombre("largeur", "Diamètre (m)", valeur.largeur, (largeur) => surValeur({ largeur }))}
    {(forme === "rectangle" || forme === "i") && nombre("largeur", forme === "i" ? "Largeur des ailes (m)" : "Largeur de section (m)", valeur.largeur, (largeur) => surValeur({ largeur }))}
    {(forme === "rectangle" || forme === "i") && nombre(poutre ? "hauteur" : "profondeur", poutre ? "Hauteur de section (m)" : "Profondeur de section (m)", hauteur, surHauteur)}
    {forme === "i" && nombre("ame", "Épaisseur de l’âme (m)", valeur.ame, (ame) => surValeur({ ame }))}
    {forme === "i" && nombre("aile", "Épaisseur des ailes (m)", valeur.aile, (aile) => surValeur({ aile }))}
    {forme === "contour" && <label className="studio-section-large">Contour de la section (x y ; …), en mètres<textarea required rows={3} value={valeur.contourSection} onChange={(e) => surValeur({ contourSection: e.target.value })}
      aria-invalid={apercu?.motif ? true : undefined} aria-describedby={apercu?.motif ? idMotif : undefined} {...{ [attribut]: `${nom}-contour-section` }} /></label>}
    {forme === "contour" && <p className="studio-hint">{poutre ? "Vue depuis le début de l’axe : x vers la droite, y vers le haut. La section est centrée sur l’axe, son point le plus bas à la cote de base." : "x selon l’orientation du poteau, y à sa gauche. Le milieu de l’encombrement est posé au centre de la section."}</p>}
    {apercu?.motif && <span id={idMotif} role="status" tabIndex={-1} className="studio-refus-champ studio-section-large" data-studio-section-motif="">{apercu.motif}</span>}
    {apercu && apercu.points.length > 0 && <figure className="studio-section-apercu studio-section-large" data-studio-section-apercu={apercu.motif ? "refuse" : "admis"}>
      <svg viewBox={`${-cadre / 2} ${-cadre / 2} ${cadre} ${cadre}`} role="img" aria-label="Aperçu de la section"><polygon points={apercu.points.map((p) => `${p.x},${-p.y}`).join(" ")} /></svg>
      <figcaption><span translate="no">{`${m(apercu.largeur)} × ${m(apercu.hauteur)} m`}</span></figcaption>
    </figure>}
  </>;
}
