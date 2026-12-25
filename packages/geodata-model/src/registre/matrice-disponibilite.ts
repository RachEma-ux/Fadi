/**
 * Matrice de disponibilité GeoData (programme « Source universelle », lot SU-4) : pour un territoire choisi (pays ou
 * unité du découpage en base) et chaque sous-famille de la taxonomie du registre, l'état le plus fort **prouvé** :
 *
 *   1. `publie`    — une fiche qualifiée publiée et consultable, rattachée à la sous-famille, dont la couche a au moins un
 *                    objet dans le territoire (couche vectorielle) ou dont l'emprise de grille l'intersecte (raster) ;
 *   2. `verifie`   — une source du registre dont la couverture effective est marquée vérifiée et dont le territoire
 *                    déclaré couvre le pays (aucune aujourd'hui : SU-2 l'écrira le jour où une preuve existe) ;
 *   3. `declare`   — une source du registre dont le territoire déclaré couvre le pays ou est mondial : « déclaré, non
 *                    vérifié » (le territoire déclaré ne prouve jamais la couverture locale) ;
 *   4. `candidat`  — une source rattachée dont le territoire déclaré n'est pas interprétable, ou une publication dont la
 *                    présence dans le territoire n'est pas établie ;
 *   5. `aucun`     — aucune source répertoriée : « inconnu », jamais « absent ».
 *
 * Aucune donnée ici : taxonomie, sources, publications, rattachements et lecture des territoires déclarés viennent de la
 * base (fichier `registre/disponibilite-correspondances.json` chargé par la chaîne d'import, D-GD-29). Aucun pourcentage :
 * l'agrégation par famille et par domaine ne compte que des sous-familles par état.
 */
import { USAGES, type DroitsVersion, type EtatDroit } from "../droits.js";
import { COUVERTURE_VERIFIEE } from "./registre-sources.js";

// ——— Fichier de correspondances (données, chargées par la chaîne d'import) ———

export const SCHEMA_CORRESPONDANCES_DISPONIBILITE = "fadi-geodata/disponibilite-correspondances/1";

/** Lecture d'une valeur `territoire_declare` : un ou des pays, le monde, ou rien de déductible. */
export const PORTEES_TERRITOIRE_DECLARE = ["pays", "mondial", "indeterminee"] as const;
export type PorteeTerritoireDeclare = (typeof PORTEES_TERRITOIRE_DECLARE)[number];

export interface InterpretationTerritoire {
  readonly valeur: string; readonly portee: PorteeTerritoireDeclare; readonly pays: readonly string[]; readonly justification: string;
}
export interface LienFicheSousFamille { readonly fiche: string; readonly sousFamille: string; readonly justification: string }
export interface FicheNonRattachee { readonly fiche: string; readonly motif: string }
export interface CorrespondancesDisponibilite {
  readonly schema: string; readonly date: string | null; readonly registre: string | null;
  readonly territoires: readonly InterpretationTerritoire[];
  readonly liens: readonly LienFicheSousFamille[];
  readonly nonRattachees: readonly FicheNonRattachee[];
  readonly comptages: { readonly fiches: number; readonly liens: number; readonly territoiresDeclares: number };
}

export class CorrespondancesInvalides extends Error {
  constructor(message: string) { super(`Correspondances de disponibilité invalides : ${message}`); this.name = "CorrespondancesInvalides"; }
}

const objet = (x: unknown, ou: string): Record<string, unknown> => {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw new CorrespondancesInvalides(`${ou} : objet attendu`);
  return x as Record<string, unknown>;
};
const liste = (x: unknown, ou: string): unknown[] => { if (!Array.isArray(x)) throw new CorrespondancesInvalides(`${ou} : liste attendue`); return x; };
const texte = (x: unknown, ou: string): string => { if (typeof x !== "string" || !x.trim()) throw new CorrespondancesInvalides(`${ou} : texte attendu`); return x; };
const texteOuNul = (x: unknown, ou: string): string | null => (x === undefined || x === null ? null : texte(x, ou));
const CLE_FICHE = /^[a-z0-9][a-z0-9-]{0,119}$/;
const CODE_SOUS_FAMILLE = /^[A-Z][0-9]{2}\.[0-9]{2}$/;
const PAYS = /^[A-Z]{2}$/;

/**
 * Lit et contrôle le fichier de correspondances ; la moindre incohérence le refuse en entier. `sousFamilles` (codes du
 * registre chargé) : un rattachement à une sous-famille inconnue est refusé. Comptages déclarés contrôlés s'ils sont là.
 */
export function lireCorrespondancesDisponibilite(x: unknown, sousFamilles?: ReadonlySet<string>): CorrespondancesDisponibilite {
  const r = objet(x, "fichier");
  if (r["schema"] !== SCHEMA_CORRESPONDANCES_DISPONIBILITE) throw new CorrespondancesInvalides("schéma inconnu");
  const territoires: InterpretationTerritoire[] = [];
  const valeurs = new Set<string>();
  for (const [i, item] of liste(r["territoires_declares"], "territoires_declares").entries()) {
    const ou = `territoires_declares[${i}]`;
    const t = objet(item, ou), valeur = texte(t["valeur"], `${ou}.valeur`);
    if (valeurs.has(valeur)) throw new CorrespondancesInvalides(`territoire déclaré « ${valeur} » en double`);
    valeurs.add(valeur);
    const portee = t["portee"];
    if (!(PORTEES_TERRITOIRE_DECLARE as readonly unknown[]).includes(portee)) throw new CorrespondancesInvalides(`${ou}.portee inconnue`);
    const pays = liste(t["pays"], `${ou}.pays`).map((p, j) => { const c = texte(p, `${ou}.pays[${j}]`); if (!PAYS.test(c)) throw new CorrespondancesInvalides(`${ou}.pays[${j}] : code ISO 3166-1 alpha-2 attendu`); return c; });
    // Une portée « pays » nomme au moins un pays ; les autres n'en nomment aucun (rien n'est déduit d'un mot).
    if ((portee === "pays") !== (pays.length > 0)) throw new CorrespondancesInvalides(`${ou} : pays incohérents avec la portée`);
    territoires.push({ valeur, portee: portee as PorteeTerritoireDeclare, pays, justification: texte(t["justification"], `${ou}.justification`) });
  }
  const liens: LienFicheSousFamille[] = [];
  const fiches = new Set<string>();
  for (const [i, item] of liste(r["fiches"], "fiches").entries()) {
    const ou = `fiches[${i}]`;
    const f = objet(item, ou), fiche = texte(f["fiche"], `${ou}.fiche`);
    if (!CLE_FICHE.test(fiche) || fiches.has(fiche)) throw new CorrespondancesInvalides(`fiche « ${fiche} » invalide ou en double`);
    fiches.add(fiche);
    const justification = texte(f["justification"], `${ou}.justification`);
    const codes = liste(f["sous_familles"], `${ou}.sous_familles`).map((c, j) => texte(c, `${ou}.sous_familles[${j}]`));
    if (!codes.length || new Set(codes).size !== codes.length) throw new CorrespondancesInvalides(`fiche « ${fiche} » : sous-familles vides ou en double`);
    for (const c of codes) {
      if (!CODE_SOUS_FAMILLE.test(c)) throw new CorrespondancesInvalides(`fiche « ${fiche} » : code « ${c} »`);
      if (sousFamilles && !sousFamilles.has(c)) throw new CorrespondancesInvalides(`fiche « ${fiche} » : sous-famille « ${c} » absente du registre`);
      liens.push({ fiche, sousFamille: c, justification });
    }
  }
  const nonRattachees: FicheNonRattachee[] = [];
  if (r["fiches_non_rattachees"] !== undefined) for (const [i, item] of liste(r["fiches_non_rattachees"], "fiches_non_rattachees").entries()) {
    const ou = `fiches_non_rattachees[${i}]`;
    const f = objet(item, ou), fiche = texte(f["fiche"], `${ou}.fiche`);
    if (!CLE_FICHE.test(fiche) || fiches.has(fiche)) throw new CorrespondancesInvalides(`fiche non rattachée « ${fiche} » invalide ou déjà rattachée`);
    fiches.add(fiche);
    nonRattachees.push({ fiche, motif: texte(f["motif"], `${ou}.motif`) });
  }
  const comptages = { fiches: fiches.size - nonRattachees.length, liens: liens.length, territoiresDeclares: territoires.length };
  if (r["comptages"] !== undefined) {
    const d = objet(r["comptages"], "comptages");
    for (const [k, n] of [["fiches", comptages.fiches], ["liens", comptages.liens], ["territoires_declares", comptages.territoiresDeclares]] as const)
      if (d[k] !== undefined && d[k] !== n) throw new CorrespondancesInvalides(`comptages.${k} déclaré ${String(d[k])}, relevé ${n}`);
  }
  return { schema: SCHEMA_CORRESPONDANCES_DISPONIBILITE, date: texteOuNul(r["date"], "date"), registre: texteOuNul(r["registre"], "registre"), territoires, liens, nonRattachees, comptages };
}

// ——— États ———

/** États d'une cellule, du plus fort au plus faible (ordre de préséance). */
export const ETATS_DISPONIBILITE = ["publie", "verifie", "declare", "candidat", "aucun"] as const;
export type EtatDisponibilite = (typeof ETATS_DISPONIBILITE)[number];
/** État d'une source pour le territoire : `hors-territoire` ne compte pas dans la cellule (listé dans la fiche). */
export type EtatSourceDisponibilite = Exclude<EtatDisponibilite, "aucun"> | "hors-territoire";

export const LIBELLES_ETATS_DISPONIBILITE: Readonly<Record<EtatDisponibilite | "hors-territoire", string>> = {
  publie: "Publié et consultable",
  verifie: "Couverture vérifiée (registre)",
  declare: "Déclaré, non vérifié",
  candidat: "Candidat à qualifier",
  aucun: "Inconnu — aucune source répertoriée",
  "hors-territoire": "Hors du territoire",
};

/** Pourquoi une source a cet état (libellés dans `LIBELLES_MOTIFS_DISPONIBILITE`). */
export type MotifDisponibilite =
  | "objets-dans-territoire" | "grille-intersecte" | "emprise-sans-objet" | "couverture-non-evaluee" | "hors-emprise"
  | "couverture-verifiee" | "territoire-pays" | "territoire-mondial" | "territoire-indetermine" | "territoire-autre-pays";

export const LIBELLES_MOTIFS_DISPONIBILITE: Readonly<Record<MotifDisponibilite, string>> = {
  "objets-dans-territoire": "Au moins un objet de la couche publiée est dans le territoire.",
  "grille-intersecte": "L'emprise de la grille publiée recoupe le territoire (valeurs non contrôlées cellule par cellule).",
  "emprise-sans-objet": "L'emprise de la couche recoupe le territoire, mais aucun objet n'y est : couverture à vérifier.",
  "couverture-non-evaluee": "Emprise de la couche non évaluée : présence dans le territoire non établie.",
  "hors-emprise": "La couche publiée ne recoupe pas le territoire.",
  "couverture-verifiee": "Couverture effective vérifiée d'après le registre, pour le pays.",
  "territoire-pays": "Territoire déclaré : le pays. Déclaration documentaire, couverture locale non vérifiée.",
  "territoire-mondial": "Territoire déclaré : le monde. Déclaration documentaire, couverture locale non vérifiée.",
  "territoire-indetermine": "Territoire déclaré non interprétable : aucun pays n'en est déduit.",
  "territoire-autre-pays": "Territoire déclaré : un autre pays.",
};

// ——— Exploitation commerciale (décision déléguée du maître d'ouvrage : l'usage de Fadi est commercial) ———

export type EtatExploitationCommerciale = "autorisee" | "refusee" | "non-evaluee";
export type MotifExploitationCommerciale = "droit-autorise" | "licence-non-commerciale" | "droit-refuse" | "droit-inconnu";
export interface ExploitationCommerciale { readonly etat: EtatExploitationCommerciale; readonly motif: MotifExploitationCommerciale }

export const LIBELLES_EXPLOITATION_COMMERCIALE: Readonly<Record<MotifExploitationCommerciale, string>> = {
  "droit-autorise": "Exploitable commercialement : usage commercial autorisé par les droits de la version.",
  "licence-non-commerciale": "Non exploitable commercialement : licence non commerciale (l'usage de Fadi est commercial).",
  "droit-refuse": "Non exploitable commercialement : usage commercial refusé par les droits.",
  "droit-inconnu": "Exploitation commerciale non évaluée : droit commercial non qualifié, bloquant tant qu'il n'est pas établi.",
};

/** Mention de licence non commerciale (CC BY-NC…, « non commercial ») : refus, quel que soit le droit saisi. */
const LICENCE_NON_COMMERCIALE = /(?:\bBY-NC\b|\b-NC\b|\bNC-|non[\s-]commerci)/i;

/** L'usage de Fadi est commercial : une licence non commerciale ou un droit commercial non autorisé l'exclut. */
export function exploitationCommerciale(droits: Readonly<Partial<Record<string, EtatDroit>>>, licence: string | null): ExploitationCommerciale {
  if (licence && LICENCE_NON_COMMERCIALE.test(licence)) return { etat: "refusee", motif: "licence-non-commerciale" };
  const d = droits["commercial"];
  if (d === "autorise") return { etat: "autorisee", motif: "droit-autorise" };
  if (d === "refuse") return { etat: "refusee", motif: "droit-refuse" };
  return { etat: "non-evaluee", motif: "droit-inconnu" };
}

// ——— Calcul ———

export interface TerritoireChoisi { readonly pays: string; readonly code: string | null; readonly rang: number | null; readonly nom: string }
export interface SourceRegistrePourMatrice {
  readonly id: string; readonly producteur: string; readonly jeuOuService: string; readonly territoireDeclare: string;
  readonly licenceIndicative: string; readonly niveauPreuve: string; readonly couvertureEffective: string;
  readonly urlDocumentaire: string | null; readonly droits: DroitsVersion;
}
/**
 * Version publiée et consultable d'une fiche (lue en base). `objetsDansTerritoire` : au moins un objet de la couche dans
 * le territoire (couche vectorielle) ; `empriseIntersecte` : l'emprise de la couche recoupe le territoire ; null = non
 * évalué (emprise absente).
 */
export interface PublicationPourMatrice {
  readonly fiche: string; readonly versionId: string; readonly coucheId: string; readonly titre: string; readonly producteur: string;
  readonly libelleVersion: string; readonly millesime: string | null; readonly licence: string; readonly attribution: string;
  readonly droits: DroitsVersion; readonly qualification: string; readonly raster: boolean;
  /** Précision et limites déclarées par la fiche de la source ; null : non déclarées. */
  readonly precision?: string | null;
  readonly objetsDansTerritoire: boolean | null; readonly empriseIntersecte: boolean | null;
}
export interface EntreeMatriceDisponibilite {
  readonly territoire: TerritoireChoisi;
  readonly domaines: readonly { readonly code: string; readonly nom: string }[];
  readonly familles: readonly { readonly code: string; readonly domaine: string; readonly nom: string }[];
  readonly sousFamilles: readonly { readonly code: string; readonly famille: string; readonly nom: string }[];
  /** Liens du registre (pistes ordonnées). */
  readonly liens: readonly { readonly sousFamille: string; readonly source: string; readonly ordre: number }[];
  readonly sources: readonly SourceRegistrePourMatrice[];
  readonly publications: readonly PublicationPourMatrice[];
  readonly liensFiches: readonly LienFicheSousFamille[];
  readonly territoiresDeclares: readonly InterpretationTerritoire[];
}

export interface EntreeCellule {
  readonly type: "publication" | "registre"; readonly ref: string; readonly etat: EtatSourceDisponibilite;
  readonly motif: MotifDisponibilite; readonly justification: string | null;
}
export type ComptesEtats = Readonly<Record<EtatDisponibilite, number>>;
export interface CelluleDisponibilite {
  readonly code: string; readonly famille: string; readonly nom: string; readonly etat: EtatDisponibilite;
  /** Nombre de sources par état (hors territoire exclu) ; jamais un pourcentage. */
  readonly sources: Readonly<Record<Exclude<EtatDisponibilite, "aucun">, number>>;
  readonly entrees: readonly EntreeCellule[];
}
export interface FamilleMatrice { readonly code: string; readonly nom: string; readonly comptes: ComptesEtats; readonly cellules: readonly CelluleDisponibilite[] }
export interface DomaineMatrice { readonly code: string; readonly nom: string; readonly comptes: ComptesEtats; readonly familles: readonly FamilleMatrice[] }
export interface SourceMatrice extends SourceRegistrePourMatrice {
  readonly lecture: PorteeTerritoireDeclare; readonly commercial: ExploitationCommerciale;
}
export interface PublicationMatrice extends PublicationPourMatrice { readonly commercial: ExploitationCommerciale }
export interface MatriceDisponibilite {
  readonly territoire: TerritoireChoisi;
  readonly domaines: readonly DomaineMatrice[];
  readonly totaux: ComptesEtats;
  readonly sources: Readonly<Record<string, SourceMatrice>>;
  readonly publications: Readonly<Record<string, PublicationMatrice>>;
}

const rang = (e: EtatSourceDisponibilite | EtatDisponibilite) => (e === "hors-territoire" ? ETATS_DISPONIBILITE.length : ETATS_DISPONIBILITE.indexOf(e));
const zero = (): Record<EtatDisponibilite, number> => ({ publie: 0, verifie: 0, declare: 0, candidat: 0, aucun: 0 });

/** Lecture d'un territoire déclaré : une valeur absente de la table n'est jamais interprétée (indéterminée). */
export function lireTerritoireDeclare(valeur: string, table: readonly InterpretationTerritoire[]): InterpretationTerritoire {
  return table.find((t) => t.valeur === valeur) ?? { valeur, portee: "indeterminee", pays: [], justification: "Valeur absente de la table de lecture." };
}

/** État d'une source du registre pour le pays du territoire : le déclaré ne vaut jamais couverture locale. */
export function etatSourceRegistre(s: SourceRegistrePourMatrice, pays: string, table: readonly InterpretationTerritoire[]): { etat: EtatSourceDisponibilite; motif: MotifDisponibilite } {
  const t = lireTerritoireDeclare(s.territoireDeclare, table);
  if (t.portee === "indeterminee") return { etat: "candidat", motif: "territoire-indetermine" };
  if (t.portee === "pays" && !t.pays.includes(pays)) return { etat: "hors-territoire", motif: "territoire-autre-pays" };
  if (t.portee === "pays" && s.couvertureEffective === COUVERTURE_VERIFIEE) return { etat: "verifie", motif: "couverture-verifiee" };
  // Une couverture « vérifiée » d'une source mondiale n'est pas une vérification pour ce pays : elle reste déclarée.
  return { etat: "declare", motif: t.portee === "mondial" ? "territoire-mondial" : "territoire-pays" };
}

/** État d'une version publiée pour le territoire : publié seulement si sa présence dans le territoire est établie. */
export function etatPublication(p: PublicationPourMatrice): { etat: EtatSourceDisponibilite; motif: MotifDisponibilite } {
  if (p.raster) {
    if (p.empriseIntersecte === true) return { etat: "publie", motif: "grille-intersecte" };
    return p.empriseIntersecte === false ? { etat: "hors-territoire", motif: "hors-emprise" } : { etat: "candidat", motif: "couverture-non-evaluee" };
  }
  if (p.objetsDansTerritoire === true) return { etat: "publie", motif: "objets-dans-territoire" };
  if (p.empriseIntersecte === true) return { etat: "candidat", motif: "emprise-sans-objet" };
  return p.empriseIntersecte === false ? { etat: "hors-territoire", motif: "hors-emprise" } : { etat: "candidat", motif: "couverture-non-evaluee" };
}

/** Calcule la matrice : chaque sous-famille prend l'état le plus fort prouvé ; familles et domaines comptent leurs sous-familles par état. */
export function calculerMatriceDisponibilite(e: EntreeMatriceDisponibilite): MatriceDisponibilite {
  const sources: Record<string, SourceMatrice> = {};
  for (const s of e.sources) sources[s.id] = { ...s, droits: completer(s.droits), lecture: lireTerritoireDeclare(s.territoireDeclare, e.territoiresDeclares).portee, commercial: exploitationCommerciale(s.droits, s.licenceIndicative) };
  const publications: Record<string, PublicationMatrice> = {};
  const publicationsDeFiche = new Map<string, PublicationPourMatrice[]>();
  for (const p of e.publications) {
    publications[p.versionId] = { ...p, droits: completer(p.droits), commercial: exploitationCommerciale(p.droits, p.licence) };
    (publicationsDeFiche.get(p.fiche) ?? publicationsDeFiche.set(p.fiche, []).get(p.fiche)!).push(p);
  }
  const entrees = new Map<string, { entree: EntreeCellule; ordre: number }[]>();
  const ajouter = (code: string, entree: EntreeCellule, ordre: number) => (entrees.get(code) ?? entrees.set(code, []).get(code)!).push({ entree, ordre });
  for (const l of e.liensFiches) for (const p of publicationsDeFiche.get(l.fiche) ?? []) {
    const { etat, motif } = etatPublication(p);
    ajouter(l.sousFamille, { type: "publication", ref: p.versionId, etat, motif, justification: l.justification }, 0);
  }
  for (const l of e.liens) {
    const s = sources[l.source];
    if (!s) continue; // lien vers une source retirée : ignoré, jamais deviné
    const { etat, motif } = etatSourceRegistre(s, e.territoire.pays, e.territoiresDeclares);
    ajouter(l.sousFamille, { type: "registre", ref: s.id, etat, motif, justification: null }, l.ordre);
  }
  const titre = (x: EntreeCellule) => (x.type === "publication" ? publications[x.ref]?.titre ?? x.ref : x.ref);
  const cellules = new Map<string, CelluleDisponibilite>();
  for (const sf of e.sousFamilles) {
    const liste = (entrees.get(sf.code) ?? [])
      .sort((a, b) => rang(a.entree.etat) - rang(b.entree.etat) || (a.entree.type === b.entree.type ? 0 : a.entree.type === "publication" ? -1 : 1) || a.ordre - b.ordre || titre(a.entree).localeCompare(titre(b.entree), "fr"))
      .map((x) => x.entree);
    const n = { publie: 0, verifie: 0, declare: 0, candidat: 0 };
    for (const x of liste) if (x.etat !== "hors-territoire") n[x.etat]++;
    const etat = ETATS_DISPONIBILITE.find((k) => k !== "aucun" && n[k] > 0) ?? "aucun";
    cellules.set(sf.code, { code: sf.code, famille: sf.famille, nom: sf.nom, etat, sources: n, entrees: liste });
  }
  const totaux = zero();
  const domaines = e.domaines.map((d) => {
    const cd = zero();
    const familles = e.familles.filter((f) => f.domaine === d.code).map((f) => {
      const cf = zero();
      const cs = e.sousFamilles.filter((s) => s.famille === f.code).map((s) => cellules.get(s.code)!);
      for (const c of cs) { cf[c.etat]++; cd[c.etat]++; totaux[c.etat]++; }
      return { code: f.code, nom: f.nom, comptes: cf, cellules: cs };
    });
    return { code: d.code, nom: d.nom, comptes: cd, familles };
  });
  return { territoire: e.territoire, domaines, totaux, sources, publications };
}

const completer = (d: Readonly<Partial<Record<string, EtatDroit>>>): DroitsVersion =>
  Object.fromEntries(USAGES.map((u) => [u, d[u] === "autorise" || d[u] === "refuse" ? d[u] : "inconnu"])) as DroitsVersion;

/** Paramètres de la route : pays obligatoire, unité et rang facultatifs ; une valeur invalide est refusée. */
export function lireTerritoireDemande(q: Readonly<Record<string, unknown>>): { ok: true; pays: string; code: string | null; rang: number | null } | { ok: false; champ: string } {
  const pays = q["pays"], code = q["code"], r = q["rang"];
  if (typeof pays !== "string" || !PAYS.test(pays)) return { ok: false, champ: "pays" };
  if (code !== undefined && code !== "" && (typeof code !== "string" || !/^[A-Za-z0-9:._-]{1,64}$/.test(code))) return { ok: false, champ: "code" };
  if (r !== undefined && r !== "" && (typeof r !== "string" || !/^[1-9][0-9]{0,2}$/.test(r))) return { ok: false, champ: "rang" };
  return { ok: true, pays, code: typeof code === "string" && code ? code : null, rang: typeof r === "string" && r ? Number(r) : null };
}
