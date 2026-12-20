/** Qualification séparée de l'export historique : aucune géométrie ni cote n'est créée par cette lecture. */
import type { Contour, ModeleAtelier, Occurrence } from "../modele.js";
import { etendueEspace } from "../espaces-volume.js";
import { pt, TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL, TOLERANCE_REDUCTEUR } from "../unites.js";
import { airePlanQualifiee, memeEmpriseQualifiee, type AirePlanQualifiee } from "./contours-qualification.js";
import { empreinteDe } from "../documents/empreinte.js";
import { lireStep, type StepEntite, type StepValeur } from "../studio/import-ifc/step.js";

export interface SectionPoteauAttestee {
  projetId: string;
  revision: number;
  poteauId: string;
  niveauId: string;
  /** Référence précise d'une source structure vérifiée en amont par l'appelant. */
  sourceStructure: string;
  profil: "rectangle";
  largeurM: number;
  profondeurM: number;
}

const str = (v: StepValeur | undefined) => v?.t === "str" ? v.v : undefined;
const n = (v: StepValeur | undefined) => v?.t === "ref" ? v.n : undefined;
const num = (v: StepValeur | undefined) => v?.t === "num" ? v.v : undefined;
const liste = (v: StepValeur | undefined) => v?.t === "list" ? v.v : [];
const positif = (v: number | undefined): v is number => v !== undefined && Number.isFinite(v) && v > 0;
const concordeStep = (a: number | undefined, b: number) => positif(a) && a === Math.round(b * 1e9) / 1e9;

export function lecteurQualificationIfc(contenu: string, guid: (cle: string) => string) {
  const parGuid = new Map<string, StepEntite[]>();
  const parType = new Map<string, StepEntite[]>();
  let entites: Map<number, StepEntite> | undefined;
  try {
    const fichier = lireStep(contenu);
    if (fichier.schemas.length === 1 && fichier.schemas[0] === "IFC4X3_ADD2") entites = fichier.entites;
  } catch { /* STEP non lisible : aucune preuve de qualification. */ }
  for (const e of entites?.values() ?? []) {
    const types = parType.get(e.type);
    if (types) types.push(e);
    else parType.set(e.type, [e]);
    const g = str(e.attrs[0]);
    if (g !== undefined) {
      const entrees = parGuid.get(g);
      if (entrees) entrees.push(e);
      else parGuid.set(g, [e]);
    }
  }
  const objet = (cle: string, type: string) => {
    const correspondances = parGuid.get(guid(cle));
    return correspondances?.length === 1 && correspondances[0]?.type === type ? correspondances[0] : undefined;
  };
  const lire = (v: StepValeur | undefined) => { const id = n(v); return id === undefined ? undefined : entites?.get(id); };
  const relations = (type: string) => parType.get(type) ?? [];
  return { objet, lire, relations };
}

type MotifPoteau = "niveau-non-resolu" | "section-non-attestee" | "section-ambigue"
  | "section-non-concordante" | "lien-ifc-non-concordant" | "hauteur-non-attestee" | "corps-ifc-non-concordant";

export interface PoteauQualifie {
  objetId: string;
  niveauId: string | null;
  sourceStructure: string | null;
  sectionM2: number | null;
  volumeM3: number | null;
  globalId: string | null;
  motifs: MotifPoteau[];
}

/** La preuve est fournie pour une révision précise et ne résulte ni d'un nom ni d'une valeur par défaut. */
export function qualifierPoteaux(
  etat: ModeleAtelier,
  contenu: string,
  projetId: string,
  revision: number,
  guid: (cle: string) => string,
  preuves: readonly SectionPoteauAttestee[],
): PoteauQualifie[] {
  let ifc: ReturnType<typeof lecteurQualificationIfc> | undefined;
  const parObjet = new Map<string, SectionPoteauAttestee[]>();
  for (const p of preuves) if (p.projetId === projetId && p.revision === revision) {
    const liste = parObjet.get(p.poteauId);
    if (liste) liste.push(p);
    else parObjet.set(p.poteauId, [p]);
  }
  return Object.values(etat.objets).flatMap((o) => {
    if (o.classe !== "poteau") return [];
    const r: PoteauQualifie = { objetId: o.id, niveauId: o.niveauId, sourceStructure: null,
      sectionM2: null, volumeM3: null, globalId: null, motifs: [] };
    const refs = parObjet.get(o.id) ?? [];
    const p = refs[0];
    if (!o.niveauId || !Number.isFinite(etat.niveaux[o.niveauId]?.elevation)) r.motifs.push("niveau-non-resolu");
    if (refs.length > 1) r.motifs.push("section-ambigue");
    else if (!p || !p.sourceStructure.trim()) r.motifs.push("section-non-attestee");
    else if (p.niveauId !== o.niveauId || p.profil !== "rectangle" || o.params.formeId !== "rectangle"
      || o.params.largeur.unit !== "m" || o.params.profondeur.unit !== "m"
      || !positif(p.largeurM) || !positif(p.profondeurM) || !positif(p.largeurM * p.profondeurM)
      || o.params.largeur.value !== p.largeurM || o.params.profondeur.value !== p.profondeurM) {
      r.motifs.push("section-non-concordante");
    }
    if (r.motifs.length || !p || !o.niveauId) return [r];
    ifc ??= lecteurQualificationIfc(contenu, guid);
    const objet = ifc.objet(o.id, "IFCCOLUMN");
    const niveau = ifc.objet(`niveau|${o.niveauId}`, "IFCBUILDINGSTOREY");
    const liens = objet ? ifc.relations("IFCRELCONTAINEDINSPATIALSTRUCTURE").filter((rel) =>
      liste(rel.attrs[4]).filter((m) => n(m) === objet.n).length > 0) : [];
    if (!objet || !niveau || liens.length !== 1 || n(liens[0]!.attrs[5]) !== niveau.n
      || liste(liens[0]!.attrs[4]).filter((m) => n(m) === objet.n).length !== 1
      || n(ifc.lire(objet.attrs[5])?.attrs[0]) !== n(niveau.attrs[5])) {
      r.motifs.push("lien-ifc-non-concordant");
      return [r];
    }
    const h = o.params.hauteur?.unit === "m" ? o.params.hauteur.value : undefined;
    r.globalId = guid(o.id);
    r.sectionM2 = p.largeurM * p.profondeurM;
    r.sourceStructure = p.sourceStructure;
    if (!positif(h)) { r.motifs.push("hauteur-non-attestee"); return [r]; }
    const definition = ifc.lire(objet.attrs[6]);
    const corps = liste(definition?.attrs[2]).map(ifc.lire).filter((s) =>
      s?.type === "IFCSHAPEREPRESENTATION" && str(s.attrs[1]) === "Body");
    const items = liste(corps[0]?.attrs[3]);
    const extrusion = ifc.lire(items[0]);
    const profil = ifc.lire(extrusion?.attrs[0]);
    if (corps.length !== 1 || items.length !== 1 || extrusion?.type !== "IFCEXTRUDEDAREASOLID"
      || profil?.type !== "IFCRECTANGLEPROFILEDEF" || !concordeStep(num(profil.attrs[3]), p.largeurM)
      || !concordeStep(num(profil.attrs[4]), p.profondeurM) || !concordeStep(num(extrusion.attrs[3]), h)
      || !positif(r.sectionM2 * h)) {
      r.motifs.push("corps-ifc-non-concordant");
    } else r.volumeM3 = r.sectionM2 * h;
    return [r];
  }).sort((a, b) => a.objetId.localeCompare(b.objetId, "fr"));
}

export interface RapprochementEspacePiece {
  niveauId: string | null;
  code: string | null;
  espacesIds: string[];
  piecesIds: string[];
  aireDeclareeM2: number | null;
  aireNetteM2: number | null;
  hauteurM: number | null;
  volumeM3: number | null;
  motifs: ("cle-absente" | "sans-correspondance" | "correspondance-ambigue" | "contour-non-qualifie"
    | "aire-declaree-non-attestee" | "aire-divergente" | "emprise-divergente" | "hauteur-non-attestee" | "hauteur-divergente")[];
}

export interface EspacesPiecesQualifies {
  espacesDeclares: number;
  piecesDessinees: number;
  rapprochements: RapprochementEspacePiece[];
}

const aireCompatible = (a: number, b: number) =>
  Math.abs(a - b) <= Math.max(TOLERANCE_AIRE_ABS, TOLERANCE_AIRE_REL * Math.max(a, b));

/** Un compte de chaque côté, un seul métrage net par rapprochement univoque. */
export function qualifierEspacesPieces(etat: ModeleAtelier): EspacesPiecesQualifies {
  const result: EspacesPiecesQualifies = { espacesDeclares: 0, piecesDessinees: 0, rapprochements: [] };
  type Groupe = { espaces: Occurrence<"espace">[]; pieces: Occurrence<"piece">[]; cleValide: boolean };
  const groupes = new Map<string, Groupe>();
  for (const o of Object.values(etat.objets)) {
    if (o.classe !== "piece" && o.classe !== "espace") continue;
    const cleValide = !!o.niveauId && !!etat.niveaux[o.niveauId] && !!o.params.code?.trim();
    const cle = cleValide ? JSON.stringify([o.niveauId, o.params.code]) : JSON.stringify([o.classe, o.id, "sans-cle"]);
    const g = groupes.get(cle) ?? { espaces: [], pieces: [], cleValide };
    if (o.classe === "espace") { g.espaces.push(o); result.espacesDeclares++; }
    else { g.pieces.push(o); result.piecesDessinees++; }
    groupes.set(cle, g);
  }
  for (const [, g] of [...groupes].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const e = g.espaces[0], p = g.pieces[0], premier = e ?? p;
    const declaration = g.espaces.length === 1 && e?.params.aireDeclaree?.unit === "m2" ? e.params.aireDeclaree.value : undefined;
    const r: RapprochementEspacePiece = {
      niveauId: premier?.niveauId ?? null, code: premier?.params.code ?? null,
      espacesIds: g.espaces.map((x) => x.id).sort(), piecesIds: g.pieces.map((x) => x.id).sort(),
      aireDeclareeM2: positif(declaration) ? declaration : null, aireNetteM2: null, hauteurM: null, volumeM3: null, motifs: [],
    };
    result.rapprochements.push(r);
    if (!g.cleValide) r.motifs.push("cle-absente");
    else if (g.espaces.length > 1 || g.pieces.length > 1) r.motifs.push("correspondance-ambigue");
    else if (!e || !p) r.motifs.push("sans-correspondance");
    else {
      const plan = airePlanQualifiee([p.params]);
      const espace = airePlanQualifiee(e.params.polygones);
      if (plan.motif || espace.motif) r.motifs.push("contour-non-qualifie");
      else if (!positif(declaration)) r.motifs.push("aire-declaree-non-attestee");
      else if (!aireCompatible(plan.aireM2, declaration) || !aireCompatible(plan.aireM2, espace.aireM2)) r.motifs.push("aire-divergente");
      else if (e.params.polygones.length !== 1 || !memeEmpriseQualifiee(p.params, e.params.polygones[0]!)) r.motifs.push("emprise-divergente");
      else {
        r.aireNetteM2 = plan.aireM2;
        const etendue = (e.params.hauteur && e.params.hauteur.unit !== "m") || (e.params.hauteur && e.params.niveauHautId)
          ? null : etendueEspace(etat, e);
        const hEspace = etendue ? etendue[1] - etendue[0] : undefined;
        const hPiece = p.params.hauteur?.unit === "m" ? p.params.hauteur.value : undefined;
        if (((e.params.niveauHautId || e.params.hauteur) && !positif(hEspace)) || (p.params.hauteur && !positif(hPiece))) {
          r.motifs.push("hauteur-non-attestee");
        } else if (positif(hEspace) && positif(hPiece) && Math.abs(hEspace - hPiece) > TOLERANCE_REDUCTEUR) {
          r.motifs.push("hauteur-divergente");
        } else {
          const h = hEspace ?? hPiece;
          if (!positif(h) || !positif(h * plan.aireM2)) r.motifs.push("hauteur-non-attestee");
          else { r.hauteurM = h; r.volumeM3 = h * plan.aireM2; }
        }
      }
    }
  }
  return result;
}

export interface ToitureQualifiee {
  toitureId: string;
  niveauId: string | null;
  etat: "qualifie" | "non-evalue";
  toitGlobalId: string | null;
  plaqueGlobalId: string | null;
  aireNetteProjeteeM2: number | null;
  anneaux: { empreinteContour: string; fonction: null }[];
  motif: Exclude<AirePlanQualifiee["motif"], null> | "niveau-non-resolu" | "plaque-non-qualifiee" |
    "lien-ifc-non-concordant" | "contour-ifc-non-concordant" | null;
}

function profilPlaqueIfc(ifc: ReturnType<typeof lecteurQualificationIfc>, plaque: StepEntite): Contour | null {
  const definition = ifc.lire(plaque.attrs[6]);
  const corps = liste(definition?.attrs[2]).map(ifc.lire).filter((s) =>
    s?.type === "IFCSHAPEREPRESENTATION" && str(s.attrs[1]) === "Body" && str(s.attrs[2]) === "SweptSolid");
  const items = liste(corps[0]?.attrs[3]);
  const extrusion = ifc.lire(items[0]);
  const profil = ifc.lire(extrusion?.attrs[0]);
  if (corps.length !== 1 || items.length !== 1 || extrusion?.type !== "IFCEXTRUDEDAREASOLID"
    || (profil?.type !== "IFCARBITRARYCLOSEDPROFILEDEF" && profil?.type !== "IFCARBITRARYPROFILEDEFWITHVOIDS")) return null;
  const boucle = (valeur: StepValeur | undefined) => {
    const polyline = ifc.lire(valeur);
    if (polyline?.type !== "IFCPOLYLINE") return null;
    const refs = liste(polyline.attrs[0]);
    if (refs.length < 4 || n(refs[0]) === undefined || n(refs[0]) !== n(refs.at(-1))) return null;
    const points = refs.slice(0, -1).map((ref) => {
      const point = ifc.lire(ref);
      const [x, y, ...suite] = liste(point?.attrs[0]);
      const a = num(x), b = num(y);
      return point?.type === "IFCCARTESIANPOINT" && !suite.length && a !== undefined && b !== undefined ? pt(a, b) : null;
    });
    return points.every((p) => p !== null) ? points : null;
  };
  const contour = boucle(profil.attrs[2]);
  const trous = liste(profil.attrs[3]).map(boucle);
  return contour && trous.every((t) => t !== null) ? { contour, trous } : null;
}

/** Une aire projetée, portée par la plaque vérifiée ; le parent IFC ne crée pas une seconde quantité. */
export function qualifierToitures(etat: ModeleAtelier, contenu: string, guid: (cle: string) => string): ToitureQualifiee[] {
  let ifc: ReturnType<typeof lecteurQualificationIfc> | undefined;
  return Object.values(etat.objets).flatMap((o) => {
    if (o.classe !== "toiture") return [];
    const r: ToitureQualifiee = {
      toitureId: o.id, niveauId: o.niveauId, etat: "non-evalue", motif: null,
      toitGlobalId: null, plaqueGlobalId: null, aireNetteProjeteeM2: null, anneaux: [],
    };
    const air = airePlanQualifiee([o.params]);
    if (!o.niveauId || !Number.isFinite(etat.niveaux[o.niveauId]?.elevation)) r.motif = "niveau-non-resolu";
    else if (air.motif) r.motif = air.motif;
    else if (o.params.type !== "plate" || o.params.pente || o.params.epaisseur.unit !== "m" || !positif(o.params.epaisseur.value)) {
      r.motif = "plaque-non-qualifiee";
    } else {
      ifc ??= lecteurQualificationIfc(contenu, guid);
      const toit = ifc.objet(o.id, "IFCROOF");
      const plaque = ifc.objet(`pan|${o.id}`, "IFCSLAB");
      const rel = ifc.objet(`rel-toit|${o.id}`, "IFCRELAGGREGATES");
      const niveau = ifc.objet(`niveau|${o.niveauId}`, "IFCBUILDINGSTOREY");
      const autresParents = plaque ? ifc.relations("IFCRELAGGREGATES").filter((g) =>
        liste(g.attrs[5]).some((m) => n(m) === plaque.n)) : [];
      const emplacements = toit ? ifc.relations("IFCRELCONTAINEDINSPATIALSTRUCTURE").filter((g) =>
        liste(g.attrs[4]).some((m) => n(m) === toit.n)) : [];
      const typePlaque = plaque?.attrs[8];
      const placementNiveau = n(niveau?.attrs[5]);
      if (!toit || !plaque || !rel || !niveau || typePlaque?.t !== "enum" || typePlaque.v !== "ROOF"
        || n(rel.attrs[4]) !== toit.n || liste(rel.attrs[5]).length !== 1 || n(liste(rel.attrs[5])[0]) !== plaque.n
        || autresParents.length !== 1 || emplacements.length !== 1 || n(emplacements[0]!.attrs[5]) !== niveau.n
        || placementNiveau === undefined || n(ifc.lire(plaque.attrs[5])?.attrs[0]) !== placementNiveau
        || ifc.relations("IFCRELVOIDSELEMENT").some((v) => n(v.attrs[4]) === toit.n || n(v.attrs[4]) === plaque.n)) {
        r.motif = "lien-ifc-non-concordant";
      } else {
        const contourIfc = profilPlaqueIfc(ifc, plaque);
        if (!contourIfc || airePlanQualifiee([contourIfc]).motif || !memeEmpriseQualifiee(o.params, contourIfc)) {
          r.motif = "contour-ifc-non-concordant";
        } else {
          r.etat = "qualifie";
          r.toitGlobalId = guid(o.id);
          r.plaqueGlobalId = guid(`pan|${o.id}`);
          r.aireNetteProjeteeM2 = air.aireM2;
          r.anneaux = o.params.trous.map((trou) => ({ empreinteContour: empreinteDe(trou), fonction: null }));
        }
      }
    }
    return [r];
  }).sort((a, b) => a.toitureId < b.toitureId ? -1 : a.toitureId > b.toitureId ? 1 : 0);
}
