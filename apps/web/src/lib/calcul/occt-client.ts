/** Transport des demandes OCCT. Chaque façade conserve son Worker et sa politique de reprise. */
export interface PortWorkerOcct {
  postMessage(message: unknown): void;
  addEventListener(type: "message" | "error" | "messageerror", ecouter: (e: MessageEvent | Event) => void): void;
}

interface Attente {
  resoudre: (valeur: unknown) => void;
  rejeter: (erreur: Error) => void;
  minuteur: ReturnType<typeof setTimeout>;
}

interface Evenements<Reponse> {
  message: (reponse: Reponse) => void;
  error: () => void;
  messageerror: () => void;
}

interface OptionsDemande {
  delaiMs: number;
  surDelai: () => void;
  wasm?: () => string | undefined;
  surAttente?: (id: number) => void;
  /** Appelé après le retrait d'une demande que le Worker n'a pas pu recevoir (ex. DataCloneError). */
  surEchecEnvoi?: () => void;
}

export class ClientOcct<Reponse extends { id: number }> {
  private suivant = 1;
  private readonly attentes = new Map<number, Attente>();

  constructor(private readonly filCourant: () => PortWorkerOcct | null | undefined) {}

  get enAttente(): number { return this.attentes.size; }

  ecouter(fil: PortWorkerOcct, evenements: Evenements<Reponse>): void {
    fil.addEventListener("message", (e) => {
      if (this.filCourant() === fil) evenements.message((e as MessageEvent<Reponse>).data);
    });
    fil.addEventListener("error", () => {
      if (this.filCourant() === fil) evenements.error();
    });
    fil.addEventListener("messageerror", () => {
      if (this.filCourant() === fil) evenements.messageerror();
    });
  }

  estEnAttente(fil: PortWorkerOcct, id: number): boolean {
    return this.filCourant() === fil && this.attentes.has(id);
  }

  demander<T>(fil: PortWorkerOcct, demande: object, options: OptionsDemande): Promise<T> {
    const id = this.suivant++;
    return new Promise<T>((resoudre, rejeter) => {
      const minuteur = setTimeout(() => {
        if (this.estEnAttente(fil, id)) options.surDelai();
      }, options.delaiMs);
      this.attentes.set(id, { resoudre: resoudre as (v: unknown) => void, rejeter, minuteur });
      options.surAttente?.(id);
      try {
        fil.postMessage({ ...demande, id, wasm: options.wasm?.() });
      } catch (e) {
        // Demande non transmissible (ex. DataCloneError) : aucun minuteur ne reste armé pour la suivante (revue Codex C #837).
        this.prendre(id);
        options.surEchecEnvoi?.();
        rejeter(e);
      }
    });
  }

  prendre(id: number): Pick<Attente, "resoudre" | "rejeter"> | undefined {
    const attente = this.attentes.get(id);
    if (!attente) return undefined;
    this.attentes.delete(id);
    clearTimeout(attente.minuteur);
    return attente;
  }

  rejeterTout(creerErreur: () => Error): void {
    for (const attente of this.attentes.values()) {
      clearTimeout(attente.minuteur);
      attente.rejeter(creerErreur());
    }
    this.attentes.clear();
  }
}
