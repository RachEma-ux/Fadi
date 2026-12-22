import type { ElementNonRepresenteP118, ValeurSourceP118 } from "@parcours/atelier-model/studio-exemples";

/**
 * Façade P.118 : éléments non représentés du projet retenu, mis en phrases d'écran. Les clés connues de la source
 * reçoivent un libellé et leurs valeurs un texte lisible (nombres dans la langue, unité écrite) ; une clé ou une valeur
 * inconnue n'est jamais montrée brute, elle est comptée. Les longs textes de la source restent dans leur langue. Pur.
 */
export type LangueRapport = "fr" | "en";

/** Textes de l'écran qui portent un nombre ou une valeur de la source : posés hors traduction, une version par langue. */
export const TEXTES_NON_REPRESENTES = {
  fr: {
    types: { parement: "Parement", bandeau: "Bandeau", claustra: "Claustra", fins: "Ailettes", socle: "Socle", couronnement: "Couronnement" } as Record<string, string>,
    typeInconnu: "Élément de façade",
    facades: { N: "nord", E: "est", S: "sud", O: "ouest" } as Record<string, string>,
    et: " et ",
    libelles: {
      facades: "Façades", cotes: "Cotes", z: "Cote", hauteur: "Hauteur", saillie: "Saillie", profondeur: "Profondeur", epaisseur: "Épaisseur",
      pas: "Pas", couleur: "Couleur", acrotere_couleur: "Couleur de l’acrotère", finition: "Finition", texture: "Texture", motif: "Motif",
      niveaux: "Niveaux", devant: "Devant", zones: "Zones",
    } as Record<string, string>,
    longs: { texte: "Description de la source", principe: "Principe écrit dans la source" } as Record<string, string>,
    valeurs: {
      verre: "verre", metal: "métal", joints_verticaux: "joints verticaux", joints_horizontaux: "joints horizontaux", lisse: "lisse",
      metal_perfore: "métal perforé", lames_horizontales: "lames horizontales", lames_verticales: "lames verticales",
      travee_toute_hauteur: "la travée, sur toute la hauteur", toute: "toute la façade",
    } as Record<string, string>,
    rdc: "rez-de-chaussée",
    etage: "R+{0}",
    metres: "{0} m",
    de: "de {0} à {1}",
    a: "à {0}",
    resumeTexte: "Texte de la source",
    nonAffichee: "{0} donnée de la source non affichée",
    nonAffichees: "{0} données de la source non affichées",
    aucuneDonnee: "Aucune donnée dans la source",
  },
  en: {
    types: { parement: "Cladding", bandeau: "Band", claustra: "Screen", fins: "Fins", socle: "Plinth", couronnement: "Crown" } as Record<string, string>,
    typeInconnu: "Façade element",
    facades: { N: "north", E: "east", S: "south", O: "west" } as Record<string, string>,
    et: " and ",
    libelles: {
      facades: "Façades", cotes: "Levels", z: "Level", hauteur: "Height", saillie: "Projection", profondeur: "Depth", epaisseur: "Thickness",
      pas: "Spacing", couleur: "Colour", acrotere_couleur: "Parapet colour", finition: "Finish", texture: "Texture", motif: "Pattern",
      niveaux: "Storeys", devant: "In front of", zones: "Zones",
    } as Record<string, string>,
    longs: { texte: "Description in the source", principe: "Principle written in the source" } as Record<string, string>,
    valeurs: {
      verre: "glass", metal: "metal", joints_verticaux: "vertical joints", joints_horizontaux: "horizontal joints", lisse: "smooth",
      metal_perfore: "perforated metal", lames_horizontales: "horizontal slats", lames_verticales: "vertical slats",
      travee_toute_hauteur: "the bay, full height", toute: "the whole façade",
    } as Record<string, string>,
    rdc: "ground floor",
    etage: "L+{0}",
    metres: "{0} m",
    de: "from {0} to {1}",
    a: "at {0}",
    resumeTexte: "Text of the source",
    nonAffichee: "{0} source datum not shown",
    nonAffichees: "{0} source data not shown",
    aucuneDonnee: "No data in the source",
  },
} as const;

/** Une ligne libellé / valeur ; `couleur` : code de couleur de la source, montré en pastille avec son code. */
export interface LigneElement { cle: string; libelle: string; valeur: string; couleur?: string }
export interface ElementAffiche {
  titre: string;
  /** Résumé d'une ligne (deux indications au plus), pour la section pliée. */
  resume: string;
  lignes: LigneElement[];
  /** Longs textes de la source, dans leur langue. */
  textes: { cle: string; libelle: string; texte: string }[];
  /** Clés ou valeurs de la source sans libellé d'écran : comptées, jamais montrées brutes. */
  nonAffichees: number;
}

/** Libellé propre à une clé de la source ; jamais une propriété héritée (« toString »…). */
const propre = (table: Record<string, string>, cle: string): string | undefined => (Object.hasOwn(table, cle) ? table[cle] : undefined);
const remplir = (modele: string, ...v: string[]) => modele.replace(/\{(\d)\}/g, (_, i: string) => v[Number(i)] ?? "");
const COULEUR = /^#[0-9a-f]{6}$/i;
const MESURES = ["hauteur", "saillie", "profondeur", "epaisseur", "pas"] as const;
const ENUMS = ["finition", "texture", "motif", "devant", "zones"] as const;

function liste(mots: string[], et: string): string {
  return mots.length <= 1 ? mots.join("") : `${mots.slice(0, -1).join(", ")}${et}${mots.at(-1)}`;
}

export function elementAffiche(e: ElementNonRepresenteP118, langue: LangueRapport): ElementAffiche {
  const T = TEXTES_NON_REPRESENTES[langue];
  const nombre = new Intl.NumberFormat(langue === "en" ? "en-GB" : "fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
  const metres = (v: number) => remplir(T.metres, nombre.format(v));
  const champs = new Map<string, ValeurSourceP118>(e.champs.map((c) => [c.cle, c.valeur]));
  const lignes: LigneElement[] = [];
  const textes: ElementAffiche["textes"] = [];
  // Données écartées dès la lecture de la source (champ illisible, partie de liste, type, entrée non objet).
  let nonAffichees = e.nonLus ?? 0;
  const lus = new Set<string>();
  const num = (cle: string) => { const v = champs.get(cle); return typeof v === "number" ? v : null; };

  let facades: string | null = null;
  const f = champs.get("facades");
  if (f !== undefined) {
    lus.add("facades");
    const noms = Array.isArray(f) ? f.map((x) => (typeof x === "string" ? propre(T.facades, x) : undefined)) : [];
    if (noms.length && noms.every((x): x is string => x !== undefined)) {
      facades = liste(noms, T.et);
      lignes.push({ cle: "facades", libelle: T.libelles.facades!, valeur: facades });
      if (noms.length === 4) facades = null;
    } else nonAffichees += 1;
  }
  let cotes: string | null = null;
  const de = num("de_z"), a = num("a_z");
  if (de !== null && a !== null) {
    lus.add("de_z"); lus.add("a_z");
    cotes = remplir(T.de, metres(de), metres(a));
    lignes.push({ cle: "cotes", libelle: T.libelles.cotes!, valeur: cotes });
  }
  const z = num("z");
  if (z !== null) {
    lus.add("z");
    cotes ??= remplir(T.a, metres(z));
    lignes.push({ cle: "z", libelle: T.libelles.z!, valeur: metres(z) });
  }
  for (const cle of MESURES) {
    const v = num(cle);
    if (v !== null) { lus.add(cle); lignes.push({ cle, libelle: T.libelles[cle]!, valeur: metres(v) }); }
  }
  let aspect: string | null = null;
  for (const cle of ENUMS) {
    const v = champs.get(cle);
    if (typeof v !== "string") continue;
    lus.add(cle);
    const t = propre(T.valeurs, v);
    if (t === undefined) { nonAffichees += 1; continue; }
    lignes.push({ cle, libelle: T.libelles[cle]!, valeur: t });
    if (cle === "motif" || (cle === "finition" && aspect === null)) aspect = t;
  }
  const n = champs.get("niveaux");
  if (n !== undefined) {
    lus.add("niveaux");
    const noms = Array.isArray(n) ? n.map((x) => (x === "rdc" ? T.rdc : typeof x === "string" && /^r\d+$/.test(x) ? remplir(T.etage, x.slice(1)) : undefined)) : [];
    if (noms.length && noms.every((x): x is string => x !== undefined)) lignes.push({ cle: "niveaux", libelle: T.libelles.niveaux!, valeur: liste(noms, T.et) });
    else nonAffichees += 1;
  }
  for (const cle of ["couleur", "acrotere_couleur"]) {
    const v = champs.get(cle);
    if (v === undefined) continue;
    lus.add(cle);
    if (typeof v === "string" && COULEUR.test(v)) lignes.push({ cle, libelle: T.libelles[cle]!, valeur: v.toUpperCase(), couleur: v });
    else nonAffichees += 1;
  }
  for (const cle of Object.keys(T.longs)) {
    const v = champs.get(cle);
    if (v === undefined) continue;
    lus.add(cle);
    if (typeof v === "string") textes.push({ cle, libelle: T.longs[cle]!, texte: v });
    else nonAffichees += 1;
  }
  for (const c of e.champs) if (!lus.has(c.cle)) nonAffichees += 1;
  const typeConnu = e.type !== null ? propre(T.types, e.type) : undefined;
  const titre = typeConnu ?? T.typeInconnu;
  if (e.type !== null && typeConnu === undefined) nonAffichees += 1;
  const parties = [facades, cotes, aspect].filter((x): x is string => x !== null).slice(0, 2);
  const resume = parties.length ? parties.join(" · ") : textes.length ? T.resumeTexte : lignes[0]?.valeur ?? (nonAffichees > 0 ? texteNonAffichees(nonAffichees, langue) : T.aucuneDonnee);
  return { titre, resume, lignes, textes, nonAffichees };
}

export function texteNonAffichees(n: number, langue: LangueRapport): string {
  const T = TEXTES_NON_REPRESENTES[langue];
  return remplir(n > 1 ? T.nonAffichees : T.nonAffichee, String(n));
}
