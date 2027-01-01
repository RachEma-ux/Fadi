import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9_.-]{1,64}$/);
const libelle = z.string().trim().min(1).max(240).refine(v =>
  !/https?:|\/\/|(?:key|token|secret|password|passwd|authorization|api[-_ ]?key|access[-_ ]?token)\s*[:=]/i.test(v));
// Une ancienne ligne non canonique ne doit jamais emprunter le code d’une autre.
export const schemaCodeRepere = z.string().refine(v => v === v.trim()).pipe(libelle);
const ancre = z.tuple([z.number().min(-180).max(180),z.number().gt(-85).lt(85)]);
export const schemaPreuveRepere = z.union([
  z.strictObject({ statut:z.literal("illustratif"), source:libelle }),
  z.strictObject({
    statut:z.enum(["estime","mesure","calcule"]), indicateurId:id, code:schemaCodeRepere,
    methode:libelle, versionMethode:id, titre:libelle, unite:libelle, valeur:z.number(),
    source:libelle, position:ancre,
  }),
]);
export type PreuveRepere = z.infer<typeof schemaPreuveRepere>;
export const schemaReperePlan = z.strictObject({
  format:z.literal("repere/1"), crs:z.literal("OGC:CRS84"), versionId:id,
  couleur:z.string().regex(/^#[0-9a-f]{6}$/i), trait:z.enum(["continu","tirets"]),
  epaisseur:z.int().min(1).max(6), taille:z.int().min(12).max(32), angle:z.int().min(0).max(359),
  preuve:schemaPreuveRepere.nullable(),
});
export const schemaAnnotationPlan = z.strictObject({
  id, coucheId:id, texte:libelle, position:ancre, repere:schemaReperePlan,
}).refine(a=>{
  const p=a.repere.preuve;
  return !p || p.statut==="illustratif" ||
    (p.position[0]===a.position[0] && p.position[1]===a.position[1] && a.texte===p.titre);
});
export type AnnotationPlan = z.infer<typeof schemaAnnotationPlan>;
export const statutsReperes = {
  illustratif:"Illustratif", estime:"Estimé", mesure:"Mesuré", calcule:"Calculé",
} as const;

/** Statut d'une valeur, déclaré par la fiche de source avec la version de sa méthode. */
export interface DeclarationStatut {
  readonly statut: "mesure" | "estime" | "calcule"; readonly versionMethode: string;
  /** Rôle, dans l'inventaire `archives` de la fiche, de la pièce justificative. Retirée de l'archive, elle emporte la preuve. */
  readonly piece?: string | undefined;
}
const schemaDeclarationStatut = z.strictObject({ statut:z.enum(["mesure","estime","calcule"]), versionMethode:id, piece:id.optional() });

/** Déclaration relue d'une version enregistrée ; illisible, elle ne vaut rien. */
export function lireDeclarationEnregistree(valeur: unknown): DeclarationStatut | null {
  const lu = schemaDeclarationStatut.safeParse(valeur);
  return lu.success ? lu.data : null;
}

/**
 * Lit la déclaration d'un indicateur. Absente : aucun statut, jamais déduit du titre ni de l'unité.
 * « calculé » vaut pour un indicateur calculé par la préparation, et pour lui seul.
 */
export function lireDeclarationStatut(valeur: unknown, calcule: boolean):
  { readonly ok: true; readonly declaration: DeclarationStatut | null } | { readonly ok: false; readonly motif: string } {
  if (valeur === undefined || valeur === null) return { ok:true, declaration:null };
  const lu = schemaDeclarationStatut.safeParse(valeur);
  if (!lu.success) return { ok:false, motif:"statut mesure, estime ou calcule et version de méthode attendus, avec au plus le rôle de la pièce justificative" };
  if ((lu.data.statut === "calcule") !== calcule) return { ok:false,
    motif: calcule ? "un indicateur calculé ne se déclare que calcule" : "calcule est réservé à un indicateur calculé par la préparation" };
  return { ok:true, declaration:lu.data };
}

// Ni les pixels du symbole, ni sa position ne produisent de valeur physique.
export function deplacerRepere(a:AnnotationPlan, position:[number,number]):AnnotationPlan {
  if (a.position[0]===position[0] && a.position[1]===position[1]) return a;
  return {...a,position,repere:{...a.repere,preuve:null}};
}
