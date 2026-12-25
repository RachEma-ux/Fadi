/**
 * B20 (G1-008) : file bornée des relectures de fichiers de référence (FBX, glTF / GLB, STL, OBJ, IFC, STEP) à
 * l'ouverture d'un dessin. Au plus `MAX_RELECTURES` relectures à la fois : un dessin qui porte vingt références ne lit
 * plus vingt fichiers en même temps (mémoire et réseau). `arreter()` annule les relectures en cours (signal) et vide la
 * file : c'est ce que fait la Planche quand on la quitte ou qu'on change de Planche.
 *
 * Module pur (aucun React, aucun DOM hors `AbortController`) : une tâche reçoit un signal, le transmet à ses lectures
 * et n'écrit rien quand il est levé. Une tâche qui échoue ne bloque pas la file (son erreur est la sienne).
 * Une relecture qui ne répond pas dans `DELAI_RELECTURE_MS` est annulée (son signal est levé), sa place libérée, et
 * `surDelai` est appelé : la Planche le dit sur la référence, avec « Réessayer ». Une lecture bloquée n'attend donc
 * jamais sans fin, et ne retient pas la file.
 */
export const MAX_RELECTURES = 2;
/** Délai de garde d'une relecture (constante d'interface) : 3 minutes. */
export const DELAI_RELECTURE_MS = 180_000;

export type TacheRelecture = (signal: AbortSignal) => Promise<void>;

export class FileRelectures {
  private readonly attente: { cle: string; tache: TacheRelecture; surDelai?: () => void }[] = [];
  private readonly enCours = new Map<string, AbortController>();
  private readonly minuteurs = new Map<AbortController, ReturnType<typeof setTimeout>>();

  constructor(private readonly max: number = MAX_RELECTURES, private readonly delaiMs: number = DELAI_RELECTURE_MS) {
    if (!Number.isInteger(max) || max < 1) throw new Error("FileRelectures : borne invalide");
    if (!(delaiMs > 0)) throw new Error("FileRelectures : délai invalide");
  }

  /** Relecture de cette clé déjà en cours ou en attente. */
  contient(cle: string): boolean {
    return this.enCours.has(cle) || this.attente.some((a) => a.cle === cle);
  }

  /** Ajoute une relecture (ignorée si la même clé est déjà en cours ou en attente). Renvoie true si elle est ajoutée. */
  ajouter(cle: string, tache: TacheRelecture, surDelai?: () => void): boolean {
    if (this.contient(cle)) return false;
    this.attente.push({ cle, tache, surDelai });
    this.lancer();
    return true;
  }

  /** Annule les relectures en cours et vide la file ; la file reste utilisable ensuite. */
  arreter(): void {
    this.attente.length = 0;
    const controles = [...this.enCours.values()];
    this.enCours.clear();
    for (const c of controles) { clearTimeout(this.minuteurs.get(c)); this.minuteurs.delete(c); c.abort(); }
  }

  get actives(): number { return this.enCours.size; }
  get enAttente(): number { return this.attente.length; }

  private lancer(): void {
    while (this.enCours.size < this.max && this.attente.length > 0) {
      const { cle, tache, surDelai } = this.attente.shift()!;
      const controle = new AbortController();
      this.enCours.set(cle, controle);
      const liberer = () => {
        clearTimeout(this.minuteurs.get(controle));
        this.minuteurs.delete(controle);
        this.enCours.delete(cle);
      };
      const fin = () => {
        // Une relecture annulée par `arreter` ou par le délai n'occupe plus de place : rien à retirer, ni à relancer.
        if (this.enCours.get(cle) !== controle) return;
        liberer();
        this.lancer();
      };
      this.minuteurs.set(controle, setTimeout(() => {
        if (this.enCours.get(cle) !== controle) return;
        liberer();
        controle.abort(new Error("delai-relecture"));
        try { surDelai?.(); } catch { /* l'avis du délai ne bloque pas la file */ }
        this.lancer();
      }, this.delaiMs));
      let promesse: Promise<void>;
      try { promesse = tache(controle.signal); } catch { promesse = Promise.resolve(); }
      void promesse.then(fin, fin);
    }
  }
}
