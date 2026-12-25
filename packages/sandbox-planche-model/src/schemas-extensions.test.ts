/**
 * A14.3 · protocole 1.15 : appel d'un schéma enregistré par un paquet métier (CG v1.0, CG-9 ; preuves du §12).
 * Le Worker de script est remplacé par `executerScript`, le même code dans le même fil.
 */
import { describe, expect, it } from "vitest";
import { REGLAGES_DEFAUT } from "./annotations.js";
import { modeleVide, modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { executerScript } from "./scripts.js";
import { enregistrerSchemaParametrique } from "./schema-parametrique-planche.js";
import { exemplePoteaux } from "./__fixtures__/schema-parametrique.js";
import { creerServicesExtension, type AccesPlanche } from "./services-extensions.js";
import { listerSchemasExtension, lireSurchargeParametres, MAX_SURCHARGES_SCHEMA, parametresLusSchema, preparerSchemaExtension, type MotifRefusSchema } from "./schemas-extensions.js";
import { DEMANDES_EXTENSION, ERREURS_PROTOCOLE, VERSION_PROTOCOLE } from "./protocole-extensions.js";
import type { SchemaParametrique } from "./schema-parametrique.js";

// Paramètres de projet de recette (valeurs de test, pas des données de projet).
const planche = (): Modele => modifierAnnotations(modeleVide(), (a) => {
  a.reglages = { ...REGLAGES_DEFAUT, parametres: { p1: { id: "p1", nom: "Hauteur", valeur: 3 }, p2: { id: "p2", nom: "Largeur", valeur: 1 } } };
}).modele;
// Version 2 : un appel natif `parametre` sur un texte fixe, et un contrôle déclaré.
const murets: SchemaParametrique = {
  id: "murets", nom: "Murets (recette)", version: 2, controles: { nb: { min: 1, max: 8, unite: "sans" } },
  noeuds: [
    { id: "zero", type: "parametre", valeur: 0 }, { id: "nb", type: "parametre", valeur: 3 }, { id: "pas", type: "parametre", valeur: 2 },
    { id: "ep", type: "parametre", valeur: 0.2 }, { id: "nom", type: "texte", valeur: "Largeur" },
    { id: "l", type: "appel", fonction: "parametre", entrees: ["nom"] },
    { id: "x", type: "serie", nombre: "nb", debut: "zero", pas: "pas" },
    { id: "forme", type: "geometrie", forme: "boite", origine: ["x", "zero", "zero"], mesure: ["ep", "l", "ep"] },
  ],
};
const avecSchemas = (): Modele => enregistrerSchemaParametrique(enregistrerSchemaParametrique(planche(), exemplePoteaux)!, murets)!;

const positions = (m: Modele) => Object.values(m.definitions).flatMap((d) => Object.values(d.contenu.sommets).map((s) => [s.position.x, s.position.y, s.position.z]));

/** Planche minimale : un modèle, un pas d'annulation par application. */
function plancheEssai(depart: Modele, o: { dans?: Id } = {}) {
  let m = depart;
  const pas: string[] = [];
  const acces: AccesPlanche = {
    modele: () => m,
    selection: () => [],
    dans: () => o.dans,
    appliquer: (t, nom) => { m = t; pas.push(nom); return true; },
    selectionner: () => {},
  };
  return { acces, pas, modele: () => m, changer: (x: Modele) => { m = x; } };
}
const FICHE = { id: "essai-schemas", version: "1.2.0", permissions: ["modele.lire", "modele.modifier", "donnees"] as const };

/** Exécution complète, comme l'hôte : préparation, script (dans le fil), pose, fin de commande. */
function appeler(p: ReturnType<typeof plancheEssai>, donnees: unknown, o: { fiche?: { id: string; permissions: readonly string[] }; avant?: () => void; motif?: MotifRefusSchema; reussi?: boolean } = {}) {
  const sv = creerServicesExtension((o.fiche ?? FICHE) as never, p.acces);
  sv.debutAppel("Variante de poteaux");
  const prep = sv.preparerSchema(donnees);
  if (!prep.ok) { sv.finAppel(false); return prep; }
  const r = executerScript(prep.preparation.code, prep.preparation.scratch, prep.preparation.schema.version === 2 ? { lectureSchema: { modele: prep.preparation.lecture, selection: prep.selection, nomGroupe: prep.preparation.schema.nom } } : {});
  o.avant?.();
  const pose = sv.poserSchema(prep.preparation, o.motif ?? (r.erreur || !r.modele ? "execution" : r.modele));
  sv.finAppel(o.reussi ?? pose.ok);
  return pose;
}

describe("A14.3 · protocole 1.15", () => {
  it("version 1.15 et suivantes, deux demandes sous les permissions existantes, refus nommé schema_refuse", () => {
    expect(VERSION_PROTOCOLE).toBe("1.16");
    expect(DEMANDES_EXTENSION["schemas.lister"]).toBe("modele.lire");
    expect(DEMANDES_EXTENSION["schemas.executer"]).toBe("modele.modifier");
    expect(ERREURS_PROTOCOLE.schema_refuse).toBe("Schéma paramétrique refusé : rien n'a été appliqué.");
  });

  it("schemas.lister : identité, groupe, paramètres lus (lecture et appel natif), contrôles ; lecture seule", () => {
    const m = avecSchemas();
    expect(parametresLusSchema(exemplePoteaux)).toEqual(["Hauteur"]);
    expect(listerSchemasExtension(m)).toEqual([
      { id: "poteaux", nom: "Poteaux (recette)", version: 1, groupe: null, parametres: ["Hauteur"], controles: {} },
      { id: "murets", nom: "Murets (recette)", version: 2, groupe: null, parametres: ["Largeur"], controles: { nb: { min: 1, max: 8, unite: "sans", valeur: 3 } } },
    ]);
    const p = plancheEssai(m);
    const sv = creerServicesExtension(FICHE as never, p.acces);
    sv.debutAppel("lire");
    expect(sv.servir("schemas.lister", null)).toEqual({ ok: true, resultat: listerSchemasExtension(m) });
    expect(sv.finAppel(true)).toBe(true);
    expect(p.modele()).toBe(m);
    // Sans « modele.lire » : refus de permission.
    const sans = creerServicesExtension({ id: "x", permissions: [] } as never, p.acces);
    expect(sans.servir("schemas.lister", null)).toMatchObject({ ok: false, erreur: "permission_refusee" });
  });
});

describe("A14.3 · CG §12 (4) pose en une opération", () => {
  it("le schéma est posé en un seul pas, au nom de la commande ; la relance remplace son groupe", () => {
    const p = plancheEssai(avecSchemas());
    const r = appeler(p, { id: "poteaux" });
    expect(r).toMatchObject({ ok: true, resultat: { schema: { id: "poteaux", version: "schema-v1", paquet: "essai-schemas@1.2.0", versionAlgorithme: "essai-schemas@1.2.0+schema-v1" }, parametres: { Hauteur: 3 } } });
    const groupe = (r as { resultat: { groupe: string; crees: string[] } }).resultat;
    expect(groupe.crees).toEqual([groupe.groupe]);
    expect(p.pas).toEqual(["Variante de poteaux"]);
    expect(p.modele().annotations?.schemasParametriques?.["poteaux"]?.groupe).toBe(groupe.groupe);
    const relance = appeler(p, { id: "poteaux" });
    expect(relance).toMatchObject({ ok: true, resultat: { groupe: groupe.groupe, crees: [] } });
    expect(Object.keys(p.modele().racine.occurrences)).toEqual([groupe.groupe]);
    expect(p.pas).toHaveLength(2);
  });

  it("version 2 : appel natif « parametre », contrôle, surcharge lue par le code", () => {
    const p = plancheEssai(avecSchemas());
    const r = appeler(p, { id: "murets", parametres: { largeur: 2.5 } });
    expect(r).toMatchObject({ ok: true, resultat: { schema: { id: "murets", version: "schema-v2" }, parametres: { Largeur: 2.5 } } });
    const ys = positions(p.modele()).map((q) => q[1]!);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(2.5, 12);
  });

  it("commande échouée ou opération abandonnée : rien n'est appliqué", () => {
    const m = avecSchemas();
    const p = plancheEssai(m);
    expect(appeler(p, { id: "poteaux" }, { reussi: false })).toMatchObject({ ok: true });
    expect(p.modele()).toBe(m);
    expect(p.pas).toEqual([]);
  });
});

describe("A14.3 · CG §12 (2) reproductibilité et (3) isolement de la surcharge", () => {
  it("mêmes paramètres ⇒ mêmes sommets, bit à bit et dans le même ordre ; autre surcharge ⇒ autre variante", () => {
    const a = plancheEssai(avecSchemas()), b = plancheEssai(avecSchemas()), c = plancheEssai(avecSchemas());
    appeler(a, { id: "poteaux", parametres: { Hauteur: 4.2 } });
    appeler(b, { id: "poteaux", parametres: { hauteur: 4.2 } });
    appeler(c, { id: "poteaux", parametres: { Hauteur: 2 } });
    const pa = positions(a.modele()), pb = positions(b.modele());
    expect(pa.length).toBeGreaterThan(0);
    for (const [i, q] of pa.entries()) for (const [k, v] of q.entries()) expect(Object.is(v, pb[i]![k])).toBe(true);
    expect(positions(c.modele())).not.toEqual(pa);
    expect(Math.max(...pa.map((q) => q[2]!))).toBeCloseTo(4.2, 12);
  });

  it("la surcharge vaut pour l'appel seul : réglages du projet et schéma enregistré inchangés", () => {
    const m = avecSchemas();
    const p = plancheEssai(m);
    appeler(p, { id: "poteaux", parametres: { Hauteur: 7 } });
    expect(p.modele().annotations?.reglages?.parametres).toEqual(m.annotations?.reglages?.parametres);
    expect(p.modele().annotations?.schemasParametriques?.["poteaux"]?.schema).toEqual(m.annotations?.schemasParametriques?.["poteaux"]?.schema);
    const prep = preparerSchemaExtension(m, "poteaux", { Hauteur: 7 });
    expect(prep.ok && prep.preparation.instantane).toBe(m);
    expect(prep.ok && prep.preparation.lecture.annotations?.reglages?.parametres?.["p1"]?.valeur).toBe(7);
  });
});

describe("A14.3 · CG §12 (1) refus et (4) révision périmée", () => {
  const refuse = (r: unknown, erreur: string, detail?: string) => expect(r).toMatchObject({ ok: false, erreur, ...(detail ? { detail } : {}) });

  it("surcharge : nom non lu, inconnu du projet, valeur non finie ou non numérique, doublon, trop d'entrées", () => {
    const m = avecSchemas();
    const s = exemplePoteaux;
    expect(lireSurchargeParametres(m, s, undefined)?.size).toBe(0);
    expect(lireSurchargeParametres(m, s, { Largeur: 1 })).toBeNull();
    expect(lireSurchargeParametres(m, s, { Hauteur: Number.POSITIVE_INFINITY })).toBeNull();
    expect(lireSurchargeParametres(m, s, { Hauteur: "3" })).toBeNull();
    expect(lireSurchargeParametres(m, s, { Hauteur: 3, hauteur: 4 })).toBeNull();
    expect(lireSurchargeParametres(m, s, [3])).toBeNull();
    expect(lireSurchargeParametres(m, s, Object.fromEntries(Array.from({ length: MAX_SURCHARGES_SCHEMA + 1 }, (_, i) => [`p${i}`, i])))).toBeNull();
    // Lu par le schéma mais absent du projet : refusé aussi (rien n'est créé).
    const sansParam = modifierAnnotations(m, (a) => { a.reglages = { ...a.reglages!, parametres: {} }; }).modele;
    expect(lireSurchargeParametres(sansParam, s, { Hauteur: 3 })).toBeNull();
    const p = plancheEssai(m);
    refuse(appeler(p, { id: "poteaux", parametres: { Largeur: 1 } }), "schema_refuse", "parametre");
    expect(p.modele()).toBe(m);
  });

  it("schéma inconnu, argument mal formé, permission absente, édition d'un groupe", () => {
    const m = avecSchemas();
    const p = plancheEssai(m);
    refuse(appeler(p, { id: "inconnu" }), "objet_introuvable", "inconnu");
    refuse(appeler(p, "poteaux"), "argument_invalide");
    refuse(appeler(p, { id: "poteaux" }, { fiche: { id: "x", permissions: ["modele.lire"] } }), "permission_refusee", "modele.modifier");
    refuse(appeler(plancheEssai(m, { dans: "o1" }), { id: "poteaux" }), "argument_invalide");
    expect(p.modele()).toBe(m);
    expect(p.pas).toEqual([]);
  });

  it("exécution en échec (délai, panne, arrêt, erreur du code) : schema_refuse avec son motif, rien d'appliqué", () => {
    const m = avecSchemas();
    for (const motif of ["delai", "panne", "arrete", "execution"] as const) {
      const p = plancheEssai(m);
      refuse(appeler(p, { id: "poteaux" }, { motif }), "schema_refuse", motif);
      expect(p.modele()).toBe(m);
    }
    // Paramètre lu supprimé du projet entre l'enregistrement et l'appel : le code échoue, rien n'est posé.
    const sans = modifierAnnotations(m, (a) => { a.reglages = { ...a.reglages!, parametres: {} }; }).modele;
    refuse(appeler(plancheEssai(sans), { id: "poteaux" }), "schema_refuse", "execution");
  });

  it("dessin changé pendant l'exécution : révision périmée, rien d'appliqué", () => {
    const m = avecSchemas();
    const p = plancheEssai(m);
    const autre = modifierAnnotations(m, (a) => { a.reglages = { ...a.reglages! }; }).modele;
    refuse(appeler(p, { id: "poteaux" }, { avant: () => p.changer(autre) }), "schema_refuse", "perime");
    expect(p.modele()).toBe(autre);
    expect(p.pas).toEqual([]);
  });

  it("groupe du schéma verrouillé : la pose est refusée (motif « pose »)", async () => {
    const { verrouillerOccurrences } = await import("./geometrie-libre.js");
    const p = plancheEssai(avecSchemas());
    const r = appeler(p, { id: "poteaux" }) as { resultat: { groupe: string } };
    p.changer(verrouillerOccurrences(p.modele(), [r.resultat.groupe], true).modele);
    const avant = p.modele();
    refuse(appeler(p, { id: "poteaux" }), "schema_refuse", "pose");
    expect(p.modele()).toBe(avant);
  });
});
