/** F23.5 / A15 : catalogue, aperçu, refus et journal d'une proposition native. */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, watch } from "node:fs";
import { inscrireDansLaPage } from "./lib-inscription.mjs";

// Playwright 1.56.0 : cette option expérimentale remonte les requêtes du service worker au contexte Chromium.
process.env.PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS = "1";
const { chromium } = await import("playwright");

const base=(process.env.BASE_URL??"http://localhost:3001").replace(/\/$/,"");
const origineApplication = new URL(base).origin;
// Le banc qui lance l'API avec la sonde fournit ce fichier. Le contrôle du navigateur s'exécute dans tous les cas.
const releveApi = process.env.FADI_E2E_A15_SORTIES_API;
const idReleve = releveApi ? randomBytes(16).toString("hex") : null;
const entetesReleve = idReleve ? { "x-fadi-recette-a15": idReleve } : {};

function attendreFenetreApi() {
  return new Promise((resolve, reject) => {
    const surveillance = watch(releveApi, verifier);
    const delai = setTimeout(() => terminer(new Error("Borne de fin du relevé API A15 absente")), 10_000);
    surveillance.once("error", terminer);
    verifier();

    function terminer(erreur, mesures) {
      clearTimeout(delai);
      surveillance.close();
      if (erreur) reject(erreur);
      else resolve(mesures);
    }

    function verifier() {
      try {
        // Un autre fil d'exécution peut être en train d'écrire la dernière ligne.
        const lignes = readFileSync(releveApi, "utf8").split("\n").slice(0, -1).filter(Boolean)
          .map((ligne) => JSON.parse(ligne));
        const fin = lignes.findIndex((ligne) => ligne.id === idReleve && ligne.borne === "fin");
        if (fin === -1) return;
        const debut = lignes.findIndex((ligne) => ligne.id === idReleve && ligne.borne === "debut");
        assert.ok(debut >= 0 && debut < fin, "La première proposition doit ouvrir le relevé avant sa fermeture");
        terminer(null, lignes.slice(debut + 1, fin));
      } catch (erreur) {
        terminer(erreur);
      }
    }
  });
}

const navigateur=await chromium.launch({executablePath:process.env.CHROMIUM_PATH??undefined});
const id="recette-agents-catalogue";
const mot=()=>randomBytes(18).toString("hex")+"Z1!";
const modele={
  racine:{
    sommets:Object.fromEntries([[0,0],[4,0],[4,3],[0,3]].map(([x,y],i)=>[`s${i+1}`,{id:`s${i+1}`,position:{x,y,z:0}}])),
    aretes:Object.fromEntries([0,1,2,3].map(i=>[`e${i+5}`,{id:`e${i+5}`,a:`s${i+1}`,b:`s${(i+1)%4+1}`}])),
    faces:{f9:{id:"f9",exterieur:["s1","s2","s3","s4"],trous:[],normale:{x:0,y:0,z:1}}},
    courbes:{},occurrences:{},
  },definitions:{},prochainId:10,
};
async function compte(label){
  const ctx=await navigateur.newContext({viewport:{width:1440,height:920},locale:"fr-CH",extraHTTPHeaders:entetesReleve});
  const origines = [];
  ctx.on("request", (requete) => origines.push(new URL(requete.url()).origin));
  const p=await ctx.newPage(), erreurs=[], mdp=mot();
  p.on("pageerror",e=>erreurs.push(e.message));
  await inscrireDansLaPage(p,`f235-${label}-${Date.now()}@example.com`,mdp,base);
  await p.waitForURL(/\/(accueil|projets)$/);
  const put=await ctx.request.put(`${base}/sandbox/planches/${id}`,{data:{nom:`Planche ${label}`,modele,versionBase:0,operations:[]}});
  assert.equal(put.status(),200,await put.text());
  return {ctx,p,mdp,erreurs,origines};
}
const jeton=async (c,nom)=>{
  const r=await c.ctx.request.post(`${base}/sandbox/agents/jetons`,{data:{nom,motDePasse:c.mdp,plancheId:id}});
  assert.equal(r.status(),201,await r.text());return r.json();
};
const outil=async (req,key,name,args,borne)=>{
  const headers = { Authorization: `Bearer ${key.jeton}`, ...entetesReleve };
  if (idReleve && name === "planche_proposer") headers["x-fadi-recette-a15-proposition"] = "1";
  if (idReleve && borne) headers["x-fadi-recette-a15-borne"] = borne;
  const p=await req.post(`${base}/mcp/planche`,{headers,data:{jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:args}}});
  if(p.status()!==200)return {statut:p.status()};
  const j=await p.json();return j.result??j;
};
try {
  const a=await compte("A"),{p,ctx}=a,A=await jeton(a,"Agent métier");
  await p.goto(`${base}/sandbox`);await p.waitForFunction(()=>!!window.fadiPlanche);
  await p.locator("[data-planche-menu-ouvrir]").click();await p.locator("[data-planche-menu-item='ouvrir']").click();
  await p.locator(`[data-planche-ouvrir-compte='${id}']`).or(p.locator(`[data-planche-ouvrir='${id}']`)).first().click();
  await p.waitForFunction(()=>window.fadiPlanche?.modele().racine.faces.f9);
  await p.locator("[data-planche-bouton-agents]").click();
  const cat=p.locator("[data-planche-catalogue-agents]");
  await cat.locator("summary").click();
  await cat.getByRole("searchbox").fill("épaisseur");
  await cat.locator('[data-planche-catalogue-action="epaissirdalle"]').waitFor();
  assert.equal(await cat.locator('[data-planche-catalogue-action="declarerlocal"]').count(),0);
  await cat.getByRole("searchbox").fill("local");
  await cat.locator('[data-planche-catalogue-action="declarerlocal"]').waitFor();
  assert.equal(await cat.locator("[data-planche-catalogue-action] button").count(),0);

  const panneau = p.locator("[data-planche-agents-propositions]");
  const demande = "Déclarer le local explicite";
  const nom = "Local témoin";
  const hypothese = { texte: "Le local concerne la face sélectionnée", motif: "Témoin de recette A15" };
  const local = { face: "f9", numero: "01", nom: "Salon" };
  const appeler = async (name, args = {}, borne) =>
    (await outil(ctx.request, A, name, { plancheId: id, ...args }, borne)).structuredContent;
  const poste = (ids, borne) => appeler("planche_proposer", { lot: {
    versionBase: 1,
    portee: { genre: "selection", ids },
    demande,
    proposition: { contrat: "planche-actions/1", nom, hypotheses: [hypothese],
      actions: [{ action: "declarerlocal", params: local }] },
  } }, borne);
  const lireDessin = () => p.evaluate(() => ({ modele: window.fadiPlanche.modele(), pas: window.fadiPlanche.pas() }));
  const lireJournal = async (borne) => {
    const headers = { ...entetesReleve };
    if (idReleve && borne) headers["x-fadi-recette-a15-borne"] = borne;
    const r = await ctx.request.get(`${base}/sandbox/agents/propositions/${id}/journal`, { headers });
    assert.equal(r.status(), 200, await r.text());
    return (await r.json()).propositions;
  };
  const statut = async (propositionId) => (await appeler("planche_proposition_etat", { propositionId })).etat;
  const bouton = (propositionId) => panneau.locator(`[data-planche-agent-proposition="${propositionId}"]`);
  const dessinInitial = await lireDessin();
  const plancheInitiale = await appeler("planche_lire");
  const journalInitial = await lireJournal();
  assert.equal(plancheInitiale.version, 1);
  assert.deepEqual(Object.values(dessinInitial.modele.annotations?.locaux ?? {}), []);
  assert.deepEqual(journalInitial, []);
  const verifierPlancheInchangee = async (etape) => {
    assert.deepEqual(await lireDessin(), dessinInitial, `${etape} : modèle et pas`);
    assert.deepEqual(await appeler("planche_lire"), plancheInitiale, `${etape} : Planche enregistrée`);
    assert.deepEqual(await lireJournal(), journalInitial, `${etape} : journal des applications`);
  };

  const rejetHorsPortee = await poste(["e5"], "debut");
  assert.equal(rejetHorsPortee.etat, "refusee");
  assert.equal(rejetHorsPortee.motif, "portee");
  const premiere = await poste([local.face]);
  assert.equal(premiere.etat, "attente");
  await bouton(premiere.propositionId).click();
  const article = panneau.locator(`[data-planche-agent-proposition-choisie="${premiere.propositionId}"]`);
  const contenu = await article.innerText();
  assert.match(contenu, /Agent métier\s*:\s*Déclarer le local explicite/);
  assert.match(contenu, /Proposition sur la version 1\b/);
  assert.match(contenu, /Sélection autorisée\s*:\s*f9\b/);
  assert.ok(contenu.includes(`${hypothese.texte} (${hypothese.motif})`));
  await p.waitForFunction(() => {
    const apercu = window.fadiPlanche.apercuConge();
    return apercu?.bleu === 1 && apercu.rouge === 0;
  });
  await verifierPlancheInchangee("Aperçu du local");

  await article.locator("[data-planche-agent-proposition-refuser]").click();
  await panneau.locator('[data-planche-agent-proposition-avis="refusee"]').waitFor();
  await bouton(premiere.propositionId).waitFor({ state: "detached" });
  await p.waitForFunction(() => {
    const apercu = window.fadiPlanche.apercuConge();
    return apercu !== null && Object.keys(apercu).length === 0;
  });
  assert.equal(await statut(premiere.propositionId), "refusee");
  await verifierPlancheInchangee("Après le refus humain");

  const seconde = await poste([local.face]);
  assert.equal(seconde.etat, "attente");
  assert.notEqual(seconde.propositionId, premiere.propositionId);
  await bouton(seconde.propositionId).click();
  assert.equal(await statut(seconde.propositionId), "attente");
  await verifierPlancheInchangee("Seconde proposition en attente");

  await panneau.locator("[data-planche-agent-proposition-accepter]").click();
  await panneau.locator('[data-planche-agent-proposition-avis="appliquee"]').waitFor();
  await p.waitForFunction((pas) => window.fadiPlanche.pas() === pas + 1, dessinInitial.pas);
  const dessinApplique = await lireDessin();
  const locaux = Object.values(dessinApplique.modele.annotations?.locaux ?? {});
  assert.equal(locaux.length, 1);
  assert.deepEqual({ face: locaux[0].face, numero: locaux[0].numero, nom: locaux[0].nom }, local);
  const plancheAppliquee = await appeler("planche_lire");
  assert.equal(plancheAppliquee.version, 2);
  assert.equal(await statut(premiere.propositionId), "refusee");
  assert.equal(await statut(seconde.propositionId), "appliquee");

  const journal = await lireJournal();
  assert.deepEqual(journal.map((entree) => entree.id), [seconde.propositionId]);
  const [application] = journal;
  assert.equal(application.acteur, "agent");
  assert.equal(application.demande.demande, demande);
  assert.equal(application.demande.proposition.nom, nom);
  assert.match(application.empreinte, /^[a-f0-9]{64}$/);
  assert.ok(Number.isFinite(Date.parse(application.date)));
  const historique = panneau.locator('[data-section-pliable="agents-propositions-journal"]');
  await historique.locator(":scope > summary").click();
  const entree = historique.locator(".planche-section-corps > details");
  await entree.getByText(`Agent : ${nom}`, { exact: true }).click();
  assert.equal(await entree.locator("p").innerText(), demande);
  assert.equal(await entree.locator("code").innerText(), application.empreinte);
  if (releveApi) {
    assert.deepEqual(await lireJournal("fin"), journal);
    const fenetre = await attendreFenetreApi();
    const mesures = fenetre.filter((ligne) => ligne.id === idReleve);
    for (const [phase, attendues] of [["proposition", 3], ["refus", 1], ["accord", 1]]) {
      const recues = mesures.filter((ligne) => ligne.phase === phase && ligne.statut === 200).length;
      assert.equal(recues, attendues, `Requêtes API observées dans la phase ${phase}`);
    }
    const sortiesApi = fenetre.filter((ligne) => ligne.sortie);
    assert.equal(sortiesApi.length, 0, `Sorties HTTP de l’API : ${sortiesApi.map((ligne) => ligne.sortie).join(", ")}`);
    console.log("A15 : requêtes API observées", JSON.stringify({ requetes: mesures.length, sortiesHttp: sortiesApi.length }));
  }
  assert.ok(a.origines.includes(origineApplication), "Au moins une requête de page doit être observée");
  assert.deepEqual(
    [...new Set(a.origines)].filter((origine) => origine !== origineApplication),
    [],
    "Sorties réseau du contexte Chromium hors de l’origine de l’application et de son API",
  );
  console.log("A15 : requêtes réseau du contexte Chromium", JSON.stringify({ origine: origineApplication, requetes: a.origines.length }));
  assert.deepEqual(a.erreurs,[]);
  console.log("A15 : aperçu sans modification, refus humain sans écriture et application en un pas", JSON.stringify({
    demande, jeton: "Agent métier", portee: [local.face], versionAvant: plancheInitiale.version,
    versionApres: plancheAppliquee.version, refusee: premiere.propositionId,
    journal: { id: application.id, acteur: application.acteur, date: application.date, empreinte: application.empreinte },
  }));
} finally { await navigateur.close(); }
