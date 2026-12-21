import {
  lireDroits, lireEnveloppeSite, pointGeographique, reconstituerReferenceSite, verifierEmpreinteReference, verifierUsage,
  type EmpriseVue, type EnveloppeSiteGeoData, type ReferenceSiteGeoData,
} from "@parcours/geodata-model";
import { controlerReferences, PLAFOND_POINTS_TERRAIN_SITE } from "@parcours/sandbox-planche-model";
import { constituerContratK1, type PorteeK1, type RepereDeclareK1, type TerrainK1 } from "./contrat-geodata-k1";
import { preparerTerrainSceneA10, type QualificationTerrainA10, type TerrainSceneA10 } from "./terrain-scene-a10";
import { HoteTuilageK1, type DemandeTuilageK1, type OptionsTuilageK1 } from "./tuilage-k1";
import type { RecuTerrainNumeriqueK1 } from "./tuilage-k1-traitements";

const RACINE_API = "/geodata/api";
// Bornes du POST grille-attestee. Le plafond C3 s'applique à la grille assemblée.
const POINTS_PAR_DEMANDE = 10_000;
const OCTETS_PAR_DEMANDE = 256 * 1024;
const octets = new TextEncoder();
const SHA256 = /^[0-9a-f]{64}$/;

type Produit = TerrainK1["produit"];
type CheminK1 = `/sites/${string}/enveloppe` | `/terrain/jeux?${string}` | "/terrain/grille-attestee";
type PointWgs84 = readonly [lon: number, lat: number];
type RangsWgs84 = readonly (readonly PointWgs84[])[];
type Echantillon = RecuTerrainNumeriqueK1["profils"][number][number];

export type MotifLacuneTerrainK1 = "hors-emprise-declaree" | "sans-donnee-sur-derive";

export interface CandidatTerrainK1 {
  readonly versionId: string;
  readonly empreinteVersion: string;
  readonly produit: Produit;
  readonly systemeVertical: string;
  readonly titre: string | null;
}

export interface DemandeLectureTerrainK1 {
  /** Identité de la demande courante, fournie par la vue avec sa révision et ses choix. */
  readonly revision: string;
  /** La référence est le JSON copié depuis GeoData, ou son objet déjà décodé. */
  readonly site: { readonly id: string; readonly revision: number; readonly reference: unknown };
  readonly repere: RepereDeclareK1;
  readonly grille: { readonly origine: PointWgs84; readonly rangs: RangsWgs84 };
  readonly candidat: CandidatTerrainK1;
  readonly tuilage: DemandeTuilageK1["demande"];
}

type MotifLecture = "annulee" | "revision-perimee" | "site-modifie" | "enveloppe-invalide" | "origine-non-concordante"
  | "reference-invalide" | "reference-substituee"
  | "grille-invalide" | "plafond-points" | "demande-trop-grande" | "catalogue-invalide" | "lecture-indisponible"
  | "reponse-serveur" | "recu-incompatible" | "datum-different"
  | Extract<ReturnType<typeof constituerContratK1>, { etat: "non-evalue" }>["motif"];

type EchecLecture = {
  readonly ok: false;
  readonly motif: MotifLecture;
  readonly serveur?: { readonly statut: number; readonly code: string | null };
};

export type ResultatLectureTerrainK1 = {
  readonly ok: true;
  readonly scene: TerrainSceneA10;
  /** Même rang et colonne que la grille demandée. Un point doté d'une altitude n'a pas de motif de lacune. */
  readonly motifsParPoint: readonly (readonly (MotifLacuneTerrainK1 | null)[])[];
} | EchecLecture;
export type ResultatCatalogueTerrainK1 = { readonly ok: true; readonly candidats: readonly CandidatTerrainK1[] } | EchecLecture;

class RefusLecture extends Error {
  constructor(readonly echec: EchecLecture) {
    super(echec.motif);
  }
}

function refuser(motif: MotifLecture): never {
  throw new RefusLecture({ ok: false, motif });
}

const objet = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const texte = (v: unknown): v is string => typeof v === "string" && v.trim() !== "";
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const produitTerrain = (v: unknown): v is Produit => v === "MNT" || v === "MNS";

function referenceVerticale(v: unknown) {
  if (!objet(v) || v["statut"] !== "declaree" || !texte(v["libelle"])
    || (v["code"] !== null && !texte(v["code"]))) return null;
  return { statut: "declaree", code: v["code"], libelle: v["libelle"] } as const;
}

const droitDeLecture = (v: unknown) => {
  const droits = lireDroits(v);
  return verifierUsage(droits, "consultation").ok && verifierUsage(droits, "calcul").ok;
};

async function appeler(chemin: CheminK1, signal?: AbortSignal, corps?: string): Promise<unknown> {
  const r = await fetch(RACINE_API + chemin, {
    credentials: "include", ...(signal ? { signal } : {}),
    ...(corps === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json" }, body: corps }),
  });
  if (r.ok) return await r.json();
  const v: unknown = await r.json().catch(() => null);
  const code = objet(v) ? v["motif"] ?? v["error"] : null;
  throw new RefusLecture({ ok: false, motif: "reponse-serveur", serveur: {
    statut: r.status, code: typeof code === "string" && /^[a-z0-9_-]+$/.test(code) ? code : null,
  } });
}

function lireCandidat(jeu: unknown, produit: Produit): CandidatTerrainK1 | null {
  if (!objet(jeu) || !texte(jeu["versionId"]) || jeu["produit"] !== produit || !droitDeLecture(jeu["droits"])) return null;
  const derive = jeu["candidatLectureAttestee"];
  const datum = referenceVerticale(jeu["referenceVerticale"]);
  if (!datum || !objet(derive) || derive["etat"] !== "eligible"
    || typeof derive["empreinte"] !== "string" || !SHA256.test(derive["empreinte"])) return null;
  return {
    versionId: jeu["versionId"], empreinteVersion: derive["empreinte"], produit,
    systemeVertical: datum.code ?? datum.libelle, titre: texte(jeu["titre"]) ? jeu["titre"] : null,
  };
}

/** Le catalogue propose des versions. Le reçu de grille reste la preuve de leur lecture. */
export async function listerCandidatsTerrainK1(
  emprise: EmpriseVue, produit: Produit, signal?: AbortSignal,
): Promise<ResultatCatalogueTerrainK1> {
  const [ouest, sud, est, nord] = emprise;
  if (!pointGeographique(ouest, sud) || !pointGeographique(est, nord) || ouest > est || sud > nord || !produitTerrain(produit))
    return { ok: false, motif: "grille-invalide" };
  const q = new URLSearchParams({ ouest: String(ouest), sud: String(sud), est: String(est), nord: String(nord), produit });
  try {
    const v = await appeler(`/terrain/jeux?${q}`, signal);
    if (signal?.aborted) return { ok: false, motif: "annulee" };
    if (!objet(v) || !Array.isArray(v["jeux"])) return { ok: false, motif: "catalogue-invalide" };
    const candidats = v["jeux"].flatMap(j => {
      const candidat = lireCandidat(j, produit);
      return candidat ? [candidat] : [];
    });
    return { ok: true, candidats };
  } catch (e) {
    if (signal?.aborted) return { ok: false, motif: "annulee" };
    return e instanceof RefusLecture ? e.echec : { ok: false, motif: "lecture-indisponible" };
  }
}

function lireReferenceCopiee(brute: unknown): ReferenceSiteGeoData {
  const copie = typeof brute === "string" ? brute : JSON.stringify(brute);
  if (copie === undefined) return refuser("reference-invalide");
  if (octets.encode(copie).length > OCTETS_PAR_DEMANDE) return refuser("demande-trop-grande");
  try {
    const verifiee = verifierEmpreinteReference(JSON.parse(copie));
    if (verifiee.ok) return verifiee.reference;
  } catch {
    return refuser("reference-invalide");
  }
  return refuser("reference-invalide");
}

function lireSite(v: unknown, revision: number): { enveloppe: EnveloppeSiteGeoData; portee: PorteeK1 } {
  if (!objet(v) || v["etat"] !== "evalue" || v["revision"] !== revision || !objet(v["portee"]))
    return refuser("enveloppe-invalide");
  const { empreinteSite, versionsAutorisees } = v["portee"];
  const site = lireEnveloppeSite(v["enveloppe"]);
  if (!site.ok || site.enveloppe.empreinte !== empreinteSite || !Array.isArray(versionsAutorisees))
    return refuser("enveloppe-invalide");
  const versions = versionsAutorisees.map((version: unknown) => {
    if (!objet(version) || !texte(version["versionId"]) || !texte(version["empreinteVersion"]))
      return refuser("enveloppe-invalide");
    return { versionId: version["versionId"], empreinteVersion: version["empreinteVersion"] };
  });
  if (site.enveloppe.sources.some(s => !versions.some(v => v.versionId === s.versionId && v.empreinteVersion === s.empreinteVersion)))
    return refuser("version-inaccessible");
  return { enveloppe: site.enveloppe, portee: { empreinteSite: site.enveloppe.empreinte, versionsAutorisees: versions } };
}

function controlerGrille(rangs: RangsWgs84): void {
  const largeur = rangs[0]?.length ?? 0;
  if (rangs.length < 2 || largeur < 2) refuser("grille-invalide");
  if (rangs.length * largeur > PLAFOND_POINTS_TERRAIN_SITE) refuser("plafond-points");
  for (const rang of rangs) {
    if (rang.length !== largeur || !rang.every(([lon, lat]) => pointGeographique(lon, lat))) refuser("grille-invalide");
  }
}

interface LotGrille {
  readonly premiereLigne: number;
  readonly rangs: RangsWgs84;
  readonly corps: string;
}

function decouperGrille(candidat: CandidatTerrainK1, rangs: RangsWgs84): LotGrille[] {
  const { versionId, empreinteVersion, produit } = candidat;
  const lots: LotGrille[] = [];
  function repartir(groupe: RangsWgs84, premiereLigne: number) {
    const largeur = groupe[0]!.length;
    if (largeur * groupe.length <= POINTS_PAR_DEMANDE) {
      const corps = JSON.stringify({ versionId, empreinte: empreinteVersion, produit, rangs: groupe });
      if (octets.encode(corps).length <= OCTETS_PAR_DEMANDE) {
        lots.push({ premiereLigne, rangs: groupe, corps });
        return;
      }
    }
    if (groupe.length > 1) {
      const milieu = Math.floor(groupe.length / 2);
      repartir(groupe.slice(0, milieu), premiereLigne);
      repartir(groupe.slice(milieu), premiereLigne + milieu);
      return;
    }
    if (largeur <= 1) refuser("demande-trop-grande");
    const milieu = Math.floor(largeur / 2);
    repartir([groupe[0]!.slice(0, milieu)], premiereLigne);
    repartir([groupe[0]!.slice(milieu)], premiereLigne);
  }
  repartir(rangs, 0);
  return lots;
}

function lireLot(valeur: unknown, lot: LotGrille, candidat: CandidatTerrainK1, datumDeclare: string) {
  if (!objet(valeur) || !objet(valeur["recu"]) || !objet(valeur["source"]) || !Array.isArray(valeur["rangs"]))
    return refuser("recu-incompatible");
  const recu = valeur["recu"];
  const source = valeur["source"];
  const rangsRecus: readonly unknown[] = valeur["rangs"];
  const datum = referenceVerticale(recu["referenceVerticale"]);
  const confirmation = referenceVerticale(source["referenceVerticale"]);
  const { versionId, empreinteVersion, produit, systemeVertical } = candidat;
  if (recu["versionId"] !== versionId || recu["empreinte"] !== empreinteVersion || recu["produit"] !== produit
    || source["versionId"] !== versionId || source["produit"] !== produit || !droitDeLecture(recu["droits"]))
    return refuser("recu-incompatible");
  if (!datum || !confirmation || (datum.code ?? datum.libelle) !== systemeVertical
    || (confirmation.code ?? confirmation.libelle) !== systemeVertical
    || controlerReferences([{ versionId, referenceVerticale: datum }], datumDeclare)) return refuser("datum-different");
  if (rangsRecus.length !== lot.rangs.length) return refuser("recu-incompatible");
  const rangs = lot.rangs.map((attendu, y) => {
    const recu = rangsRecus[y];
    if (!Array.isArray(recu) || recu.length !== attendu.length) return refuser("recu-incompatible");
    const motifs: (MotifLacuneTerrainK1 | null)[] = [];
    const echantillons = attendu.map(([lon, lat], x): Echantillon => {
      const point: unknown = recu[x];
      if (!objet(point) || point["lon"] !== lon || point["lat"] !== lat) return refuser("recu-incompatible");
      const { altitude, motif } = point;
      if (motif !== null && motif !== "hors-emprise-declaree" && motif !== "sans-donnee-sur-derive") return refuser("recu-incompatible");
      if (altitude !== null && !fini(altitude)) return refuser("recu-incompatible");
      if ((altitude === null) !== (motif !== null)) return refuser("recu-incompatible");
      motifs.push(motif);
      return { lon, lat, altitude };
    });
    return { echantillons, motifs };
  });
  return { rangs, source };
}

/** Orchestration de vue. Les choix et le reçu ne vivent que le temps de la demande courante. */
export class LectureTerrainK1 {
  private readonly hote: HoteTuilageK1;
  private enCours: AbortController | null = null;
  private recuCourant: RecuTerrainNumeriqueK1 | null = null;

  constructor(private readonly options: Omit<OptionsTuilageK1, "lireRecu">) {
    this.hote = new HoteTuilageK1({
      ...options, lireRecu: brut => brut === this.recuCourant ? this.recuCourant : null,
    });
  }

  async charger(demande: DemandeLectureTerrainK1, signal?: AbortSignal): Promise<ResultatLectureTerrainK1> {
    const { site, repere, candidat, grille, revision } = demande;
    if (signal?.aborted) return { ok: false, motif: "annulee" };
    if (this.options.revisionCourante() !== revision) return { ok: false, motif: "revision-perimee" };
    this.enCours?.abort();
    const enCours = new AbortController();
    this.enCours = enCours;
    const annuler = () => enCours.abort();
    if (signal?.aborted) annuler();
    signal?.addEventListener("abort", annuler, { once: true });
    const controlerRevision = () => {
      if (enCours.signal.aborted) refuser("annulee");
      if (this.options.revisionCourante() !== revision) refuser("revision-perimee");
    };
    try {
      controlerRevision();
      if (repere.nord === null) return refuser("nord-non-declare");
      if (repere.zero === null) return refuser("zero-vertical-non-declare");
      if (!texte(repere.systemeVertical)) return refuser("datum-non-declare");
      if (!fini(repere.zero) || !fini(repere.nord) || repere.nord < 0 || repere.nord >= 360) return refuser("repere-invalide");
      if (!texte(site.id) || !Number.isSafeInteger(site.revision) || site.revision < 1) return refuser("enveloppe-invalide");
      if (!texte(candidat.versionId) || !SHA256.test(candidat.empreinteVersion) || !produitTerrain(candidat.produit))
        return refuser("recu-incompatible");
      controlerGrille(grille.rangs);
      const lots = decouperGrille(candidat, grille.rangs);
      const reference = lireReferenceCopiee(site.reference);
      const corpsSite = JSON.stringify({ revision: site.revision, reference });
      if (octets.encode(corpsSite).length > OCTETS_PAR_DEMANDE) return refuser("demande-trop-grande");
      const cheminSite = `/sites/${encodeURIComponent(site.id)}/enveloppe` as const;
      const lireEnveloppe = async () => lireSite(await appeler(cheminSite, enCours.signal, corpsSite), site.revision);
      const initiale = await lireEnveloppe();
      controlerRevision();
      const point = initiale.enveloppe.reference.entree.point;
      if (!point || point.lon !== grille.origine[0] || point.lat !== grille.origine[1]) return refuser("origine-non-concordante");
      const relue = initiale.enveloppe.reference;
      const provenances = new Map(relue.lectures.map(l => [l.versionId, l.provenance]));
      if (reconstituerReferenceSite(reference, provenances, [])?.empreinte !== relue.empreinte)
        return refuser("reference-substituee");

      const profils: Echantillon[][] = grille.rangs.map(() => []);
      const motifsParPoint: (MotifLacuneTerrainK1 | null)[][] = grille.rangs.map(() => []);
      let source: Record<string, unknown> | null = null;
      for (const lot of lots) {
        const valeur = await appeler("/terrain/grille-attestee", enCours.signal, lot.corps);
        controlerRevision();
        const lu = lireLot(valeur, lot, candidat, repere.systemeVertical);
        lu.rangs.forEach(({ echantillons, motifs }, i) => {
          const ligne = lot.premiereLigne + i;
          profils[ligne]!.push(...echantillons);
          motifsParPoint[ligne]!.push(...motifs);
        });
        source = lu.source;
      }

      const courante = await lireEnveloppe();
      controlerRevision();
      if (courante.enveloppe.empreinte !== initiale.enveloppe.empreinte) return refuser("site-modifie");
      const version = {
        versionId: candidat.versionId, empreinteVersion: candidat.empreinteVersion,
        produit: candidat.produit, systemeVertical: candidat.systemeVertical,
      };
      const portee = { ...courante.portee, versionsAutorisees: [...courante.portee.versionsAutorisees, version] };
      const terrain: TerrainK1 = { ...version, profils: profils.map(r => r.map(({ lon, lat, altitude }) => ({ lon, lat, couverte: altitude !== null }))) };
      const production = constituerContratK1(courante.enveloppe, portee, { ...repere, systemeVertical: version.systemeVertical }, terrain);
      if (production.etat === "non-evalue") return refuser(production.motif);

      const recu = { ...version, empreinteSite: courante.enveloppe.empreinte, profils };
      this.recuCourant = recu;
      const precision = source?.["precisionDeclaree"];
      const pas = source?.["pas"];
      const qualification: QualificationTerrainA10 = {
        ...version, empreinteSite: recu.empreinteSite,
        source: texte(source?.["titre"]) ? source["titre"] : null, couverture: null,
        pasNatifMetres: objet(pas) && fini(pas["metres"]) ? pas["metres"] : null,
        precisionMetres: objet(precision) && fini(precision["verticaleM"]) ? precision["verticaleM"] : null,
        attribution: texte(source?.["attribution"]) ? source["attribution"] : null,
      };
      const scene = await preparerTerrainSceneA10(this.hote, {
        revision, contrat: production.valeur, portee, recu, demande: demande.tuilage,
      }, { domaineQualifie: null }, qualification, enCours.signal);
      controlerRevision();
      return { ok: true, scene, motifsParPoint };
    } catch (e) {
      if (enCours.signal.aborted) return { ok: false, motif: "annulee" };
      if (this.options.revisionCourante() !== revision) return { ok: false, motif: "revision-perimee" };
      return e instanceof RefusLecture ? e.echec : { ok: false, motif: "lecture-indisponible" };
    } finally {
      signal?.removeEventListener("abort", annuler);
      if (this.enCours === enCours) {
        this.enCours = null;
        this.recuCourant = null;
      }
    }
  }

  arreter(): void {
    this.enCours?.abort();
    this.recuCourant = null;
    this.hote.arreter();
  }
}
