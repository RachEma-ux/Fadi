import { PLAFOND_POINTS_TERRAIN_SITE } from "@parcours/sandbox-planche-model";
import { ErreurHote, HoteWorker, type CodeErreurHote, type OptionsHote } from "../calcul/hote-worker";
import type { DemandeTuilageTerrain, TuileTerrainMaillee } from "../moteur-3d/terrain-multiechelle";
import { lireContratK1, type ContratK1, type LectureK1, type PorteeK1 } from "./contrat-geodata-k1";
import { NATURE_TUILAGE_K1, type ChargeTuilageK1, type RecuTerrainNumeriqueK1, type ResultatCalculTuilageK1 } from "./tuilage-k1-traitements";

export interface DemandeTuilageK1 {
  /** Révision courante du document et de sa portée d'autorisation. */
  readonly revision: string;
  readonly contrat: unknown;
  readonly portee: PorteeK1;
  readonly recu: unknown;
  readonly demande: DemandeTuilageTerrain;
}

export interface OptionsTuilageK1 extends Pick<OptionsHote, "delaiMs" | "workerDisponible"> {
  readonly revisionCourante: () => string;
  readonly creerWorker?: OptionsHote["creer"];
  /** Lecteur du reçu attesté par GeoData, fourni lors du raccord. */
  readonly lireRecu?: (brut: unknown, contrat: ContratK1) => RecuTerrainNumeriqueK1 | null;
}

type MotifTuilageK1 =
  | Extract<LectureK1, { ok: false }>["erreur"]
  | Extract<ResultatCalculTuilageK1, { ok: false }>["motif"]
  | CodeErreurHote
  | "revision-perimee" | "terrain-absent" | "version-numerique-non-attestee";

export type IssueTuilageK1 =
  | { readonly etat: "evalue"; readonly valeur: { readonly revision: string; readonly tuiles: readonly TuileTerrainMaillee[] } }
  | { readonly etat: "non-evalue"; readonly valeur: null; readonly motif: MotifTuilageK1 };

const nonEvalue = (motif: MotifTuilageK1): IssueTuilageK1 => ({ etat: "non-evalue", valeur: null, motif });

const entierAuMoins = (n: unknown, min: number): boolean =>
  typeof n === "number" && Number.isSafeInteger(n) && n >= min;

function tuileValide(t: unknown): t is TuileTerrainMaillee {
  if (!t || typeof t !== "object") return false;
  const { echantillons, positions, indices, colonne, ligne, pas } = t as Partial<TuileTerrainMaillee>;
  return entierAuMoins(colonne, 0) && entierAuMoins(ligne, 0) && entierAuMoins(pas, 1)
    && echantillons instanceof Uint32Array && echantillons.length <= PLAFOND_POINTS_TERRAIN_SITE
    && echantillons.every((i) => i < PLAFOND_POINTS_TERRAIN_SITE)
    && positions instanceof Float64Array && positions.length === 3 * echantillons.length && positions.every(Number.isFinite)
    && indices instanceof Uint32Array && indices.length <= 6 * PLAFOND_POINTS_TERRAIN_SITE && indices.length % 3 === 0
    && indices.every((i) => i < echantillons.length);
}

function validerReponse(nature: string, resultat: unknown): string | null {
  if (nature !== NATURE_TUILAGE_K1 || !resultat || typeof resultat !== "object") return "réponse de tuilage absente";
  const r = resultat as Partial<ResultatCalculTuilageK1>;
  if (r.ok === true && Array.isArray(r.tuiles) && r.tuiles.length <= PLAFOND_POINTS_TERRAIN_SITE && r.tuiles.every(tuileValide)) return null;
  if (r.ok === false && (r.motif === "grille-invalide" || r.motif === "plafond-points"
    || r.motif === "tuilage-invalide" || r.motif === "recu-incompatible")) return null;
  return "réponse de tuilage invalide";
}

/** Un hôte par vue. Les échantillons sont lus par GeoData, le calcul passe par le Worker B2. */
export class HoteTuilageK1 {
  private readonly hote: HoteWorker;
  private enCours: AbortController | null = null;

  constructor(private readonly options: OptionsTuilageK1) {
    this.hote = new HoteWorker({
      creer: options.creerWorker ?? (() => new Worker(new URL("./tuilage-k1.worker.ts", import.meta.url), { type: "module" })),
      delaiMs: options.delaiMs,
      ...(options.workerDisponible ? { workerDisponible: options.workerDisponible } : {}),
      valider: validerReponse,
    });
  }

  async calculer(requete: DemandeTuilageK1, signal?: AbortSignal): Promise<IssueTuilageK1> {
    if (requete.revision !== this.options.revisionCourante()) return nonEvalue("revision-perimee");
    if (signal?.aborted) return nonEvalue("annulee");
    this.enCours?.abort();
    const lecture = lireContratK1(requete.contrat, requete.portee);
    if (!lecture.ok) return nonEvalue(lecture.erreur);
    const { site, repere, terrain } = lecture.contrat;
    if (!terrain) return nonEvalue("terrain-absent");
    const { demande, revision } = requete;
    let recu: RecuTerrainNumeriqueK1 | null;
    try {
      recu = this.options.lireRecu?.(requete.recu, lecture.contrat) ?? null;
    } catch {
      return nonEvalue("version-numerique-non-attestee");
    }
    if (!recu || recu.empreinteSite !== site.empreinte || recu.versionId !== terrain.versionId
      || recu.empreinteVersion !== terrain.empreinteVersion || recu.produit !== terrain.produit
      || recu.systemeVertical !== terrain.systemeVertical) return nonEvalue("version-numerique-non-attestee");
    if (!Array.isArray(recu.profils) || recu.profils.length !== terrain.profils.length) return nonEvalue("recu-incompatible");
    let points = 0;
    for (const rang of recu.profils) {
      if (!Array.isArray(rang)) return nonEvalue("recu-incompatible");
      points += rang.length;
      if (points > PLAFOND_POINTS_TERRAIN_SITE) return nonEvalue("plafond-points");
    }

    if (!Array.isArray(demande.tuiles) || demande.tuiles.length > PLAFOND_POINTS_TERRAIN_SITE) {
      return nonEvalue("tuilage-invalide");
    }

    const annulation = new AbortController();
    this.enCours = annulation;
    const annuler = () => annulation.abort();
    signal?.addEventListener("abort", annuler, { once: true });
    try {
      const charge: ChargeTuilageK1 = { repere, terrain, recu, demande };
      const calcul = await this.hote.demander<ResultatCalculTuilageK1>(NATURE_TUILAGE_K1, charge, { signal: annulation.signal });
      if (revision !== this.options.revisionCourante()) return nonEvalue("revision-perimee");
      if (annulation.signal.aborted) return nonEvalue("annulee");
      return calcul.ok ? { etat: "evalue", valeur: { revision, tuiles: calcul.tuiles } } : nonEvalue(calcul.motif);
    } catch (e) {
      if (revision !== this.options.revisionCourante()) return nonEvalue("revision-perimee");
      return nonEvalue(e instanceof ErreurHote ? e.code : "calcul");
    } finally {
      signal?.removeEventListener("abort", annuler);
      if (this.enCours === annulation) this.enCours = null;
    }
  }

  arreter(): void {
    this.enCours?.abort();
    this.hote.arreter();
  }
}
