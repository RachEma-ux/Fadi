import type { StudioDocument } from "../composition/types.js";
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
const nomExport = "Fadi_StudioExport", nomMur = "Fadi_StudioWall", nomBaie = "Fadi_StudioOpening", nomDalle = "Fadi_StudioSlab";
const nomPoteau = "Fadi_StudioColumn", nomPoutre = "Fadi_StudioBeam", nomVolume = "Fadi_StudioFreeSolid";
const noms = new Set([nomExport, nomMur, nomBaie, nomDalle, nomPoteau, nomPoutre, nomVolume]);
const murs = new Set(["IFCWALL", "IFCWALLSTANDARDCASE"]);
const baies = new Set(["IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE"]);
const dalles = new Set(["IFCSLAB", "IFCSLABSTANDARDCASE"]);
const poteaux = new Set(["IFCCOLUMN", "IFCCOLUMNSTANDARDCASE"]);
const poutres = new Set(["IFCBEAM", "IFCBEAMSTANDARDCASE"]);
const nomPour = (type: string) => murs.has(type) ? nomMur : baies.has(type) ? nomBaie : dalles.has(type) ? nomDalle
  : poteaux.has(type) ? nomPoteau : poutres.has(type) ? nomPoutre : type === "IFCBUILDINGELEMENTPROXY" ? nomVolume : undefined;
const ajout = <T>(m: Map<number, T[]>, k: number, v: T) => {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
};

export interface IdentiteIfcStudio {
  id: string;
  etiquettes: ReadonlyMap<string, string>;
  longueurs: ReadonlyMap<string, number>;
  comptes: ReadonlyMap<string, number>;
  aires: ReadonlyMap<string, number>;
  volumes: ReadonlyMap<string, number>;
  /** Angles écrits en radians. */
  angles: ReadonlyMap<string, number>;
  /** Nombres sans unité (`IfcReal`). */
  reels: ReadonlyMap<string, number>;
}
export type PreuveObjetStudio = { etat: "tiers" } | { etat: "refus"; motif: string } | ({ etat: "native" } & IdentiteIfcStudio);
const tiers = { etat: "tiers" } as const;
const refus = (motif: string): PreuveObjetStudio => ({ etat: "refus", motif });

interface Valeurs {
  etiquettes: Map<string, string>;
  longueurs: Map<string, number>;
  comptes: Map<string, number>;
  aires: Map<string, number>;
  volumes: Map<string, number>;
  angles: Map<string, number>;
  reels: Map<string, number>;
  uniteNonCompatible: boolean;
}
function valeurs(f: StepFichier, jeu: Entite): Valeurs | undefined {
  const etiquettes = new Map<string, string>(), longueurs = new Map<string, number>(), comptes = new Map<string, number>(), aires = new Map<string, number>();
  const volumes = new Map<string, number>(), angles = new Map<string, number>(), reels = new Map<string, number>();
  const vus = new Set<string>();
  let uniteNonCompatible = false;
  for (const r of liste(attr(jeu, 4))) {
    const e = r.t === "ref" ? f.entites.get(r.n) : undefined;
    if (!e || e.type !== "IFCPROPERTYSINGLEVALUE") return undefined;
    const nom = texte(attr(e, 0)), v = attr(e, 2);
    if (!nom || vus.has(nom) || !v || v.t !== "typed" || v.v.length !== 1) return undefined;
    vus.add(nom);
    const valeur = v.v[0];
    if (v.type === "IFCLABEL" && valeur?.t === "str") etiquettes.set(nom, valeur.v);
    else if (v.type === "IFCLENGTHMEASURE" && valeur?.t === "num" && Number.isFinite(valeur.v)) {
      const unite = attr(e, 3), n = ref(unite), definition = n === undefined ? undefined : f.entites.get(n);
      const estEnum = (x: StepValeur | undefined, a: string) => x?.t === "enum" && x.v === a;
      if (unite?.t !== "null" && !(definition?.type === "IFCSIUNIT" && estEnum(attr(definition, 1), "LENGTHUNIT")
          && attr(definition, 2)?.t === "null" && estEnum(attr(definition, 3), "METRE"))) uniteNonCompatible = true;
      else longueurs.set(nom, valeur.v);
    } else if (v.type === "IFCAREAMEASURE" && valeur?.t === "num" && Number.isFinite(valeur.v) && attr(e, 3)?.t === "null") aires.set(nom, valeur.v);
    else if (v.type === "IFCVOLUMEMEASURE" && valeur?.t === "num" && Number.isFinite(valeur.v) && attr(e, 3)?.t === "null") volumes.set(nom, valeur.v);
    else if (v.type === "IFCPLANEANGLEMEASURE" && valeur?.t === "num" && Number.isFinite(valeur.v) && attr(e, 3)?.t === "null") angles.set(nom, valeur.v);
    else if (v.type === "IFCREAL" && valeur?.t === "num" && Number.isFinite(valeur.v) && attr(e, 3)?.t === "null") reels.set(nom, valeur.v);
    else if (v.type === "IFCINTEGER" && valeur?.t === "num" && Number.isSafeInteger(valeur.v) && valeur.v >= 0) comptes.set(nom, valeur.v);
  }
  return { etiquettes, longueurs, comptes, aires, volumes, angles, reels, uniteNonCompatible };
}

/** Indexe les preuves déjà écrites par Studio, sans lire Name/Tag comme identité. */
export function lirePreuvesIfcStudio(f: StepFichier, pris: ReadonlySet<string>, facteur: number, destination?: StudioDocument) {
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
  // Un fichier encore marqué Studio n'est pas un tiers ordinaire lorsque
  // son lien projet est perdu. Aucune identité de repli pour ses murs, baies, dalles, poteaux et poutres.
  const natif = [...f.entites.values()].some(e => e.type === "IFCPROPERTYSET" && noms.has(texte(attr(e, 2)) ?? ""));
  const p = projet.length === 1 && guidUnique(projet[0]!) && exporte.length === 1 && preuveUnique(exporte[0]!)
    ? valeurs(f, exporte[0]!.jeu) : undefined;
  const enteteQualifiee = facteur === 1 && f.schemas.length === 1 && f.schemas[0] === "IFC4X3_ADD2" && p?.etiquettes.get("Schema") === "studio-document/1"
    && idValide(p.etiquettes.get("DocumentId")) && p.etiquettes.get("Frame") === "local-2d (x, y) → local-3d (x, y, z), m";
  const exportQualifie = enteteQualifiee && p.comptes.has("ArchitecturalWalls") && p.comptes.has("Openings");
  // Un document sans mur ni ouverture n'écrit que le compte de ses volumes libres.
  const volumesQualifies = enteteQualifiee && p.comptes.has("FreeSolids");
  const objets = new Map<number, Valeurs | undefined>();
  const studioComptes = new Map<string, number>();
  // Comparaison des clés de génération, avant calcul des GUID. Un ID natif
  // peut être unique mais entrer en collision avec le rôle dérivé d'un autre.
  const cles = new Map<string, number>();
  const reservees = new Set(["project", "site", "building", "storey", "rel-project-site", "rel-site-building", "rel-building-storey", "rel-storey-elements", "pset|export", "rel-pset|export"]);
  const clesArchitecture = (id: string, type: "wall" | "opening" | "structure" | "solid", genre?: string) => [
    id, "pset|" + type + "|" + id, "rel-pset|" + type + "|" + id,
    ...(type === "opening" ? ["rel-voids|" + id] : []),
    ...(type === "opening" && (genre === "porte" || genre === "fenetre") ? [genre + "|" + id, "rel-fills|" + id] : []),
  ];
  const reservePSet = (type: string, id: string) => {
    reservees.add("pset|" + type + "|" + id); reservees.add("rel-pset|" + type + "|" + id);
  };
  for (const o of destination?.architecture ?? []) {
    reservees.add(o.id);
    if (o.type === "wall" || o.type === "opening") {
      for (const k of clesArchitecture(o.id, o.type, o.type === "opening" ? o.kind : undefined)) reservees.add(k);
    } else if (o.type === "ladder") {
      reservePSet("ladder", o.id);
    } else if (o.type === "column" || o.type === "beam" || o.type === "slab") {
      reservePSet("structure", o.id);
    }
  }
  for (const n of destination?.niveaux ?? []) {
    reservees.add("niveau|" + n.id); reservees.add("rel-niveau-elements|" + n.id);
  }
  for (const o of destination?.objects ?? []) if (o.extrusion) { reservees.add(o.id); reservePSet("object", o.id); }
  for (const o of destination?.solides ?? []) { reservees.add(o.id); reservePSet("solid", o.id); }
  for (const o of destination?.occurrences ?? []) { reservees.add(o.id); reservePSet("occurrence", o.id); }
  for (const o of destination?.composants ?? []) {
    reservees.add("composant|" + o.id); reservees.add("pset|composant|" + o.id); reservees.add("rel-type|" + o.id);
  }
  const collisions = new Set<number>();
  const ajouterCle = (k: string, n: number) => {
    if (reservees.has(k)) collisions.add(n);
    const precedent = cles.get(k);
    if (precedent !== undefined) { collisions.add(precedent); collisions.add(n); }
    else cles.set(k, n);
  };
  if (natif) for (const e of f.entites.values()) {
    const nom = nomPour(e.type);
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
    // Sans jeu de propriétés Studio, l'objet est tiers : une dalle reste convertie en prisme libre, un poteau ou une
    // poutre reste conservé non natif, comme un proxy.
    const structure = nom === nomDalle || nom === nomPoteau || nom === nomPoutre || nom === nomVolume;
    if (!j.length && structure) continue;
    const v = j.length === 1 && preuveUnique(j[0]!) ? valeurs(f, j[0]!.jeu) : undefined;
    objets.set(e.n, v);
    const propre = v?.etiquettes.get("StudioId");
    if (idValide(propre)) {
      for (const k of clesArchitecture(propre, nom === nomMur ? "wall" : nom === nomVolume ? "solid" : structure ? "structure" : "opening", v?.etiquettes.get("DeclaredKind"))) ajouterCle(k, e.n);
    }
    for (const jeu of j) {
      const id = (v ?? valeurs(f, jeu.jeu))?.etiquettes.get("StudioId");
      if (idValide(id)) studioComptes.set(id, (studioComptes.get(id) ?? 0) + 1);
    }
  }
  const lire = (e: Entite): PreuveObjetStudio => {
    if (!objets.has(e.n)) return tiers;
    if (!(nomPour(e.type) === nomVolume ? volumesQualifies : exportQualifie)) return refus("Preuve de l’export natif Studio absente ou ambiguë.");
    const v = objets.get(e.n), id = v?.etiquettes.get("StudioId");
    if (!v || !idValide(id)) return refus("StudioId manquant ou jeu de propriétés ambigu.");
    if (!guidUnique(e)) return refus("GlobalId absent, invalide ou dupliqué.");
    if (studioComptes.get(id) !== 1) return refus("StudioId dupliqué dans le fichier.");
    if (v.uniteNonCompatible) return refus("Unité explicite de mesure non compatible avec le mètre Studio.");
    if (pris.has(id)) return refus("StudioId déjà pris dans le document.");
    if (collisions.has(e.n)) return refus("StudioId incompatible avec un GlobalId dérivé au réexport.");
    return { etat: "native", id, etiquettes: v.etiquettes, longueurs: v.longueurs, comptes: v.comptes, aires: v.aires, volumes: v.volumes, angles: v.angles, reels: v.reels };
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
  // Le nombre d'ouvertures annoncé par l'export est comparé à celles du fichier : un écart est dit, jamais corrigé.
  const annoncees = p?.etiquettes.get("Schema") === "studio-document/1" ? p.comptes.get("Openings") : undefined;
  const lues = [...f.entites.values()].filter((e) => baies.has(e.type)).length;
  return { lire, verifierBaie, reserves, ...(annoncees !== undefined && annoncees !== lues ? { ecartOuvertures: { annoncees, lues } } : {}) };
}
