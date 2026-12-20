import type { StepEntite as Entite, StepFichier, StepValeur } from "./step.js";

const attr = (e: Entite, i: number) => e.attrs[i];
const ref = (v: StepValeur | undefined) => v?.t === "ref" ? v.n : undefined;
const liste = (v: StepValeur | undefined) => v?.t === "list" ? v.v : [];
const texte = (v: StepValeur | undefined) => v?.t === "str" && v.v.trim() ? v.v : undefined;
const idValide = (id: string | undefined): id is string => id !== undefined && id.length <= 128 && !id.includes("\0");
const GUID = /^[0-3][0-9A-Za-z_$]{21}$/;
const guid = (e: Entite) => {
  const g = texte(attr(e, 0));
  return g && GUID.test(g) ? g : undefined;
};
const nomExport = "Fadi_StudioExport", nomMur = "Fadi_StudioWall", nomBaie = "Fadi_StudioOpening";
const noms = new Set([nomExport, nomMur, nomBaie]);
const murs = new Set(["IFCWALL", "IFCWALLSTANDARDCASE"]);
const baies = new Set(["IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE"]);
const ajout = <T>(m: Map<number, T[]>, k: number, v: T) => {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
};

export interface IdentiteIfcStudio {
  id: string;
  etiquettes: ReadonlyMap<string, string>;
  longueurs: ReadonlyMap<string, number>;
}
export type PreuveObjetStudio = { etat: "tiers" } | { etat: "refus"; motif: string } | ({ etat: "native" } & IdentiteIfcStudio);
const tiers = { etat: "tiers" } as const;
const refus = (motif: string): PreuveObjetStudio => ({ etat: "refus", motif });

interface Valeurs {
  etiquettes: Map<string, string>;
  longueurs: Map<string, number>;
  comptes: Map<string, number>;
}
function valeurs(f: StepFichier, jeu: Entite): Valeurs | undefined {
  const etiquettes = new Map<string, string>(), longueurs = new Map<string, number>(), comptes = new Map<string, number>();
  const vus = new Set<string>();
  for (const r of liste(attr(jeu, 4))) {
    const e = r.t === "ref" ? f.entites.get(r.n) : undefined;
    if (!e || e.type !== "IFCPROPERTYSINGLEVALUE") return undefined;
    const nom = texte(attr(e, 0)), v = attr(e, 2);
    if (!nom || vus.has(nom) || !v || v.t !== "typed" || v.v.length !== 1) return undefined;
    vus.add(nom);
    const valeur = v.v[0];
    if (v.type === "IFCLABEL" && valeur?.t === "str") etiquettes.set(nom, valeur.v);
    else if (v.type === "IFCLENGTHMEASURE" && valeur?.t === "num" && Number.isFinite(valeur.v)) longueurs.set(nom, valeur.v);
    else if (v.type === "IFCINTEGER" && valeur?.t === "num" && Number.isSafeInteger(valeur.v) && valeur.v >= 0) comptes.set(nom, valeur.v);
  }
  return { etiquettes, longueurs, comptes };
}

/** Indexe les preuves déjà écrites par Studio, sans lire Name/Tag comme identité. */
export function lirePreuvesIfcStudio(f: StepFichier, pris: ReadonlySet<string>, facteur: number) {
  const produits = new Map<number, { jeu: Entite; lien: Entite }[]>();
  const projet = [...f.entites.values()].filter(e => e.type === "IFCPROJECT");
  const qVoids = new Map<number, Entite[]>(), qFills = new Map<number, Entite[]>(), autresFills = new Map<number, Entite[]>();
  const guidComptes = new Map<string, number>();
  const hotes = new Set<number>();
  for (const e of f.entites.values()) {
    const id = guid(e);
    if (id) guidComptes.set(id, (guidComptes.get(id) ?? 0) + 1);
    if (e.type === "IFCRELDEFINESBYPROPERTIES") {
      const n = ref(attr(e, 5));
      const p = n === undefined ? undefined : f.entites.get(n);
      if (!p || p.type !== "IFCPROPERTYSET" || !noms.has(texte(attr(p, 2)) ?? "")) continue;
      for (const x of liste(attr(e, 4))) if (x.t === "ref") ajout(produits, x.n, { jeu: p, lien: e });
    } else if (e.type === "IFCRELVOIDSELEMENT") {
      const n = ref(attr(e, 5)); if (n !== undefined) ajout(qVoids, n, e);
      const h = ref(attr(e, 4)); if (h !== undefined) hotes.add(h);
    } else if (e.type === "IFCRELFILLSELEMENT") {
      const n = ref(attr(e, 4)); if (n !== undefined) ajout(qFills, n, e);
      const x = ref(attr(e, 5)); if (x !== undefined) ajout(autresFills, x, e);
    }
  }
  const guidUnique = (e: Entite): boolean => {
    const g = guid(e);
    return !!g && guidComptes.get(g) === 1;
  };
  const jeux = (e: Entite, nom: string) => (produits.get(e.n) ?? []).filter(p => texte(attr(p.jeu, 2)) === nom);
  const preuveUnique = (j: { jeu: Entite; lien: Entite }) => guidUnique(j.jeu) && guidUnique(j.lien);
  const exporte = projet.flatMap(e => jeux(e, nomExport));
  const natif = exporte.length > 0;
  const p = projet.length === 1 && guidUnique(projet[0]!) && exporte.length === 1 && preuveUnique(exporte[0]!)
    ? valeurs(f, exporte[0]!.jeu) : undefined;
  const exportQualifie = facteur === 1 && f.schemas.length === 1 && f.schemas[0] === "IFC4X3_ADD2" && p?.etiquettes.get("Schema") === "studio-document/1"
    && idValide(p.etiquettes.get("DocumentId")) && p.etiquettes.get("Frame") === "local-2d (x, y) → local-3d (x, y, z), m"
    && p.comptes.has("ArchitecturalWalls") && p.comptes.has("Openings");
  const objets = new Map<number, Valeurs | undefined>();
  const studioComptes = new Map<string, number>();
  if (natif) for (const e of f.entites.values()) {
    const nom = murs.has(e.type) ? nomMur : baies.has(e.type) ? nomBaie : undefined;
    if (!nom) continue;
    const j = jeux(e, nom);
    // Un mur IFC générique exporté depuis une ligne extrudée n'est pas un mur architectural.
    if (!j.length && nom === nomMur && !hotes.has(e.n)) {
      const n = ref(attr(e, 6)), forme = n === undefined ? undefined : f.entites.get(n);
      const axe = forme?.type === "IFCPRODUCTDEFINITIONSHAPE" && liste(attr(forme, 2)).some(r => {
        const rep = r.t === "ref" ? f.entites.get(r.n) : undefined;
        return rep?.type === "IFCSHAPEREPRESENTATION" && texte(attr(rep, 1)) === "Axis";
      });
      if (!axe) continue;
    }
    const v = j.length === 1 && preuveUnique(j[0]!) ? valeurs(f, j[0]!.jeu) : undefined;
    objets.set(e.n, v);
    for (const jeu of j) {
      const id = (v ?? valeurs(f, jeu.jeu))?.etiquettes.get("StudioId");
      if (idValide(id)) studioComptes.set(id, (studioComptes.get(id) ?? 0) + 1);
    }
  }
  const lire = (e: Entite): PreuveObjetStudio => {
    if (!objets.has(e.n)) return tiers;
    if (!exportQualifie) return refus("Preuve de l’export natif Studio absente ou ambiguë.");
    const v = objets.get(e.n), id = v?.etiquettes.get("StudioId");
    if (!v || !idValide(id)) return refus("StudioId manquant ou jeu de propriétés ambigu.");
    if (!guidUnique(e)) return refus("GlobalId absent, invalide ou dupliqué.");
    if (studioComptes.get(id) !== 1) return refus("StudioId dupliqué dans le fichier.");
    if (pris.has(id)) return refus("StudioId déjà pris dans le document.");
    return { etat: "native", id, etiquettes: v.etiquettes, longueurs: v.longueurs };
  };
  function verifierBaie(e: Entite, mur: Entite | undefined, baie: IdentiteIfcStudio, remplissage: Entite | undefined): string | undefined {
    const v = qVoids.get(e.n);
    if (!mur || v?.length !== 1 || !guidUnique(v[0]!) || ref(attr(v[0]!, 4)) !== mur.n) return "Relation IfcRelVoidsElement absente ou ambiguë.";
    const preuveMur = lire(mur);
    if (preuveMur.etat !== "native" || baie.etiquettes.get("HostId") !== preuveMur.id) return "HostId Studio contredit le mur de la relation IfcRelVoidsElement.";
    const genre = baie.etiquettes.get("DeclaredKind"), r = qFills.get(e.n);
    if (genre === "porte" || genre === "fenetre") {
      if (r?.length !== 1 || !remplissage || !guidUnique(remplissage) || !guidUnique(r[0]!) || autresFills.get(remplissage.n)?.length !== 1
        || remplissage.type !== (genre === "porte" ? "IFCDOOR" : "IFCWINDOW"))
        return "Remplissage IFC absent, dupliqué ou incompatible avec le type déclaré.";
    } else if (r?.length || (genre !== undefined && genre !== "baie")) return "Remplissage ou type déclaré incompatible avec Studio.";
    return undefined;
  }
  const reserves = new Set<string>();
  for (const n of objets.keys()) {
    const e = f.entites.get(n)!;
    const v = lire(e);
    if (v.etat === "native") reserves.add(v.id);
  }
  return { lire, verifierBaie, reserves };
}
