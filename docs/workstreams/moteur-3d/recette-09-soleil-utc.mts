/**
 * Mission Dot 09 · qualification du réemploi F17 pour Studio.
 * À lancer avec : node --import tsx --test docs/workstreams/moteur-3d/recette-09-soleil-utc.mts
 * Témoin synthétique seulement : ne lit ni P.118 ni données d'un compte.
 * Script de recette, pas un nouveau contrat public ni un chemin de production.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { positionSoleil } from "../../../packages/sandbox-planche-model/src/soleil-l5.ts";
import { decalageSolaireUtc, instantsSolairesCivils, lireTableFuseauSolaire } from "../../../packages/sandbox-planche-model/src/fuseau-solaire-utc.ts";
import { tableFuseauSolaire } from "../../../apps/api/src/lib/fuseau-solaire.ts";

/** Chemin de l'application depuis F17 : table du serveur, puis son lecteur ; `null` si le fuseau n'est pas qualifié. */
const table = (fuseau: string, annee: number) => lireTableFuseauSolaire(tableFuseauSolaire(fuseau, annee), fuseau);

const zone = { id: "zone-temoin-synthetique", revision: 7, latitude: 33.6, longitude: -7.6 };

function dateUtc(d: Date) {
  return { annee: d.getUTCFullYear(), mois: d.getUTCMonth() + 1, jour: d.getUTCDate(),
    heure: d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600 };
}

function calculTemoin(instantIso: string, fuseau: string) {
  const instant = Date.parse(instantIso);
  if (!Number.isFinite(instant) || new Date(instant).toISOString() !== instantIso) throw new Error("Instant ISO UTC canonique requis");
  const date = dateUtc(new Date(instant));
  if (date.annee < 1901 || date.annee > 2099) throw new Error("Période démontrée par F17 dépassée");
  const lue = table(fuseau, date.annee);
  const decalage = lue && decalageSolaireUtc(lue, instant);
  if (decalage === null) throw new Error("Fuseau inconnu");
  const locale = dateUtc(new Date(instant + decalage * 60_000));
  const position = positionSoleil({ ...date, latitude: zone.latitude, longitude: zone.longitude, decalageMinutes: 0 });
  return { instantIso, fuseau, decalage, locale, position, zone: { id: zone.id, revision: zone.revision } };
}

const iso = (m: string) => `${m}:00.000Z`;

test("Changer le fuseau de lecture ne change ni les coordonnées solaires ni la révision", () => {
  const utc = calculTemoin(iso("2026-06-21T11:00"), "UTC");
  const legale = calculTemoin(utc.instantIso, "Africa/Casablanca");
  assert.equal(legale.locale.heure, 12);
  assert.equal(legale.decalage, 60);
  assert.deepEqual(legale.position, utc.position);
  assert.deepEqual(legale.zone, utc.zone);
});

test("Vérifier la concordance avec l'entrée civile F17 aux deux décalages", () => {
  for (const [s, heure, decalage] of [
    ["2026-02-14T11:00", 12, 60], ["2026-02-16T12:00", 12, 0],
    ["2026-03-21T12:00", 12, 0], ["2026-03-23T11:00", 12, 60],
  ] as const) {
    const r = calculTemoin(iso(s), "Africa/Casablanca");
    assert.equal(r.locale.heure, heure);
    assert.equal(r.decalage, decalage);
    const civil = positionSoleil({ ...r.locale, latitude: zone.latitude, longitude: zone.longitude, decalageMinutes: decalage });
    assert.ok(Math.abs(r.position.hauteur - civil.hauteur) < 1e-9);
    assert.ok(Math.abs(r.position.azimut - civil.azimut) < 1e-9);
  }
});

test("Deux instants d'une même heure locale repliée restent distincts", () => {
  const a = calculTemoin(iso("2026-02-15T01:30"), "Africa/Casablanca");
  const b = calculTemoin(iso("2026-02-15T02:30"), "Africa/Casablanca");
  assert.deepEqual(a.locale, b.locale);
  assert.deepEqual([a.decalage, b.decalage], [60, 0]);
  assert.notEqual(a.position.hauteur, b.position.hauteur);
});

test("Le saut de printemps supprime 02:30 local : aucun instant ne lui répond", () => {
  const avant = calculTemoin(iso("2026-03-22T01:30"), "Africa/Casablanca");
  const apres = calculTemoin(iso("2026-03-22T02:30"), "Africa/Casablanca");
  assert.deepEqual([avant.locale.heure, apres.locale.heure], [1.5, 3.5]);
  const lue = table("Africa/Casablanca", 2026);
  assert.ok(lue);
  assert.deepEqual(instantsSolairesCivils(lue, 2026, 3, 22, 2.5), []);
  // Repliée le 15.02 : deux instants.
  assert.deepEqual(instantsSolairesCivils(lue, 2026, 2, 15, 2.5)?.map((x) => x.minutes), [60, 0]);
});

test("Refuser une heure sans offset, une date corrigée silencieusement ou un fuseau inconnu", () => {
  assert.throws(() => calculTemoin("2026-03-22T02:30:00", "Africa/Casablanca"), /ISO UTC/);
  assert.throws(() => calculTemoin("2026-02-30T11:00:00.000Z", "Africa/Casablanca"), /ISO UTC/);
  assert.throws(() => calculTemoin(iso("2026-03-22T02:30"), "Inconnu"), /Fuseau inconnu/);
  assert.throws(() => calculTemoin(iso("2100-03-22T02:30"), "UTC"), /Période/);
});

test("Retour définitif du Maroc à GMT le 20.09.2026 : décalage réel de l'instant, jamais une valeur figée", () => {
  const [avant, retour, apres] = ["2026-09-19T11:00", "2026-09-21T12:00", "2026-12-21T12:00"].map((s) => calculTemoin(iso(s), "Africa/Casablanca"));
  assert.deepEqual([avant.decalage, retour.decalage, apres.decalage], [60, 0, 0]);
  for (const r of [avant, retour, apres]) assert.equal(r.locale.heure, 12);
  const fige = positionSoleil({ ...retour.locale, latitude: zone.latitude, longitude: zone.longitude, decalageMinutes: 60 });
  assert.ok(Math.abs(fige.azimut - retour.position.azimut) > 1);
});
