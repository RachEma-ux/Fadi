import type { IntentionComparaison, RevisionEtude } from "@parcours/domain-model";

type Critere = IntentionComparaison["criteres"][number];
type Repere = NonNullable<Critere["repere"]>;
type Profil = IntentionComparaison["profils"][number];

/** Un critère tel qu'il est saisi : du texte, vide tant que rien n'est déclaré. */
export interface LigneCritere {
  id: string;
  /** Définition publiée d'un critère repris. Un critère saisi n'en a pas. */
  definition?: RevisionEtude;
  intitule: string;
  poids: readonly [string, string];
  sens: "" | Repere["sens"];
  unite: string;
  bas: string;
  haut: string;
  /** Retiré à l'enregistrement, et rattrapable jusque-là. */
  retire: boolean;
}

export interface SaisieCriteres {
  /** Intention scellée par la révision lue. Sans modification, elle est réécrite telle quelle. */
  base: IntentionComparaison | null;
  lignes: readonly LigneCritere[];
}

export type ChampCritere = "intitule" | "poids1" | "poids2" | "sens" | "unite" | "bas" | "haut";
export type MotifSaisie = "intitule" | "poids" | "repereIncomplet" | "nombre" | "ordre";
export type ErreursCritere = Partial<Record<ChampCritere, MotifSaisie>>;

export const INTITULE_MAX = 150;

function pointsDe(profil: Profil | undefined, critereId: string): string {
  const poids = profil?.poids.find(p => p.critereId === critereId);
  return poids === undefined ? "" : String(poids.points);
}

export function ouvrirSaisie(base: IntentionComparaison | null, separateur = ","): SaisieCriteres {
  const texte = (n: number) => String(n).replace(".", separateur);
  const criteres: readonly Critere[] = base?.criteres ?? [];
  return {
    base,
    lignes: criteres.map(critere => ({
      id: critere.id,
      ...(critere.definition === undefined ? {} : { definition: critere.definition }),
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

export function ligneVide(id: string): LigneCritere {
  return { id, intitule: "", poids: ["", ""], sens: "", unite: "", bas: "", haut: "", retire: false };
}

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
  if (!ligne.intitule.trim() && !ligne.definition) erreurs.intitule = "intitule";
  if (ligne.poids[0].trim() && lirePoids(ligne.poids[0]) === undefined) erreurs.poids1 = "poids";
  if (ligne.poids[1].trim() && lirePoids(ligne.poids[1]) === undefined) erreurs.poids2 = "poids";

  const champs = ["sens", "unite", "bas", "haut"] as const;
  const vides = champs.filter(champ => !ligne[champ].trim());
  if (vides.length === champs.length) return erreurs;
  for (const champ of vides) erreurs[champ] = "repereIncomplet";
  const bas = lireNombre(ligne.bas);
  const haut = lireNombre(ligne.haut);
  if (ligne.bas.trim() && bas === undefined) erreurs.bas = "nombre";
  if (ligne.haut.trim() && haut === undefined) erreurs.haut = "nombre";
  if (bas !== undefined && haut !== undefined && haut <= bas) erreurs.haut = "ordre";
  return erreurs;
}

export function saisieValide(saisie: SaisieCriteres): boolean {
  return saisie.lignes.every(ligne => Object.keys(controlerLigne(ligne)).length === 0);
}

/** Total des poids saisis d'un jeu. Les poids absents sont comptés à part, jamais lus comme zéro. */
export function totalPoids(lignes: readonly LigneCritere[], jeu: 0 | 1): { total: number | null; nonSaisis: number } {
  const poids = lignes.filter(ligne => !ligne.retire).map(ligne => lirePoids(ligne.poids[jeu]));
  const saisis = poids.filter(p => p !== undefined);
  return {
    total: saisis.length ? saisis.reduce((somme, p) => somme + p, 0) : null,
    nonSaisis: poids.length - saisis.length,
  };
}

function repereDe(ligne: LigneCritere): Repere | undefined {
  const bas = lireNombre(ligne.bas);
  const haut = lireNombre(ligne.haut);
  if (!ligne.sens || !ligne.unite.trim() || bas === undefined || haut === undefined) return undefined;
  return { bas, haut, unite: ligne.unite.trim(), sens: ligne.sens };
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
    ligne.id, ligne.intitule.trim(), ligne.poids.map(p => lirePoids(p) ?? p.trim()), ligne.sens, ligne.unite.trim(),
    lireNombre(ligne.bas) ?? ligne.bas.trim(), lireNombre(ligne.haut) ?? ligne.haut.trim(), ligne.retire,
  ]));
  return normaliser(saisie.lignes) !== normaliser(ouvrirSaisie(saisie.base).lignes);
}

/**
 * Intention à enregistrer pour une saisie valide. Une saisie revenue à son départ rend l'intention d'origine, format
 * compris ; une saisie modifiée s'écrit en /2. Variantes et contraintes déclarées sont reprises sans changement.
 */
export function intentionDeSaisie(saisie: SaisieCriteres): IntentionComparaison | null {
  if (!saisieModifiee(saisie)) return saisie.base;
  const lignes = saisie.lignes.filter(ligne => !ligne.retire);
  const variantes = saisie.base?.variantes ?? [];
  const contraintes = saisie.base?.contraintes ?? [];
  if (!lignes.length && !variantes.length && !contraintes.length) return null;
  return {
    format: "studio.comparison-intent/2",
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
    contraintes,
    profils: profilsDe(lignes, saisie.base),
  };
}
