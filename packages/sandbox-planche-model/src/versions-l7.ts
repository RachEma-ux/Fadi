/**
 * Cas 2 du catalogue, lot 7 : versions, jalons et brouillon (27 novembre 2026). Logique pure, sans React ni stockage.
 *
 * - n° 38 : jalon nommé et figé, avec l'empreinte SHA-256 de son contenu canonique ;
 * - n° 40 : statut et indice de révision portés par la Planche (`reglages.revision`), recopiés dans chaque jalon ;
 * - n° 62 : registre des émissions et des partages (date, pièce, format, destinataire déclaré) ;
 * - n° 33, 41 : comparaison de deux états objet par objet (ajoutés, supprimés, modifiés, avec ce qui a changé) ;
 * - n° 48 : segments en coordonnées du monde des objets à surligner ;
 * - n° 76 : origine d'une variante (Planche et jalon) ;
 * - n° 109 : fiche d'identité du projet (`reglages.ficheProjet`), saisie une fois ; un champ vide reste « non renseigné ».
 *
 * Aucune valeur n'est inventée : statut, indice, champs de la fiche et destinataires sont saisis ; les statuts proposés
 * viennent du gabarit de l'agence ou des jalons déjà posés.
 */
import { suivreSiteImporte } from "./origine-objets.js";
import { ANNOTATIONS_VIDES, REGLAGES_DEFAUT, type Annotations } from "./annotations.js";
import { sha256Hex } from "./empreinte.js";
import { type Contexte, type Definition, type Id, type Occurrence, effacerEntites, modeleVide, type Matrice4, type Modele, type Resultat, appliquer, composer, matriceMonde, modifierAnnotations } from "./geometrie-libre.js";
import type { Vec3 } from "./vecteur.js";

// ---------------------------------------------------------------------------------------------------------------
// Statut, indice et fiche du projet

export interface Revision {
  /** Statut saisi (« Esquisse », « Permis »…) ; vide = non renseigné. */
  readonly statut: string;
  /** Indice de révision saisi (« A », « B », « 02 »…) ; vide = non renseigné. */
  readonly indice: string;
}

export const CHAMPS_FICHE = ["projet", "numero", "maitreOuvrage", "adresse", "parcelle", "auteur"] as const;
export type ChampFiche = (typeof CHAMPS_FICHE)[number];
export type FicheProjet = Readonly<Partial<Record<ChampFiche, string>>>;

const LONGUEUR_MAX_CHAMP = 200;
const propre = (v: string): string => v.replace(/\s+/g, " ").trim().slice(0, LONGUEUR_MAX_CHAMP);

export const revisionDe = (m: Modele): Revision | null => m.annotations?.reglages?.revision ?? null;
export const ficheDe = (m: Modele): FicheProjet => m.annotations?.reglages?.ficheProjet ?? {};
/** Valeur d'un champ de la fiche, ou `null` (« non renseigné ») : jamais complétée à la place de l'utilisateur. */
export const valeurFiche = (f: FicheProjet, champ: ChampFiche): string | null => (f[champ] ? f[champ] : null);

/** Pose le statut et l'indice (textes nettoyés) ; deux champs vides retirent la révision. */
export function poserRevision(m: Modele, r: Revision): Resultat {
  const statut = propre(r.statut).slice(0, 60);
  const indice = propre(r.indice).slice(0, 12);
  return modifierAnnotations(m, (a) => {
    const { revision: _r, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = statut || indice ? { ...reste, revision: { statut, indice } } : reste;
  });
}

/** Pose la fiche du projet ; un champ vide est retiré (il redevient « non renseigné »). */
export function poserFiche(m: Modele, f: FicheProjet): Resultat {
  const fiche: Partial<Record<ChampFiche, string>> = {};
  for (const c of CHAMPS_FICHE) {
    const v = propre(f[c] ?? "");
    if (v) fiche[c] = v;
  }
  return modifierAnnotations(m, (a) => {
    const { ficheProjet: _f, ...reste } = a.reglages ?? REGLAGES_DEFAUT;
    a.reglages = Object.keys(fiche).length ? { ...reste, ficheProjet: fiche } : reste;
  });
}

/** Libellés des champs dans les pièces émises (documents produits : en français, comme les données du projet). */
export const LIBELLES_FICHE: Readonly<Record<ChampFiche, string>> = {
  projet: "Projet",
  numero: "N° de projet",
  maitreOuvrage: "Maître d'ouvrage",
  adresse: "Adresse",
  parcelle: "Parcelle",
  auteur: "Auteur du projet",
};

/** Texte de la révision pour une pièce émise (« Permis, indice B ») ; `null` si non renseignée. */
export function texteRevision(r: Revision | null): string | null {
  if (!r) return null;
  const t = [r.statut, r.indice ? `indice ${r.indice}` : ""].filter(Boolean).join(", ");
  return t || null;
}

/** Lignes de la fiche pour une pièce émise (rapport, cartouche) : chaque champ, ou « non renseigné ». */
export function lignesFiche(f: FicheProjet, libelles: Readonly<Record<ChampFiche, string>> = LIBELLES_FICHE, nonRenseigne = "non renseigné"): readonly (readonly [string, string])[] {
  return CHAMPS_FICHE.map((c) => [libelles[c], valeurFiche(f, c) ?? nonRenseigne] as const);
}

// ---------------------------------------------------------------------------------------------------------------
// Jalons et registre

export const FORMAT_VERSIONS = "fadi-planche-versions/1";

/** Origine d'une variante (n° 76) : la Planche d'où elle vient et, s'il y en a un, le jalon. */
export interface OrigineVariante {
  readonly planche: string;
  readonly nomPlanche: string;
  readonly jalon?: string;
  readonly nomJalon?: string;
}

export interface Jalon {
  readonly id: string;
  readonly nom: string;
  /** Date ISO de la pose. */
  readonly date: string;
  readonly statut: string;
  readonly indice: string;
  /** SHA-256 (hexadécimal) du contenu canonique figé. */
  readonly empreinte: string;
  /** Nombre d'objets au moment de la pose (affichage). */
  readonly objets: number;
  /** ±0,00 du projet à la pose (m) ; `null` = aucun n'était défini. Absent = non noté (jalon d'avant le 22.12.2026). */
  readonly altitudeZero?: number | null;
}

export interface Emission {
  readonly id: string;
  readonly date: string;
  /** Pièce émise : jalon courant (nom) ou `null` (état courant). */
  readonly jalon: string | null;
  readonly indice: string;
  /** Format écrit (IFC, OBJ, PNG, .planche…). */
  readonly format: string;
  readonly fichier: string;
  /** « emission » (fichier téléchargé) ou « partage » (lien donné). */
  readonly genre: "emission" | "partage";
  /** Destinataire déclaré par l'utilisateur ; `null` = non renseigné. */
  readonly destinataire: string | null;
}

/** (Cas 4, étape 7e) Sorties qu'un lot d'échange peut contenir. */
export type SortieLot = "ifc" | "dxf" | "pdf" | "csv" | "png" | "images-scenes";
export const SORTIES_LOT: readonly SortieLot[] = ["ifc", "dxf", "pdf", "csv", "png", "images-scenes"];

/** (Cas 4, étape 7e) Jeu d'échange nommé : quelles sorties produire ensemble. */
export interface JeuLot {
  readonly id: string;
  readonly nom: string;
  readonly sorties: readonly SortieLot[];
}

/** (Cas 4, étape 7e) Lot émis : jeu, destinataire, archive et empreinte (SHA-256) de son manifeste. */
export interface LotEmis {
  readonly id: string;
  /** Date ISO de l'émission. */
  readonly date: string;
  readonly jeu: string;
  /** Destinataire saisi ; `null` = non renseigné. */
  readonly destinataire: string | null;
  readonly archive: string;
  readonly manifeste: string;
  readonly fichiers: number;
}

export interface RegistreVersions {
  readonly jalons: readonly Jalon[];
  readonly emissions: readonly Emission[];
  /** (Cas 4, étape 7e) Jeux d'échange enregistrés ; absent = aucun. */
  readonly jeux?: readonly JeuLot[];
  /** (Cas 4, étape 7e) Lots émis, le plus récent en tête ; absent = aucun. */
  readonly lots?: readonly LotEmis[];
}

export const registreVide = (): RegistreVersions => ({ jalons: [], emissions: [] });

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string";

/** Registre d'un texte sérialisé ; `null` s'il est absent ou mal formé (jamais une erreur bloquante). */
export function lireRegistreVersions(t: string | null): RegistreVersions | null {
  if (!t) return null;
  try {
    const j: unknown = JSON.parse(t);
    if (!estObjet(j) || j["format"] !== FORMAT_VERSIONS || !Array.isArray(j["jalons"]) || !Array.isArray(j["emissions"])) return null;
    const jalons: Jalon[] = [];
    for (const x of j["jalons"]) {
      if (!estObjet(x) || !texte(x["id"]) || !texte(x["nom"]) || !texte(x["date"]) || !texte(x["statut"]) || !texte(x["indice"]) || !texte(x["empreinte"]) || typeof x["objets"] !== "number") return null;
      jalons.push({ id: x["id"], nom: x["nom"], date: x["date"], statut: x["statut"], indice: x["indice"], empreinte: x["empreinte"], objets: x["objets"], ...(x["altitudeZero"] === null || (typeof x["altitudeZero"] === "number" && Number.isFinite(x["altitudeZero"])) ? { altitudeZero: x["altitudeZero"] } : {}) });
    }
    const emissions: Emission[] = [];
    for (const x of j["emissions"]) {
      if (!estObjet(x) || !texte(x["id"]) || !texte(x["date"]) || !texte(x["format"]) || !texte(x["fichier"]) || !texte(x["indice"])) return null;
      if (x["jalon"] !== null && !texte(x["jalon"])) return null;
      if (x["destinataire"] !== null && !texte(x["destinataire"])) return null;
      if (x["genre"] !== "emission" && x["genre"] !== "partage") return null;
      emissions.push({ id: x["id"], date: x["date"], jalon: x["jalon"], indice: x["indice"], format: x["format"], fichier: x["fichier"], genre: x["genre"], destinataire: x["destinataire"] });
    }
    // Jeux et lots (étape 7e) : facultatifs ; une entrée mal formée est écartée sans bloquer la lecture du registre.
    const jeux: JeuLot[] = [];
    if (Array.isArray(j["jeux"]))
      for (const x of j["jeux"])
        if (estObjet(x) && texte(x["id"]) && texte(x["nom"]) && Array.isArray(x["sorties"])) jeux.push({ id: x["id"], nom: x["nom"], sorties: (x["sorties"] as unknown[]).filter((s): s is SortieLot => SORTIES_LOT.includes(s as SortieLot)) });
    const lots: LotEmis[] = [];
    if (Array.isArray(j["lots"]))
      for (const x of j["lots"])
        if (estObjet(x) && texte(x["id"]) && texte(x["date"]) && texte(x["jeu"]) && (x["destinataire"] === null || texte(x["destinataire"])) && texte(x["archive"]) && texte(x["manifeste"]) && typeof x["fichiers"] === "number")
          lots.push({ id: x["id"], date: x["date"], jeu: x["jeu"], destinataire: x["destinataire"], archive: x["archive"], manifeste: x["manifeste"], fichiers: x["fichiers"] });
    return { jalons, emissions, ...(jeux.length ? { jeux } : {}), ...(lots.length ? { lots } : {}) };
  } catch {
    return null;
  }
}

export const serialiserRegistreVersions = (r: RegistreVersions): string => JSON.stringify({ format: FORMAT_VERSIONS, jalons: r.jalons, emissions: r.emissions, ...(r.jeux?.length ? { jeux: r.jeux } : {}), ...(r.lots?.length ? { lots: r.lots } : {}) });

/** Texte JSON canonique (clés triées) : deux modèles égaux donnent le même texte, donc la même empreinte. */
export function texteCanonique(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : texteCanonique(x))).join(",")}]`;
  if (estObjet(v))
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${texteCanonique(v[k])}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

export const empreinteModele = (m: Modele): string => sha256Hex(texteCanonique(m));

/** Contenu figé d'un jalon : le modèle canonique (texte), relu tel quel. */
export const contenuJalon = (m: Modele): string => texteCanonique(m);

/** Modèle d'un contenu de jalon, contrôlé par l'empreinte : `null` si le contenu a changé ou est illisible. */
export function lireContenuJalon(j: Jalon, contenu: string | null): Modele | null {
  if (!contenu || sha256Hex(contenu) !== j.empreinte) return null;
  try {
    const m = JSON.parse(contenu) as Modele;
    return estObjet(m) && estObjet(m.racine) && estObjet(m.definitions) ? m : null;
  } catch {
    return null;
  }
}

const NOM_JALON_MAX = 80;

/** Nouveau jalon (n° 38, n° 40) : nom propre exigé ; statut et indice recopiés de la Planche. */
export function poserJalon(r: RegistreVersions, m: Modele, o: { readonly nom: string; readonly date: string; readonly id: string; readonly altitudeZero?: number | null }): { readonly registre: RegistreVersions; readonly jalon: Jalon; readonly contenu: string } {
  const nom = propre(o.nom).slice(0, NOM_JALON_MAX);
  if (!nom) throw new RangeError("Un jalon demande un nom.");
  if (r.jalons.some((j) => j.id === o.id)) throw new RangeError("Identifiant de jalon déjà pris.");
  const contenu = contenuJalon(m);
  const rev = revisionDe(m);
  const jalon: Jalon = { id: o.id, nom, date: o.date, statut: rev?.statut ?? "", indice: rev?.indice ?? "", empreinte: sha256Hex(contenu), objets: objetsDe(m).size, ...(o.altitudeZero !== undefined ? { altitudeZero: o.altitudeZero } : {}) };
  return { registre: { ...r, jalons: [jalon, ...r.jalons] }, jalon, contenu };
}

/** Note une émission ou un partage (n° 62), en tête du registre. */
export function noterEmission(r: RegistreVersions, e: Omit<Emission, "destinataire"> & { readonly destinataire?: string | null }): RegistreVersions {
  const d = e.destinataire ? propre(e.destinataire) : "";
  return { ...r, emissions: [{ ...e, destinataire: d || null }, ...r.emissions] };
}

/** Destinataire déclaré d'une émission ; vide = non renseigné. */
export function declarerDestinataire(r: RegistreVersions, id: string, destinataire: string): RegistreVersions {
  const d = propre(destinataire);
  return { ...r, emissions: r.emissions.map((e) => (e.id === id ? { ...e, destinataire: d || null } : e)) };
}

/** Statuts proposés : ceux du gabarit de l'agence, puis ceux des jalons déjà posés, sans doublon. */
export function statutsProposes(gabarit: readonly string[] | undefined, r: RegistreVersions): readonly string[] {
  return [...new Set([...(gabarit ?? []), ...r.jalons.map((j) => j.statut).filter(Boolean)])];
}

// ---------------------------------------------------------------------------------------------------------------
// Comparaison objet par objet (n° 33, 41) et surlignage (n° 48)

export type AspectDifference = "geometrie" | "matiere" | "balise" | "nom" | "donnees" | "etat";
export type EtatDifference = "ajoute" | "supprime" | "modifie";

export interface ObjetCompare {
  readonly id: Id;
  readonly nom: string;
  /** Genre de l'objet : groupe ou composant (occurrence), cote, texte, plan de coupe. */
  readonly genre: "groupe" | "composant" | "cote" | "texte" | "plan-de-coupe";
  readonly etat: EtatDifference;
  /** Ce qui a changé (« modifie » seulement). */
  readonly aspects: readonly AspectDifference[];
}

export interface Comparaison {
  readonly ajoutes: readonly ObjetCompare[];
  readonly supprimes: readonly ObjetCompare[];
  readonly modifies: readonly ObjetCompare[];
  /** Géométrie libre de la racine (hors objets) : arêtes et faces ajoutées, supprimées, modifiées. */
  readonly geometrieLibre: { readonly ajoutees: number; readonly supprimees: number; readonly modifiees: number };
}

interface Fiche {
  readonly nom: string;
  readonly genre: ObjetCompare["genre"];
  /** Empreintes par aspect. */
  readonly aspects: Readonly<Record<AspectDifference, string>>;
}

/** Contenu d'une définition, objets imbriqués compris (leur définition est développée), en texte canonique. */
function contenuDeveloppe(m: Modele, c: Contexte, profondeur = 0): unknown {
  if (profondeur > 32) return null;
  return {
    sommets: c.sommets,
    aretes: c.aretes,
    faces: c.faces,
    courbes: c.courbes,
    occurrences: Object.fromEntries(
      Object.entries(c.occurrences).map(([id, o]) => {
        const d = m.definitions[o.definition];
        return [id, { t: o.transformation, materiau: o.materiau ?? null, balise: o.balise ?? null, contenu: d ? contenuDeveloppe(m, d.contenu, profondeur + 1) : null }];
      }),
    ),
  };
}

/** Objets comparables d'un modèle : occurrences de la racine, cotes, textes et plans de coupe, par identifiant. */
/** Fiche d'une occurrence de la racine (empreintes par aspect). */
function ficheOccurrence(m: Modele, id: Id, o: Occurrence): Fiche {
  const d = m.definitions[o.definition];
  const { transformation, materiau, balise, nom, donnees, definition: _d, id: _i, ...etat } = o;
  // Métadonnées de la définition (nom, description, données…) : un composant renommé ou décrit autrement est « modifié ».
  const { contenu: _c, id: _di, nom: nomDefinition, genre: _g, ...meta } = d ?? ({} as Partial<Definition>);
  return {
    nom: nom || d?.nom || id,
    genre: d?.genre ?? "groupe",
    aspects: {
      geometrie: texteCanonique({ t: transformation, contenu: d ? contenuDeveloppe(m, d.contenu) : null }),
      matiere: texteCanonique(materiau ?? null),
      balise: texteCanonique(balise ?? null),
      nom: texteCanonique({ o: nom ?? null, d: nomDefinition ?? null }),
      donnees: texteCanonique({ o: donnees ?? null, d: meta }),
      etat: texteCanonique(etat),
    },
  };
}

/** Nombre d'objets d'un dessin (objets posés et annotations), comme pour un jalon. */
export const nombreObjets = (m: Modele): number => objetsDe(m).size;

function objetsDe(m: Modele): Map<Id, Fiche> {
  const r = new Map<Id, Fiche>();
  for (const [id, o] of Object.entries(m.racine.occurrences)) r.set(id, ficheOccurrence(m, id, o));
  const a = m.annotations;
  const ajouter = (genre: ObjetCompare["genre"], table: Readonly<Record<Id, { readonly balise?: string; readonly nom?: string; readonly texte?: string }>> | undefined, defaut: string) => {
    for (const [id, x] of Object.entries(table ?? {})) {
      const { balise, nom, ...reste } = x as Record<string, unknown> & { balise?: string; nom?: string };
      r.set(id, {
        nom: nom || (typeof x.texte === "string" && x.texte ? x.texte.slice(0, 40) : `${defaut} ${id}`),
        genre,
        aspects: { geometrie: texteCanonique(reste), matiere: "null", balise: texteCanonique(balise ?? null), nom: texteCanonique(nom ?? null), donnees: "null", etat: "null" },
      });
    }
  };
  ajouter("cote", a?.cotes, "Cote");
  ajouter("texte", a?.textes, "Texte");
  ajouter("plan-de-coupe", a?.plansDeCoupe, "Plan de coupe");
  return r;
}

const ASPECTS: readonly AspectDifference[] = ["geometrie", "matiere", "balise", "nom", "donnees", "etat"];
const parNom = (a: ObjetCompare, b: ObjetCompare) => a.nom.localeCompare(b.nom, "fr") || a.id.localeCompare(b.id);

/** Compare deux états (`depuis` → `vers`) objet par objet ; rien n'est corrigé ni fusionné. */
export function comparerModeles(depuis: Modele, vers: Modele): Comparaison {
  const a = objetsDe(depuis);
  const b = objetsDe(vers);
  const ajoutes: ObjetCompare[] = [];
  const supprimes: ObjetCompare[] = [];
  const modifies: ObjetCompare[] = [];
  for (const [id, f] of b) {
    const g = a.get(id);
    if (!g) ajoutes.push({ id, nom: f.nom, genre: f.genre, etat: "ajoute", aspects: [] });
    else {
      const aspects = ASPECTS.filter((x) => g.aspects[x] !== f.aspects[x]);
      if (aspects.length) modifies.push({ id, nom: f.nom, genre: f.genre, etat: "modifie", aspects });
    }
  }
  for (const [id, g] of a) if (!b.has(id)) supprimes.push({ id, nom: g.nom, genre: g.genre, etat: "supprime", aspects: [] });
  // Géométrie libre de la racine : arêtes et faces par identifiant.
  let ajoutees = 0;
  let supprimees = 0;
  let modifiees = 0;
  const libre = (x: Modele) => ({ ...x.racine.aretes, ...x.racine.faces }) as Readonly<Record<Id, unknown>>;
  const la = libre(depuis);
  const lb = libre(vers);
  // Une arête est comparée avec la position de ses deux sommets ; une face, par sa propre description.
  const sommetsDe = (x: Modele, e: unknown): unknown =>
    estObjet(e) && typeof e["a"] === "string" && typeof e["b"] === "string" ? [x.racine.sommets[e["a"]]?.position ?? null, x.racine.sommets[e["b"]]?.position ?? null] : null;
  for (const [id, e] of Object.entries(lb)) {
    if (!(id in la)) ajoutees++;
    else if (texteCanonique({ e, s: sommetsDe(vers, e) }) !== texteCanonique({ e: la[id], s: sommetsDe(depuis, la[id]) })) modifiees++;
  }
  for (const id of Object.keys(la)) if (!(id in lb)) supprimees++;
  return { ajoutes: ajoutes.sort(parNom), supprimes: supprimes.sort(parNom), modifies: modifies.sort(parNom), geometrieLibre: { ajoutees, supprimees, modifiees } };
}

export const comparaisonVide = (c: Comparaison): boolean =>
  !c.ajoutes.length && !c.supprimes.length && !c.modifies.length && !c.geometrieLibre.ajoutees && !c.geometrieLibre.supprimees && !c.geometrieLibre.modifiees;

export type Segment = readonly [Vec3, Vec3];

function segmentsContexte(m: Modele, c: Contexte, M: Matrice4, sortie: Segment[], profondeur: number): void {
  if (profondeur > 32) return;
  for (const e of Object.values(c.aretes)) {
    const a = c.sommets[e.a];
    const b = c.sommets[e.b];
    if (a && b) sortie.push([appliquer(M, a.position), appliquer(M, b.position)]);
  }
  for (const o of Object.values(c.occurrences)) {
    const d = m.definitions[o.definition];
    if (d) segmentsContexte(m, d.contenu, composer(M, o.transformation), sortie, profondeur + 1);
  }
}

/** Arêtes d'un objet de la racine en coordonnées du monde (n° 48) ; cotes et textes : aucun segment. */
export function segmentsObjet(m: Modele, id: Id): Segment[] {
  const o = m.racine.occurrences[id];
  if (!o) return [];
  const d = m.definitions[o.definition];
  const M = matriceMonde(m, id);
  if (!d || !M) return [];
  const r: Segment[] = [];
  segmentsContexte(m, d.contenu, M, r, 0);
  return r;
}

/** Segments à surligner : ajoutés et modifiés dans l'état d'arrivée, supprimés dans l'état de départ. */
export function segmentsDifferences(depuis: Modele, vers: Modele, c: Comparaison): { readonly ajoutes: Segment[]; readonly modifies: Segment[]; readonly supprimes: Segment[] } {
  return {
    ajoutes: c.ajoutes.flatMap((o) => segmentsObjet(vers, o.id)),
    modifies: c.modifies.flatMap((o) => segmentsObjet(vers, o.id)),
    supprimes: c.supprimes.flatMap((o) => segmentsObjet(depuis, o.id)),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// (F19, lot 2 ; D11-F18-068) Historique d'un objet et rétablissement de cet objet seul

/** Ce qui a changé un objet de la racine entre deux états : `"ajoute"` s'il n'était pas dans `avant` (ou `avant` absent
 * de la comparaison, `null`), la liste des aspects changés sinon (vide = rien), `null` s'il n'est pas dans `apres`. */
export function changementObjet(avant: Modele | null, apres: Modele, id: Id): "ajoute" | readonly AspectDifference[] | null {
  const ob = apres.racine.occurrences[id];
  if (!ob) return null;
  const oa = avant?.racine.occurrences[id];
  if (!avant || !oa) return "ajoute";
  const a = ficheOccurrence(avant, id, oa).aspects;
  const b = ficheOccurrence(apres, id, ob).aspects;
  return ASPECTS.filter((x) => a[x] !== b[x]);
}

/** Même état de l'objet (tous aspects égaux) dans les deux modèles ; absent des deux = même état. */
export function memeEtatObjet(a: Modele, b: Modele, id: Id): boolean {
  const oa = a.racine.occurrences[id];
  const ob = b.racine.occurrences[id];
  if (!oa || !ob) return !oa && !ob;
  const x = ficheOccurrence(a, id, oa).aspects;
  const y = ficheOccurrence(b, id, ob).aspects;
  return ASPECTS.every((k) => x[k] === y[k]);
}

/** Nom affiché d'un objet de la racine (comme la comparaison), `null` s'il n'y est pas. */
export function nomObjet(m: Modele, id: Id): string | null {
  const o = m.racine.occurrences[id];
  return o ? ficheOccurrence(m, id, o).nom : null;
}

const TABLES_PAR_OBJET = ["murs", "dalles", "toitures", "escaliers"] as const;

/**
 * Remet l'objet `id` de la racine de `cible` dans l'état qu'il a dans `source` : son occurrence, sa définition et les
 * définitions qu'elle contient, les entrées de bâtiment rattachées à lui (murs, dalles, toitures, escaliers) ; matière,
 * balise et niveau qu'il porte sont repris de `source` s'ils manquent dans `cible`. Le reste de `cible` ne bouge pas.
 * `null` si l'objet n'est pas dans `source` ou plus dans `cible`.
 */
export function retablirObjet(source: Modele, cible: Modele, id: Id): Modele | null {
  return cible.racine.occurrences[id] ? poserObjet(source, cible, id) : null;
}

/**
 * (F19, lot 3) « Extraire en Planche liée » : les objets `ids` de la racine forment une nouvelle Planche (mêmes
 * identifiants et positions, numérotation reprise) et quittent celle-ci. `null` si l'un n'est pas un objet de la racine.
 */
export function extraireObjets(m: Modele, ids: readonly Id[]): { readonly extrait: Modele; readonly reste: Modele } | null {
  if (!ids.length || ids.some((id) => !m.racine.occurrences[id])) return null;
  let extrait: Modele = { ...modeleVide(), prochainId: m.prochainId };
  for (const id of ids) extrait = poserObjet(m, extrait, id)!;
  return { extrait: suivreSiteImporte(m, extrait), reste: effacerEntites(m, ids).modele };
}

function poserObjet(source: Modele, cible: Modele, id: Id): Modele | null {
  const o = source.racine.occurrences[id];
  if (!o) return null;
  // Définitions de l'objet, imbriquées comprises (telles que dans `source`).
  const definitions: Record<Id, Definition> = { ...cible.definitions };
  const vues = new Set<Id>();
  const reprendre = (defId: Id, profondeur: number) => {
    if (profondeur > 32 || vues.has(defId)) return;
    vues.add(defId);
    const d = source.definitions[defId];
    if (!d) return;
    definitions[defId] = d;
    for (const x of Object.values(d.contenu.occurrences)) reprendre(x.definition, profondeur + 1);
  };
  reprendre(o.definition, 0);
  const a = cible.annotations;
  const sa = source.annotations;
  let annotations = a;
  if (sa) {
    const base = a ?? ANNOTATIONS_VIDES;
    const suite: Record<string, unknown> = { ...base };
    // Matières, balises et niveaux portés par l'objet et par tout ce que contiennent ses définitions (faces, arêtes,
    // occurrences imbriquées) : repris de `source` s'ils manquent dans `cible` (revue Codex de #638).
    const materiaux = new Set<string>();
    const balises = new Set<string>();
    const niveaux = new Set<string>();
    const porte = (x: { readonly materiau?: string; readonly balise?: string; readonly niveau?: Id }) => {
      if (x.materiau) materiaux.add(x.materiau);
      if (x.balise) balises.add(x.balise);
      if (x.niveau) niveaux.add(x.niveau);
    };
    porte(o);
    for (const defId of vues) {
      const c = source.definitions[defId]?.contenu;
      if (!c) continue;
      for (const f of Object.values(c.faces)) {
        if (f.materiauRecto) materiaux.add(f.materiauRecto);
        if (f.materiauVerso) materiaux.add(f.materiauVerso);
        if (f.balise) balises.add(f.balise);
      }
      for (const x of Object.values(c.aretes)) if (x.balise) balises.add(x.balise);
      for (const x of Object.values(c.occurrences)) porte(x);
    }
    const manquants = <T,>(ids: Set<string>, de: Readonly<Record<string, T>> | undefined, dans: Readonly<Record<string, T>> | undefined): Record<string, T> | null => {
      const ajout = Object.fromEntries([...ids].filter((k) => de?.[k] !== undefined && dans?.[k] === undefined).map((k) => [k, de![k]!] as const));
      return Object.keys(ajout).length ? { ...(dans ?? {}), ...ajout } : null;
    };
    const mat = manquants(materiaux, sa.materiaux, base.materiaux);
    if (mat) suite["materiaux"] = mat;
    const bal = manquants(balises, sa.balises, base.balises);
    if (bal) suite["balises"] = bal;
    const niv = manquants(niveaux, sa.niveaux, base.niveaux);
    if (niv) suite["niveaux"] = niv;
    for (const t of TABLES_PAR_OBJET) {
      const de = (x: Annotations | undefined) => Object.entries((x?.[t] ?? {}) as Readonly<Record<Id, { readonly occurrence?: Id }>>);
      const avant = de(base);
      const apres = de(sa);
      if (!avant.some(([, v]) => v.occurrence === id) && !apres.some(([, v]) => v.occurrence === id)) continue;
      suite[t] = Object.fromEntries([...avant.filter(([, v]) => v.occurrence !== id), ...apres.filter(([, v]) => v.occurrence === id)]);
    }
    // Rien à reprendre : les annotations de `cible` restent les mêmes (aucune différence inutile).
    const reprises = ["materiaux", "balises", "niveaux", ...TABLES_PAR_OBJET].some((k) => suite[k] !== (base as unknown as Record<string, unknown>)[k]);
    if (reprises) annotations = suite as unknown as Annotations;
  }
  return {
    ...cible,
    // Les identifiants repris de `source` peuvent dépasser le compteur de `cible` (objet rétabli d'un état plus récent) :
    // le compteur couvre les deux, la prochaine création ne réécrit rien (revue Codex de #638).
    prochainId: Math.max(cible.prochainId, source.prochainId),
    definitions,
    racine: { ...cible.racine, occurrences: { ...cible.racine.occurrences, [id]: o } },
    ...(annotations ? { annotations } : {}),
  };
}
