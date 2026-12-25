import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { adresseAEssayer, essayerRegistre, essayerSource } from "./essayer-registre.mjs";

const reponse = (resultat, extra = {}) => async ({ id, adresse }) => ({ source: id, adresse, essayeLe: "2026-01-02T03:04:05.000Z", resultat, ...extra });

test("l'adresse d'accès passe avant la page documentaire ; une adresse illisible n'est jamais essayée", () => {
  assert.deepEqual(adresseAEssayer({ acces: "Téléchargement https://exemple.test/fichier.csv (audit)", url_documentaire: "https://exemple.test/doc" }),
    { origine: "acces", adresse: "https://exemple.test/fichier.csv" });
  assert.deepEqual(adresseAEssayer({ acces: "Portail", url_documentaire: "https://exemple.test/doc" }), { origine: "documentaire", adresse: "https://exemple.test/doc" });
  assert.equal(adresseAEssayer({ url_documentaire: "https://exemple.test/?cle=x" }).origine, null);
  assert.equal(adresseAEssayer({ url_documentaire: "http://exemple.test/" }).origine, null);
  assert.match(adresseAEssayer({}).motif, /Aucune adresse/);
});

test("une redirection https est suivie et notée ; au-delà de trois, le dernier état est rendu", async () => {
  let n = 0;
  const essayer = async ({ id, adresse }) => (++n <= 4
    ? { source: id, adresse, resultat: "refuse", statutHttp: 301, redirection: `https://exemple.test/${n}` }
    : assert.fail("pas plus de quatre lectures"));
  const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/0" }, { essayer });
  assert.equal(r.chemin.length, 4);
  assert.equal(r.resultat, "refuse");
  const suivie = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/0" }, {
    essayer: async ({ id, adresse }) => (adresse.endsWith("/0") ? { source: id, resultat: "refuse", statutHttp: 302, redirection: "https://exemple.test/doc" } : { source: id, adresse, resultat: "joignable", statutHttp: 200 }) });
  assert.deepEqual([suivie.resultat, suivie.chemin.map((c) => c.statutHttp)], ["joignable", [302, 200]]);
});

test("derrière un proxy, une adresse injoignable reste « non vérifiée » ; sans adresse, rien n'est appelé", async () => {
  const r = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { essayer: reponse("injoignable", { motif: "0" }), derriereProxy: true });
  assert.deepEqual([r.resultat, r.motif], ["non-verifiee", "Réseau de l'essai filtré (proxy) : 0."]);
  const sansProxy = await essayerSource({ id: "S", url_documentaire: "https://exemple.test/" }, { essayer: reponse("injoignable", { motif: "ENOTFOUND" }) });
  assert.equal(sansProxy.resultat, "injoignable");
  const rien = await essayerSource({ id: "S" }, { essayer: async () => assert.fail("aucun appel") });
  assert.equal(rien.resultat, "non-verifiee");
});

test("le registre entier : une ligne par source, comptes par résultat", async () => {
  const { sources } = JSON.parse(readFileSync(new URL("../../docs/geodata/sources/registre/registre-universel-v2.json", import.meta.url), "utf8"));
  const r = await essayerRegistre(sources, { essayer: reponse("joignable", { statutHttp: 200 }) });
  assert.equal(r.resultats.length, sources.length);
  assert.deepEqual(r.resultats.map((x) => x.source), sources.map((s) => s.id));
  assert.equal(Object.values(r.compte).reduce((a, b) => a + b, 0), sources.length);
  assert.ok((r.compte["non-verifiee"] ?? 0) > 0, "les sources sans adresse lisible restent non vérifiées");
});
