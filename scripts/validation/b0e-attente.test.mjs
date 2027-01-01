import assert from "node:assert/strict";
import { mkdtemp, rm, watch } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { commandeObservee, ErreurAttente, lignesCompletesDepuis, patienter } from "./b0e-attente.mjs";

test("coupure E3 : écarte les lignes antérieures et les fragments de ligne", () => {
  const historique = Buffer.from("Base injoignable (démarrage) : nouveau tour dans 5 s.\n");
  const nouvelle = "Base injoignable (coupure) : nouveau tour dans 5 s.";
  const journal = Buffer.concat([historique, Buffer.from(`${nouvelle}\nligne incomplète`)]);
  assert.deepEqual(lignesCompletesDepuis(journal, historique.length), [nouvelle]);
  assert.deepEqual(lignesCompletesDepuis(journal, historique.length + 5), []);
  assert.deepEqual(lignesCompletesDepuis(Buffer.concat([historique, Buffer.from(nouvelle)]), historique.length), []);
  assert.equal(lignesCompletesDepuis(historique, journal.length), null);
});

function horloge(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let maintenant = 0;
  t.mock.method(performance, "now", () => maintenant);
  return {
    avancer(ms) {
      maintenant += ms;
      t.mock.timers.tick(ms);
    },
    avancerSansMinuterie(ms) {
      maintenant += ms;
    },
  };
}

test("reprend seulement après une observation négative et renvoie la preuve", async (t) => {
  const temps = horloge(t);
  let sondes = 0;
  const preuve = { statut: 200 };
  const observation = patienter(() => (++sondes === 2 ? preuve : null), "santé absente", 20, 5);
  await Promise.resolve();
  temps.avancer(4);
  assert.equal(sondes, 1);
  temps.avancer(1);
  assert.equal(await observation, preuve);
  assert.equal(sondes, 2);
});

test("interrompt une sonde suspendue à l'échéance", async (t) => {
  const temps = horloge(t);
  let signalSonde;
  const observation = patienter((signal) => {
    signalSonde = signal;
    return new Promise(() => {});
  }, "sonde non terminée", 10, 50);
  temps.avancer(10);
  await assert.rejects(observation, { message: "sonde non terminée" });
  assert.ok(signalSonde.reason instanceof ErreurAttente);
});

test("ne lance aucune deuxième sonde si la cadence dépasse le temps restant", async (t) => {
  const temps = horloge(t);
  let sondes = 0;
  const observation = patienter(() => {
    sondes++;
    return false;
  }, "santé absente", 10, 50);
  await Promise.resolve();
  temps.avancer(10);
  await assert.rejects(observation, ErreurAttente);
  assert.equal(sondes, 1);
});

test("refuse une observation vraie rendue à l'échéance avant le traitement du minuteur", async (t) => {
  const temps = horloge(t);
  let repondre;
  const observation = patienter(() => new Promise((resolve) => { repondre = resolve; }), "réponse tardive", 10, 1);
  temps.avancerSansMinuterie(10);
  repondre({ statut: 200 });
  await assert.rejects(observation, ErreurAttente);
});

test("propage le refus immédiat du critère avec sa cause intacte", async (t) => {
  horloge(t);
  const refus = new Error("identité inattendue");
  await assert.rejects(patienter(() => { throw refus; }, "identité absente", 10, 1), (erreur) => erreur === refus);
});

test("respecte un arrêt extérieur pendant une sonde et ne redémarre pas", async (t) => {
  const temps = horloge(t);
  const controleur = new AbortController();
  let signalSonde;
  let sondes = 0;
  const observation = patienter((signal) => {
    sondes++;
    signalSonde = signal;
    return new Promise(() => {});
  }, "santé absente", 10, 1, controleur.signal);
  const raison = new Error("arrêt demandé");
  controleur.abort(raison);
  await assert.rejects(observation, (erreur) => erreur === raison);
  assert.equal(signalSonde.reason, raison);
  temps.avancer(10);
  assert.equal(sondes, 1);
  await assert.rejects(patienter(() => { sondes++; }, "santé absente", 10, 1, controleur.signal),
    (erreur) => erreur === raison);
  assert.equal(sondes, 1);
});

test("renvoie la sortie normalisée d'une commande d'observation", async () => {
  const sortie = await patienter((signal) => commandeObservee("printf", ["%s\\n", "  identité confirmée"],
    { cwd: process.cwd(), env: { PATH: "/usr/bin:/bin" }, signal }),
  "la commande ne répond pas", 5_000, 10);
  assert.equal(sortie, "identité confirmée");
});

async function attendreMarqueur(dossier, nom, signal) {
  for await (const evenement of watch(dossier, { signal })) {
    if (evenement.eventType === "rename" && evenement.filename === nom) return;
  }
  throw new Error(`La veille du marqueur ${nom} s'est arrêtée.`);
}

test("l'échéance interrompt l'enfant de la commande d'observation", { timeout: 5_000 }, async (t) => {
  const dossier = await mkdtemp(join(tmpdir(), "fadi-b0e-attente-"));
  const veille = new AbortController();
  const signalVeille = AbortSignal.any([t.signal, veille.signal]);
  const pret = attendreMarqueur(dossier, "pret", signalVeille);
  const arrete = attendreMarqueur(dossier, "arrete", signalVeille);
  const enfant = `
    const { renameSync, writeFileSync } = require("node:fs");
    const publier = (nom) => {
      writeFileSync(nom + ".tmp", nom);
      renameSync(nom + ".tmp", nom);
    };
    process.once("SIGTERM", () => { publier("arrete"); process.exit(0); });
    publier("pret");
    setTimeout(() => process.exit(2), 5_000);
  `;
  const temps = horloge(t);
  let commande;
  const observation = patienter((signal) => {
    commande = commandeObservee(process.execPath, ["-e", enfant], { cwd: dossier, env: {}, signal });
    return commande;
  }, "la commande ne répond pas", 10, 1);

  try {
    await Promise.all([
      assert.rejects(observation, ErreurAttente),
      arrete,
      (async () => {
        await pret;
        const interruption = assert.rejects(commande, { name: "AbortError" });
        temps.avancer(10);
        await interruption;
      })(),
    ]);
  } finally {
    veille.abort();
    await rm(dossier, { recursive: true, force: true });
  }
});
