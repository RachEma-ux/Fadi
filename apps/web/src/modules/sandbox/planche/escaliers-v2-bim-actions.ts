/** Raccord hôte, sans UI, accès réseau, renderer ou privilège SDK ajouté. La carte consomme des données uniquement. */
import {
  aireSignee, empreinteEscalier, escalierDeOccurrence, escalierIntact, lireEscalierNatifParOccurrence, lireIfcStructure, longueurVolee, maillageDuSolide, rubriqueBim,
  type coupeEscalierF10, type FouleeEscalier, type Id, type Modele, type ObjetSurVolee, type PlanProjete, type Vec3,
} from "@parcours/sandbox-planche-model";

import type { ProjectionEtudeEscalier } from "./escaliers-v2-bim-etude";
import type { previsualiserTremiesEscalier } from "@parcours/sandbox-planche-model";

type PlansTremie = NonNullable<Parameters<typeof previsualiserTremiesEscalier>[2]>;

const IDS = ["modele-3d", "plans-coupes", "quantitatifs", "tremies", "ifc-json", "controles"] as const;
/** F07.4 P2 : réédition offerte seulement aux formes natives courbe et hélicoïdale, après les six commandes. */
const MODIFIER_FORME = "modifier-forme" as const;
export type IdBimEscalier = (typeof IDS)[number] | typeof MODIFIER_FORME;
const actionDe = <T extends IdBimEscalier>(id: T): `bim-${T}` => `bim-${id}`;
export type ActionCarteBim = ReturnType<typeof actionDe>;
const libelles = {
  titre: "Objet Escalier BIM", description: "Données et actions de l’escalier sélectionné dans la Planche.",
  modifierForme: "Modifier la forme",
  motifs: { lecture: "Planche en lecture seule.", reedition: "Réédition indisponible.", vue: "Aucun cadrage natif disponible.", mesures: "Mesures de géométrie indisponibles.", controle: "Aucun contrôle disponible.", tremie: "Trémie native indisponible.", export: "Aucun export vérifié disponible." },
  commandes: ["Modèle 3D", "Plans et coupes", "Quantitatifs", "Trémies", "Exporter", "Contrôles"],
} as const;

export interface CarteBimEscalier {
  readonly titre: string;
  readonly description: string;
  readonly commandes: readonly (
    | { readonly id: IdBimEscalier; readonly libelle: string; readonly formats?: string; readonly action: ActionCarteBim | "modifier-forme" }
    | { readonly id: IdBimEscalier; readonly libelle: string; readonly motif: string }
  )[];
}

type PointCoupe = readonly [distanceM: number, altitudeM: number];
type SegmentCoupe = readonly [PointCoupe, PointCoupe];

export interface PlansCoupesEscalierBim {
  readonly unite: "m";
  /** Emprise exacte de la volée droite vérifiée, pas une coupe à un niveau ni un plan de conformité. */
  readonly empreinte: readonly Vec3[];
  readonly aireEmpriseM2: number;
  /** Segments du maillage effectivement traversé par le plan vertical médian. Le z est monde. */
  readonly coupeLongitudinale: readonly SegmentCoupe[];
}

const EPS = 1e-8;
const cle = (p: PointCoupe) => p.map((x) => Math.round(x / EPS)).join(":");

/**
 * Une volée native droite dont la signature concorde a une emprise rectangulaire. La coupe est calculée
 * sur son maillage réel, jamais reconstituée depuis les seules altitudes de niveaux (qui ont pu changer).
 */
export function projeterEscalierBimNatif(m: Modele, occurrence: Id): PlansCoupesEscalierBim | null {
  const e = escalierDeOccurrence(m, occurrence);
  if (!e || !m.racine.occurrences[occurrence] || !escalierIntact(m, e)) return null;
  const longueur = longueurVolee(e);
  if (!Number.isFinite(longueur) || longueur <= EPS) return null;
  const u = [(e.b.x - e.a.x) / longueur, (e.b.y - e.a.y) / longueur] as const;
  try {
    const mesh = maillageDuSolide(m, occurrence);
    const points = Array.from({ length: mesh.positions.length / 3 }, (_, i) => {
      const x = mesh.positions[i * 3]! - e.a.x;
      const y = mesh.positions[i * 3 + 1]! - e.a.y;
      return { s: x * u[0] + y * u[1], z: mesh.positions[i * 3 + 2]!, d: -x * u[1] + y * u[0] };
    });
    const segments = new Map<string, SegmentCoupe>();
    for (let k = 0; k < mesh.triangles.length; k += 3) {
      const triangle = [points[mesh.triangles[k]!]!, points[mesh.triangles[k + 1]!]!, points[mesh.triangles[k + 2]!]!] as const;
      const p = new Map<string, PointCoupe>();
      const ajouter = (s: number, z: number) => { const q: PointCoupe = [s, z]; p.set(cle(q), q); };
      for (let i = 0; i < 3; i++) {
        const a = triangle[i]!;
        const b = triangle[(i + 1) % 3]!;
        if (Math.abs(a.d) <= EPS) ajouter(a.s, a.z);
        if (a.d * b.d < -EPS * EPS && Math.abs(a.d) > EPS && Math.abs(b.d) > EPS) {
          const t = a.d / (a.d - b.d);
          ajouter(a.s + t * (b.s - a.s), a.z + t * (b.z - a.z));
        }
      }
      if (p.size === 2) {
        const [[i, a], [j, b]] = [...p.entries()].sort(([a0], [b0]) => a0.localeCompare(b0)) as [[string, PointCoupe], [string, PointCoupe]];
        segments.set(`${i}|${j}`, [a, b]);
      }
    }
    const empreinte = empreinteEscalier(e, e.a.z);
    const aireEmpriseM2 = Math.abs(aireSignee(empreinte.map((p) => ({ x: p.x - e.a.x, y: p.y - e.a.y }))));
    if (!segments.size || !Number.isFinite(aireEmpriseM2) || aireEmpriseM2 <= 0) return null;
    return { unite: "m", empreinte, aireEmpriseM2, coupeLongitudinale: [...segments.values()] };
  } catch { return null; }
}

export interface CibleBimEscalier {
  readonly planche: Id;
  readonly modele: Modele;
  readonly occurrence: Id;
  /** Révision de la Planche fournie par l'hôte ; tout changement rend la carte précédente obsolète. */
  readonly revision: object | string | number;
  readonly lecture: boolean;
  /** L’hôte a identifié un objet Escalier V2 (lecture seulement). Ne confère aucun droit d’écriture. */
  readonly objetV2Identifie?: boolean;
}

type NonEvalue = { readonly ok: false; readonly motif: string };
/** Plan F10 d'un objet natif version 2 : traits, foulée et repères de la même révision relue. */
export type PlanF10Escalier = { readonly genre: "plan-f10" } & (NonEvalue | {
  readonly ok: true;
  readonly signature: string;
  readonly plan: PlanProjete;
  readonly foulee: FouleeEscalier | NonEvalue;
  /** Milieux des seuils de départ et d'arrivée. */
  readonly reperes: { readonly departM: Vec3; readonly arriveesM: readonly Vec3[] } | null;
  /** Plans de coupe du dessin, à choisir explicitement. */
  readonly coupes: readonly { readonly id: Id; readonly nom: string }[];
  /** Forme dont la coupe n'est pas qualifiée : motif affiché, aucun choix proposé. */
  readonly coupeNonEvaluee?: string;
});
export type CoupeF10Escalier = ReturnType<typeof coupeEscalierF10>;
export interface ObstacleEscalier { readonly id: Id; readonly nom: string; readonly aplomb: boolean }
export type PointFoulee = FouleeEscalier["marches"][number];
export interface DiagnosticObstacleEscalier {
  readonly obstacle: Id;
  readonly nom: string;
  readonly rapport: "collision" | "contact" | "separes" | "non-evaluee";
  readonly motif?: string;
  /** Mesure locale à la marche choisie ; `null` quand aucune marche n'est choisie. */
  readonly echappee: NonEvalue | { readonly ok: true; readonly hauteurM: number; readonly marche: PointFoulee } | null;
}

/** Faces montrées dans la vue pour une ligne du contrôle : l'objet et les marches concernées. */
export type FacesMontrees = readonly { readonly exterieur: readonly Vec3[]; readonly trous: readonly (readonly Vec3[])[] }[];
export interface LigneVolee extends ObjetSurVolee { readonly nom: string }
/** Contrôle de toute la volée : lignes triées (traversées, contacts, non évalués, puis hauteurs croissantes). */
export type ControleVolee = NonEvalue | {
  readonly ok: true;
  readonly lignes: readonly LigneVolee[];
  /** Volées de cet escalier entre elles ; `hauteurM` null quand aucune ne passe au-dessus d'une autre. */
  readonly entreVolees: ObjetSurVolee;
  readonly minimum: ObjetSurVolee | null;
  /** Ce qui a été contrôlé : variante active (null : base seule), objets masqués à l'aplomb laissés de côté. */
  readonly portee: { readonly variante: string | null; readonly masques: number };
  readonly facesDe: (ligne: ObjetSurVolee) => FacesMontrees;
};

type Donnees = Readonly<Record<string, unknown>>;
type Fichier = { readonly nom: string; readonly contenu: string };
type ExportNatif = { readonly ok: true; readonly export: { readonly nomFichier: string; readonly contenu: string }; readonly preuve: { readonly classe: "IfcStair"; readonly globalId: string; readonly triangles: number } } | { readonly ok: false };
type ExportJson = { readonly ok: true; readonly contenu: string; readonly nom?: "escalier-etude-v1.json" } | { readonly ok: false };
type Tremie =
  | { readonly etat: "a-confirmer"; readonly dalle: Id; readonly escalier: Id; readonly contour: readonly Vec3[] }
  | { readonly etat: "deja-percee"; readonly dalle: Id }
  | { readonly etat: "indisponible"; readonly raison: string; readonly motif?: string };
type ProjetTremie = Extract<Tremie, { etat: "a-confirmer" }>;
type FormatExport = "json" | "ifc";

export interface CapacitesBimEscalier {
  /** Utilise uniquement la vue déjà montée (sélection/cadrage) ; rien ne remplace le renderer natif. */
  readonly cadrerDansVueNative?: (id: Id) => boolean;
  readonly lirePlansCoupes?: (c: CibleBimEscalier) => PlansCoupesEscalierBim | ProjectionEtudeEscalier | PlanF10Escalier | null;
  /** Coupe calculée sur un plan F10 du dessin, désigné par l'utilisateur. */
  readonly couperSurPlan?: (c: CibleBimEscalier, planId: Id) => CoupeF10Escalier;
  /** Diagnostic d'obstacle en lecture seule : liste, points de foulée, contrôle d'un seul objet désigné. */
  readonly listerObstacles?: (c: CibleBimEscalier) => readonly ObstacleEscalier[];
  readonly listerPointsFoulee?: (c: CibleBimEscalier) => readonly PointFoulee[];
  readonly controlerObstacle?: (c: CibleBimEscalier, obstacle: Id, rang: number | null) => DiagnosticObstacleEscalier;
  /** Toute la volée contre tous les objets à l'aplomb ; `null` si `valable` cesse de l'être pendant le calcul. */
  readonly controlerVolee?: (c: CibleBimEscalier, valable: () => boolean) => Promise<ControleVolee | null>;
  /** Mise en évidence dans la vue, sans changer la sélection ; `null` l'efface. */
  readonly montrerDansVue?: (faces: FacesMontrees | null) => void;
  readonly quantifier?: (c: CibleBimEscalier) => Donnees | null;
  readonly controler?: (c: CibleBimEscalier) => Donnees | null;
  readonly proposerTremie?: (c: CibleBimEscalier) => Tremie;
  /** Ces deux capacités, si absentes, laissent la trémie à l’état de proposition. */
  readonly demanderConfirmationPercement?: (proposition: ProjetTremie) => Promise<boolean>;
  /** `plans` : moteur plan de la carte, requis par la préparation transactionnelle des formes radiales. */
  readonly percerTremieNativement?: (c: CibleBimEscalier, p: ProjetTremie, plans?: PlansTremie) => boolean;
  /** Doit appeler le validateur/émetteur JSON v2 ; pas de fichier arbitraire fourni par une extension. */
  readonly exporterJsonV2?: (c: CibleBimEscalier) => ExportJson;
  /** Relit le résultat avec le validateur JSON v2 du modèle. */
  readonly relireJsonV2?: (contenu: string) => boolean;
  /** Seulement l'adaptateur natif relu et prouvé IfcStair ; aucune conversion d'une géométrie générique. */
  readonly exporterIfcNatifProuve?: (c: CibleBimEscalier) => ExportNatif;
  /** Le service de fichiers hôte présente le contenu/nom et reçoit la confirmation avant l'enregistrement. */
  readonly enregistrerFichierConfirme?: (fichier: Fichier) => Promise<boolean>;
  /** Dialogue de réédition natif existant (même action que « Modifier » du panneau) ; vrai si l’objet a été réédité. */
  readonly modifierFormeNative?: (c: CibleBimEscalier) => Promise<boolean>;
}

type Refus = { readonly etat: "refusee"; readonly raison: "perimee" | "indisponible" | "lecture-seule" | "non-confirmee" | "echec" };
type Reponse =
  | Refus
  | { readonly etat: "effectuee" }
  | { readonly etat: "plans-coupes"; readonly donnees: PlansCoupesEscalierBim | ProjectionEtudeEscalier | PlanF10Escalier; readonly coupe?: CoupeF10Escalier }
  | { readonly etat: "quantitatifs"; readonly donnees: Donnees }
  | { readonly etat: "controles"; readonly donnees: Donnees; readonly obstacles?: readonly ObstacleEscalier[];
      readonly points?: readonly PointFoulee[]; readonly diagnostic?: DiagnosticObstacleEscalier; readonly volee?: ControleVolee }
  | { readonly etat: "tremie"; readonly proposition: Tremie; readonly confirmable: boolean }
  | { readonly etat: "choix-export"; readonly formats: readonly FormatExport[] };
const refus = (raison: Refus["raison"]): Refus => ({ etat: "refusee", raison });

function escalierNatifIntact(c: CibleBimEscalier): boolean {
  const natif = lireEscalierNatifParOccurrence(c.modele, c.occurrence);
  return natif?.genre === "droit" && natif.geometrie === "intacte";
}

export function preparerActionsBimEscalier(cible: CibleBimEscalier, lireCible: () => CibleBimEscalier | null, services: CapacitesBimEscalier) {
  const occ = cible.modele.racine.occurrences[cible.occurrence];
  const natif = escalierNatifIntact(cible);
  if (!occ || occ.masquee || (!cible.objetV2Identifie && !natif)) return null;
  const formats: FormatExport[] = [];
  if (services.enregistrerFichierConfirme) {
    if (services.exporterJsonV2 && services.relireJsonV2) formats.push("json");
    if (natif && services.exporterIfcNatifProuve && rubriqueBim(cible.modele, cible.occurrence)?.origine === "escalier") formats.push("ifc");
  }
  const lu = lireEscalierNatifParOccurrence(cible.modele, cible.occurrence);
  const formeNative = lu?.genre === "v2-etude" && lu.objet.version === 2 && lu.geometrie === "intacte";
  const diagrammeNatif = natif ? projeterEscalierBimNatif(cible.modele, cible.occurrence) : null;
  const formeRadiale = formeNative && lu.objet.version === 2 && (lu.objet.parametres.type === "courbe" || lu.objet.parametres.type === "helicoidal");
  const motifModifier = cible.lecture ? libelles.motifs.lecture : services.modifierFormeNative ? undefined : libelles.motifs.reedition;
  const motifs: Record<(typeof IDS)[number], string | undefined> = {
    "modele-3d": services.cadrerDansVueNative ? undefined : libelles.motifs.vue,
    "plans-coupes": diagrammeNatif || services.lirePlansCoupes ? undefined : libelles.motifs.mesures,
    quantitatifs: services.quantifier ? undefined : libelles.motifs.mesures,
    tremies: (natif || formeNative) && services.proposerTremie ? undefined : libelles.motifs.tremie,
    "ifc-json": formats.length ? undefined : libelles.motifs.export,
    controles: services.controler ? undefined : libelles.motifs.controle,
  };
  const carte: CarteBimEscalier = {
    titre: libelles.titre, description: libelles.description,
    commandes: IDS.map((id, index): CarteBimEscalier["commandes"][number] => {
      const motif = motifs[id];
      const libelle = libelles.commandes[index]!;
      if (motif !== undefined) return { id, libelle, motif };
      return { id, libelle, ...(id === "ifc-json" ? { formats: formats.map((f) => f.toUpperCase()).join(", ") } : {}), action: actionDe(id) };
    }).concat(formeRadiale ? [motifModifier === undefined
      ? { id: MODIFIER_FORME, libelle: libelles.modifierForme, action: MODIFIER_FORME }
      : { id: MODIFIER_FORME, libelle: libelles.modifierForme, motif: motifModifier }] : []),
  };
  const actuel = () => {
    const c = lireCible();
    return c && c.planche === cible.planche && c.occurrence === cible.occurrence && c.modele === cible.modele && c.revision === cible.revision ? c : null;
  };
  let aConfirmer: ProjetTremie | null = null;
  let formatsChoisis = false;
  // Derniers documents et contrôles affichés : ils ne valent que pour la cible et la révision vérifiées par `actuel`.
  let planLu: PlanF10Escalier | null = null;
  let controlesLus: Extract<Reponse, { etat: "controles" }> | null = null;
  return {
    carte,
    executer(action: string): Reponse {
      const c = actuel();
      if (!c) return refus("perimee");
      const id = IDS.find((i) => actionDe(i) === action);
      // La réédition est asynchrone : `modifierForme` seulement.
      if (!id || motifs[id] !== undefined) return refus("indisponible");
      aConfirmer = null;
      formatsChoisis = false;
      switch (id) {
        case "modele-3d":
          return services.cadrerDansVueNative?.(c.occurrence) ? { etat: "effectuee" } : refus("echec");
        case "plans-coupes": {
          const p = diagrammeNatif ?? services.lirePlansCoupes?.(c);
          planLu = p && "genre" in p && p.genre === "plan-f10" ? p : null;
          return p ? { etat: "plans-coupes", donnees: p } : refus("indisponible");
        }
        case "quantitatifs": {
          const p = services.quantifier?.(c);
          return p ? { etat: id, donnees: p } : refus("indisponible");
        }
        case "controles": {
          const p = services.controler?.(c);
          if (!p) return refus("indisponible");
          controlesLus = { etat: id, donnees: p, ...(services.controlerObstacle && services.listerObstacles
            ? { obstacles: services.listerObstacles(c), points: services.listerPointsFoulee?.(c) ?? [] } : {}) };
          return controlesLus;
        }
        case "tremies": {
          const p = services.proposerTremie?.(c);
          if (!p) return refus("indisponible");
          if (!c.lecture && p.etat === "a-confirmer" && services.demanderConfirmationPercement && services.percerTremieNativement) aConfirmer = p;
          return { etat: "tremie", proposition: p, confirmable: aConfirmer !== null };
        }
        case "ifc-json":
          formatsChoisis = true;
          return { etat: "choix-export", formats: [...formats] };
      }
    },
    /** Coupe sur le plan choisi, pour le plan déjà affiché : même objet, même signature, même révision. */
    couper(planId: Id): Reponse {
      const c = actuel();
      if (!c) return refus("perimee");
      if (!planLu?.ok || planLu.coupeNonEvaluee || !services.couperSurPlan || !planLu.coupes.some((p) => p.id === planId)) return refus("indisponible");
      const coupe = services.couperSurPlan(c, planId);
      if (coupe.ok && coupe.signature !== planLu.signature) return refus("perimee");
      return { etat: "plans-coupes", donnees: planLu, coupe };
    },
    /** Contrôle du seul objet désigné ; échappée locale si une marche de la foulée est choisie. */
    controlerObstacle(obstacle: Id, rang: number | null): Reponse {
      const c = actuel();
      if (!c) return refus("perimee");
      if (!controlesLus || !services.controlerObstacle || !controlesLus.obstacles?.some((o) => o.id === obstacle)
        || (rang !== null && !controlesLus.points?.some((p) => p.rang === rang))) return refus("indisponible");
      return controlesLus = { ...controlesLus, diagnostic: services.controlerObstacle(c, obstacle, rang) };
    },
    async controlerVolee(): Promise<Reponse> {
      const c = actuel();
      if (!c) return refus("perimee");
      if (!controlesLus || !services.controlerVolee) return refus("indisponible");
      const volee = await services.controlerVolee(c, () => actuel() !== null);
      if (!volee || !actuel() || !controlesLus) return refus("perimee");
      return controlesLus = { ...controlesLus, volee };
    },
    async modifierForme(): Promise<Reponse> {
      const c = actuel();
      if (!c) return refus("perimee");
      if (c.lecture) return refus("lecture-seule");
      if (!formeRadiale || !services.modifierFormeNative) return refus("indisponible");
      aConfirmer = null;
      formatsChoisis = false;
      return await services.modifierFormeNative(c) ? { etat: "effectuee" } : refus("non-confirmee");
    },
    async confirmerTremie(): Promise<Reponse> {
      const p = aConfirmer;
      aConfirmer = null; // Pas de double percement après double clic ou refus du dialogue.
      const avant = actuel();
      if (!avant) return refus("perimee");
      if (avant.lecture) return refus("lecture-seule");
      if (!p || !services.demanderConfirmationPercement || !services.percerTremieNativement) return refus("indisponible");
      if (!await services.demanderConfirmationPercement(p)) return refus("non-confirmee");
      const c = actuel();
      if (!c) return refus("perimee");
      if (c.lecture) return refus("lecture-seule");
      return services.percerTremieNativement(c, p) ? { etat: "effectuee" } : refus("echec");
    },
    async exporter(format: FormatExport): Promise<Reponse> {
      const c = actuel();
      if (!c) return refus("perimee");
      if (!formatsChoisis || !formats.includes(format) || !services.enregistrerFichierConfirme) return refus("indisponible");
      formatsChoisis = false;
      let fichier: Fichier;
      if (format === "json") {
        const j = services.exporterJsonV2?.(c);
        if (!j?.ok) return refus("echec");
        if (!services.relireJsonV2?.(j.contenu)) return refus("echec");
        fichier = { nom: j.nom ?? "escalier-v2.json", contenu: j.contenu };
      } else {
        const i = services.exporterIfcNatifProuve?.(c);
        const bim = rubriqueBim(c.modele, c.occurrence);
        if (!i?.ok || i.preuve.classe !== "IfcStair" || i.preuve.globalId !== bim?.globalId || !(i.preuve.triangles > 0) ||
          !i.export.nomFichier.endsWith(".ifc") || !i.export.contenu.startsWith("ISO-10303-21;")) return refus("echec");
        try {
          const l = lireIfcStructure(i.export.contenu);
          const s = l.objets[0];
          if (l.objets.length !== 1 || l.sansForme.length !== 0 || !s || s.classe !== "IfcStair" || s.globalId !== i.preuve.globalId ||
            s.triangles.length / 3 !== i.preuve.triangles) return refus("echec");
        } catch { return refus("echec"); }
        fichier = { nom: i.export.nomFichier, contenu: i.export.contenu };
      }
      return await services.enregistrerFichierConfirme(fichier) ? { etat: "effectuee" } : refus("non-confirmee");
    },
  };
}
