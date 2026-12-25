/**
 * Lots AP-1 et AP-2 : l'assistant de la personne, simulé par un jeton, lit la présentation et propose ; la personne
 * prévisualise, décoche, accepte en un pas ou refuse dans la section « Assistant » du plan de vol. 1280 et 390 px, FR et EN.
 * Refus joués : nombre inventé, plan inconnu, version dépassée, quatrième essai, dessin changé, jeton révoqué.
 *   BASE_URL=http://localhost:3001 OUT=atelier-captures/planche-assistant-presentation node apps/web/e2e/planche-assistant-presentation.mjs
 */
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { tsImport } from "tsx/esm/api";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

const BASE = (process.env.BASE_URL ?? "http://localhost:3001").replace(/\/$/, "");
const OUT = process.env.OUT ?? "atelier-captures/planche-assistant-presentation";
mkdirSync(OUT, { recursive: true });
const { ajouterNiveau, ajouterRectangle, creerLocal, modeleVide, accepterPlanDeVol, proposerPlanDeVol, v3 } = await tsImport("@parcours/sandbox-planche-model", import.meta.url);
const valeur = (r) => { assert(r.ok, JSON.stringify(r)); return r; };
/** Entrée de 3 × 5 m et séjour de 9 × 5 m ; origine lointaine et fictive, pour voir si elle sort. */
function temoin() {
  let m = valeur(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 3 })).modele;
  for (const [numero, nom, x, l] of [["1", "Entrée", 0, 3], ["2", "Séjour", 3, 9]]) {
    const r = ajouterRectangle(m, v3(4321 + x, 8765, 0), v3(l, 0, 0), v3(0, 5, 0)).modele;
    m = valeur(creerLocal(r, Object.keys(r.racine.faces).find((f) => !m.racine.faces[f]), { numero, nom })).modele;
  }
  return accepterPlanDeVol(m, proposerPlanDeVol(m).plan);
}
const TEXTES = {
  fr: { langue: "fr", sansAssistant: "Aucun assistant branché", aucune: "Aucune proposition", depassee: "Proposition dépassée", essai: "1 proposition · 4 changements · essai 2 sur 3", fermer: "Fermer", visee: /^Visée déplacée de 1\u00a0m, /, duree: /^Durée\u00a0: \d+\u00a0% de la visite, au lieu de \d+\u00a0%$/,
    demande: "Rends la visite plus calme et écris un texte court par pièce.", hypothese: "« plus calme » veut dire des plans plus longs.".replace("« ", "«\u00a0").replace(" »", "\u00a0»"), texte: "Séjour de 45 m², baigné de lumière." },
  en: { langue: "en", sansAssistant: "No assistant connected", aucune: "No suggestion", depassee: "Outdated suggestion", essai: "1 suggestion · 4 changes · attempt 2 of 3", fermer: "Close", visee: /^Aim moved by 1\u00a0m, /, duree: /^Duration: \d+% of the tour, instead of \d+%$/,
    demande: "Make the tour calmer and write a short text for each room.", hypothese: "“Calmer” means longer shots.", texte: "Living room of 45 m², full of light." },
};
const PROFILS = [["bureau", 1280, 900, false], ["telephone", 390, 844, true]].flatMap(([nom, width, height, tactile]) => ["fr", "en"].map((l) => ({ nom: `${nom}-${l}`, width, height, tactile, ...TEXTES[l] })));

async function recette(navigateur, profil) {
  const ctx = await navigateur.newContext({ viewport: { width: profil.width, height: profil.height }, hasTouch: profil.tactile, isMobile: profil.tactile, locale: profil.langue === "en" ? "en-GB" : "fr-CH", permissions: ["clipboard-read", "clipboard-write"] });
  try {
    const p = await ctx.newPage(), erreurs = [], mdp = randomBytes(18).toString("hex") + "Z1!", id = randomUUID();
    p.setDefaultTimeout(30000);
    p.on("pageerror", (e) => erreurs.push(e.message));
    await p.goto(BASE + "/inscription");
    if (profil.langue === "en") {
      await p.locator("[data-choix-langue]:visible").first().selectOption("en");
      await p.waitForFunction(() => document.documentElement.lang === "en");
    }
    await inscrireDansLaPage(p, `ap-${randomUUID()}@example.com`, mdp, BASE, { dejaSurLaPage: true });
    await p.waitForURL(/\/(accueil|projets)$/);
    const put = await ctx.request.put(`${BASE}/sandbox/planches/${id}`, { headers: { origin: new URL(BASE).origin }, data: { nom: "Témoin AP", modele: temoin(), versionBase: 0, operations: [] } });
    assert(put.ok(), await put.text());
    await p.goto(BASE + "/sandbox");
    await p.waitForFunction(() => !!window.fadiPlanche);
    await p.locator("[data-planche-menu-ouvrir]").click();
    await p.locator('[data-planche-menu-item="ouvrir"]').click();
    await p.locator(`[data-planche-ouvrir-compte="${id}"]`).click();
    await p.waitForFunction(() => window.fadiPlanche.modele().annotations?.planDeVol);
    const modele = () => p.evaluate(() => window.fadiPlanche.modele());
    const pas = () => p.evaluate(() => window.fadiPlanche.pas());
    const raccourci = async (commande, touche) => {
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press("Control+Shift+Space");
      await p.keyboard.press("Shift+KeyM");
      await p.locator(`[data-planche-deux-temps-commande="${commande}"]`).waitFor();
      await p.keyboard.press(touche);
    };
    const panneau = p.locator("[data-planche-panneau='plan-de-vol']");
    if (profil.tactile) {
      await p.locator("[data-planche-loupe-bouton]").tap();
      await p.locator("[data-planche-outils-liste] input").first().fill(profil.langue === "en" ? "flight" : "plan de vol");
      await p.locator('[data-outils-commande="plan-de-vol"]').first().tap();
    } else await raccourci("plan-de-vol", "f");
    await panneau.waitFor();
    const section = panneau.locator('[data-section-pliable="assistant-vol"]'), resume = section.locator(".planche-section-resume");
    const commande = (nom) => section.locator(`[data-planche-commande="${nom}"]`);
    const attendre = (texte) => resume.getByText(texte, { exact: true }).waitFor().catch(async () => assert.fail(`Attendu « ${texte} », affiché « ${await resume.textContent()} »`));
    /** Au téléphone, le panneau ouvert couvre la barre d'actions : Ctrl+Z et Ctrl+Y dans la vue. */
    const historique = async (action, touche) => {
      if (!profil.tactile) return p.locator(`button[data-planche-${action}]`).first().evaluate((b) => b.click());
      await p.locator("[data-planche-vue]").focus();
      await p.keyboard.press(`Control+${touche}`);
    };
    /**
     * Enregistrement du dessin dont le plan proposé dure `duree` (un renvoi du dessin précédent ne compte pas). Le dessin part en
     * bloc binaire, que Playwright ne montre pas : la durée est relue sur le serveur après chaque envoi.
     */
    const enregistre = (duree) => p.waitForResponse(async (x) => {
      if (x.url() !== `${BASE}/sandbox/planches/${id}` || x.request().method() !== "PUT") return false;
      const range = await p.request.get(`${BASE}/sandbox/planches/${id}`);
      const plan = range.ok() ? (await range.json()).modele.annotations.planDeVol?.plans[rang] : undefined;
      return plan !== undefined && Math.abs(plan.duree - duree) < 1e-9;
    });
    const montrer = async (nom) => { await section.evaluate((e) => e.scrollIntoView({ block: "start" })); await p.screenshot({ path: `${OUT}/${profil.nom}-${nom}.png` }); };

    // Aucun assistant branché, section pliée.
    await attendre(profil.sansAssistant);
    assert.equal(await section.getAttribute("open"), null, "Section pliée au départ");
    await montrer("1-pliee");
    await section.locator("summary").click();
    await section.locator("[data-planche-assistant-vol-agents]").waitFor();
    await montrer("2-sans-assistant");

    // L'assistant est branché par un jeton ; la demande se copie, Fadi n'envoie rien.
    const r = await ctx.request.post(`${BASE}/sandbox/agents/jetons`, { headers: { origin: new URL(BASE).origin }, data: { nom: "<b>Mon assistant</b>", motDePasse: mdp, plancheId: id } });
    assert.equal(r.status(), 201, await r.text());
    const jeton = await r.json();
    let appels = 0;
    const outil = async (name, args) => {
      const x = await ctx.request.post(`${BASE}/mcp/planche`, { headers: { Authorization: `Bearer ${jeton.jeton}` }, data: { jsonrpc: "2.0", id: ++appels, method: "tools/call", params: { name, arguments: { plancheId: id, ...args } } } });
      const j = await x.json();
      return { statut: x.status(), erreur: j.error, contenu: j.result?.structuredContent };
    };
    const proposer = async (lot) => (await outil("planche_presentation_proposer", { lot })).contenu;
    await attendre(profil.aucune);
    assert(await commande("copier-demande-vol").isDisabled(), "Rien à copier sans demande");
    await section.locator("[data-planche-assistant-vol-demande]").fill(profil.demande);
    await commande("copier-demande-vol").click();
    await section.locator('[data-planche-assistant-vol-avis="copiee"]').waitFor();
    const copie = await p.evaluate(() => navigator.clipboard.readText());
    assert(copie.startsWith(profil.demande) && copie.includes(id) && !copie.includes("Témoin AP"), copie);
    await montrer("3-demande");

    // Lecture : ni emplacement, ni coordonnées du dessin.
    const lu = (await outil("planche_presentation_lire", {})).contenu;
    assert.equal(lu.version, 1);
    assert.doesNotMatch(JSON.stringify(lu), /43[23]\d\.|87[67]\d\.|emplacement|latitude|altitude|modele/);
    const rang = lu.plans.find((x) => x.nom === "Séjour").plan, entree = lu.plans.find((x) => x.nom === "Entrée").plan;
    const base = { versionBase: 1, demande: profil.demande, plans: [{ plan: rang, duree: lu.plans[rang].duree * 3 }] };
    // Refus.
    assert.deepEqual((await proposer({ ...base, plans: [{ plan: rang, texte: "Séjour de 70 m²" }] })).problemes, [{ motif: "texte-valeur", plan: rang, detail: "70 m²" }]);
    assert.deepEqual((await proposer({ ...base, plans: [{ plan: rang, texte: "Séjour de 2 045 m²" }] })).problemes, [{ motif: "texte-valeur", plan: rang, detail: "2 045 m²" }]);
    assert.equal((await proposer({ ...base, plans: [{ plan: 90, duree: 1 }] })).problemes[0].motif, "plan-inconnu");
    assert.equal((await proposer({ ...base, versionBase: 7 })).motif, "perimee");
    assert.match((await outil("planche_presentation_proposer", { lot: { ...base, script: "x" } })).erreur.message, /invalide/);
    assert.equal((await proposer(base)).essai, 1);
    const cible = lu.plans[entree].cible;
    const complete = { ...base, plans: [{ ...base.plans[0], texte: profil.texte }, { plan: entree, cible: { ...cible, x: cible.x + 1 } }], ambiance: { halo: !lu.ambiance.halo }, hypotheses: [profil.hypothese] };
    const depot = await proposer(complete);
    assert.equal(depot.essai, 2);

    // Proposition reçue : texte de l'assistant affiché tel quel, rien d'écrit.
    const avant = await modele(), pasAvant = await pas();
    await attendre(profil.essai);
    assert.match(await section.locator(`[data-planche-assistant-vol-changement="plan:${rang}:duree"]`).textContent(), profil.duree);
    assert.equal(await section.locator("b", { hasText: "Mon assistant" }).count(), 0, "Le nom du jeton n'est pas interprété");
    assert(await section.getByText("<b>Mon assistant</b>").count(), "Le nom du jeton est affiché tel quel");
    await section.locator("[data-planche-assistant-vol-hypothese]").waitFor();
    assert.equal(await p.locator(`[data-planche-visee-vol="${entree + 1}"]`).count(), 1, "Visée proposée en pointillé dans la vue");
    await p.waitForFunction(() => !document.querySelector('[data-section-pliable="assistant-vol"] [data-planche-commande="accepter-proposition-vol"]').disabled);
    const boutons = await section.locator(".planche-assistant-vol-barre button, .planche-assistant-vol-changement").evaluateAll((l) => l.map((b) => b.getBoundingClientRect().height));
    assert(boutons.every((h) => h >= 44), `Cibles d'au moins 44 px : ${boutons}`);
    assert.match(await section.locator(`[data-planche-assistant-vol-changement="plan:${entree}:visee"]`).textContent(), profil.visee);
    assert((await section.locator(`[data-planche-assistant-vol-changement="plan:${rang}:texte"]`).textContent()).includes("45\u00a0m²"), "La valeur et son unité restent ensemble");
    assert(await resume.evaluate((e) => [e, ...e.children].every((x) => x.scrollWidth <= x.clientWidth + 1)), "Le résumé, numéro d'essai compris, se lit en entier");
    await montrer("4-proposition");
    // Les trois décisions restent à l'écran, où que la liste soit défilée.
    const visibles = () => section.locator(".planche-assistant-vol-barre button").evaluateAll((l) => l.every((b) => { const r = b.getBoundingClientRect(), x = document.elementFromPoint(r.x + r.width / 2, r.y + r.height - 4); return r.bottom <= innerHeight && !!x && b.contains(x); }));
    assert(await visibles(), "Refuser, Prévisualiser et Accepter visibles en haut de la liste");
    await section.locator(".planche-assistant-vol-barre").evaluate((e) => e.scrollIntoView({ block: "end" }));
    await p.screenshot({ path: `${OUT}/${profil.nom}-4b-proposition-bas.png` });
    await commande("previsualiser-proposition-vol").click();
    await p.locator("[data-planche-bandeau-vol]").waitFor();
    assert(await panneau.locator('[data-planche-commande="accepter-plan-de-vol"]').isDisabled(), "Rien ne s'accepte pendant la prévisualisation");
    await p.screenshot({ path: `${OUT}/${profil.nom}-5-previsualisation.png` });
    await p.keyboard.press("Escape");
    await p.locator("[data-planche-bandeau-vol]").waitFor({ state: "detached" });
    assert.deepEqual(await modele(), avant, "Prévisualiser n'écrit rien");
    assert.equal(await pas(), pasAvant);

    // Un changement décoché, le reste accepté en un pas ; Annuler rend l'état d'avant.
    await section.locator(`[data-planche-assistant-vol-changement="plan:${rang}:texte"]`).click();
    if (profil.tactile) await commande("accepter-proposition-vol").tap();
    else await raccourci("accepter-proposition-vol", "9");
    await section.locator('[data-planche-assistant-vol-avis="appliquee"]').waitFor();
    assert.equal(await pas(), pasAvant + 1, "Un seul pas d'annulation");
    const apres = (await modele()).annotations.planDeVol.plans;
    assert(Math.abs(apres[rang].duree - avant.annotations.planDeVol.plans[rang].duree * 3) < 1e-9);
    assert.equal(apres[rang].texte, undefined, "Le changement décoché n'est pas écrit");
    assert(Math.abs(apres[entree].cible.x - avant.annotations.planDeVol.plans[entree].cible.x - 1) < 0.002);
    assert.equal((await outil("planche_proposition_etat", { propositionId: depot.propositionId })).contenu.etat, "appliquee");
    assert.equal((await outil("planche_presentation_lire", {})).contenu.version, 2);
    const ecriture = enregistre(avant.annotations.planDeVol.plans[rang].duree);
    await historique("annuler", "z");
    assert((await ecriture).ok());
    assert.deepEqual((await modele()).annotations.planDeVol, avant.annotations.planDeVol, "Annuler rend l'état d'avant");

    // Trois essais au plus avant une décision ; refuser rouvre le compte.
    const v3e = (await outil("planche_presentation_lire", {})).contenu.version;
    for (const essai of [1, 2, 3]) assert.equal((await proposer({ ...base, versionBase: v3e })).essai, essai);
    assert.equal((await proposer({ ...base, versionBase: v3e })).motif, "essai");
    await commande("refuser-proposition-vol").click();
    await section.locator('[data-planche-assistant-vol-avis="refusee"]').waitFor();
    assert.equal((await proposer({ ...base, versionBase: v3e })).essai, 1);
    await commande("accepter-proposition-vol").waitFor();
    // Dessin changé : la proposition est dépassée.
    const retour = enregistre(apres[rang].duree);
    await historique("retablir", "y");
    await attendre(profil.depassee);
    assert.equal(await commande("accepter-proposition-vol").count(), 0);
    assert((await retour).ok());
    assert.equal((await commande("refuser-proposition-vol").textContent()).trim(), profil.fermer);
    await montrer("6-depassee");
    await commande("refuser-proposition-vol").click();
    await attendre(profil.aucune);

    // Jeton révoqué : sa proposition est retirée, l'accord n'est plus possible.
    const v4 = (await outil("planche_presentation_lire", {})).contenu.version;
    assert.equal((await proposer({ ...base, versionBase: v4, plans: [{ plan: rang, duree: 77 }] })).etat, "attente");
    await commande("accepter-proposition-vol").waitFor();
    const [attente] = (await (await ctx.request.get(`${BASE}/sandbox/agents/presentations/${id}`)).json()).propositions;
    const revoque = await ctx.request.post(`${BASE}/sandbox/agents/jetons/${jeton.id}/revoquer`, { headers: { origin: new URL(BASE).origin } });
    assert(revoque.ok());
    const refus = await ctx.request.post(`${BASE}/sandbox/agents/presentations/accepter`, { headers: { origin: new URL(BASE).origin }, data: { planche: id, id: attente.id, empreinte: attente.empreinte } });
    assert.equal(refus.status(), 404, "Un jeton révoqué retire sa proposition");
    await attendre(profil.sansAssistant);
    assert.equal(await commande("accepter-proposition-vol").count(), 0);
    assert.deepEqual(erreurs, []);
    console.log(`✓ ${profil.nom} : lecture sans position, refus, prévisualisation, changement décoché, accord en un pas, trois essais, dessin changé, jeton révoqué`);
  } finally { await ctx.close(); }
}
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH ?? undefined });
const voulus = process.env.PROFIL ? PROFILS.filter((x) => x.nom === process.env.PROFIL) : PROFILS;
try { for (const profil of voulus) await recette(navigateur, profil); } finally { await navigateur.close(); }
