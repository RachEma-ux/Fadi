/**
 * Export IFC 4.3 (IFC4X3_ADD2, ISO 16739-1:2024) du sous-ensemble de l'annexe C du cahier des charges : écriture
 * directe du fichier STEP (ISO 10303-21) depuis le modèle typé (décision D-013), sans dépendance. Conformité
 * **testée** en CI avec IfcOpenShell, jamais « certifiée » (D-006).
 *
 * Choix d'écriture :
 * - repère : le repère local du projet est le système de coordonnées du fichier ; `IfcMapConversion` le relie au
 *   CRS de la parcelle (`IfcProjectedCRS`, EPSG) par la translation explicite `cadastral = local + origine`, sans
 *   rotation ni échelle ; aucune altitude absolue n'est connue : hauteur orthogonale 0, signalée dans le rapport ;
 * - placements : chaque produit est placé par rapport à son étage ; géométrie en coordonnées de l'étage ;
 * - formes : extrusions paramétriques pour murs (corps plein, vidé par les `IfcOpeningElement`), dalles, poteaux,
 *   pièces ; maillage triangulé (`IfcTriangulatedFaceSet`, issu des maillages purs) pour escaliers, toitures en
 *   pente, solides, garde-corps et composants ;
 * - identités : GlobalId déterministe (empreinte du projet et de l'identifiant Fadi), le même objet garde son
 *   GlobalId d'un export à l'autre ; l'identifiant Fadi est aussi écrit en propriété (`Fadi_Identite`) ;
 * - reproductibilité : l'horodatage du fichier est fourni par l'appelant (instant de la révision exportée).
 */
import { altitudesSommets } from "../altitudes-sommets.js";
import { rampesDeclarees } from "./rampes-declarees.js";
import { referentielDu } from "../commandes/referentiels.js";
import { altimetrieDu } from "../commandes/altimetrie.js";
import { aireNette, facesMur, flecheCorde, hoteOuverture, intersectionSegments, normalise, perp, pointDansPolygone, projectionSurSegment, pointsPolyligne, pointsRenflement, sub, type Vec } from "../geometrie.js";
import { profilBaie } from "../cintres.js";
import { etendueEspace } from "../espaces-volume.js";
import { lireNoyauAscenseur, type MotifNoyauAscenseur } from "../noyaux-ascenseur.js";
import { anneauRetombee, etendueDalle } from "../dalles.js";
import type { Definition, ModeleAtelier, Niveau, Occurrence, OccurrenceQuelconque } from "../modele.js";
import { niveauxOrdonnes } from "../modele.js";
import { libelleProvenance, numerosAssemblages } from "../ontologies/mechanical/references-pieces.js";
import { etendueMur, maillageObjet, releveDalle } from "../projection/maillage.js";
import { designationSection } from "../ontologies/structure/sections.js";
import { longueurBarre } from "../ontologies/structure/geometrie.js";
import { segmentsTrame } from "../ontologies/structure/trame.js";
import { assemblagesSoudes } from "../ontologies/structure/soudures.js";
import { designationBois } from "../ontologies/timber/sections.js";
import { longueurElementBois } from "../ontologies/timber/geometrie.js";
import { developpe, tablePliage } from "../ontologies/sheetmetal/pliage.js";
import { designationReseau } from "../ontologies/mep/sections.js";
import { longueurSegment } from "../ontologies/mep/geometrie.js";
import { connexions as connexionsReseau, portsDe, reseauxConnexes } from "../ontologies/mep/connectivite.js";
import { empreinte } from "../documents/empreinte.js";
import { facesSubdivisees, longueurRampe, nombreProfilsMurRideau, penteRampe, trianglesTerrain } from "../batiment-p2.js";
import { texteAnnotation, texteEtiquette } from "../annotations-fabrication.js";
import { compositionMur, lireCouches } from "../compositions.js";
import { connexionsDuNiveau, polygoneMurRaccorde, raccordMur, type ExtremiteConnexion } from "../raccords.js";
import { corpsMenuiserie } from "../menuiserie.js";
import { contoursArchitecture } from "../blocs-places.js";
import { controleClassesIfc } from "../annexe-c.js";
import { planches } from "../commandes/planches.js";
import { maillagesPlanche } from "@parcours/planche-model";
import { separerParMatiere, stylesDesMatieres } from "./matieres-planche-ifc.js";
import { TOLERANCE_REDUCTEUR, type Point2 } from "../unites.js";
import { RANG_NATIF } from "../import/natif.js";
import { repereRelieAuPlan } from "../import/repere-espace.js";
import { PREUVE_MUR_Q02, signatureMurQ02 } from "../import/qualification-murs.js";

import { escaliersDeclares } from "./escaliers-declares.js";
import { relireLiensIfcAtelier, type DemandeLienIfc, type ObjetLienIfc, type RelectureLienIfc } from "./liens-ifc.js";
import { accord } from "../accord.js";

export const SCHEMA_IFC = "IFC4X3_ADD2";

// --- STEP ---------------------------------------------------------------------------------------------------------

/** Chaîne STEP : apostrophes doublées, barre oblique inverse doublée, hors ASCII en \X2\…\X0\. */
export function chaineStep(t: string): string {
  let out = "";
  let ext = "";
  const vider = () => {
    if (ext) {
      out += `\\X2\\${ext}\\X0\\`;
      ext = "";
    }
  };
  for (const ch of t) {
    const c = ch.codePointAt(0)!;
    if (c >= 0x20 && c <= 0x7e) {
      vider();
      out += ch === "'" ? "''" : ch === "\\" ? "\\\\" : ch;
    } else if (c <= 0xffff) ext += c.toString(16).toUpperCase().padStart(4, "0");
    else {
      // Hors du plan multilingue de base : paire de substitution UTF-16.
      for (const u of String.fromCodePoint(c).split("")) ext += u.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
    }
  }
  vider();
  return `'${out}'`;
}

/** Réel STEP : toujours un point décimal ; arrondi au nanomètre pour la reproductibilité. */
export function reelStep(v: number): string {
  const r = Math.round(v * 1e9) / 1e9;
  if (Object.is(r, -0) || r === 0) return "0.";
  if (Number.isInteger(r)) return `${r}.`;
  const s = String(r);
  if (s.includes("e")) {
    const [m, e] = s.split("e");
    return `${m!.includes(".") ? m : `${m}.`}E${e}`;
  }
  return s;
}

const CARACTERES_GUID = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$";

/** GlobalId IFC (22 caractères, base 64 IFC) déterministe à partir d'une clé. */
export function guidIfc(cle: string): string {
  const hex = [0, 1].map((k) => empreinte(`${k}:${cle}`)).join("");
  let n = BigInt(`0x${hex}`);
  let out = "";
  for (let i = 0; i < 22; i++) {
    out = CARACTERES_GUID[Number(n & 63n)]! + out;
    n >>= 6n;
  }
  // 22 × 6 = 132 bits : le premier caractère ne porte que 2 bits (0–3), comme un GUID compressé IFC.
  return CARACTERES_GUID[Number(BigInt(CARACTERES_GUID.indexOf(out[0]!)) & 3n)]! + out.slice(1);
}

class Step {
  lignes: string[] = [];
  private n = 0;
  ajouter(entite: string): number {
    this.n++;
    this.lignes.push(`#${this.n}=${entite};`);
    return this.n;
  }
}

const ref = (n: number) => `#${n}`;
const liste = (ns: readonly (number | string)[]) => `(${ns.map((x) => (typeof x === "number" ? ref(x) : x)).join(",")})`;
const opt = (t: string | null | undefined) => (t === null || t === undefined || t === "" ? "$" : chaineStep(t));

// --- Rapport ------------------------------------------------------------------------------------------------------

export interface LigneRapportEchange {
  classe: string;
  source: number;
  cible: number;
  ifc: string;
  representation: string;
  remarques: string[];
}

export interface RapportEchange {
  format: "IFC4X3_ADD2";
  sens: "export" | "import";
  classes: LigneRapportEchange[];
  /** Pertes et transformations à connaître (objets omis, propriétés non portées, valeurs écrites par convention). */
  remarques: string[];
  /** Références à réparer au moment de l'échange (cotes, contraintes). */
  aReparer: number;
  /** Qualification de la déclaration native et de son export, jamais déduite d'une zone. */
  noyaux?: RapportNoyauxIfc;
  /** Liens natifs demandés et relus sur le STEP généré pour cette révision, hors BCF. */
  liensIfcNoyaux?: RelectureLienIfc[];
}

type MotifExportNoyau = MotifNoyauAscenseur | "membre-ifc-absent" | "ouverture-ifc-non-resolue";
interface RapportNoyauxIfc {
  etat: "qualifie" | "non-evalue";
  motif?: "aucun-noyau-natif";
  declares: number;
  qualifies: number;
  details: { noyauId: string; etat: "qualifie" | "non-evalue"; tremiesDeclarees: number; tremiesLiees: number; motifs: MotifExportNoyau[] }[];
}

export interface OptionsExportIfc {
  projet: { id: string; nom: string; code: string };
  revision: number;
  /** Horodatage ISO 8601 du fichier (instant de la révision exportée). */
  horodatage: string;
  auteur?: string | null;
}

// --- Export -------------------------------------------------------------------------------------------------------

export function exporterIfc(etat: ModeleAtelier, options: OptionsExportIfc): { contenu: string; rapport: RapportEchange } {
  const s = new Step();
  const cleProjet = options.projet.id;
  const gid = (id: string) => chaineStep(guidIfc(`${cleProjet}|${id}`));
  const lignes = new Map<string, LigneRapportEchange>();
  const remarques = new Set<string>();
  const compter = (classe: string, ifc: string, representation: string, exporte: boolean, remarque?: string) => {
    const cle = JSON.stringify([classe, ifc, representation]);
    const l = lignes.get(cle) ?? { classe, source: 0, cible: 0, ifc, representation, remarques: [] };
    l.source++;
    if (exporte) l.cible++;
    if (remarque && !l.remarques.includes(remarque)) l.remarques.push(remarque);
    lignes.set(cle, l);
  };

  // Unités, contexte, repères.
  const metre = s.ajouter("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)");
  const m2 = s.ajouter("IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)");
  const m3 = s.ajouter("IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)");
  const rad = s.ajouter("IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)");
  const unites = s.ajouter(`IFCUNITASSIGNMENT(${liste([metre, m2, m3, rad])})`);
  const origine3 = s.ajouter("IFCCARTESIANPOINT((0.,0.,0.))");
  const axeZ = s.ajouter("IFCDIRECTION((0.,0.,1.))");
  const axeX = s.ajouter("IFCDIRECTION((1.,0.,0.))");
  const sco = s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(origine3)},${ref(axeZ)},${ref(axeX)})`);
  const contexte = s.ajouter(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ref(sco)},$)`);
  const corps = s.ajouter(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ref(contexte)},$,.MODEL_VIEW.,$)`);
  const axe = s.ajouter(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Axis','Model',*,*,*,*,${ref(contexte)},$,.GRAPH_VIEW.,$)`);
  const emprise = s.ajouter(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('FootPrint','Model',*,*,*,*,${ref(contexte)},$,.MODEL_VIEW.,$)`);
  const annotation = s.ajouter(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Annotation','Plan',*,*,*,*,${ref(contexte)},$,.PLAN_VIEW.,$)`);
  const parcelle = etat.site.parcelle;
  if (parcelle) {
    const crs = s.ajouter(`IFCPROJECTEDCRS(${chaineStep(parcelle.crs)},${chaineStep("Repère cadastral de la parcelle (transmis par l'outil Parcelle)")},$,$,$,$,${ref(metre)})`);
    s.ajouter(`IFCMAPCONVERSION(${ref(contexte)},${ref(crs)},${reelStep(parcelle.origineLocale.x)},${reelStep(parcelle.origineLocale.y)},0.,1.,0.,1.)`);
    remarques.add(`IfcMapConversion : cadastral (${parcelle.crs}) = local + (${parcelle.origineLocale.x} ; ${parcelle.origineLocale.y}), sans rotation ni échelle ; hauteur orthogonale 0 écrite par convention (aucune altitude absolue dans le modèle).`);
  } else remarques.add("Aucune parcelle : pas d'IfcMapConversion, le fichier reste dans le repère local du projet.");

  const projet = s.ajouter(`IFCPROJECT(${gid("projet")},$,${chaineStep(`${options.projet.code} — ${options.projet.nom}`)},$,$,$,$,${liste([contexte])},${ref(unites)})`);
  const placementSite = s.ajouter(`IFCLOCALPLACEMENT($,${ref(sco)})`);
  // Emprise de la parcelle sur le site (repère local).
  let repSite = "$";
  if (parcelle) {
    const pts = parcelle.sommets.map((v) => s.ajouter(`IFCCARTESIANPOINT((${reelStep(v.cadastral.x - parcelle.origineLocale.x)},${reelStep(v.cadastral.y - parcelle.origineLocale.y)}))`));
    const poly = s.ajouter(`IFCPOLYLINE(${liste([...pts, pts[0]!])})`);
    const r = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(emprise)},'FootPrint','Curve2D',${liste([poly])})`);
    repSite = ref(s.ajouter(`IFCPRODUCTDEFINITIONSHAPE($,$,${liste([r])})`));
  }
  // RefElevation (D-067) : altitude absolue de la cote locale 0, seulement si elle est déclarée.
  const altimetrie = altimetrieDu(etat);
  const site = s.ajouter(`IFCSITE(${gid("site")},$,${chaineStep(parcelle ? `Parcelle (${parcelle.crs})` : "Site")},$,$,${ref(placementSite)},${repSite},$,.ELEMENT.,$,$,${altimetrie ? reelStep(altimetrie.altitude) : "$"},$,$)`);
  if (altimetrie) remarques.add(`Altitude de référence du site : ${altimetrie.altitude} m (${altimetrie.systeme}, déclarée ; source : ${altimetrie.source}).`);
  const placementBat = s.ajouter(`IFCLOCALPLACEMENT(${ref(placementSite)},${ref(sco)})`);
  const batiment = s.ajouter(`IFCBUILDING(${gid("batiment")},$,${chaineStep(options.projet.nom || "Bâtiment")},$,$,${ref(placementBat)},$,$,.ELEMENT.,$,$,$)`);
  s.ajouter(`IFCRELAGGREGATES(${gid("rel-projet-site")},$,$,$,${ref(projet)},${liste([site])})`);
  s.ajouter(`IFCRELAGGREGATES(${gid("rel-site-batiment")},$,$,$,${ref(site)},${liste([batiment])})`);

  // Étages.
  const niveaux = niveauxOrdonnes(etat);
  const etages = new Map<string, { id: number; placement: number; niveau: Niveau }>();
  for (const n of niveaux) {
    const p = s.ajouter(`IFCCARTESIANPOINT((0.,0.,${reelStep(n.elevation)}))`);
    const a = s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(p)},$,$)`);
    const placement = s.ajouter(`IFCLOCALPLACEMENT(${ref(placementBat)},${ref(a)})`);
    const id = s.ajouter(`IFCBUILDINGSTOREY(${gid(`niveau|${n.id}`)},$,${chaineStep(n.nom)},$,$,${ref(placement)},$,$,.ELEMENT.,${reelStep(n.elevation)})`);
    etages.set(n.id, { id, placement, niveau: n });
    compter("niveau", "IfcBuildingStorey", "—", true);
  }
  if (etages.size) s.ajouter(`IFCRELAGGREGATES(${gid("rel-batiment-etages")},$,$,$,${ref(batiment)},${liste([...etages.values()].map((e) => e.id))})`);

  const contenus = new Map<number, number[]>();
  const contenir = (niveauId: string | null, produit: number) => {
    const e = niveauId ? etages.get(niveauId) : undefined;
    const cle = e ? e.id : batiment;
    const l = contenus.get(cle) ?? [];
    l.push(produit);
    contenus.set(cle, l);
  };
  const psets: { objets: number[]; nom: string; proprietes: string[] }[] = [];
  const pset = (objet: number, nom: string, proprietes: (string | null)[]) => {
    const props = proprietes.filter((x): x is string => !!x);
    if (props.length) psets.push({ objets: [objet], nom, proprietes: props });
  };
  const prop = (nom: string, valeur: string) => s.ajouter(`IFCPROPERTYSINGLEVALUE(${chaineStep(nom)},$,${valeur},$)`);
  const label = (v: string) => `IFCLABEL(${chaineStep(v)})`;
  const texte = (v: string) => `IFCTEXT(${chaineStep(v)})`;
  const identite = (n: number, o: OccurrenceQuelconque) =>
    pset(n, "Fadi_Identite", [
      String(prop("Identifiant", `IFCIDENTIFIER(${chaineStep(o.id)})`)),
      o.calqueId ? String(prop("Calque", label(etat.calques[o.calqueId]?.nom ?? o.calqueId))) : null,
      o.phase ? String(prop("Phase", label(o.phase))) : null,
      o.definitionId && etat.definitions[o.definitionId] ? String(prop("Type", label(etat.definitions[o.definitionId]!.nom))) : null,
    ].map((x) => (x ? `#${x}` : null)));

  const placementDe = (niveauId: string | null) => {
    const e = niveauId ? etages.get(niveauId) : undefined;
    return s.ajouter(`IFCLOCALPLACEMENT(${ref(e ? e.placement : placementBat)},${ref(sco)})`);
  };
  const z0 = (niveauId: string | null) => (niveauId ? (etat.niveaux[niveauId]?.elevation ?? 0) : 0);
  const pt3 = (x: number, y: number, z: number) => s.ajouter(`IFCCARTESIANPOINT((${reelStep(x)},${reelStep(y)},${reelStep(z)}))`);
  const dir3 = (x: number, y: number, z: number) => s.ajouter(`IFCDIRECTION((${reelStep(x)},${reelStep(y)},${reelStep(z)}))`);
  const polyligne2 = (pts: readonly Vec[], fermer: boolean) => {
    const ids = pts.map((p) => s.ajouter(`IFCCARTESIANPOINT((${reelStep(p.x)},${reelStep(p.y)}))`));
    return s.ajouter(`IFCPOLYLINE(${liste(fermer ? [...ids, ids[0]!] : ids)})`);
  };
  const forme = (reps: number[]) => s.ajouter(`IFCPRODUCTDEFINITIONSHAPE($,$,${liste(reps)})`);
  /** Extrusion verticale d'un contour (repère de l'étage), de z à z + h. */
  const extrusionContour = (contour: readonly Vec[], trous: readonly (readonly Vec[])[], z: number, h: number) => {
    const ext = polyligne2(contour, true);
    const profil = trous.length ? s.ajouter(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${ref(ext)},${liste(trous.map((t) => polyligne2(t, true)))})`) : s.ajouter(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${ref(ext)})`);
    const position = s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(0, 0, z))},$,$)`);
    return s.ajouter(`IFCEXTRUDEDAREASOLID(${ref(profil)},${ref(position)},${ref(axeZ)},${reelStep(h)})`);
  };
  /** Boîte orientée : origine, direction u dans le plan, abscisses [s0, s1], décalages [o0, o1], hauteurs [za, zb]. */
  const boite = (o: Vec, u: Vec, s0: number, s1: number, o0: number, o1: number, za: number, zb: number) => {
    const centre = s.ajouter(`IFCCARTESIANPOINT((${reelStep((s0 + s1) / 2)},${reelStep((o0 + o1) / 2)}))`);
    const pos2 = s.ajouter(`IFCAXIS2PLACEMENT2D(${ref(centre)},$)`);
    const profil = s.ajouter(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${ref(pos2)},${reelStep(s1 - s0)},${reelStep(o1 - o0)})`);
    const position = s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(o.x, o.y, za))},${ref(axeZ)},${ref(dir3(u.x, u.y, 0))})`);
    return s.ajouter(`IFCEXTRUDEDAREASOLID(${ref(profil)},${ref(position)},${ref(axeZ)},${reelStep(zb - za)})`);
  };
  /**
   * Profil d'élévation (s le long de `u`, z) extrudé à travers l'épaisseur, des décalages o0 à o1 selon perp(u)
   * (baies cintrées, D-141) : repère local X = u, Z = −perp(u), donc Y = haut.
   */
  const extrusionElevation = (o: Vec, u: Vec, profil: readonly { s: number; z: number }[], o0: number, o1: number) => {
    const n = perp(u);
    const prof = s.ajouter(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${ref(polyligne2(profil.map((q) => ({ x: q.s, y: q.z })), true))})`);
    const position = s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(o.x + n.x * o1, o.y + n.y * o1, 0))},${ref(dir3(-n.x, -n.y, 0))},${ref(dir3(u.x, u.y, 0))})`);
    return s.ajouter(`IFCEXTRUDEDAREASOLID(${ref(prof)},${ref(position)},${ref(axeZ)},${reelStep(o1 - o0)})`);
  };
  const corpsSolide = (items: number[]) => s.ajouter(`IFCSHAPEREPRESENTATION(${ref(corps)},'Body','SweptSolid',${liste(items)})`);
  // Créé seulement pour les trémies LOD-6 valides ; un fichier sans noyau conserve ses entités/numéros.
  let contexteReference: number | undefined;
  const creerContexteReference = () => contexteReference ??= s.ajouter(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Reference','Model',*,*,*,*,${ref(contexte)},$,.MODEL_VIEW.,$)`);
  type MeshIfc = { positions: ArrayLike<number>; indices: ArrayLike<number> };
  /** Maillage pur → IfcTriangulatedFaceSet en coordonnées de l'étage. */
  const representationMaille = (m: MeshIfc | null, dz: number, identifiant: "Body" | "Reference" = "Body"): number | null => {
    if (!m || !m.indices.length) return null;
    const coords: string[] = [];
    for (let i = 0; i < m.positions.length; i += 3) coords.push(`(${reelStep(m.positions[i]!)},${reelStep(m.positions[i + 1]!)},${reelStep(m.positions[i + 2]! - dz)})`);
    const liste3 = s.ajouter(`IFCCARTESIANPOINTLIST3D((${coords.join(",")}),$)`);
    const tri: string[] = [];
    for (let k = 0; k < m.indices.length; k += 3) tri.push(`(${m.indices[k]! + 1},${m.indices[k + 1]! + 1},${m.indices[k + 2]! + 1})`);
    const fs = s.ajouter(`IFCTRIANGULATEDFACESET(${ref(liste3)},$,$,(${tri.join(",")}),$)`);
    const sousContexte = identifiant === "Body" ? corps : creerContexteReference();
    return s.ajouter(`IFCSHAPEREPRESENTATION(${ref(sousContexte)},'${identifiant}','Tessellation',${liste([fs])})`);
  };
  const corpsMaille = (o: OccurrenceQuelconque, identifiant: "Body" | "Reference" = "Body") =>
    representationMaille(maillageObjet(etat, o), z0(o.niveauId), identifiant);

  // Types de murs.
  const typesMur = new Map<string, number>();
  const definitionsMur = Object.values(etat.definitions).filter((d: Definition) => d.classe === "mur").sort((a, b) => (a.id < b.id ? -1 : 1));
  // Compositions (D-026) : un IfcMaterialLayerSet par type de mur composé, associé au type et aux murs cohérents.
  const materiauxIfc = new Map<string, number>();
  const materiauIfc = (nom: string) => {
    let id = materiauxIfc.get(nom);
    if (id === undefined) {
      id = s.ajouter(`IFCMATERIAL(${chaineStep(nom)},$,$)`);
      materiauxIfc.set(nom, id);
    }
    return id;
  };
  const jeuxCouches = new Map<string, number>();
  const associationsMateriau = new Map<number, number[]>();
  for (const d of definitionsMur) {
    const t = s.ajouter(`IFCWALLTYPE(${gid(`type|${d.id}`)},$,${chaineStep(d.nom)},$,$,$,$,$,$,${d.id === "cloison" ? ".PARTITIONING." : ".STANDARD."})`);
    typesMur.set(d.id, t);
    let couches: ReturnType<typeof lireCouches> = null;
    try {
      couches = lireCouches(d.params["couches"]);
    } catch {
      couches = null;
    }
    if (couches) {
      const ids = couches.map((c) => s.ajouter(`IFCMATERIALLAYER(${ref(materiauIfc(c.materiau))},${reelStep(c.epaisseur.value)},${c.fonction === "lame-air" ? ".T." : "$"},${chaineStep(c.materiau)},$,${c.fonction ? chaineStep(c.fonction) : "$"},$)`));
      const jeu = s.ajouter(`IFCMATERIALLAYERSET(${liste(ids)},${chaineStep(d.nom)},$)`);
      jeuxCouches.set(d.id, jeu);
      associationsMateriau.set(jeu, [t]);
    }
  }
  const typage = new Map<number, number[]>();

  const objets = (Object.values(etat.objets) as OccurrenceQuelconque[]).sort((a, b) => (a.id < b.id ? -1 : 1));
  const produits = new Map<string, number>();
  const { escaliers, motifs: motifsEscaliers } = escaliersDeclares(etat);
  /** Foulée déclarée d'un escalier, dans les propriétés communes du standard ; ce qui n'est pas renseigné n'est pas écrit. */
  const foulee = ({ contremarches, marches, hauteurAFranchir }: Occurrence<"escalier">["params"]): (string | null)[] => [
    contremarches ? `#${prop("NumberOfRiser", `IFCCOUNTMEASURE(${contremarches})`)}` : null,
    marches ? `#${prop("NumberOfTreads", `IFCCOUNTMEASURE(${marches})`)}` : null,
    contremarches ? `#${prop("RiserHeight", `IFCPOSITIVELENGTHMEASURE(${reelStep(hauteurAFranchir.value / contremarches)})`)}` : null,
  ];
  const rampes = rampesDeclarees(objets);
  const partiesRampe = new Map(rampes.flatMap((r) => r.parties.map((p) => [p.id, p] as const)));
  const voleesReunies = new Set(escaliers.flatMap((e) => e.volees.map((v) => v.id)));
  const ouverturesParMur = new Map<string, Occurrence<"porte" | "fenetre" | "ouverture">[]>();
  for (const o of objets) if (o.classe === "porte" || o.classe === "fenetre" || o.classe === "ouverture") ouverturesParMur.set(o.params.murHoteId, [...(ouverturesParMur.get(o.params.murHoteId) ?? []), o]);
  const espacesParId = new Map<string, number>();
  const espacesParEtage = new Map<string, number[]>();

  const reservationsAVider: { o: Occurrence<"reservation">; id: number }[] = [];
  const reservations = objets.filter((o): o is Occurrence<"reservation"> => o.classe === "reservation");
  const reservationsParHote = new Map<string, Occurrence<"reservation">[]>();
  for (const o of reservations) if (o.params.hoteId) {
    const listeHote = reservationsParHote.get(o.params.hoteId) ?? [];
    listeHote.push(o);
    reservationsParHote.set(o.params.hoteId, listeHote);
  }
  type TremieIfc = ReturnType<typeof lireNoyauAscenseur>["tremies"][number] & { cle: string; reservationId?: string };
  const noyaux = new Map<string, { membres: string[]; tremies: TremieIfc[]; evalue: boolean; nonEvalues: string[]; motifs: MotifNoyauAscenseur[] }>();
  const reservationsReference = new Set<string>();
  for (const o of objets) if (o.classe === "noyau:ascenseur") {
    const lecture = lireNoyauAscenseur(etat, o);
    const l: NonNullable<ReturnType<typeof noyaux.get>> = { membres: [], tremies: [], evalue: lecture.evalue, nonEvalues: [], motifs: lecture.motifs };
    noyaux.set(o.id, l);
    if (!lecture.evalue || !lecture.gaine) continue;
    l.membres = [lecture.gaine.id, ...lecture.murs.map((m) => m.id)];
    for (const t of lecture.tremies) {
      const cle = JSON.stringify([t.dalle.id, t.empreinteContour]);
      const proches = (reservationsParHote.get(t.dalle.id) ?? []).filter((res) => contoursEnConflit(res.params.contour, t.contour));
      if (!proches.length) {
        l.tremies.push({ ...t, cle });
        continue;
      }
      const res = proches.length === 1 ? proches[0] : undefined;
      const ed = etendueDalle(t.dalle.params);
      // Seule une réservation accordée portant exactement le même volume réutilise le GlobalId natif.
      if (res && res.niveauId === t.dalle.niveauId && res.params.statut === "accordee" && !res.params.trous.length
        && !t.dalle.params.pente && res.params.z === ed.bas && res.params.hauteur.value === t.dalle.params.epaisseur.value
        && contoursIdentiques(res.params.contour, t.contour)) {
        reservationsReference.add(res.id);
        l.tremies.push({ ...t, cle, reservationId: res.id });
      } else l.nonEvalues.push(t.dalle.id);
    }
  }
  const numerosAsm = numerosAssemblages(etat);
  for (const o of objets) {
    const nom = ("nom" in o.params && typeof o.params.nom === "string" && o.params.nom) || null;
    switch (o.classe) {
      case "mur": {
        const { a, b, epaisseur, alignement } = o.params;
        const L = Math.hypot(b.x - a.x, b.y - a.y);
        const u = normalise(sub(b, a));
        const n = perp(u);
        const f = facesMur(a, b, epaisseur.value, alignement);
        const oG = (f.gauche[0].x - a.x) * n.x + (f.gauche[0].y - a.y) * n.y;
        const oD = (f.droite[0].x - a.x) * n.x + (f.droite[0].y - a.y) * n.y;
        const reps: number[] = [];
        const etendue = etendueMur(etat, o);
        // Corps d'abord (représentation lue par défaut par la plupart des visualiseurs), axe ensuite.
        // Repère propre au mur (D-030) : origine en a, X le long de l'axe, Y vers la face gauche — l'axe, le corps et
        // l'usage des couches (`IfcMaterialLayerSetUsage`, AXIS2) s'y écrivent.
        const versLocal = (q: Vec): Vec => ({ x: (q.x - a.x) * u.x + (q.y - a.y) * u.y, y: (q.x - a.x) * n.x + (q.y - a.y) * n.y });
        const etage = o.niveauId ? etages.get(o.niveauId) : undefined;
        const placementMur = s.ajouter(`IFCLOCALPLACEMENT(${ref(etage ? etage.placement : placementBat)},${ref(s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(a.x, a.y, 0))},${ref(axeZ)},${ref(dir3(u.x, u.y, 0))})`))})`);
        // Raccords (D-023) : un mur dont une extrémité est raccordée est extrudé depuis son contour raccordé.
        const raccord = raccordMur(etat, o);
        const raccorde = !!o.params.renflement || (!!raccord && (Math.abs(raccord.gauche[0]) > 1e-9 || Math.abs(raccord.droite[0]) > 1e-9 || Math.abs(raccord.gauche[1] - L) > 1e-9 || Math.abs(raccord.droite[1] - L) > 1e-9 || !!raccord.pointes?.some((x) => x)));
        if (etendue) reps.push(corpsSolide([raccorde ? extrusionContour(polygoneMurRaccorde(etat, o).map(versLocal), [], etendue[0] - z0(o.niveauId), etendue[1] - etendue[0]) : boite({ x: 0, y: 0 }, { x: 1, y: 0 }, 0, L, Math.min(oG, oD), Math.max(oG, oD), etendue[0] - z0(o.niveauId), etendue[1] - z0(o.niveauId))]));
        // Axe : segment, ou arc discrétisé pour un mur courbe (D-086).
        reps.push(s.ajouter(`IFCSHAPEREPRESENTATION(${ref(axe)},'Axis','Curve2D',${liste([polyligne2(o.params.renflement ? [a, ...pointsRenflement(a, b, o.params.renflement, 5)].map(versLocal) : [{ x: 0, y: 0 }, { x: L, y: 0 }], false)])})`));
        const id = s.ajouter(`IFCWALL(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementMur)},${ref(forme(reps))},$,${o.definitionId === "cloison" ? ".PARTITIONING." : ".STANDARD."})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Pset_WallCommon", [`#${prop("IsExternal", `IFCBOOLEAN(${o.params.exterieur ? ".T." : ".F."})`)}`]);
        if (o.definitionId && typesMur.has(o.definitionId)) typage.set(typesMur.get(o.definitionId)!, [...(typage.get(typesMur.get(o.definitionId)!) ?? []), id]);
        const composition = compositionMur(etat, o);
        if (composition && composition.coherente && jeuxCouches.has(composition.typeId)) {
          // Usage des couches : de la face gauche (décalage oG sur Y local) vers la face droite (sens négatif de Y).
          const usage = s.ajouter(`IFCMATERIALLAYERSETUSAGE(${ref(jeuxCouches.get(composition.typeId)!)},.AXIS2.,.NEGATIVE.,${reelStep(oG)},$)`);
          associationsMateriau.set(usage, [id]);
        } else if (composition && !composition.coherente) remarques.add(`Mur ${o.id} : épaisseur différente de la composition du type « ${composition.typeNom} » (écart ${Math.round(composition.ecart * 1000)} mm) : couches non écrites.`);
        compter("mur", "IfcWall", etendue ? "Axis + SweptSolid (corps plein vidé par les ouvertures)" : "Axis", true, etendue ? undefined : "mur sans hauteur : axe seul, sans volume (hauteur non évaluée)");
        // Ouvertures hébergées : vide + élément de remplissage.
        for (const ouv of ouvertesTriees(ouverturesParMur.get(o.id) ?? [])) {
          // Mur courbe (D-095) : vide et remplissage dans le repère tangent à l'axe au centre de l'ouverture ; le vide
          // déborde de la flèche de la corde pour traverser tout le mur.
          const v = hoteOuverture(o.params, ouv.params.position, ouv.params.largeur.value);
          const va = v.a;
          const vu = normalise(sub(v.b, v.a));
          const vn = perp(vu);
          const c = v.position * Math.hypot(v.b.x - v.a.x, v.b.y - v.a.y);
          const w = ouv.params.largeur.value;
          const zb = (etendue?.[0] ?? z0(o.niveauId)) - z0(o.niveauId) + (ouv.params.allege?.value ?? 0);
          const marge = 0.01 + (o.params.renflement ? flecheCorde(o.params, ouv.params.largeur.value) : 0);
          const cintre = ouv.params.cintre;
          const profilEn = (s0: number) => profilBaie(cintre, w, ouv.params.hauteur.value).map((q) => ({ s: s0 + q.s, z: zb + q.z }));
          const vide = cintre ? extrusionElevation(va, vu, profilEn(c - w / 2), Math.min(oG, oD) - marge, Math.max(oG, oD) + marge) : boite(va, vu, c - w / 2, c + w / 2, Math.min(oG, oD) - marge, Math.max(oG, oD) + marge, zb, zb + ouv.params.hauteur.value);
          const ouverture = s.ajouter(`IFCOPENINGELEMENT(${gid(`vide|${ouv.id}`)},$,${chaineStep(`Vide ${ouv.params.repere ?? ouv.id}`)},$,$,${ref(placementDe(o.niveauId))},${ref(forme([corpsSolide([vide])]))},$,.OPENING.)`);
          s.ajouter(`IFCRELVOIDSELEMENT(${gid(`rel-vide|${ouv.id}`)},$,$,$,${ref(id)},${ref(ouverture)})`);
          if (ouv.classe === "ouverture") {
            produits.set(ouv.id, ouverture);
            compter("ouverture", "IfcOpeningElement", "SweptSolid", true);
            continue;
          }
          const ep = ouv.classe === "porte" ? 0.04 : 0.03;
          const centre = (oG + oD) / 2;
          const classeIfc = ouv.classe === "porte" ? "IFCDOOR" : "IFCWINDOW";
          let placementRemplissage: number;
          let panneau: number;
          let operation = "$";
          let operationLibre = "$";
          const ouvrant = ouv.classe === "porte" ? ouv.params.ouvrant : null;
          if (ouvrant) {
            // Sens renseigné (D-037) : repère propre à la porte, Y dans le sens d'ouverture, X le long de la baie ;
            // gauche / droite « vu dans le sens +Y » (IfcDoorTypeOperationEnum) : charnière du côté de X minimal → LEFT.
            const y = ouvrant.cote === "gauche" ? vn : { x: -vn.x, y: -vn.y };
            const x = { x: y.y, y: -y.x };
            const sCharniere = ouvrant.charniere === "debut" ? c - w / 2 : c + w / 2;
            const sAutre = ouvrant.charniere === "debut" ? c + w / 2 : c - w / 2;
            const surAxe = (sv: number) => ({ x: va.x + vu.x * sv + vn.x * centre, y: va.y + vu.y * sv + vn.y * centre });
            const pc = surAxe(sCharniere);
            const pa = surAxe(sAutre);
            const gaucheVu = (pa.x - pc.x) * x.x + (pa.y - pc.y) * x.y > 0; // l'autre tableau du côté +X : charnière à gauche
            const origine = gaucheVu ? pc : pa;
            operation = ouvrant.type === "double" ? ".DOUBLE_DOOR_SINGLE_SWING." : ouvrant.type === "coulissante" ? (gaucheVu ? ".SLIDING_TO_LEFT." : ".SLIDING_TO_RIGHT.") : ouvrant.type === "pliante" ? (gaucheVu ? ".FOLDING_TO_LEFT." : ".FOLDING_TO_RIGHT.") : ouvrant.type === "pivotante" ? ".USERDEFINED." : gaucheVu ? ".SINGLE_SWING_LEFT." : ".SINGLE_SWING_RIGHT.";
            // Pivotante (D-152) : pas de valeur IFC dédiée, type libre nommé.
            if (ouvrant.type === "pivotante") operationLibre = chaineStep("PIVOTING");
            const etage = o.niveauId ? etages.get(o.niveauId) : undefined;
            placementRemplissage = s.ajouter(`IFCLOCALPLACEMENT(${ref(etage ? etage.placement : placementBat)},${ref(s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(origine.x, origine.y, 0))},${ref(axeZ)},${ref(dir3(x.x, x.y, 0))})`))})`);
            panneau = cintre ? extrusionElevation({ x: 0, y: 0 }, { x: 1, y: 0 }, profilEn(0), -ep / 2, ep / 2) : boite({ x: 0, y: 0 }, { x: 1, y: 0 }, 0, w, -ep / 2, ep / 2, zb, zb + ouv.params.hauteur.value);
          } else {
            panneau = cintre ? extrusionElevation(va, vu, profilEn(c - w / 2), centre - ep / 2, centre + ep / 2) : boite(va, vu, c - w / 2, c + w / 2, centre - ep / 2, centre + ep / 2, zb, zb + ouv.params.hauteur.value);
            placementRemplissage = placementDe(o.niveauId);
          }
          // Menuiserie paramétrée (D-101) : corps en dormant, montants et vitrages au lieu du panneau simple.
          const menuiserie = ouv.classe === "fenetre" || ouv.classe === "porte" ? ouv.params.menuiserie : null;
          // Porte à sens renseigné : placement propre à la porte, le corps détaillé n'y est pas réécrit (panneau seul).
          // Baie cintrée (D-141) : panneau au profil de la baie, la menuiserie détaillée n'y est pas réécrite.
          const corps = menuiserie && !ouvrant && !cintre ? corpsMenuiserie(w, ouv.params.hauteur.value, menuiserie, ep, ouv.classe === "porte").map((k) => boite(va, vu, c - w / 2 + k.s0, c - w / 2 + k.s1, centre - k.e / 2, centre + k.e / 2, zb + k.z0, zb + k.z1)) : [panneau];
          const remplissage = s.ajouter(`${classeIfc}(${gid(ouv.id)},$,${opt(ouv.params.repere ?? ouv.id)},$,$,${ref(placementRemplissage)},${ref(forme([corpsSolide(corps)]))},${opt(ouv.params.repere)},${reelStep(ouv.params.hauteur.value)},${reelStep(w)},${ouv.classe === "porte" ? ".DOOR." : ".WINDOW."},${operation},${operationLibre})`);
          s.ajouter(`IFCRELFILLSELEMENT(${gid(`rel-remplit|${ouv.id}`)},$,$,$,${ref(ouverture)},${ref(remplissage)})`);
          produits.set(ouv.id, remplissage);
          contenir(o.niveauId, remplissage);
          identite(remplissage, ouv);
          if (menuiserie) {
            // Valeurs saisies seulement (D-101) : rien n'est écrit pour ce qui n'est pas renseigné.
            const lg = (v: number) => `IFCPOSITIVELENGTHMEASURE(${reelStep(v)})`;
            pset(remplissage, "Fadi_Menuiserie", [
              menuiserie.dormant ? `#${prop("DormantLargeurProfil", lg(menuiserie.dormant.largeur.value))}` : null,
              menuiserie.dormant ? `#${prop("DormantProfondeur", lg(menuiserie.dormant.epaisseur.value))}` : null,
              menuiserie.vitrage ? `#${prop("VitrageEpaisseur", lg(menuiserie.vitrage.epaisseur.value))}` : null,
              menuiserie.vitrage?.composition ? `#${prop("VitrageComposition", label(menuiserie.vitrage.composition))}` : null,
              menuiserie.vantaux ? `#${prop("Vantaux", `IFCCOUNTMEASURE(${menuiserie.vantaux})`)}` : null,
              menuiserie.seuil ? `#${prop("Seuil", lg(menuiserie.seuil.value))}` : null,
              ouv.classe === "porte" ? `#${prop("PorteFenetre", `IFCBOOLEAN(${menuiserie.vitrage ? ".T." : ".F."})`)}` : null,
            ]);
          }
          compter(ouv.classe, ouv.classe === "porte" ? "IfcDoor" : "IfcWindow", "SweptSolid (panneau) + IfcOpeningElement", true, ouv.classe === "porte" && !ouvrant ? "sens d'ouverture non renseigné : OperationType non écrit" : undefined);
        }
        break;
      }
      case "porte":
      case "fenetre":
      case "ouverture":
        if (!etat.objets[o.params.murHoteId]) compter(o.classe, o.classe === "porte" ? "IfcDoor" : o.classe === "fenetre" ? "IfcWindow" : "IfcOpeningElement", "—", false, "mur hôte introuvable : omise");
        break; // écrites avec leur mur hôte
      case "dalle": {
        // Dalle inclinée (D-140) : maillage (tessellation) ; sinon extrusion du contour.
        // Sens de l'épaisseur et retombée de rive (D-144) : deux extrusions dans le même corps.
        const ed = etendueDalle(o.params);
        const anneau = anneauRetombee(o.params);
        const rep = o.params.pente ? corpsMaille(o) : corpsSolide([extrusionContour(o.params.contour, o.params.trous, ed.bas, o.params.epaisseur.value), ...(anneau && o.params.retombee ? [extrusionContour(anneau.contour, [anneau.interieur], ed.bas - o.params.retombee.hauteur.value, o.params.retombee.hauteur.value)] : [])]);
        const id = s.ajouter(`IFCSLAB(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.FLOOR.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        compter("dalle", "IfcSlab (FLOOR)", o.params.pente ? "Tessellation" : "SweptSolid", true);
        break;
      }
      case "toiture": {
        const enPente = o.params.type !== "plate" && !!o.params.pente;
        const rep = enPente ? corpsMaille(o) : corpsSolide([extrusionContour(o.params.contour, o.params.trous, o.params.decalageBase.value, o.params.epaisseur.value)]);
        const dalle = s.ajouter(`IFCSLAB(${gid(`pan|${o.id}`)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.ROOF.)`);
        const toit = s.ajouter(`IFCROOF(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},$,$,${o.params.type === "bipente" ? ".GABLE_ROOF." : o.params.type === "monopente" ? ".SHED_ROOF." : ".FLAT_ROOF."})`);
        s.ajouter(`IFCRELAGGREGATES(${gid(`rel-toit|${o.id}`)},$,$,$,${ref(toit)},${liste([dalle])})`);
        produits.set(o.id, toit);
        contenir(o.niveauId, toit);
        identite(toit, o);
        if (o.params.pente) pset(toit, "Pset_RoofCommon", [`#${prop("Reference", label(`${o.params.type} ${o.params.pente.value}°`))}`]);
        compter("toiture", "IfcRoof + IfcSlab (ROOF)", enPente ? "Tessellation" : "SweptSolid", true, o.params.type !== "plate" && !o.params.pente ? "pente non renseignée : écrite plate" : undefined);
        break;
      }
      case "escalier":
      case "solide":
      case "garde-corps":
      case "bloc-occurrence": {
        const def = o.classe === "bloc-occurrence" && o.definitionId ? etat.definitions[o.definitionId] : undefined;
        if (o.classe === "bloc-occurrence" && def?.classe !== "composant") {
          compter("bloc-occurrence", "—", "—", false, "bloc de dessin 2D : omis (le DXF des vues le porte)");
          break;
        }
        if (o.classe === "escalier" && o.params.referencePlanSeulement) {
          compter("escalier", "—", "—", false, `renvoi de plan ${o.id} : rappel d'une volée d'un autre étage, sans corps, non écrit`);
          break;
        }
        const rep = corpsMaille(o);
        const partie = o.classe === "solide" ? partiesRampe.get(o.id) : undefined;
        if (o.classe === "solide" && partie) {
          // Partie d'une rampe que la source déclare comme telle : portée par son IfcRamp (écrit plus bas).
          const palier = partie.pente === 0;
          const id = s.ajouter(`${palier ? "IFCSLAB" : "IFCRAMPFLIGHT"}(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(o.params.role)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${palier ? ".LANDING." : ".STRAIGHT."})`);
          produits.set(o.id, id);
          identite(id, o);
          pset(id, "Fadi_Solide", [`#${prop("Role", label(o.params.role))}`]);
          if (!palier) pset(id, "Fadi_Rampe", [`#${prop("Pente", `IFCREAL(${reelStep(partie.pente)})`)}`]);
          compter("rampe", palier ? "IfcSlab.LANDING" : "IfcRampFlight", rep ? "Tessellation" : "—", true, "rampe déclarée par la source : volées et paliers réunis sous un IfcRamp ; pente dérivée (%) en Fadi_Rampe, jamais comparée à une règle");
          break;
        }
        const gardeRampe = o.classe === "solide" && o.params.role === "ramp-guard";
        if (o.classe === "escalier" && voleesReunies.has(o.id)) {
          // Volée d'un escalier déclaré : portée par son IfcStair (écrit plus bas), pas directement par l'étage.
          const { contremarches, marches, hauteurAFranchir } = o.params;
          const id = s.ajouter(`IFCSTAIRFLIGHT(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${contremarches || "$"},${marches || "$"},${contremarches ? reelStep(hauteurAFranchir.value / contremarches) : "$"},$,.STRAIGHT.)`);
          produits.set(o.id, id);
          identite(id, o);
          // Mêmes propriétés que pour une volée seule : le retour dans l'Atelier lit les jeux, pas les attributs de l'entité.
          pset(id, "Pset_StairFlightCommon", foulee(o.params));
          compter("escalier", "IfcStair + IfcStairFlight", rep ? "Tessellation" : "—", true, "volées d'un même escalier (départ, groupe et arrivée déclarés) réunies sous un IfcStair");
          break;
        }
        const classeIfc = o.classe === "escalier" ? "IFCSTAIR" : o.classe === "garde-corps" || gardeRampe ? "IFCRAILING" : "IFCBUILDINGELEMENTPROXY";
        const type = o.classe === "escalier" ? ".NOTDEFINED." : o.classe === "garde-corps" || gardeRampe ? ".GUARDRAIL." : ".NOTDEFINED.";
        const id = s.ajouter(`${classeIfc}(${gid(o.id)},$,${opt(nom ?? (def ? def.nom : o.id))},$,${o.classe === "solide" ? chaineStep(o.params.role) : "$"},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${type})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        if (o.classe === "escalier")
          pset(id, "Pset_StairCommon", foulee(o.params));
        if (o.classe === "solide") pset(id, "Fadi_Solide", [`#${prop("Role", label(o.params.role))}`]);
        if (o.classe === "garde-corps") pset(id, "Fadi_GardeCorps", [`#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}`, `#${prop("Remplissage", label(o.params.remplissage))}`]);
        if (def) {
          const pd = def.params as { proprietes?: Record<string, { valeur: unknown; unite: string | null }>; classification?: string | null };
          pset(id, "Fadi_Composant", [
            `#${prop("Definition", label(def.nom))}`,
            `#${prop("Version", `IFCINTEGER(${def.version})`)}`,
            `#${prop("Classification", label(pd.classification ?? "non classé"))}`,
            ...Object.entries(pd.proprietes ?? {}).map(([k, v]) => `#${prop(k, typeof v.valeur === "number" ? `IFCREAL(${reelStep(v.valeur)})` : typeof v.valeur === "boolean" ? `IFCBOOLEAN(${v.valeur ? ".T." : ".F."})` : label(String(v.valeur)))}`),
          ]);
        }
        const libelle = o.classe === "escalier" ? "IfcStair" : o.classe === "garde-corps" || gardeRampe ? "IfcRailing" : "IfcBuildingElementProxy";
        compter(o.classe, libelle, rep ? "Tessellation" : "—", true, rep ? (gardeRampe ? "garde-corps de rampe déclaré par la source : IfcRailing .GUARDRAIL." : o.classe === "solide" ? "rôle porté par ObjectType et Fadi_Solide.Role (jamais reclassé)" : motifsEscaliers.get(o.id)) : o.classe === "solide" && altitudesSommets(o) === "non-evaluees" ? "sans volume (altitudes des sommets non évaluées) : sans représentation" : "sans volume (hauteur non renseignée) : sans représentation");
        break;
      }
      case "solide-exact": {
        // Solide exact (P2-1) : proxy tessellé depuis le maillage dérivé du brep ; moteur, version, empreinte et volume
        // en propriétés (la géométrie canonique B-rep s'échange en STEP, pas en IFC).
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${gid(o.id)},$,${opt(o.params.nom ?? o.id)},$,${chaineStep("solide-exact")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.NOTDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_SolideExact", [
          `#${prop("Moteur", label(`${o.params.moteur} ${o.params.versionMoteur}`))}`,
          `#${prop("EmpreinteBrep", `IFCIDENTIFIER(${chaineStep(o.params.empreinteBrep)})`)}`,
          `#${prop("Volume", `IFCVOLUMEMEASURE(${reelStep(o.params.volume)})`)}`,
          `#${prop("Operation", label(o.params.operation.type))}`,
        ]);
        compter("solide-exact", "IfcBuildingElementProxy", rep ? "Tessellation" : "—", true, "solide exact : tessellation du B-rep (STEP pour la géométrie exacte), volume et empreinte en Fadi_SolideExact");
        break;
      }
      case "piece-mecanique": {
        // Pièce mécanique (P2-2) : proxy tessellé (maillage posé), référence, numéro, matériau et pose en propriétés ;
        // agrégée à son assemblage (IfcElementAssembly) plus bas.
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${gid(o.id)},$,${opt(o.params.nom)},$,${chaineStep("piece-mecanique")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(o.params.reference)},.NOTDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Piece", [
          o.params.reference ? `#${prop("Reference", label(o.params.reference))}` : null,
          o.params.numero !== null ? `#${prop("Numero", `IFCINTEGER(${o.params.numero})`)}` : null,
          o.params.revision ? `#${prop("Revision", label(o.params.revision))}` : null,
          o.params.provenance ? `#${prop("Origine", label(libelleProvenance(etat, o.params.provenance)!))}` : null,
          o.params.materiau ? `#${prop("Materiau", label(o.params.materiau))}` : null,
          o.params.volume !== null ? `#${prop("Volume", `IFCVOLUMEMEASURE(${reelStep(o.params.volume)})`)}` : null,
          o.params.assemblageId ? `#${prop("Assemblage", label(o.params.assemblageId))}` : null,
          `#${prop("Fixe", `IFCBOOLEAN(${o.params.fixe ? ".T." : ".F."})`)}`,
          o.params.empreinteBrep ? `#${prop("EmpreinteBrep", `IFCIDENTIFIER(${chaineStep(o.params.empreinteBrep)})`)}` : null,
        ]);
        compter("piece-mecanique", "IfcBuildingElementProxy", rep ? "Tessellation" : "—", true, "pièce mécanique : tessellation posée (STEP pour la géométrie exacte), référence et matériau en Fadi_Piece ; agrégée à son IfcElementAssembly");
        break;
      }
      case "assemblage": {
        const id = s.ajouter(`IFCELEMENTASSEMBLY(${gid(o.id)},$,${opt(o.params.nom)},$,${opt(o.params.numero)},${ref(placementDe(o.niveauId))},$,${opt(o.params.numero)},$,.USERDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        const liaisons = objets.filter((l): l is Occurrence<"liaison"> => l.classe === "liaison" && (etat.objets[l.params.a] as Occurrence<"piece-mecanique"> | undefined)?.params.assemblageId === o.id);
        pset(id, "Fadi_Assemblage", [
          `#${prop("NumeroHierarchique", label(numerosAsm.get(o.id)!))}`,
          `#${prop("Position", label(`${reelStep(o.params.position.x)};${reelStep(o.params.position.y)};${reelStep(o.params.z)}`))}`,
          `#${prop("Angle", `IFCPLANEANGLEMEASURE(${reelStep(o.params.angle.value)})`)}`,
          `#${prop("Liaisons", `IFCINTEGER(${liaisons.length})`)}`,
          o.params.diagnostic ? `#${prop("Diagnostic", label(o.params.diagnostic))}` : null,
          ...liaisons.map((l) => `#${prop(`Liaison_${l.id}`, label(`${l.params.type} ${l.params.a} / ${l.params.b}${l.params.valeur !== null ? ` = ${reelStep(l.params.valeur)}` : ""}`))}`),
        ]);
        compter("assemblage", "IfcElementAssembly", "—", true, "assemblage : IfcElementAssembly agrégeant ses pièces (IfcRelAggregates) ; liaisons et diagnostic en Fadi_Assemblage");
        break;
      }
      case "liaison":
        compter("liaison", "—", "—", false, "liaison : portée par les propriétés Fadi_Assemblage de son assemblage (pas un produit IFC)");
        break;
      // Ontologie structure (P2-3, DA-03-14) : classes IFC de structure, corps tessellés depuis le maillage pur ;
      // section, profil sourcé, matériau déclaré et masse linéique (si sourcée) en Fadi_Structure.
      case "poutre": {
        const rep = corpsMaille(o);
        const estPoutre = o.params.role === "poutre" || o.params.role === "longrine";
        const L = Math.hypot(o.params.b.x - o.params.a.x, o.params.b.y - o.params.a.y, o.params.zb - o.params.za);
        const id = estPoutre
          ? s.ajouter(`IFCBEAM(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(o.params.role)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.BEAM.)`)
          : s.ajouter(`IFCMEMBER(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(o.params.role)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${o.params.role === "contreventement" || o.params.role === "diagonale" ? ".BRACE." : o.params.role === "chevron" ? ".RAFTER." : o.params.role === "panne" ? ".PURLIN." : ".USERDEFINED."})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        const sec = o.params.section;
        pset(id, "Fadi_Structure", [
          `#${prop("Role", label(o.params.role))}`,
          `#${prop("Section", label(designationSection(sec)))}`,
          `#${prop("Forme", label(sec.forme))}`,
          `#${prop("Largeur", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.largeur.value)})`)}`,
          `#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.hauteur.value)})`)}`,
          sec.epaisseur ? `#${prop("EpaisseurAme", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.epaisseur.value)})`)}` : null,
          sec.epaisseurAile ? `#${prop("EpaisseurAile", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.epaisseurAile.value)})`)}` : null,
          sec.profil ? `#${prop("Profil", label(sec.profil.designation))}` : null,
          sec.profil ? `#${prop("SourceProfil", texte(sec.profil.source))}` : null,
          sec.masseLineique !== null ? `#${prop("MasseLineique", `IFCMASSPERLENGTHMEASURE(${reelStep(sec.masseLineique)})`)}` : null,
          `#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(L)})`)}`,
          `#${prop("Materiau", label(o.params.materiauNom ?? o.params.materiau))}`,
          `#${prop("Prefabrique", `IFCBOOLEAN(${o.params.prefabrique ? ".T." : ".F."})`)}`,
          o.params.trameId ? `#${prop("Trame", label(o.params.trameId))}` : null,
        ]);
        compter("poutre", estPoutre ? "IfcBeam" : "IfcMember", rep ? "Tessellation" : "—", true, "élément de structure : corps tessellé du balayage de section ; section, profil sourcé et matériau en Fadi_Structure");
        break;
      }
      case "plaque": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCPLATE(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.USERDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Structure", [`#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseur.value)})`)}`, `#${prop("Materiau", label(o.params.materiauNom ?? o.params.materiau))}`, `#${prop("Prefabrique", `IFCBOOLEAN(${o.params.prefabrique ? ".T." : ".F."})`)}`]);
        compter("plaque", "IfcPlate", rep ? "Tessellation" : "—", true);
        break;
      }
      case "armature": {
        const rep = corpsMaille(o);
        const Lu = longueurBarre(o.params);
        const d = o.params.diametre.value;
        const id = s.ajouter(`IFCREINFORCINGBAR(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(o.params.forme)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${opt(o.params.nuance)},${reelStep(d)},${reelStep((Math.PI * d * d) / 4)},${reelStep(Lu)},${o.params.forme === "cadre" || o.params.forme === "etrier" ? ".STIRRUP." : o.params.forme === "epingle" || o.params.forme === "u" ? ".LIGATURE." : ".MAIN."},$)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Armature", [`#${prop("Nombre", `IFCINTEGER(${o.params.nombre})`)}`, o.params.espacement ? `#${prop("Espacement", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.espacement.value)})`)}` : null, o.params.hoteId ? `#${prop("Hote", label(o.params.hoteId))}` : null, `#${prop("LongueurTotale", `IFCPOSITIVELENGTHMEASURE(${reelStep(Lu * o.params.nombre)})`)}`]);
        compter("armature", "IfcReinforcingBar", rep ? "Tessellation" : "—", true, "armature : une IfcReinforcingBar par objet (nombre et espacement en Fadi_Armature), diamètre et longueur nominaux");
        break;
      }
      case "assemblage-structurel": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCELEMENTASSEMBLY(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`assemblage-structurel:${o.params.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,$,.USERDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        const b = o.params.boulons;
        pset(id, "Fadi_AssemblageStructurel", [
          `#${prop("Type", label(o.params.type))}`,
          `#${prop("Elements", label(o.params.elements.join(";")))}`,
          `#${prop("Platine", label(`${reelStep(o.params.platine.largeur.value)} x ${reelStep(o.params.platine.hauteur.value)} x ${reelStep(o.params.platine.epaisseur.value)}`))}`,
          b ? `#${prop("Boulons", `IFCINTEGER(${b.rangees * b.parRangee})`)}` : null,
          b ? `#${prop("DiametreBoulons", `IFCPOSITIVELENGTHMEASURE(${reelStep(b.diametre.value)})`)}` : null,
          b ? `#${prop("Entraxe", `IFCPOSITIVELENGTHMEASURE(${reelStep(b.entraxe.value)})`)}` : null,
        ]);
        compter("assemblage-structurel", "IfcElementAssembly", rep ? "Tessellation" : "—", true, "assemblage paramétrique : platine et boulons tessellés dans un IfcElementAssembly (géométrie seulement, aucune vérification) ; éléments reliés en Fadi_AssemblageStructurel");
        break;
      }
      case "soudure": {
        const pl = s.ajouter(`IFCLOCALPLACEMENT(${ref(placementDe(o.niveauId))},${ref(s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(o.params.position.x, o.params.position.y, o.params.z))},$,$)`))})`);
        const id = s.ajouter(`IFCFASTENER(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`soudure:${o.params.type}`)},${ref(pl)},$,$,.WELD.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Soudure", [`#${prop("Type", label(o.params.type))}`, `#${prop("Gorge", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.gorge.value)})`)}`, `#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.longueur.value)})`)}`, `#${prop("Elements", label(`${o.params.a};${o.params.b}`))}`, `#${prop("Intermittente", `IFCBOOLEAN(${o.params.intermittente ? ".T." : ".F."})`)}`]);
        compter("soudure", "IfcFastener", "—", true, "soudure : IfcFastener .WELD. placé, sans volume (gorge et longueur en Fadi_Soudure)");
        break;
      }
      case "trame": {
        const segs = segmentsTrame(o.params, 1);
        const axes = (genre: "file" | "rang") => segs.filter((x) => x.genre === genre).map((x) => s.ajouter(`IFCGRIDAXIS(${chaineStep(x.nom)},${ref(polyligne2([x.a, x.b], false))},.T.)`));
        const u = axes("file"), v = axes("rang");
        const courbes = segs.map((x) => polyligne2([x.a, x.b], false));
        const rep = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(emprise)},'FootPrint','GeometricCurveSet',${liste([s.ajouter(`IFCGEOMETRICCURVESET(${liste(courbes)})`)])})`);
        const id = s.ajouter(`IFCGRID(${gid(o.id)},$,${chaineStep(o.params.nom)},$,$,${ref(placementDe(o.niveauId))},${ref(forme([rep]))},${liste(u)},${liste(v)},$,.RECTANGULAR.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        compter("trame", "IfcGrid", "GeometricCurveSet", true, "trame : IfcGrid (files = UAxes, rangs = VAxes), objets générés exportés par leur classe");
        break;
      }
      case "coulage":
        // Groupe (plus bas) : IfcGroup assignant ses éléments.
        break;
      // Ontologie bois (P2-4) : pièces typées par rôle, panneaux CLT en murs / dalles, ossatures agrégées plus bas.
      case "element-bois": {
        const rep = corpsMaille(o);
        const role = o.params.role;
        const L = longueurElementBois(o.params);
        const membre: Record<string, string> = { montant: ".STUD.", lisse: ".PLATE.", sabliere: ".PLATE.", traverse: ".PLATE.", linteau: ".PLATE.", appui: ".PLATE.", poteau: ".POST.", panne: ".PURLIN.", chevron: ".RAFTER.", faitiere: ".PURLIN.", diagonale: ".BRACE.", entretoise: ".STRUT.", autre: ".USERDEFINED." };
        const id = role === "poutre" || role === "solive"
          ? s.ajouter(`IFCBEAM(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`bois:${role}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(o.params.repere)},${role === "solive" ? ".JOIST." : ".BEAM."})`)
          : s.ajouter(`IFCMEMBER(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`bois:${role}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(o.params.repere)},${membre[role] ?? ".USERDEFINED."})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        const sec = o.params.section;
        if (sec.essence) { const mat = materiauIfc(sec.essence); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_Bois", [
          `#${prop("Role", label(role))}`,
          `#${prop("Section", label(designationBois(sec)))}`,
          `#${prop("Largeur", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.largeur.value)})`)}`,
          `#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(sec.hauteur.value)})`)}`,
          sec.essence ? `#${prop("Essence", label(sec.essence))}` : null,
          sec.classe ? `#${prop("Classe", label(sec.classe))}` : null,
          sec.profil ? `#${prop("SourceSection", texte(sec.profil.source))}` : null,
          `#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(L)})`)}`,
          o.params.ossatureId ? `#${prop("Ossature", label(o.params.ossatureId))}` : null,
        ]);
        compter("element-bois", role === "poutre" || role === "solive" ? "IfcBeam" : "IfcMember", rep ? "Tessellation" : "—", true, "pièce de bois : corps tessellé, rôle en PredefinedType, essence en IfcMaterial, section et source en Fadi_Bois");
        break;
      }
      case "panneau-clt": {
        const rep = corpsMaille(o);
        const id = o.params.pose === "mur"
          ? s.ajouter(`IFCWALL(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("CLT")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.SOLIDWALL.)`)
          : s.ajouter(`IFCSLAB(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("CLT")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.FLOOR.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        if (o.params.essence) { const mat = materiauIfc(o.params.essence); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_CLT", [`#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseur.value)})`)}`, `#${prop("Couches", `IFCINTEGER(${o.params.couches})`)}`, o.params.classe ? `#${prop("Classe", label(o.params.classe))}` : null, o.params.profil ? `#${prop("SourceFiche", texte(o.params.profil.source))}` : null]);
        compter("panneau-clt", o.params.pose === "mur" ? "IfcWall" : "IfcSlab", rep ? "Tessellation" : "—", true, "panneau CLT : IfcWall .SOLIDWALL. (vertical) ou IfcSlab .FLOOR. (plancher), ObjectType CLT, couches en Fadi_CLT");
        break;
      }
      case "assemblage-bois": {
        const rep = o.params.platine ? corpsMaille(o) : null;
        const pl = s.ajouter(`IFCLOCALPLACEMENT(${ref(placementDe(o.niveauId))},${ref(s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(o.params.position.x, o.params.position.y, o.params.z))},$,$)`))})`);
        const id = o.params.nature === "bois-bois"
          ? s.ajouter(`IFCFASTENER(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`bois-bois:${o.params.type}`)},${ref(pl)},$,$,.USERDEFINED.)`)
          : s.ajouter(`IFCDISCRETEACCESSORY(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`bois-metal:${o.params.type}`)},${ref(rep ? placementDe(o.niveauId) : pl)},${rep ? ref(forme([rep])) : "$"},$,.USERDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_AssemblageBois", [`#${prop("Type", label(o.params.type))}`, `#${prop("Nature", label(o.params.nature))}`, `#${prop("Pieces", label(`${o.params.a};${o.params.b}`))}`, ...o.params.quincaillerie.map((q, i) => `#${prop(`Quincaillerie_${i + 1}`, label(`${q.designation} × ${q.nombre}${q.source ? ` (${q.source})` : ""}`))}`)]);
        compter("assemblage-bois", o.params.nature === "bois-bois" ? "IfcFastener" : "IfcDiscreteAccessory", rep ? "Tessellation" : "—", true, "assemblage bois : IfcFastener (bois–bois, placé) ou IfcDiscreteAccessory (bois–métal, platine tessellée) ; quincaillerie déclarée en Fadi_AssemblageBois");
        break;
      }
      case "ossature":
        // Agrégat (plus bas) : IfcElementAssembly de ses pièces.
        break;
      // Ontologie tôlerie (P2-4) : tôle pliée en IfcPlate .SHEET., développé en propriétés.
      case "tole": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCPLATE(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("tole")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(o.params.repere)},.SHEET.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        const dev = developpe(o.params, tablePliage(o.params, etat.definitions as Record<string, { classe: string; params: Record<string, unknown> }>));
        pset(id, "Fadi_Tole", [
          `#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseur.value)})`)}`,
          o.params.materiau ? `#${prop("Materiau", label(o.params.materiau))}` : null,
          `#${prop("Plis", `IFCINTEGER(${o.params.plis.length})`)}`,
          ...o.params.plis.map((pli) => `#${prop(`Pli_${pli.bord}`, label(`${reelStep(pli.angle.value)} deg, aile ${reelStep(pli.longueur.value)}`))}`),
          dev.nonEvalues.length ? `#${prop("Developpe", label("non évalué (paramètres de pliage absents)"))}` : `#${prop("Developpe", label(`${reelStep(dev.encombrement.longueur)} x ${reelStep(dev.encombrement.largeur)}`))}`,
        ]);
        compter("tole", "IfcPlate", rep ? "Tessellation" : "—", true, "tôle pliée : IfcPlate .SHEET. tessellée (face, zones pliées, ailes), plis et développé en Fadi_Tole");
        break;
      }
      // Ontologie réseaux (P2-5) : segments, raccords, vannes, équipements, supports ; ports et connexions plus bas.
      case "segment-reseau": {
        const rep = corpsMaille(o);
        const p = o.params;
        const L = longueurSegment(p);
        const entite = p.systeme === "tuyau" ? "IFCPIPESEGMENT" : p.systeme === "gaine" ? "IFCDUCTSEGMENT" : "IFCCABLECARRIERSEGMENT";
        const type = p.systeme === "chemin-de-cables" ? ".CABLETRAYSEGMENT." : p.systeme === "conduit" ? ".CONDUITSEGMENT." : ".RIGIDSEGMENT.";
        const id = s.ajouter(`${entite}(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`reseau:${p.systeme}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(p.repere)},${type})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        if (p.materiau) { const mat = materiauIfc(p.materiau); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_Reseau", [
          `#${prop("Systeme", label(p.systeme))}`,
          `#${prop("Section", label(designationReseau(p.section, p.profil)))}`,
          p.section.forme === "circulaire" ? `#${prop("DiametreExterieur", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.section.diametre.value)})`)}` : `#${prop("Largeur", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.section.largeur.value)})`)}`,
          p.section.forme === "circulaire" ? (p.section.epaisseur ? `#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.section.epaisseur.value)})`)}` : null) : `#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.section.hauteur.value)})`)}`,
          p.profil?.diametreNominal ? `#${prop("DiametreNominal", label(p.profil.diametreNominal))}` : null,
          p.profil ? `#${prop("SourceSection", texte(p.profil.source))}` : null,
          p.fluide ? `#${prop("Fluide", label(p.fluide))}` : null,
          `#${prop("Sens", label(p.sens))}`,
          p.specificationId ? `#${prop("Specification", label(etat.definitions[p.specificationId]?.nom ?? p.specificationId))}` : null,
          `#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(L)})`)}`,
          `#${prop("Sommets", `IFCINTEGER(${p.sommets.length})`)}`,
        ]);
        compter("segment-reseau", entite === "IFCPIPESEGMENT" ? "IfcPipeSegment" : entite === "IFCDUCTSEGMENT" ? "IfcDuctSegment" : "IfcCableCarrierSegment", rep ? "Tessellation" : "—", true, "segment de réseau : corps balayé tessellé, système en entité IFC, section, fluide, sens et source en Fadi_Reseau ; ports IfcDistributionPort emboîtés");
        break;
      }
      case "raccord-reseau": {
        const rep = corpsMaille(o);
        const p = o.params;
        const entite = p.systeme === "tuyau" ? "IFCPIPEFITTING" : p.systeme === "gaine" ? "IFCDUCTFITTING" : "IFCCABLECARRIERFITTING";
        const typeTube: Record<string, string> = { coude: ".BEND.", te: ".JUNCTION.", croix: ".JUNCTION.", reduction: ".TRANSITION.", manchon: ".CONNECTOR.", bouchon: ".USERDEFINED." };
        const typeCable: Record<string, string> = { coude: ".BEND.", te: ".TEE.", croix: ".CROSS.", reduction: ".REDUCER.", manchon: ".USERDEFINED.", bouchon: ".USERDEFINED." };
        const id = s.ajouter(`${entite}(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`raccord:${p.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,${(entite === "IFCCABLECARRIERFITTING" ? typeCable : typeTube)[p.type] ?? ".USERDEFINED."})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        if (p.materiau) { const mat = materiauIfc(p.materiau); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_Reseau", [`#${prop("Systeme", label(p.systeme))}`, `#${prop("Type", label(p.type))}`, `#${prop("Section", label(designationReseau(p.section, p.profil)))}`, p.profil ? `#${prop("SourceSection", texte(p.profil.source))}` : null, p.fluide ? `#${prop("Fluide", label(p.fluide))}` : null, `#${prop("Ports", `IFCINTEGER(${p.ports.length})`)}`]);
        compter("raccord-reseau", entite === "IFCPIPEFITTING" ? "IfcPipeFitting" : entite === "IFCDUCTFITTING" ? "IfcDuctFitting" : "IfcCableCarrierFitting", rep ? "Tessellation" : "—", true, "raccord : un bras tessellé par port, type en PredefinedType (BEND, JUNCTION, TRANSITION…)");
        break;
      }
      case "vanne": {
        const rep = corpsMaille(o);
        const p = o.params;
        const types: Record<string, string> = { arret: ".ISOLATING.", reglage: ".REGULATING.", "anti-retour": ".CHECK.", securite: ".SAFETYCUTOFF.", "trois-voies": ".DIVERTING." };
        const id = s.ajouter(`IFCVALVE(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`vanne:${p.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},${opt(p.repere)},${types[p.type] ?? ".USERDEFINED."})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Reseau", [`#${prop("Type", label(p.type))}`, `#${prop("Section", label(designationReseau(p.section, p.profil)))}`, `#${prop("LongueurFaceAFace", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.longueur.value)})`)}`, p.fluide ? `#${prop("Fluide", label(p.fluide))}` : null, p.materiau ? `#${prop("Materiau", label(p.materiau))}` : null]);
        compter("vanne", "IfcValve", rep ? "Tessellation" : "—", true, "vanne : IfcValve typée (ISOLATING, REGULATING, CHECK, SAFETYCUTOFF, DIVERTING), corps tessellé");
        break;
      }
      case "equipement-reseau": {
        const rep = corpsMaille(o);
        const p = o.params;
        const entites: Record<string, [string, string]> = { terminal: ["IFCFLOWTERMINAL", "IfcFlowTerminal"], mouvement: ["IFCFLOWMOVINGDEVICE", "IfcFlowMovingDevice"], conversion: ["IFCENERGYCONVERSIONDEVICE", "IfcEnergyConversionDevice"], stockage: ["IFCFLOWSTORAGEDEVICE", "IfcFlowStorageDevice"], traitement: ["IFCFLOWTREATMENTDEVICE", "IfcFlowTreatmentDevice"], controle: ["IFCFLOWCONTROLLER", "IfcFlowController"] };
        const [entite, lisible] = entites[p.categorie] ?? entites["terminal"]!;
        const id = s.ajouter(`${entite}(${gid(o.id)},$,${chaineStep(p.nom)},$,${chaineStep(`equipement:${p.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Reseau", [`#${prop("Type", label(p.type))}`, `#${prop("Categorie", label(p.categorie))}`, p.repere ? `#${prop("Repere", label(p.repere))}` : null, `#${prop("Encombrement", label(`${reelStep(p.longueur.value)} x ${reelStep(p.largeur.value)} x ${reelStep(p.hauteur.value)}`))}`, `#${prop("Ports", `IFCINTEGER(${p.ports.length})`)}`]);
        compter("equipement-reseau", lisible, rep ? "Tessellation" : "—", true, "équipement : entité IFC par catégorie (terminal, mouvement, conversion, stockage, traitement, contrôle), boîte tessellée, type déclaré en ObjectType");
        break;
      }
      case "support-reseau": {
        const rep = corpsMaille(o);
        const p = o.params;
        const id = s.ajouter(`IFCDISCRETEACCESSORY(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`support:${p.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.USERDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Reseau", [`#${prop("Type", label(p.type))}`, `#${prop("Porte", label(p.porteId))}`, p.longueur ? `#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(p.longueur.value)})`)}` : null]);
        compter("support-reseau", "IfcDiscreteAccessory", rep ? "Tessellation" : "—", true, "support de réseau : IfcDiscreteAccessory .USERDEFINED. (ObjectType support:<type>), segment porté en Fadi_Reseau");
        break;
      }
      // Bâtiment P2 et coordination (P2-6, DA-07-08..23, DA-03-03) : entités IFC natives quand elles existent, proxy typé sinon.
      case "plafond": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCCOVERING(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("plafond")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.CEILING.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        if (o.params.materiau) { const mat = materiauIfc(o.params.materiau); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_Plafond", [`#${prop("HauteurSousPlafond", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}`, `#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseur.value)})`)}`, `#${prop("Suspendu", `IFCBOOLEAN(${o.params.suspendu ? ".T." : ".F."})`)}`]);
        compter("plafond", "IfcCovering", rep ? "Tessellation" : "—", true, "plafond : IfcCovering .CEILING. tessellé, hauteur sous plafond et suspension en Fadi_Plafond");
        break;
      }
      case "coque": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCROOF(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("coque")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.FREEFORM.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        if (o.params.materiau) { const mat = materiauIfc(o.params.materiau); associationsMateriau.set(mat, [...(associationsMateriau.get(mat) ?? []), id]); }
        pset(id, "Fadi_Coque", [`#${prop("Fleche", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.fleche.value)})`)}`, `#${prop("Epaisseur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseur.value)})`)}`, `#${prop("Forme", label("paraboloïde déclaré"))}`]);
        compter("coque", "IfcRoof", rep ? "Tessellation" : "—", true, "coque : IfcRoof .FREEFORM. tessellé (dôme paraboloïdal déclaré), flèche et épaisseur en Fadi_Coque");
        break;
      }
      case "rampe": {
        const rep = corpsMaille(o);
        const pente = penteRampe(o.params);
        const id = s.ajouter(`IFCRAMP(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("rampe")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.STRAIGHT_RUN_RAMP.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_Rampe", [`#${prop("Longueur", `IFCPOSITIVELENGTHMEASURE(${reelStep(longueurRampe(o.params))})`)}`, `#${prop("Largeur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.largeur.value)})`)}`, `#${prop("HauteurAFranchir", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteurAFranchir.value)})`)}`, pente === null ? `#${prop("Pente", label("non évaluée"))}` : `#${prop("Pente", `IFCREAL(${reelStep(pente)})`)}`]);
        compter("rampe", "IfcRamp", rep ? "Tessellation" : "—", true, "rampe : IfcRamp .STRAIGHT_RUN_RAMP. tessellée ; pente dérivée (%) en Fadi_Rampe, jamais comparée à une règle");
        break;
      }
      case "echelle": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCSTAIR(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("echelle")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.LADDER.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_Echelle", [`#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}`, `#${prop("Largeur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.largeur.value)})`)}`, `#${prop("EntraxeBarreaux", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.entraxeBarreaux.value)})`)}`, o.params.crinolineDepuis ? `#${prop("CrinolineDepuis", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.crinolineDepuis.value)})`)}` : null]);
        compter("echelle", "IfcStair", rep ? "Tessellation" : "—", true, "échelle : IfcStair .LADDER. tessellée (montants, barreaux, crinoline déclarée), entraxe en Fadi_Echelle");
        break;
      }
      case "mur-rideau": {
        const rep = corpsMaille(o);
        const n = nombreProfilsMurRideau(o.params);
        const id = s.ajouter(`IFCCURTAINWALL(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("mur-rideau")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.NOTDEFINED.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_MurRideau", [`#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}`, `#${prop("EntraxeMontants", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.entraxeMontants.value)})`)}`, `#${prop("EntraxeTraverses", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.entraxeTraverses.value)})`)}`, `#${prop("Montants", `IFCCOUNTMEASURE(${n.montants})`)}`, `#${prop("Traverses", `IFCCOUNTMEASURE(${n.traverses})`)}`, `#${prop("Panneaux", `IFCCOUNTMEASURE(${n.panneaux})`)}`, `#${prop("Remplissage", label(o.params.remplissage))}`, `#${prop("EpaisseurVitrage", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.epaisseurVitrage.value)})`)}`]);
        compter("mur-rideau", "IfcCurtainWall", rep ? "Tessellation" : "—", true, "mur-rideau : IfcCurtainWall tessellé (montants, traverses, remplissage), trame et comptes en Fadi_MurRideau");
        break;
      }
      case "terrain": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCGEOGRAPHICELEMENT(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("terrain")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.TERRAIN.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_Terrain", [`#${prop("Points", `IFCCOUNTMEASURE(${o.params.points.length})`)}`, `#${prop("Triangles", `IFCCOUNTMEASURE(${trianglesTerrain(o.params).length})`)}`, o.params.source ? `#${prop("Source", label(o.params.source))}` : `#${prop("Source", label("non déclarée"))}`]);
        compter("terrain", "IfcGeographicElement", rep ? "Tessellation" : "—", true, "terrain : IfcGeographicElement .TERRAIN. (semis triangulé, Delaunay), source du semis en Fadi_Terrain ; aucune altitude hors du semis");
        break;
      }
      case "noyau:ascenseur":
        break; // écrit après ses produits existants (murs, gaine, dalles, réservations)
      case "reservation": {
        // Une réservation native coïncidente reste l'unique ouverture, avec son GUID et son hôte historiques.
        // Son profil est déjà évidé : la représentation Reference ne redécoupe pas la dalle.
        const reference = reservationsReference.has(o.id);
        const rep = corpsMaille(o, reference ? "Reference" : "Body");
        const id = s.ajouter(`IFCOPENINGELEMENT(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep(`reservation:${o.params.statut}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.OPENING.)`);
        produits.set(o.id, id); identite(id, o);
        reservationsAVider.push({ o, id }); // IfcRelVoidsElement écrit après la boucle (l'hôte peut venir plus tard dans l'ordre des identifiants)
        pset(id, "Fadi_Reservation", [`#${prop("Statut", label(o.params.statut))}`, o.params.hoteId ? `#${prop("Hote", label(o.params.hoteId))}` : null, o.params.pourId ? `#${prop("Pour", label(o.params.pourId))}` : null, `#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}`]);
        compter("reservation", "IfcOpeningElement", rep ? reference ? "Reference (Tessellation)" : "Tessellation" : "—", true, reference
          ? "Réservation native coïncidente avec une trémie LOD-6 : GUID et IfcRelVoidsElement conservés ; dalle déjà évidée."
          : "réservation : IfcOpeningElement .OPENING. (IfcRelVoidsElement vers l'hôte exporté, sinon posée sous le niveau), statut demandée / accordée / refusée en Fadi_Reservation");
        break;
      }
      case "installation-chantier": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${gid(o.id)},$,${opt(o.params.nom)},$,${chaineStep(`chantier:${o.params.type}`)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.PROVISIONFORSPACE.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_Chantier", [`#${prop("Type", label(o.params.type))}`, o.params.hauteur ? `#${prop("Hauteur", `IFCPOSITIVELENGTHMEASURE(${reelStep(o.params.hauteur.value)})`)}` : null, o.params.debut ? `#${prop("Debut", label(o.params.debut))}` : null, o.params.fin ? `#${prop("Fin", label(o.params.fin))}` : null, o.params.phaseChantier ? `#${prop("Phase", label(o.params.phaseChantier))}` : null]);
        compter("installation-chantier", "IfcBuildingElementProxy", rep ? "Tessellation" : "—", true, "installation de chantier : proxy .PROVISIONFORSPACE. (ObjectType chantier:<type>), période et phase déclarées en Fadi_Chantier ; hors métrés de l'ouvrage");
        break;
      }
      case "surface-libre": {
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${gid(o.id)},$,${opt(nom ?? o.id)},$,${chaineStep("surface-libre")},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.NOTDEFINED.)`);
        produits.set(o.id, id); contenir(o.niveauId, id); identite(id, o);
        pset(id, "Fadi_SurfaceLibre", [`#${prop("SommetsControle", `IFCCOUNTMEASURE(${o.params.sommets.length})`)}`, `#${prop("FacesControle", `IFCCOUNTMEASURE(${o.params.faces.length})`)}`, `#${prop("Subdivisions", `IFCINTEGER(${o.params.niveaux})`)}`, `#${prop("FacesSubdivisees", `IFCCOUNTMEASURE(${facesSubdivisees(o.params)})`)}`, `#${prop("Fermee", `IFCBOOLEAN(${o.params.ferme ? ".T." : ".F."})`)}`, o.params.origine ? `#${prop("Origine", label(`${o.params.origine.classe} ${o.params.origine.id}`))}` : null]);
        compter("surface-libre", "IfcBuildingElementProxy", rep ? "Tessellation" : "—", true, "surface libre : proxy tessellé (maillage subdivisé), maillage de contrôle et origine de conversion en Fadi_SurfaceLibre ; sans volume si ouverte");
        break;
      }
      case "objet-importe": {
        // Représentation importée : réécrite telle quelle (maillage), GlobalId d'origine conservé, classe d'origine
        // en ObjectType et en propriété — jamais reclassée en objet paramétrique.
        const rep = corpsMaille(o);
        const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${chaineStep(o.params.globalId)},$,${opt(o.params.nom ?? o.id)},$,${chaineStep(o.params.ifcClasse)},${ref(placementDe(o.niveauId))},${rep ? ref(forme([rep])) : "$"},$,.NOTDEFINED.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        pset(id, "Fadi_Import", [`#${prop("ClasseIfc", label(o.params.ifcClasse))}`, `#${prop("GlobalIdOrigine", `IFCIDENTIFIER(${chaineStep(o.params.globalId)})`)}`, o.params.type ? `#${prop("TypeOrigine", label(o.params.type))}` : null, o.params.source ? `#${prop("Source", label(o.params.source))}` : null]);
        compter("objet-importe", "IfcBuildingElementProxy", rep ? "Tessellation" : "—", true, "représentation importée : maillage réécrit, classe d'origine en ObjectType et Fadi_Import.ClasseIfc, GlobalId d'origine conservé");
        break;
      }
      case "poteau": {
        const h = o.params.hauteur?.value;
        const ang = (o.params.angle.value * Math.PI) / 180;
        const u = { x: Math.cos(ang), y: Math.sin(ang) };
        const lx = o.params.largeur.value / 2;
        const ly = o.params.profondeur.value / 2;
        // Section non rectangulaire (D-139) : extrusion du contour de la section (cercle, profilés I, T, L, U).
        const section = o.params.formeId === "cercle" || o.params.formeId === "rond" || o.params.epaisseurProfil ? contoursArchitecture("poteau", o.params as unknown as Record<string, unknown>) : null;
        const rep = h ? forme([corpsSolide([section ? extrusionContour(section.contour, [], 0, h) : boite(o.params.point, u, -lx, lx, -ly, ly, 0, h)])]) : null;
        const id = s.ajouter(`IFCCOLUMN(${gid(o.id)},$,${opt(nom ?? o.id)},$,$,${ref(placementDe(o.niveauId))},${rep ? ref(rep) : "$"},$,.COLUMN.)`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        identite(id, o);
        compter("poteau", "IfcColumn", h ? "SweptSolid" : "—", true, h ? undefined : "hauteur non renseignée : sans représentation");
        break;
      }
      case "piece":
      case "espace": {
        const contours = o.classe === "piece" ? [{ contour: o.params.contour, trous: o.params.trous }] : o.params.polygones;
        // Espace en volume (D-142) : étendue de sa hauteur propre ou jusqu'à son niveau haut ; sinon hauteur d'étage.
        const ext = o.classe === "espace" ? etendueEspace(etat, o) : null;
        const hauteur = ext ? ext[1] - ext[0] : o.niveauId ? etat.niveaux[o.niveauId]?.hauteur : null;
        const reps: number[] = [];
        if (hauteur) reps.push(corpsSolide(contours.map((c) => extrusionContour(c.contour, c.trous, 0, hauteur))));
        reps.push(s.ajouter(`IFCSHAPEREPRESENTATION(${ref(emprise)},'FootPrint','Curve2D',${liste(contours.map((c) => polyligne2(c.contour, true)))})`));
        const code = o.classe === "piece" ? o.params.code : o.params.code;
        const id = s.ajouter(`IFCSPACE(${gid(o.id)},$,${opt(code ?? o.params.nom)},$,${o.classe === "espace" ? chaineStep("Espace déclaré") : "$"},${ref(placementDe(o.niveauId))},${ref(forme(reps))},${opt(o.params.nom)},.ELEMENT.,.SPACE.,$)`);
        produits.set(o.id, id);
        espacesParId.set(o.id, id);
        // Un espace est un élément de structure spatiale : il décompose l'étage (IfcRelAggregates), il n'y est pas « contenu ».
        if (o.niveauId && etages.has(o.niveauId)) espacesParEtage.set(o.niveauId, [...(espacesParEtage.get(o.niveauId) ?? []), id]);
        identite(id, o);
        const aire = contours.reduce((acc, c) => acc + aireNette(c.contour, c.trous), 0);
        const q = s.ajouter(`IFCQUANTITYAREA('NetFloorArea',$,$,${reelStep(Math.round(aire * 1e6) / 1e6)},$)`);
        const eq = s.ajouter(`IFCELEMENTQUANTITY(${gid(`qto|${o.id}`)},$,'Qto_SpaceBaseQuantities',$,$,${liste([q])})`);
        s.ajouter(`IFCRELDEFINESBYPROPERTIES(${gid(`rel-qto|${o.id}`)},$,$,$,${liste([id])},${ref(eq)})`);
        const declaree = o.params.aireDeclaree?.value;
        pset(id, "Fadi_Piece", [declaree !== undefined ? `#${prop("AireDeclaree", `IFCAREAMEASURE(${reelStep(declaree)})`)}` : null, o.params.categorie ? `#${prop("Categorie", label(o.params.categorie))}` : null,
          repereRelieAuPlan(o) !== null ? `#${prop("RepereRelieAuPlan", `IFCBOOLEAN(.${repereRelieAuPlan(o) ? "T" : "F"}.)`)}` : null,
          repereRelieAuPlan(o) ? `#${prop("RepereDeclare", label("déclaré en place par une personne, non vérifié"))}` : null]);
        compter(o.classe, "IfcSpace", hauteur ? "SweptSolid + FootPrint" : "FootPrint", true, `${hauteur ? "" : "hauteur du niveau non renseignée : emprise seule ; "}aire calculée en Qto_SpaceBaseQuantities.NetFloorArea, aire déclarée en Fadi_Piece.AireDeclaree`);
        break;
      }
      case "zone":
        break; // après les espaces (groupes)
      case "cotation":
      case "texte":
      case "etiquette":
      case "annotation-fabrication":
      case "esquisse": {
        let item: number;
        if (o.classe === "texte" || o.classe === "etiquette" || o.classe === "annotation-fabrication") {
          // Étiquette intelligente et annotation de fabrication (P2-7) : texte dérivé des valeurs saisies.
          const t = o.classe === "texte" ? o.params.texte : o.classe === "etiquette" ? texteEtiquette(etat, o) : texteAnnotation(o.params);
          const p = s.ajouter(`IFCAXIS2PLACEMENT2D(${ref(s.ajouter(`IFCCARTESIANPOINT((${reelStep(o.params.position.x)},${reelStep(o.params.position.y)}))`))},$)`);
          item = s.ajouter(`IFCTEXTLITERAL(${chaineStep(t)},${ref(p)},.LEFT.)`);
        } else if (o.classe === "cotation") item = polyligne2([o.params.a, o.params.b], false);
        else {
          // Segments en arc (D-063) : discrétisés pour l'annotation (polyligne IFC).
          const pts = o.params.renflements ? pointsPolyligne(o.params.points, o.params.ferme, o.params.renflements) : o.params.points.length >= 2 ? o.params.points : o.params.centre ? [o.params.centre, o.params.centre] : [];
          if (pts.length < 2) {
            compter(o.classe, "IfcAnnotation", "—", false, "esquisse sans sommet (cercle, arc) : omise");
            break;
          }
          item = polyligne2(pts, o.params.ferme || o.params.forme === "polygone");
        }
        const rep = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(annotation)},'Annotation','Annotation2D',${liste([item])})`);
        const type = o.classe === "cotation" ? ".DIMENSION." : o.classe === "esquisse" ? ".USERDEFINED." : o.classe === "annotation-fabrication" ? ".SYMBOL." : ".TEXT.";
        const id = s.ajouter(`IFCANNOTATION(${gid(o.id)},$,${opt(o.id)},$,${o.classe === "esquisse" ? chaineStep(`esquisse ${o.params.forme}`) : o.classe === "annotation-fabrication" ? chaineStep(`fabrication:${o.params.type}`) : "$"},${ref(placementDe(o.niveauId))},${ref(forme([rep]))},${type})`);
        produits.set(o.id, id);
        contenir(o.niveauId, id);
        compter(o.classe, "IfcAnnotation", "Annotation2D", true, o.classe === "cotation" ? "export seulement ; valeur et rattachements non portés" : o.classe === "esquisse" ? "export seulement ; arcs et cercles omis, contraintes non portées" : "export seulement");
        break;
      }
      case "reference-plan":
        compter("reference-plan", "—", "—", false, "référence de plan : omise (fond de dessin)");
        break;
      case "nuage-de-points":
        compter("nuage-de-points", "—", "—", false, "nuage de points : omis de l'IFC (relevé, pas un objet de l'ouvrage ; déclaré D-189)");
        break;
    }
  }

  // Réservations (P2-6) : vide dans l'hôte exporté (IfcRelVoidsElement), sinon posée sous son niveau.
  for (const { o, id } of reservationsAVider) {
    const hote = o.params.hoteId ? produits.get(o.params.hoteId) : undefined;
    if (hote !== undefined) s.ajouter(`IFCRELVOIDSELEMENT(${gid(`${o.id}-vide`)},$,$,$,${ref(hote)},${ref(id)})`);
    else contenir(o.niveauId, id);
  }

  const preuvesNoyaux: RapportNoyauxIfc["details"] = [];
  const demandesIfc: DemandeLienIfc[] = [];
  const ouverturesNoyaux = new Map<string, number>();
  for (const o of objets) if (o.classe === "noyau:ascenseur") {
    const l = noyaux.get(o.id)!;
    const membres = l.membres.map((id) => produits.get(id));
    const id = s.ajouter(`IFCELEMENTASSEMBLY(${gid(o.id)},$,${opt(o.params.nom ?? o.id)},$,'noyau:ascenseur',${ref(placementDe(o.niveauId))},$,$,$,.USERDEFINED.)`);
    produits.set(o.id, id);
    contenir(o.niveauId, id);
    identite(id, o);
    const detail: RapportNoyauxIfc["details"][number] = {
      noyauId: o.id, etat: "non-evalue", tremiesDeclarees: o.params.tremies.length, tremiesLiees: 0, motifs: [...l.motifs],
    };
    preuvesNoyaux.push(detail);
    if (!l.evalue || !membres.length || membres.some((m) => m === undefined)) {
      if (l.evalue) detail.motifs.push("membre-ifc-absent");
      compter(o.classe, "IfcElementAssembly", "—", true, "Noyau d’ascenseur : liens non évalués, aucune relation de contexte écrite.");
      continue;
    }
    const relations = new Set(membres as number[]);
    const membresIfc: ObjetLienIfc[] = l.membres.map((cle, i) => ({ cle, classe: i === 0 ? "IFCSPACE" : "IFCWALL" }));
    let nombreTremies = 0;
    const nonEvalues = [...l.nonEvalues];
    for (const t of l.tremies) {
      const hote = produits.get(t.dalle.id);
      if (hote === undefined) { nonEvalues.push(t.dalle.id); continue; }
      let ouverture = t.reservationId ? produits.get(t.reservationId) : ouverturesNoyaux.get(t.cle);
      if (t.reservationId && ouverture === undefined) { nonEvalues.push(t.dalle.id); continue; }
      if (ouverture === undefined) {
        const ed = etendueDalle(t.dalle.params);
        let rep: number;
        if (t.dalle.params.pente) {
          // Les boucles des deux faces suivent précisément le relevé de l'hôte. Un Reference Tessellation solide
          // a été relu comme un opérande soustractif par web-ifc 0.0.78 sur les dalles tessellées : pas de second solide.
          const dz = releveDalle(t.dalle.params.contour, t.dalle.params.pente);
          const boucles = [ed.bas, ed.haut].map((alt) => {
            const sommets = t.contour.map((p) => pt3(p.x, p.y, alt + dz(p)));
            return s.ajouter(`IFCPOLYLINE(${liste([...sommets, sommets[0]!])})`);
          });
          rep = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(creerContexteReference())},'Reference','Curve3D',${liste(boucles)})`);
        } else rep = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(creerContexteReference())},'Reference','SweptSolid',${liste([extrusionContour(t.contour, [], ed.bas, t.dalle.params.epaisseur.value)])})`);
        ouverture = s.ajouter(`IFCOPENINGELEMENT(${gid(`trémie|o|${t.cle}`)},$,${chaineStep("Trémie du noyau")},$,$,${ref(placementDe(t.dalle.niveauId))},${ref(forme([rep]))},$,.OPENING.)`);
        s.ajouter(`IFCRELVOIDSELEMENT(${gid(`trémie|r|${t.cle}`)},$,$,$,${ref(hote)},${ref(ouverture)})`);
        ouverturesNoyaux.set(t.cle, ouverture);
      }
      relations.add(ouverture);
      const ouvertureIfc = { cle: t.reservationId ?? `trémie|o|${t.cle}`, classe: "IFCOPENINGELEMENT" } as const;
      demandesIfc.push({
        type: "IFCRELVOIDSELEMENT", cleRelation: t.reservationId ? `${t.reservationId}-vide` : `trémie|r|${t.cle}`,
        hote: { cle: t.dalle.id, classe: "IFCSLAB" }, ouverture: ouvertureIfc,
      });
      membresIfc.push(ouvertureIfc);
      nombreTremies++;
    }
    s.ajouter(`IFCRELASSIGNSTOPRODUCT(${gid(`noyau|contexte|${o.id}`)},$,'Context',$,${liste([...relations])},$,${ref(id)})`);
    demandesIfc.push({ type: "IFCRELASSIGNSTOPRODUCT", cleRelation: `noyau|contexte|${o.id}`,
      noyau: { cle: o.id, classe: "IFCELEMENTASSEMBLY" }, membres: membresIfc });
    detail.tremiesLiees = nombreTremies;
    if (nonEvalues.length || nombreTremies !== detail.tremiesDeclarees) detail.motifs.push("ouverture-ifc-non-resolue");
    else detail.etat = "qualifie";
    compter(o.classe, "IfcElementAssembly", "— (Context)", true, "Noyau d’ascenseur : membres existants liés par IfcRelAssignsToProduct (Context), sans corps de machine ni changement de rattachement spatial.");
    remarques.add(`Noyau « ${o.params.nom ?? o.id} » : ${accord(nombreTremies, "trémie liée", "trémies liées")} en Reference${nonEvalues.length ? ` ; coïncidence non évaluée pour : ${[...new Set(nonEvalues)].join(", ")}` : ""}.`);
  }

  // Planches (cahier-planche lot 7, P-1 / D-167) : chaque objet de la racine d'une Planche devient un
  // IfcBuildingElementProxy tessellé — solides (lot 6) orientés vers l'extérieur avec leur volume en propriété,
  // objets non solides et géométrie libre sans volume (« non évalué ») ; posé sous l'étage de référence de la Planche
  // (ses coordonnées sont relatives à l'altitude de ce niveau), sinon sous le bâtiment. Hors métrés par construction.
  // Les matières peintes partent en styles nommés (X-401) ; une face sans matière part sans style.
  const styleMatiere = stylesDesMatieres((ligne) => s.ajouter(ligne), { chaine: chaineStep, reel: reelStep });
  for (const pl of planches(etat)) {
    const niveauId = pl.params.niveauId && etages.has(pl.params.niveauId) ? pl.params.niveauId : null;
    let n = 0, versoOmis = 0;
    const illisibles = new Set<string>();
    for (const mesh of maillagesPlanche(pl.params.modele, { matieres: true })) {
      if (!mesh.triangles.length) continue;
      versoOmis += mesh.versoOmis ?? 0;
      // Un corps par matière : seul le corps entier d'un solide est fermé.
      const parties = separerParMatiere(mesh);
      const formes = parties.map((x) => {
        const coords: string[] = [];
        for (let i = 0; i < x.positions.length; i += 3) coords.push(`(${reelStep(x.positions[i]!)},${reelStep(x.positions[i + 1]!)},${reelStep(x.positions[i + 2]!)})`);
        const liste3 = s.ajouter(`IFCCARTESIANPOINTLIST3D((${coords.join(",")}),$)`);
        const tri: string[] = [];
        for (let k = 0; k < x.triangles.length; k += 3) tri.push(`(${x.triangles[k]! + 1},${x.triangles[k + 1]! + 1},${x.triangles[k + 2]! + 1})`);
        const fs = s.ajouter(`IFCTRIANGULATEDFACESET(${ref(liste3)},$,${mesh.solide ? (parties.length > 1 ? ".F." : ".T.") : "$"},(${tri.join(",")}),$)`);
        const style = x.materiau === null ? null : styleMatiere(pl.params.modele, x.materiau);
        if (style !== null) s.ajouter(`IFCSTYLEDITEM(${ref(fs)},(${ref(style)}),$)`);
        else if (x.materiau !== null) illisibles.add(x.materiau);
        return fs;
      });
      const rep = s.ajouter(`IFCSHAPEREPRESENTATION(${ref(corps)},'Body','Tessellation',${liste(formes)})`);
      const id = s.ajouter(`IFCBUILDINGELEMENTPROXY(${gid(`planche|${pl.id}|${mesh.id}`)},$,${chaineStep(`${pl.params.nom} — ${mesh.nom}`)},$,${chaineStep("Planche")},${ref(placementDe(niveauId))},${ref(forme([rep]))},$,.NOTDEFINED.)`);
      contenir(niveauId, id);
      pset(id, "Fadi_Planche", [
        `#${prop("Planche", label(pl.params.nom))}`,
        `#${prop("Identifiant", `IFCIDENTIFIER(${chaineStep(`${pl.id}|${mesh.id}`)})`)}`,
        `#${prop("Genre", label(mesh.genre))}`,
        `#${prop("Solide", `IFCBOOLEAN(${mesh.solide ? ".T." : ".F."})`)}`,
        mesh.volume !== null ? `#${prop("Volume", `IFCVOLUMEMEASURE(${reelStep(mesh.volume)})`)}` : null,
      ]);
      n++;
    }
    compter("planche", "IfcBuildingElementProxy", n ? "Tessellation" : "—", n > 0, "Planche (géométrie libre, P-1) : un proxy tessellé par objet de la racine et un pour la géométrie libre ; volume des seuls solides ; hors métrés");
    if (versoOmis) remarques.add(`Planche « ${pl.params.nom} » : ${accord(versoOmis, "face peinte d’une autre matière au verso", "faces peintes d’une autre matière au verso")}, matière du verso non écrite.`);
    if (illisibles.size) remarques.add(`Planche « ${pl.params.nom} » : ${accord(illisibles.size, "matière sans nom ou de couleur illisible, non écrite", "matières sans nom ou de couleur illisible, non écrites")}.`);
    if (!n) remarques.add(`Planche « ${pl.params.nom} » vide : aucun proxy écrit.`);
  }

  // Zones : groupes des pièces / espaces qu'elles contiennent (relation « contient »).
  for (const z of objets.filter((o): o is Occurrence<"zone"> => o.classe === "zone")) {
    const id = s.ajouter(`IFCZONE(${gid(z.id)},$,${chaineStep(z.params.nom)},$,$,$)`);
    const membres = Object.values(etat.relations).filter((r) => r.kind === "contient" && r.sourceId === z.id).map((r) => espacesParId.get(r.targetId)).filter((x): x is number => x !== undefined);
    if (membres.length) s.ajouter(`IFCRELASSIGNSTOGROUP(${gid(`rel-zone|${z.id}`)},$,$,$,${liste(membres)},$,${ref(id)})`);
    compter("zone", "IfcZone", "—", true, "contour non porté (une IfcZone n'a pas de géométrie) ; membres par IfcRelAssignsToGroup");
  }

  for (const [niveauId, ids] of espacesParEtage) s.ajouter(`IFCRELAGGREGATES(${gid(`rel-espaces|${niveauId}`)},$,$,$,${ref(etages.get(niveauId)!.id)},${liste(ids)})`);
  // Escaliers déclarés : un IfcStair sans corps par escalier, qui agrège ses volées. Identifiants tirés de la déclaration.
  for (const e of escaliers) {
    const id = s.ajouter(`IFCSTAIR(${gid(`escalier|${e.cle}`)},$,${chaineStep(e.groupe)},$,$,${ref(placementDe(e.niveauId))},$,$,.NOTDEFINED.)`);
    contenir(e.niveauId, id);
    s.ajouter(`IFCRELAGGREGATES(${gid(`rel-escalier|${e.cle}`)},$,$,$,${ref(id)},${liste(e.volees.map((v) => produits.get(v.id)!))})`);
    pset(id, "Pset_StairCommon", [e.contremarches ? `#${prop("NumberOfRiser", `IFCCOUNTMEASURE(${e.contremarches})`)}` : null]);
  }
  // Rampes déclarées par la source : un IfcRamp sans corps par rampe, qui agrège ses volées et ses paliers.
  for (const r of rampes) {
    const id = s.ajouter(`IFCRAMP(${gid(`rampe|${r.cle}`)},$,${chaineStep((r.calqueId && etat.calques[r.calqueId]?.nom) || "Rampe")},$,$,${ref(placementDe(r.niveauId))},$,$,.NOTDEFINED.)`);
    contenir(r.niveauId, id);
    s.ajouter(`IFCRELAGGREGATES(${gid(`rel-rampe|${r.cle}`)},$,$,$,${ref(id)},${liste(r.parties.map((p) => produits.get(p.id)!))})`);
  }
  // Ossatures (P2-4) : IfcElementAssembly .USERDEFINED. agrégeant leurs pièces.
  for (const oss of objets.filter((o): o is Occurrence<"ossature"> => o.classe === "ossature")) {
    const membres = objets.filter((o): o is Occurrence<"element-bois"> => o.classe === "element-bois" && o.params.ossatureId === oss.id).map((o) => produits.get(o.id)).filter((x): x is number => x !== undefined);
    const id = s.ajouter(`IFCELEMENTASSEMBLY(${gid(oss.id)},$,${chaineStep(oss.params.nom)},$,${chaineStep(`ossature:${oss.params.genre}`)},${ref(placementDe(oss.niveauId))},$,$,$,.USERDEFINED.)`);
    produits.set(oss.id, id);
    contenir(oss.niveauId, id);
    if (membres.length) s.ajouter(`IFCRELAGGREGATES(${gid(`rel-ossature|${oss.id}`)},$,$,$,${ref(id)},${liste(membres)})`);
    pset(id, "Fadi_Ossature", [`#${prop("Genre", label(oss.params.genre))}`, `#${prop("Hote", label(oss.params.hoteId))}`, `#${prop("Entraxe", `IFCPOSITIVELENGTHMEASURE(${reelStep(oss.params.entraxe.value)})`)}`, `#${prop("Pieces", `IFCINTEGER(${membres.length})`)}`]);
    compter("ossature", "IfcElementAssembly", "—", true, "ossature : IfcElementAssembly agrégeant ses pièces (IfcRelAggregates), hôte et entraxe en Fadi_Ossature");
  }
  // Coulages (P2-3, DA-08-15 / 16) : IfcGroup assignant ses éléments ; assemblages soudés (DA-10-10) : IfcElementAssembly .WELDED.
  for (const c of objets.filter((o): o is Occurrence<"coulage"> => o.classe === "coulage")) {
    const id = s.ajouter(`IFCGROUP(${gid(c.id)},$,${chaineStep(c.params.nom)},$,${chaineStep(c.params.prefabrique ? "lot-prefabrique" : "coulage")})`);
    const membres = c.params.elements.map((e) => produits.get(e)).filter((x): x is number => x !== undefined);
    if (membres.length) s.ajouter(`IFCRELASSIGNSTOGROUP(${gid(`rel-coulage|${c.id}`)},$,$,$,${liste(membres)},$,${ref(id)})`);
    pset(id, "Fadi_Coulage", [c.params.numero ? `#${prop("Numero", label(c.params.numero))}` : null, `#${prop("Prefabrique", `IFCBOOLEAN(${c.params.prefabrique ? ".T." : ".F."})`)}`, `#${prop("Elements", `IFCINTEGER(${c.params.elements.length})`)}`]);
    compter("coulage", "IfcGroup", "—", true, "coulage ou lot préfabriqué : IfcGroup, membres par IfcRelAssignsToGroup");
  }
  for (const w of assemblagesSoudes(etat)) {
    const membres = w.elements.map((e) => produits.get(e)).filter((x): x is number => x !== undefined);
    if (!membres.length) continue;
    const id = s.ajouter(`IFCELEMENTASSEMBLY(${gid(w.id)},$,${chaineStep(`Assemblage soudé ${w.elements[0]}`)},$,${chaineStep("assemblage-soude")},${ref(placementDe(etat.objets[w.elements[0]!]?.niveauId ?? null))},$,$,$,.WELDED.)`);
    s.ajouter(`IFCRELAGGREGATES(${gid(`rel-soude|${w.id}`)},$,$,$,${ref(id)},${liste(membres)})`);
    pset(id, "Fadi_AssemblageSoude", [`#${prop("Soudures", `IFCINTEGER(${w.soudures.length})`)}`, `#${prop("LongueurCordon", `IFCPOSITIVELENGTHMEASURE(${reelStep(w.longueur)})`)}`]);
    compter("assemblage-soude", "IfcElementAssembly", "—", true, "assemblage soudé (dérivé des soudures) : IfcElementAssembly .WELDED. agrégeant ses éléments");
  }
  // Assemblages (P2-2) : chaque assemblage agrège ses pièces et ses sous-assemblages (DA-10-15).
  for (const a of objets.filter((o): o is Occurrence<"assemblage"> => o.classe === "assemblage")) {
    const membres = objets.filter((o) => (o.classe === "piece-mecanique" && o.params.assemblageId === a.id) || (o.classe === "assemblage" && o.params.parentId === a.id)).map((o) => produits.get(o.id)).filter((x): x is number => x !== undefined);
    if (membres.length && produits.get(a.id) !== undefined) s.ajouter(`IFCRELAGGREGATES(${gid(`rel-assemblage|${a.id}`)},$,$,$,${ref(produits.get(a.id)!)},${liste(membres)})`);
  }
  // Réseaux (P2-5) : un IfcDistributionPort par port (emboîté par IfcRelNests), une IfcRelConnectsPorts par connexion,
  // un IfcDistributionSystem par composante connexe (membres par IfcRelAssignsToGroup).
  const portsIfc = new Map<string, number>();
  const SENS: Record<string, string> = { entree: ".SINK.", sortie: ".SOURCE.", indifferent: ".SOURCEANDSINK." };
  const TYPE_PORT: Record<string, string> = { tuyau: ".PIPE.", gaine: ".DUCT.", "chemin-de-cables": ".CABLECARRIER.", conduit: ".CABLECARRIER." };
  let nbPorts = 0;
  for (const o of objets.filter((x) => x.classe === "segment-reseau" || x.classe === "raccord-reseau" || x.classe === "vanne" || x.classe === "equipement-reseau").sort((x, y) => (x.id < y.id ? -1 : 1))) {
    const hote = produits.get(o.id);
    if (hote === undefined) continue;
    const ids: number[] = [];
    for (const port of portsDe(o)) {
      const pl = s.ajouter(`IFCLOCALPLACEMENT(${ref(placementDe(o.niveauId))},${ref(s.ajouter(`IFCAXIS2PLACEMENT3D(${ref(pt3(port.position.x, port.position.y, port.position.z))},$,$)`))})`);
      const id = s.ajouter(`IFCDISTRIBUTIONPORT(${gid(`port|${o.id}|${port.id}`)},$,${chaineStep(port.id)},$,${chaineStep(designationReseau(port.section))},${ref(pl)},$,${SENS[port.sens] ?? ".NOTDEFINED."},${TYPE_PORT[port.systeme] ?? ".NOTDEFINED."},$)`);
      portsIfc.set(`${o.id}|${port.id}`, id);
      ids.push(id);
      nbPorts++;
    }
    if (ids.length) s.ajouter(`IFCRELNESTS(${gid(`rel-ports|${o.id}`)},$,$,$,${ref(hote)},${liste(ids)})`);
  }
  let nbConnexions = 0;
  for (const c of connexionsReseau(etat)) {
    const a = portsIfc.get(`${c.sourceId}|${String(c.params["portA"])}`), b = portsIfc.get(`${c.targetId}|${String(c.params["portB"])}`);
    if (a === undefined || b === undefined) continue;
    s.ajouter(`IFCRELCONNECTSPORTS(${gid(`rel-connexion-reseau|${c.id}`)},$,$,$,${ref(a)},${ref(b)},$)`);
    nbConnexions++;
  }
  for (const r of reseauxConnexes(etat)) {
    const membres = r.objets.map((id) => produits.get(id)).filter((x): x is number => x !== undefined);
    if (!membres.length) continue;
    const sys = s.ajouter(`IFCDISTRIBUTIONSYSTEM(${gid(r.id)},$,${chaineStep(r.id)},$,${chaineStep(`${r.systemes.join("+")}${r.fluides.length ? `:${r.fluides.join(",")}` : ""}`)},$,.USERDEFINED.)`);
    s.ajouter(`IFCRELASSIGNSTOGROUP(${gid(`rel-reseau|${r.id}`)},$,$,$,${liste(membres)},$,${ref(sys)})`);
    compter("reseau-connexe", "IfcDistributionSystem", "—", true, "réseau (composante connexe dérivée des connexions) : IfcDistributionSystem .USERDEFINED. (ObjectType systèmes:fluides), membres par IfcRelAssignsToGroup");
  }
  if (nbPorts) remarques.add(`${accord(nbPorts, "port de réseau écrit", "ports de réseau écrits")} (IfcDistributionPort emboîtés par IfcRelNests) et ${accord(nbConnexions, "connexion")} (IfcRelConnectsPorts) ; sens en FlowDirection, système en PredefinedType.`);
  // Contenance spatiale, typage, propriétés.
  for (const [structure, elements] of contenus) s.ajouter(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid(`rel-contenu|${structure}`)},$,$,$,${liste(elements)},${ref(structure)})`);
  for (const [type, objetsTypes] of typage) s.ajouter(`IFCRELDEFINESBYTYPE(${gid(`rel-type|${type}`)},$,$,$,${liste(objetsTypes)},${ref(type)})`);
  for (const [jeu, objetsMat] of associationsMateriau) s.ajouter(`IFCRELASSOCIATESMATERIAL(${gid(`rel-materiau|${jeu}`)},$,$,$,${liste(objetsMat)},${ref(jeu)})`);
  // Classification (D-065) : IfcClassification par système (source et édition du référentiel chargé, sinon non
  // renseignées), IfcClassificationReference par code (libellé du référentiel), une association par code.
  const parCode = new Map<string, { systeme: string; code: string; libelle: string | null; objets: number[] }>();
  // Ordre déterministe (l'ordre de lecture des objets en base varie) : objets par identifiant, propriétés par nom.
  for (const o of (Object.values(etat.objets) as OccurrenceQuelconque[]).sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))) {
    const idProduit = produits.get(o.id);
    if (!idProduit) continue;
    for (const [k, v] of Object.entries(o.proprietes).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0))) {
      if (!k.startsWith("classification:") || k.endsWith(":libelle")) continue;
      const systeme = k.slice("classification:".length);
      const code = String(v.valeur);
      const cle = `${systeme}\u0000${code}`;
      const e = parCode.get(cle) ?? { systeme, code, libelle: (o.proprietes[`${k}:libelle`]?.valeur as string | undefined) ?? null, objets: [] };
      e.objets.push(idProduit);
      parCode.set(cle, e);
    }
  }
  if (parCode.size) {
    const systemes = new Map<string, number>();
    for (const e of [...parCode.values()].sort((x, y) => (x.systeme < y.systeme ? -1 : x.systeme > y.systeme ? 1 : x.code < y.code ? -1 : x.code > y.code ? 1 : 0))) {
      let idSys = systemes.get(e.systeme);
      if (idSys === undefined) {
        const r = referentielDu(etat, e.systeme);
        idSys = s.ajouter(`IFCCLASSIFICATION(${r ? chaineStep(r.params.source) : "$"},${r?.params.edition ? chaineStep(r.params.edition) : "$"},$,${chaineStep(e.systeme)},$,$,$)`);
        systemes.set(e.systeme, idSys);
      }
      const idRef = s.ajouter(`IFCCLASSIFICATIONREFERENCE($,${chaineStep(e.code)},${e.libelle ? chaineStep(e.libelle) : "$"},${ref(idSys)},$,$)`);
      s.ajouter(`IFCRELASSOCIATESCLASSIFICATION(${gid(`rel-classification|${e.systeme}|${e.code}`)},$,$,$,${liste([...e.objets].sort((x, y) => x - y))},${ref(idRef)})`);
    }
    remarques.add(`${accord(parCode.size, "code de classification écrit", "codes de classification écrits")} (IfcClassificationReference) dans ${accord(systemes.size, "système")} ; codes vérifiés seulement si un référentiel était chargé.`);
  }
  // Connexions des murs (D-038) : extrémités partagées, tés, croisements — IfcRelConnectsPathElements.
  const TYPE_CONNEXION: Record<ExtremiteConnexion, string> = { debut: ".ATSTART.", fin: ".ATEND.", courant: ".ATPATH." };
  let connexions = 0;
  // Niveaux par ordre puis identifiant : ne dépend pas de l'ordre d'insertion de la table (reproductibilité du fichier).
  for (const niveauId of [...niveaux.map((n) => n.id), null]) {
    for (const c of connexionsDuNiveau(etat, niveauId)) {
      const ia = produits.get(c.a);
      const ib = produits.get(c.b);
      if (!ia || !ib) continue;
      // Ordre IFC : RelatingPriorities, RelatedPriorities, RelatedConnectionType, RelatingConnectionType.
      s.ajouter(`IFCRELCONNECTSPATHELEMENTS(${gid(`rel-connexion|${c.a}|${c.b}|${c.extremiteA}|${c.extremiteB}`)},$,$,$,$,${ref(ia)},${ref(ib)},(),(),${TYPE_CONNEXION[c.extremiteB]},${TYPE_CONNEXION[c.extremiteA]})`);
      connexions++;
    }
  }
  if (connexions) remarques.add(`${accord(connexions, "connexion de murs écrite", "connexions de murs écrites")} (IfcRelConnectsPathElements : extrémités, tés, croisements), sans priorités de couches.`);
  // Hypothèses, sources, structure déclarée : propriétés du projet, statut explicite.
  if (etat.site.hypotheses.length) pset(projet, "Fadi_Hypotheses", etat.site.hypotheses.map((h) => `#${prop(h.id, texte(`${h.domaine} — ${h.texte} (statut : ${h.statut})`))}`));
  if (etat.site.sources.length) pset(projet, "Fadi_Sources", etat.site.sources.map((src) => `#${prop(src.id, texte(JSON.stringify(src.champs).slice(0, 2000)))}`));
  if (etat.site.structure) pset(projet, "Fadi_StructureDeclaree", Object.entries(etat.site.structure).map(([k, v]) => `#${prop(k, texte(`${typeof v === "string" ? v : JSON.stringify(v)} (déclarée, à confirmer)`))}`));
  pset(projet, "Fadi_Export", [`#${prop("Revision", `IFCINTEGER(${options.revision})`)}`, `#${prop("Schema", label(SCHEMA_IFC))}`]);
  psets.forEach((p, i) => {
    const ensemble = s.ajouter(`IFCPROPERTYSET(${gid(`pset|${i}|${p.nom}|${p.objets.join(",")}`)},$,${chaineStep(p.nom)},$,(${p.proprietes.join(",")}))`);
    s.ajouter(`IFCRELDEFINESBYPROPERTIES(${gid(`rel-pset|${i}|${p.nom}|${p.objets.join(",")}`)},$,$,$,${liste(p.objets)},${ref(ensemble)})`);
  });
  const aReparer = Object.values(etat.references).filter((r) => r.etat === "a-reparer").length;
  if (aReparer) remarques.add(`${accord(aReparer, "référence à réparer", "références à réparer")} au moment de l'export (non portées par l'IFC).`);
  const natives = (Object.values(etat.objets) as OccurrenceQuelconque[]).reduce((n, o) => n + Object.keys(o.proprietes).filter((k) => k.startsWith("natif:")).length, 0);
  if (natives) remarques.add(`${accord(natives, "propriété d'import natif (natif:*) non exportée", "propriétés d'import natif (natif:*) non exportées")} (conservées dans le paquet natif).`);

  const entete = [
    "ISO-10303-21;",
    "HEADER;",
    `FILE_DESCRIPTION(('ViewDefinition [ReferenceView]'),'2;1');`,
    `FILE_NAME(${chaineStep(`${options.projet.code}_revision_${options.revision}.ifc`)},${chaineStep(options.horodatage)},(${chaineStep(options.auteur ?? "")}),(''),'Fadi — Atelier (atelier-model, écriture directe)','Fadi','');`,
    `FILE_SCHEMA(('${SCHEMA_IFC}'));`,
    "ENDSEC;",
    "DATA;",
  ];
  const contenu = [...entete, ...s.lignes, "ENDSEC;", "END-ISO-10303-21;", ""].join("\n");
  // Contrôle croisé annexe C (D-111) : une classe IFC déclarée différente de l'annexe C est nommée, jamais suivie.
  for (const x of controleClassesIfc(etat)) remarques.add(`${x.message}.`);
  const ordre = ["niveau", "mur", "porte", "fenetre", "ouverture", "dalle", "toiture", "escalier", "poteau", "piece", "espace", "noyau:ascenseur", "zone", "solide", "solide-exact", "assemblage", "piece-mecanique", "liaison", "trame", "poutre", "plaque", "assemblage-structurel", "soudure", "armature", "coulage", "assemblage-soude", "ossature", "element-bois", "panneau-clt", "assemblage-bois", "tole", "segment-reseau", "raccord-reseau", "vanne", "equipement-reseau", "support-reseau", "reseau-connexe", "plafond", "coque", "rampe", "echelle", "mur-rideau", "terrain", "reservation", "installation-chantier", "surface-libre", "garde-corps", "bloc-occurrence", "objet-importe", "cotation", "texte", "etiquette", "annotation-fabrication", "esquisse", "reference-plan", "nuage-de-points"];
  const qualifies = preuvesNoyaux.filter((n) => n.etat === "qualifie").length;
  return {
    contenu,
    rapport: {
      format: "IFC4X3_ADD2",
      sens: "export",
      classes: [...lignes.values()].sort((a, b) => ordre.indexOf(a.classe) - ordre.indexOf(b.classe)),
      remarques: [...remarques],
      aReparer,
      ...(demandesIfc.length ? { liensIfcNoyaux: relireLiensIfcAtelier(contenu, options, demandesIfc) } : {}),
      noyaux: {
        etat: preuvesNoyaux.length && qualifies === preuvesNoyaux.length ? "qualifie" : "non-evalue",
        ...(!preuvesNoyaux.length ? { motif: "aucun-noyau-natif" as const } : {}),
        declares: preuvesNoyaux.length, qualifies, details: preuvesNoyaux,
      },
    },
  };
}

export interface RefusObjetIfcBcf {
  readonly objet: string;
  readonly guid: string;
  readonly motif: "proxy" | "mur-importe-non-qualifie" | "revision-non-prouvee" | "ambigu";
}

/** Un mur importé ne reçoit pas la qualification d'un mur dessiné : l'alignement de repli n'est pas une preuve. */
function refusMurBcf(o: OccurrenceQuelconque, etat: ModeleAtelier): RefusObjetIfcBcf["motif"] | null {
  if (o.classe !== "mur") return null;
  const importe = o.proprietes[RANG_NATIF]?.provenance === "import"
    || Object.entries(o.proprietes).some(([k, p]) => k.startsWith("natif:") && p.provenance === "import");
  if (!importe) return null;
  const declare = (cle: string, valeur: string) => {
    const p = o.proprietes[cle];
    return p?.provenance === "import" && p.statut === "declaree" && p.valeur === valeur;
  };
  const { a, b, alignement, epaisseur, hauteur } = o.params;
  const niveau = o.niveauId ? etat.niveaux[o.niveauId] : undefined;
  const definition = o.definitionId ? etat.definitions[o.definitionId] : undefined;
  const preuve = o.proprietes[PREUVE_MUR_Q02];
  if (preuve?.provenance !== "import" || preuve.statut !== "declaree") return "mur-importe-non-qualifie";
  if (preuve.valeur !== signatureMurQ02(o, etat)) return "revision-non-prouvee";
  return !!niveau && Number.isFinite(niveau.elevation)
    && definition?.classe === "mur" && (definition.id === "mur" || definition.id === "cloison")
    && declare("natif:kind", "wall") && declare("natif:lineRef", "axe") && alignement === "axe"
    && a.frame === "local" && b.frame === "local" && a.unit === "m" && b.unit === "m"
    && [a.x, a.y, b.x, b.y].every(Number.isFinite)
    && Math.hypot(b.x - a.x, b.y - a.y) > TOLERANCE_REDUCTEUR
    && epaisseur.unit === "m" && Number.isFinite(epaisseur.value) && epaisseur.value > 0
    && hauteur?.unit === "m" && Number.isFinite(hauteur.value) && hauteur.value > 0 ? null : "mur-importe-non-qualifie";
}

/** Index et motifs, issus de l'IFC effectivement écrit et de la révision fournie ; aucune mutation du modèle. */
export function atelierIfcAncragesBcf(etat: ModeleAtelier, options: OptionsExportIfc): {
  readonly produits: ReadonlyMap<string, string>;
  readonly refus: readonly RefusObjetIfcBcf[];
} {
  const contenu = exporterIfc(etat, options).contenu;
  const emises = new Map<string, string | null>();
  for (const m of contenu.matchAll(/^#\d+=(IFC[A-Z0-9]+)\('([0-3][0-9A-Za-z_$]{21})',/gm)) {
    const classe = m[1]!, guid = m[2]!;
    emises.set(guid, emises.has(guid) ? null : classe);
  }
  const produits = new Map<string, string>(), refus: RefusObjetIfcBcf[] = [];
  for (const o of Object.values(etat.objets)) {
    const guid = guidIfc(`${options.projet.id}|${o.id}`);
    const classe = emises.get(guid);
    const motif = classe === null ? "ambigu" : classe === "IFCBUILDINGELEMENTPROXY" ? "proxy"
      : classe === "IFCWALL" ? refusMurBcf(o, etat) : null;
    if (motif) refus.push({ objet: o.id, guid, motif });
    else if (classe && !classe.startsWith("IFCREL") && !classe.startsWith("IFCPROPERTY")
      && !classe.endsWith("TYPE") && !["IFCPROJECT", "IFCSITE", "IFCBUILDING", "IFCBUILDINGSTOREY", "IFCGROUP", "IFCZONE", "IFCELEMENTQUANTITY"].includes(classe)) produits.set(o.id, guid);
  }
  return { produits, refus };
}

/** Contrat LOD-5 conservé pour les appelants qui n'affichent que les produits ancrables. */
export function atelierIfcProduitsBcf(etat: ModeleAtelier, options: OptionsExportIfc): ReadonlyMap<string, string> {
  return atelierIfcAncragesBcf(etat, options).produits;
}

/** Égalité du contour indépendamment du premier sommet ou de l'orientation, à coordonnées natives égales. */
function contoursIdentiques(a: readonly Vec[], b: readonly Vec[]): boolean {
  if (a.length < 3 || a.length !== b.length) return false;
  const n = a.length;
  const egaux = (p: Vec, q: Vec) => p.x === q.x && p.y === q.y;
  return b.some((q, i) => egaux(a[0]!, q) && ([1, -1] as const).some((sens) =>
    a.every((p, j) => egaux(p, b[(i + sens * j + n) % n]!))));
}

/** Tout recouvrement/contact rend ambiguë la création d'une deuxième ouverture de même hôte. */
function contoursEnConflit(a: readonly Point2[], b: readonly Point2[]): boolean {
  if (a.length < 3 || b.length < 3) return true;
  const touche = (p: Vec, q: readonly Vec[]) =>
    pointDansPolygone(p, q) || q.some((r, i) => projectionSurSegment(p, r, q[(i + 1) % q.length]!).distance <= 1e-9);
  return a.some((p) => touche(p, b)) || b.some((p) => touche(p, a))
    || a.some((p, i) => b.some((q, j) => intersectionSegments(p, a[(i + 1) % a.length]!, q, b[(j + 1) % b.length]!) !== null));
}

function ouvertesTriees<T extends { id: string }>(l: T[]): T[] {
  return [...l].sort((a, b) => (a.id < b.id ? -1 : 1));
}
