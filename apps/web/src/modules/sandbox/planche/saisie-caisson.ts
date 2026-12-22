import { analyserSaisie, type AmenagementColonne, type EntreeCatalogueBois, type ParametresOutilCaisson, type RepartitionCases } from "@parcours/sandbox-planche-model";
import { amenagementVide, saisieCaissonVide, type ModeCasesBois, type SaisieAmenagement, type SaisieCaisson } from "./barre-caisson";

const lecteurs = (separateurDecimal: "." | ",") => {
  const mesure = (a: string, zero = false) => {
    const r = analyserSaisie(a,{ attendu:"longueur", uniteModele:"m", separateurDecimal });
    return r.genre === "longueur" && Number.isFinite(r.valeur) && (zero ? r.valeur >= 0 : r.valeur > 0) ? r.valeur : null;
  };
  const cases = (mode: ModeCasesBois, x: string): RepartitionCases | null => {
    if (mode === "egale") {
      const nombre = /^\d+$/.test(x.trim()) ? Number(x.trim()) : 0;
      return nombre > 0 && nombre <= 20 ? { mode, nombre } : null;
    }
    const jetons = x.split(";").map(k=>k.trim());
    if (jetons.length > 20) return null;
    const valeurs = jetons.map(k => mode === "cotes" ? mesure(k) : /^\d+(?:[.,]\d+)?%?$/.test(k) ? Number(k.replace(",",".").replace("%","")) : null);
    return valeurs.every((v):v is number=>v !== null && Number.isFinite(v) && v>0) ? { mode, valeurs } : null;
  };
  return { mesure, cases };
};

/** Nombre de colonnes saisi (pour aligner les aménagements), 0 s'il n'est pas lisible. */
export function nombreColonnesSaisi(s: Pick<SaisieCaisson, "modeColonnes" | "colonnes">): number {
  if (s.modeColonnes === "egale") return /^\d+$/.test(s.colonnes.trim()) && Number(s.colonnes) <= 20 ? Number(s.colonnes) : 0;
  const n = s.colonnes.split(";").filter(k => k.trim()).length;
  return n <= 20 ? n : 0;
}
/** Aligne la liste des aménagements sur le nombre de colonnes : une colonne ajoutée s'ouvre non choisie. */
export function amenagementsAlignes(s: SaisieCaisson): readonly SaisieAmenagement[] {
  const n = nombreColonnesSaisi(s);
  return Array.from({ length:n }, (_, i) => s.amenagements[i] ?? amenagementVide());
}
/** Façades saisies d'une colonne de tiroirs, une place par tiroir ; une place ajoutée par « + » reste vide et bloque la pose. */
export const placesTiroirs = (tiroirs: string): readonly string[] => tiroirs === "" ? [] : tiroirs.split(";").map(k=>k.trim());
/** Ajoute une place vide ou retire la dernière (de 1 à 20). Aucune hauteur n'est proposée. */
export function changerNombreTiroirs(tiroirs: string, d: 1 | -1): string {
  const places = placesTiroirs(tiroirs);
  if (d < 0 ? places.length <= 1 : places.length >= 20) return tiroirs;
  const suite = d < 0 ? places.slice(0, -1) : [...places, ""];
  // Une seule place vide s'écrit avec une espace : la chaîne vide veut dire « aucun tiroir ».
  return suite.join("; ") || " ";
}
/** Motif de saisie d'un aménagement (clé du champ manquant), sinon l'aménagement lu. */
export function lireAmenagement(a: SaisieAmenagement, separateurDecimal: "." | ","): { readonly ok: true; readonly amenagement: AmenagementColonne } | { readonly ok: false; readonly champ: "genre" | "cases" | "penderie" | "tiroirs" | "jeu" | "jeuCoulisse" | "profondeurTiroir" } {
  const { mesure, cases } = lecteurs(separateurDecimal);
  if (!a.genre) return { ok:false, champ:"genre" };
  if (a.genre === "vide") return { ok:true, amenagement:{ genre:"vide" } };
  if (a.genre === "etageres") {
    const c = cases(a.modeCases, a.cases);
    return c ? { ok:true, amenagement:{ genre:"etageres", cases:c } } : { ok:false, champ:"cases" };
  }
  if (a.genre === "penderie") {
    const h = mesure(a.penderie);
    return h === null ? { ok:false, champ:"penderie" } : { ok:true, amenagement:{ genre:"penderie", hauteur:h } };
  }
  const jetons = placesTiroirs(a.tiroirs);
  const hauteurs = jetons.map(k=>mesure(k));
  if (!jetons.length || jetons.length > 20 || !hauteurs.every((h):h is number=>h !== null)) return { ok:false, champ:"tiroirs" };
  const jeu = mesure(a.jeu, true), jeuCoulisse = mesure(a.jeuCoulisse), profondeur = mesure(a.profondeurTiroir);
  if (jeu === null) return { ok:false, champ:"jeu" };
  if (jeuCoulisse === null) return { ok:false, champ:"jeuCoulisse" };
  if (profondeur === null) return { ok:false, champ:"profondeurTiroir" };
  return { ok:true, amenagement:{ genre:"tiroirs", hauteurs, jeu, jeuCoulisse, profondeur } };
}

/** Chaque longueur nue est exprimée en mètres (libellé de la barre), ou saisie avec une unité explicite. */
export function lireSaisieCaisson(
  s: SaisieCaisson, catalogue: readonly EntreeCatalogueBois[] | null, boite: boolean, separateurDecimal: "." | ",",
): ParametresOutilCaisson | null {
  const m = catalogue?.find(x=>x.genre === "matiere-panneau" && `${x.id}@${x.version}` === s.matiereSourcee);
  const cotes = lireCotesCaisson(s, boite, separateurDecimal);
  if (!m || !s.matiere || !cotes) return null;
  return { cotes, matiere:{ id:s.matiere, catalogueId:m.id, reference:m.reference, source:m.source, version:m.version } };
}

/** Cotes saisies du caisson (ou de l'armoire), sans la matière : aperçu et croquis du panneau Armoire. */
export function lireCotesCaisson(s: SaisieCaisson, boite: boolean, separateurDecimal: "." | ","): ParametresOutilCaisson["cotes"] | null {
  const { mesure, cases } = lecteurs(separateurDecimal);
  const [largeur, hauteur, profondeur] = boite ? [0,0,0] : [mesure(s.largeur), mesure(s.hauteur), mesure(s.profondeur)];
  const e = mesure(s.epaisseur), epaisseurFond = mesure(s.fondEpaisseur);
  // « Boîte en caisson » ignore l'armoire : ses rangées sont celles de la barre.
  const armoire = s.armoire && !boite;
  const colonnes = cases(s.modeColonnes,s.colonnes), rangees = armoire ? { mode:"egale" as const, nombre:1 } : cases(s.modeRangees,s.rangees);
  // Armoire : chaque colonne doit avoir son aménagement lisible.
  const lus = armoire ? amenagementsAlignes(s).map(a => lireAmenagement(a, separateurDecimal)) : null;
  if (lus && (!lus.length || lus.some(a => !a.ok))) return null;
  const amenagements = lus?.map(a => (a as Extract<typeof a, { ok: true }>).amenagement);
  if (largeur == null || hauteur == null || profondeur == null || e == null || epaisseurFond == null || !colonnes || !rangees || !s.fond) return null;
  const recul = mesure(s.fondRecul), profondeurRainure = mesure(s.rainure);
  if (s.fond === "rainure" && (recul === null || profondeurRainure === null)) return null;
  const fond = s.fond === "rainure" ? { mode:"rainure" as const, epaisseur:epaisseurFond, recul:recul!, profondeurRainure:profondeurRainure! } : { mode:"rapporte" as const, epaisseur:epaisseurFond };
  let assise: ParametresOutilCaisson["cotes"]["assise"];
  if (s.assise !== "aucune") {
    const h = mesure(s.assiseHauteur), r = mesure(s.assiseRetrait,true);
    if (h === null || r === null) return null;
    if (s.assise === "socle") {
      const epaisseur = mesure(s.assiseEpaisseur);
      if (epaisseur === null) return null;
      assise = { mode:"socle", hauteur:h, retrait:r, epaisseur };
    } else {
      const L = mesure(s.piedLargeur), P = mesure(s.piedProfondeur);
      if (L === null || P === null) return null;
      assise = { mode:"pieds", hauteur:h, retrait:r, largeur:L, profondeur:P };
    }
  }
  return { largeur:largeur!, hauteur:hauteur!, profondeur:profondeur!, epaisseur:e, fond, colonnes, rangees, ...(assise ? {assise} : {}), ...(amenagements ? { amenagements } : {}) };
}

/** Réouvre des métadonnées sauvegardées sans les transformer directement en commandes. La saisie est revalidée. */
export function lireSaisieCaissonSauvee(value: unknown, sep: "." | ","): SaisieCaisson | null {
  const record = (v: unknown): Readonly<Record<string, unknown>> =>
    typeof v === "object" && v !== null && !Array.isArray(v) ? v as Readonly<Record<string, unknown>> : {};
  const n = (v: unknown): string => typeof v === "number" && Number.isFinite(v) ? String(v).replace(".",sep) : "";
  const d = record(value);
  const c = record(d.cotes), m = record(d.matiere);
  const fond = record(c.fond), b = record(c.assise);
  if (d.format !== "caisson/1" || (fond.mode !== "rapporte" && fond.mode !== "rainure") ||
      typeof m.id !== "string" || typeof m.catalogueId !== "string" || !Number.isSafeInteger(m.version)) return null;
  const cases = (v:unknown) => {
    const r = record(v);
    const mode: ModeCasesBois = r.mode === "pourcentages" || r.mode === "cotes" ? r.mode : "egale";
    return { mode, valeurs: mode === "egale" ? n(r.nombre) : Array.isArray(r.valeurs) ? r.valeurs.map(n).join("; ") : "" };
  };
  const L = cases(c.colonnes), R = cases(c.rangees);
  // Armoire : les aménagements sont relus colonne par colonne, sous la même revalidation.
  const amenagements = Array.isArray(c.amenagements) ? c.amenagements.map((v): SaisieAmenagement => {
    const a = record(v), x = { ...amenagementVide() };
    if (a.genre === "vide") return { ...x, genre:"vide" };
    if (a.genre === "etageres") { const k = cases(a.cases); return { ...x, genre:"etageres", modeCases:k.mode, cases:k.valeurs }; }
    if (a.genre === "penderie") return { ...x, genre:"penderie", penderie:n(a.hauteur) };
    if (a.genre === "tiroirs") return { ...x, genre:"tiroirs", tiroirs:Array.isArray(a.hauteurs) ? a.hauteurs.map(n).join("; ") : "", jeu:n(a.jeu), jeuCoulisse:n(a.jeuCoulisse), profondeurTiroir:n(a.profondeur) };
    return x;
  }) : null;
  return { ...saisieCaissonVide(), largeur:n(c.largeur), hauteur:n(c.hauteur), profondeur:n(c.profondeur), epaisseur:n(c.epaisseur),
    fond:fond.mode, fondEpaisseur:n(fond.epaisseur), fondRecul:n(fond.recul), rainure:n(fond.profondeurRainure),
    assise:b.mode === "socle" || b.mode === "pieds" ? b.mode : "aucune",
    assiseHauteur:n(b.hauteur), assiseRetrait:n(b.retrait), assiseEpaisseur:n(b.epaisseur), piedLargeur:n(b.largeur), piedProfondeur:n(b.profondeur),
    modeColonnes:L.mode, modeRangees:R.mode, colonnes:L.valeurs, rangees:R.valeurs,
    matiere:m.id, matiereSourcee:`${m.catalogueId}@${m.version}`,
    ...(amenagements ? { armoire:true, amenagements } : {}),
  };
}
