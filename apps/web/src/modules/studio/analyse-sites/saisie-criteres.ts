import {
  CONTRAINTES_MAX, coucheDuCritere, CRITERES_MAX, definitionDeCritere, nomMethodeRatio, nomMethodeSeuil, revisionDeMesure, REVISION_VARIANTE_CONSERVEE,
  type IntentionComparaison, type RevisionEtude, type RevisionMesureVariante,
} from "@parcours/domain-model";
import { contrainteDeClause, controlerClause, ouvrirClause, pourVariantes, type LigneClause } from "./saisie-clause";

type Critere = IntentionComparaison["criteres"][number];
type Repere = NonNullable<Critere["repere"]>;
type Contrainte = IntentionComparaison["contraintes"][number];
type Profil = IntentionComparaison["profils"][number];
export type VarianteChoisie = IntentionComparaison["variantes"][number];

/** Seule méthode de mesure que l'écran sait relier à un critère ; le serveur dit si elle est admise. */
export const METHODE_PART_COUVERTE = nomMethodeRatio("1");
/** Contrôle d'une contrainte dure par un seuil sur cette mesure, admis à part. */
export const CONTROLE_SEUIL = nomMethodeSeuil("1");
export const VARIANTES_MAX = 3;

/** Un critère tel qu'il est saisi : du texte, vide tant que rien n'est déclaré. */
export interface LigneCritere {
  id: string;
  /** Définition publiée d'un critère repris, ou mesure choisie ici. */
  definition?: RevisionEtude;
  /** Mesure demandée. Sans couche encore choisie, la définition manque. */
  mesure: boolean;
  intitule: string;
  poids: readonly [string, string];
  sens: "" | Repere["sens"];
  unite: string;
  bas: string;
  haut: string;
  /** Retiré à l'enregistrement, et rattrapable jusque-là. */
  retire: boolean;
}

/** Une contrainte dure telle qu'elle est saisie : un seuil sur la part d'une variante couverte par une couche, ou une clause. */
export interface LigneContrainte {
  id: string;
  definition?: RevisionEtude;
  condition: "" | "<=" | ">=";
  seuil: string;
  /** Présente pour une clause de règlement ; la condition et le seuil restent alors vides. */
  clause?: LigneClause;
  /** Contrainte d'une autre nature, reprise telle quelle : elle peut seulement être retirée. */
  autre?: Contrainte;
  retire: boolean;
}

export interface SaisieCriteres {
  /** Intention scellée par la révision lue. Sans modification, elle est réécrite telle quelle. */
  base: IntentionComparaison | null;
  lignes: readonly LigneCritere[];
  /** Variantes choisies, dans l'ordre A, B, C. `null` : une ligne ajoutée, sans zone. */
  variantes: readonly (VarianteChoisie | null)[];
  contraintes: readonly LigneContrainte[];
}

export type ChampCritere = "intitule" | "couche" | "poids1" | "poids2" | "sens" | "unite" | "bas" | "haut";
export type MotifSaisie = "intitule" | "couche" | "poids" | "repereIncomplet" | "nombre" | "ordre";
export type ChampContrainte = "couche" | "condition" | "seuil" | "date" | "clause" | "motif";
export type ErreursContrainte = Partial<Record<ChampContrainte, true>>;
export type ErreursCritere = Partial<Record<ChampCritere, MotifSaisie>>;

export const INTITULE_MAX = 150;

function pointsDe(profil: Profil | undefined, critereId: string): string {
  const poids = profil?.poids.find(p => p.critereId === critereId);
  return poids === undefined ? "" : String(poids.points);
}

function ouvrirContrainte(contrainte: Contrainte, texte: (n: number) => string): LigneContrainte {
  const { id, definition, controle } = contrainte;
  const vide = { id, definition, condition: "", seuil: "", retire: false } as const;
  if (controle.type === "clause") return { ...vide, clause: ouvrirClause(controle) };
  if (controle.type !== "seuil" || controle.unite !== "%" || !coucheDuCritere(definition)) return { ...vide, autre: contrainte };
  const { comparateur, seuil } = controle;
  return comparateur === "<=" || comparateur === ">="
    ? { ...vide, condition: comparateur, seuil: texte(seuil) } : { ...vide, autre: contrainte };
}

export function ouvrirSaisie(base: IntentionComparaison | null, separateur = ","): SaisieCriteres {
  const texte = (n: number) => String(n).replace(".", separateur);
  const criteres: readonly Critere[] = base?.criteres ?? [];
  return {
    base,
    variantes: base?.variantes ?? [],
    contraintes: (base?.contraintes ?? []).map(contrainte => ouvrirContrainte(contrainte, texte)),
    lignes: criteres.map(critere => ({
      id: critere.id,
      ...(critere.definition === undefined ? {} : { definition: critere.definition }),
      mesure: critere.definition !== undefined && coucheDuCritere(critere.definition) !== null,
      intitule: "intitule" in critere ? critere.intitule ?? "" : "",
      poids: [pointsDe(base?.profils[0], critere.id), pointsDe(base?.profils[1], critere.id)],
      sens: critere.repere?.sens ?? "",
      unite: critere.repere?.unite ?? "",
      bas: critere.repere ? texte(critere.repere.bas) : "",
      haut: critere.repere ? texte(critere.repere.haut) : "",
      retire: false,
    })),
  };
}

const definitionsMesurees = ({ lignes, contraintes }: SaisieCriteres) =>
  [...lignes, ...contraintes].flatMap(({ definition, retire }) => definition && !retire && coucheDuCritere(definition) ? [definition] : []);

/** Révision de la mesure employée par la saisie : tous les critères d'une comparaison mesurent de la même façon. */
export const revisionDesMesures = (saisie: SaisieCriteres): RevisionMesureVariante =>
  definitionsMesurees(saisie).some(definition => revisionDeMesure(definition) === REVISION_VARIANTE_CONSERVEE)
    ? REVISION_VARIANTE_CONSERVEE : "1";

/** Révision que la saisie devrait employer pour mesurer une variante gardée à une révision passée, ou `null` si rien ne la mesure. */
export function mesurerConservees(saisie: SaisieCriteres, methodes: readonly string[]): SaisieCriteres | null {
  const revision = REVISION_VARIANTE_CONSERVEE;
  const seuils = saisie.contraintes.some(({ definition, retire }) => definition && !retire && coucheDuCritere(definition));
  if (!definitionsMesurees(saisie).length || !methodes.includes(nomMethodeRatio(revision))
    || (seuils && !methodes.includes(nomMethodeSeuil(revision)))) return null;
  const passer = <T extends { definition?: RevisionEtude; retire: boolean }>(ligne: T): T => {
    const couche = ligne.definition && coucheDuCritere(ligne.definition);
    return couche ? { ...ligne, definition: definitionDeCritere(couche, revision) } : ligne;
  };
  return { ...saisie, lignes: saisie.lignes.map(passer), contraintes: saisie.contraintes.map(passer) };
}

export function ligneVide(id: string): LigneCritere {
  return { id, mesure: false, intitule: "", poids: ["", ""], sens: "", unite: "", bas: "", haut: "", retire: false };
}

export const contrainteVide = (id: string): LigneContrainte => ({ id, condition: "", seuil: "", retire: false });

/** Nombre écrit avec une virgule ou un point. Un champ vide n'est pas zéro. */
export function lireNombre(texte: string): number | undefined {
  const saisi = texte.trim();
  if (!/^[+-]?\d+(?:[.,]\d+)?(?:e[+-]?\d+)?$/i.test(saisi)) return undefined;
  const nombre = Number(saisi.replace(",", "."));
  return Number.isFinite(nombre) ? nombre : undefined;
}

export function lirePoids(texte: string): number | undefined {
  const saisi = texte.trim();
  return /^\d{1,3}$/.test(saisi) && Number(saisi) <= 100 ? Number(saisi) : undefined;
}

export function controlerLigne(ligne: LigneCritere): ErreursCritere {
  if (ligne.retire) return {};
  const erreurs: ErreursCritere = {};
  // Une mesure ne nomme pas le critère ; une définition publiée, si.
  if (!ligne.intitule.trim() && (ligne.mesure || !ligne.definition)) erreurs.intitule = "intitule";
  if (ligne.mesure && !ligne.definition) erreurs.couche = "couche";
  if (ligne.poids[0].trim() && lirePoids(ligne.poids[0]) === undefined) erreurs.poids1 = "poids";
  if (ligne.poids[1].trim() && lirePoids(ligne.poids[1]) === undefined) erreurs.poids2 = "poids";

  const champs = ["sens", "unite", "bas", "haut"] as const;
  const saisissables = champs.filter(champ => champ !== "unite" || !ligne.mesure);
  const vides = saisissables.filter(champ => !ligne[champ].trim());
  if (vides.length === saisissables.length) return erreurs;
  for (const champ of vides) erreurs[champ] = "repereIncomplet";
  const bas = lireNombre(ligne.bas);
  const haut = lireNombre(ligne.haut);
  if (ligne.bas.trim() && bas === undefined) erreurs.bas = "nombre";
  if (ligne.haut.trim() && haut === undefined) erreurs.haut = "nombre";
  if (bas !== undefined && haut !== undefined && haut <= bas) erreurs.haut = "ordre";
  return erreurs;
}

/** Un seuil est une part : un nombre de 0 à 100, jamais proposé. */
function lireSeuil(texte: string): number | undefined {
  const seuil = lireNombre(texte);
  return seuil !== undefined && seuil >= 0 && seuil <= 100 ? seuil : undefined;
}

export function controlerContrainte(ligne: LigneContrainte): ErreursContrainte {
  if (ligne.retire || ligne.autre) return {};
  if (ligne.clause) return controlerClause(ligne.clause, ligne.definition);
  return {
    ...(ligne.definition ? {} : { couche: true }),
    ...(ligne.condition ? {} : { condition: true }),
    ...(lireSeuil(ligne.seuil) === undefined ? { seuil: true } : {}),
  };
}

/** Un seuil au bord de l'échelle ne se tranche que par la distance entre la variante et la couche. */
export function seuilExtreme({ condition, seuil }: LigneContrainte): boolean {
  const lu = lireSeuil(seuil);
  return (condition === "<=" && lu === 0) || (condition === ">=" && lu === 100);
}

/** Contrainte à enregistrer, ou `null` tant que la ligne est incomplète. */
export function contrainteDe({ id, definition, condition, seuil, autre, clause }: LigneContrainte): Contrainte | null {
  if (autre) return autre;
  if (clause) return contrainteDeClause(id, definition, clause);
  const lu = lireSeuil(seuil);
  return definition && condition && lu !== undefined
    ? { id, definition, controle: { type: "seuil", comparateur: condition, seuil: lu, unite: "%" } } : null;
}

/** Place restante sous le maximum enregistrable ; négative pour une étude plus ancienne qui en a davantage. */
export const placeRestante = (lignes: readonly { retire: boolean }[], maximum: number): number =>
  maximum - lignes.filter(ligne => !ligne.retire).length;

export const criteresValides = (saisie: SaisieCriteres): boolean => placeRestante(saisie.lignes, CRITERES_MAX) >= 0 &&
  saisie.lignes.every(ligne => Object.keys(controlerLigne(ligne)).length === 0);
export const contraintesValides = (saisie: SaisieCriteres): boolean => placeRestante(saisie.contraintes, CONTRAINTES_MAX) >= 0 &&
  saisie.contraintes.every(ligne => Object.keys(controlerContrainte(ligne)).length === 0);
export const saisieValide = (saisie: SaisieCriteres): boolean => criteresValides(saisie) && contraintesValides(saisie);

/** Total des poids saisis d'un jeu. Les poids absents sont comptés à part, jamais lus comme zéro. */
export function totalPoids(lignes: readonly LigneCritere[], jeu: 0 | 1): { total: number | null; nonSaisis: number } {
  const poids = lignes.filter(ligne => !ligne.retire).map(ligne => lirePoids(ligne.poids[jeu]));
  const saisis = poids.filter(p => p !== undefined);
  return {
    total: saisis.length ? saisis.reduce((somme, p) => somme + p, 0) : null,
    nonSaisis: poids.length - saisis.length,
  };
}

/** Une mesure impose son unité : elle ne se saisit pas. */
export const uniteDe = (ligne: LigneCritere): string => ligne.mesure ? "%" : ligne.unite.trim();

function repereDe(ligne: LigneCritere): Repere | undefined {
  const bas = lireNombre(ligne.bas);
  const haut = lireNombre(ligne.haut);
  const unite = uniteDe(ligne);
  if (!ligne.sens || !unite || bas === undefined || haut === undefined) return undefined;
  return { bas, haut, unite, sens: ligne.sens };
}

function profilsDe(lignes: readonly LigneCritere[], base: IntentionComparaison | null): Profil[] {
  const jeux = ([0, 1] as const).map(jeu => lignes.flatMap(ligne => {
    const points = lirePoids(ligne.poids[jeu]);
    return points === undefined ? [] : [{ critereId: ligne.id, points }];
  }));
  // Un second jeu seul garde sa place : le premier reste déclaré vide.
  const nombre = jeux[1]!.length ? 2 : jeux[0]!.length ? 1 : 0;
  const premier = base?.profils[0]?.id ?? "jeu-1";
  const second = base?.profils[1]?.id ?? (premier === "jeu-2" ? "jeu-2-bis" : "jeu-2");
  return [premier, second].slice(0, nombre).map((id, jeu) => ({ id, poids: jeux[jeu]! }));
}

export function saisieModifiee(saisie: SaisieCriteres): boolean {
  const normaliser = (lignes: readonly LigneCritere[]) => JSON.stringify(lignes.map(ligne => [
    ligne.id, ligne.intitule.trim(), ligne.poids.map(p => lirePoids(p) ?? p.trim()), ligne.sens, uniteDe(ligne),
    lireNombre(ligne.bas) ?? ligne.bas.trim(), lireNombre(ligne.haut) ?? ligne.haut.trim(), ligne.retire,
    ligne.mesure, ligne.definition?.id, ligne.definition?.revision,
  ]));
  const reference = ({ scenario, definition }: VarianteChoisie) => [scenario.id, scenario.revision, definition.id, definition.revision];
  const variantes = (liste: readonly (VarianteChoisie | null)[]) => JSON.stringify(liste.map(v => v && reference(v)));
  const contraintes = (lignes: readonly LigneContrainte[]) => JSON.stringify(lignes.map(ligne => [
    ligne.id, ligne.definition?.id, ligne.definition?.revision, ligne.condition,
    lireSeuil(ligne.seuil) ?? ligne.seuil.trim(), ligne.retire, ligne.clause ?? null,
  ]));
  const ouverte = ouvrirSaisie(saisie.base);
  return normaliser(saisie.lignes) !== normaliser(ouverte.lignes)
    || contraintes(saisie.contraintes) !== contraintes(ouverte.contraintes)
    || variantes(saisie.variantes) !== variantes(saisie.base?.variantes ?? []);
}

/**
 * Intention à enregistrer pour une saisie valide. Une saisie revenue à son départ rend l'intention d'origine, format
 * compris ; une saisie modifiée s'écrit en /2, ou en /3 si elle porte une clause de règlement. Une contrainte d'une autre nature est reprise sans changement.
 */
export function intentionDeSaisie(saisie: SaisieCriteres): IntentionComparaison | null {
  if (!saisieModifiee(saisie)) return saisie.base;
  const lignes = saisie.lignes.filter(ligne => !ligne.retire);
  const variantes = saisie.variantes.filter(variante => variante !== null);
  const contraintes = saisie.contraintes.filter(ligne => !ligne.retire).map(contrainteDe).filter(c => c !== null)
    .map(contrainte => pourVariantes(contrainte, variantes));
  if (!lignes.length && !variantes.length && !contraintes.length) return null;
  const commun = {
    variantes,
    criteres: lignes.map(ligne => {
      const intitule = ligne.intitule.trim();
      const repere = repereDe(ligne);
      return {
        id: ligne.id,
        ...(intitule ? { intitule } : {}),
        ...(ligne.definition ? { definition: ligne.definition } : {}),
        ...(repere ? { repere } : {}),
      };
    }),
    profils: profilsDe(lignes, saisie.base),
  };
  const sansClause = contraintes.flatMap(({ controle, ...reste }) => controle.type === "clause" ? [] : [{ ...reste, controle }]);
  return sansClause.length === contraintes.length
    ? { format: "studio.comparison-intent/2", ...commun, contraintes: sansClause }
    : { format: "studio.comparison-intent/3", ...commun, contraintes };
}
