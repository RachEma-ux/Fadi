import {
  choixDeVariante, coucheDeClause, coucheDuCritere, mesureDeVariante, methodeRatioVariante, nomMethodeRatio, revisionDeMesure,
  type IntentionComparaison, type MesureRatioVariante, type PreuveContrainteComparaison, type PreuveCritereComparaison, type PreuvesComparaison,
  type ResultatEtude, type RevisionEtude,
} from "@parcours/domain-model";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { createHash } from "node:crypto";
import { coucheConsultable } from "../routes/geodata/consultation.js";
import { calculerRatioVariante } from "../routes/geodata/ratio-variante.js";
import { requete, type Executeur } from "./geodata/acces.js";
import { comparateurAdmis, lirePartCertaine, partAccordee } from "./geodata/contrainte-variante.js";
import { definitionRatioSpatial, toleranceAire } from "./geodata/ratio-spatial.js";
import { revisionDeZone } from "./studio05-contours.js";
import { lecturesVariante, SQL_CONTOUR_CONSERVE } from "./studio05-variante-conservee.js";
import { estClause, prouverClause } from "./studio05-clauses.js";
import type { AutoriteComparaisonStudio05, ContexteComparaisonStudio05 } from "./studio05-comparaison.js";

/**
 * Comparer, étape 3 : preuves de comparaison tirées des mesures enregistrées sur chaque variante (0130). Rien n'est
 * mesuré pour la première fois ici : un critère sans mesure enregistrée reste « résultat introuvable ». Chaque mesure
 * est recalculée avant d'être scellée, et sa source doit renseigner toute la zone d'étude.
 */
type MotifCritere = Extract<PreuveCritereComparaison, { etat: "non_evaluee" }>["motif"];
type Zone = { id: string; revision: number };

/**
 * Méthodes admises à départager des variantes ou à contrôler une contrainte dure. Chaque ajout suit une décision écrite,
 * après relecture et essais.
 * Une méthode absente rend ses critères « non évalués » avec le motif « méthode indisponible ».
 */
export const METHODES_ADMISES: ReadonlySet<string> = new Set([
  // Décisions du coordinateur du projet, 22.12.2026 : docs/workstreams/studio05/ASP-L12/ADMISSION.md.
  "emprise-couche-sur-variante/1",
  "seuil-emprise-couche-sur-variante/1",
  // Décision du 25.12.2026, même document.
  "emprise-couche-sur-variante/2",
  "seuil-emprise-couche-sur-variante/2",
]);

const memeRevision = (a: RevisionEtude, b: RevisionEtude) => a.id === b.id && a.revision === b.revision;
const enReference = ({ id, revision }: Zone): RevisionEtude => ({ id, revision: String(revision) });
const sha256 = (valeur: unknown) => createHash("sha256").update(JSON.stringify(valeur)).digest("hex");

/** Zone d'étude de la révision, commune aux variantes ; `null` sans contexte natif. */
export function zoneEtudeStudio05(configuration: ContexteComparaisonStudio05["configuration"]): Zone | null {
  const perimetres = "contexteSite" in configuration ? configuration.contexteSite?.perimetres ?? [] : [];
  const zone = perimetres.find(p => p.role === "zone-etude")?.geometrie;
  const revision = Number(zone?.revision);
  return zone && Number.isSafeInteger(revision) ? { id: zone.id, revision } : null;
}

async function espacePersonnel(ex: Executeur, utilisateur: string): Promise<string | null> {
  const [espace] = await requete<{ id: string }>(
    "SELECT id FROM geodata_espaces WHERE proprietaire_id = $1 AND type = 'personnel' AND etat = 'actif'", [utilisateur], ex);
  return espace?.id ?? null;
}

/** Le recalcul doit reproduire la mesure enregistrée, dans la tolérance de sa définition. */
function reproduit(refaite: MesureRatioVariante, enregistree: MesureRatioVariante): boolean {
  const tolerance = toleranceAire(enregistree.denominateurM2);
  return Math.abs(refaite.denominateurM2 - enregistree.denominateurM2) <= tolerance
    && Math.abs(refaite.numerateurM2 - enregistree.numerateurM2) <= tolerance
    && Math.abs(refaite.pourcentage - enregistree.pourcentage) <= 100 * tolerance / enregistree.denominateurM2;
}

const MOTIFS_CALCUL: Record<403 | 404 | 409 | 422, MotifCritere> = {
  403: "droit_indisponible", 404: "droit_indisponible", 409: "revision_incompatible", 422: "donnee_non_qualifiee",
};

type Mesure = Omit<Extract<PreuveCritereComparaison, { etat: "qualifiee" }>, "critereId" | "definition">;
interface LigneMesure { id: string; version_id: string; empreinte: string; resultat: ResultatEtude; emprise: string | null }

/** Mesure enregistrée au contour courant de la zone d'étude : un renommage ne la retire pas, le recalcul la confirme. */
async function lireMesure(
  ex: Executeur, utilisateur: string, etudeId: string, perimetre: Zone | null, variante: Zone, definition: RevisionEtude,
  admises: ReadonlySet<string>,
): Promise<Mesure | MotifCritere> {
  const cible = coucheDuCritere(definition);
  const revision = revisionDeMesure(definition);
  if (!cible || !revision) return "methode_indisponible";
  const { methode, mesure: lecture } = lecturesVariante(revision, etudeId);
  if (!admises.has(methode)) return "methode_indisponible";
  if (!perimetre) return "resultat_introuvable";
  const [ligne] = await requete<LigneMesure>(`
    SELECT r.id, r.version_id, r.empreinte, r.resultat, encode(sha256(ST_AsBinary(v.emprise_couverte, 'NDR')), 'hex') AS emprise
      FROM studio05_resultats r JOIN studio05_etudes e ON e.id = r.etude_id JOIN geodata_versions v ON v.id = r.version_id
      JOIN geodata_zones z ON z.id = r.zone_id
     WHERE r.etude_id = $1 AND e.utilisateur_id = $2 AND r.methode = $3 AND r.zone_id = $4
       AND z.revision = $5 AND r.zone_revision BETWEEN coalesce(z.revision_geometrie, z.revision) AND z.revision
       AND r.variante_id = $6 AND r.variante_revision = $7 AND r.couche_id = $8 AND r.empreinte = $9
     ORDER BY r.revision DESC, r.enregistre_le DESC, r.id LIMIT 1`,
  [etudeId, utilisateur, methode, perimetre.id, perimetre.revision, variante.id, variante.revision, cible.id, cible.empreinte], ex);
  if (!ligne) return "resultat_introuvable";

  const calcul = await calculerRatioVariante(ex, utilisateur, {
    perimetre, variante, couche: { id: cible.id, versionId: ligne.version_id, empreinte: ligne.empreinte },
  }, lecture);
  if (calcul.statut !== 200) return "zoneId" in calcul && calcul.zoneId ? "revision_incompatible" : MOTIFS_CALCUL[calcul.statut];
  const { mesure: refaite, couche } = calcul;
  if (refaite.etat !== "mesure") return refaite.motif === "denominateur" ? "denominateur_invalide" : "donnee_non_qualifiee";
  const enregistree = mesureDeVariante(ligne.resultat, revision);
  if (!enregistree || !reproduit(refaite, enregistree)) return "donnee_non_qualifiee";
  // Une lacune de la source ne se lit pas comme une absence : seule une zone d'étude entièrement renseignée départage.
  if (refaite.couverture !== 1 || enregistree.couverture !== 1 || ligne.emprise === null) return "couverture_insuffisante";

  const version = ligne.version_id;
  const sources = [{ id: version, revision: ligne.empreinte }];
  const periode = typeof couche["periode"] === "string" && couche["periode"].trim() ? couche["periode"] : "non-declaree";
  return {
    etat: "qualifiee", valeur: enregistree.pourcentage, unite: "%", precision: enregistree.precision,
    preuve: {
      resultat: ligne.resultat.resultat, sources,
      qualite: { id: `${version}/qualification`, revision: String(couche["qualification"]) },
      droits: [{ id: `${version}/droits`, revision: sha256(lireDroits(couche["droits"])) }],
    },
    base: {
      perimetre: enReference(perimetre),
      repere: { id: definitionRatioSpatial.repere, revision: methode },
      periode: { id: `${version}/periode`, revision: periode },
      methode: methodeRatioVariante(revision), parametres: { couche: cible.id }, resolution: null,
      couverture: { emprise: { id: `${version}/emprise-couverte`, revision: ligne.emprise }, proportion: 1 },
      sources, nature: "derived",
    },
  };
}

/** L'étude garde ce contour, et un critère ou une contrainte admis le lit à la révision 2 de la mesure. */
async function contourConserve(
  ex: Executeur, etudeId: string, zone: Zone, intention: IntentionComparaison, admises: ReadonlySet<string>,
): Promise<boolean> {
  const lisible = [...intention.criteres, ...intention.contraintes].some(({ definition }) => {
    const revision = definition && revisionDeMesure(definition);
    return revision ? lecturesVariante(revision, etudeId).mesure !== undefined && admises.has(lecturesVariante(revision, etudeId).methode) : false;
  });
  return lisible && revisionDeZone(zone.revision)
    && (await requete(SQL_CONTOUR_CONSERVE, [etudeId, zone.id, zone.revision], ex)).length > 0;
}

async function capturer(
  ex: Executeur, utilisateur: string, contexte: ContexteComparaisonStudio05, intention: IntentionComparaison,
  admises: ReadonlySet<string>,
): Promise<PreuvesComparaison> {
  const espace = await espacePersonnel(ex, utilisateur);
  if (!espace) return [];
  const perimetre = zoneEtudeStudio05(contexte.configuration);
  const preuves: PreuvesComparaison = [];
  for (const choix of intention.variantes) {
    const [courante] = await requete<Zone & { nom: string }>(
      "SELECT id, revision, nom FROM geodata_zones WHERE id = $1 AND espace_id = $2 AND nature = 'zone' AND etat = 'active'",
      [choix.scenario.id, espace], ex);
    // Sans zone active, la variante reste sans preuve : l'évaluation donne « définition introuvable ».
    if (!courante) continue;
    // Une révision passée se compare si l'étude en garde le contour ; seule la révision 2 de la mesure sait alors la lire.
    const zone = { ...courante, revision: Number(choix.scenario.revision) };
    const conservee = zone.revision !== courante.revision;
    const attendue = choixDeVariante(zone);
    if (!memeRevision(choix.scenario, attendue.scenario) || !memeRevision(choix.definition, attendue.definition)
        || (conservee && !await contourConserve(ex, contexte.etudeId, zone, intention, admises))) {
      preuves.push({ ...choix, etat: "non_evaluee", motif: "revision_incompatible" });
      continue;
    }
    // Un critère et une contrainte sur la même couche lisent la même mesure, recalculée une seule fois.
    const lues = new Map<string, Mesure | MotifCritere>();
    const lire = async (definition: RevisionEtude) => {
      const cle = JSON.stringify([definition.id, definition.revision]);
      const lue = lues.get(cle) ?? await lireMesure(ex, utilisateur, contexte.etudeId, perimetre, zone, definition, admises);
      lues.set(cle, lue);
      return lue;
    };
    const criteres: PreuveCritereComparaison[] = [];
    for (const { id: critereId, definition } of intention.criteres) {
      if (!definition) continue;
      const mesure = await lire(definition);
      criteres.push(typeof mesure === "string"
        ? { critereId, definition, etat: "non_evaluee", motif: mesure }
        : { critereId, definition, ...mesure });
    }
    const contraintes: PreuveContrainteComparaison[] = [];
    for (const contrainte of intention.contraintes) {
      const { id: contrainteId, definition, controle } = contrainte;
      if (estClause(contrainte)) {
        // Le contact se lit sur la zone courante : une révision passée, même gardée avec l'étude, n'est pas examinée.
        contraintes.push(perimetre && !conservee
          ? await prouverClause(ex, utilisateur, espace, contexte.etudeId, enReference(perimetre), zone, contrainte)
          : { contrainteId, definition, etat: "non_evaluee", motif: perimetre ? "revision_incompatible" : "resultat_introuvable" });
        continue;
      }
      // Le contrôle d'un seuil s'admet à part de sa mesure et ne couvre que ses comparateurs ; une règle documentaire sans
      // clause désignée n'a pas d'autorité.
      const revision = revisionDeMesure(definition);
      const lectures = revision && lecturesVariante(revision, contexte.etudeId);
      const couverte = controle.type === "seuil" && lectures && admises.has(lectures.seuil) && comparateurAdmis(controle.comparateur);
      const mesure = couverte ? await lire(definition) : "methode_indisponible";
      if (typeof mesure === "string") {
        contraintes.push({ contrainteId, definition, etat: "non_evaluee", motif: mesure });
        continue;
      }
      const { valeur, unite, precision, preuve, base } = mesure;
      const exacte = await lirePartCertaine(ex, espace, zone, coucheDuCritere(definition)!.id, mesure, lectures ? lectures.bord : undefined);
      contraintes.push({
        contrainteId, definition, etat: "mesuree", valeur, unite, precision, ...(exacte === null ? {} : { exacte }),
        preuve, portee: base.perimetre,
      });
    }
    preuves.push({ ...choix, etat: "qualifiee", titre: zone.nom.trim() || zone.id, criteres, contraintes });
  }
  return preuves;
}

/** Autorité native des variantes. `admises` ne varie que dans les essais. */
export function autoriteVariantesStudio05(admises: ReadonlySet<string> = METHODES_ADMISES): AutoriteComparaisonStudio05 {
  return {
    capturer: (ex, utilisateur, contexte, intention) => capturer(ex, utilisateur, contexte, intention, admises),

    /**
     * Relit le résultat cité, mesuré à la révision scellée de la zone d'étude ou, au même contour, à une révision
     * antérieure (contrôlé à la capture), et les droits courants de sa couche. L'état présent des zones ne compte pas : une
     * comparaison scellée reste lisible à la révision qu'elle désigne.
     */
    async autoriser(ex, utilisateur, preuve, usages) {
      const mesures = [
        ...preuve.criteres.filter(c => c.etat === "qualifiee").map(c => ({ ...c, perimetre: c.base.perimetre })),
        ...preuve.contraintes.filter(c => c.etat === "mesuree").map(c => ({ ...c, perimetre: c.portee })),
      ];
      if (preuve.contraintes.some(c => c.etat === "mesuree" && c.exacte !== undefined && !partAccordee(c.exacte, c))) return false;
      const clauses = preuve.contraintes.flatMap(c => "preuve" in c && c.etat !== "mesuree" ? [c] : []);
      if (mesures.length === 0 && clauses.length === 0) return true;
      const espace = await espacePersonnel(ex, utilisateur);
      if (!espace) return false;
      const accordee = async (coucheId: string, source: RevisionEtude) => {
        const couche = await coucheConsultable(espace, coucheId, ex);
        if (!couche || couche["version_id"] !== source.id || couche["empreinte"] !== source.revision) return false;
        const droits = lireDroits(couche["droits"]);
        return usages.every(usage => verifierUsage(droits, usage).ok);
      };
      for (const { definition, preuve: { sources: [source] } } of clauses) {
        const cible = coucheDeClause(definition);
        if (!cible || !source || !await accordee(cible, source)) return false;
      }
      for (const mesure of mesures) {
        const cible = coucheDuCritere(mesure.definition);
        const revision = revisionDeMesure(mesure.definition);
        const [source] = mesure.preuve.sources;
        if (!cible || !revision || !source) return false;
        const [ligne] = await requete<{ resultat: ResultatEtude }>(`
          SELECT r.resultat FROM studio05_resultats r JOIN studio05_etudes e ON e.id = r.etude_id
           WHERE r.id::text = $1 AND e.utilisateur_id = $2 AND r.methode = $3 AND r.zone_id = $4 AND r.zone_revision <= $5::integer
             AND r.variante_id = $6 AND r.variante_revision::text = $7 AND r.couche_id = $8 AND r.version_id = $9 AND r.empreinte = $10`,
        [mesure.preuve.resultat.id, utilisateur, nomMethodeRatio(revision), mesure.perimetre.id, mesure.perimetre.revision,
          preuve.scenario.id, preuve.scenario.revision, cible.id, source.id, source.revision], ex);
        const lue = ligne && mesureDeVariante(ligne.resultat, revision);
        if (!lue || lue.pourcentage !== mesure.valeur || lue.precision !== mesure.precision) return false;
        if (!await accordee(cible.id, source)) return false;
      }
      return true;
    },
  };
}
