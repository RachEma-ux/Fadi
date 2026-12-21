import { MoteurExact } from "@parcours/geometry-exact";
import wasmUrl from "occt-wasm/dist/occt-wasm.wasm?url";

type DemandeOcctWorker =
  | { nature: "charger"; wasm?: string }
  | { nature: "operation"; op: unknown; wasm?: string }
  | { nature: "step"; brep: string; pose?: { x: number; y: number; angleDeg: number }; wasm?: string };

/** Une instance par point d’entrée Worker. Les clients gardent leurs contrats de messages et leur cycle de vie. */
export function creerNoyauOcctWorker() {
  let moteur: Promise<MoteurExact> | null = null;
  let chargementMs: number | null = null;

  function charger(wasm?: string): Promise<MoteurExact> {
    if (!moteur) {
      const debut = performance.now();
      moteur = MoteurExact.charger({ wasm: wasm || wasmUrl }).then(
        (initialise) => {
          chargementMs = performance.now() - debut;
          return initialise;
        },
        (erreur) => {
          moteur = null;
          throw erreur;
        },
      );
    }
    return moteur;
  }

  return {
    charger,
    // Publication de la réponse dans la même continuation que le calcul, dans chaque adaptateur.
    executer(exact: MoteurExact, demande: DemandeOcctWorker) {
      switch (demande.nature) {
        case "charger": return { pret: true };
        case "operation": return exact.executer(demande.op);
        case "step": return exact.exporterStep(demande.brep, demande.pose);
      }
    },
    mesures() {
      return { instances: MoteurExact.instancesCreees, chargementMs, memoireWasm: MoteurExact.memoireWasmOctets() };
    },
  };
}

export function messageErreurOcct(erreur: unknown): string {
  return erreur instanceof Error ? erreur.message : String(erreur);
}
