import { analyserSaisie, type EntreeCatalogueBois, type ParametresOutilCaisson } from "@parcours/sandbox-planche-model";
import { saisieCaissonVide, type ModeCasesBois, type SaisieCaisson } from "./barre-caisson";

/** Chaque longueur nue est exprimée en mètres (libellé de la barre), ou saisie avec une unité explicite. */
export function lireSaisieCaisson(
  s: SaisieCaisson, catalogue: readonly EntreeCatalogueBois[] | null, boite: boolean, separateurDecimal: "." | ",",
): ParametresOutilCaisson | null {
  const mesure = (a: string, zero = false) => {
    const r = analyserSaisie(a,{ attendu:"longueur", uniteModele:"m", separateurDecimal });
    return r.genre === "longueur" && Number.isFinite(r.valeur) && (zero ? r.valeur >= 0 : r.valeur > 0) ? r.valeur : null;
  };
  const cases = (mode: ModeCasesBois, x: string) => {
    if (mode === "egale") {
      const nombre = /^\d+$/.test(x.trim()) ? Number(x.trim()) : 0;
      return nombre > 0 && nombre <= 20 ? { mode, nombre } : null;
    }
    const jetons = x.split(";").map(k=>k.trim());
    if (jetons.length > 20) return null;
    const valeurs = jetons.map(k => mode === "cotes" ? mesure(k) : /^\d+(?:[.,]\d+)?%?$/.test(k) ? Number(k.replace(",",".").replace("%","")) : null);
    return valeurs.every((v):v is number=>v !== null && Number.isFinite(v) && v>0) ? { mode, valeurs } : null;
  };
  const m = catalogue?.find(x=>x.genre === "matiere-panneau" && `${x.id}@${x.version}` === s.matiereSourcee);
  const [largeur, hauteur, profondeur] = boite ? [0,0,0] : [mesure(s.largeur), mesure(s.hauteur), mesure(s.profondeur)];
  const e = mesure(s.epaisseur), epaisseurFond = mesure(s.fondEpaisseur);
  const colonnes = cases(s.modeColonnes,s.colonnes), rangees = cases(s.modeRangees,s.rangees);
  if (!m || !s.matiere || largeur == null || hauteur == null || profondeur == null || e == null || epaisseurFond == null || !colonnes || !rangees || !s.fond) return null;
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
  return {
    cotes:{ largeur:largeur!, hauteur:hauteur!, profondeur:profondeur!, epaisseur:e, fond, colonnes, rangees, ...(assise ? {assise} : {}) },
    matiere:{ id:s.matiere, catalogueId:m.id, reference:m.reference, source:m.source, version:m.version },
  };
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
  return { ...saisieCaissonVide(), largeur:n(c.largeur), hauteur:n(c.hauteur), profondeur:n(c.profondeur), epaisseur:n(c.epaisseur),
    fond:fond.mode, fondEpaisseur:n(fond.epaisseur), fondRecul:n(fond.recul), rainure:n(fond.profondeurRainure),
    assise:b.mode === "socle" || b.mode === "pieds" ? b.mode : "aucune",
    assiseHauteur:n(b.hauteur), assiseRetrait:n(b.retrait), assiseEpaisseur:n(b.epaisseur), piedLargeur:n(b.largeur), piedProfondeur:n(b.profondeur),
    modeColonnes:L.mode, modeRangees:R.mode, colonnes:L.valeurs, rangees:R.valeurs,
    matiere:m.id, matiereSourcee:`${m.catalogueId}@${m.version}`,
  };
}
