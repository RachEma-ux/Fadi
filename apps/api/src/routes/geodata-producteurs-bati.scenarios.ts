/**
 * PLA-477 et PLA-478 : plein et vide, morphologie, mesurés par PostGIS sur des bâtiments fictifs posés en mer. Une unité
 * vaut 0,00001° ; les aires attendues se comptent en unités carrées. Suite DB-3 geodata-producteurs-bati.test.ts.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import type { Pool } from "pg";
import { DROITS_IMPORT_PERSONNEL, type ResultatAnalyse } from "@parcours/geodata-model";
import { ferme } from "../lib/geodata/producteurs/contrat.js";
import { analysesDeLaZone, MOTIF_LECTURE } from "../lib/geodata/producteurs/index.js";
import { morphologie, MOTIFS_BATI, pleinVide } from "../lib/geodata/producteurs/morphologie.js";
import { lireZoneAnalyse } from "../lib/geodata/producteurs/zone.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
type Boite = readonly [x0: number, y0: number, x1: number, y1: number];
interface Options { couverture?: Boite; qualification?: string; synthetique?: boolean; exposees?: string[]; droits?: unknown; source?: string; publiee?: boolean }

/** Espace, zone de 200 × 200 unités et couches de bâtiments, à une longitude propre à chaque scénario. */
async function terrain(pool: Pool, rang: number) {
  const auteur = randomUUID(), espace = randomUUID(), zoneId = randomUUID(), x0 = -20 - rang - Math.floor(Math.random() * 90) / 100;
  const point = (x: number, y: number) => `${(x0 + x * 1e-5).toFixed(7)} ${(y * 1e-5).toFixed(7)}`;
  const anneau = ([a, b, c, d]: Boite) => `(${[[a, b], [c, b], [c, d], [a, d], [a, b]].map(([x, y]) => point(x!, y!)).join(",")})`;
  const polygone = (...boites: Boite[]) => `POLYGON(${boites.map(anneau).join(",")})`;
  await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [auteur, `${auteur}@example.invalid`]);
  await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, auteur]);
  await pool.query("INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom) VALUES ($1,$2,'zone','Bâti','dessin',ST_GeomFromText($3,4326))",
    [zoneId, espace, polygone([0, 0, 200, 200])]);
  const couche = async (batiments: string[], o: Options = {}) => {
    const version = randomUUID(), id = randomUUID(), source = o.source ?? randomUUID();
    await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1::text,$1::text,'Bâtiments fictifs','Essai','bati','Essai')
      ON CONFLICT DO NOTHING`, [source]);
    await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification,qualification_motif,
        qualification_decision,synthetique,emprise_couverte,emprise_couverte_base)
      VALUES ($1,$2,'Essai',$8,'Licence fictive','Producteur fictif',$3,'CRS84','preparation',$4,'Motif fictif de l’essai','D-GD-1',$5,
        ST_Multi(ST_GeomFromText($6,4326)),$7)`,
      [version, source, o.droits ?? DROITS_IMPORT_PERSONNEL, o.qualification ?? "qualifiee", o.synthetique ?? false, o.couverture ? polygone(o.couverture) : null, o.couverture ? "Emprise fictive" : null,
      (randomUUID() + randomUUID()).replaceAll("-", "")]);
    await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets,proprietes_exposees) VALUES ($1,$2,'Bâtiments','polygone',$3,$4::jsonb)`,
      [id, version, batiments.length, JSON.stringify(o.exposees ?? ["building"])]);
    for (const [i, b] of batiments.entries())
      await pool.query("INSERT INTO geodata_objets(couche_id,code,nom,proprietes,geom) VALUES ($1,$2,'',$3::jsonb,ST_GeomFromText($4,4326))", [id, `b${i}`, '{"building":"yes"}', b]);
    if (o.publiee !== false) await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [version]);
    return { id, source, version };
  };
  const lireZone = async () => {
    const zone = await lireZoneAnalyse(pool, espace, zoneId, 1);
    assert.ok(zone);
    return zone;
  };
  const mesurer = async () => {
    const zone = await lireZone();
    const [pv, mo] = await analysesDeLaZone({ ex: pool, stockage: null, zone, osm: { lire: async () => [] } }, [pleinVide, morphologie]);
    return { pv: pv!, mo: mo!, zone };
  };
  return { couche, lireZone, mesurer, polygone };
}

const valeur = (r: ResultatAnalyse, id: string) => r.rubriques.find((x) => x.id === id)?.valeur ?? null;
const motifs = (r: ResultatAnalyse) => [...new Set(r.rubriques.map((x) => x.motif))];
const proche = (obtenu: unknown, attendu: number, tolerance = 1e-4) =>
  assert.ok(typeof obtenu === "number" && Math.abs(obtenu - attendu) <= Math.max(1e-6, Math.abs(attendu) * tolerance), `${obtenu} au lieu de ${attendu}`);

export const scenariosBati: Scenario[] = [
  { nom: "cour, trou, contact, angle commun et bord de zone, sous une source complète", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 1);
    const { version } = await couche([
      p([20, 20, 40, 60]), p([40, 20, 60, 60]), // deux maisons mitoyennes
      p([60, 60, 80, 80]), // ne touche la seconde que par un angle
      p([100, 100, 160, 110]), p([100, 150, 160, 160]), p([100, 110, 110, 150]), p([150, 110, 160, 150]), // îlot autour d'une cour
      p([125, 125, 135, 135]), // bâtiment isolé dans la cour
      p([170, 20, 190, 40], [175, 25, 185, 35]), // bâtiment percé d'une cour
      p([190, 180, 210, 190]), // à cheval sur la limite de la zone
      p([210, 180, 230, 190]), // hors de la zone, accolé au précédent
    ], { couverture: [-50, -50, 300, 300] });
    const { pv, mo } = await mesurer();
    const unite = (valeur(pv, "emprise-batie") as number) / 4500; // 1 600 + 400 + 2 000 + 100 + 300 + 100 unités carrées
    proche(unite, 1.2364, 0.01); // 1,113 m × 1,106 m
    proche(valeur(pv, "part-batie"), 11.25);
    proche(valeur(pv, "surface-vide"), 35_500 * unite);
    proche(valeur(pv, "part-vide"), 88.75);
    assert.equal(valeur(pv, "part-couverte"), 100);
    assert.equal(valeur(pv, "cours"), 2);
    proche(valeur(pv, "surface-cours"), 1600 * unite); // 1 600 − 100, puis 100
    assert.equal(valeur(mo, "batiments"), 10);
    assert.equal(valeur(mo, "ensembles-batis"), 6);
    assert.equal(valeur(mo, "batiments-accoles"), 6);
    proche(valeur(mo, "plus-grand-ensemble"), 2000 * unite);
    proche(valeur(mo, "emprise-mediane"), 400 * unite);
    assert.deepEqual(pv.rubriques.flatMap((r) => r.manques), []);
    // Le plan : 200 unités de côté en mètres, six pleins dont deux percés, aucun bâtiment hors de la zone, rien d'inconnu.
    const plan = pv.dessin!;
    proche(plan.largeurM, 222.64, 1e-3);
    proche(plan.hauteurM, 221.15, 1e-3);
    assert.equal(plan.plein.match(/M/g)?.length, 8);
    const nombres = plan.plein.match(/-?[\d.]+/g)!.map(Number);
    assert.ok(Math.min(...nombres) >= 0 && Math.max(...nombres) <= Math.ceil(plan.largeurM));
    assert.deepEqual([plan.couverture, plan.inconnu, mo.dessin], ["entière", "", undefined]);
    assert.deepEqual([pv.methode, mo.methode], [{ id: "bati-plein-vide", version: "1" }, { id: "bati-morphologie", version: "1" }]);
    for (const r of [...pv.rubriques, ...mo.rubriques]) assert.equal(r.sources[0]?.version, version);
  } },

  { nom: "une superposition compte une fois ; deux bâtiments séparés de 10 cm sont distincts", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 2);
    await couche([p([20, 20, 60, 60]), p([40, 20, 80, 60]), p([100, 20, 120, 40]), p([120.09, 20, 140, 40])], { couverture: [0, 0, 200, 200] });
    const { pv, mo } = await mesurer();
    proche(valeur(pv, "part-batie"), (100 * (2400 + 400 + 398.2)) / 40_000);
    assert.equal(valeur(mo, "batiments"), 4);
    assert.equal(valeur(mo, "ensembles-batis"), 3);
    assert.equal(valeur(mo, "batiments-accoles"), 2);
  } },

  { nom: "sans couverture déclarée, l'absence de bâtiment n'est jamais un vide", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 3);
    await couche([p([20, 20, 60, 60], [30, 30, 50, 50])]);
    const { pv, mo } = await mesurer();
    assert.ok((valeur(pv, "emprise-batie") as number) > 0);
    for (const id of ["part-couverte", "part-batie", "surface-vide", "part-vide", "cours", "surface-cours"]) {
      const r = pv.rubriques.find((x) => x.id === id);
      assert.deepEqual([r?.valeur, r?.motif], [null, MOTIFS_BATI.couverture], id);
    }
    assert.equal(pv.rubriques[0]!.manques.length, 1);
    // Toute la zone est dessinée comme inconnue, jamais comme vide.
    assert.equal(pv.dessin?.couverture, "non déclarée");
    assert.equal(pv.dessin?.inconnu, pv.dessin?.zone);
    assert.equal(valeur(mo, "batiments"), 1);
    assert.equal(mo.rubriques[0]!.manques.length, 1);
  } },

  { nom: "couverture partielle : dite, et une cour à cheval sur sa limite n'est pas comptée", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 4);
    await couche([p([20, 20, 60, 60], [30, 30, 50, 50]), p([80, 20, 120, 60], [90, 30, 110, 50])], { couverture: [-10, -10, 100, 210] });
    const { pv, mo } = await mesurer();
    proche(valeur(pv, "part-couverte"), 50);
    proche(valeur(pv, "part-batie"), (100 * (1200 + 600)) / 20_000);
    assert.equal(valeur(pv, "cours"), 1);
    assert.match(pv.rubriques[0]!.manques[0]!, /^Couverture partielle/);
    const [x0, x1] = [Math.min, Math.max].map((f) => f(...[...pv.dessin!.inconnu.matchAll(/([\d.]+) -?[\d.]+/g)].map((n) => Number(n[1]))));
    proche(x0, pv.dessin!.largeurM / 2, 1e-3);
    proche(x1, pv.dessin!.largeurM, 1e-3);
    proche(valeur(mo, "part-couverte"), 50);
    assert.match(mo.rubriques[0]!.manques[0]!, /^Couverture partielle/);
  } },

  { nom: "zone couverte sans bâtiment : zéro mesuré et aucune morphologie", executer: async (pool) => {
    const { couche, mesurer } = await terrain(pool, 5);
    await couche([], { couverture: [0, 0, 200, 200] });
    const { pv, mo } = await mesurer();
    assert.equal(valeur(pv, "emprise-batie"), 0);
    assert.equal(valeur(pv, "part-vide"), 100);
    assert.equal(valeur(pv, "cours"), 0);
    assert.deepEqual(motifs(mo), [MOTIFS_BATI.aucun]);
  } },

  { nom: "seule une source réelle, qualifiée, publiée, bâtie et autorisée est lue ; la dernière version gagne", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 6);
    const maison = [p([20, 20, 40, 40])], couverture: Boite = [0, 0, 200, 200];
    for (const o of [{ qualification: "provisoire" }, { synthetique: true }, { exposees: ["natural"] }, { publiee: false },
      { droits: { ...DROITS_IMPORT_PERSONNEL, calcul: "refuse" } }, { couverture: [300, 0, 400, 200] as Boite }]) await couche(maison, { couverture, ...o });
    const ferme = await mesurer();
    assert.deepEqual([motifs(ferme.pv), motifs(ferme.mo)], [[MOTIFS_BATI.source], [MOTIFS_BATI.source]]);
    const { source } = await couche([...maison, p([60, 20, 80, 40])], { couverture });
    assert.equal(valeur((await mesurer()).mo, "batiments"), 2);
    const recente = await couche(maison, { couverture, source });
    const { mo } = await mesurer();
    assert.equal(valeur(mo, "batiments"), 1);
    assert.equal(mo.rubriques[0]!.sources[0]!.version, recente.version);
  } },

  { nom: "un contour invalide ferme les deux fiches au lieu d'être oublié", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 7);
    const croise = p([20, 20, 40, 40]).replace(/\(\((.*?),(.*?),(.*?),(.*?),(.*?)\)\)/, "(($1,$3,$2,$4,$5))");
    await couche([p([60, 20, 80, 40]), croise], { couverture: [0, 0, 200, 200] });
    const { pv, mo } = await mesurer();
    assert.deepEqual([motifs(pv), motifs(mo)], [[MOTIFS_BATI.geometrie], [MOTIFS_BATI.geometrie]]);
  } },

  { nom: "une couverture qui ne touche la zone que par un bord ne passe pas devant une couche qui y a des bâtiments", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 8);
    const { version } = await couche([p([20, 20, 40, 40])]);
    await couche([p([210, 20, 230, 40])], { couverture: [200, 0, 400, 200] });
    const { pv, mo } = await mesurer();
    assert.equal(pv.rubriques[0]!.sources[0]?.version, version);
    assert.equal(valeur(mo, "batiments"), 1);
  } },

  { nom: "trop de bâtiments superposés : la morphologie le dit au lieu de comparer chaque paire", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 9);
    await couche(Array.from({ length: 449 }, (_, i) => p([20 + i / 10, 20, 120 + i / 10, 120])), { couverture: [0, 0, 200, 200] });
    const { pv, mo } = await mesurer();
    assert.deepEqual(motifs(mo), [MOTIFS_BATI.voisins]);
    assert.equal(valeur(pv, "part-couverte"), 100);
  } },

  { nom: "dans le calcul borné, les fiches lues sont les mêmes ; navigateur parti, rien n'est rendu", executer: async (pool) => {
    const { couche, mesurer, polygone: p } = await terrain(pool, 10);
    await couche([p([20, 20, 40, 40])], { couverture: [0, 0, 200, 200] });
    const { pv, mo, zone } = await mesurer();
    const { calculBorne } = await import("../lib/geodata/calcul-borne.js");
    const reponse = Object.assign(new EventEmitter(), { destroyed: false });
    // La panne suit une lecture réussie : DB-3 détruit la session dès qu'une requête est refusée. Le retour au point de
    // reprise après une requête refusée est tenu par producteurs.test.ts (« calcul borné : une fiche en échec… »).
    const enPanne = { ...pleinVide, lire: async (l: Parameters<typeof pleinVide.lire>[0]): Promise<ResultatAnalyse> => { await l.ex.query("SELECT 1"); throw new Error("panne voulue"); } };
    const lire = () => calculBorne(randomUUID(), reponse, (client) =>
      analysesDeLaZone({ ex: client as unknown as Pool, stockage: null, zone, osm: { lire: async () => [] } }, [enPanne, pleinVide, morphologie], client));
    const issue = await lire();
    assert.ok(issue.etat === "fait", issue.etat);
    assert.deepEqual(issue.valeur, [ferme(pleinVide.analyse, MOTIF_LECTURE), pv, mo]);
    reponse.destroyed = true;
    assert.deepEqual(await lire(), { etat: "abandonne" });
  } },

  { nom: "navigateur parti entre deux requêtes d'un calcul : la base laisserait passer la suivante, elle n'est pas envoyée", executer: async () => {
    const { calculBorne } = await import("../lib/geodata/calcul-borne.js");
    const reponse = Object.assign(new EventEmitter(), { destroyed: false });
    let menees = 0;
    const issue = await calculBorne(randomUUID(), reponse, async (client) => {
      await client.query("SELECT 1"); menees++;
      reponse.emit("close");
      // L'annulation arrive en base pendant que la connexion n'exécute rien : PostgreSQL l'oublie.
      await new Promise((suite) => setTimeout(suite, 300));
      await client.query("SELECT 2"); menees++;
    });
    assert.deepEqual(issue, { etat: "abandonne" });
    assert.equal(menees, 1);
  } },

  { nom: "4 500 bâtiments noyés dans une grande table sont mesurés dans le délai, par l'index", executer: async (pool) => {
    const { couche, lireZone } = await terrain(pool, 11);
    // Zone de 200 unités : 67 rangées de 67 maisons accolées ; plus loin, neuf fois plus d'objets d'une autre couche.
    const grille = (id: string, n: number, x: number, y: number) => pool.query(`INSERT INTO geodata_objets(couche_id,code,nom,proprietes,geom)
      SELECT $1,'g'||i||'_'||j,'','{"building":"yes"}',ST_MakeEnvelope($3::float8+i*2.9e-5,$4::float8+j*2.9e-5,$3::float8+(i+1)*2.9e-5,$4::float8+(j+1)*2.9e-5,4326)
      FROM generate_series(0,$2::int-1) i, generate_series(0,$2::int-1) j`, [id, n, x, y]);
    const bati = await couche([], { couverture: [0, 0, 200, 200], publiee: false }), autre = await couche([], { publiee: false });
    const { rows: [z] } = await pool.query("SELECT ST_XMin(emprise_couverte) AS x, ST_YMin(emprise_couverte) AS y FROM geodata_versions WHERE id=$1", [bati.version]);
    await grille(bati.id, 67, z.x, z.y);
    await grille(autre.id, 201, z.x, z.y + 10);
    await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [bati.version]);
    const { calculBorne } = await import("../lib/geodata/calcul-borne.js");
    const zone = await lireZone();
    const issue = await calculBorne(randomUUID(), Object.assign(new EventEmitter(), { destroyed: false }), async (client) => {
      // Réglages et plan lus juste avant la mesure : un temps dépendrait des statistiques de la base.
      const lireReglages = async () => (await client.query("SELECT current_setting('enable_nestloop') || ' ' || current_setting('enable_seqscan') AS v")).rows[0].v as string;
      let plan = "", pendant = "";
      const ex = { query: async (sql: string, valeurs?: unknown[]) => {
        if (sql.includes("voisins AS MATERIALIZED")) {
          pendant = await lireReglages();
          plan = (await client.query(`EXPLAIN ${sql}`, valeurs)).rows.map((l) => l["QUERY PLAN"]).join("\n");
        }
        return client.query(sql, valeurs);
      } };
      const [mo] = await analysesDeLaZone({ ex: ex as unknown as Pool, stockage: null, zone, osm: { lire: async () => [] } }, [morphologie], client);
      return { mo: mo!, plan, pendant, apres: await lireReglages() };
    });
    assert.ok(issue.etat === "fait", issue.etat);
    assert.equal(valeur(issue.valeur.mo, "batiments"), 4489);
    assert.equal(valeur(issue.valeur.mo, "ensembles-batis"), 1);
    assert.match(issue.valeur.plan, /Index Scan .*on geodata_objets k|Bitmap Heap Scan on geodata_objets k/, "voisins cherchés par l'index");
    assert.doesNotMatch(issue.valeur.plan, /Seq Scan on geodata_objets/, "jamais toute la table par bâtiment");
    assert.equal(issue.valeur.pendant, "off off", "sans la seconde, la lecture entière de la table vaut l'index");
    assert.equal(issue.valeur.apres, "on on", "réglages rendus après la mesure");
  } },
];
