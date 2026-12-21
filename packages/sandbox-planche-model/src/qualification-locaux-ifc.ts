/** LOD-P7. Qualification en lecture seule des espaces IFC et des locaux de la Planche. */
import { guidIfc } from "./echanges-ifc.js";
import { sha256Hex } from "./empreinte.js";
import { modeleVide, type Modele } from "./geometrie-libre.js";
import { type ArgStep, type EntiteIfcStep, enumDe, lireStep, listeDe, nombreDe, refDe, refsDe, texteDe } from "./ifc-step.js";
import { type ChoixImportIfc, exporterIfcStructure, importerIfcStructure, lireIfcStructure, type OptionsExportIfcStructure, SCHEMAS_IFC } from "./ifc-structure.js";
import { coordonneeIfcPlanche } from "./lecture-qualification-ifc.js";
import { hauteurMesuree, locauxTries, mesurerLocal } from "./locaux.js";
import { niveauxTries } from "./niveaux.js";
import { empreinteModele, texteCanonique } from "./versions-l7.js";

interface ImportLocauxIfc {
  readonly choix: ChoixImportIfc;
  readonly fichier: string;
}

interface EspaceSource {
  readonly id: string;
  readonly classe: "espace" | "piece";
  readonly globalId: string;
  readonly niveauGlobalId: string;
  readonly code: string | null;
  readonly nom: string | null;
  readonly surfaceDeclaree: number | null;
  /** Aire géométrique de la source, hors trous et à la précision de NetFloorArea. */
  readonly surfaceMesuree: number | null;
}

/** Les deux familles et les constats de l'import restent distincts. Aucun total n'est déduit. */
export interface SourceLocauxIfc extends ImportLocauxIfc {
  readonly piece: string;
  readonly version: string;
  readonly contenu: string;
  readonly espaces: readonly EspaceSource[];
  readonly relations: readonly { readonly sourceId: string; readonly targetId: string }[];
  readonly problemes: readonly { readonly type: string; readonly objetId: string | null; readonly message: string }[];
}

interface EtatLocauxIfc {
  readonly modele: Modele;
  readonly version: string;
  readonly emission: ReturnType<typeof capturerLocauxIfc>;
}

function empreinte(modele: Modele, options: OptionsExportIfcStructure, version: string) {
  return sha256Hex(texteCanonique({ modele: empreinteModele(modele), version,
    options: { ...options, maintenant: options.maintenant.toISOString() } }));
}

// L'importeur ne copie pas les propriétés des espaces. Un même modèle ne suffit donc pas
// à identifier la pièce, sa version, les deux populations, leurs relations et les constats Atelier.
function empreinteSource(source?: SourceLocauxIfc) {
  return source ? sha256Hex(texteCanonique(source)) : null;
}

/** Le STEP ne porte ni la hauteur saisie du local, ni toutes les données nécessaires à sa mesure. */
export function capturerLocauxIfc(modele: Modele, options: OptionsExportIfcStructure, version: string, source?: SourceLocauxIfc) {
  const copie = { ...options, maintenant: new Date(options.maintenant.getTime()) };
  const { contenu } = exporterIfcStructure(modele, copie);
  return { version, options: copie, contenu, empreinte: empreinte(modele, copie, version), empreinteSource: empreinteSource(source) };
}

function unique<T>(valeurs: readonly T[]) {
  return valeurs.length === 1 ? valeurs[0] : undefined;
}

/** Un IfcSpace décompose l'étage par agrégation. Ce n'est pas un produit à contenance directe. */
function lireEspaces(contenu: string) {
  let fichier;
  try {
    fichier = lireStep(contenu);
  } catch {
    return null;
  }
  const { entites, schema } = fichier;
  // Le parseur indexe par numéro STEP. Refuser une définition écrasée sans compter les chaînes ou commentaires.
  let definitions = 0;
  for (const m of contenu.matchAll(/'(?:[^']|'')*'|\/\*[\s\S]*?\*\/|#\d+\s*=/g)) {
    if (m[0].startsWith("#")) definitions++;
  }
  if (definitions !== entites.size) return null;
  const parGuid = new Map<string, EntiteIfcStep | null>();
  const parents = new Map<number, (number | null)[]>();
  const proprietes = new Map<number, EntiteIfcStep[]>();
  const projets: EntiteIfcStep[] = [];
  const contenus = new Set<number>();
  let nombre = 0;
  for (const e of entites.values()) {
    const id = texteDe(e.args[0]);
    if (id !== null) parGuid.set(id, parGuid.has(id) ? null : e);
    if (e.type === "IFCSPACE") nombre++;
    if (e.type === "IFCPROJECT") projets.push(e);
    if (e.type === "IFCRELAGGREGATES") {
      const parent = refDe(e.args[4]);
      for (const enfant of refsDe(e.args[5])) {
        const liste = parents.get(enfant) ?? [];
        liste.push(parent);
        parents.set(enfant, liste);
      }
    }
    if (e.type === "IFCRELCONTAINEDINSPATIALSTRUCTURE") {
      for (const enfant of refsDe(e.args[4])) contenus.add(enfant);
    }
    if (e.type === "IFCRELDEFINESBYPROPERTIES") {
      const groupe = entites.get(refDe(e.args[5]) ?? -1);
      if (groupe) for (const enfant of refsDe(e.args[4])) {
        const liste = proprietes.get(enfant) ?? [];
        liste.push(groupe);
        proprietes.set(enfant, liste);
      }
    }
  }
  const unites = entites.get(refDe(unique(projets)?.args[8]) ?? -1);
  function unite(type: string, nom: string) {
    const u = unique(refsDe(unites?.args[0]).map(id => entites.get(id)).filter(e => enumDe(e?.args[1]) === type));
    return unites?.type === "IFCUNITASSIGNMENT" && u?.type === "IFCSIUNIT"
      && u.args[2] === null && enumDe(u.args[3]) === nom;
  }
  const metrique = unite("LENGTHUNIT", "METRE") && unite("AREAUNIT", "SQUARE_METRE");
  function espace(guid: string) {
    const e = parGuid.get(guid);
    return e?.type === "IFCSPACE" ? e : undefined;
  }
  function triplet(ref: ArgStep | undefined, type: "IFCCARTESIANPOINT" | "IFCDIRECTION", x: number, y: number, z: number) {
    const e = entites.get(refDe(ref) ?? -1);
    if (e?.type !== type || e.args.length !== 1) return false;
    const valeurs = listeDe(e.args[0]);
    return valeurs.length === 3 && valeurs[0] === x && valeurs[1] === y && valeurs[2] === z;
  }
  // Les deux écrivains placent l'espace à l'origine de l'étage, sans rotation.
  // Atelier explicite les axes Z et X, Planche utilise les deux axes par défaut.
  function repereLocalConforme(placement: EntiteIfcStep) {
    const axes = entites.get(refDe(placement.args[1]) ?? -1);
    if (placement.args.length !== 2 || axes?.type !== "IFCAXIS2PLACEMENT3D" || axes.args.length !== 3) return false;
    const [origine, z, x] = axes.args;
    return triplet(origine, "IFCCARTESIANPOINT", 0, 0, 0) && ((z === null && x === null)
      || (triplet(z, "IFCDIRECTION", 0, 0, 1) && triplet(x, "IFCDIRECTION", 1, 0, 0)));
  }
  function etage(e: EntiteIfcStep, guid: string) {
    const parent = parGuid.get(guid);
    if (parent?.type !== "IFCBUILDINGSTOREY" || contenus.has(e.id)
      || unique(parents.get(e.id) ?? []) !== parent.id) return undefined;
    const placement = entites.get(refDe(e.args[5]) ?? -1);
    const haut = entites.get(refDe(parent.args[5]) ?? -1);
    return placement?.type === "IFCLOCALPLACEMENT" && haut?.type === "IFCLOCALPLACEMENT"
      && placement.id !== haut.id && refDe(placement.args[0]) === haut.id
      && repereLocalConforme(placement) ? parent : undefined;
  }
  function champ(e: EntiteIfcStep, groupe: string, nom: string, quantite = false) {
    const type = quantite ? "IFCELEMENTQUANTITY" : "IFCPROPERTYSET";
    const lot = unique((proprietes.get(e.id) ?? []).filter(g => g.type === type && texteDe(g.args[2]) === groupe));
    const prop = unique(refsDe(lot?.args[quantite ? 5 : 4]).map(id => entites.get(id))
      .filter(p => texteDe(p?.args[0]) === nom));
    if (quantite) return prop?.type === "IFCQUANTITYAREA" && prop.args[2] === null ? prop.args[3] : undefined;
    return prop?.type === "IFCPROPERTYSINGLEVALUE" && prop.args[3] === null ? prop.args[2] : undefined;
  }
  return { schema, metrique, nombre, espace, etage, champ };
}

// L'écrivain Planche extrude les produits mais n'écrit ni géométrie ni quantité pour les locaux.
// Les mesures ci-dessous sont celles du modèle correspondant exactement à l'émission.
function relirePlanche({ modele, version, emission }: EtatLocauxIfc) {
  const { options, contenu } = emission;
  if (!version.trim() || emission.version !== version || !SCHEMAS_IFC.includes(options.schema)
    || !Number.isFinite(options.maintenant.getTime()) || emission.empreinte !== empreinte(modele, options, version)
    || exporterIfcStructure(modele, options).contenu !== contenu) return null;

  const step = lireEspaces(contenu);
  const locaux = locauxTries(modele);
  if (!step?.metrique || step.schema !== options.schema || step.nombre !== locaux.length) return null;
  const niveaux = niveauxTries(modele);
  return locaux.map(local => {
    const motifs: string[] = ["surface-non-declaree"];
    const guid = guidIfc(`local|${local.id}`);
    const espace = step.espace(guid);
    const identite = !!espace && modele.annotations?.locaux?.[local.id] === local;
    if (!identite) motifs.push("identite-non-concordante");
    const numero = espace && local.numero.trim() && texteDe(espace.args[2]) === local.numero ? local.numero : null;
    const nom = espace && local.nom.trim() && texteDe(espace.args[7]) === local.nom ? local.nom : null;
    if (!numero) motifs.push("numero-non-atteste");
    if (!nom) motifs.push("nom-non-atteste");

    const mesure = mesurerLocal(modele, local);
    // Même tolérance que mesurerLocal. Plusieurs niveaux candidats rendent le lien ambigu.
    const z = mesure.altitude;
    const candidat = z === null ? undefined : unique(niveaux.filter(n => Math.abs(n.altitude - z) <= 1e-3));
    const etage = candidat && espace && step.etage(espace, guidIfc(`niveau|${candidat.id}`));
    const niveauId = candidat && etage && nombreDe(etage.args[9]) === coordonneeIfcPlanche(candidat.altitude)
      ? candidat.id : null;
    if (niveauId === null) motifs.push("niveau-non-resolu");

    const surfaceMesuree = mesure.surface !== null && Number.isFinite(mesure.surface) && mesure.surface > 0
      ? mesure.surface : null;
    // mesurerLocal privilégie une hauteur saisie. Conserver aussi la mesure géométrique indépendante.
    const hauteurDeclaree = local.hauteur !== undefined && Number.isFinite(local.hauteur) && local.hauteur > 0
      ? local.hauteur : null;
    const distance = mesure.centre ? hauteurMesuree(modele, mesure.centre, local.face) : null;
    const hauteurMesureeLocale = distance !== null && Number.isFinite(distance) && distance > 0 ? distance : null;
    if (surfaceMesuree === null) motifs.push("surface-non-mesuree");
    if (hauteurDeclaree === null) motifs.push("hauteur-non-declaree");
    if (hauteurMesureeLocale === null) motifs.push("hauteur-non-mesuree");
    return { id: local.id, globalId: identite ? guid : null, identite, numero, nom, niveauId,
      surfaceDeclaree: null, surfaceMesuree, hauteurDeclaree, hauteurMesuree: hauteurMesureeLocale, motifs };
  });
}

// Le constat de perte vise un import direct dans une Planche vierge. Une autre Planche,
// même sans locaux, ne démontre ni cette perte, ni la conservation d'un identifiant.
function importConcordant(contenu: string, modele: Modele, { choix, fichier }: ImportLocauxIfc) {
  try {
    const importe = importerIfcStructure(modeleVide(), lireIfcStructure(contenu), choix, fichier);
    return empreinteModele(importe.modele) === empreinteModele(modele);
  } catch {
    return false;
  }
}

/** Les fiches et tracés Atelier ne sont pas des locaux Planche. Conserver chaque perte sans fabriquer de lien. */
function relireSource(source: SourceLocauxIfc, modele: Modele, aucunLocal: boolean) {
  const step = lireEspaces(source.contenu);
  const ids = new Set(source.espaces.map(e => e.id));
  const guids = new Set(source.espaces.map(e => e.globalId));
  if (!source.piece.trim() || !source.version.trim() || !step?.metrique || step.schema !== "IFC4X3_ADD2"
    || step.nombre !== source.espaces.length || ids.size !== step.nombre || guids.size !== step.nombre) return null;
  if (!importConcordant(source.contenu, modele, source)) return null;
  const espaces = source.espaces.map(s => {
    const motifs = [aucunLocal ? "local-non-importe" : "lien-local-non-atteste",
      "numero-non-atteste", "hauteur-non-declaree", "hauteur-non-mesuree"];
    const e = step.espace(s.globalId);
    const declaree = e ? nombreDe(step.champ(e, "Fadi_Piece", "AireDeclaree")) : null;
    const aire = e ? nombreDe(step.champ(e, "Qto_SpaceBaseQuantities", "NetFloorArea", true)) : null;
    const concordant = e && step.etage(e, s.niveauGlobalId)
      && texteDe(step.champ(e, "Fadi_Identite", "Identifiant")) === s.id
      && texteDe(e.args[2]) === (s.code ?? s.nom) && texteDe(e.args[7]) === s.nom
      && texteDe(e.args[4]) === (s.classe === "espace" ? "Espace déclaré" : null)
      && declaree === s.surfaceDeclaree && (declaree === null || (declaree > 0 && Number.isFinite(declaree)))
      && aire === s.surfaceMesuree && (aire === null || (aire > 0 && Number.isFinite(aire)));
    if (!concordant) motifs.push("source-ifc-non-concordante");
    const surfaceDeclaree = concordant ? declaree : null;
    const surfaceMesuree = concordant ? aire : null;
    if (surfaceDeclaree === null) motifs.push("surface-non-declaree");
    if (surfaceMesuree === null) motifs.push("surface-non-mesuree");
    if (!s.nom) motifs.push("nom-non-atteste");
    if (!s.code) motifs.push("code-non-declare");
    return { ...s, etape: "import-planche" as const, numero: null, surfaceDeclaree, surfaceMesuree,
      hauteurDeclaree: null, hauteurMesuree: null, motifs };
  });
  return { piece: source.piece, version: source.version, espaces, relations: source.relations, problemes: source.problemes };
}

/** Relevé d'une version et d'un schéma. Les motifs d'une perte au retour restent visibles par local. */
export function qualifierLocauxIfc(demande: EtatLocauxIfc & {
  readonly reexport?: EtatLocauxIfc & Partial<ImportLocauxIfc>;
  readonly source?: SourceLocauxIfc;
}) {
  const { version, reexport } = demande;
  const schema = demande.emission.options.schema;
  const motifs: string[] = [];
  const memeSource = demande.emission.empreinteSource === empreinteSource(demande.source);
  const aller = memeSource ? relirePlanche(demande) : null;
  if (memeSource && !aller) motifs.push("etat-non-concordant");
  const retour = reexport && reexport.emission.options.schema === schema ? relirePlanche(reexport) : null;
  const retourVerifie = !!(aller && retour && reexport?.choix && reexport.fichier
    && importConcordant(demande.emission.contenu, reexport.modele, { choix: reexport.choix, fichier: reexport.fichier }));
  if (reexport && !retourVerifie) motifs.push("retour-non-concordant");
  const parGuid = new Map(retour?.filter(l => l.identite).map(l => [l.globalId, l]));
  const locaux = (aller ?? []).map(l => {
    const apres = parGuid.get(l.globalId);
    const motifsRetour: string[] = [];
    if (reexport) {
      if (!retourVerifie) motifsRetour.push("etat-non-concordant");
      if (retourVerifie && !apres) motifsRetour.push("local-non-reimporte");
      if (apres) {
        motifsRetour.push(...apres.motifs);
        if (apres.niveauId !== l.niveauId) motifsRetour.push("niveau-divergent");
        if (apres.numero !== l.numero) motifsRetour.push("numero-divergent");
        if (apres.nom !== l.nom) motifsRetour.push("nom-divergent");
        if (apres.surfaceMesuree !== l.surfaceMesuree) motifsRetour.push("surface-divergente");
        if (apres.hauteurDeclaree !== l.hauteurDeclaree || apres.hauteurMesuree !== l.hauteurMesuree) {
          motifsRetour.push("hauteur-divergente");
        }
      }
    }
    return { ...l, conserve: retourVerifie && !!apres && apres.id === l.id, motifsRetour };
  });
  const source = aller && demande.source ? relireSource(demande.source, demande.modele, aller.length === 0) : null;
  if (!memeSource || (demande.source && !source) || source?.espaces.some(e => e.motifs.includes("source-ifc-non-concordante"))) {
    motifs.push("source-ifc-non-concordante");
  }
  return { schema, version, motifs, locaux, source, acceptationP118: "NE" as const };
}
