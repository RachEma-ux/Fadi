/**
 * T12-4 · écran des gabarits de contexte (page GeoData, menu ☰ › Administration GeoData, administrateur GeoData
 * seul) : opérations pures. La saisie reste en texte tant qu'elle est éditée ; elle n'est convertie et validée qu'à
 * l'enregistrement, par la même fonction que le serveur (`validerGabarit`). Les limites affichées sont lues du modèle,
 * jamais recopiées.
 */
import {
  GEOMETRIES_CONTEXTE, LIMITES_LECTURE_EMPRISE, METRES_PAR_DEGRE, validerGabarit,
  type GabaritContexte, type GabaritContexteSaisi, type GeometrieContexte,
} from "@parcours/geodata-model";
import { nombreFr } from "./jeu-contexte-ops";

export interface CoucheSaisie { readonly propriete: string; readonly geometrie: GeometrieContexte; readonly plafond: string }
export interface SaisieGabarit {
  readonly nom: string; readonly description: string; readonly coteDefautM: string; readonly coteMaxM: string;
  readonly couches: readonly CoucheSaisie[];
}

export const COUCHE_VIDE: CoucheSaisie = { propriete: "", geometrie: "ligne", plafond: "" };
export const SAISIE_VIDE: SaisieGabarit = { nom: "", description: "", coteDefautM: "", coteMaxM: "", couches: [COUCHE_VIDE] };

export const saisieDeGabarit = (g: GabaritContexte): SaisieGabarit => ({
  nom: g.nom, description: g.description, coteDefautM: String(g.coteDefautM), coteMaxM: String(g.coteMaxM),
  couches: g.couches.map((c) => ({ propriete: c.propriete, geometrie: c.geometrie, plafond: String(c.plafond) })),
});

export const LIBELLES_GEOMETRIE: Readonly<Record<GeometrieContexte, string>> = { ligne: "ligne", polygone: "polygone", point: "point" };
export const GEOMETRIES = GEOMETRIES_CONTEXTE;

/** Nombre saisi : espaces (fines comprises) ignorés, virgule décimale admise ; vide ou illisible → `null`. */
export function nombreSaisi(t: string): number | null {
  const s = t.replace(/[\s\u202f\u00a0]/g, "").replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MOTIFS: Readonly<Record<string, string>> = {
  "saisie-invalide": "Saisie incomplète : un nom, au moins une couche (propriété, géométrie, plafond entier positif) et deux côtés positifs sont attendus.",
  "plafond-au-dela-de-la-limite": `Un plafond au-dessus de {0} est refusé : c'est la limite du serveur.`,
  "cote-defaut-au-dela-du-maximum": "Le côté par défaut dépasse le côté maximal.",
  "cote-au-dela-de-la-limite": "Le côté maximal dépasse la limite du serveur.",
  "critere-en-double": "Deux couches désignent la même propriété avec la même géométrie.",
};
/** Motif de refus en mots ; un motif inconnu est rendu tel quel, jamais caché. */
export const libelleMotifGabarit = (m: string): string =>
  (MOTIFS[m] ?? m).replace("{0}", nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax));

/** Côté maximal admis par le serveur, sur l'axe nord-sud (celui que contrôle `validerGabarit`), en mètres entiers. */
export const coteLimiteServeurM = (): number => Math.floor(LIMITES_LECTURE_EMPRISE.coteMaxDegres * METRES_PAR_DEGRE);

/** Saisie → corps envoyé, validé ici par la fonction du serveur ; les motifs sont ceux que le serveur rendrait. */
export function corpsDeSaisie(s: SaisieGabarit):
  { readonly ok: true; readonly corps: GabaritContexteSaisi } | { readonly ok: false; readonly motifs: readonly string[] } {
  const defaut = nombreSaisi(s.coteDefautM);
  const max = nombreSaisi(s.coteMaxM);
  const couches = s.couches.map((c) => ({ propriete: c.propriete.trim(), geometrie: c.geometrie, plafond: nombreSaisi(c.plafond) }));
  if (defaut === null || max === null || couches.some((c) => c.plafond === null)) return { ok: false, motifs: ["saisie-invalide"] };
  const corps = { nom: s.nom.trim(), description: s.description.trim(), coteDefautM: defaut, coteMaxM: max,
    couches: couches.map((c) => ({ ...c, plafond: c.plafond as number })) };
  const v = validerGabarit(corps);
  return v.ok ? { ok: true, corps } : { ok: false, motifs: v.motifs };
}

/** Couches d'un gabarit en une ligne : « highway, ligne : 5 000 · building, polygone : 2 000 ». */
export const resumeCouchesGabarit = (g: Pick<GabaritContexte, "couches">): string =>
  g.couches.map((c) => `${c.propriete}, ${LIBELLES_GEOMETRIE[c.geometrie]} : ${nombreFr(c.plafond)}`).join(" · ");

/** État d'un gabarit ; un archivé dit dans combien de jeux il reste lisible (compte absent = aucun jeu). */
export function etatGabarit(g: Pick<GabaritContexte, "etat">, jeux: number | undefined): string {
  if (g.etat === "actif") return "Actif";
  const n = jeux ?? 0;
  return n === 0 ? "Archivé · aucun jeu" : n === 1 ? "Archivé · lisible dans 1 jeu" : `Archivé · lisible dans ${nombreFr(n)} jeux`;
}

/** Résumé d'une ligne d'un gabarit plié. */
export const resumeGabarit = (g: GabaritContexte, jeux: number | undefined): string =>
  `${resumeCouchesGabarit(g)} · côté ${nombreFr(g.coteDefautM)} m, au plus ${nombreFr(g.coteMaxM)} m · ${etatGabarit(g, jeux)}`;
