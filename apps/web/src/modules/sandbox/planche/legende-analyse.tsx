/**
 * Superpositions d'analyse dans la vue de la Planche (A11) : lecture des résultats F17 par le service commun du moteur 3D,
 * légende posée au-dessus de ce qui flotte en bas de la vue.
 */
import { PALETTE_ANALYSE, type FaceAnalyse, type PeriodeOmbreVoisins, type ResultatIrradiation, type ResultatOmbresCumulees, type ResultatOmbreVoisins } from "@parcours/sandbox-planche-model";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import { LegendeSuperposition, type TextesLegende } from "../../../components/superpositions/LegendeSuperposition";
import type { SurcoucheF17 } from "../../../lib/contrats-projet/superpositions-a11";
import type { EntreeSuperposition, Superposition } from "../../../lib/moteur-3d/superpositions";
import { t } from "../messages";
import { type CarteVoisins, COULEUR_SANS_OMBRE, valeursCarteVoisins } from "./ombre-voisins-ui";
import { nombreF17 } from "./panneaux-f17";
import "./legende-analyse.css";

/** Limites communes aux calculs natifs du soleil. */
const horsCalculSoleil = () => [t("planche.superposition.hors.relief"), t("planche.superposition.hors.batiments"), t("planche.superposition.hors.conformite")];

type Normales = readonly Pick<FaceAnalyse, "normale">[];
type Grille = readonly (readonly { readonly position: FaceAnalyse["normale"]; readonly aire: number }[])[];

const pointsDe = (grille: Grille, faces: Normales, valeurs: readonly (readonly number[])[]): EntreeSuperposition["points"] =>
  grille.flatMap((points, i) => points.map((p, k) => ({ position: p.position, normale: faces[i]!.normale, aire: p.aire, valeur: valeurs[i]![k]! })));

export function entreeHeures(s: SurcoucheF17): EntreeSuperposition {
  return {
    revision: s.provenance.revision,
    titre: t("planche.f17.heures.section"),
    unite: t("planche.superposition.unite.heures"),
    source: s.provenance.reference,
    horsCalcul: horsCalculSoleil(),
    palette: PALETTE_ANALYSE,
    points: s.faces.flatMap((f) => f.etat === "evalue" ? f.points.map((p) => ({ position: p.position, normale: f.normale, aire: p.aire, valeur: p.heuresParJour })) : []),
  };
}

export function entreeIrradiation(r: ResultatIrradiation, faces: Normales, revision: object): EntreeSuperposition {
  return {
    revision,
    titre: t("planche.f17.irradiation.section"),
    unite: t(r.annee ? "planche.superposition.unite.irradiation-an" : "planche.superposition.unite.irradiation-periode"),
    source: r.meteo.source,
    horsCalcul: [...(r.reflechiEvalue ? [] : [t("planche.superposition.hors.reflechi")]), t("planche.superposition.hors.conformite")],
    palette: PALETTE_ANALYSE,
    points: pointsDe(r.grille, faces, r.valeurs),
  };
}

/** Part du temps de soleil levé passée à l'ombre, en %. */
export function entreeCumul(r: ResultatOmbresCumulees, faces: Normales, revision: object): EntreeSuperposition {
  return {
    revision,
    titre: t("planche.f17.cumul.legende"),
    unite: "%",
    source: t("planche.f17.heures.provenance-native"),
    horsCalcul: horsCalculSoleil(),
    palette: PALETTE_ANALYSE,
    points: pointsDe(r.ensoleillement.grille, faces, r.parts.map((parts) => parts.map((part) => part * 100))),
  };
}

/** Carte d'une date de l'ombre sur les voisins : un point sans ombre ajoutée vaut zéro et reste hors des classes. */
export function entreeVoisins(grille: ResultatOmbreVoisins["grille"], periode: PeriodeOmbreVoisins, carte: CarteVoisins, faces: Normales, revision: object): EntreeSuperposition {
  const { valeurs, plage } = valeursCarteVoisins(periode, carte);
  return {
    revision,
    titre: t(carte === "ajoutee" ? "planche.f17.voisins.carte.ajoutee" : "planche.f17.heures.section"),
    unite: t("planche.superposition.unite.heures"),
    source: t("planche.f17.heures.provenance-native"),
    horsCalcul: horsCalculSoleil(),
    palette: PALETTE_ANALYSE,
    ...(plage ? { plage } : { aPart: { valeur: 0, texte: t("planche.f17.voisins.sans-ombre"), couleur: COULEUR_SANS_OMBRE } }),
    points: pointsDe(grille, faces, valeurs),
  };
}

const textes = (decimales: number): TextesLegende => ({
  etendue: (de, a) => t("planche.f17.heures.legende-classe", { de: nombreF17(de, decimales), a: nombreF17(a, decimales) }),
  classes: t("planche.f17.heures.legende-note"),
  sansValeur: (n) => t(n === 1 ? "planche.superposition.sans-valeur.un" : "planche.superposition.sans-valeur", { n: String(n) }),
  source: t("planche.superposition.source"),
  horsCalcul: t("planche.superposition.hors"),
});

export function LegendeAnalyseCommune({ superposition, decimales }: { readonly superposition: Superposition; readonly decimales: number }) {
  return <LegendeSuperposition superposition={superposition} textes={textes(decimales)} />;
}

/** Ce qui flotte au bas de la vue (pied, options de l'outil, volet, Agents, profils) et les barres flottantes, souvent en haut. */
const OBSTACLES = ".planche-pied, .planche-options-outil, .planche-volet, .planche-fil, .planche-isolement, [data-planche-bouton-agents], [data-planche-profils], [data-barre-outils-docquee], [data-barre-actions]";
const ECART = 8;
const HAUTEUR_MIN = 64;

type Boite = Pick<DOMRect, "top" | "left" | "right" | "height">;

/**
 * Place libre de la légende dans le cadre : distance au bas (px) et hauteur. Un obstacle qu'elle croiserait la borne par le
 * bas s'il a son milieu dans la moitié basse, par le haut sinon.
 */
export function placeLibre(cadre: Pick<DOMRect, "top" | "bottom">, legende: Pick<DOMRect, "left" | "right">, obstacles: readonly Boite[]): { readonly bas: number; readonly hauteur: number } {
  const milieu = (cadre.top + cadre.bottom) / 2;
  let haut = cadre.top;
  let bas = cadre.bottom;
  for (const { top, left, right, height } of obstacles) {
    if (height <= 0 || left >= legende.right || right <= legende.left) continue;
    if (top + height / 2 > milieu) bas = Math.min(bas, top);
    else haut = Math.max(haut, top + height);
  }
  // Jamais moins que l'en-tête de la légende, qui reste donc lisible et touchable.
  return { bas: cadre.bottom - bas + ECART, hauteur: Math.max(HAUTEUR_MIN, bas - haut - 2 * ECART) };
}

/** Place de la légende : elle suit la hauteur des barres, sans jamais passer derrière. */
export function PlaceLegende({ children }: { readonly children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const suivi = useRef<{ readonly placer: () => void; readonly observer: ResizeObserver } | null>(null);
  useLayoutEffect(() => {
    const place = ref.current!;
    const racine = place.closest<HTMLElement>("[data-sandbox-planche]")!;
    const cadre = place.parentElement!;
    const placer = () => {
      const { bas, hauteur } = placeLibre(cadre.getBoundingClientRect(), place.firstElementChild!.getBoundingClientRect(), [...racine.querySelectorAll(OBSTACLES)].map((o) => o.getBoundingClientRect()));
      place.style.bottom = `${bas}px`;
      place.style.maxHeight = `${hauteur}px`;
    };
    const observer = new ResizeObserver(placer);
    observer.observe(cadre);
    suivi.current = { placer, observer };
    return () => observer.disconnect();
  }, []);
  // Une barre peut naître ou partir à chaque rendu de la Planche ; observer deux fois le même élément est sans effet.
  useLayoutEffect(() => {
    const { placer, observer } = suivi.current!;
    for (const o of ref.current!.closest("[data-sandbox-planche]")!.querySelectorAll(OBSTACLES)) observer.observe(o);
    placer();
  });
  return <div ref={ref} className="planche-place-legende">{children}</div>;
}
