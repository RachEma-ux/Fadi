import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { adresseAEssayer, adressePrivee, cibleLocale, essayerRegistre, essayerSource } from "./essayer-registre.mjs";

const publique = async () => [{ address: "203.0.113.7", family: 4 }];

const reponse = (resultat, extra = {}) => async ({ id, adresse }) => ({ source: id, adresse, essayeLe: "2026-01-02T03:04:05.000Z", resultat, ...extra });

test("l'adresse d'accès passe avant la page documentaire ; une adresse illisible n'est jamais essayée", () => {
  assert.deepEqual(adresseAEssayer({ acces: "Téléchargement https://exemple.test/fichier.csv (audit)", url_documentaire: "https://exemple.test/doc" }),
    { origine: "acces", adresse: "https://exemple.test/fichier.csv" });
  assert.deepEqual(adresseAEssayer({ acces: "Portail", url_documentaire: "https://exemple.test/doc" }), { origine: "documentaire", adresse: "https://exemple.test/doc" });
  assert.equal(adresseAEssayer({ url_documentaire: "https://exemple.test/?cle=x" }).origine, null);
  assert.equal(adresseAEssayer({ url_documentaire: "http://exemple.test/" }).origine, null);
  assert.match(adresseAEssayer({}).motif, /Aucune adresse/);
});

test("une redirection https est suivie et notée ; au-delà de trois, la source reste « non vérifiée »", async () => {
  let n = 0;
  const essayer = async ({ id, adresse }) => (++n <= 4
    ? { source: id, adresse, resultat: "refuse", statutHttp: 301, redirection: `https://exemple.test/${n}` }
    : assert.fail("pas plus de quatre lectures"));
  const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/0" }, { essayer, resoudre: publique });
  assert.deepEqual([r.chemin.length, r.resultat, r.motif], [4, "non-verifiee", "Plus de 3 redirections : non suivie."]);
  const suivie = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/0" }, { resoudre: publique,
    essayer: async ({ id, adresse }) => (adresse.endsWith("/0") ? { source: id, resultat: "refuse", statutHttp: 302, redirection: "https://exemple.test/doc" } : { source: id, adresse, resultat: "joignable", statutHttp: 200 }) });
  assert.deepEqual([suivie.resultat, suivie.chemin.map((c) => c.statutHttp)], ["joignable", [302, 200]]);
});

test("une redirection à paramètres ou en http n'est pas suivie ; ses paramètres ne sont jamais écrits", async () => {
  for (const cible of ["https://exemple.test/connexion?jeton=secret", "http://exemple.test/doc"]) {
    const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { resoudre: publique,
      essayer: async ({ id, adresse }) => (adresse === "https://exemple.test/" ? { source: id, adresse, resultat: "refuse", statutHttp: 302, redirection: cible } : assert.fail("non suivie")) });
    assert.equal(r.resultat, "non-verifiee");
    assert.match(r.motif, /non https, ou avec identifiant ou paramètres : non suivie/);
    assert.ok(!JSON.stringify(r).includes("jeton"), "aucun paramètre au rapport");
  }
});

test("aucune cible du réseau local, adresse écrite ou nom résolu, au départ comme à chaque saut", async () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"])
    assert.ok(adressePrivee(ip), ip);
  for (const ip of ["203.0.113.7", "8.8.8.8", "2001:4860::8888", "172.32.0.1"]) assert.ok(!adressePrivee(ip), ip);
  assert.ok(await cibleLocale("https://[::1]/"));
  assert.ok(await cibleLocale("https://interne.exemple.test/", async () => [{ address: "10.0.0.5", family: 4 }]));
  assert.ok(!(await cibleLocale("https://exemple.test/", publique)));
  const depart = await essayerSource({ id: "S", url_documentaire: "https://127.0.0.1/" }, { essayer: async () => assert.fail("aucun appel") });
  assert.deepEqual([depart.resultat, depart.motif], ["non-verifiee", "Adresse du réseau local : non essayée."]);
  const resoudre = async (h) => [{ address: h === "interne.exemple.test" ? "192.168.0.2" : "203.0.113.7", family: 4 }];
  const saut = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { resoudre,
    essayer: async ({ id, adresse }) => (adresse === "https://exemple.test/" ? { source: id, adresse, resultat: "refuse", statutHttp: 302, redirection: "https://interne.exemple.test/admin" } : assert.fail("non suivie")) });
  assert.deepEqual([saut.resultat, saut.motif, saut.chemin.length], ["non-verifiee", "Redirigée vers une adresse du réseau local : non suivie.", 1]);
});

test("derrière un proxy, une adresse injoignable reste « non vérifiée » ; sans adresse, rien n'est appelé", async () => {
  const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { essayer: reponse("injoignable", { motif: "0" }), derriereProxy: true, resoudre: publique });
  assert.deepEqual([r.resultat, r.motif], ["non-verifiee", "Réseau de l'essai filtré (proxy) : 0."]);
  const sansProxy = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { essayer: reponse("injoignable", { motif: "ENOTFOUND" }), resoudre: publique });
  assert.equal(sansProxy.resultat, "injoignable");
  const rien = await essayerSource({ id: "S" }, { essayer: async () => assert.fail("aucun appel") });
  assert.equal(rien.resultat, "non-verifiee");
});

test("le registre entier : une ligne par source, comptes par résultat", async () => {
  const { sources } = JSON.parse(readFileSync(new URL("../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url), "utf8"));
  const r = await essayerRegistre(sources, { essayer: reponse("joignable", { statutHttp: 200 }), resoudre: publique });
  assert.equal(r.resultats.length, sources.length);
  assert.deepEqual(r.resultats.map((x) => x.source), sources.map((s) => s.id));
  assert.equal(Object.values(r.compte).reduce((a, b) => a + b, 0), sources.length);
  assert.ok((r.compte["non-verifiee"] ?? 0) > 0, "les sources sans adresse lisible restent non vérifiées");
});

test("des écritures IPv6 équivalentes respectent la même règle IPv4", () => {
  for (const ip of ["::ffff:10.0.0.1", "::FFFF:a00:1", "0:0:0:0:0:ffff:0a00:0001"]) assert.ok(adressePrivee(ip), ip);
  for (const ip of ["::ffff:203.0.113.7", "0:0:0:0:0:ffff:cb00:7107"]) assert.ok(!adressePrivee(ip), ip);
});

test("une destination non résolue ou un ensemble partiellement local ne sont pas essayés", async () => {
  const source = { id: "S", url_documentaire: "https://exemple.test/" };
  const essayer = async () => assert.fail("aucune lecture");
  const vide = await essayerSource(source, { essayer, resoudre: async () => [] });
  assert.deepEqual([vide.resultat, vide.motif, vide.chemin.length], ["non-verifiee", "Adresse non résolue : non essayée.", 0]);
  const mixte = await essayerSource(source, { essayer, resoudre: async () => [
    { address: "203.0.113.7", family: 4 }, { address: "0:0:0:0:0:ffff:0a00:0001", family: 6 },
  ] });
  assert.deepEqual([mixte.resultat, mixte.motif, mixte.chemin.length], ["non-verifiee", "Adresse du réseau local : non essayée.", 0]);
});

test("un saut est vérifié à nouveau et une résolution indisponible arrête la redirection", async () => {
  const resolus = [], lectures = [];
  const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, {
    resoudre: async (hote) => {
      resolus.push(hote);
      if (resolus.length === 1) return publique();
      throw Error("résolution indisponible");
    },
    essayer: async ({ id, adresse }) => {
      lectures.push(adresse);
      return { source: id, adresse, statutHttp: 302, resultat: "refuse", redirection: "https://exemple.test/suite" };
    },
  });
  assert.deepEqual(resolus, ["exemple.test", "exemple.test"]);
  assert.deepEqual(lectures, ["https://exemple.test/"]);
  assert.deepEqual([r.resultat, r.motif, r.chemin.length], ["non-verifiee", "Adresse de redirection non résolue : non suivie.", 1]);
});

test("la commande refuse un identifiant inconnu avec le code 2 sans produire de rapport", () => {
  const dossier = mkdtempSync(join(tmpdir(), "fadi-geodata-"));
  const sortie = join(dossier, "rapport.json");
  const inconnu = "__source-inconnue-gws-510__";
  try {
    const commande = fileURLToPath(new URL("./essayer-registre.mjs", import.meta.url));
    // DER-COMPUTE n'a pas d'adresse d'essai : même en cas de régression, ce test reste hors réseau.
    const r = spawnSync(process.execPath, [commande, "--seulement", `DER-COMPUTE,${inconnu}`, "--sortie", sortie],
      { encoding: "utf8", timeout: 5_000 });
    assert.ifError(r.error);
    assert.equal(r.status, 2);
    assert.ok(r.stderr.includes(inconnu), r.stderr);
    assert.equal(r.stdout, "");
    assert.equal(existsSync(sortie), false);
  } finally { rmSync(dossier, { recursive: true, force: true }); }
});

test("une IPv4 portée par une adresse IPv6 est jugée comme cette IPv4", () => {
  for (const ip of ["::ffff:127.0.0.1", "::ffff:7f00:1", "64:ff9b::127.0.0.1", "64:ff9b::a9fe:a9fe", "64:ff9b::1", "64:ff9b::"]) assert.equal(adressePrivee(ip), true, ip);
  for (const ip of ["64:ff9b::93.184.216.34", "::ffff:93.184.216.34", "2606:2800:220:1::1"]) assert.equal(adressePrivee(ip), false, ip);
});
