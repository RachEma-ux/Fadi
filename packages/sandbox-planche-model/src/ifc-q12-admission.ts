/** Lecture du graphe IFC relationnel de la Planche. Les références attestent des liens, jamais une géométrie. */
import {
  enumDe, ErreurIndiceStep, lireStep, listeDe, refDe,
  type ArgStep, type EntiteIfcStep,
} from "./ifc-step.js";

const SCHEMAS = ["IFC2X3", "IFC4", "IFC4X3_ADD2"] as const;
type SchemaIfcQ12 = (typeof SCHEMAS)[number];

const GENRES_UNITES = ["longueur", "aire", "volume"] as const;
type GenreUnite = (typeof GENRES_UNITES)[number];
const UNITES = {
  longueur: { type: "LENGTHUNIT", nomSi: "METRE", puissance: 1, mesure: "IFCLENGTHMEASURE" },
  aire: { type: "AREAUNIT", nomSi: "SQUARE_METRE", puissance: 2, mesure: "IFCAREAMEASURE" },
  volume: { type: "VOLUMEUNIT", nomSi: "CUBIC_METRE", puissance: 3, mesure: "IFCVOLUMEMEASURE" },
} as const;
const PREFIXES: Readonly<Record<string, number>> = {
  EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3,
  HECTO: 1e2, DECA: 1e1, DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6,
  NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18,
};
const QUANTITES: Readonly<Record<string, GenreUnite>> = {
  IFCQUANTITYLENGTH: "longueur", IFCQUANTITYAREA: "aire", IFCQUANTITYVOLUME: "volume",
};
const MURS = new Set(["IFCWALL", "IFCWALLSTANDARDCASE", "IFCWALLELEMENTEDCASE"]);
const DALLES = new Set(["IFCSLAB", "IFCSLABSTANDARDCASE", "IFCSLABELEMENTEDCASE"]);
const BAIES = new Set(["IFCDOOR", "IFCDOORSTANDARDCASE", "IFCWINDOW", "IFCWINDOWSTANDARDCASE"]);
const VIDES = new Set(["IFCOPENINGELEMENT", "IFCOPENINGSTANDARDCASE"]);

export type MotifIfcQ12 =
  | "step-illisible" | "schema-ifc-non-pris-en-charge" | "indice-step-invalide" | "indice-step-duplique"
  | "reference-step-absente" | "global-id-invalide" | "global-id-duplique"
  | "projet-absent" | "projet-ambigu" | "affectation-unites-invalide"
  | "unite-absente" | "unite-ambigue" | "unite-invalide" | "quantite-non-prise-en-charge"
  | "relation-contenance-invalide" | "relation-vide-invalide" | "relation-remplissage-invalide"
  | "niveau-absent" | "niveau-ambigu" | "niveau-invalide" | "niveau-contradictoire"
  | "objet-absent" | "objet-invalide" | "hote-contradictoire"
  | "relation-vide-absente" | "relation-vide-ambigue"
  | "nature-vide-contradictoire"
  | "relation-remplissage-absente" | "relation-remplissage-ambigue" | "tremie-remplie";

interface RefusIfcQ12 {
  readonly ok: false;
  readonly motif: MotifIfcQ12;
  /** Entité portant le constat, si elle est connue. */
  readonly step?: number;
  readonly genreUnite?: GenreUnite;
}

type ResultatIfcQ12<T> = { readonly ok: true } & T | RefusIfcQ12;

export interface GrapheIfcQ12 {
  readonly schema: SchemaIfcQ12;
  readonly entites: ReadonlyMap<number, EntiteIfcStep>;
  readonly parGlobalId: ReadonlyMap<string, EntiteIfcStep>;
  readonly unites: Readonly<Record<GenreUnite, number>>;
  readonly contenances: ReadonlyMap<number, readonly EntiteIfcStep[]>;
  readonly relationsVides: ReadonlyMap<number, readonly EntiteIfcStep[]>;
  readonly relationsRemplissagesParVide: ReadonlyMap<number, readonly EntiteIfcStep[]>;
  readonly relationsRemplissagesParBaie: ReadonlyMap<number, readonly EntiteIfcStep[]>;
}

interface ProduitIfcQ12 {
  readonly produit: EntiteIfcStep;
  readonly niveau: EntiteIfcStep;
}
interface VideIfcQ12 {
  readonly hote: EntiteIfcStep;
  readonly vide: EntiteIfcStep;
  readonly relationVide: EntiteIfcStep;
  readonly niveau: EntiteIfcStep;
}
interface BaieIfcQ12 extends VideIfcQ12 {
  readonly remplissage: EntiteIfcStep;
  readonly relationRemplissage: EntiteIfcStep;
}

function refus(motif: MotifIfcQ12, step?: number): RefusIfcQ12 {
  return step === undefined ? { ok: false, motif } : { ok: false, motif, step };
}

function texteBrut(a: ArgStep | undefined): string | null {
  return a && typeof a === "object" && "texte" in a ? a.texte : null;
}

function existeReferenceAbsente(args: readonly ArgStep[], entites: ReadonlyMap<number, EntiteIfcStep>): boolean {
  for (const arg of args) {
    if (arg === null || typeof arg !== "object") continue;
    if ("ref" in arg && !entites.has(arg.ref)) return true;
    if ("valeur" in arg && existeReferenceAbsente([arg.valeur], entites)) return true;
    if (Array.isArray(arg) && existeReferenceAbsente(arg, entites)) return true;
  }
  return false;
}

/** Facteur en SI d’une unité déclarée pour une grandeur donnée. Le graphe de conversion doit rester acyclique. */
function facteurUnite(
  entites: ReadonlyMap<number, EntiteIfcStep>, id: number, genre: GenreUnite,
): number | null {
  const visitees = new Set<number>();
  const specification = UNITES[genre];
  let unite = entites.get(id);
  let facteur = 1;
  while (unite?.type === "IFCCONVERSIONBASEDUNIT") {
    if (visitees.has(unite.id) || unite.args.length !== 4 || enumDe(unite.args[1]) !== specification.type) return null;
    visitees.add(unite.id);
    const dimension = entites.get(refDe(unite.args[0]) ?? 0);
    if (dimension?.type !== "IFCDIMENSIONALEXPONENTS" || dimension.args.length !== 7
      || dimension.args[0] !== specification.puissance || dimension.args.slice(1).some((a) => a !== 0)) return null;
    const mesure = entites.get(refDe(unite.args[3]) ?? 0);
    if (mesure?.type !== "IFCMEASUREWITHUNIT" || mesure.args.length !== 2) return null;
    const terme = mesure.args[0];
    if (terme === null || typeof terme !== "object" || !("valeur" in terme) || terme.type !== specification.mesure
      || typeof terme.valeur !== "number" || terme.valeur <= 0) return null;
    facteur *= terme.valeur;
    unite = entites.get(refDe(mesure.args[1]) ?? 0);
  }
  if (unite?.type !== "IFCSIUNIT" || unite.args.length !== 4 || unite.args[0] !== "*"
    || enumDe(unite.args[1]) !== specification.type || enumDe(unite.args[3]) !== specification.nomSi) return null;
  if (unite.args[2] !== null) {
    const prefixe = enumDe(unite.args[2]);
    if (prefixe === null || !Object.hasOwn(PREFIXES, prefixe)) return null;
    facteur *= PREFIXES[prefixe]! ** specification.puissance;
  }
  return Number.isFinite(facteur) && facteur > 0 ? facteur : null;
}

function lireUnites(entites: ReadonlyMap<number, EntiteIfcStep>, projet: EntiteIfcStep): ResultatIfcQ12<{
  unites: GrapheIfcQ12["unites"];
}> {
  const affectation = entites.get(refDe(projet.args[8]) ?? 0);
  const liste = listeDe(affectation?.args[0]);
  if (affectation?.type !== "IFCUNITASSIGNMENT" || affectation.args.length !== 1 || !liste.length
    || liste.some((a) => refDe(a) === null)) return refus("affectation-unites-invalide", projet.id);
  const ids = liste.map((a) => refDe(a)!);
  if (new Set(ids).size !== ids.length) return refus("affectation-unites-invalide", affectation.id);
  const unites = { longueur: 0, aire: 0, volume: 0 };
  for (const genre of GENRES_UNITES) {
    const choix = ids.filter((id) => enumDe(entites.get(id)?.args[1]) === UNITES[genre].type);
    if (choix.length !== 1) return { ...refus(choix.length === 0 ? "unite-absente" : "unite-ambigue", affectation.id), genreUnite: genre };
    const facteur = facteurUnite(entites, choix[0]!, genre);
    if (facteur === null) return { ...refus("unite-invalide", choix[0]!), genreUnite: genre };
    unites[genre] = facteur;
  }
  return { ok: true, unites };
}

/** Lit l’unité propre à un IfcQuantityLength/Area/Volume, ou celle du projet si l’override est explicitement omis. */
export function facteurQuantiteIfcQ12(graphe: GrapheIfcQ12, quantite: EntiteIfcStep): ResultatIfcQ12<{
  facteur: number;
  genre: GenreUnite;
}> {
  const genre = Object.hasOwn(QUANTITES, quantite.type) ? QUANTITES[quantite.type] : undefined;
  if (!genre) return refus("quantite-non-prise-en-charge", quantite.id);
  const champ = quantite.args[2];
  const ref = refDe(champ);
  const facteur = champ === null ? graphe.unites[genre] : ref === null ? null : facteurUnite(graphe.entites, ref, genre);
  return facteur === null ? { ...refus("unite-invalide", quantite.id), genreUnite: genre } : { ok: true, facteur, genre };
}

function indexer(index: Map<number, EntiteIfcStep[]>, step: number, relation: EntiteIfcStep): void {
  const relations = index.get(step);
  if (relations) relations.push(relation);
  else index.set(step, [relation]);
}

export function lireGrapheIfcQ12(texte: string): ResultatIfcQ12<{ graphe: GrapheIfcQ12 }> {
  let fichier: ReturnType<typeof lireStep>;
  try {
    fichier = lireStep(texte, true);
  } catch (erreur) {
    return erreur instanceof ErreurIndiceStep ? refus(erreur.motif, erreur.indice) : refus("step-illisible");
  }
  const { entites } = fichier;
  const schema = SCHEMAS.find((s) => s === fichier.schema);
  if (!schema) return refus("schema-ifc-non-pris-en-charge");
  const parGlobalId = new Map<string, EntiteIfcStep>();
  const projets: EntiteIfcStep[] = [];
  const contenances = new Map<number, EntiteIfcStep[]>();
  const relationsVides = new Map<number, EntiteIfcStep[]>();
  const relationsRemplissagesParVide = new Map<number, EntiteIfcStep[]>();
  const relationsRemplissagesParBaie = new Map<number, EntiteIfcStep[]>();
  for (const e of entites.values()) {
    if (existeReferenceAbsente(e.args, entites)) return refus("reference-step-absente", e.id);
    if (TYPES_IFC_ROOT.has(e.type)) {
      const guid = texteBrut(e.args[0]);
      if (guid === null || !/^[0-3][0-9A-Za-z_$]{21}$/.test(guid)) return refus("global-id-invalide", e.id);
      if (parGlobalId.has(guid)) return refus("global-id-duplique", e.id);
      parGlobalId.set(guid, e);
    }
    switch (e.type) {
      case "IFCPROJECT":
        projets.push(e);
        break;
      case "IFCRELCONTAINEDINSPATIALSTRUCTURE": {
        const objets = listeDe(e.args[4]);
        if (e.args.length !== 6 || refDe(e.args[5]) === null || !objets.length) return refus("relation-contenance-invalide", e.id);
        for (const arg of objets) {
          const objet = refDe(arg);
          if (objet === null) return refus("relation-contenance-invalide", e.id);
          indexer(contenances, objet, e);
        }
        break;
      }
      case "IFCRELVOIDSELEMENT": {
        const vide = refDe(e.args[5]);
        if (e.args.length !== 6 || refDe(e.args[4]) === null || vide === null) return refus("relation-vide-invalide", e.id);
        indexer(relationsVides, vide, e);
        break;
      }
      case "IFCRELFILLSELEMENT": {
        const vide = refDe(e.args[4]);
        const baie = refDe(e.args[5]);
        if (e.args.length !== 6 || vide === null || baie === null) return refus("relation-remplissage-invalide", e.id);
        indexer(relationsRemplissagesParVide, vide, e);
        indexer(relationsRemplissagesParBaie, baie, e);
        break;
      }
    }
  }
  if (projets.length !== 1) return refus(projets.length ? "projet-ambigu" : "projet-absent");
  const lectureUnites = lireUnites(entites, projets[0]!);
  if (!lectureUnites.ok) return lectureUnites;
  return {
    ok: true,
    graphe: { schema, entites, parGlobalId, unites: lectureUnites.unites, contenances, relationsVides, relationsRemplissagesParVide, relationsRemplissagesParBaie },
  };
}

/** Exige un étage attesté par une unique relation de contenance directe (aucun rapprochement par altitude). */
export function verifierProduitIfcQ12(graphe: GrapheIfcQ12, step: number): ResultatIfcQ12<ProduitIfcQ12> {
  const produit = graphe.entites.get(step);
  if (!produit) return refus("objet-absent", step);
  if (!MURS.has(produit.type) && !DALLES.has(produit.type) && !BAIES.has(produit.type) && !VIDES.has(produit.type)) {
    return refus("objet-invalide", step);
  }
  const relations = graphe.contenances.get(step) ?? [];
  if (relations.length !== 1) return refus(relations.length ? "niveau-ambigu" : "niveau-absent", step);
  const niveau = graphe.entites.get(refDe(relations[0]!.args[5]) ?? 0);
  return niveau?.type === "IFCBUILDINGSTOREY" ? { ok: true, produit, niveau } : refus("niveau-invalide", step);
}

function verifierVideIfcQ12(
  graphe: GrapheIfcQ12, step: number, classesHote: ReadonlySet<string>, hoteAttendu?: number,
): ResultatIfcQ12<VideIfcQ12> {
  const vide = graphe.entites.get(step);
  if (!vide) return refus("objet-absent", step);
  if (!VIDES.has(vide.type)) return refus("relation-vide-invalide", step);
  const relations = graphe.relationsVides.get(step) ?? [];
  if (relations.length !== 1) return refus(relations.length ? "relation-vide-ambigue" : "relation-vide-absente", step);
  const relationVide = relations[0]!;
  const hote = graphe.entites.get(refDe(relationVide.args[4]) ?? 0);
  if (!hote || !classesHote.has(hote.type) || (hoteAttendu !== undefined && hote.id !== hoteAttendu)) {
    return refus("hote-contradictoire", step);
  }
  const contexte = verifierProduitIfcQ12(graphe, hote.id);
  if (!contexte.ok) return contexte;
  // Un vide ne reçoit pas obligatoirement une contenance directe. Son hôte atteste alors son niveau.
  if (graphe.contenances.has(step)) {
    const niveauVide = verifierProduitIfcQ12(graphe, step);
    if (!niveauVide.ok) return niveauVide;
    if (niveauVide.niveau.id !== contexte.niveau.id) return refus("niveau-contradictoire", step);
  }
  // Q12 atteste des vides traversants. En IFC2X3, IfcOpeningElement s'arrête au Tag, sans PredefinedType.
  const natureConforme = graphe.schema === "IFC2X3"
    ? vide.type === "IFCOPENINGELEMENT" && vide.args.length === 8
    : vide.args.length === 9 && enumDe(vide.args[8]) === "OPENING";
  if (!natureConforme) return refus("nature-vide-contradictoire", step);
  return { ok: true, niveau: contexte.niveau, hote, vide, relationVide };
}

export function verifierBaieIfcQ12(graphe: GrapheIfcQ12, step: number, hoteAttendu?: number): ResultatIfcQ12<BaieIfcQ12> {
  const remplissage = graphe.entites.get(step);
  if (!remplissage) return refus("objet-absent", step);
  if (!BAIES.has(remplissage.type)) return refus("objet-invalide", step);
  const relations = graphe.relationsRemplissagesParBaie.get(step) ?? [];
  if (relations.length !== 1) return refus(relations.length ? "relation-remplissage-ambigue" : "relation-remplissage-absente", step);
  const relationRemplissage = relations[0]!;
  const stepVide = refDe(relationRemplissage.args[4])!;
  const vide = graphe.entites.get(stepVide);
  if (!vide || !VIDES.has(vide.type)) return refus("relation-remplissage-invalide", relationRemplissage.id);
  if (graphe.relationsRemplissagesParVide.get(stepVide)?.length !== 1) return refus("relation-remplissage-ambigue", stepVide);
  const preuve = verifierVideIfcQ12(graphe, stepVide, MURS, hoteAttendu);
  if (!preuve.ok) return preuve;
  // Les deux relations attestent le niveau du remplissage si celui-ci n’est pas contenu indépendamment.
  if (graphe.contenances.has(step)) {
    const contexte = verifierProduitIfcQ12(graphe, step);
    if (!contexte.ok) return contexte;
    if (contexte.niveau.id !== preuve.niveau.id) return refus("niveau-contradictoire", step);
  }
  return { ...preuve, remplissage, relationRemplissage };
}

export function verifierTremieIfcQ12(graphe: GrapheIfcQ12, step: number, hoteAttendu?: number): ResultatIfcQ12<VideIfcQ12> {
  const preuve = verifierVideIfcQ12(graphe, step, DALLES, hoteAttendu);
  if (!preuve.ok) return preuve;
  return graphe.relationsRemplissagesParVide.has(step) ? refus("tremie-remplie", step) : preuve;
}

// Union des descendants d’IfcRoot dans IFC2X3, IFC4 et IFC4X3_ADD2 (schémas EXPRESS buildingSMART,
// extraite par schema_by_name(...).declaration_by_name("IfcRoot").subtypes() récursivement).
// Une propriété ou un matériau peut porter un libellé de 22 caractères qui n’est pas un GlobalId.
const TYPES_IFC_ROOT = new Set(`
IFCACTIONREQUEST IFCACTOR IFCACTUATOR IFCACTUATORTYPE IFCAIRTERMINAL IFCAIRTERMINALBOX IFCAIRTERMINALBOXTYPE
IFCAIRTERMINALTYPE IFCAIRTOAIRHEATRECOVERY IFCAIRTOAIRHEATRECOVERYTYPE IFCALARM IFCALARMTYPE IFCALIGNMENT
IFCALIGNMENTCANT IFCALIGNMENTHORIZONTAL IFCALIGNMENTSEGMENT IFCALIGNMENTVERTICAL IFCANNOTATION IFCASSET
IFCAUDIOVISUALAPPLIANCE IFCAUDIOVISUALAPPLIANCETYPE IFCBEAM IFCBEAMSTANDARDCASE IFCBEAMTYPE IFCBEARING
IFCBEARINGTYPE IFCBOILER IFCBOILERTYPE IFCBOREHOLE IFCBRIDGE IFCBRIDGEPART IFCBUILDING IFCBUILDINGELEMENT
IFCBUILDINGELEMENTCOMPONENT IFCBUILDINGELEMENTPART IFCBUILDINGELEMENTPARTTYPE IFCBUILDINGELEMENTPROXY
IFCBUILDINGELEMENTPROXYTYPE IFCBUILDINGELEMENTTYPE IFCBUILDINGSTOREY IFCBUILDINGSYSTEM IFCBUILTELEMENT
IFCBUILTELEMENTTYPE IFCBUILTSYSTEM IFCBURNER IFCBURNERTYPE IFCCABLECARRIERFITTING IFCCABLECARRIERFITTINGTYPE
IFCCABLECARRIERSEGMENT IFCCABLECARRIERSEGMENTTYPE IFCCABLEFITTING IFCCABLEFITTINGTYPE IFCCABLESEGMENT
IFCCABLESEGMENTTYPE IFCCAISSONFOUNDATION IFCCAISSONFOUNDATIONTYPE IFCCHAMFEREDGEFEATURE IFCCHILLER
IFCCHILLERTYPE IFCCHIMNEY IFCCHIMNEYTYPE IFCCIVILELEMENT IFCCIVILELEMENTTYPE IFCCOIL IFCCOILTYPE IFCCOLUMN
IFCCOLUMNSTANDARDCASE IFCCOLUMNTYPE IFCCOMMUNICATIONSAPPLIANCE IFCCOMMUNICATIONSAPPLIANCETYPE
IFCCOMPLEXPROPERTYTEMPLATE IFCCOMPRESSOR IFCCOMPRESSORTYPE IFCCONDENSER IFCCONDENSERTYPE IFCCONDITION
IFCCONDITIONCRITERION IFCCONSTRUCTIONEQUIPMENTRESOURCE IFCCONSTRUCTIONEQUIPMENTRESOURCETYPE
IFCCONSTRUCTIONMATERIALRESOURCE IFCCONSTRUCTIONMATERIALRESOURCETYPE IFCCONSTRUCTIONPRODUCTRESOURCE
IFCCONSTRUCTIONPRODUCTRESOURCETYPE IFCCONSTRUCTIONRESOURCE IFCCONSTRUCTIONRESOURCETYPE IFCCONTEXT IFCCONTROL
IFCCONTROLLER IFCCONTROLLERTYPE IFCCONVEYORSEGMENT IFCCONVEYORSEGMENTTYPE IFCCOOLEDBEAM IFCCOOLEDBEAMTYPE
IFCCOOLINGTOWER IFCCOOLINGTOWERTYPE IFCCOSTITEM IFCCOSTSCHEDULE IFCCOURSE IFCCOURSETYPE IFCCOVERING
IFCCOVERINGTYPE IFCCREWRESOURCE IFCCREWRESOURCETYPE IFCCURTAINWALL IFCCURTAINWALLTYPE IFCDAMPER IFCDAMPERTYPE
IFCDEEPFOUNDATION IFCDEEPFOUNDATIONTYPE IFCDISCRETEACCESSORY IFCDISCRETEACCESSORYTYPE IFCDISTRIBUTIONBOARD
IFCDISTRIBUTIONBOARDTYPE IFCDISTRIBUTIONCHAMBERELEMENT IFCDISTRIBUTIONCHAMBERELEMENTTYPE IFCDISTRIBUTIONCIRCUIT
IFCDISTRIBUTIONCONTROLELEMENT IFCDISTRIBUTIONCONTROLELEMENTTYPE IFCDISTRIBUTIONELEMENT
IFCDISTRIBUTIONELEMENTTYPE IFCDISTRIBUTIONFLOWELEMENT IFCDISTRIBUTIONFLOWELEMENTTYPE IFCDISTRIBUTIONPORT
IFCDISTRIBUTIONSYSTEM IFCDOOR IFCDOORLININGPROPERTIES IFCDOORPANELPROPERTIES IFCDOORSTANDARDCASE IFCDOORSTYLE
IFCDOORTYPE IFCDUCTFITTING IFCDUCTFITTINGTYPE IFCDUCTSEGMENT IFCDUCTSEGMENTTYPE IFCDUCTSILENCER
IFCDUCTSILENCERTYPE IFCEARTHWORKSCUT IFCEARTHWORKSELEMENT IFCEARTHWORKSFILL IFCEDGEFEATURE
IFCELECTRICALBASEPROPERTIES IFCELECTRICALCIRCUIT IFCELECTRICALELEMENT IFCELECTRICAPPLIANCE
IFCELECTRICAPPLIANCETYPE IFCELECTRICDISTRIBUTIONBOARD IFCELECTRICDISTRIBUTIONBOARDTYPE
IFCELECTRICDISTRIBUTIONPOINT IFCELECTRICFLOWSTORAGEDEVICE IFCELECTRICFLOWSTORAGEDEVICETYPE
IFCELECTRICFLOWTREATMENTDEVICE IFCELECTRICFLOWTREATMENTDEVICETYPE IFCELECTRICGENERATOR IFCELECTRICGENERATORTYPE
IFCELECTRICHEATERTYPE IFCELECTRICMOTOR IFCELECTRICMOTORTYPE IFCELECTRICTIMECONTROL IFCELECTRICTIMECONTROLTYPE
IFCELEMENT IFCELEMENTASSEMBLY IFCELEMENTASSEMBLYTYPE IFCELEMENTCOMPONENT IFCELEMENTCOMPONENTTYPE
IFCELEMENTQUANTITY IFCELEMENTTYPE IFCENERGYCONVERSIONDEVICE IFCENERGYCONVERSIONDEVICETYPE IFCENERGYPROPERTIES
IFCENGINE IFCENGINETYPE IFCEQUIPMENTELEMENT IFCEQUIPMENTSTANDARD IFCEVAPORATIVECOOLER IFCEVAPORATIVECOOLERTYPE
IFCEVAPORATOR IFCEVAPORATORTYPE IFCEVENT IFCEVENTTYPE IFCEXTERNALSPATIALELEMENT
IFCEXTERNALSPATIALSTRUCTUREELEMENT IFCFACILITY IFCFACILITYPART IFCFACILITYPARTCOMMON IFCFAN IFCFANTYPE
IFCFASTENER IFCFASTENERTYPE IFCFEATUREELEMENT IFCFEATUREELEMENTADDITION IFCFEATUREELEMENTSUBTRACTION IFCFILTER
IFCFILTERTYPE IFCFIRESUPPRESSIONTERMINAL IFCFIRESUPPRESSIONTERMINALTYPE IFCFLOWCONTROLLER IFCFLOWCONTROLLERTYPE
IFCFLOWFITTING IFCFLOWFITTINGTYPE IFCFLOWINSTRUMENT IFCFLOWINSTRUMENTTYPE IFCFLOWMETER IFCFLOWMETERTYPE
IFCFLOWMOVINGDEVICE IFCFLOWMOVINGDEVICETYPE IFCFLOWSEGMENT IFCFLOWSEGMENTTYPE IFCFLOWSTORAGEDEVICE
IFCFLOWSTORAGEDEVICETYPE IFCFLOWTERMINAL IFCFLOWTERMINALTYPE IFCFLOWTREATMENTDEVICE IFCFLOWTREATMENTDEVICETYPE
IFCFLUIDFLOWPROPERTIES IFCFOOTING IFCFOOTINGTYPE IFCFURNISHINGELEMENT IFCFURNISHINGELEMENTTYPE IFCFURNITURE
IFCFURNITURESTANDARD IFCFURNITURETYPE IFCGASTERMINALTYPE IFCGEOGRAPHICELEMENT IFCGEOGRAPHICELEMENTTYPE
IFCGEOMODEL IFCGEOSLICE IFCGEOTECHNICALASSEMBLY IFCGEOTECHNICALELEMENT IFCGEOTECHNICALSTRATUM IFCGRID IFCGROUP
IFCHEATEXCHANGER IFCHEATEXCHANGERTYPE IFCHUMIDIFIER IFCHUMIDIFIERTYPE IFCIMPACTPROTECTIONDEVICE
IFCIMPACTPROTECTIONDEVICETYPE IFCINTERCEPTOR IFCINTERCEPTORTYPE IFCINVENTORY IFCJUNCTIONBOX IFCJUNCTIONBOXTYPE
IFCKERB IFCKERBTYPE IFCLABORRESOURCE IFCLABORRESOURCETYPE IFCLAMP IFCLAMPTYPE IFCLIGHTFIXTURE
IFCLIGHTFIXTURETYPE IFCLINEARELEMENT IFCLINEARPOSITIONINGELEMENT IFCLIQUIDTERMINAL IFCLIQUIDTERMINALTYPE
IFCMARINEFACILITY IFCMARINEPART IFCMECHANICALFASTENER IFCMECHANICALFASTENERTYPE IFCMEDICALDEVICE
IFCMEDICALDEVICETYPE IFCMEMBER IFCMEMBERSTANDARDCASE IFCMEMBERTYPE IFCMOBILETELECOMMUNICATIONSAPPLIANCE
IFCMOBILETELECOMMUNICATIONSAPPLIANCETYPE IFCMOORINGDEVICE IFCMOORINGDEVICETYPE IFCMOTORCONNECTION
IFCMOTORCONNECTIONTYPE IFCMOVE IFCNAVIGATIONELEMENT IFCNAVIGATIONELEMENTTYPE IFCOBJECT IFCOBJECTDEFINITION
IFCOCCUPANT IFCOPENINGELEMENT IFCOPENINGSTANDARDCASE IFCORDERACTION IFCOUTLET IFCOUTLETTYPE IFCPAVEMENT
IFCPAVEMENTTYPE IFCPERFORMANCEHISTORY IFCPERMEABLECOVERINGPROPERTIES IFCPERMIT IFCPILE IFCPILETYPE
IFCPIPEFITTING IFCPIPEFITTINGTYPE IFCPIPESEGMENT IFCPIPESEGMENTTYPE IFCPLATE IFCPLATESTANDARDCASE IFCPLATETYPE
IFCPORT IFCPOSITIONINGELEMENT IFCPREDEFINEDPROPERTYSET IFCPROCEDURE IFCPROCEDURETYPE IFCPROCESS IFCPRODUCT
IFCPROJECT IFCPROJECTIONELEMENT IFCPROJECTLIBRARY IFCPROJECTORDER IFCPROJECTORDERRECORD IFCPROPERTYDEFINITION
IFCPROPERTYSET IFCPROPERTYSETDEFINITION IFCPROPERTYSETTEMPLATE IFCPROPERTYTEMPLATE IFCPROPERTYTEMPLATEDEFINITION
IFCPROTECTIVEDEVICE IFCPROTECTIVEDEVICETRIPPINGUNIT IFCPROTECTIVEDEVICETRIPPINGUNITTYPE IFCPROTECTIVEDEVICETYPE
IFCPROXY IFCPUMP IFCPUMPTYPE IFCQUANTITYSET IFCRAIL IFCRAILING IFCRAILINGTYPE IFCRAILTYPE IFCRAILWAY
IFCRAILWAYPART IFCRAMP IFCRAMPFLIGHT IFCRAMPFLIGHTTYPE IFCRAMPTYPE IFCREFERENT IFCREINFORCEDSOIL
IFCREINFORCEMENTDEFINITIONPROPERTIES IFCREINFORCINGBAR IFCREINFORCINGBARTYPE IFCREINFORCINGELEMENT
IFCREINFORCINGELEMENTTYPE IFCREINFORCINGMESH IFCREINFORCINGMESHTYPE IFCRELADHERESTOELEMENT IFCRELAGGREGATES
IFCRELASSIGNS IFCRELASSIGNSTASKS IFCRELASSIGNSTOACTOR IFCRELASSIGNSTOCONTROL IFCRELASSIGNSTOGROUP
IFCRELASSIGNSTOGROUPBYFACTOR IFCRELASSIGNSTOPROCESS IFCRELASSIGNSTOPRODUCT IFCRELASSIGNSTOPROJECTORDER
IFCRELASSIGNSTORESOURCE IFCRELASSOCIATES IFCRELASSOCIATESAPPLIEDVALUE IFCRELASSOCIATESAPPROVAL
IFCRELASSOCIATESCLASSIFICATION IFCRELASSOCIATESCONSTRAINT IFCRELASSOCIATESDOCUMENT IFCRELASSOCIATESLIBRARY
IFCRELASSOCIATESMATERIAL IFCRELASSOCIATESPROFILEDEF IFCRELASSOCIATESPROFILEPROPERTIES IFCRELATIONSHIP
IFCRELCONNECTS IFCRELCONNECTSELEMENTS IFCRELCONNECTSPATHELEMENTS IFCRELCONNECTSPORTS IFCRELCONNECTSPORTTOELEMENT
IFCRELCONNECTSSTRUCTURALACTIVITY IFCRELCONNECTSSTRUCTURALELEMENT IFCRELCONNECTSSTRUCTURALMEMBER
IFCRELCONNECTSWITHECCENTRICITY IFCRELCONNECTSWITHREALIZINGELEMENTS IFCRELCONTAINEDINSPATIALSTRUCTURE
IFCRELCOVERSBLDGELEMENTS IFCRELCOVERSSPACES IFCRELDECLARES IFCRELDECOMPOSES IFCRELDEFINES IFCRELDEFINESBYOBJECT
IFCRELDEFINESBYPROPERTIES IFCRELDEFINESBYTEMPLATE IFCRELDEFINESBYTYPE IFCRELFILLSELEMENT
IFCRELFLOWCONTROLELEMENTS IFCRELINTERACTIONREQUIREMENTS IFCRELINTERFERESELEMENTS IFCRELNESTS
IFCRELOCCUPIESSPACES IFCRELOVERRIDESPROPERTIES IFCRELPOSITIONS IFCRELPROJECTSELEMENT
IFCRELREFERENCEDINSPATIALSTRUCTURE IFCRELSCHEDULESCOSTITEMS IFCRELSEQUENCE IFCRELSERVICESBUILDINGS
IFCRELSPACEBOUNDARY IFCRELSPACEBOUNDARY1STLEVEL IFCRELSPACEBOUNDARY2NDLEVEL IFCRELVOIDSELEMENT IFCRESOURCE
IFCROAD IFCROADPART IFCROOF IFCROOFTYPE IFCROOT IFCROUNDEDEDGEFEATURE IFCSANITARYTERMINAL
IFCSANITARYTERMINALTYPE IFCSCHEDULETIMECONTROL IFCSENSOR IFCSENSORTYPE IFCSERVICELIFE IFCSERVICELIFEFACTOR
IFCSHADINGDEVICE IFCSHADINGDEVICETYPE IFCSIGN IFCSIGNAL IFCSIGNALTYPE IFCSIGNTYPE IFCSIMPLEPROPERTYTEMPLATE
IFCSITE IFCSLAB IFCSLABELEMENTEDCASE IFCSLABSTANDARDCASE IFCSLABTYPE IFCSOLARDEVICE IFCSOLARDEVICETYPE
IFCSOUNDPROPERTIES IFCSOUNDVALUE IFCSPACE IFCSPACEHEATER IFCSPACEHEATERTYPE IFCSPACEPROGRAM
IFCSPACETHERMALLOADPROPERTIES IFCSPACETYPE IFCSPATIALELEMENT IFCSPATIALELEMENTTYPE IFCSPATIALSTRUCTUREELEMENT
IFCSPATIALSTRUCTUREELEMENTTYPE IFCSPATIALZONE IFCSPATIALZONETYPE IFCSTACKTERMINAL IFCSTACKTERMINALTYPE IFCSTAIR
IFCSTAIRFLIGHT IFCSTAIRFLIGHTTYPE IFCSTAIRTYPE IFCSTRUCTURALACTION IFCSTRUCTURALACTIVITY
IFCSTRUCTURALANALYSISMODEL IFCSTRUCTURALCONNECTION IFCSTRUCTURALCURVEACTION IFCSTRUCTURALCURVECONNECTION
IFCSTRUCTURALCURVEMEMBER IFCSTRUCTURALCURVEMEMBERVARYING IFCSTRUCTURALCURVEREACTION IFCSTRUCTURALITEM
IFCSTRUCTURALLINEARACTION IFCSTRUCTURALLINEARACTIONVARYING IFCSTRUCTURALLOADCASE IFCSTRUCTURALLOADGROUP
IFCSTRUCTURALMEMBER IFCSTRUCTURALPLANARACTION IFCSTRUCTURALPLANARACTIONVARYING IFCSTRUCTURALPOINTACTION
IFCSTRUCTURALPOINTCONNECTION IFCSTRUCTURALPOINTREACTION IFCSTRUCTURALREACTION IFCSTRUCTURALRESULTGROUP
IFCSTRUCTURALSURFACEACTION IFCSTRUCTURALSURFACECONNECTION IFCSTRUCTURALSURFACEMEMBER
IFCSTRUCTURALSURFACEMEMBERVARYING IFCSTRUCTURALSURFACEREACTION IFCSUBCONTRACTRESOURCE IFCSUBCONTRACTRESOURCETYPE
IFCSURFACEFEATURE IFCSWITCHINGDEVICE IFCSWITCHINGDEVICETYPE IFCSYSTEM IFCSYSTEMFURNITUREELEMENT
IFCSYSTEMFURNITUREELEMENTTYPE IFCTANK IFCTANKTYPE IFCTASK IFCTASKTYPE IFCTENDON IFCTENDONANCHOR
IFCTENDONANCHORTYPE IFCTENDONCONDUIT IFCTENDONCONDUITTYPE IFCTENDONTYPE IFCTIMESERIESSCHEDULE IFCTRACKELEMENT
IFCTRACKELEMENTTYPE IFCTRANSFORMER IFCTRANSFORMERTYPE IFCTRANSPORTATIONDEVICE IFCTRANSPORTATIONDEVICETYPE
IFCTRANSPORTELEMENT IFCTRANSPORTELEMENTTYPE IFCTUBEBUNDLE IFCTUBEBUNDLETYPE IFCTYPEOBJECT IFCTYPEPROCESS
IFCTYPEPRODUCT IFCTYPERESOURCE IFCUNITARYCONTROLELEMENT IFCUNITARYCONTROLELEMENTTYPE IFCUNITARYEQUIPMENT
IFCUNITARYEQUIPMENTTYPE IFCVALVE IFCVALVETYPE IFCVEHICLE IFCVEHICLETYPE IFCVIBRATIONDAMPER
IFCVIBRATIONDAMPERTYPE IFCVIBRATIONISOLATOR IFCVIBRATIONISOLATORTYPE IFCVIRTUALELEMENT IFCVOIDINGFEATURE IFCWALL
IFCWALLELEMENTEDCASE IFCWALLSTANDARDCASE IFCWALLTYPE IFCWASTETERMINAL IFCWASTETERMINALTYPE IFCWINDOW
IFCWINDOWLININGPROPERTIES IFCWINDOWPANELPROPERTIES IFCWINDOWSTANDARDCASE IFCWINDOWSTYLE IFCWINDOWTYPE
IFCWORKCALENDAR IFCWORKCONTROL IFCWORKPLAN IFCWORKSCHEDULE IFCZONE
`.trim().split(/\s+/));
