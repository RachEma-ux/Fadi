/**
 * GEO-OSM · cache par espace (décision du coordinateur, 22.12.2026) : une maille lue par un espace n'est ni servie ni
 * signalée à un autre. Témoin à deux comptes, dont un avec un site privé : B lit le bloc anonymisé de son site privé
 * (geste explicite) ; pour A, chaque écran dit exactement ce qu'il dit à un troisième compte C qui n'a jamais rien lu :
 * état des mailles, compteur du jour, entrée de catalogue, refus 409 de la Planche. Routes réelles sur un port local
 * éphémère, identité injectée à la frontière d'authentification, rôle applicatif ; réponses Overpass synthétiques,
 * transport simulé (aucun appel réseau). Le journal des requêtes reste en base (ajout seul, 30 jours).
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Pool } from "pg";
import { blocAnonymise } from "@parcours/geodata-model";
import { espacePersonnel } from "../lib/geodata/acces.js";
import { ficheOsm, lireMaillesOsm, type TransportOsm } from "../lib/geodata/osm-emprise.js";
import { maillesLues, stockagePg } from "../lib/geodata/osm-emprise-pg.js";
import { entreesCatalogueOsm, osmEmpriseRouter } from "./geodata/osm-emprise.js";
import { objetsEmpriseRouter } from "./geodata/objets-emprise.js";
import { compterObjets } from "./geodata/jeux-contexte.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };

/** Réponse Overpass synthétique : une voie primaire dans la maille demandée. */
const transport = (async (_url: string, init: { body: string }) => {
  const [s, o, n, e] = /\(([-\d.]+,[-\d.]+,[-\d.]+,[-\d.]+)\)/.exec(decodeURIComponent(init.body))![1]!.split(",").map(Number) as [number, number, number, number];
  return new Response(JSON.stringify({ osm3s: { timestamp_osm_base: "2026-12-22T03:00:00Z" }, elements: [
    { type: "way", id: Math.round(o * 1000), tags: { highway: "primary" }, geometry: [{ lon: o + 0.001, lat: s + 0.005 }, { lon: e - 0.001, lat: n - 0.005 }] },
  ] }), { status: 200 });
}) as unknown as TransportOsm;

/** Emprise synthétique d'un site privé (aucun site réel). */
const VUE = [-7.3253, 33.7035, -7.3140, 33.7130] as const;

async function temoin(pool: Pool) {
  const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
  for (const id of [a, b, c]) await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, `${id}@example.invalid`]);
  const serveur = express().use((req, _res, next) => {
    const t = req.get("X-Temoin"); (req as unknown as { user: { id: string } }).user = { id: t === "b" ? b : t === "c" ? c : a }; next();
  }).use(osmEmpriseRouter).use(objetsEmpriseRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const port = (serveur.address() as AddressInfo).port;
  const appel = async (qui: "a" | "b" | "c", chemin: string) => {
    const r = await fetch(`http://127.0.0.1:${port}${chemin}`, { headers: { "X-Temoin": qui } });
    return { status: r.status, corps: await r.json() as Record<string, any> };
  };
  try {
    const [ea, eb, ec] = [await espacePersonnel(a), await espacePersonnel(b), await espacePersonnel(c)];
    const bloc = blocAnonymise(VUE).mailles;
    // B : site privé actif, geste explicite « lire le bloc anonymisé » (le chemin de la route, transport simulé).
    const lu = await lireMaillesOsm("voirie", bloc, { mode: "bloc", sitePriveActif: true, fiche: ficheOsm(), stockage: stockagePg(eb.id),
      fournisseur: { url: "https://overpass.private.coffee/api/interpreter", budgetJour: 50 }, transport });
    assert.ok(lu.etats.every((e) => e.etat === "lue"), "B a lu son bloc");

    const bbox = VUE.join(",");
    const [ra, rb, rc] = [await appel("a", `/osm/voirie/mailles?bbox=${bbox}`), await appel("b", `/osm/voirie/mailles?bbox=${bbox}`), await appel("c", `/osm/voirie/mailles?bbox=${bbox}`)];
    // B voit ses mailles en cache et son compteur.
    assert.ok((rb.corps["mailles"] as { etat: string }[]).every((m) => m.etat !== "non-evaluee"), "B : mailles servies");
    assert.equal(rb.corps["budget"].faites, bloc.length);
    // A : même réponse, octet pour octet, que C qui n'a jamais rien lu (état, motif, date, objets, compteur).
    assert.equal(ra.status, 200, JSON.stringify(ra).slice(0, 400));
    assert.deepEqual(ra.corps, rc.corps, "A voit les mailles lues par B comme des mailles jamais lues");
    assert.ok((ra.corps["mailles"] as { etat: string; lueLe?: unknown; cache?: unknown }[]).every((m) => m.etat === "non-evaluee" && !m.lueLe && !m.cache));
    assert.equal(ra.corps["budget"].faites, 0, "le compteur de A ne compte pas les requêtes de B");
    assert.equal(ra.corps["objets"].features.length, 0);

    // Catalogue : aucune emprise des mailles de B dans le catalogue de A.
    assert.deepEqual(await maillesLues(ea.id, "voirie"), []);
    assert.deepEqual(await entreesCatalogueOsm(ea.id), await entreesCatalogueOsm(ec.id));
    assert.ok((await entreesCatalogueOsm(eb.id)).length > 0, "B a son entrée de catalogue");

    // Planche : le refus 409 de A liste les mêmes mailles à lire que celui de C ; B reçoit les objets.
    const planche = `/couches/osm-emprise-voirie/objets-emprise?version=osm-emprise-voirie-lecture&bbox=${[-7.319, 33.704, -7.315, 33.712].join(",")}`;
    const [pa, pb, pc] = [await appel("a", planche), await appel("b", planche), await appel("c", planche)];
    assert.equal(pa.status, 409);
    assert.deepEqual(pa, pc);
    assert.equal(pb.status, 200, JSON.stringify(pb).slice(0, 400));

    // T12-2, compte d'une couche pour un jeu de contexte : même règle. Pour A, les mailles lues par B sont « non lues »
    // (non évalué, motif maille-non-lue), comme pour C ; B a son compte.
    const v = { id: "osm-emprise-voirie", version: "osm-emprise-voirie-lecture" };
    const emprisePlanche = [-7.319, 33.704, -7.315, 33.712] as const;
    const [ca, cb, cc] = [await compterObjets(a, v.id, v.version, emprisePlanche, null), await compterObjets(b, v.id, v.version, emprisePlanche, null),
      await compterObjets(c, v.id, v.version, emprisePlanche, null)];
    assert.deepEqual([(ca as { etat: string }).etat, (ca as { motif?: string }).motif], ["non-evalue", "maille-non-lue"]);
    assert.deepEqual(ca, cc);
    assert.equal((cb as { etat: string }).etat, "compte", JSON.stringify(cb));
  } finally {
    serveur.close();
    // Les mailles partent avec l'espace (clé étrangère) ; le journal reste (ajout seul, 30 jours).
    // Identifiants relevés avant : relus après l'effacement par une jointure, ils ne trouvaient plus rien (X-267).
    const ids = (await pool.query<{ id: string }>("SELECT id FROM geodata_espaces WHERE proprietaire_id = ANY($1)", [[a, b, c]])).rows.map((e) => e.id);
    const mailles = async () => Number((await pool.query<{ n: string }>("SELECT count(*) AS n FROM geodata_osm_mailles WHERE espace_id = ANY($1)", [ids])).rows[0]!.n);
    const avant = await mailles();
    for (const id of [a, b, c]) await pool.query("DELETE FROM geodata_espaces WHERE proprietaire_id = $1", [id]);
    const apres = await mailles();
    await pool.query("DELETE FROM users WHERE id = ANY($1)", [[a, b, c]]);
    assert.deepEqual([ids.length, avant > 0, apres], [3, true, 0], "les mailles partent avec leur espace");
  }
}

export const scenariosOsmEspaces: Scenario[] = [
  { nom: "une maille lue par un espace (site privé, bloc) est, pour un autre espace, exactement une maille jamais lue", executer: temoin },
];
