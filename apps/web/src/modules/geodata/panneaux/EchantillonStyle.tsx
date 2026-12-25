import { useId } from "react";
import { COULEUR_HACHURES, type DessinCouche } from "@parcours/geodata-model";
import { COTE_HACHURES, DIAGONALES } from "../carte/hachures";

/** Trait montré quand la couche garde son dessin d'origine : celui du contour sur la carte, de la couleur de la couche. */
const EPAISSEUR_ORIGINE = 1;

/** Aperçu d'un style de couche : remplissage, trait et hachures tels que la carte les peint. Décoratif : le texte voisin dit le style. */
export function EchantillonStyle({ couleur, opacite, dessin, largeur = 56, hauteur = 40 }: { couleur: string; opacite: number; dessin?: DessinCouche; largeur?: number; hauteur?: number }) {
  const id = useId();
  const trait = dessin?.trait ?? COULEUR_HACHURES, e = dessin?.epaisseur ?? EPAISSEUR_ORIGINE, m = dessin?.hachures;
  const cadre = { x: 4, y: 4, width: largeur - 8, height: hauteur - 8 };
  return (
    <svg className="gd-echantillon" width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true" focusable="false">
      <rect {...cadre} fill={couleur} fillOpacity={opacite} />
      {m && <>
        <defs><pattern id={id} width={COTE_HACHURES} height={COTE_HACHURES} patternUnits="userSpaceOnUse">
          {DIAGONALES[m].map((d) => <path key={d} d={d} stroke={trait} strokeWidth={1.2} />)}
          {m === "points" && <circle cx={4} cy={4} r={1.3} fill={trait} />}
        </pattern></defs>
        <rect {...cadre} fill={`url(#${id})`} />
      </>}
      {e > 0 && <rect {...cadre} fill="none" stroke={dessin?.trait ?? couleur} strokeWidth={e} />}
    </svg>
  );
}
