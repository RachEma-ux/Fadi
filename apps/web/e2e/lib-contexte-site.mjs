/**
 * Jeu entièrement synthétique du contexte d'un site, réservé aux bases jetables : mailles OpenStreetMap déjà lues par l'espace,
 * sources publiées rattachées au registre, réseau et équipements reliés. Tout est en mer, sans rapport avec un site.
 */
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";

const DROITS = Object.fromEntries(["consultation", "stockage", "calcul", "tuiles", "commercial", "partage", "telechargement", "export"].map((d) => [d, "autorise"]));
const M = 1 / 111_320;

export async function preparerContexte({ courriel, centre: [lon, lat] }) {
  assert.equal(process.env.FADI_RECETTE_JETABLE, "oui");
  const { pool } = await import("../../api/src/db/client.ts");
  const { stockagePg } = await import("../../api/src/lib/geodata/osm-emprise-pg.ts");
  const { ficheOsm } = await import("../../api/src/lib/geodata/osm-emprise.ts");
  const { mailleDuPoint } = await import("@parcours/geodata-model");
  const m = M / Math.cos(lat * Math.PI / 180);
  const p = (x, y) => [lon + x * m, lat + y * M];
  const ligne = (...pts) => ({ type: "LineString", coordinates: pts.map(([x, y]) => p(x, y)) });
  const carre = (x, y, c) => ({ type: "Polygon", coordinates: [[p(x, y), p(x + c, y), p(x + c, y + c), p(x, y + c), p(x, y)]] });
  const point = (x, y) => ({ type: "Point", coordinates: p(x, y) });
  try {
    const { rows: [espace] } = await pool.query(`SELECT e.id FROM geodata_espaces e JOIN users u ON u.id = e.proprietaire_id WHERE u.email = $1`, [courriel]);
    const fiche = ficheOsm();
    assert.equal(fiche.etat, "valide");
    const lire = (couche, objets) => stockagePg(espace.id).ecrireLue(couche, mailleDuPoint(lon, lat),
      { etat: "lue", baseOsm: "2026-12-24T03:00:00.000Z", ecartes: 0, objets }, new Date(), fiche.empreinte);
    /** Voies : 200 m et 100 m dans la zone de 200 m de côté, une voie sans catégorie, une valeur hors liste, une voie dehors. */
    const lireVoirie = () => lire("voirie", [
      { code: "w1", geometrie: ligne([-300, 0], [300, 0]), proprietes: { highway: "residential", name: "Rue témoin" } },
      { code: "w2", geometrie: ligne([0, 0], [0, 300]), proprietes: { highway: "tertiary" } },
      { code: "w3", geometrie: ligne([-50, -50], [-50, -80]), proprietes: { highway: "road" } },
      { code: "w4", geometrie: ligne([50, -50], [50, -70]), proprietes: { highway: "valeur-hors-liste" } },
      { code: "w5", geometrie: ligne([200, 200], [250, 200]), proprietes: { highway: "service" } }]);
    const lireBati = () => lire("bati", [
      { code: "b1", geometrie: carre(-60, 10, 20), proprietes: { building: "yes" } },
      { code: "b2", geometrie: carre(20, 10, 10), proprietes: { building: "house" } },
      { code: "b3", geometrie: carre(40, 10, 10), proprietes: { building: "house" } },
      { code: "b4", geometrie: carre(95, -40, 10), proprietes: { building: "retail" } }]);
    /** Publie une source synthétique ; `couvre` : emprise couverte déclarée, en mètres autour du centre. */
    const publier = async ({ cle, titre, type, exposees = [], objets, sousFamille = null, couvre = null }) => {
      const id = `${cle}-${randomUUID().slice(0, 8)}`;
      await pool.query("INSERT INTO geodata_sources (id, cle, titre, producteur, theme, couverture) VALUES ($1, $2, $3, 'Producteur témoin', 'contexte', 'Mer')", [id, cle, titre]);
      await pool.query(`INSERT INTO geodata_versions (id, source_id, libelle, empreinte, licence, attribution, droits, crs_source, etat, qualification, emprise_couverte, emprise_couverte_base)
        VALUES ($1, $1, 'édition témoin', $2, 'Licence témoin', $3, $4, 'EPSG:4326', 'preparation', 'qualifiee',
          ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON($5::text), 4326)), $6)`,
      [id, createHash("sha256").update(JSON.stringify(objets)).digest("hex"), `Producteur témoin (${titre})`, DROITS,
        couvre && JSON.stringify(carre(-couvre, -couvre, 2 * couvre)), couvre && "Déclaration témoin"]);
      await pool.query("INSERT INTO geodata_couches (id, version_id, titre, type_geometrie, proprietes_exposees, nombre_objets) VALUES ($1, $1, $2, $3, $4, $5)", [id, titre, type, JSON.stringify(exposees), objets.length]);
      for (const [i, o] of objets.entries()) {
        await pool.query("INSERT INTO geodata_objets (couche_id, code, nom, proprietes, geom) VALUES ($1, $2, $3, $4, ST_SetSRID(ST_GeomFromGeoJSON($5), 4326))",
          [id, String(i), o.nom ?? null, o.proprietes ?? {}, JSON.stringify(o.geometrie)]);
      }
      await pool.query("UPDATE geodata_couches SET emprise = (SELECT ST_Envelope(ST_Buffer(ST_Collect(geom), 1e-6)) FROM geodata_objets WHERE couche_id = $1) WHERE id = $1", [id]);
      await pool.query("UPDATE geodata_versions SET etat = 'publiee', publiee_le = now() WHERE id = $1", [id]);
      if (sousFamille) await pool.query("INSERT INTO geodata_disponibilite_fiches (fiche_cle, sous_famille, justification, empreinte_fichier) VALUES ($1, $2, 'Recette', repeat('0', 64))", [cle, sousFamille]);
      return id;
    };
    const publierSources = async () => {
      const s = randomUUID().slice(0, 6);
      await publier({ cle: `temoin-administration-${s}`, titre: "Administrations témoins", type: "point", sousFamille: "E04.03",
        objets: [{ nom: "Mairie témoin", geometrie: point(10, 10) }, { nom: "Poste témoin", geometrie: point(-20, 30) }, { nom: "Loin", geometrie: point(900, 0) }] });
      // Couvre la zone : zéro peut être écrit. Sans déclaration : zéro ne peut pas l'être.
      await publier({ cle: `temoin-musees-${s}`, titre: "Musées témoins", type: "point", sousFamille: "E04.08", couvre: 5000, objets: [{ nom: "Musée témoin", geometrie: point(740, 0) }] });
      await publier({ cle: `temoin-commerces-${s}`, titre: "Commerces témoins", type: "point", sousFamille: "E04.05", objets: [{ nom: "Agence témoin", geometrie: point(1300, 0) }, { nom: "Agence éloignée", geometrie: point(-1500, 1500) }] });
      // Loin de la zone et sans déclaration : la sous-famille reste sans source.
      await publier({ cle: `temoin-soins-${s}`, titre: "Soins témoins", type: "point", sousFamille: "E04.02", objets: [{ nom: "Dispensaire éloigné", geometrie: point(90000, 0) }] });
      await publier({ cle: `temoin-canaux-${s}`, titre: "Canaux témoins", type: "ligne", sousFamille: "C04.01", couvre: 5000, objets: [{ geometrie: ligne([-300, 2400], [300, 2400]) }] });
      await publier({ cle: `temoin-puits-${s}`, titre: "Puits témoins", type: "point", sousFamille: "C04.06", objets: [{ nom: "Puits témoin", geometrie: point(-30, -30) }] });
      await publier({ cle: `temoin-silos-${s}`, titre: "Silos témoins", type: "point", sousFamille: "F04.06", couvre: 5000, objets: [{ nom: "Silo témoin", geometrie: point(0, -1100) }] });
      // Moitié est de la zone.
      await publier({ cle: `temoin-zonage-${s}`, titre: "Zonage témoin", type: "polygone", sousFamille: "B02.02", couvre: 5000, objets: [{ nom: "Secteur témoin", geometrie: { type: "Polygon", coordinates: [[p(0, -400), p(400, -400), p(400, 400), p(0, 400), p(0, -400)]] } }] });
    };
    /** Grille de rues de 100 m, sans durée ; un second réseau porte ses durées. Un équipement a son accès à 300 m, un autre à 900 m. */
    const publierReseaux = async () => {
      const s = randomUUID().slice(0, 6), arcs = (duree) => Array.from({ length: 10 }, (_, i) => [
        { geometrie: ligne([i * 100, 5], [(i + 1) * 100, 5]), proprietes: { noeud_depart: `N${i}`, noeud_arrivee: `N${i + 1}`, mode: "marche", ...(duree ? { duree_s: duree } : {}) } },
        { geometrie: ligne([(i + 1) * 100, 5], [i * 100, 5]), proprietes: { noeud_depart: `N${i + 1}`, noeud_arrivee: `N${i}`, mode: "marche", ...(duree ? { duree_s: duree } : {}) } }]).flat();
      const champs = ["noeud_depart", "noeud_arrivee", "mode"];
      // Arc N1 → N2 et son retour en deux parties qui se suivent : même longueur, même sens, rien n'est perdu.
      const pietons = arcs(null), parties = (...l) => ({ type: "MultiLineString", coordinates: l.map((x) => x.coordinates) });
      pietons[2].geometrie = parties(ligne([100, 5], [140, 5]), ligne([140, 5], [200, 5]));
      pietons[3].geometrie = parties(ligne([200, 5], [140, 5]), ligne([140, 5], [100, 5]));
      const reseau = await publier({ cle: `temoin-reseau-${s}`, titre: "Réseau piéton témoin", type: "ligne", exposees: champs, objets: pietons });
      // Un arc en deux morceaux séparés de 10 m : le calcul entier est refusé avec son motif.
      const morceles = arcs(null);
      morceles[2].geometrie = parties(ligne([100, 5], [140, 5]), ligne([150, 5], [200, 5]));
      await publier({ cle: `temoin-reseau-morcele-${s}`, titre: "Réseau témoin morcelé", type: "ligne", exposees: champs, objets: morceles });
      await publier({ cle: `temoin-reseau-temps-${s}`, titre: "Réseau témoin avec temps", type: "ligne", exposees: [...champs, "duree_s"], objets: arcs(100) });
      await publier({ cle: `temoin-acces-${s}`, titre: "Équipements reliés témoins", type: "point", exposees: ["categorie", "noeud_acces", "couche_reseau"], objets: [
        { nom: "École témoin", geometrie: point(300, 10), proprietes: { categorie: "école", noeud_acces: "N3", couche_reseau: reseau } },
        { nom: "Dispensaire témoin", geometrie: point(900, 10), proprietes: { categorie: "santé", noeud_acces: "N9", couche_reseau: reseau } }] });
    };
    return { lireVoirie, lireBati, publierSources, publierReseaux, fermer: () => pool.end() };
  } catch (e) { await pool.end(); throw e; }
}
