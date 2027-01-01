/**
 * Menu de la Planche — export IFC (IFC4, maillage triangulé) : un `IfcBuildingElementProxy` par maillage de la Planche
 * (`maillagesPlanche`), en `IfcTriangulatedFaceSet`, mètres, Z vers le haut, sans dépendance. Géométrie seulement :
 * aucune classe IFC, aucun jeu de propriétés ni quantité n'est inventé (les objets sont « NOTDEFINED »). Texte
 * reproductible : même modèle et même date, mêmes octets. Pur : ni DOM, ni React. Seule exception, déclarée : un mur
 * d'un type de mur saisi devient un `IfcWall` typé (`IfcWallType`, couches en `IfcMaterialLayerSet`). Une matière peinte
 * donne sa couleur (matieres-ifc.ts).
 */
import type { Id, Modele } from "./geometrie-libre.js";
import { mursDuModele } from "./murs.js";
import { murConformeAuType } from "./types-murs.js";
import { maillagesPlanche } from "./representation.js";
import { peintreIfc, separerParMatiere } from "./matieres-ifc.js";
import { nonEtanchesDe, nonMesurablesDe, omisExport, type ExportMaillage } from "./echanges.js";
import { descriptionVariante, modeleCompte, varianteComptee } from "./variantes-vue.js";
import { JEU_CREDITS_RELIEF } from "./origine-ifc.js";
import { creditsDesObjets, creditsLibres } from "./origine-objets.js";

/** Chaîne STEP : apostrophes doublées, caractères hors ASCII en `\X2\…\X0\`. */
export function chaineIfc(s: string): string {
  let sortie = "";
  let hex = "";
  const vider = () => {
    if (hex) sortie += `\\X2\\${hex}\\X0\\`;
    hex = "";
  };
  for (const ch of s) {
    const cp = ch.codePointAt(0) as number;
    if (cp >= 0x20 && cp < 0x7f) {
      vider();
      sortie += ch === "'" ? "''" : ch === "\\" ? "\\\\" : ch;
    } else if (cp > 0xffff) {
      hex += cp.toString(16).toUpperCase().padStart(8, "0").slice(0, 8); // hors plan de base : non représenté, rare
    } else hex += cp.toString(16).toUpperCase().padStart(4, "0");
  }
  vider();
  return `'${sortie}'`;
}

const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

/**
 * Crédits du relief exigés par sa licence, lisibles dans les propriétés du site et des objets qui le montrent : sur
 * l'objet, un réimport les retrouve là où est le relief. `produits` : entité écrite par objet (`racine` : faces nues).
 */
export function ecrireCreditsRelief(m: Modele, e: (ligne: string) => number, historique: string, site: number, produits: ReadonlyMap<Id, number>): void {
  const lire = creditsDesObjets(m), porteurs = new Map<string, number[]>(), tous = new Set<string>();
  for (const [id, produit] of produits) for (const c of id === "racine" ? creditsLibres(m) : lire([id])) {
    porteurs.set(c, [...(porteurs.get(c) ?? []), produit]);
    tous.add(c);
  }
  const jeu = (cle: string, credits: readonly string[], cibles: readonly number[]) => {
    const valeurs = credits.map((c, i) => `#${e(`IFCPROPERTYSINGLEVALUE(${chaineIfc(credits.length > 1 ? `Crédit ${i + 1}` : "Crédit")},$,IFCTEXT(${chaineIfc(c)}),$)`)}`);
    const pset = e(`IFCPROPERTYSET('${guidIfc(`pset-${cle}`)}',${historique},'${JEU_CREDITS_RELIEF}',$,(${valeurs.join(",")}))`);
    e(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`def-${cle}`)}',${historique},$,$,(${cibles.map((x) => `#${x}`).join(",")}),#${pset})`);
  };
  if (!tous.size) return;
  jeu("credits-relief", [...tous], [site]);
  // Un jeu par ensemble de crédits : chaque objet ne porte que les siens.
  const ensembles = new Map<string, { readonly credits: readonly string[]; readonly cibles: number[] }>();
  for (const produit of new Set([...porteurs.values()].flat())) {
    const credits = [...tous].filter((c) => porteurs.get(c)!.includes(produit)), cle = JSON.stringify(credits);
    const x = ensembles.get(cle);
    if (x) x.cibles.push(produit); else ensembles.set(cle, { credits, cibles: [produit] });
  }
  for (const [cle, x] of ensembles) jeu(`credits-relief|${cle}`, x.credits, x.cibles);
}

/** GlobalId IFC (22 caractères) déterministe à partir d'un texte (même Planche, mêmes identifiants). */
export function guidIfc(graine: string): string {
  const mots: number[] = [];
  let h = 0x811c9dc5;
  for (let k = 0; k < 4; k++) {
    for (const ch of `${k}|${graine}`) {
      h ^= ch.codePointAt(0) as number;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    mots.push(h);
  }
  // 128 bits → 22 caractères base 64 (le premier ne porte que 2 bits, donc reste dans 0-3).
  let n = 0n;
  for (const w of mots) n = (n << 32n) | BigInt(w);
  let s = "";
  for (let i = 0; i < 22; i++) {
    s = ALPHABET[Number(n & 63n)] + s;
    n >>= 6n;
  }
  return s;
}

type EtageIfc = { readonly id: Id; readonly ifc?: { readonly globalId: string } | undefined };

/** GlobalId d'étage d'un niveau pris seul : celui de son étage IFC d'origine (Q15), sinon dérivé de son identifiant. */
export const globalIdNiveau = (n: EtageIfc): string => n.ifc?.globalId ?? guidIfc(`niveau|${n.id}`);

/**
 * GlobalId des étages d'un document, sans doublon. Un niveau importé garde celui de son étage source s'il est seul à le
 * porter. Un niveau de la Planche dont le GlobalId dérivé est déjà celui d'un étage importé (fichier venu d'une autre
 * Planche) en reçoit un autre : deux étages ne partagent jamais une identité.
 */
export function globalIdsNiveaux(niveaux: readonly EtageIfc[]): ReadonlyMap<Id, string> {
  const portes = new Map<string, number>();
  for (const n of niveaux) if (n.ifc) portes.set(n.ifc.globalId, (portes.get(n.ifc.globalId) ?? 0) + 1);
  return new Map(niveaux.map((n) => {
    if (n.ifc && portes.get(n.ifc.globalId) === 1) return [n.id, n.ifc.globalId];
    const derive = guidIfc(`niveau|${n.id}`);
    return [n.id, portes.get(derive) === 1 ? guidIfc(`niveau|${n.id}|planche`) : derive];
  }));
}

/**
 * Niveau d'un document tel que son export l'écrit, pour le retrouver dans le fichier : un niveau pris seul ne sait pas
 * qu'un étage reçu porte déjà son identifiant.
 */
export function niveauEcrit(niveaux: Readonly<Record<Id, EtageIfc & { readonly altitude: number }>> | undefined, id: Id | null | undefined) {
  const n = id ? niveaux?.[id] : undefined;
  const globalId = n && globalIdsNiveaux(Object.values(niveaux!)).get(n.id);
  return n && globalId ? { id: n.id, altitude: n.altitude, ifc: { globalId } } : null;
}

const reel = (x: number): string => {
  const v = Math.abs(x) < 5e-7 ? 0 : x;
  // Réel STEP : toujours un point décimal (« 2. »).
  return v.toFixed(6).replace(/0+$/, "");
};

export function exporterIfc(m: Modele, nom = "Planche", maintenant: Date = new Date()): ExportMaillage {
  const variante = varianteComptee(m);
  m = modeleCompte(m);
  const maillages = maillagesPlanche(m, { matieres: true }).filter((x) => x.triangles.length > 0);
  const l: string[] = [];
  let n = 0;
  const e = (texte: string): number => {
    n++;
    l.push(`#${n}=${texte};`);
    return n;
  };
  const horodatage = maintenant.toISOString().replace(/\.\d+Z$/, "");
  const nomFichier = `${nom.replace(/[^\w.-]+/g, "_") || "planche"}.ifc`;
  const entete = [
    "ISO-10303-21;",
    "HEADER;",
    "FILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');",
    `FILE_NAME(${chaineIfc(nomFichier)},'${horodatage}',(''),(''),'Fadi Sandbox','Fadi','');`,
    "FILE_SCHEMA(('IFC4'));",
    "ENDSEC;",
    "DATA;",
  ];
  const origine = e("IFCCARTESIANPOINT((0.,0.,0.))");
  const axes = e(`IFCAXIS2PLACEMENT3D(#${origine},$,$)`);
  const contexte = e(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#${axes},$)`);
  const corps = e(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,#${contexte},$,.MODEL_VIEW.,$)`);
  const longueur = e("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
  const unites = e(`IFCUNITASSIGNMENT((#${longueur}))`);
  // (Cas 2, lot 7, n° 109) Fiche du projet et révision reprises ; un champ non renseigné est écrit absent ($), jamais inventé.
  const fiche = m.annotations?.reglages?.ficheProjet ?? {};
  const rev = m.annotations?.reglages?.revision;
  const ou = (v: string | undefined | null) => (v ? chaineIfc(v) : "$");
  const description = [fiche.maitreOuvrage ? `Maître d'ouvrage : ${fiche.maitreOuvrage}` : "", fiche.auteur ? `Auteur du projet : ${fiche.auteur}` : "", variante === undefined ? "" : descriptionVariante(variante)].filter(Boolean).join(" ; ");
  const phase = rev ? [rev.statut, rev.indice ? `indice ${rev.indice}` : ""].filter(Boolean).join(" ") : "";
  const projet = e(`IFCPROJECT('${guidIfc("projet")}',$,${chaineIfc(fiche.projet || nom)},${ou(description)},$,${ou(fiche.numero)},${ou(phase)},(#${contexte}),#${unites})`);
  const placementSite = e(`IFCLOCALPLACEMENT($,#${axes})`);
  const site = e(`IFCSITE('${guidIfc("site")}',$,${fiche.parcelle ? chaineIfc(fiche.parcelle) : "'Sandbox'"},${ou(fiche.adresse)},$,#${placementSite},$,$,.ELEMENT.,$,$,$,$,$)`);
  e(`IFCRELAGGREGATES('${guidIfc("agrege")}',$,$,$,#${projet},(#${site}))`);
  const credites = new Map<Id, number>();
  const produits: number[] = [];
  // (Cas 4, suite C1, point 2 : D4-F5-004) Mur d'un type : IfcWall rattaché à son IfcWallType, dont les couches sont un
  // IfcMaterialLayerSet ; un mur sans type reste un objet générique. Une couche sans nom n'a pas de matière (rien inventé).
  const typeDe = new Map<Id, Id>();
  // Un mur qui n'a plus les couches de son type (modifié à la main, non reconstruit) n'est pas déclaré de ce type : ses
  // couches réelles ne sont pas celles du type, il part comme un objet générique (rien n'est attribué à tort).
  for (const w of mursDuModele(m)) if (w.type && murConformeAuType(m, w) === true) typeDe.set(w.occurrence, w.type);
  const mursParType = new Map<Id, number[]>();
  const peintre = peintreIfc(m, e, false);
  let triangles = 0;
  for (const mesh of maillages) {
    triangles += mesh.triangles.length / 3;
    const formes = separerParMatiere(mesh).map((x) => {
      const pts = e(`IFCCARTESIANPOINTLIST3D((${Array.from({ length: x.positions.length / 3 }, (_, i) => `(${reel(x.positions[i * 3]!)},${reel(x.positions[i * 3 + 1]!)},${reel(x.positions[i * 3 + 2]!)})`).join(",")}))`);
      const idx = Array.from({ length: x.triangles.length / 3 }, (_, k) => `(${x.triangles[k * 3]! + 1},${x.triangles[k * 3 + 1]! + 1},${x.triangles[k * 3 + 2]! + 1})`).join(",");
      const faces = e(`IFCTRIANGULATEDFACESET(#${pts},$,$,(${idx}),$)`);
      peintre.peindre(faces, x.materiau);
      return `#${faces}`;
    });
    const repr = e(`IFCSHAPEREPRESENTATION(#${corps},'Body','Tessellation',(${formes.join(",")}))`);
    const defForme = e(`IFCPRODUCTDEFINITIONSHAPE($,$,(#${repr}))`);
    const placement = e(`IFCLOCALPLACEMENT(#${placementSite},#${axes})`);
    const type = typeDe.get(mesh.id);
    if (type) {
      const mur = e(`IFCWALL('${guidIfc(`objet|${mesh.id}`)}',$,${chaineIfc(mesh.nom)},$,$,#${placement},#${defForme},$,.STANDARD.)`);
      produits.push(mur);
      mursParType.set(type, [...(mursParType.get(type) ?? []), mur]);
    } else produits.push(e(`IFCBUILDINGELEMENTPROXY('${guidIfc(`objet|${mesh.id}`)}',$,${chaineIfc(mesh.nom)},$,$,#${placement},#${defForme},$,.NOTDEFINED.)`));
    credites.set(mesh.id, produits.at(-1)!);
  }
  for (const [id, murs] of [...mursParType].sort(([a], [b]) => a.localeCompare(b))) {
    const t = m.annotations!.typesMurs![id]!;
    const couches = t.couches.map((c) => {
      const matiere = c.nom ? `#${e(`IFCMATERIAL(${chaineIfc(c.nom)},$,$)`)}` : "$";
      return e(`IFCMATERIALLAYER(${matiere},${reel(c.epaisseur)},$,${c.nom ? chaineIfc(c.nom) : "$"},$,$,$)`);
    });
    const jeu = e(`IFCMATERIALLAYERSET((${couches.map((c) => `#${c}`).join(",")}),${chaineIfc(t.nom)},$)`);
    const typeIfc = e(`IFCWALLTYPE('${guidIfc(`type-mur|${id}`)}',$,${chaineIfc(t.nom)},$,$,$,$,$,$,.STANDARD.)`);
    e(`IFCRELASSOCIATESMATERIAL('${guidIfc(`matiere-type|${id}`)}',$,$,$,(#${typeIfc}),#${jeu})`);
    e(`IFCRELDEFINESBYTYPE('${guidIfc(`definit-type|${id}`)}',$,$,$,(${murs.map((x) => `#${x}`).join(",")}),#${typeIfc})`);
  }
  if (produits.length > 0) e(`IFCRELCONTAINEDINSPATIALSTRUCTURE('${guidIfc("contient")}',$,$,$,(${produits.map((p) => `#${p}`).join(",")}),#${site})`);
  ecrireCreditsRelief(m, e, "$", site, credites);
  const contenu = [...entete, ...l, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
  return { contenu, objets: maillages.length, triangles, omis: omisExport(m), nonEtanches: nonEtanchesDe(maillages), nonMesurables: nonMesurablesDe(maillages) };
}
