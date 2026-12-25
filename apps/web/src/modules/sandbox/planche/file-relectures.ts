/**
 * B20 (G1-008) : file bornée des relectures de fichiers de référence (FBX, glTF / GLB, STL, OBJ, IFC, STEP) à
 * l'ouverture d'un dessin. Au plus `MAX_RELECTURES` relectures à la fois : un dessin qui porte vingt références ne lit
 * plus vingt fichiers en même temps (mémoire et réseau). `arreter()` annule les relectures en cours (signal) et vide la
 * file : c'est ce que fait la Planche quand on la quitte ou qu'on change de Planche.
 *
 * Module pur (aucun React, aucun DOM hors `AbortController`) : une tâche reçoit un signal, le transmet à ses lectures
 * et n'écrit rien quand il est levé. Une tâche qui échoue ne bloque pas la file (son erreur est la sienne).
 */
export const MAX_RELECTURES = 2;

export type TacheRelecture = (signal: AbortSignal) => Promise<void>;

export class FileRelectures {
  private readonly attente: { cle: string; tache: TacheRelecture }[] = [];
  private readonly enCours = new Map<string, AbortController>();

  constructor(private readonly max: number = MAX_RELECTURES) {
    if (!Number.isInteger(max) || max < 1) throw new Error("FileRelectures : borne invalide");
  }

  /** Relecture de cette clé déjà en cours ou en attente. */
  contient(cle: string): boolean {
    return this.enCours.has(cle) || this.attente.some((a) => a.cle === cle);
  }

  /** Ajoute une relecture (ignorée si la même clé est déjà en cours ou en attente). Renvoie true si elle est ajoutée. */
  ajouter(cle: string, tache: TacheRelecture): boolean {
    if (this.contient(cle)) return false;
    this.attente.push({ cle, tache });
    this.lancer();
    return true;
  }

  /** Annule les relectures en cours et vide la file ; la file reste utilisable ensuite. */
  arreter(): void {
    this.attente.length = 0;
    const controles = [...this.enCours.values()];
    this.enCours.clear();
    for (const c of controles) c.abort();
  }

  get actives(): number { return this.enCours.size; }
  get enAttente(): number { return this.attente.length; }

  private lancer(): void {
    while (this.enCours.size < this.max && this.attente.length > 0) {
      const { cle, tache } = this.attente.shift()!;
      const controle = new AbortController();
      this.enCours.set(cle, controle);
      const fin = () => {
        // Une relecture annulée par `arreter` n'occupe plus de place : rien à retirer, ni à relancer pour elle.
        if (this.enCours.get(cle) !== controle) return;
        this.enCours.delete(cle);
        this.lancer();
      };
      let promesse: Promise<void>;
      try { promesse = tache(controle.signal); } catch { promesse = Promise.resolve(); }
      void promesse.then(fin, fin);
    }
  }
}
