/** Entrée volontairement distincte de l'import historique, sans rapprochement spatial implicite. */
import { ANNOTATIONS_VIDES, type SourceLocalIfc } from "./annotations.js";
import { globalIdsNiveaux } from "./echanges-ifc.js";
import { sha256Hex } from "./empreinte.js";
import { creerGroupeDepuisFaces, modeleVide, modifierAnnotations, positionsFace, newell, type Modele } from "./geometrie-libre.js";
import { dependDeDefinitionRepetee, type FichierStep, enumDe, lireStep, listeDe, nombreDe, refDe, refsDe, texteDe, type ArgStep, type EntiteIfcStep as Entite } from "./ifc-step.js";
import { exporterIfcStructure, importerIfcStructure, lireIfcStructure, texteIfcDe,
  type ChoixImportIfc, type ExportIfcStructure, type LectureIfcStructure, type ResultatImportIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import { creerLecteurQualificationIfc, coordonneeIfcPlanche as arrondir, type ResultatAgregationEtageIfc } from "./lecture-qualification-ifc.js";
import { empreinteSolIfc, solDuLocal, solLocalIfc, locauxTries, mesurerLocal, NOM_LOCAL_MAX, NUMERO_LOCAL_MAX } from "./locaux.js";
import { recouvrementsForts } from "./recouvrements-locaux.js";
import { TOL, v3, type Vec3 } from "./vecteur.js";
import { empreinteModele, texteCanonique } from "./versions-l7.js";

/** Tolérance quand le fichier n'en déclare pas, et plafond (m) d'une tolérance déclarée : au-delà, un sommet est réel. */
const PRECISION_DEFAUT = 1e-6;
const PRECISION_MAX = 1e-3;
/** Refus d'un espace dont le repère n'est pas relié à celui du plan : ses données sont dites, sa place n'est pas évaluée. */
const REPERE_NON_RELIE = "repere-non-relie";
const cle = (n: string) => n.trim().toLocaleLowerCase("fr");
const guid = (s: string | null): s is string => !!s && /^[0-3][0-9A-Za-z_$]{21}$/.test(s);
function ajouter<T>(m: Map<number, T[]>, id: number, valeur: T) {
  const liste = m.get(id) ?? [];
  liste.push(valeur);
  m.set(id, liste);
}

function indexer(fichier: FichierStep) {
  const table = fichier.entites;
  const proprietesAmbigues = new Set<number>();
  const proprietes = new Map<number, Entite[]>();
  // Le chemin relation → jeu → propriété peut être coupé à plusieurs
  // endroits. Réserver tous les numéros possibles sans choisir de gagnant.
  const numerosIncertains = new Set<string>();
  const jeuxVisites = new Set<number>(), valeursVisitees = new Set<number>();
  function candidats(id: number) {
    const unique = table.get(id);
    return unique ? [unique] : fichier.ambiguites?.candidatsProprietes?.get(id) ?? [];
  }
  function reserver(id: number) {
    if (jeuxVisites.has(id)) return;
    jeuxVisites.add(id);
    for (const jeu of candidats(id)) {
      if (jeu.type !== "IFCPROPERTYSET" || texteDe(jeu.args[2]) !== "Pset_SpaceCommon") continue;
      for (const ref of refsDe(jeu.args[4])) {
        if (valeursVisitees.has(ref)) continue;
        valeursVisitees.add(ref);
        for (const p of candidats(ref)) {
          if (p.type !== "IFCPROPERTYSINGLEVALUE" || texteDe(p.args[0]) !== "Reference") continue;
          const numero = texteDe(p.args[2]);
          if (numero?.trim()) numerosIncertains.add(cle(numero));
        }
      }
    }
  }
  for (const [enfant, jeux] of fichier.ambiguites?.proprietes ?? []) {
    if (table.get(enfant)?.type !== "IFCSPACE") continue;
    proprietesAmbigues.add(enfant);
    for (const id of jeux) reserver(id);
  }
  const projets: Entite[] = [];
  for (const e of table.values()) {
    const a = e.args;
    if (e.type === "IFCPROJECT") projets.push(e);
    if (e.type === "IFCRELDEFINESBYPROPERTIES") {
      const id = refDe(a[5]);
      const jeu = id === null ? undefined : table.get(id);
      const ambigu = dependDeDefinitionRepetee(fichier,a[5]);
      for (const enfant of refsDe(a[4])) {
        if (ambigu) {
          proprietesAmbigues.add(enfant);
          if (id !== null && table.get(enfant)?.type === "IFCSPACE") reserver(id);
        }
        if (jeu) ajouter(proprietes, enfant, jeu);
      }
    }
  }
  const unites = projets.length === 1 ? table.get(refDe(projets[0]!.args[8]) ?? -1) : undefined;
  function unite(type: string, nom: string) {
    if (unites?.type !== "IFCUNITASSIGNMENT") return false;
    const choix = refsDe(unites.args[0]).map(id => table.get(id)).filter(u => enumDe(u?.args[1]) === type);
    const u = choix[0];
    return choix.length === 1 && u?.type === "IFCSIUNIT" && u.args[2] === null && enumDe(u.args[3]) === nom;
  }
  // Precision du contexte du projet (unités du fichier) : la plus fine quand il y en a plusieurs ; 1e-6 m à défaut.
  const precisions = (projets.length === 1 ? refsDe(projets[0]!.args[7]) : []).map(id => table.get(id))
    .filter(e => e?.type === "IFCGEOMETRICREPRESENTATIONCONTEXT").map(e => nombreDe(e!.args[3]))
    .filter((v): v is number => v !== null && Number.isFinite(v) && v > 0);
  const precision = precisions.length ? Math.min(PRECISION_MAX, ...precisions) : PRECISION_DEFAUT;
  return { table, proprietes, proprietesAmbigues, numerosIncertains, precision, metres: unite("LENGTHUNIT", "METRE"), aires: unite("AREAUNIT", "SQUARE_METRE") };
}
type Index = ReturnType<typeof indexer>;

/** Sommets voisins écartés de moins que la tolérance du fichier : un seul sommet, le même quel que soit le départ ou le
 *  sens du contour. Un sommet proche mais non voisin (étranglement) n'est jamais réuni : il reste refusé. */
function reunirSommets(b: readonly Vec3[], precision: number): Vec3[] {
  const ecart = (p: Vec3, q: Vec3) => Math.hypot(p.x - q.x, p.y - q.y);
  const debut = b.findIndex((p, i) => ecart(p, b[(i + b.length - 1) % b.length]!) > precision);
  if (debut < 0) return [...b];
  const paquets: Vec3[][] = [];
  for (let i = 0; i < b.length; i++) {
    const p = b[(debut + i) % b.length]!, dernier = paquets[paquets.length - 1];
    if (dernier && ecart(p, dernier[dernier.length - 1]!) <= precision) dernier.push(p);
    else paquets.push([p]);
  }
  // Une suite de petits pas plus longue que la tolérance est une vraie arête : rien n'est réuni.
  if (paquets.some(q => q.some(p => q.some(o => ecart(p, o) > precision)))) return [...b];
  return paquets.map(q => q.reduce((a, p) => (p.x < a.x || (p.x === a.x && p.y < a.y) ? p : a)));
}

function fiche(index: Index, espace: Entite) {
  const motifs: string[] = [];
  const jeux = index.proprietes.get(espace.id) ?? [];
  function champ<T>(jeu: string, nom: string, type: string, lire: (a: ArgStep | undefined) => T | null, unite = true) {
    const q = type.startsWith("IFCQUANTITY");
    const valeurs = jeux.filter(j => j.type === (q ? "IFCELEMENTQUANTITY" : "IFCPROPERTYSET") && (texteDe(j.args[2]) === jeu || (q && texteDe(j.args[2]) === "BaseQuantities")))
      .flatMap(j => refsDe(j.args[q ? 5 : 4])).map(id => index.table.get(id)).filter(p => texteDe(p?.args[0]) === nom);
    const p = valeurs[0];
    if (!p) return null;
    const valeur = p.type === type && unite && p.args[q ? 2 : 3] === null ? lire(p.args[q ? 3 : 2]) : null;
    if (valeurs.length === 1 && valeur !== null) return valeur;
    motifs.push(nom + "-ambigu-ou-invalide");
    return null;
  }
  const aire = (a: ArgStep | undefined) => {
    const n = nombreDe(a);
    return n !== null && Number.isFinite(n) && n >= 0 ? n : null;
  };
  const name = texteDe(espace.args[2]), longName = texteDe(espace.args[7]);
  const atelier = jeux.some(j => j.type === "IFCPROPERTYSET" && texteDe(j.args[2]) === "Fadi_Identite");
  const code = atelier && name?.trim() && name !== longName ? name : null;
  const numero = champ("Pset_SpaceCommon", "Reference", "IFCPROPERTYSINGLEVALUE", texteDe)?.trim() || null;
  const aireDeclaree = champ("Fadi_Piece", "AireDeclaree", "IFCPROPERTYSINGLEVALUE", a =>
    a && typeof a === "object" && "type" in a && a.type === "IFCAREAMEASURE" ? aire(a.valeur) : null, index.aires);
  // L'Atelier écrit `.F.` quand la source ne relie pas le repère de l'espace à celui du plan : sa place n'est pas évaluée.
  const repereRelie = champ("Fadi_Piece", "RepereRelieAuPlan", "IFCPROPERTYSINGLEVALUE", a => {
    const v = a && typeof a === "object" && "type" in a && a.type === "IFCBOOLEAN" ? enumDe(a.valeur) : null;
    return v === "T" ? true : v === "F" ? false : null;
  });
  const aireNette = champ("Qto_SpaceBaseQuantities", "NetFloorArea", "IFCQUANTITYAREA", aire, index.aires);
  const hauteur = champ("Qto_SpaceBaseQuantities", "Height", "IFCQUANTITYLENGTH", a => aire(a) || null, index.metres);
  for (const [k,v] of Object.entries({ name, nom: longName, code, numero, aireDeclaree, aireNette, hauteur })) {
    if (v === null || (typeof v === "string" && !v.trim())) motifs.push(k + "-absent");
  }
  if (atelier && name && name === longName) motifs.push("code-indiscernable-du-nom");
  return { reference: espace.id, globalId: texteDe(espace.args[0]), name, longName, code,
    numero, aireDeclaree, aireNette, hauteur, ...(repereRelie === null ? {} : { repereRelie }), motifs };
}

class Refus extends Error {}
function exiger(condition: unknown, motif: string): asserts condition {
  if (!condition) throw new Refus(motif);
}

function lireContour(index: Index, espace: Entite, lien: Extract<ResultatAgregationEtageIfc, { ok: true }>, altitude: number) {
  function obtenir(a: ArgStep | undefined, type: string) {
    const e = index.table.get(refDe(a) ?? -1);
    exiger(e?.type === type, type + "-absent-ou-incompatible");
    return e;
  }
  function coordonnees(e: Entite, dimension: number) {
    const v = listeDe(e.args[0]);
    exiger(v.length === dimension && v.every(x => typeof x === "number" && Number.isFinite(x)), "coordonnees-invalides");
    return v as readonly number[];
  }
  function axes(a: ArgStep | undefined) {
    const ax = obtenir(a, "IFCAXIS2PLACEMENT3D");
    for (const i of [1,2]) {
      if (ax.args[i] === null) continue;
      const d = coordonnees(obtenir(ax.args[i], "IFCDIRECTION"), 3);
      exiger(d.every((x,j) => j === (i === 1 ? 2 : 0) ? x > 0 : x === 0), "rotation-non-prise-en-charge");
    }
    return coordonnees(obtenir(ax.args[0], "IFCCARTESIANPOINT"), 3);
  }
  exiger(lien.metreDeclare && index.metres, "unite-longueur-incompatible");
  if (!lien.placement.ok) throw new Refus(lien.placement.motif);
  // Le lecteur compose les origines. Pour une emprise XY, n’accepter que les
  // translations tant que le lecteur ne fournit pas les axes composés.
  let placement = obtenir(espace.args[5], "IFCLOCALPLACEMENT");
  for (let i = 0; i < 4; i++) {
    axes(placement.args[1]);
    if (i < 3) placement = obtenir(placement.args[0], "IFCLOCALPLACEMENT");
  }
  const [x,y,z] = lien.placement.origineEspace;
  exiger(z === lien.placement.origineEtage[2], "sol-decale");
  exiger(lien.elevation === null || Math.abs(lien.elevation - z) < 0.5e-9, "altitude-contradictoire");
  exiger(Math.round(z * 1e6) / 1e6 === altitude, "altitude-importee-incoherente");
  const forme = obtenir(espace.args[6], "IFCPRODUCTDEFINITIONSHAPE");
  const reps = listeDe(forme.args[2]).map(a => obtenir(a, "IFCSHAPEREPRESENTATION"));
  function unique(r: Entite) {
    const items = listeDe(r.args[3]);
    exiger(items.length === 1, "contours-multiples-ou-absents");
    return items[0];
  }
  const brutes: Vec3[][] = [];
  let reunis = 0;
  function normaliser(pts: Vec3[], trou = false) {
    brutes.push(pts);
    const lus = pts.filter((p,i) => i === 0 || !egal(p,pts[i-1]!));
    if (lus.length > 1 && egal(lus[0]!,lus[lus.length-1]!)) lus.pop();
    const b = reunirSommets(lus, index.precision);
    reunis += lus.length - b.length;
    exiger(b.length >= 3, trou ? "trou-degenere" : "contour-degenere");
    exiger(b.every(p => Number.isFinite(p.x) && Number.isFinite(p.y)), "coordonnees-invalides");
    for (let i = 0; i < b.length; i++) for (const q of b.slice(i+1)) {
      const p = b[i]!, d = Math.hypot(p.x-q.x,p.y-q.y);
      exiger(d > 0, "sommet-repete");
      if (d <= TOL) throw new Refus("sommets-sous-tolerance " + JSON.stringify([p,q]) + " distance " + d + " m");
    }
    return b;
  }
  function polyligne(a: ArgStep | undefined, trou = false) {
    const poly = obtenir(a, "IFCPOLYLINE");
    const pts = listeDe(poly.args[0]).map(p => {
      const xy = coordonnees(obtenir(p, "IFCCARTESIANPOINT"), 2);
      return v3(x + xy[0]!, y + xy[1]!, altitude);
    });
    exiger(pts.length >= 4 && egal(pts[0]!, pts[pts.length-1]!), "contour-ouvert");
    return normaliser(pts,trou);
  }
  const pieds = reps.filter(r => texteDe(r.args[1]) === "FootPrint");
  exiger(pieds.length === 1, "emprise-absente-ou-multiple");
  const points = polyligne(unique(pieds[0]!));
  const corps = reps.filter(r => texteDe(r.args[1]) === "Body");
  exiger(corps.length <= 1 && reps.length === 1 + corps.length, "representations-ambigues");
  let trous: Vec3[][] = [];
  if (corps[0] && texteDe(corps[0].args[2]) === "SurfaceModel") {
    const surface = obtenir(unique(corps[0]), "IFCFACEBASEDSURFACEMODEL");
    function seul(e: Entite, type: string) {
      const liste = listeDe(e.args[0]);
      exiger(liste.length === 1, "surface-ambigue");
      return obtenir(liste[0],type);
    }
    const face = seul(seul(surface,"IFCCONNECTEDFACESET"),"IFCFACE");
    const bornes = listeDe(face.args[0]).map(a => index.table.get(refDe(a) ?? -1));
    const ext = bornes.filter(b => b?.type === "IFCFACEOUTERBOUND");
    function boucle(b: Entite | undefined, trou: boolean) {
      exiger(b && (trou ? b.type === "IFCFACEBOUND" : b.type === "IFCFACEOUTERBOUND")
        && enumDe(b.args[1]) === "T", "borne-invalide");
      return normaliser(listeDe(obtenir(b.args[0],"IFCPOLYLOOP").args[0]).map(a => {
        const p = coordonnees(obtenir(a,"IFCCARTESIANPOINT"),3);
        exiger(p[2] === 0,"sol-decale");
        return v3(x+p[0]!,y+p[1]!,altitude);
      }),trou);
    }
    exiger(ext.length === 1 && equivalents(points,boucle(ext[0],false)), "profil-contradictoire");
    trous = bornes.filter(b => b !== ext[0]).map(b => boucle(b,true));
  } else if (corps[0]) {
    const solide = obtenir(unique(corps[0]), "IFCEXTRUDEDAREASOLID");
    const profil = index.table.get(refDe(solide.args[0]) ?? -1);
    const direction = coordonnees(obtenir(solide.args[2], "IFCDIRECTION"), 3);
    exiger(direction[0] === 0 && direction[1] === 0 && direction[2]! > 0, "extrusion-oblique");
    exiger((profil?.type === "IFCARBITRARYCLOSEDPROFILEDEF" || profil?.type === "IFCARBITRARYPROFILEDEFWITHVOIDS")
      && enumDe(profil.args[0]) === "AREA" && axes(solide.args[1]).every(v => v === 0)
      && equivalents(points, polyligne(profil.args[2])), "profil-contradictoire");
    if (profil.type === "IFCARBITRARYPROFILEDEFWITHVOIDS") {
      trous = listeDe(profil.args[3]).map(a => polyligne(a,true));
      exiger(trous.length, "trou-absent");
    }
  }
  verifierAnneaux([points,...trous]);
  return { exterieur: points, trous, brutes, nettoye: reunis > 0 };
}

// Les anneaux sont coplanaires. Les segments voisins ne peuvent partager que leur extrémité.
function verifierAnneaux(boucles: Vec3[][]) {
  const cote = (a: Vec3,b: Vec3,p: Vec3) => (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);
  // TOL sépare les sommets (I3). Un point proche d’une arête sans y appartenir
  // ne forme pas une intersection (I4).
  function surSegment(a: Vec3,b: Vec3,p: Vec3) {
    return cote(a,b,p) === 0 && (p.x-a.x)*(p.x-b.x) <= 0 && (p.y-a.y)*(p.y-b.y) <= 0;
  }
  function dedans(p: Vec3, b: Vec3[]) {
    let oui = false;
    b.forEach((a,i) => {
      const q = b[(i+1)%b.length]!;
      if ((a.y > p.y) !== (q.y > p.y) && p.x < a.x+(p.y-a.y)*(q.x-a.x)/(q.y-a.y)) oui = !oui;
    });
    return oui;
  }
  const segments = boucles.flatMap((b,k) => b.map((a,i) => ({ a, b:b[(i+1)%b.length]!, k })));
  segments.forEach(({a,b,k},i) => {
    for (const {a:c,b:d,k:j} of segments.slice(i+1)) {
      if (j !== k && Math.hypot(a.x-c.x,a.y-c.y) <= TOL) throw new Refus("trou-en-contact");
      if (j === k && (b === c || a === d)) {
        exiger(b === c ? !surSegment(a,b,d) && !surSegment(c,d,a) : !surSegment(a,b,c) && !surSegment(c,d,b), "auto-intersection");
        continue;
      }
      const croise = cote(a,b,c)*cote(a,b,d) < 0 && cote(c,d,a)*cote(c,d,b) < 0;
      exiger(!croise && !surSegment(a,b,c) && !surSegment(a,b,d) && !surSegment(c,d,a) && !surSegment(c,d,b),
        k === j ? "auto-intersection" : "trou-en-contact");
    }
  });
  boucles.forEach((b,k) => {
    if (k) exiger(boucles.every((autre,j) => j === k || dedans(b[0]!,autre) === (j === 0)), "trou-hors-surface");
    const z = newell(b).z;
    exiger(Number.isFinite(z) && z !== 0,"aire-nulle");
    if ((z > 0) !== (k === 0)) b.reverse();
  });
}

const egal = (p: Vec3, q: Vec3) => p.x === q.x && p.y === q.y && p.z === q.z;
function equivalents(a: readonly Vec3[], b: readonly Vec3[]) {
  const debut = b.findIndex(p => egal(p, a[0]!));
  return a.length === b.length && debut >= 0 && [1,-1].some(sens =>
    a.every((p,i) => egal(p, b[(debut + sens*i + b.length) % b.length]!)));
}

type Contour = ReturnType<typeof positionsFace>;
function memeSol(a: Contour,b: Contour) {
  return equivalents(a.exterieur,b.exterieur) && a.trous.length === b.trous.length &&
    a.trous.every(t => b.trous.some(u => equivalents(t,u)));
}

function poser(m: Modele, points: ReturnType<typeof lireContour>, provenance: SourceLocalIfc, fichier: string) {
  // Aucun candidat ne découpe le sol d’un autre, même en cas de recouvrement.
  const { modele: candidat, occurrence, definition } = creerGroupeDepuisFaces(m,
    [[points.exterieur,...points.trous]], { nom: provenance.globalId, tolerance: TOL/2 });
  const c = candidat.definitions[definition]!.contenu;
  const faces = Object.values(c.faces);
  exiger(faces.length === 1, "face-non-unique");
  const face = faces[0]!;
  const forme = positionsFace(c,face);
  exiger(memeSol(points,forme), "contour-modifie");
  const source = { ...provenance, support: { occurrence, definition, fichier,
    empreinte: empreinteSolIfc(forme), brutes: points.brutes } };
  const r = modifierAnnotations(candidat, (a,id) => {
    const k = id("l");
    a.locaux[k] = { id: k, face: face.id, ifc: source, nom: source.longName?.trim() ?? "", numero: source.numero ?? "",
      ...(source.hauteur === null ? {} : { hauteur: source.hauteur }) };
    return k;
  });
  const mesure = mesurerLocal(r.modele, r.modele.annotations!.locaux![r.extra]!);
  exiger(mesure.surface !== null && Number.isFinite(mesure.surface) && mesure.surface > 0 && mesure.niveau, "face-incompatible");
  return { modele: r.modele, localId: r.extra, surface: mesure.surface };
}

function agregations(texte: string) {
  const lecteur = creerLecteurQualificationIfc(texte, lireIfcStructure);
  return (referenceStep: number) => lecteur.lireAgregationEtage({ referenceStep });
}

/** Fichier déjà lu : octets reçus (leur empreinte est la provenance des locaux), texte et lecture, vides percés compris. */
export interface FichierIfcLu {
  readonly octets: Uint8Array;
  readonly texte: string;
  readonly lecture: LectureIfcStructure;
}
function importer(m: Modele, donnees: string | Uint8Array, choix: ChoixImportIfc, fichier: string, lu?: Omit<FichierIfcLu, "octets">) {
  const texte = lu?.texte ?? texteIfcDe(donnees);
  exiger(/ENDSEC\s*;\s*END-ISO-10303-21\s*;\s*$/i.test(texte), "step-incomplet");
  const step = lireStep(texte);
  const { entites, definitionsRepetees } = step;
  // Seul le lecteur STEP décide des doublons. Une définition exclue peut
  // elle-même être un espace, sans identité exploitable pour créer une ligne.
  const refusDefinitions = [...(definitionsRepetees ?? [])].sort((a,b) => a-b)
    .map(reference => ({ reference, motif: "definition-step-dupliquee" as const }));
  const lireLien = agregations(texte);
  const index = indexer(step);
  const niveaux = new Map<string,string>();
  const references = new Map<string,number>();
  for (const e of entites.values()) {
    const id = texteDe(e.args[0]);
    if (e.type === "IFCBUILDINGSTOREY" && guid(id)) references.set(id,e.id);
  }
  const stock = importerIfcStructure(m, lu?.lecture ?? lireIfcStructure(texte), choix, fichier, (globalId, id) => {
    const ref = references.get(globalId);
    if (ref !== undefined) niveaux.set(ref + "|" + globalId, id);
  });
  // Les maillages ne partagent aucun sommet avec le sol libre. Garder leur plage
  // d'identifiants réservée sans les sérialiser à chaque différence de topologie.
  let modele: Modele = { ...stock.modele, definitions: m.definitions,
    racine: { ...stock.modele.racine, occurrences: m.racine.occurrences } };
  const source = sha256Hex(donnees);
  const sources = [...entites.values()].filter(e => e.type === "IFCSPACE").sort((a,b) => a.id-b.id).map(e => fiche(index,e));
  const numeros = new Map<string,number>();
  for (const l of sources) if (l.numero) numeros.set(cle(l.numero), (numeros.get(cle(l.numero)) ?? 0) + 1);
  // Une identité portée par deux espaces est nommée comme telle, avant le lecteur commun qui l'écarte.
  const identites = new Map<string,number>();
  for (const l of sources) if (l.globalId) identites.set(l.globalId, (identites.get(l.globalId) ?? 0) + 1);
  const existants = locauxTries(m);
  // Chaque local a son propre sol : après le premier, posé sur le dessin entier, les suivants se préparent sur un dessin
  // réduit aux étages, puis se rangent ensemble. Le dessin entier n'est plus reconstruit à chaque local.
  let atelier: Modele | null = null;
  const poses = { definitions: {} as Record<string, Modele["definitions"][string]>,
    occurrences: {} as Record<string, Modele["racine"]["occurrences"][string]>,
    locaux: {} as Record<string, NonNullable<NonNullable<Modele["annotations"]>["locaux"]>[string]> };
  const lignes = sources.map(l => {
    const { globalId, reference, numero, longName } = l;
    const lien = lireLien(reference);
    const etageGlobalId = lien.ok ? lien.etage.globalId : null;
    const referenceEtage = lien.ok ? lien.etage.referenceStep : null;
    const referenceRelation = lien.ok ? lien.relation.referenceStep : null;
    const niveauId = niveaux.get(referenceEtage + "|" + etageGlobalId) ?? null;
    const coteSource = lien.ok ? lien.elevation : null;
    const coteImportee = niveauId ? modele.annotations?.niveaux?.[niveauId]?.altitude ?? null : null;
    const ligne = { ...l, etageGlobalId, referenceEtage, referenceRelation, niveauId, coteSource, coteImportee };
    if (lien.ok && coteSource === null) l.motifs.push("elevation-absente");
    try {
      // Le lecteur commun contrôle la chaîne spatiale, les placements et les unités.
      // G1 complète le contrôle sur les propriétés et le contour propres à cette fiche.
      exiger(!index.proprietesAmbigues.has(reference)
        && !dependDeDefinitionRepetee(step,entites.get(reference)!.args[6]), "definition-step-dupliquee");
      exiger(!globalId || identites.get(globalId) === 1, "globalid-duplique");
      if (!lien.ok) throw new Refus(lien.motif);
      exiger(guid(globalId), "globalid-invalide");
      exiger(!existants.some(c => c.ifc?.globalId === globalId), "deja-importe");
      exiger(referenceEtage && referenceRelation && guid(etageGlobalId), "etage-absent");
      exiger(l.repereRelie !== false && !l.motifs.includes("RepereRelieAuPlan-ambigu-ou-invalide"), REPERE_NON_RELIE);
      exiger(niveauId && coteImportee !== null, "niveau-non-cree");
      exiger(!l.motifs.includes("Reference-ambigu-ou-invalide"), "numero-ambigu");
      exiger(!numero || (!index.numerosIncertains.has(cle(numero))
        && numeros.get(cle(numero)) === 1 && !existants.some(c => cle(c.numero) === cle(numero))), "numero-pris");
      exiger((numero?.length ?? 0) <= NUMERO_LOCAL_MAX && (longName?.trim().length ?? 0) <= NOM_LOCAL_MAX, "libelle-trop-long");
      const points = lireContour(index, entites.get(reference)!, lien, coteImportee);
      const r = poser(atelier ?? modele, points, { classe: "IFCSPACE", reference, globalId, etageGlobalId, niveauId, numero,
        referenceEtage, referenceRelation, coteSource, coteImportee,
        longName, name: l.name, code: l.code, aireDeclaree: l.aireDeclaree, aireNette: l.aireNette, hauteur: l.hauteur }, source);
      if (atelier) {
        atelier = { ...atelier, prochainId: r.modele.prochainId };
        Object.assign(poses.definitions, r.modele.definitions);
        Object.assign(poses.occurrences, r.modele.racine.occurrences);
        Object.assign(poses.locaux, r.modele.annotations?.locaux);
      } else {
        modele = r.modele;
        atelier = { ...modeleVide(), prochainId: modele.prochainId,
          annotations: { ...ANNOTATIONS_VIDES, niveaux: modele.annotations?.niveaux ?? {} } };
      }
      return { ...ligne, localId: r.localId, surface: r.surface, nettoye: points.nettoye, refus: null };
    } catch (e) {
      if (!(e instanceof Refus)) throw e;
      return { ...ligne, localId: null, surface: null, nettoye: false, refus: e.message, motifs: [...l.motifs, e.message, "surface-non-evaluee"] };
    }
  });
  // Lu à travers un type explicite : l'affectation a lieu dans le parcours ci-dessus.
  const fin = atelier as Modele | null;
  if (fin && modele.annotations) modele = { ...modele, prochainId: fin.prochainId,
    definitions: { ...modele.definitions, ...poses.definitions },
    racine: { ...modele.racine, occurrences: { ...modele.racine.occurrences, ...poses.occurrences } },
    annotations: { ...modele.annotations, locaux: { ...modele.annotations.locaux, ...poses.locaux } } };
  modele = { ...modele, definitions: { ...stock.modele.definitions, ...modele.definitions },
    racine: { ...modele.racine, occurrences: { ...stock.modele.racine.occurrences, ...modele.racine.occurrences } } };
  const nomsEtages = new Map([...references.values()].map(id => [id, texteDe(entites.get(id)!.args[2])] as const));
  return { ...stock, modele, lignes, refusDefinitions, nomsEtages, source };
}

export function importerIfcAvecLocaux(m: Modele, donnees: string | Uint8Array, choix: ChoixImportIfc, fichier: string) {
  const r = importer(m, donnees, choix, fichier);
  const { lignes, refusDefinitions, source } = r, empreinte = empreinteModele(r.modele);
  const releve = sha256Hex(texteCanonique({ empreinte, source, lignes, ...(refusDefinitions.length ? { refusDefinitions } : {}) }));
  return { ...r, empreinte, releve };
}

/** Espace donné dans un repère que le fichier ne relie pas au plan : non posé, ses valeurs déclarées sont dites. */
export interface EspaceNonPoseIfc {
  readonly etage: string | null;
  readonly nom: string;
  /** Aire déclarée (m²) ; `null` = non donnée. */
  readonly aire: number | null;
}
/** Deux locaux créés dont plus de la moitié du plus petit est commune. */
export interface RecouvrementLocauxIfc {
  readonly etage: string | null;
  readonly noms: readonly [string, string];
  readonly aire: number;
}
/** Sort de chaque local d'un fichier reçu : ce qu'il faut dire avant et après l'import. */
export interface BilanLocauxIfc {
  readonly crees: number;
  readonly dejaImportes: number;
  /** Contours dont des sommets confondus à la précision du fichier ont été réunis. */
  readonly nettoyes: readonly string[];
  readonly refuses: readonly { readonly nom: string; readonly motif: string }[];
  /** Numéros STEP écrits plusieurs fois : écartés sans savoir ce qu'ils décrivent, un local peut manquer. */
  readonly definitionsRepetees: number;
  readonly nonPoses: readonly EspaceNonPoseIfc[];
  readonly recouvrements: readonly RecouvrementLocauxIfc[];
}
function bilan({ modele, lignes, refusDefinitions, nomsEtages }: Pick<ReturnType<typeof importer>, "modele" | "lignes" | "refusDefinitions" | "nomsEtages">): BilanLocauxIfc {
  const nom = (l: (typeof lignes)[number]) => [l.name, l.longName].map(x => x?.trim()).filter((x,i,t) => x && t.indexOf(x) === i).join(" ") || "#" + l.reference;
  const etage = (l: (typeof lignes)[number]) => (l.referenceEtage === null ? null : nomsEtages.get(l.referenceEtage) ?? null);
  const sols = lignes.flatMap(l => {
    const local = l.localId ? modele.annotations?.locaux?.[l.localId] : undefined, sol = local && solDuLocal(modele, local);
    return sol && l.niveauId ? [{ niveau: l.niveauId, ...sol, ligne: l }] : [];
  });
  // Du bas vers le haut, puis dans l'ordre du fichier.
  const nonPoses = lignes.filter(l => l.refus === REPERE_NON_RELIE).sort((a,b) => (a.coteSource ?? 0) - (b.coteSource ?? 0));
  return { nonPoses: nonPoses.map(l => ({ etage: etage(l), nom: nom(l), aire: l.aireDeclaree })),
    recouvrements: recouvrementsForts(sols).map(({ a, b, aire }) => ({ etage: etage(a.ligne), noms: [nom(a.ligne), nom(b.ligne)] as const, aire })),
    crees: lignes.filter(l => l.localId !== null).length, dejaImportes: lignes.filter(l => l.refus === "deja-importe").length,
    nettoyes: lignes.filter(l => l.nettoye).map(nom), definitionsRepetees: refusDefinitions.length,
    refuses: lignes.filter(l => l.refus !== null && l.refus !== "deja-importe" && l.refus !== REPERE_NON_RELIE).map(l => ({ nom: nom(l), motif: l.refus!.split(" ")[0]! })) };
}
/**
 * Import d'un fichier déjà lu, locaux compris. Un fichier dont les locaux ne se laissent pas qualifier (fin manquante) garde
 * ses objets : `locaux` vaut `null`, à dire.
 */
export function importerIfcLu(m: Modele, lu: FichierIfcLu, choix: ChoixImportIfc, fichier: string): ResultatImportIfcStructure & { readonly locaux: BilanLocauxIfc | null } {
  try {
    const r = importer(m, lu.octets, choix, fichier, lu);
    return { ...r, locaux: bilan(r) };
  } catch (e) {
    if (!(e instanceof Refus)) throw e;
    return { ...importerIfcStructure(m, lu.lecture, choix, fichier), locaux: null };
  }
}
/** Le même bilan avant d'importer, sans poser les objets ; `null` : locaux non lus. */
export function apercuLocauxIfc(m: Modele, lu: Omit<FichierIfcLu, "octets">, choix: ChoixImportIfc): BilanLocauxIfc | null {
  return importerIfcLu(m, { octets: new Uint8Array(), texte: lu.texte, lecture: { ...lu.lecture, objets: [] } }, choix, "").locaux;
}

export function exporterLocauxIfc(modele: Modele, resultat: ReturnType<typeof importerIfcAvecLocaux>,
  options: OptionsExportIfcStructure, ancien?: ExportIfcStructure) {
  const { empreinte, source, releve, refusDefinitions } = resultat;
  exiger(empreinteModele(modele) === empreinte, "modele-perime");
  exiger(sha256Hex(texteCanonique({ empreinte, source, lignes: resultat.lignes, ...(refusDefinitions.length ? { refusDefinitions } : {}) })) === releve, "releve-perime");
  const correspondances = new Map<string,string>();
  const etages = globalIdsNiveaux(Object.values(modele.annotations?.niveaux ?? {}));
  const fichier = exporterIfcStructure(modele, options, correspondances);
  exiger(!ancien || ancien.contenu === fichier.contenu, "step-perime");
  const lireLien = agregations(fichier.contenu);
  const index = indexer(lireStep(fichier.contenu));
  const espaces = new Map([...index.table.values()].filter(e => e.type === "IFCSPACE").map(e => [texteDe(e.args[0]), e]));
  const lignes = resultat.lignes.map(l => {
    const retour: string[] = [];
    let coteReemise: number | null = null;
    const emis = l.localId ? correspondances.get(l.localId) ?? null : null;
    const e = emis ? espaces.get(emis) : undefined;
    if (!e || !emis) retour.push(l.localId ? "espace-non-reemis" : "import-refuse");
    else {
      if (emis !== l.globalId) retour.push("globalid-renouvele");
      const lien = lireLien(e.id);
      if (!lien.ok) retour.push(lien.motif);
      else {
        const sol = solLocalIfc(modele,modele.annotations!.locaux![l.localId!]!);
        if (sol && l.coteImportee !== null) {
          try {
            if (!memeSol(sol.pos,lireContour(index,e,lien,l.coteImportee))) retour.push("contour-modifie");
          } catch (erreur) {
            if (!(erreur instanceof Refus)) throw erreur;
            retour.push("contour-illisible-" + erreur.message);
          }
        }
        if (lien.etage.globalId !== etages.get(l.niveauId ?? "")) retour.push("etage-perdu");
        coteReemise = lien.elevation;
        if (!lien.metreDeclare) retour.push("metre-non-reemis");
        if (!lien.placement.ok || lien.placement.origineEtage[2] !== coteReemise ||
            lien.placement.origineEspace[2] !== coteReemise) retour.push("placement-modifie");
        if (l.coteImportee === null || coteReemise !== arrondir(l.coteImportee)) retour.push("cote-modifiee");
      }
      if (texteDe(e.args[2]) !== l.name || texteDe(e.args[7]) !== l.longName) retour.push("libelles-modifies");
      if (!refDe(e.args[6])) retour.push("contour-non-reemis");
      const lu = fiche(index, e);
      for (const k of ["numero", "aireDeclaree", "aireNette", "hauteur", "code"] as const)
        if (l[k] !== null && lu[k] !== l[k]) retour.push(k + "-non-reemis");
    }
    return { ...l, emis, coteReemise, retour, motifs: [...l.motifs, ...retour] };
  });
  return { fichier, lignes, refusDefinitions, source, empreinte, releve, sortie: sha256Hex(fichier.contenu) };
}
