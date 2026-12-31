/**
 * Déroulement d'un calcul d'irradiation (F17, lot 6) : archivage du fichier météo, puis calcul hors fil. Sans React.
 *
 * - Le reçu d'archivage appartient à une **lecture** (l'objet rendu par la lecture du fichier) et à une source, jamais au
 *   nom ni à la taille : deux fichiers différents peuvent porter le même nom et le même nombre d'octets.
 * - Une demande lancée garde son fichier, sa source et ses réglages jusqu'à son issue, quoi que l'on saisisse ensuite.
 * - Une demande annulée, périmée ou abandonnée ne lance plus aucun travailleur et ne rend plus rien, même si la réponse de
 *   l'archivage arrive après ; le travailleur en cours est arrêté une seule fois.
 */
import type { DemandeIrradiation } from "@parcours/sandbox-planche-model";
import type { CalculIrradiation, IssueIrradiationHorsFil } from "./irradiation-hors-fil";

/** Fichier météo tel qu'il a été lu : chaque lecture est un objet neuf, qui tient lieu d'identité. */
export interface LectureMeteo {
  readonly nom: string;
  readonly texte: string;
  readonly octets: Uint8Array;
}

export type IssueArchivageMeteo = { readonly ok: true; readonly archive: { readonly id: string } } | { readonly ok: false; readonly motif: string };

export type IssueExecutionIrradiation = IssueIrradiationHorsFil | { readonly genre: "archivage"; readonly motif: string } | { readonly genre: "annule" } | { readonly genre: "perime" };

export interface LancementIrradiation<L extends LectureMeteo> {
  readonly lecture: L;
  readonly source: string;
  readonly demande: DemandeIrradiation;
  /** Points annoncés avant le premier avancement du travailleur. */
  readonly total: number;
  /** Le dessin et l'Emplacement de la demande sont encore ceux de l'écran. */
  estActuelle(): boolean;
  onArchivage(enCours: boolean): void;
  onAvancement(faits: number, total: number): void;
  /** Appelé une seule fois ; jamais après un abandon (écran quitté). */
  onIssue(issue: IssueExecutionIrradiation): void;
}

export interface OutilsIrradiation {
  archiver(lecture: LectureMeteo, source: string): Promise<IssueArchivageMeteo>;
  calculer(demande: DemandeIrradiation, onAvancement: (faits: number, total: number) => void): CalculIrradiation;
}

export class ExecutionIrradiation<L extends LectureMeteo> {
  private courante: { readonly lancement: LancementIrradiation<L>; calcul: CalculIrradiation | null } | null = null;
  private recu: { readonly lecture: LectureMeteo; readonly source: string } | null = null;

  constructor(private readonly outils: OutilsIrradiation) {}

  get enCours(): boolean {
    return this.courante !== null;
  }

  /** Lance la demande ; `false` si une autre est déjà en cours. */
  lancer(lancement: LancementIrradiation<L>): boolean {
    if (this.courante) return false;
    const operation = { lancement, calcul: null as CalculIrradiation | null };
    this.courante = operation;
    void this.derouler(operation);
    return true;
  }

  /** « Annuler » ou entrées modifiées : la demande en cours s'arrête et rend ce motif. */
  arreter(genre: "annule" | "perime"): void {
    const operation = this.courante;
    if (!operation) return;
    this.courante = null;
    operation.calcul?.annuler();
    operation.lancement.onIssue({ genre });
  }

  /** Écran quitté : la demande en cours s'arrête sans rien rendre. */
  abandonner(): void {
    const operation = this.courante;
    this.courante = null;
    operation?.calcul?.annuler();
  }

  private async derouler(operation: NonNullable<ExecutionIrradiation<L>["courante"]>): Promise<void> {
    const { lancement } = operation;
    const { lecture, source } = lancement;
    const rendre = (issue: IssueExecutionIrradiation) => {
      if (this.courante !== operation) return;
      this.courante = null;
      lancement.onIssue(lancement.estActuelle() ? issue : { genre: "perime" });
    };
    if (this.recu?.lecture !== lecture || this.recu.source !== source) {
      lancement.onArchivage(true);
      const archive = await this.outils.archiver(lecture, source).catch((): IssueArchivageMeteo => ({ ok: false, motif: "reseau" }));
      // Le fichier est bien rangé, même si la demande a été arrêtée entre-temps : la reprise ne le renvoie pas.
      if (archive.ok) this.recu = { lecture, source };
      if (this.courante !== operation) return;
      lancement.onArchivage(false);
      if (!archive.ok) return rendre({ genre: "archivage", motif: archive.motif });
      if (!lancement.estActuelle()) return rendre({ genre: "perime" });
    }
    lancement.onAvancement(0, lancement.total);
    let calcul: CalculIrradiation;
    try {
      calcul = this.outils.calculer(lancement.demande, (faits, total) => {
        if (this.courante === operation) lancement.onAvancement(faits, total);
      });
    } catch (e) {
      return rendre({ genre: "erreur", message: e instanceof Error ? e.message : String(e) });
    }
    operation.calcul = calcul;
    rendre((await calcul.issue) ?? { genre: "annule" });
  }
}
