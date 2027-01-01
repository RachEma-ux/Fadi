import { execFile } from "node:child_process";
import timers from "node:timers/promises";
import { promisify } from "node:util";

const executer = promisify(execFile);

export class ErreurAttente extends Error {}

/** Lit uniquement les lignes complètes ajoutées après un relevé de taille. */
export function lignesCompletesDepuis(journal, position) {
  if (journal.length < position) return null;
  const lignes = journal.subarray(position).toString("utf8").split("\n");
  lignes.pop();
  if (position > 0 && journal[position - 1] !== 0x0a) lignes.shift();
  return lignes;
}

/** Exécute une commande d'observation sans shell en lui transmettant l'arrêt de la sonde. */
export async function commandeObservee(fichier, args, { cwd, env, signal }) {
  signal?.throwIfAborted();
  const { stdout } = await executer(fichier, args, { cwd, env, signal, encoding: "utf8", shell: false });
  return stdout.trim();
}

/** Attend une observation vraie avant l'échéance. Le critère reçoit le signal d'arrêt de cette attente. */
export async function patienter(critere, message, delai, pause, signal) {
  signal?.throwIfAborted();
  const echeance = performance.now() + delai;
  const expiration = new ErreurAttente(message);
  const limite = new AbortController();
  const arret = signal ? AbortSignal.any([signal, limite.signal]) : limite.signal;

  function verifierBudget() {
    const restant = echeance - performance.now();
    if (restant <= 0) limite.abort(expiration);
    arret.throwIfAborted();
    return restant;
  }

  let interrompre;
  const interruption = new Promise((_, rejeter) => {
    interrompre = () => rejeter(arret.reason);
    arret.addEventListener("abort", interrompre, { once: true });
  });
  const minuterie = setTimeout(() => limite.abort(expiration), delai);
  async function observer() {
    for (;;) {
      verifierBudget();
      const observation = await critere(arret);
      const restant = verifierBudget();
      if (observation) return observation;
      await timers.setTimeout(Math.min(pause, restant), undefined, { signal: arret });
    }
  }

  try {
    return await Promise.race([interruption, observer()]);
  } finally {
    clearTimeout(minuterie);
    arret.removeEventListener("abort", interrompre);
  }
}
