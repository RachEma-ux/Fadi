/**
 * E90 : forme d'une zone d'étude publiée, dans Studio 05 (aperçu, publication) et dans le Portfolio d'un projet. Le contour,
 * son échelle et le nord, dessinés avec la couleur du texte ; ni carte, ni coordonnée.
 */
import { dessinForme, longueurEchelle, type ContourForme } from "@parcours/domain-model";
import "./forme-zone-etude.css";

export const LIBELLES_FORME = { forme: "Forme de la zone d’étude", nord: "Nord" } as const;
export const FLECHE_NORD = "M6 1 11 17 6 13 1 17Z";

export function FormeZoneEtude({ contour }: { contour: ContourForme }) {
  const d = dessinForme(contour);
  if (!d) return null;
  return (
    <figure className="forme-zone-etude" data-forme-zone-etude="">
      <svg viewBox={`0 0 ${d.largeur} ${d.hauteur}`} role="img" aria-label={LIBELLES_FORME.forme}>
        <path d={d.trace} fillRule="evenodd" />
      </svg>
      <figcaption>
        {d.echelle && <span className="forme-zone-etude-echelle" style={{ inlineSize: `${d.echelle.part * 100}%` }}>
          <i aria-hidden="true" /><span translate="no">{longueurEchelle(d.echelle.metres)}</span>
        </span>}
        <span className="forme-zone-etude-nord"><svg width="12" height="18" viewBox="0 0 12 18" aria-hidden="true"><path d={FLECHE_NORD} /></svg><span>{LIBELLES_FORME.nord}</span></span>
      </figcaption>
    </figure>
  );
}
