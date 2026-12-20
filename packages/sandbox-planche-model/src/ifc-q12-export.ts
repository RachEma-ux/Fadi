import { traceBaie } from "./baies.js";
import { empreintePlanche } from "./delta.js";
import { dalleIntacte } from "./dalles.js";
import { chaineIfc, guidIfc } from "./echanges-ifc.js";
import { appliquer, type Modele } from "./geometrie-libre.js";
import { lireGrapheIfcQ12, verifierTremieIfcQ12, type GrapheIfcQ12 } from "./ifc-q12-admission.js";
import { mesurerVideIfcQ12 } from "./ifc-q12-surfaces.js";
import { exporterIfcStructure, type OptionsExportIfcStructure } from "./ifc-structure.js";
import { listeDe, refDe, texteDe, type EntiteIfcStep } from "./ifc-step.js";
import { geometrieMurIntacte } from "./murs.js";
import type { reconstruireCorpusQ12 } from "./q12-corpus.js";
import type { Vec3 } from "./vecteur.js";

export type ReconstructionQ12 = Extract<ReturnType<typeof reconstruireCorpusQ12>, { ok: true }>;

export const EMPREINTE_CORPUS_Q12 = "590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd740a4d6285";
export const PSET_Q12 = "Fadi_QualificationPlanche";
export const VERSION_Q12 = "Q12/1";

export interface ProduitQ12 {
  readonly sourceId: string;
  readonly idNatif: string;
  readonly occurrence: string;
  readonly globalId: string;
  readonly niveau: string;
  readonly classe: "IfcWall" | "IfcSlab" | "IfcDoor" | "IfcWindow";
  readonly vides: readonly string[];
  readonly hote?: string;
}

interface EcritureStepQ12 {
  readonly propriete: (produit: number, cle: string, champs: Readonly<Record<string, string>>) => void;
  readonly formeExtrudee: (contour: readonly Vec3[], hauteur: number) => number;
  readonly vide: (hote: number, globalId: string, contour: readonly Vec3[], hauteur: number) => number;
  readonly remplir: (vide: number, baie: number, globalId: string) => void;
}

const ref = (id: number): string => `#${id}`;

function reel(x: number): string {
  if (!Number.isFinite(x)) throw Error("géométrie IFC non finie");
  const arrondi = Math.abs(x) < 0.5e-6 ? 0 : x;
  return arrondi.toFixed(6).replace(/0+$/, "");
}

function ecriture(corps: number, dernier: number, lignes: string[]): EcritureStepQ12 {
  let suivant = dernier;
  let directionVerticale: number | undefined;
  let placementMonde: number | undefined;
  const ecrire = (definition: string): number => {
    suivant++;
    lignes.push(`#${suivant}=${definition};`);
    return suivant;
  };
  const point = (x: number, y: number, z?: number): string =>
    ref(ecrire(`IFCCARTESIANPOINT((${reel(x)},${reel(y)}${z === undefined ? "" : `,${reel(z)}`}))`));

  const placement = (): number => {
    if (placementMonde !== undefined) return placementMonde;
    const axes = ecrire(`IFCAXIS2PLACEMENT3D(${point(0, 0, 0)},$,$)`);
    placementMonde = ecrire(`IFCLOCALPLACEMENT($,${ref(axes)})`);
    return placementMonde;
  };

  function formeExtrudee(contour: readonly Vec3[], hauteur: number): number {
    const z = contour[0]?.z;
    if (z === undefined || contour.length < 3 || !(hauteur > 0)
      || contour.some(p => Math.abs(p.z - z) > 1e-9)) throw Error("volume extrudé non horizontal ou absent");

    const sommets = contour.map(p => point(p.x, p.y));
    const polyligne = ecrire(`IFCPOLYLINE((${[...sommets, sommets[0]!].join(",")}))`);
    const profil = ecrire(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${ref(polyligne)})`);
    const base = ecrire(`IFCAXIS2PLACEMENT3D(${point(0, 0, z)},$,$)`);
    directionVerticale ??= ecrire("IFCDIRECTION((0.,0.,1.))");
    const extrusion = ecrire(`IFCEXTRUDEDAREASOLID(${ref(profil)},${ref(base)},${ref(directionVerticale)},${reel(hauteur)})`);
    return ecrire(`IFCSHAPEREPRESENTATION(${ref(corps)},'Body','SweptSolid',(${ref(extrusion)}))`);
  }

  return {
    propriete(produit, cle, champs) {
      const valeurs = Object.entries(champs).map(([nom, valeur]) =>
        ref(ecrire(`IFCPROPERTYSINGLEVALUE(${chaineIfc(nom)},$,IFCTEXT(${chaineIfc(valeur)}),$)`)));
      const pset = ecrire(`IFCPROPERTYSET('${guidIfc(`q12|proprietes|${cle}`)}',$,${chaineIfc(PSET_Q12)},$,(${valeurs.join(",")}))`);
      ecrire(`IFCRELDEFINESBYPROPERTIES('${guidIfc(`q12|definit|${cle}`)}',$,$,$,(${ref(produit)}),${ref(pset)})`);
    },
    formeExtrudee,
    vide(hote, globalId, contour, hauteur) {
      const forme = ecrire(`IFCPRODUCTDEFINITIONSHAPE($,$,(${ref(formeExtrudee(contour, hauteur))}))`);
      const vide = ecrire(`IFCOPENINGELEMENT('${globalId}',$,$,$,$,${ref(placement())},${ref(forme)},$,.OPENING.)`);
      ecrire(`IFCRELVOIDSELEMENT('${guidIfc(`q12|vide-de|${globalId}`)}',$,$,$,${ref(hote)},${ref(vide)})`);
      return vide;
    },
    remplir(vide, baie, globalId) {
      ecrire(`IFCRELFILLSELEMENT('${guidIfc(`q12|rempli-par|${globalId}`)}',$,$,$,${ref(vide)},${ref(baie)})`);
    },
  };
}

function indexProduits(entites: ReadonlyMap<number, EntiteIfcStep>): Map<string, EntiteIfcStep> {
  const index = new Map<string, EntiteIfcStep>();
  for (const entite of entites.values()) {
    const globalId = texteDe(entite.args[0]);
    if (globalId && /^(IFCPROJECT|IFCBUILDINGSTOREY|IFCWALL|IFCSLAB|IFCDOOR|IFCWINDOW)$/.test(entite.type)) {
      if (index.has(globalId)) throw Error("GlobalId présent plusieurs fois dans l’export de base");
      index.set(globalId, entite);
    }
  }
  return index;
}

function identiteOccurrence(modele: Modele, occurrence: string): string {
  return modele.racine.occurrences[occurrence]?.ifc?.globalId ?? guidIfc(`objet|${occurrence}`);
}

const classes = { mur: "IfcWall", dalle: "IfcSlab", porte: "IfcDoor", fenetre: "IfcWindow" } as const;

function decrireProduit(e: EcritureStepQ12, produit: EntiteIfcStep, preuve: ProduitQ12): void {
  e.propriete(produit.id, preuve.globalId, {
    IdentifiantSource: preuve.sourceId,
    IdentifiantNatif: preuve.idNatif,
    OccurrenceNative: preuve.occurrence,
  });
}

/** Inventorie les vides déjà émis par l’export ordinaire. Seules les trémies liées à leur dalle peuvent être reprises. */
function videsParDalle(graphe: GrapheIfcQ12): Map<number, Set<EntiteIfcStep>> {
  const resultat = new Map<number, Set<EntiteIfcStep>>();
  for (const vide of graphe.entites.values()) {
    if (vide.type !== "IFCOPENINGELEMENT" && vide.type !== "IFCOPENINGSTANDARDCASE" && !graphe.relationsVides.has(vide.id)) continue;
    const preuve = verifierTremieIfcQ12(graphe, vide.id);
    if (!preuve.ok) throw Error(`vide de l’export de base non qualifiable : ${preuve.motif}`);
    const enPlace = resultat.get(preuve.hote.id);
    if (enPlace) enPlace.add(vide);
    else resultat.set(preuve.hote.id, new Set([vide]));
  }
  return resultat;
}

/** Exporte uniquement le parcours explicite Q12 en enrichissant son propre artefact, après l’export ordinaire. */
export function exporterReconstructionQ12(
  r: ReconstructionQ12,
  options: Omit<OptionsExportIfcStructure, "schema" | "georef" | "reference">,
): { readonly contenu: string; readonly nomFichier: string; readonly produits: readonly ProduitQ12[] } {
  const modele = r.modele;
  const original = exporterIfcStructure(modele, { ...options, schema: "IFC4X3_ADD2", georef: false, reference: null });
  const lecture = lireGrapheIfcQ12(original.contenu);
  if (!lecture.ok) throw Error(`export IFC de base non qualifiable : ${lecture.motif}`);
  const { graphe } = lecture;
  const { entites } = graphe;
  const videsExistants = videsParDalle(graphe);
  const corps = [...entites.values()].find(x =>
    x.type === "IFCGEOMETRICREPRESENTATIONSUBCONTEXT" && texteDe(x.args[0]) === "Body");
  const projet = [...entites.values()].find(x => x.type === "IFCPROJECT");
  const index = indexProduits(entites);
  if (!projet || !corps || original.renouveles) throw Error("export IFC de base non qualifiable");

  let dernier = 0;
  for (const id of entites.keys()) dernier = Math.max(dernier, id);
  const lignes: string[] = [];
  const formesDalles = new Map<number, string>();
  const representationsRemplacees = new Set<number>();
  const e = ecriture(corps.id, dernier, lignes);
  e.propriete(projet.id, "projet", {
    Format: VERSION_Q12,
    Corpus: r.provenance.nativeId,
    VersionCorpus: r.provenance.sourceVersion,
    EmpreinteCorpus: EMPREINTE_CORPUS_Q12,
    EmpreinteDessin: empreintePlanche(modele),
    Statut: r.provenance.statut,
  });

  const produits: ProduitQ12[] = [];
  for (const niveau of r.niveaux) {
    if (!niveau.id) continue;
    const niveauGuid = guidIfc(`niveau|${niveau.id}`);
    for (const objet of niveau.objets) {
      if (objet.etat !== "admis") continue;
      const classe = classes[objet.famille];
      const hote = objet.famille === "porte" || objet.famille === "fenetre"
        ? modele.annotations?.murs?.[objet.hoteId]
        : undefined;
      const globalId = hote ? guidIfc(`baie|${hote.id}|${objet.id}`) : identiteOccurrence(modele, objet.occurrence);
      const produit = index.get(globalId);
      const occ = modele.racine.occurrences[objet.occurrence];
      if (!produit || produit.type !== classe.toUpperCase() || !occ || occ.niveau !== niveau.id || !index.has(niveauGuid)) {
        throw Error(`produit Q12 absent de l’export ${objet.sourceId}`);
      }
      const vides: string[] = [];
      let hoteGuid: string | undefined;
      if (hote) {
        const baie = hote.baies?.find(b => b.id === objet.id);
        const trou = baie && traceBaie(modele, hote, baie)?.trou;
        hoteGuid = identiteOccurrence(modele, hote.occurrence);
        const mur = index.get(hoteGuid);
        if (!baie || !trou || !mur || !geometrieMurIntacte(modele, hote)) throw Error(`baie Q12 non qualifiable ${objet.sourceId}`);
        const contour = trou.map(p => appliquer(occ.transformation, p));
        const zHaut = appliquer(occ.transformation, { ...trou[0]!, z: trou[0]!.z + baie.hauteur }).z;
        const globalIdVide = guidIfc(`q12|vide-baie|${globalId}`);
        e.remplir(e.vide(mur.id, globalIdVide, contour, zHaut - contour[0]!.z), produit.id, globalId);
        vides.push(globalIdVide);
      } else if (objet.famille === "dalle") {
        const dalle = modele.annotations?.dalles?.[objet.id];
        if (!dalle || !dalleIntacte(modele, dalle)) throw Error(`dalle Q12 non qualifiable ${objet.sourceId}`);
        const basDe = (contour: readonly Vec3[]): Vec3[] =>
          contour.map(p => appliquer(occ.transformation, { ...p, z: p.z - dalle.epaisseur }));
        const contourBrut = basDe(dalle.contour);
        const hauteur = appliquer(occ.transformation, dalle.contour[0]!).z - contourBrut[0]!.z;
        // L’artefact Q12 porte les vides du profil brut par relation. L’export ordinaire conserve son maillage net.
        const formeBrute = e.formeExtrudee(contourBrut, hauteur);
        const forme = refDe(produit.args[6]);
        const definition = forme === null ? undefined : entites.get(forme);
        const representations = listeDe(definition?.args[2]);
        const ancienne = refDe(representations[0]);
        if (forme === null || definition?.type !== "IFCPRODUCTDEFINITIONSHAPE" || formesDalles.has(forme)
          || representations.length !== 1 || ancienne === null || entites.get(ancienne)?.type !== "IFCSHAPEREPRESENTATION") {
          throw Error(`représentation de dalle Q12 absente ou partagée ${objet.sourceId}`);
        }
        formesDalles.set(forme, `#${forme}=IFCPRODUCTDEFINITIONSHAPE($,$,(${ref(formeBrute)}));`);
        representationsRemplacees.add(ancienne);
        const videsDeLaDalle = videsExistants.get(produit.id) ?? new Set<EntiteIfcStep>();
        for (const contour of dalle.tremies) {
          const bas = basDe(contour);
          // Apparier dans le seul hôte attesté, sur l’anneau complet, sa cote et sa hauteur à la précision STEP.
          const source = { contour: bas, base: bas[0]!.z, hauteur };
          const correspondances = [...videsDeLaDalle].filter(vide => mesurerVideIfcQ12(graphe, vide.id, source).ok);
          if (correspondances.length > 1) throw Error(`plusieurs vides attestent le même contour ${objet.sourceId}`);
          const correspondant = correspondances[0];
          if (correspondant) {
            videsDeLaDalle.delete(correspondant);
            vides.push(texteDe(correspondant.args[0])!);
            continue;
          }
          // Identité dérivée du contour attesté dans sa dalle. Elle ne prend pas la place d’un identifiant source.
          const cleContour = [...bas.map(p => [reel(p.x), reel(p.y), reel(p.z)].join(","))].sort().join(";");
          const globalIdVide = guidIfc(`q12|vide-dalle|${globalId}|${cleContour}`);
          e.vide(produit.id, globalIdVide, bas, hauteur);
          vides.push(globalIdVide);
        }
        if (videsDeLaDalle.size) throw Error(`vides étrangers aux contours de la dalle ${objet.sourceId}`);
        videsExistants.delete(produit.id);
      }
      const preuve: ProduitQ12 = { sourceId: objet.sourceId, idNatif: objet.id, occurrence: objet.occurrence,
        globalId, niveau: niveauGuid, classe, vides, ...(hoteGuid ? { hote: hoteGuid } : {}) };
      decrireProduit(e, produit, preuve);
      produits.push(preuve);
    }
  }
  if (videsExistants.size) throw Error("vide étranger aux dalles du corpus Q12");

  const contenu = original.contenu.replace(/^#(\d+)=IFCPRODUCTDEFINITIONSHAPE\(.*$/gm,
    (ligne, id: string) => formesDalles.get(Number(id)) ?? ligne)
    .replace(/^#(\d+)=IFCSHAPEREPRESENTATION\(.*\n/gm,
      (ligne, id: string) => representationsRemplacees.has(Number(id)) ? "" : ligne);
  const fin = contenu.lastIndexOf("ENDSEC;");
  return { contenu: contenu.slice(0, fin) + lignes.join("\n") + "\n" + contenu.slice(fin),
    nomFichier: original.nomFichier.replace(/\.ifc$/, "-relationnel.ifc"), produits };
}
