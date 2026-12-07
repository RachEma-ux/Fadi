/**
 * Banc d'intégration D2, jamais monté dans le produit. L'autorité injectée appartient UNIQUEMENT au banc ;
 * session, droits du projet, transactions, routeurs et PostgreSQL réels. Exige une base locale jetable
 * dont le nom finit par _d2, un serveur Fadi local et la migration réservée appliquée sur ce seul cluster.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import express from "express";
import { chromium, request } from "playwright";
import { sql } from "drizzle-orm";
import { FORMAT_K4, FORMAT_K5, type ContratK4, type ContratK5 } from "@parcours/domain-model";
import { db, pool } from "../src/db/client.js";
import { grantShare, revokeShare } from "../src/lib/project-access-db.js";
import { creerPortfolioRouter } from "../src/routes/portfolio.js";
import type { AutoritePortfolio } from "../src/lib/transmission-studio-parcours.js";
import { attachUser } from "../src/middleware/require-auth.js";
import { inscrireAvecContexte } from "../../web/e2e/lib-inscription.mjs";

const base = String(process.env["BASE_URL"] ?? "");
const bd = new URL(process.env["DATABASE_URL"] ?? "");
const local = (u: URL) => ["localhost", "127.0.0.1"].includes(u.hostname);
if (process.env["FADI_RECETTE_DB_JETABLE"] !== "1" || !local(new URL(base)) || !local(bd) || !bd.pathname.endsWith("_d2")) {
  throw new Error("Banc refusé hors d'une base jetable D2 en boucle locale");
}
let checks = 0;
function check(titre: string, vrai: unknown) { assert.ok(vrai, titre); checks++; console.log(`✓ ${titre}`); }
const identifiants = () => ({ email: `p01-${randomUUID()}@example.org`, password: `Ss!19-${randomUUID()}` });
const h = (c: string) => c.repeat(64);
const proprietaire = await request.newContext();
const lecteur = await request.newContext();
const tiers = await request.newContext();
const comptes = await Promise.all([proprietaire, lecteur, tiers].map((a) => inscrireAvecContexte(a, base, identifiants())));
check("trois comptes synthétiques, inscriptions natives", comptes.every((c) => c.status === 201));
const rep = await proprietaire.post(`${base}/projects`, { headers: { origin: base }, data: { code: "D2FC", name: "Dossier des témoins" } });
assert.equal(rep.status(), 201);
const { id: dossier } = await rep.json() as { id: string };
const repB = await tiers.post(`${base}/projects`, { headers: { origin: base }, data: { code: "D2FB", name: "Dossier distinct" } });
assert.equal(repB.status(), 201);
const { id: dossierB } = await repB.json() as { id: string };
await db.transaction((tx) => grantShare(tx, {
  projectId: dossier, userId: comptes[1]!.body.id, role: "lecteur", invitedBy: comptes[0]!.body.email,
}));
const ref = { projet: dossier, etude: "E", variante: "V", revision: "R1" };
const k5: ContratK5 = { format: FORMAT_K5, decision: "a5", dossier, projetStudio: dossier,
  etudes: [{ ref, empreinte: h("a") }], conclusions: [{ id: "C1", source: ref, texte: "Conclusion du témoin A.", empreinte: h("b") }] };
const k4: ContratK4 = { format: FORMAT_K4, decision: "a4", dossier,
  modeles: [{ ref: { origine: "atelier", id: "M", revision: 17 }, sha256: h("c") }], livrables: [] };
let k5Retire = false;
let sourceK4MasqueePourLecteur = false;
const autorite: AutoritePortfolio = {
  familles: ["k4", "k5"],
  identifiants: async (_tx, c) => c.dossier === dossier ? [{ famille: "k5", decision: "a5" }, { famille: "k4", decision: "a4" }] : [],
  async decision(tx, c, id) {
    await tx.execute(sql`select 1`);
    if (c.dossier !== dossier) return null;
    if (id.decision === "a5") return { famille: "k5", decision: { dossier, projetStudio: dossier, id: "a5",
      etat: k5Retire ? "retiree" : "approuvee", etudes: structuredClone(k5.etudes), conclusions: structuredClone(k5.conclusions) } };
    if (id.decision === "a4") return { famille: "k4", decision: { dossier, id: "a4", etat: "approuvee", modeles: structuredClone(k4.modeles), livrables: [] } };
    return null;
  },
  async source(tx, c, id) {
    await tx.execute(sql`select 1`);
    if (c.dossier !== dossier) return null;
    if (id.decision === "a5") return {
      contrat: structuredClone(k5), titre: "Étude historique R1", revision: "R1",
      chemin: `/studio/projets/${dossier}/etudes/E/variantes/V?revision=R1`,
    };
    if (id.decision === "a4" && !(sourceK4MasqueePourLecteur && c.utilisateur === comptes[1]!.body.id)) return {
      contrat: structuredClone(k4), titre: "Modèle historique", revision: 17, chemin: `/projets/${dossier}?module=documents`,
    };
    return null;
  },
};
const app = express();
app.use(express.json());
app.use("/projects/:projectId/portfolio", attachUser, creerPortfolioRouter(autorite));
const serveur = app.listen(0, "127.0.0.1");
await once(serveur, "listening");
const adresse = serveur.address();
assert.ok(adresse && typeof adresse !== "string");
const origin = `http://127.0.0.1:${adresse.port}`;
const chemin = `/projects/${dossier}/portfolio`;
const endpoint = origin + chemin;
const compteFaux = await request.newContext();
try {
  const etat = await (await proprietaire.get(endpoint)).json();
  check("éditeur habilité, dossier sans version initiale", etat.tete === null && etat.peutEnregistrer === true && etat.etat === "disponible");
  const validation = await (await proprietaire.get(`${endpoint}/validations`)).json();
  const a4 = validation.elements.find((x: { ref: { famille: string } }) => x.ref.famille === "k4").ref;
  const a5 = validation.elements.find((x: { ref: { famille: string } }) => x.ref.famille === "k5").ref;
  check("contrats K4 et K5 qualifiés indépendamment par l'autorité de test", validation.elements.length === 2);
  const poster = (a: typeof proprietaire, parent: number | null, sources: unknown[], demande = randomUUID(), cible = endpoint) =>
    a.post(`${cible}/versions`, { headers: { origin }, data: { demande, parent, sources } });
  const demande = randomUUID();
  const concur = await Promise.all([poster(proprietaire, null, [a4, a5], demande), poster(proprietaire, null, [a5, a4], demande)]);
  check("même demande en parallèle : 201 puis 200 et une seule version", concur.map((r) => r.status()).sort().join(",") === "200,201" &&
    (await Promise.all(concur.map((r) => r.json()))).every((v) => v.version === 1 && v.parent === null));
  const v1 = await (await proprietaire.get(`${endpoint}/versions/1`)).json();
  check("V1 porte les deux références et la conclusion exacte", v1.elements.length === 2 &&
    v1.elements.find((x: { ref: { famille: string } }) => x.ref.famille === "k5").conclusions[0] === "Conclusion du témoin A.");
  const reutilisation = await poster(proprietaire, null, [a4], demande);
  check("même demande avec un contenu modifié : conflit", reutilisation.status() === 409 && (await reutilisation.json()).error === "version_concurrente");
  const variante = await poster(proprietaire, 1, [{ ...a5, sha256: h("0") }]);
  check("empreinte client retouchée : refus", variante.status() === 409 && (await variante.json()).error === "source_indisponible");
  const courses = await Promise.all([poster(proprietaire, 1, [a4]), poster(proprietaire, 1, [a5])]);
  check("deux propositions concurrentes incompatibles : 201 et 409", courses.map((r) => r.status()).sort().join(",") === "201,409");
  const actuelle = await (await proprietaire.get(endpoint)).json();
  check("V2 a V1 pour parent, V1 relue à l'identique", actuelle.tete === 2 && actuelle.versions[0].parent === 1 &&
    JSON.stringify(await (await proprietaire.get(`${endpoint}/versions/1`)).json()) === JSON.stringify(v1));
  check("lecteur autorisé à relire mais jamais à écrire", (await (await lecteur.get(endpoint)).json()).peutEnregistrer === false &&
    (await lecteur.get(`${endpoint}/versions/1`)).status() === 200 && (await poster(lecteur, 2, [a4])).status() === 403);
  check("aucune lecture anonyme ou depuis un autre dossier", (await compteFaux.get(endpoint)).status() === 401 &&
    (await tiers.get(`${endpoint}/versions/1`)).status() === 404 &&
    (await tiers.get(`${origin}/projects/${dossierB}/portfolio/versions/1`)).status() === 404);
  sourceK4MasqueePourLecteur = true;
  const limitee = await (await lecteur.get(`${endpoint}/versions/1`)).text();
  check("droit de la seule source K4 retiré, ni titre ni référence K4 divulgués", !limitee.includes("Modèle historique") && !limitee.includes('"decision":"a4"') && JSON.parse(limitee).sourceIndisponible === true);
  k5Retire = true;
  const retiree = await (await proprietaire.get(`${endpoint}/versions/1`)).json();
  check("retrait K5 : plus de texte, lien ou référence K5, V1 non substituée", retiree.version.version === 1 && retiree.elements.length === 1 &&
    retiree.elements[0].ref.famille === "k4" && retiree.sourceIndisponible === true);
  const refusRejeu = await poster(proprietaire, null, [a4, a5], demande);
  check("même le rejeu repose sur les droits et décisions courants", refusRejeu.status() === 409 && (await refusRejeu.json()).error === "source_indisponible");
  await db.transaction((tx) => revokeShare(tx, dossier, comptes[1]!.body.id));
  check("lecteur retiré : version désormais introuvable", (await lecteur.get(`${endpoint}/versions/1`)).status() === 404);
  const lignes = await db.execute<{ version: number; sources: unknown[] }>(sql`
    select version, sources from portfolio_projet_versions where dossier_id = ${dossier} order by version
  `);
  check("base : deux lignes et uniquement références et empreintes, sans conclusion", lignes.rows.length === 2 &&
    lignes.rows[0]?.sources.length === 2 && !JSON.stringify(lignes.rows).includes("Conclusion"));
  const tentativeModification = async () => db.execute(sql`update portfolio_projet_versions set sha256 = repeat('a', 64) where dossier_id = ${dossier}`);
  await assert.rejects(tentativeModification);
  check("rôle applicatif incapable de réécrire une version SQL", true);

  if (process.env["D2_SANS_CHROMIUM"] !== "1") {
    // Lecture Chromium sur le vrai composant, via le routeur injecté et la base du banc seulement.
    const navigateur = await chromium.launch({ executablePath: process.env["CHROMIUM_PATH"] });
    try {
      const contexte = await navigateur.newContext({ storageState: await proprietaire.storageState() });
      const page = await contexte.newPage();
      const erreurs: string[] = [];
      page.on("pageerror", (e) => erreurs.push(e.message));
      await page.route(`**${chemin}**`, async (r) => {
        const destination = new URL(r.request().url());
        const requete = await proprietaire.fetch(origin + destination.pathname + destination.search, {
          method: r.request().method(), data: r.request().postData() ?? undefined, headers: { origin, "content-type": "application/json" },
        });
        await r.fulfill({ response: requete });
      });
      await page.goto(`${base}/projets/${dossier}?module=parcours`);
      const volet = page.locator("[data-portfolio-projet]");
      await volet.locator("summary").click();
      const choix = volet.getByLabel("Version du Portfolio");
      await choix.selectOption("1");
      await volet.getByText("Source indisponible").waitFor();
      check("Chromium / fixture : V1 garde le modèle et masque la conclusion retirée", await volet.getByText("Modèle historique").count() === 1 &&
        await volet.getByText("Conclusion du témoin A.").count() === 0 &&
        await volet.locator("[data-portfolio-version-lue]").getAttribute("data-portfolio-version-lue") === "1");
      await choix.selectOption("2");
      await volet.locator("[data-portfolio-version-lue='2']").waitFor();
      await volet.getByRole("button", { name: "Ajouter depuis les validations" }).click();
      const ligne = volet.getByRole("checkbox");
      await ligne.waitFor();
      if (!await ligne.isChecked()) await ligne.check();
      const sauvegarde = page.waitForResponse((r) => r.url().endsWith(`${chemin}/versions`) && r.request().method() === "POST");
      await volet.getByRole("button", { name: "Enregistrer une version" }).click();
      const reponse = await sauvegarde;
      assert.equal(reponse.status(), 201, "le routeur de banc a réellement enregistré V3");
      await volet.locator("[data-portfolio-version-lue='3']").waitFor();
      check("Chromium / fixture : l’éditeur peut créer explicitement V3, sans exception JavaScript", erreurs.length === 0);
      console.log(`Chromium ${navigateur.version()} · 2 témoins positifs avec seule autorité synthétique`);
    } finally {
      await navigateur.close();
    }
  }
  console.log(`Banc D2 · ${checks} contrôles · route et PostgreSQL réels · autorité de test seulement`);
} finally {
  serveur.close();
  await Promise.all([proprietaire.dispose(), lecteur.dispose(), tiers.dispose(), compteFaux.dispose(), pool.end()]);
}
