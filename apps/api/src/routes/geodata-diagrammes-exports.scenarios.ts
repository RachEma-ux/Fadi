/**
 * T04 (GDE-L05/L11) : exports d'une révision enregistrée. API réelle sur un port local éphémère, identité
 * injectée à la frontière d'authentification ; témoins synthétiques étiquetés. Suite DB-3 geodata-diagrammes-exports.test.ts.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import type { Pool } from "pg";
import { COMPOSITION_INITIALE, DROITS_IMPORT_PERSONNEL, MENTION_FOND } from "@parcours/geodata-model";
import { diagrammesRouter } from "./geodata/diagrammes.js";
import { exportsDiagrammeRouter, MOTIFS_EXPORT } from "./geodata/exports-diagramme.js";

type Scenario = { nom: string; executer: (pool: Pool) => Promise<void> };
type Reponse = { status: number; type?: string; octets: Uint8Array; disposition?: string | null } & Record<string, any>;

async function exporter(pool: Pool) {
  const a = randomUUID(), b = randomUUID(), zoneId = randomUUID(), espace = randomUUID();
  const serveur = express().use(express.json()).use((req, _res, next) => {
    (req as unknown as { user: { id: string } }).user = { id: req.get("X-Temoin") === "b" ? b : a }; next();
  }).use(exportsDiagrammeRouter).use(diagrammesRouter).listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const base = `http://127.0.0.1:${(serveur.address() as AddressInfo).port}`;
  const appel = async (path: string, data?: unknown, autre = false): Promise<Reponse> => {
    const r = await fetch(base + path, {
      method: data ? "POST" : "GET", headers: { "Content-Type": "application/json", "X-Temoin": autre ? "b" : "a" },
      ...(data ? { body: JSON.stringify(data) } : {}),
    });
    const type = r.headers.get("content-type") ?? "";
    return type.includes("json") ? { status: r.status, octets: new Uint8Array(), ...(await r.json() as Record<string, unknown>) }
      : { status: r.status, type, octets: new Uint8Array(await r.arrayBuffer()), disposition: r.headers.get("content-disposition") };
  };
  const texte = (o: Uint8Array) => new TextDecoder().decode(o);
  try {
    for (const id of [a, b]) await pool.query("INSERT INTO users(id,email,password_hash) VALUES ($1,$2,'inactif')", [id, id + "@example.invalid"]);
    await pool.query("INSERT INTO geodata_espaces(id,proprietaire_id) VALUES ($1,$2)", [espace, a]);
    await pool.query(`INSERT INTO geodata_zones(id,espace_id,nature,nom,provenance,geom)
      VALUES ($1,$2,'zone','T04','dessin',ST_MakeEnvelope(0,0,0.01,0.01,4326))`, [zoneId, espace]);
    const couche = async (titre: string, type: string, geom: string, droits: unknown = DROITS_IMPORT_PERSONNEL) => {
      const coucheId = randomUUID(), versionId = randomUUID(), source = randomUUID();
      await pool.query(`INSERT INTO geodata_sources(id,cle,titre,producteur,theme,couverture) VALUES ($1,$1,$2,'T04','T04','T04')`, [source, titre]);
      await pool.query(`INSERT INTO geodata_versions(id,source_id,libelle,empreinte,licence,attribution,droits,crs_source,etat,qualification)
        VALUES ($1,$2,'T04',repeat('a',64),'Licence T04','Témoin T04 & Co',$3,'CRS84','preparation','qualifiee')`, [versionId, source, droits]);
      await pool.query(`INSERT INTO geodata_couches(id,version_id,titre,type_geometrie,nombre_objets,proprietes_exposees)
        VALUES ($1,$2,$3,$4,1,$5::jsonb)`, [coucheId, versionId, titre, type, JSON.stringify(["nom", "code", "genre"])]);
      await pool.query(`INSERT INTO geodata_objets(couche_id,code,nom,proprietes,geom)
        VALUES ($1,'o1',$2,$3::jsonb,ST_GeomFromText($4,4326))`, [coucheId, titre, JSON.stringify({ genre: "Témoin d'essai" }), geom]);
      await pool.query("UPDATE geodata_versions SET etat='publiee',publiee_le=now() WHERE id=$1", [versionId]);
      return { coucheId, versionId };
    };
    const points = await couche("Points T04 (synthétique)", "point", "POINT(0.005 0.005)");
    const routes = await couche("Lignes T04 (synthétique)", "ligne", "LINESTRING(0 0.002,0.02 0.002)");
    const calque = (c: { coucheId: string; versionId: string }, style: Record<string, unknown>) => ({ ...c, style, visible: true, opacite: 1, filtre: null });
    const carte = { ...COMPOSITION_INITIALE, couches: [calque(points, { mode: "categories" }), calque(routes, { mode: "simple", couleur: "#2563eb" })] };
    const saisie = { zoneId, revisionZone: 1, nom: "Témoin T04", mode: "rectangle", carte, traces: ["contour", "sommets"].map((type) => ({ type, visible: true, opacite: 1 })) };
    const d = await appel("/diagrammes", saisie);
    assert.equal(d.status, 200, JSON.stringify(d));
    const chemin = `/diagrammes/${d.id}/1/exports`;

    // Demandes invalides : format inconnu, calque non visible, révision d'autrui.
    assert.equal((await appel(chemin, { format: "png" })).status, 400);
    assert.equal((await appel(chemin, { format: "svg", calque: "inconnu" })).status, 400);
    assert.equal((await appel(chemin, { format: "svg" }, true)).status, 409);

    for (const corps of [{ format: "glb" }, { format: "glb", espacementM: -1 }, { format: "glb", espacementM: 0, calque: null },
      { format: "glb", espacementM: 0, geometries: [] }, { format: "svg", espacementM: 0 }])
      assert.equal((await appel(chemin, corps, true)).status, 400);

    // Une révision sans géométrie qualifiée obtient un verdict persistant sans remise.
    const glb = await appel(chemin, { format: "glb", espacementM: 1.25 });
    assert.equal(glb.status, 201, JSON.stringify(glb));
    assert.equal(glb.etat, "refuse");
    assert.equal(glb.fichier, null);
    assert.equal(glb.espacementM, 1.25);
    assert.deepEqual(glb.refus, [{ coucheId: null, titre: saisie.nom, motif: MOTIFS_EXPORT.geometrie }]);
    const ticket = await pool.query("SELECT format, calque, espacement_m, etat, empreinte FROM geodata_exports_diagramme WHERE id = $1", [glb.id]);
    assert.deepEqual(ticket.rows, [{ format: "glb", calque: null, espacement_m: 1.25, etat: "refuse", empreinte: null }]);
    assert.equal((await appel(`/diagrammes/exports/${glb.id}/fichier`)).status, 404);

    // SVG autorisé : un groupe par calque dans l'ordre, provenance, mention du fond, aucune image ; remise identique.
    const svg = await appel(chemin, { format: "svg" });
    assert.equal(svg.status, 201, JSON.stringify(svg));
    assert.equal(svg.etat, "autorise");
    assert.deepEqual(svg.attributions, ["Témoin T04 & Co"]);
    const fichier = await appel(svg.fichier.replace("/geodata/api", ""));
    assert.equal(fichier.status, 200);
    assert.match(fichier.type ?? "", /image\/svg\+xml/);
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

    // GDE-L05-R3 : un export expiré répond 410 ; il est effacé au fil de la demande suivante, puis introuvable (404).
    await pool.query("UPDATE geodata_exports_diagramme SET cree_le = now() - interval '2 days', expire_le = now() - interval '1 day' WHERE id = $1", [pdf.id]);
    assert.equal((await appel(pdf.fichier.replace("/geodata/api", ""))).status, 410);
    assert.equal((await appel(chemin, { format: "svg" })).status, 201);
    assert.equal((await pool.query("SELECT 1 FROM geodata_exports_diagramme WHERE id = $1", [pdf.id])).rowCount, 0);
    assert.equal((await appel(pdf.fichier.replace("/geodata/api", ""))).status, 404);

    // Version publiée dès le départ avec export refusé (droits figés à la publication) : refus motivé à la demande,
    // aucun fichier ; le calque autorisé seul s'exporte. Second diagramme, même zone.
    const interdite = await couche("Interdite T04 (synthétique)", "point", "POINT(0.006 0.006)", { ...DROITS_IMPORT_PERSONNEL, export: "refuse" });
    const d2 = await appel("/diagrammes", { ...saisie, nom: "Témoin T04 refus", carte: { ...carte, couches: [calque(points, { mode: "categories" }), calque(interdite, { mode: "simple", couleur: "#b91c1c" })] } });
    assert.equal(d2.status, 200, JSON.stringify(d2));
    const chemin2 = `/diagrammes/${d2.id}/1/exports`;
    const refuse = await appel(chemin2, { format: "svg" });
    assert.equal(refuse.status, 201);
    assert.equal(refuse.etat, "refuse");
    assert.deepEqual(refuse.refus.map((r: { coucheId: string }) => r.coucheId), [interdite.coucheId]);
    assert.match(refuse.refus[0].motif, /refusé par les conditions de la source/);
    assert.equal(refuse.fichier, null);
    assert.equal((await appel(chemin2, { format: "svg", calque: points.coucheId })).etat, "autorise");

    // Les trois chemins du filtre d'export sont paramétrés. Vérifier le contenu des groupes, pas seulement leur présence.
    const autrePoint = await couche("Autre point T04 (synthétique)", "point", "POINT(0.006 0.006)");
    const simple = { mode: "simple", couleur: "#2563eb" };
    for (const correspond of [true, false]) {
      const couches = [
        { ...calque(points, simple), filtre: { propriete: "code", operateur: "egal", valeur: correspond ? "O1" : "O" } },
        { ...calque(routes, simple), filtre: { propriete: "nom", operateur: "contient", valeur: correspond ? "IGNES" : "absent" } },
        { ...calque(autrePoint, simple), filtre: { propriete: "genre", operateur: "egal", valeur: correspond ? "témoin D'ESSAI" : "essai" } },
      ];
      const filtre = await appel("/diagrammes", { ...saisie, carte: { ...carte, couches } });
      assert.equal(filtre.status, 200, JSON.stringify(filtre));
      const resultat = await appel(`/diagrammes/${filtre.id}/1/exports`, { format: "svg" });
      assert.equal(resultat.etat, "autorise", JSON.stringify(resultat));
      const dessin = texte((await appel(resultat.fichier.replace("/geodata/api", ""))).octets);
      const groupesFiltres = [...dessin.matchAll(/<g [^>]*data-couche="([^"]+)"[^>]*>(.*?)<\/g>/gs)];
      assert.deepEqual(groupesFiltres.map(g => g[1]), couches.map(c => c.coucheId));
      for (const g of groupesFiltres) assert.equal(/<circle |<path /.test(g[2]!), correspond, g[1]);
    }

    // Feuille enregistrée : les trois formats, en entier ou un calque seul, gardent l'orientation et la légende ; remise identique.
    const feuille = { gabarit: "situation", version: "1", orientation: "portrait", legende: "dessous", terrain: null };
    const page = await appel("/diagrammes", { ...saisie, feuille });
    assert.equal(page.status, 200, JSON.stringify(page));
    assert.deepEqual(page.feuille, feuille);
    for (const format of ["svg", "pdf", "dxf"]) {
      for (const seul of [null, points.coucheId]) {
        const recu = await appel(`/diagrammes/${page.id}/1/exports`, { format, calque: seul });
        assert.equal(recu.status, 201, JSON.stringify(recu));
        assert.equal(recu.etat, "autorise", JSON.stringify(recu));
        const remis = await appel(recu.fichier.replace("/geodata/api", ""));
        assert.equal(remis.status, 200);
        const contenuPage = texte(remis.octets);
        if (format === "svg") {
          assert.match(contenuPage, /width="210mm" height="297mm"/);
          assert.ok(contenuPage.includes("&quot;gabarit&quot;:&quot;situation&quot;") && contenuPage.includes("Situation</text>"));
          assert.equal(contenuPage.includes('id="zone-contour"'), seul === null);
        } else if (format === "pdf") assert.match(contenuPage, /MediaBox \[0 0 595\.\d+ 841\.\d+\]/);
        else assert.ok(contenuPage.includes("\nFEUILLE\n"));
      }
    }
    const pages = await pool.query("SELECT etat, empreinte FROM geodata_exports_diagramme WHERE diagramme_id = $1", [page.id]);
    assert.equal(pages.rowCount, 6);
    for (const ligne of pages.rows) assert.ok(ligne.etat === "autorise" && /^[0-9a-f]{64}$/.test(ligne.empreinte));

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
    const { rows } = await pool.query(`SELECT etat, count(*)::int AS n FROM geodata_exports_diagramme
      WHERE diagramme_id = ANY($1::text[]) GROUP BY etat ORDER BY etat`, [[d.id, d2.id]]);
    assert.deepEqual(rows, [{ etat: "autorise", n: 5 }, { etat: "refuse", n: 2 }]);
  } finally {
    serveur.close();
    // Révisions et exports partent en cascade avec les comptes témoins.
    await pool.query("DELETE FROM users WHERE id=ANY($1::text[])", [[a, b]]);
  }
}

export const scenariosExports: Scenario[] = [
  { nom: "formats, calque seul, filtres, feuilles exportées, remise identique, export expiré effacé, refus motivé, retrait (409 relancer, 409 indisponible), révision périmée", executer: exporter },
];
