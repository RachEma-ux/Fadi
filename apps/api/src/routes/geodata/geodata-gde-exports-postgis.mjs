// T04 (GDE-L05). API réelle sur port local éphémère, identité injectée à la frontière auth.
// Base jetable migrée jusqu'à 0078. Jamais de connexion implicite. Témoin synthétique étiqueté.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, MENTION_FOND } from "@parcours/geodata-model";
const url = new URL(process.env.DATABASE_URL);
assert.ok(process.env.FADI_RECETTE_JETABLE === "oui" && url.hostname === "127.0.0.1"
  && url.pathname === "/gde_l02_synthetique" && !url.search);
const { pool } = await import("../../db/client.ts");
const { diagrammesRouter } = await import("./diagrammes.ts");
const { exportsDiagrammeRouter } = await import("./exports-diagramme.ts");
const a = randomUUID(), b = randomUUID(), zoneId = randomUUID(), espace = randomUUID();
const serveur = express().use(express.json()).use((req, res, next) => {
  req.user = { id: req.get("X-Temoin") === "b" ? b : a }; next();
}).use(exportsDiagrammeRouter).use(diagrammesRouter).listen(0, "127.0.0.1");
await once(serveur, "listening");
const base = "http://127.0.0.1:" + serveur.address().port;
async function appel(path, data, autre = false) {
  const r = await fetch(base + path, {
    method: data ? "POST" : "GET", headers: { "Content-Type": "application/json", "X-Temoin": autre ? "b" : "a" }, body: JSON.stringify(data),
  });
  const type = r.headers.get("content-type") ?? "";
  return type.includes("json") ? { status: r.status, ...await r.json() } : { status: r.status, type, octets: new Uint8Array(await r.arrayBuffer()), disposition: r.headers.get("content-disposition") };
}
const texte = (o) => new TextDecoder().decode(o);
try {
  for (const id of [a, b]) await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, id + "@example.invalid"]);
  await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, a]);
  await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
    VALUES ($1,$2,'zone','T04','dessin',ST_MakeEnvelope(0,0,0.01,0.01,4326))`, [zoneId, espace]);
  const couche = async (titre, type, geom, droits = DROITS_IMPORT_PERSONNEL) => {
    const coucheId = randomUUID(), versionId = randomUUID(), source = randomUUID();
    await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$1,$2,'T04','T04','T04')`, [source, titre]);
    await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
      VALUES ($1,$2,'T04',repeat('a',64),'Licence T04','Témoin T04 & Co',$3,'CRS84','preparation','qualifiee')`, [versionId, source, droits]);
    await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets) VALUES ($1,$2,$3,$4,1)`, [coucheId, versionId, titre, type]);
    await pool.query(`INSERT INTO geodata_objets(couche_id,code,geom) VALUES ($1,'o1',${geom})`, [coucheId]);
    await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
    return { coucheId, versionId };
  };
  const points = await couche("Points T04 (synthétique)", "point", "ST_Point(0.005,0.005,4326)");
  const routes = await couche("Lignes T04 (synthétique)", "ligne", "ST_MakeLine(ST_Point(0,0.002,4326),ST_Point(0.02,0.002,4326))");
  const calque = (c, style) => ({ ...c, style, visible: true, opacite: 1, filtre: null });
  const carte = { ...COMPOSITION_INITIALE, couches: [calque(points, { mode: "categories" }), calque(routes, { mode: "simple", couleur: "#2563eb" })] };
  const saisie = { zoneId, revisionZone: 1, nom: "Témoin T04", mode: "rectangle", carte, traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })) };
  const d = await appel("/diagrammes", saisie);
  assert.equal(d.status, 200, JSON.stringify(d));
  const chemin = `/diagrammes/${d.id}/1/exports`;

  // Demandes invalides : format inconnu, calque non visible, révision d'autrui.
  assert.equal((await appel(chemin, { format: "png" })).status, 400);
  assert.equal((await appel(chemin, { format: "svg", calque: "inconnu" })).status, 400);
  assert.equal((await appel(chemin, { format: "svg" }, true)).status, 409);

  // SVG autorisé : un groupe par calque dans l'ordre, provenance, mention du fond, aucune image ; remise identique.
  const svg = await appel(chemin, { format: "svg" });
  assert.equal(svg.status, 201, JSON.stringify(svg));
  assert.equal(svg.etat, "autorise");
  assert.deepEqual(svg.attributions, ["Témoin T04 & Co"]);
  const fichier = await appel(svg.fichier.replace("/geodata/api", ""));
  assert.equal(fichier.status, 200);
  assert.match(fichier.type, /image\/svg\+xml/);
  const contenu = texte(fichier.octets);
  const groupes = [...contenu.matchAll(/<g id="(calque-[^"]+)" data-couche="([^"]+)"/g)].map((m) => m[2]);
  assert.deepEqual(groupes, [points.coucheId, routes.coucheId]);
  assert.ok(contenu.includes(`${MENTION_FOND.fr} · ${MENTION_FOND.en}`) && !/<image|<foreignObject/.test(contenu));
  assert.ok(contenu.includes(svg.id), "identifiant de décision dans les métadonnées");
  assert.equal((await appel(svg.fichier.replace("/geodata/api", ""))).octets.length, fichier.octets.length);
  assert.equal((await appel(svg.fichier.replace("/geodata/api", ""), undefined, true)).status, 404);

  // Calque seul, PDF et DXF.
  const seul = await appel(chemin, { format: "svg", calque: routes.coucheId });
  const seulContenu = texte((await appel(seul.fichier.replace("/geodata/api", ""))).octets);
  assert.deepEqual([...seulContenu.matchAll(/data-couche="([^"]+)"/g)].map((m) => m[1]), [routes.coucheId]);
  assert.ok(!seulContenu.includes('id="zone-contour"'));
  const pdf = await appel(chemin, { format: "pdf" });
  const pdfOctets = (await appel(pdf.fichier.replace("/geodata/api", ""))).octets;
  assert.equal(texte(pdfOctets.slice(0, 8)), "%PDF-1.4");
  const dxf = await appel(chemin, { format: "dxf" });
  const dxfTexte = texte((await appel(dxf.fichier.replace("/geodata/api", ""))).octets);
  assert.ok(dxfTexte.includes("\nLAYER\n2\nCALQUE_") && dxfTexte.trimEnd().endsWith("EOF"));

  // Version publiée dès le départ avec export refusé (droits figés à la publication) : refus motivé à la demande,
  // aucun fichier ; le calque autorisé seul s'exporte. Second diagramme, même zone.
  const interdite = await couche("Interdite T04 (synthétique)", "point", "ST_Point(0.006,0.006,4326)", { ...DROITS_IMPORT_PERSONNEL, export: "refuse" });
  const d2 = await appel("/diagrammes", { ...saisie, nom: "Témoin T04 refus", carte: { ...carte, couches: [calque(points, { mode: "categories" }), calque(interdite, { mode: "simple", couleur: "#b91c1c" })] } });
  assert.equal(d2.status, 200, JSON.stringify(d2));
  const chemin2 = `/diagrammes/${d2.id}/1/exports`;
  const refuse = await appel(chemin2, { format: "svg" });
  assert.equal(refuse.status, 201);
  assert.equal(refuse.etat, "refuse");
  assert.deepEqual(refuse.refus.map((r) => r.coucheId), [interdite.coucheId]);
  assert.match(refuse.refus[0].motif, /refusé par les conditions de la source/);
  assert.equal(refuse.fichier, null);
  assert.equal((await appel(chemin2, { format: "svg", calque: points.coucheId })).etat, "autorise");

  // Vrai retrait d'une source du premier diagramme (seul changement admis par geodata_version_immuable) : la remise d'un
  // export déjà autorisé répond 409 « relancer » ; une nouvelle demande, 409 indisponible avec actualisation volontaire.
  await pool.query("UPDATE geodata_versions SET etat='retiree', retiree_le=now(), motif_retrait='T04 retrait' WHERE id=$1", [routes.versionId]);
  const remise = await appel(svg.fichier.replace("/geodata/api", ""));
  assert.equal(remise.status, 409);
  assert.equal(remise.error, "relancer");
  const retiree = await appel(chemin, { format: "svg" });
  assert.equal(retiree.status, 409);
  assert.equal(retiree.error, "indisponible");
  assert.equal(retiree.actualisationVolontaire, true);

  // Zone révisée : révision périmée, export indisponible (409) avec actualisation volontaire.
  await pool.query("UPDATE geodata_zones SET revision = revision + 1 WHERE id=$1", [zoneId]);
  const perime = await appel(chemin2, { format: "svg", calque: points.coucheId });
  assert.equal(perime.status, 409);
  assert.equal(perime.actualisationVolontaire, true);
  const { rows } = await pool.query("SELECT etat, count(*)::int AS n FROM geodata_exports_diagramme GROUP BY etat ORDER BY etat");
  assert.deepEqual(rows, [{ etat: "autorise", n: 5 }, { etat: "refuse", n: 1 }]);
  console.log("T04 OK : formats, calque seul, remise identique, refus motivé (export refusé), retrait (409 relancer, 409 indisponible), révision périmée (409)");
} finally {
  serveur.close(); await pool.end();
}
