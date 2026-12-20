/**
 * Q14 · Toit dans la Planche, étape b : aller-retour d'une toiture native. Pur : ni DOM, ni React, ni réseau.
 *
 * Une toiture posée dans la Planche est suivie pas à pas : enregistrement (document canonique sérialisé), réouverture
 * (`lireModelePlanche`, le validateur commun du document), export IFC structuré, relecture indépendante par l'admission
 * Q14a. À chaque pas, l'identité (identifiant métier, occurrence, GlobalId), le niveau, le type, la pente et l'épaisseur
 * doivent être ceux de départ ; chaque écart est rendu, rien n'est corrigé. Les GlobalId des objets enracinés du fichier
 * sont uniques.
 */
import { canoniquePlanche, lireModelePlanche } from "./delta.js";
import { guidIfc } from "./echanges-ifc.js";
import type { Id, Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, type SchemaIfc } from "./ifc-structure.js";
import { lireStep } from "./ifc-step.js";
import { admettreToitsQ14, type ToitAdmisQ14 } from "./q14-toit.js";
import { toitureIntacte, type Toiture } from "./toitures.js";

export type PasQ14 = "enregistrement" | "reouverture" | "export" | "relecture";
export type CleQ14 = "document" | "toiture" | "occurrence" | "niveau" | "type" | "pente" | "epaisseur" | "globalId" | "globalIds" | "intacte" | "promotion";

export interface EcartQ14 {
  readonly pas: PasQ14;
  readonly cle: CleQ14;
  readonly attendu: string;
  readonly lu: string;
}

export interface AllerRetourToitQ14 {
  readonly ok: boolean;
  readonly ecarts: readonly EcartQ14[];
  /** Ce que la relecture IFC a admis pour cette toiture (`null` si elle n'a pas été retrouvée). */
  readonly relu: ToitAdmisQ14 | null;
  /** Le fichier IFC émis (pour la recette). */
  readonly ifc: string | null;
}

const str = (v: unknown) => (v === null ? "null" : v === undefined ? "absent" : String(v));

/** Suit la toiture `id` à travers enregistrement, réouverture, export IFC et relecture. */
export function allerRetourToitQ14(m: Modele, id: Id, o: { readonly schema: SchemaIfc; readonly maintenant: Date }): AllerRetourToitQ14 {
  const ecarts: EcartQ14[] = [];
  const ecart = (pas: PasQ14, cle: CleQ14, attendu: unknown, lu: unknown) => {
    if (str(attendu) !== str(lu)) ecarts.push({ pas, cle, attendu: str(attendu), lu: str(lu) });
  };
  const depart = m.annotations?.toitures?.[id];
  if (!depart || !m.racine.occurrences[depart.occurrence]) return { ok: false, ecarts: [{ pas: "enregistrement", cle: "toiture", attendu: id, lu: "absent" }], relu: null, ifc: null };
  const niveauDepart = m.racine.occurrences[depart.occurrence]!.niveau ?? null;
  const comparer = (pas: PasQ14, t: Toiture | undefined, mm: Modele) => {
    ecart(pas, "toiture", id, t?.id);
    if (!t) return;
    ecart(pas, "occurrence", depart.occurrence, t.occurrence);
    ecart(pas, "niveau", niveauDepart, mm.racine.occurrences[t.occurrence]?.niveau ?? null);
    ecart(pas, "type", depart.type, t.type);
    ecart(pas, "pente", depart.pente, t.pente);
    ecart(pas, "epaisseur", depart.epaisseur, t.epaisseur);
    ecart(pas, "intacte", true, toitureIntacte(mm, t));
  };
  // Enregistrement : le document canonique, sérialisé comme il part au serveur.
  const document = JSON.stringify(canoniquePlanche(m));
  // Réouverture : le validateur commun du document ; un document refusé arrête la suite.
  const rouvert = lireModelePlanche(JSON.parse(document));
  if (!rouvert) return { ok: false, ecarts: [{ pas: "reouverture", cle: "document", attendu: "valide", lu: "refusé" }], relu: null, ifc: null };
  comparer("reouverture", rouvert.annotations?.toitures?.[id], rouvert);
  // Export IFC du modèle rouvert, puis relecture indépendante.
  const x = exporterIfcStructure(rouvert, { schema: o.schema, nom: "q14", maintenant: o.maintenant, georef: false, reference: null });
  const gidAttendu = rouvert.racine.occurrences[depart.occurrence]?.ifc?.globalId ?? guidIfc(`objet|${depart.occurrence}`);
  ecart("export", "globalId", true, x.globalIds.includes(gidAttendu));
  const compte = new Map<string, number>();
  for (const e of lireStep(x.contenu).entites.values()) {
    const a = e.args[0];
    const g = a !== null && typeof a === "object" && "texte" in a ? a.texte : null;
    if (g !== null && /^[0-9A-Za-z_$]{22}$/.test(g)) compte.set(g, (compte.get(g) ?? 0) + 1);
  }
  ecart("relecture", "globalIds", 0, [...compte.values()].filter((n) => n > 1).length);
  const r = admettreToitsQ14(x.contenu);
  const relu = r.ok ? (r.toits.find((t): t is ToitAdmisQ14 => t.etat === "admis" && t.idMetier === id) ?? null) : null;
  ecart("relecture", "toiture", id, relu?.idMetier);
  if (relu) {
    ecart("relecture", "globalId", gidAttendu, relu.globalId);
    ecart("relecture", "occurrence", depart.occurrence, relu.occurrence);
    ecart("relecture", "niveau", niveauDepart === null ? null : guidIfc(`niveau|${niveauDepart}`), niveauDepart === null ? null : relu.niveau.globalId);
    ecart("relecture", "type", depart.type, relu.type);
    ecart("relecture", "pente", depart.pente, relu.pente);
    ecart("relecture", "epaisseur", depart.epaisseur, relu.epaisseur);
    ecart("relecture", "promotion", "possible", relu.promotion.etat);
  }
  return { ok: ecarts.length === 0, ecarts, relu, ifc: x.contenu };
}
