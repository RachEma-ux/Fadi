/** F11.6b. Les quantités natives ne sont ni modifiées ni remplacées par des estimations. */
import { listeDebit } from "./debit.js";
import { listeDebitPanneaux, totauxParMatiere } from "./debit-panneaux.js";
import { tableauLocaux } from "./locaux.js";
import { BUDGET_METRE_AGENT, inventorierOccurrencesMetrees, metrePourAgent } from "./metres.js";
import { calculerMetreClasse, surfaceClassee, type MotifQuantiteClassee } from "./metre-classe.js";
import { REGLE_SURFACE } from "./surface-definition.js";
import { coinsDesMurs, communDesMurs } from "./recouvrement-murs.js";
import type { DetailMur } from "./surface-mur.js";
import type { Modele } from "./geometrie-libre.js";

export const PORTEES_CHIFFRAGE = ["debit", "locaux", "metres", "metre-classe"] as const;
export type PorteeChiffrage = typeof PORTEES_CHIFFRAGE[number];
export type OrigineChiffrage = "bois" | "panneaux" | "locaux" | "metres" | "metre-classe";
export interface GrandeurChiffrage { readonly unite: string; readonly quantite: string | null }
/** Motifs qui expliquent une quantité absente ; un chevauchement ou une grandeur absente se dit par `motif`. */
export const MOTIFS_CONTRACTUELS = ["surface-mur-non-qualifiee", "provenance-non-prouvee", "definition-absente", "geometrie-modifiee", "vides-non-lus", "corps-superposes", "plaque-non-horizontale", "mur-non-plan", "mur-incline", "murs-superposes", "trace-absente", "trace-contredite",
  "orientation-incoherente", "relation-coques-non-qualifiee"] as const;
type MotifQuantiteContractuelle = typeof MOTIFS_CONTRACTUELS[number];
const motifsContractuels = (motifs: readonly (MotifQuantiteClassee | undefined)[]): MotifQuantiteContractuelle[] =>
  MOTIFS_CONTRACTUELS.filter(m => motifs.includes(m)).sort();
/** Murs dont la surface est gardée malgré une partie commune, et m² de cette partie ; `hors` : l'autre mur d'une paire n'est pas dans la ligne. */
export interface MursRecouverts { readonly nombre: number; readonly surface: string; readonly hors?: true }
/** Murs qui partagent un coin compté une seule fois, et surface de ces coins, déjà retirée de la quantité. */
export interface MursCoins { readonly nombre: number; readonly surface: string }
export interface LigneChiffrable {
  readonly id: string;
  readonly origine: OrigineChiffrage;
  readonly libelle: string;
  readonly grandeurs: readonly GrandeurChiffrage[];
  readonly chemins: readonly (readonly string[])[];
  readonly motifsQuantite?: readonly MotifQuantiteContractuelle[];
  /** Ligne de métré : ce qui empêche d'évaluer son volume ; `motifsQuantite` y vaut pour sa surface. */
  readonly motifsVolume?: readonly MotifQuantiteContractuelle[];
  readonly mursRecouverts?: MursRecouverts;
  readonly mursCoins?: MursCoins;
  /** Murs dont la longueur est déduite de la forme, faute de tracé dans le fichier reçu. */
  readonly mursSansTrace?: number;
  /** Présent seulement pour une ligne recalculée depuis le classement de la Planche privée exacte. */
  readonly classement?: { readonly categorie: string; readonly lot: string; readonly code: string; readonly horsQuantite: boolean };
}
export interface PrixChiffrage { readonly code: string; readonly unite: string; readonly prixUnitaire: string; readonly source: string }
export interface AffectationChiffrage { readonly id: string; readonly unite: string; readonly code: string | null; readonly lot: string; readonly libellePartage?: string }
export interface CoefficientChiffrage { readonly valeur: string; readonly motif: string }
export type MotifChiffrage = "quantite" | "prix" | "unite" | "chevauchement";
export interface PosteChiffre {
  readonly genre: OrigineChiffrage; readonly libelle: string; readonly lot: string;
  readonly unite: string; readonly quantite: string | null; readonly code: string | null;
  readonly prixUnitaire: string | null; readonly sourcePrix: string | null;
  readonly montant: string | null; readonly motif: MotifChiffrage | null;
  readonly motifsQuantite?: readonly MotifQuantiteContractuelle[];
  /** Pour une surface seulement. */
  readonly mursRecouverts?: MursRecouverts;
  readonly mursCoins?: MursCoins;
  readonly mursSansTrace?: number;
}
export interface EstimationChiffrage {
  readonly postes: readonly PosteChiffre[];
  readonly lots: readonly { readonly lot: string; readonly montant: string | null; readonly evalues: number; readonly nombre: number }[];
  readonly coefficient: CoefficientChiffrage | null;
  readonly sousTotal: string | null; readonly total: string | null; readonly evalues: number; readonly nombre: number;
}
const LIMITE_CANDIDATS = 300;
const LIMITE_LOCAUX = 100;

/** Encode sans calcul additionnel le nombre exact représenté par Number#toString, sans notation exponentielle. */
export function decimalQuantite(x: number | null): string | null {
  if (x === null || !Number.isFinite(x) || x < 0 || x >= 1e30) return null;
  const [mantisse, exposant] = String(x).split("e");
  if (exposant === undefined) return mantisse!;
  const [avant, apres = ""] = mantisse!.split(".");
  const deplacement = avant!.length + Number(exposant);
  const chiffres = avant! + apres;
  return deplacement <= 0 ? `0.${"0".repeat(-deplacement)}${chiffres}`
    : deplacement >= chiffres.length ? chiffres.padEnd(deplacement, "0")
      : `${chiffres.slice(0, deplacement)}.${chiffres.slice(deplacement)}`;
}
const g = (unite: string, quantite: number | null): GrandeurChiffrage => ({ unite, quantite: decimalQuantite(quantite) });
const avisMurs = (objets: readonly { readonly mur?: DetailMur | null }[]): Pick<LigneChiffrable, "mursRecouverts" | "mursCoins" | "mursSansTrace"> => {
  const { n, surface, hors } = communDesMurs(objets.map(o => o.mur?.recouvert)), sansTrace = objets.filter(o => o.mur?.sansTrace).length;
  const coins = coinsDesMurs(objets.map(o => o.mur?.recouvert));
  return { ...(n ? { mursRecouverts: { nombre: n, surface: decimalQuantite(surface)!, ...(hors ? { hors } : {}) } } : {}),
    ...(coins.n ? { mursCoins: { nombre: coins.n, surface: decimalQuantite(coins.surface)! } } : {}), ...(sansTrace ? { mursSansTrace: sansTrace } : {}) };
};
/** Une publication enregistrée garde ses chiffres ; elle le signale quand sa surface suivait une autre règle. */
export const surfaceAncienneRegle = (portee: PorteeChiffrage, regleSurface: number | undefined, postes: readonly Pick<PosteChiffre, "unite" | "quantite">[]): boolean =>
  (portee === "metres" || portee === "metre-classe") && regleSurface !== REGLE_SURFACE && postes.some(p => p.unite === "m²" && p.quantite !== null);
/** Une publication garde le seuil de baies avec lequel elle a été calculée ; elle le signale quand la Planche en utilise un autre. */
export const seuilBaiesDifferent = (portee: PorteeChiffrage, regleSurface: number | undefined, seuil: number | null | undefined, courant: number | null, postes: readonly Pick<PosteChiffre, "unite" | "quantite">[]): boolean =>
  (portee === "metres" || portee === "metre-classe") && regleSurface === REGLE_SURFACE && (seuil ?? null) !== courant && postes.some(p => p.unite === "m²" && p.quantite !== null);
/**
 * null = budget dépassé (jamais de liste tronquée pouvant passer pour un total complet).
 * `limiteClasse` : garde du seul métré classé ; l'API ne l'élargit que dans un processus séparé.
 */
export function lignesChiffrables(modele: Modele, portee: PorteeChiffrage, limiteClasse: number = BUDGET_METRE_AGENT): readonly LigneChiffrable[] | null {
  if (portee === "metre-classe") {
    const resultat = calculerMetreClasse(modele, { portee: "tout" }, limiteClasse);
    if (!resultat.ok) return null;
    const lignes: LigneChiffrable[] = [];
    for (const lot of resultat.lots) for (const l of lot.lignes) {
      const c = l.categorie;
      // Le total évalué de l'onglet reste exactement celui du chiffrage. Les exclusions tiennent un poste distinct.
      for (const horsQuantite of [false, true]) {
        const objets = l.objets.filter(o => (o.quantite === null) === horsQuantite);
        const chemins = objets.map(o => o.chemin);
        const motifsQuantite = motifsContractuels(objets.map(o => o.motif));
        if (!chemins.length) continue;
        lignes.push({
          id: `classe:${lignes.length}`, origine: "metre-classe", libelle: c.libelle,
          classement: { categorie: c.id, lot: lot.lot, code: c.codeOuvrage.trim(), horsQuantite },
          chemins, ...(motifsQuantite.length ? { motifsQuantite } : {}), ...avisMurs(objets), grandeurs: [{ unite: c.unite === "u" ? "pièce" : c.unite, quantite: horsQuantite ? null : l.couverture.quantite }],
        });
      }
    }
    return lignes.length <= LIMITE_CANDIDATS ? lignes : null;
  }
  if (portee === "locaux" && Object.keys(modele.annotations?.locaux ?? {}).length > LIMITE_LOCAUX) return null;
  // La garde native borne notamment l'expansion des définitions imbriquées.
  const metrage = metrePourAgent(modele);
  if (!metrage.ok) return null;
  let lignes: LigneChiffrable[];
  if (portee === "debit") {
    lignes = [
      ...listeDebit(modele).map((l, i): LigneChiffrable => ({
        id: `bois:${i}`, origine: "bois", libelle: l.designation, chemins: l.chemins,
        grandeurs: [g("pièce", l.nombre), g("m", l.longueurTotale), g("kg", l.masse)],
      })),
      ...listeDebitPanneaux(modele).map((l, i): LigneChiffrable => ({
        id: `panneaux:${i}`, origine: "panneaux", libelle: l.designation, chemins: l.chemins,
        grandeurs: [g("pièce", l.nombre), g("m²", totauxParMatiere(modele, [l])[0]?.surface ?? null)],
      })),
    ];
  } else if (portee === "locaux") {
    lignes = tableauLocaux(modele).lignes.map((l, i) => ({
      id: `locaux:${i}`, origine: "locaux", libelle: l.local.nom, chemins: [[l.local.face]],
      grandeurs: [g("m²", l.surface), g("m", l.perimetre), g("m³", l.volume)],
    }));
  } else {
    // Le prix d'une surface porte sur la surface définie de chaque objet, jamais sur la somme de ses faces.
    const inventaire = inventorierOccurrencesMetrees(modele, { portee: "tout" }, BUDGET_METRE_AGENT);
    const surfaces = new Map(inventaire.ok ? inventaire.objets.filter(o => o.chemin.length === 1).map(o => [o.chemin[0]!, surfaceClassee(o)]) : []);
    lignes = metrage.mesures.lignes.filter(l => l.genre !== "geometrie").map((l, i) => {
      const s = l.occurrences.map(x => surfaces.get(x));
      const surface = s.reduce((t: number | null, x) => t === null || !x || x.quantite === null ? null : t + x.quantite, 0);
      const motifsQuantite = surface === null ? motifsContractuels(s.map(x => x?.motif)) : [];
      const motifsVolume = motifsContractuels([l.motifVolume ?? undefined]);
      return {
        id: `metres:${i}`, origine: "metres", libelle: l.nom, chemins: l.occurrences.map(x => [x]),
        ...(motifsQuantite.length ? { motifsQuantite } : {}), ...(motifsVolume.length ? { motifsVolume } : {}), ...(surface === null ? {} : avisMurs(s.flatMap(x => x ?? []))),
        grandeurs: [g("pièce", l.nombre), g("m", l.aretes), g("m²", surface), g("m³", l.volume)],
      };
    });
  }
  return lignes.length <= LIMITE_CANDIDATS ? lignes : null;
}

export function affectationsMetreClasse(lignes: readonly LigneChiffrable[], ids: readonly string[]): readonly AffectationChiffrage[] | null {
  const index = new Map(lignes.map(l => [l.id, l]));
  const demandes = new Set(ids);
  if (demandes.size !== ids.length || ids.length > LIMITE_CANDIDATS) return null;
  const ret: AffectationChiffrage[] = [];
  for (const id of ids) {
    const l = index.get(id);
    if (!l || l.origine !== "metre-classe" || !l.classement || l.grandeurs.length !== 1) return null;
    ret.push({ id, unite: l.grandeurs[0]!.unite, lot: l.classement.lot, code: l.classement.code, libellePartage: l.libelle });
  }
  // Une sélection inclut tout le poste : impossible de ne soumettre que la partie évaluée d'une catégorie.
  const choisies = new Set(ids.map(id => index.get(id)?.classement?.categorie));
  if (lignes.some(l => l.classement && choisies.has(l.classement.categorie) && !demandes.has(l.id))) return null;
  return ret;
}

type Decimal = { n: bigint; s: number };
const ZERO: Decimal = { n: 0n, s: 0 };
const DECIMAL = /^(?:0|[1-9][0-9]{0,29})(?:\.[0-9]{1,350})?$/;
const coefficient = /^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,12})?$/;
function lire(x: string): Decimal | null {
  if (!DECIMAL.test(x)) return null;
  const [a, b = ""] = x.split(".");
  return { n: BigInt(a! + b), s: b.length };
}
const somme = (a: Decimal, b: Decimal): Decimal => {
  const s = Math.max(a.s, b.s);
  return { n: a.n * 10n ** BigInt(s - a.s) + b.n * 10n ** BigInt(s - b.s), s };
};
const produit = (a: Decimal, b: Decimal): Decimal => ({ n: a.n * b.n, s: a.s + b.s });
const texte = (a: Decimal): string => {
  if (a.s === 0) return String(a.n);
  const chiffres = String(a.n).padStart(a.s + 1, "0");
  const fraction = chiffres.slice(-a.s).replace(/0+$/, "");
  return chiffres.slice(0, -a.s) + (fraction ? "." + fraction : "");
};

export function coefficientChiffrageValide(c: CoefficientChiffrage): boolean {
  return coefficient.test(c.valeur) && /^.+$/s.test(c.motif.trim()) && c.motif.length <= 240 &&
    (lire(c.valeur)?.n ?? 0n) > 0n;
}

/** Vue traduite : regroupement par le navigateur mais précision exacte dans le contrat et en base. */
export function formatMontantChiffrage(v: string, locale: string): string {
  const c = /^(\d+)(?:\.(\d+))?$/.exec(v);
  if (!c) return v;
  const format = new Intl.NumberFormat(locale);
  const separateur = format.formatToParts(1.1).find(x => x.type === "decimal")?.value ?? ".";
  return format.format(BigInt(c[1]!)) + separateur + (c[2] ?? "").padEnd(2, "0");
}
/** Trie des chemins natifs : un sous-objet et son parent ne peuvent être facturés deux fois. */
function lignesChevauchantes(lignes: readonly LigneChiffrable[]): Set<string> {
  type Trie = { suivants: Map<string, Trie>; lignes: Set<string> };
  const noeud = (): Trie => ({ suivants: new Map(), lignes: new Set() });
  const racine = noeud();
  for (const ligne of lignes) for (const chemin of ligne.chemins) {
    let courant = racine;
    for (const id of chemin) {
      let suivant = courant.suivants.get(id);
      if (suivant === undefined) { suivant = noeud(); courant.suivants.set(id, suivant); }
      courant = suivant;
    }
    courant.lignes.add(ligne.id);
  }
  const chevauchantes = new Set<string>();
  function visite(n: Trie, parents: readonly string[]) {
    const courantes = [...n.lignes];
    if (courantes.length > 1) courantes.forEach(x => chevauchantes.add(x));
    for (const c of courantes) for (const p of parents) if (p !== c) { chevauchantes.add(p); chevauchantes.add(c); }
    const actifs = courantes.length > 0 ? [...parents, ...courantes] : parents;
    for (const enfant of n.suivants.values()) visite(enfant, actifs);
  }
  visite(racine, []);
  return chevauchantes;
}

const unitesChiffrageCompatibles = (l: LigneChiffrable, g: GrandeurChiffrage, p: PrixChiffrage): boolean =>
  p.unite === g.unite || (l.origine === "metre-classe" && g.unite === "pièce" && p.unite === "u");

export function chiffrer(
  lignes: readonly LigneChiffrable[], prixImportes: readonly PrixChiffrage[], affectations: readonly AffectationChiffrage[],
  facteur: CoefficientChiffrage | null,
): EstimationChiffrage | null {
  if (facteur !== null && !coefficientChiffrageValide(facteur) || affectations.length > LIMITE_CANDIDATS) return null;
  const index = new Map(lignes.map(x => [x.id, x]));
  const prix = new Map(prixImportes.map(x => [x.code, x]));
  const choix = new Set<string>();
  const selections: { l: LigneChiffrable; a: AffectationChiffrage; g: GrandeurChiffrage }[] = [];
  for (const a of affectations) {
    const l = index.get(a.id);
    const grandeur = l?.grandeurs.find(x => x.unite === a.unite);
    if (!l || !grandeur || choix.has(a.id) || !a.lot.trim() || a.lot.length > 120) return null;
    choix.add(a.id);
    selections.push({ l, a, g: grandeur });
  }
  const chevauchements = lignesChevauchantes(selections.map(x => x.l));
  const lots = new Map<string, { montant: Decimal; evalues: number; nombre: number }>();
  let evalues = 0;
  let total = ZERO;
  const postes = selections.map(({ l, a, g: grandeur }): PosteChiffre => {
    const p = a.code === null ? undefined : prix.get(a.code);
    const q = grandeur.quantite === null ? null : lire(grandeur.quantite);
    const pu = p ? lire(p.prixUnitaire) : null;
    const motif = chevauchements.has(l.id) ? "chevauchement" : !q ? "quantite" : !p || !pu ? "prix" : !unitesChiffrageCompatibles(l, grandeur, p) ? "unite" : null;
    const montant = motif === null && q && pu ? produit(q, pu) : null;
    const lot = lots.get(a.lot) ?? { montant: ZERO, evalues: 0, nombre: 0 };
    lot.nombre++;
    if (montant) {
      lot.montant = somme(lot.montant, montant);
      total = somme(total, montant);
      lot.evalues++;
      evalues++;
    }
    lots.set(a.lot, lot);
    const motifs = l.origine !== "metres" || grandeur.unite === "m²" ? l.motifsQuantite : grandeur.unite === "m³" ? l.motifsVolume : undefined;
    return { genre: l.origine, libelle: a.libellePartage ?? "", lot: a.lot, unite: grandeur.unite, quantite: grandeur.quantite,
      code: a.code, prixUnitaire: p?.prixUnitaire ?? null, sourcePrix: p?.source ?? null, montant: montant ? texte(montant) : null, motif,
      ...(motif === "quantite" && motifs?.length ? { motifsQuantite: motifs } : {}),
      ...(grandeur.unite === "m²" && grandeur.quantite !== null ? { ...(l.mursRecouverts ? { mursRecouverts: l.mursRecouverts } : {}), ...(l.mursCoins ? { mursCoins: l.mursCoins } : {}), ...(l.mursSansTrace ? { mursSansTrace: l.mursSansTrace } : {}) } : {}) };
  });
  return {
    postes, coefficient: facteur, sousTotal: evalues ? texte(total) : null, total: evalues ? texte(facteur ? produit(total, lire(facteur.valeur)!) : total) : null,
    evalues, nombre: selections.length,
    lots: [...lots].map(([lot, d]) => ({ lot, montant: d.evalues ? texte(d.montant) : null, evalues: d.evalues, nombre: d.nombre })),
  };
}
