// Témoins locaux Linux du banc d'observation, sans PostgreSQL, Docker ni GDAL.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { ErreurChargeTerrain, observerChargeTerrain } from "./b0e-charge-terrain.mjs";

const VERSION = "gdtv_00000000-0000-4000-8000-000000000000";
const NATIVES = ["altitude", "pente", "ombrage"];
const sha256 = (octets) => createHash("sha256").update(octets).digest("hex");

async function preparer(t) {
  const racine = await mkdtemp(join(tmpdir(), "b0e-observation-"));
  t.after(() => rm(racine, { recursive: true, force: true }));
  const travailleur = spawn(process.execPath, ["-e", "process.stdin.resume()"], { stdio: ["pipe", "ignore", "ignore"] });
  const sortie = once(travailleur, "exit");
  t.after(async () => {
    travailleur.stdin.end();
    await sortie;
  });
  await once(travailleur, "spawn");

  // Les octets n'imitent pas un GeoTIFF. Le double DB fournit le format annoncé et le test contrôle la preuve d'intégrité.
  const original = Buffer.from("original de la fixture d'observation");
  const empreinte = sha256(original);
  const cleOriginal = `originaux/${empreinte}`;
  await mkdir(join(racine, "originaux"));
  await mkdir(join(racine, "derives", VERSION), { recursive: true });
  await writeFile(join(racine, cleOriginal), original);

  const derives = [];
  for (const nature of NATIVES) {
    const contenu = Buffer.from(nature);
    const cle = `derives/${VERSION}/${nature}.tif`;
    await writeFile(join(racine, cle), contenu);
    derives.push({ role: "derive", nature, format: "COG", cle_stockage: cle,
      empreinte: sha256(contenu), taille: String(contenu.length) });
  }
  const fichiers = [
    { role: "original", format: "GeoTIFF", cle_stockage: cleOriginal, empreinte, taille: String(original.length) },
    ...derives,
  ];

  const enCours = {
    version: "traitement", empreinte, taille: String(original.length), synthetique: true, demonstration: false,
    id: "traitement-fixture", etat: "en_cours", progression: 0, tentatives: 1, gdal: "GDAL 3.6.2", entree: empreinte,
    sortie: null, debut: 10.05, maj: 10.05, observe: 10.06,
  };
  const final = { ...enCours, version: "revue", etat: "termine", progression: 100,
    sortie: VERSION, maj: 10.2, observe: 10.3 };
  const lectures = [enCours, enCours, final];
  const requetes = [];
  const options = {
    db: {
      async query(texte, params) {
        requetes.push({ texte, params });
        if (texte.startsWith("SELECT extract")) return { rows: [{ instant: 10 }] };
        assert.deepEqual(params, [VERSION]);
        if (texte.includes("LEFT JOIN geodata_terrain_traitements")) {
          assert.ok(lectures.length, "Lecture SQL supplémentaire après la dernière fixture.");
          return { rows: [lectures.shift()] };
        }
        assert.match(texte, /FROM geodata_terrain_fichiers/);
        return { rows: fichiers };
      },
    },
    api: { processus: { pid: process.pid }, fini: false },
    terrain: { processus: travailleur, fini: false },
    dossierTerrain: racine,
    engager: async () => ({ versionId: VERSION, empreinte, octets: original.length }),
    sante: async () => ({ code: 200, db: "ok", ms: 5 }),
    connexions: async () => ({ api: 2, terrain: 1, clients: 3, imports: 0 }),
    async patienter(critere) {
      for (let i = 0; i < 4; i++) {
        const resultat = await critere();
        if (resultat) return resultat;
      }
      assert.fail("Le double ne doit pas finir sur un délai.");
    },
  };
  return { options, racine, lectures, requetes, final, derives };
}

test("charge terrain : corrèle la sonde API à une même tentative active et vérifie les trois fichiers", async (t) => {
  const { options, derives } = await preparer(t);
  const resultat = await observerChargeTerrain(options);

  assert.equal(resultat.etat, "observé");
  assert.equal(resultat.traitementEnCoursObserve, true);
  assert.deepEqual(resultat.picConnexions, { api: 2, terrain: 1, clients: 3 });
  assert.deepEqual(resultat.apiPendantCalcul, { echantillons: 1, codes: { 200: 1 }, saines: 1, dureesMs: [5] });
  assert.deepEqual(resultat.derives,
    derives.map(({ nature, empreinte, taille }) => ({ nature, empreinte, octets: Number(taille) })));
  assert.equal(resultat.dureesMs.ligneDerives, 150);
  assert.ok(resultat.ressources.echantillons > 1);
  assert.ok(Number.isSafeInteger(resultat.ressources.terrain.cpu.ticks));
});

test("charge terrain : une sonde qui chevauche la clôture ne prouve pas une réponse pendant le traitement", async (t) => {
  const { options, lectures } = await preparer(t);
  lectures.splice(1, 1);

  const resultat = await observerChargeTerrain(options);
  assert.equal(resultat.traitementEnCoursObserve, true);
  assert.equal(resultat.sondesTentees, 1);
  assert.deepEqual(resultat.apiPendantCalcul, {
    etat: "non évalué", motif: "Aucune sonde API encadrée par deux lectures du même traitement en cours.",
  });
});

test("charge terrain : refuse des bornes serveur inversées", async (t) => {
  const { options, final } = await preparer(t);
  final.maj = 9;

  await assert.rejects(observerChargeTerrain(options), (erreur) =>
    erreur instanceof ErreurChargeTerrain && /bornes du traitement/.test(erreur.message));
});

test("charge terrain : refuse le fichier dont seuls les octets ont changé", async (t) => {
  const { options, racine } = await preparer(t);
  await writeFile(join(racine, "derives", VERSION, "pente.tif"), "PENTE");

  await assert.rejects(observerChargeTerrain(options), (erreur) =>
    erreur instanceof ErreurChargeTerrain && /différent de sa preuve SQL/.test(erreur.message));
});

test("charge terrain : le signal effectif arrête les lectures après une sonde annulée", async (t) => {
  const { options, requetes } = await preparer(t);
  const effectif = new AbortController();
  options.signal = new AbortController().signal;
  options.patienter = (critere) => critere(effectif.signal);
  options.sante = async (signal) => {
    assert.equal(signal, effectif.signal);
    effectif.abort();
    return { code: 200, db: "ok", ms: 5 };
  };

  await assert.rejects(observerChargeTerrain(options), { name: "AbortError" });
  assert.equal(requetes.filter(({ texte }) => texte.includes("LEFT JOIN geodata_terrain_traitements")).length, 1);
  assert.equal(requetes.some(({ texte }) => texte.includes("FROM geodata_terrain_fichiers")), false);
});
