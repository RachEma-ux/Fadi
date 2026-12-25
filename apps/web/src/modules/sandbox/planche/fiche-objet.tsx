import type { RefObject } from "react";
import type { EtiquetteScene, ObjetEtiquete, SceneLecteur } from "@parcours/sandbox-planche-model";
import { NOMBRES, nombreEcran } from "../../../lib/i18n";
import { t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";

/**
 * Fiche d'un objet touché dans la présentation (PLA-366 ; maquette `objets-touchables`, accordée le 25.12.2026). Elle ne dit
 * que ce que la présentation publiée porte déjà : une valeur absente n'a pas de ligne, sauf la surface, « non évaluée ».
 */
export interface FicheObjet {
  readonly genre: string;
  readonly titre: string;
  readonly lignes: readonly (readonly [string, string])[];
}

const nombre = (x: number, decimales: number) => nombreEcran(x.toLocaleString(NOMBRES, { minimumFractionDigits: decimales, maximumFractionDigits: decimales }));
const ligne = (cle: "numero" | "repere" | "niveau" | "surface" | "largeur" | "hauteur" | "facade" | "local", valeur: string | null | undefined): (readonly [string, string])[] => (valeur ? [[t(`planche.lecteur.fiche.${cle}`), valeur]] : []);

const duLocal = (e: EtiquetteScene): FicheObjet => ({
  genre: t("planche.lecteur.fiche.local"), titre: e.nom,
  lignes: [
    ...ligne("numero", e.numero), ...ligne("niveau", e.niveau),
    ...ligne("surface", e.surface === null ? t("planche.lecteur.fiche.non-evaluee") : t("planche.lecteur.fiche.m2", { n: nombre(e.surface, 1) })),
  ],
});

function deLObjet(o: ObjetEtiquete, locaux: readonly EtiquetteScene[]): FicheObjet {
  const entree = o.nature === "entree";
  return {
    genre: t(entree ? "planche.lecteur.fiche.entree" : "planche.lecteur.fiche.baie"),
    titre: t(entree ? "planche.lecteur.etiquette.entree" : `planche.lecteur.fiche.genre.${o.genre}`),
    lignes: [
      ...ligne("repere", o.repere), ...ligne("largeur", t("planche.lecteur.fiche.m", { n: nombre(o.largeur, 2) })), ...ligne("hauteur", t("planche.lecteur.fiche.m", { n: nombre(o.hauteur, 2) })),
      ...ligne("niveau", o.niveau), ...ligne("facade", o.facade ? t(`planche.lecteur.fiche.facade.${o.facade}`) : null),
      ...ligne("local", locaux.find((l) => l.local === o.local)?.nom),
    ],
  };
}

/** `rang` : celui de l'étiquette, locaux puis objets, comme le lecteur les pose. */
export function ficheDe(s: Pick<SceneLecteur, "etiquettes" | "objets">, rang: number): FicheObjet | null {
  const e = s.etiquettes[rang], o = s.objets[rang - s.etiquettes.length];
  return e ? duLocal(e) : o ? deLObjet(o, s.etiquettes) : null;
}

/** Ce que le lecteur d'écran annonce à l'ouverture. */
export const annonceFiche = (f: FicheObjet): string => [f.genre, f.titre, ...f.lignes.map(([nom, valeur]) => `${nom} ${valeur}`)].join(", ");

export function FicheObjetVue({ fiche, croix, onFermer }: { readonly fiche: FicheObjet; readonly croix: RefObject<HTMLButtonElement | null>; readonly onFermer: () => void }) {
  return (
    <div className="planche-lecteur-fiche" data-planche-lecteur-fiche>
      <div className="planche-lecteur-fiche-tete">
        <span className="planche-lecteur-numero">{fiche.genre}</span>
        <button ref={croix} type="button" aria-label={t("planche.lecteur.fiche.fermer")} title={t("planche.lecteur.fiche.fermer")} aria-keyshortcuts="Escape" onClick={onFermer} data-planche-lecteur-fiche-fermer>
          <IconeSandbox nom="lecteurQuitter" />
        </button>
      </div>
      <h2 translate="no">{fiche.titre}</h2>
      <dl>
        {fiche.lignes.map(([nom, valeur]) => (
          <div key={nom}>
            <dt>{nom}</dt>
            <dd translate="no">{valeur}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
