/**
 * A14.3 · protocole 1.15 : appel d'un schéma paramétrique enregistré (F18.6) par un paquet métier, contrat CG-9 de
 * CG v1.0 (`docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md`). Module pur : la Planche y prépare l'appel (surcharge
 * contrôlée, instantané isolé, code compilé), exécute le code dans son Worker de script, puis y pose le résultat.
 *
 * Surcharge des paramètres : pour l'appel seulement. Seuls les paramètres du projet lus par le schéma (nœud « lecture »
 * ou appel natif `parametre` d'un texte fixe) peuvent être surchargés, par un nombre fini en mètres, l'unité des
 * paramètres de projet (D5). Ni les réglages du projet ni le schéma enregistré ne sont écrits.
 */
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import type { ParametreProjet } from "./annotations.js";
import { poserSchemaParametrique, preparerSchemaParametrique } from "./schema-parametrique-planche.js";
import type { ControleSchema, SchemaParametrique } from "./schema-parametrique.js";

/** Entrées d'une surcharge : borne le travail d'un appel, pas un seuil métier. */
export const MAX_SURCHARGES_SCHEMA = 32;

/** Motifs d'un refus (CG-7) : ceux de F18.6, et `parametre` pour une surcharge refusée. */
export type MotifRefusSchema = "forme" | "reference" | "cycle" | "type" | "limite" | "unite" | "panne" | "delai" | "arrete" | "execution" | "perime" | "pose" | "parametre";

export interface SchemaListe {
  readonly id: string;
  readonly nom: string;
  readonly version: 1 | 2;
  /** Groupe posé par le dernier lancement, ou `null`. */
  readonly groupe: Id | null;
  /** Noms des paramètres du projet que le schéma lit, triés. */
  readonly parametres: readonly string[];
  /** Contrôles déclarés (version 2) avec la valeur enregistrée du nœud. */
  readonly controles: Readonly<Record<string, ControleSchema & { readonly valeur: number }>>;
}

/** Noms des paramètres du projet qu'un schéma lit : nœuds « lecture », et appels `parametre` sur un texte fixe. */
export function parametresLusSchema(s: SchemaParametrique): readonly string[] {
  const noeuds = new Map(s.noeuds.map((n) => [n.id, n]));
  const noms = new Set<string>();
  for (const n of s.noeuds) {
    if (n.type === "lecture") noms.add(n.parametre);
    if (n.type === "appel" && n.fonction === "parametre") {
      const t = noeuds.get(n.entrees[0] ?? "");
      if (t?.type === "texte") noms.add(t.valeur.trim());
    }
  }
  return [...noms].sort();
}

/** `schemas.lister` : schémas enregistrés dans la Planche, en lecture seule. */
export function listerSchemasExtension(m: Modele): readonly SchemaListe[] {
  return Object.values(m.annotations?.schemasParametriques ?? {}).map(({ schema: s, groupe }) => {
    const controles: Record<string, ControleSchema & { valeur: number }> = {};
    for (const [id, c] of Object.entries(s.controles ?? {})) {
      const n = s.noeuds.find((x) => x.id === id);
      if (n?.type === "parametre") controles[id] = { min: c.min, max: c.max, unite: c.unite, valeur: n.valeur };
    }
    return { id: s.id, nom: s.nom, version: s.version, groupe: groupe ?? null, parametres: parametresLusSchema(s), controles };
  });
}

const estObjet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const cle = (nom: string) => nom.trim().toLowerCase();

/**
 * Relit une surcharge `{ nom: valeur }` : chaque nom désigne un paramètre du projet (sans égard à la casse, comme
 * `planche.parametre`) lu par ce schéma ; la valeur est un nombre fini, en mètres. `null` : surcharge refusée.
 */
export function lireSurchargeParametres(m: Modele, s: SchemaParametrique, brut: unknown): ReadonlyMap<Id, number> | null {
  if (brut === undefined || brut === null) return new Map();
  if (!estObjet(brut)) return null;
  const entrees = Object.entries(brut);
  if (entrees.length > MAX_SURCHARGES_SCHEMA) return null;
  const lus = new Set(parametresLusSchema(s).map(cle));
  const projet = Object.values(m.annotations?.reglages?.parametres ?? {});
  const r = new Map<Id, number>();
  for (const [nom, valeur] of entrees) {
    if (typeof valeur !== "number" || !Number.isFinite(valeur) || !lus.has(cle(nom))) return null;
    const p = projet.find((x) => cle(x.nom) === cle(nom));
    if (!p || r.has(p.id)) return null;
    r.set(p.id, valeur);
  }
  return r;
}

/** Copie du modèle dont les paramètres du projet portent la surcharge (instantané de l'appel ; jamais appliqué). */
function surcharger(m: Modele, surcharge: ReadonlyMap<Id, number>): Modele {
  if (surcharge.size === 0) return m;
  const reglages = m.annotations!.reglages!;
  const parametres: Record<Id, ParametreProjet> = { ...reglages.parametres };
  for (const [id, valeur] of surcharge) parametres[id] = { ...parametres[id]!, valeur };
  return modifierAnnotations(m, (a) => {
    a.reglages = { ...reglages, parametres };
  }).modele;
}

export interface PreparationSchemaExtension {
  readonly schema: SchemaParametrique;
  readonly code: string;
  /** Modèle vide où le code dessine (réglages de l'instantané, surcharge comprise). */
  readonly scratch: Modele;
  /** Ce que le code lit (version 2) : l'instantané surchargé. */
  readonly lecture: Modele;
  /** Modèle de l'appel, sans surcharge : la pose s'y fait, et il ne doit pas avoir changé d'ici là. */
  readonly instantane: Modele;
  /** Valeurs des paramètres lus pendant l'appel, surcharge comprise (données de reproduction). */
  readonly parametres: Readonly<Record<string, number>>;
}

export type IssuePreparationSchema =
  | { readonly ok: true; readonly preparation: PreparationSchemaExtension }
  | { readonly ok: false; readonly erreur: "objet_introuvable"; readonly detail: string }
  | { readonly ok: false; readonly erreur: "schema_refuse"; readonly detail: MotifRefusSchema };

/** Prépare l'appel d'un schéma enregistré : rien n'est exécuté ni écrit ici. */
export function preparerSchemaExtension(m: Modele, id: unknown, surchargeBrute: unknown): IssuePreparationSchema {
  const enregistre = typeof id === "string" && Object.hasOwn(m.annotations?.schemasParametriques ?? {}, id) ? m.annotations!.schemasParametriques![id] : undefined;
  if (!enregistre) return { ok: false, erreur: "objet_introuvable", detail: typeof id === "string" ? id.slice(0, 60) : "" };
  const surcharge = lireSurchargeParametres(m, enregistre.schema, surchargeBrute);
  if (!surcharge) return { ok: false, erreur: "schema_refuse", detail: "parametre" };
  const lecture = surcharger(m, surcharge);
  const p = preparerSchemaParametrique(lecture, enregistre.schema);
  if (!p.ok) return { ok: false, erreur: "schema_refuse", detail: p.raison };
  const lus = new Set(parametresLusSchema(p.schema).map(cle));
  const parametres: Record<string, number> = {};
  for (const x of Object.values(lecture.annotations?.reglages?.parametres ?? {})) if (lus.has(cle(x.nom))) parametres[x.nom] = x.valeur;
  return { ok: true, preparation: { schema: p.schema, code: p.code, scratch: p.scratch, lecture, instantane: m, parametres } };
}

export type IssuePoseSchema =
  | { readonly ok: true; readonly modele: Modele; readonly groupe: Id; readonly rapport: { readonly crees: readonly Id[]; readonly supprimes: readonly Id[]; readonly modifies: readonly Id[] } }
  | { readonly ok: false; readonly motif: "pose" };

/** Pose le dessin généré sur l'instantané (F18.6 : le groupe du schéma est créé ou remplacé). */
export function poserSchemaExtension(p: PreparationSchemaExtension, genere: Modele): IssuePoseSchema {
  const modele = poserSchemaParametrique(p.instantane, p.schema, genere);
  const groupe = modele?.annotations?.schemasParametriques?.[p.schema.id]?.groupe;
  if (!modele || !groupe) return { ok: false, motif: "pose" };
  const existait = Object.hasOwn(p.instantane.racine.occurrences, groupe);
  return { ok: true, modele, groupe, rapport: { crees: existait ? [] : [groupe], supprimes: [], modifies: existait ? [groupe] : [] } };
}
