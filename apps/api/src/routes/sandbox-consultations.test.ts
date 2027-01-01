/**
 * Liens de consultation de la Planche (cas 4, étape 7d : D11-F18-018) — intégration contre PostgreSQL : création d'une
 * copie figée (dessin relu, champ fautif nommé), lecture publique sans compte, révocation, échéance, isolation.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createHash } from "node:crypto";
import { ajouterNiveau, creerLocal, saisirSurface, figerDossierConsultation, modifierAnnotations, REGLAGES_DEFAUT, creerPointVisite, type RubriqueConsultation, ajouterReference, referencesDe, pieceVisaC5, consignerRetourC5, retoursC5, ajouterDepuisBibliotheque, ajouterRectangle, ajouterSegments, grouper, modeleVide, v3, type Modele } from "@parcours/sandbox-planche-model";
import { createApp } from "../app.js";
import { LIENS_ACTIFS_MAX } from "./sandbox-consultations.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { inscrire } from "../test-helpers/inscription.js";

const app = createApp();
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

async function compte(email: string) {
  const client = request.agent(app);
  const r = await inscrire(client, email, "correct-horse-battery");
  expect(r.status).toBe(201);
  return client;
}
const dessin = () => JSON.parse(JSON.stringify(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele));

describe("Liens de consultation — /sandbox/consultations et /consultation/api", () => {
  it("101 retire les avis du dépôt et des anciens liens publics, sans modifier la Planche privée", async () => {
    const a=await compte("consult-visa@example.com");
    const r=ajouterReference(dessin(),{nom:"Essai",format:"ifc",echelle:1,triangles:1,date:"2026-12-20",
      fichier:{id:"sbxref_123e4567-e89b-12d3-a456-426614174000",empreinte:"a".repeat(64),taille:1234}});
    if(!r.ok)throw Error(r.erreur);
    const piece=pieceVisaC5(r.modele,referencesDe(r.modele)[0]!,[0,0,0,1,0,0,0,1,0],0,"Essai")!;
    const m=consignerRetourC5(dessin(),{piece:{...piece,sha256:"b".repeat(64)},indice:"A",auteur:"PRIVE_101",source:"Essai",date:"2026-12-20",avis:"À revoir"})!;
    expect(retoursC5(m)).toHaveLength(1);
    const plan="/sandbox/planches/p1";
    const sauve=await a.put(plan).send({nom:"Plan",modele:m,versionBase:0,operations:[]});
    expect(sauve.status).toBeGreaterThanOrEqual(200);
    expect(sauve.status).toBeLessThan(300);
    const c=await a.post("/sandbox/consultations").send({nom:"Test",modele:m,mesure:true,echeance:null}).expect(201);
    const jeton=c.body.lien.jeton;
    const publicSansAvis=async()=>{
      const p=await request(app).get(`/consultation/api/${jeton}`).expect(200);
      expect(JSON.stringify(p.body)).not.toContain("PRIVE_101");
      expect(retoursC5(p.body.modele)).toEqual([]);
    };
    const depot=await pool.query("SELECT modele FROM sandbox_consultations WHERE jeton=$1",[jeton]);
    expect(JSON.stringify(depot.rows)).not.toContain("PRIVE_101");
    await publicSansAvis();
    await pool.query("UPDATE sandbox_consultations SET modele=$1 WHERE jeton=$2",[JSON.stringify(m),jeton]);
    await publicSansAvis();
    expect(retoursC5((await a.get(plan).expect(200)).body.modele)).toEqual(retoursC5(m));
  });

  it("crée une copie figée, la lit sans compte, la révoque", async () => {
    const a = await compte("consult-a@example.com");
    const m = dessin();
    const c = await a.post("/sandbox/consultations").send({ nom: " Maison Rivaz ", modele: m, echeance: null, mesure: true });
    expect(c.status).toBe(201);
    const jeton = c.body.lien.jeton as string;
    expect(jeton).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(c.body.lien).toMatchObject({ nom: "Maison Rivaz", echeance: null, mesure: true, revoqueLe: null });
    expect((await a.get("/sandbox/consultations")).body.liens.map((l: { jeton: string }) => l.jeton)).toEqual([jeton]);
    // Sans compte : le dessin figé, lecture seule.
    const p = await request(app).get(`/consultation/api/${jeton}`);
    expect(p.status).toBe(200);
    expect(p.headers["cache-control"]).toContain("no-store");
    expect(p.body).toMatchObject({ nom: "Maison Rivaz", mesure: true });
    expect(Object.keys(p.body.modele.racine.faces)).toHaveLength(1);
    // Révoqué : indisponible, sans dire pourquoi.
    const r = await a.post(`/sandbox/consultations/${jeton}/revoquer`).send({});
    expect(r.status).toBe(200);
    expect(r.body.lien.revoqueLe).not.toBeNull();
    const q = await request(app).get(`/consultation/api/${jeton}`);
    expect(q.status).toBe(404);
    expect(q.body.error).toBe("indisponible");
  });

  it("n'envoie que les rubriques cochées, liens antérieurs compris ; la position suit la case et le droit d'export", async () => {
    // Valeurs fictives : aucun lieu réel.
    const lieu = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 1.054, adresse: "TEMOIN-LIEU" };
    const base = dessin() as Modele & { annotations?: { reglages?: object } };
    const local = creerLocal(base, Object.keys(base.racine.faces)[0]!, { numero: "1", nom: "LOCAL-TEMOIN" });
    if (!local.ok) throw Error(local.erreur);
    const complet = saisirSurface(local.modele, "p", { genre: "part", local: local.id, categorie: "SU", source: "SOURCE-TEMOIN", pourcentage: 75 })!;
    const situe = { ...complet, annotations: { ...complet.annotations!, reglages: { ...complet.annotations!.reglages!, emplacement: lieu } } } as Modele;
    const fige = (rubriques: RubriqueConsultation[], position = false) => figerDossierConsultation(situe, { revision: "r1", rubriques, ...(position ? { position: true as const, planche: "p1" } : {}) })!;
    const temoins = ["TEMOIN-LIEU", "LOCAL-TEMOIN", "SOURCE-TEMOIN"];
    const lire = async (jeton: string) => { const r = await request(app).get(`/consultation/api/${jeton}`).expect(200); return temoins.filter((x) => JSON.stringify(r.body).includes(x)); };
    const a = await compte("consult-rubriques@example.com"), b = await compte("consult-proprietaire@example.com");
    const creer = (modele: Modele) => a.post("/sandbox/consultations").send({ nom: "Maison", modele, mesure: true, echeance: null });
    const sans = (await creer(fige([])).expect(201)).body.lien.jeton as string, avec = (await creer(fige(["surfaces"])).expect(201)).body.lien.jeton as string;
    expect(await lire(sans)).toEqual([]);
    expect(await lire(avec)).toEqual(["LOCAL-TEMOIN", "SOURCE-TEMOIN"]);
    // Un lien antérieur gardait la copie complète : la lecture ne la sert plus.
    await pool.query("UPDATE sandbox_consultations SET modele = $1 WHERE jeton = $2", [JSON.stringify(situe), sans]);
    expect(await lire(sans)).toEqual([]);
    await pool.query("UPDATE sandbox_consultations SET modele = $1 WHERE jeton = $2", [JSON.stringify(fige([], true)), sans]);
    await request(app).get(`/consultation/api/${sans}`).expect(404);
    // Position : une Planche du compte, enregistrée avec ce même emplacement et rattachée à un projet qu'il peut exporter.
    const refus = async (modele: Modele) => { const r = await creer(modele); return { statut: r.status, motif: r.body.motif as string }; };
    expect(await refus(fige([], true))).toEqual({ statut: 403, motif: "planche" });
    await a.put("/sandbox/planches/p1").send({ nom: "Plan", modele: situe, versionBase: 0, operations: [] });
    await a.put("/sandbox/planches/p2").send({ nom: "Autre", modele: dessin(), versionBase: 0, operations: [] });
    expect(await refus(fige([], true))).toEqual({ statut: 403, motif: "projet" });
    const autre = figerDossierConsultation(situe, { revision: "r1", rubriques: [], position: true, planche: "p2" })!;
    expect(await refus(autre)).toEqual({ statut: 403, motif: "planche" });
    const id = async (email: string) => (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
    const moi = await id("consult-rubriques@example.com"), lui = await id("consult-proprietaire@example.com");
    const sien = (await a.post("/projects").send({ code: "P.901", name: "Sien" })).body.id as string, projet = (await b.post("/projects").send({ code: "P.902", name: "Fictif" })).body.id as string;
    const rattacher = (cle: string, p: string) => pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ($1, $2, $3, 'planche', 'p1')", [cle, p, moi]);
    await rattacher("pc-sien", sien);
    // Rattachée à un projet qui ne dit pas son site : rien ne prouve que ce lieu est le sien.
    expect(await refus(fige([], true))).toEqual({ statut: 403, motif: "site" });
    await pool.query("UPDATE projects SET site_observations = $1 WHERE id = $2", [JSON.stringify({ geographic: { latitude: lieu.latitude, longitude: lieu.longitude } }), sien]);
    const jeton = (await creer(fige([], true)).expect(201)).body.lien.jeton as string;
    expect(await lire(jeton)).toEqual(["TEMOIN-LIEU"]);
    // Rattachée aussi au projet d'un autre, sans export : ni création, ni lecture, même une fois détachée par lui.
    await rattacher("pc-consult", projet);
    expect(await refus(fige([], true))).toEqual({ statut: 403, motif: "export" });
    expect(await lire(jeton)).toEqual([]);
    await pool.query("UPDATE projets_contenus SET detache_le = now() WHERE id = 'pc-consult'");
    expect(await lire(jeton)).toEqual([]);
    // Droit rendu, lien créé, puis droit retiré et Planche détachée par son auteur : le lien ne montre plus la position.
    const proprietaire = (u: string) => pool.query("UPDATE projects SET owner_id = $1 WHERE id = $2", [u, projet]);
    await proprietaire(moi);
    const second = (await creer(fige([], true)).expect(201)).body.lien.jeton as string;
    expect(await lire(second)).toEqual(["TEMOIN-LIEU"]);
    await proprietaire(lui);
    await pool.query("DELETE FROM projets_contenus WHERE id = 'pc-consult'");
    expect([await lire(second), await lire(jeton)]).toEqual([[], []]);
    // Le projet reste en cause pour cette Planche et pour une copie du même lieu, même supprimé par son propriétaire.
    expect(await refus(fige([], true))).toEqual({ statut: 403, motif: "export" });
    await a.put("/sandbox/planches/p3").send({ nom: "Copie", modele: situe, versionBase: 0, operations: [] });
    await pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ('pc-copie', $1, $2, 'planche', 'p3')", [sien, moi]);
    const copie = figerDossierConsultation(situe, { revision: "r1", rubriques: [], position: true, planche: "p3" })!;
    expect(await refus(copie)).toEqual({ statut: 403, motif: "export" });
    await pool.query("DELETE FROM projects WHERE id = $1", [projet]);
    expect(await refus(copie)).toEqual({ statut: 403, motif: "export" });
    // Son propre projet, supprimé, ne lui retient rien ; la trace part avec le compte et n'a pas le nom du lieu.
    await pool.query("DELETE FROM planches_projets_traces WHERE projet_id = $1", [projet]);
    const passe = (await a.post("/projects").send({ code: "P.903", name: "Passé" })).body.id as string;
    await rattacher("pc-passe", passe);
    await pool.query("DELETE FROM projects WHERE id = $1", [passe]);
    const dernier = (await creer(copie).expect(201)).body.lien.jeton as string;
    expect(await lire(dernier)).toEqual(["TEMOIN-LIEU"]);
    const traces = (await pool.query<{ propre_supprime: boolean; lieu: object }>("SELECT propre_supprime, lieu FROM planches_projets_traces WHERE projet_id = $1", [passe])).rows;
    expect(traces).toEqual([{ propre_supprime: true, lieu: { longitude: 2.345678, latitude: 1.234567 } }]);
    // Planche située sur le site d'un projet, jamais rattachée : le projet est gardé dès l'enregistrement.
    const site = { ...situe, annotations: { ...situe.annotations!, reglages: { ...situe.annotations!.reglages!, emplacement: { ...lieu, latitude: 11.5, longitude: 12.5 } } } } as Modele;
    const auSite = figerDossierConsultation(site, { revision: "r1", rubriques: [], position: true, planche: "p4" })!;
    const prete = (await a.post("/projects").send({ code: "P.904", name: "Prêté" })).body.id as string;
    await pool.query("UPDATE projects SET site_observations = $1 WHERE id = $2", [JSON.stringify({ geographic: { latitude: 11.5, longitude: 12.5 } }), prete]);
    await a.put("/sandbox/planches/p4").send({ nom: "Au site", modele: site, versionBase: 0, operations: [] });
    expect((await pool.query("SELECT 1 FROM planches_projets_traces WHERE planche_id = 'p4' AND projet_id = $1", [prete])).rowCount).toBe(1);
    await pool.query("UPDATE projects SET owner_id = $1 WHERE id = $2", [lui, prete]);
    await pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ('pc-site', $1, $2, 'planche', 'p4')", [sien, moi]);
    expect(await refus(auSite)).toEqual({ statut: 403, motif: "export" });
    // Coordonnées écrites : refus à l'auteur, avec l'objet en cause et sans ses nombres.
    const ecrit = await a.post("/sandbox/consultations").send({ nom: "X = 111111,11 Y = 222222,22", modele: dessin(), mesure: true, echeance: null });
    expect({ statut: ecrit.status, corps: ecrit.body }).toMatchObject({ statut: 422, corps: { error: "position", motif: "texte-coordonnees", objets: [{ genre: "planche" }] } });
    expect(JSON.stringify(ecrit.body)).not.toContain("111111");
  });

  it("droit d'export retiré : le lien déjà créé sert aussitôt la copie rangée sans la position, visite comprise", async () => {
    // Valeurs fictives : aucun lieu réel.
    const lieu = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 1.054, adresse: "TEMOIN-LIEU" };
    const n = ajouterNiveau(dessin(), { nom: "REZ-TEMOIN", altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    const l = creerLocal(n.modele, Object.keys(n.modele.racine.faces)[0]!, { numero: "1", nom: "SALLE-TEMOIN", hauteur: 3 });
    if (!l.ok) throw Error(l.erreur);
    const base = l.modele, plus = ajouterRectangle(base, v3(20, 0, 0), v3(5, 0, 0), v3(0, 5, 0)).modele;
    const neuf = (k: "faces" | "aretes") => Object.keys(plus.racine[k]).filter((i) => !base.racine[k][i]);
    const g = grouper(plus, [...neuf("faces"), ...neuf("aretes")]);
    const objet = { ...g.modele.racine.occurrences[g.occurrence]!, donnees: { terrain: "fictif" } };
    const modele = { ...g.modele, racine: { ...g.modele.racine, occurrences: { [g.occurrence]: objet } },
      annotations: { ...g.modele.annotations, reglages: { ...g.modele.annotations?.reglages, emplacement: lieu } } } as unknown as Modele;
    const a = await compte("consult-retrait@example.com");
    await compte("consult-retrait-autre@example.com");
    const id = async (email: string) => (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
    const moi = await id("consult-retrait@example.com"), lui = await id("consult-retrait-autre@example.com");
    const projet = (await a.post("/projects").send({ code: "P.911", name: "Fictif" })).body.id as string;
    await pool.query("UPDATE projects SET site_observations = $1 WHERE id = $2", [JSON.stringify({ geographic: { latitude: lieu.latitude, longitude: lieu.longitude } }), projet]);
    await a.put("/sandbox/planches/p1").send({ nom: "Plan", modele, versionBase: 0, operations: [] }).expect(200);
    await pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ('pc-retrait', $1, $2, 'planche', 'p1')", [projet, moi]);
    const fige = figerDossierConsultation(modele, { revision: "r1", rubriques: ["visite"], position: true, planche: "p1" })!;
    const echeance = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + 30 * 86_400_000));
    const jeton = (await a.post("/sandbox/consultations").send({ nom: "Maison", modele: fige, mesure: true, echeance }).expect(201)).body.lien.jeton as string;
    const lire = async () => {
      const r = await request(app).get(`/consultation/api/${jeton}`).expect(200), m = r.body.modele as Modele;
      return { objets: Object.keys(m.racine.occurrences).length, definitions: Object.keys(m.definitions).length, faces: Object.keys(m.racine.faces).length, lieu: r.text.includes("TEMOIN-LIEU") || r.text.includes("1.234567"), visite: m.annotations?.visiteClient?.locaux };
    };
    const proprietaire = (u: string) => pool.query("UPDATE projects SET owner_id = $1 WHERE id = $2", [u, projet]);
    const visite = [{ nom: "SALLE-TEMOIN" }];
    expect(await lire()).toEqual({ objets: 1, definitions: 1, faces: 1, lieu: true, visite });
    await proprietaire(lui);
    expect(await lire()).toEqual({ objets: 0, definitions: 0, faces: 1, lieu: false, visite });
    await proprietaire(moi);
    expect(await lire()).toEqual({ objets: 1, definitions: 1, faces: 1, lieu: true, visite });
    // Un lien qui n'a pas cette seconde copie ne sert rien une fois le droit retiré.
    await pool.query("UPDATE sandbox_consultations SET modele_sans_position = NULL WHERE jeton = $1", [jeton]);
    await proprietaire(lui);
    await request(app).get(`/consultation/api/${jeton}`).expect(404);
  });

  it("étude d'ombres : les heures légales du lieu suivent la position, la rubrique et le droit d'export", async () => {
    // Valeurs fictives : aucun lieu réel.
    const lieu = { latitude: 1.234567, longitude: 2.345678, altitude: 77.125, nord: 1.054, adresse: "TEMOIN-LIEU", fuseau: "Europe/Zurich" };
    const base = dessin() as Modele;
    const scenes = { s1: { id: "s1", nom: "Vue", position: v3(9, 9, 9), cible: v3(0, 0, 0), champDeVision: 35, projection: "perspective", soleil: { jour: 172, heure: 9.5, annee: 2027 } } };
    const modele = modifierAnnotations(base, (x) => { Object.assign(x, { scenes, reglages: { ...REGLAGES_DEFAUT, emplacement: lieu } }); }).modele;
    const a = await compte("consult-ombres@example.com");
    await compte("consult-ombres-autre@example.com");
    const id = async (email: string) => (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", [email])).rows[0]!.id;
    const moi = await id("consult-ombres@example.com"), lui = await id("consult-ombres-autre@example.com");
    const projet = (await a.post("/projects").send({ code: "P.921", name: "Fictif" })).body.id as string;
    await pool.query("UPDATE projects SET site_observations = $1 WHERE id = $2", [JSON.stringify({ geographic: { latitude: lieu.latitude, longitude: lieu.longitude } }), projet]);
    await a.put("/sandbox/planches/p1").send({ nom: "Plan", modele, versionBase: 0, operations: [] }).expect(200);
    await pool.query("INSERT INTO projets_contenus (id, projet_id, auteur_id, genre, cible) VALUES ('pc-ombres', $1, $2, 'planche', 'p1')", [projet, moi]);
    const creer = async (rubriques: RubriqueConsultation[], position: boolean) => {
      const fige = figerDossierConsultation(modele, { revision: "r1", rubriques, ...(position ? { position: true as const, planche: "p1" } : {}) })!;
      return (await a.post("/sandbox/consultations").send({ nom: "Maison", modele: fige, mesure: true, echeance: null }).expect(201)).body.lien.jeton as string;
    };
    const heures = (jeton: string, annee = "2027") => request(app).get(`/consultation/api/${jeton}/fuseau-solaire`).query({ annee });
    const copie = async (jeton: string) => (await request(app).get(`/consultation/api/${jeton}`).expect(200)).text;
    const dit = ["1.234567", "2.345678", "77.125", "TEMOIN-LIEU", "Europe/Zurich", "soleil"];
    const avec = await creer(["ombres"], true);
    expect((await heures(avec).expect(200)).body).toMatchObject({ format: "fuseau-solaire/1", zone: "Europe/Zurich" });
    await heures(avec, "27").expect(404);
    for (const x of dit) expect(await copie(avec)).toContain(x);
    const refus = (await heures("A".repeat(32)).expect(404)).body;
    // Sans position, ou sans la rubrique : même réponse qu'un lien inconnu ; et sans position, rien du lieu dans la copie.
    const sansPosition = await creer(["ombres"], false), sansRubrique = await creer(["surfaces"], true);
    expect((await heures(sansPosition).expect(404)).body).toEqual(refus);
    expect((await heures(sansRubrique).expect(404)).body).toEqual(refus);
    for (const x of dit) expect(await copie(sansPosition)).not.toContain(x);
    // Droit d'export retiré : l'étude et la copie se ferment ensemble, sur un lien déjà créé.
    await pool.query("UPDATE projects SET owner_id = $1 WHERE id = $2", [lui, projet]);
    expect((await heures(avec).expect(404)).body).toEqual(refus);
    for (const x of dit) expect(await copie(avec)).not.toContain(x);
    await a.post(`/sandbox/consultations/${sansRubrique}/revoquer`).expect(200);
    expect((await heures(sansRubrique).expect(404)).body).toEqual(refus);
  });

  it("échéance passée : indisponible ; échéance future : lisible ; champ fautif nommé", async () => {
    const a = await compte("consult-b@example.com");
    expect((await a.post("/sandbox/consultations").send({ nom: "", modele: dessin(), mesure: true })).body.champs).toEqual(["nom"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: true, echeance: "2026-02-31" })).body.champs).toEqual(["echeance"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: { racine: 3 }, mesure: true })).body.champs).toEqual(["modele"]);
    expect((await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: "oui" })).body.champs).toEqual(["mesure"]);
    const passe = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: false, echeance: "2020-01-01" });
    expect((await request(app).get(`/consultation/api/${passe.body.lien.jeton}`)).status).toBe(404);
    const futur = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: false, echeance: "2099-12-31" });
    const lu = await request(app).get(`/consultation/api/${futur.body.lien.jeton}`);
    expect(lu.status).toBe(200);
    expect(lu.body.mesure).toBe(false);
    expect((await request(app).get("/consultation/api/inconnu")).status).toBe(404);
  });

  it("visite virtuelle : échéance obligatoire, 90 jours au plus ; données absentes si la case n'est pas cochée ; même refus pour un lien fermé", async () => {
    const a = await compte("visite@example.com");
    const n = ajouterNiveau(dessin(), { nom: "REZ-TEMOIN", altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    const l = creerLocal(n.modele, Object.keys(n.modele.racine.faces)[0]!, { numero: "1", nom: "SALLE-TEMOIN", hauteur: 3 });
    if (!l.ok) throw Error(l.erreur);
    const avec = figerDossierConsultation(l.modele, { revision: "r", rubriques: ["visite"] })!;
    const creer = (modele: Modele, echeance: string | null) => a.post("/sandbox/consultations").send({ nom: "Maison", modele, mesure: false, echeance });
    const jour = (d: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + d * 86_400_000));
    for (const e of [null, jour(-2), jour(92)]) expect((await creer(avec, e).expect(400)).body.champs).toEqual(["echeance"]);
    await creer(figerDossierConsultation(dessin(), { revision: "r", rubriques: ["visite"] })!, jour(30)).expect(422, { error: "visite", message: "Aucun local de ce dessin ne peut être visité." });

    const lien = (await creer(avec, jour(30)).expect(201)).body.lien;
    const lu = await request(app).get(`/consultation/api/${lien.jeton}`).expect(200);
    expect(lu.headers["cache-control"]).toContain("no-store");
    expect(Number(lu.headers["x-taille-copie"])).toBe(Buffer.byteLength(lu.text));
    expect(lu.body.modele.annotations.visiteClient.locaux).toEqual([{ nom: "SALLE-TEMOIN" }]);

    const range = (await pool.query("SELECT modele FROM sandbox_consultations WHERE jeton = $1", [lien.jeton])).rows[0].modele as Modele;
    const sansCase = figerDossierConsultation({ ...l.modele, annotations: { ...l.modele.annotations!, visiteClient: range.annotations!.visiteClient! } }, { revision: "r", rubriques: [] })!;
    const sans = (await creer(sansCase, null).expect(201)).body.lien;
    const rangeSans = JSON.stringify((await pool.query("SELECT modele FROM sandbox_consultations WHERE jeton = $1", [sans.jeton])).rows[0].modele);
    const luSans = (await request(app).get(`/consultation/api/${sans.jeton}`).expect(200)).text;
    for (const t of [rangeSans, luSans]) for (const x of ["visiteClient", "SALLE-TEMOIN", "REZ-TEMOIN"]) expect(t).not.toContain(x);

    await pool.query("UPDATE sandbox_consultations SET echeance = '2020-01-01' WHERE jeton = $1", [lien.jeton]);
    const fini = await request(app).get(`/consultation/api/${lien.jeton}`).expect(404);
    const inconnu = await request(app).get(`/consultation/api/${"A".repeat(32)}`).expect(404);
    expect(fini.body).toEqual(inconnu.body);
    expect(fini.headers["x-taille-copie"]).toBeUndefined();
  });

  it("points de visite : la réponse sans compte et la ligne rangée ne disent rien d'un point que l'auteur ne montre pas", async () => {
    const a = await compte("points@example.com");
    const n = ajouterNiveau(dessin(), { nom: "REZ-TEMOIN", altitude: 0, hauteur: 3 });
    if (!n.ok) throw Error(n.erreur);
    const l = creerLocal(n.modele, Object.keys(n.modele.racine.faces)[0]!, { numero: "1", nom: "SALLE-TEMOIN", hauteur: 3 });
    if (!l.ok) throw Error(l.erreur);
    const place = { genre: "local", id: Object.keys(l.modele.annotations!.locaux!)[0]! } as const;
    const prive = creerPointVisite(l.modele, place, { nom: "ETAPE-PRIVEE", texte: "TEXTE-PRIVE", lien: "" });
    if (!prive.ok) throw Error(prive.erreur);
    const montre = creerPointVisite(l.modele, place, { nom: "ETAPE-MONTREE", texte: "TEXTE-MONTRE", lien: "", montrer: true });
    if (!montre.ok) throw Error(montre.erreur);
    const echeance = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + 30 * 86_400_000));
    const reponse = async (m: Modele, rubriques: RubriqueConsultation[]) => {
      const { jeton } = (await a.post("/sandbox/consultations").send({ nom: "Maison", modele: figerDossierConsultation(m, { revision: "r", rubriques })!, mesure: false, echeance }).expect(201)).body.lien;
      const range = JSON.stringify((await pool.query("SELECT modele FROM sandbox_consultations WHERE jeton = $1", [jeton])).rows[0].modele);
      return { range, lu: (await request(app).get(`/consultation/api/${jeton}`).expect(200)).text };
    };
    const cache = await reponse(prive.modele, ["visite"]);
    for (const t of [cache.range, cache.lu]) for (const x of ["ETAPE-PRIVEE", "TEXTE-PRIVE", "pointsVisite", "pointsClient", prive.id]) expect(t).not.toContain(x);
    const vu = await reponse(montre.modele, ["visite"]);
    expect(JSON.parse(vu.lu).modele.annotations.pointsClient).toMatchObject([{ nature: "etape", nom: "ETAPE-MONTREE", texte: "TEXTE-MONTRE", local: "SALLE-TEMOIN" }]);
    const situe = creerPointVisite(montre.modele, place, { nom: "ETAPE-SITUEE", texte: "X = 111111,11 Y = 222222,22", lien: "", montrer: true });
    if (!situe.ok) throw Error(situe.erreur);
    const retenue = await a.post("/sandbox/consultations").send({ nom: "Maison", modele: figerDossierConsultation(situe.modele, { revision: "r", rubriques: ["visite"] })!, mesure: false, echeance }).expect(201);
    expect(retenue.body.pointsRetenus).toEqual(["ETAPE-SITUEE"]);
    expect((await request(app).get(`/consultation/api/${retenue.body.lien.jeton}`).expect(200)).text).not.toMatch(/ETAPE-SITUEE|pointsRetenus/);
    const decochee = await reponse(montre.modele, []);
    for (const t of [decochee.range, decochee.lu]) expect(t).not.toContain("MONTRE");
  });

  it("le lien suit l'état du compte : actif lisible, sinon même réponse qu'un lien inconnu", async () => {
    const a = await compte("consult-etat@example.com");
    const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["consult-etat@example.com"])).rows[0]!.id;
    const jeton = (await a.post("/sandbox/consultations").send({ nom: "Maison", modele: dessin(), mesure: true })).body.lien.jeton as string;
    const lire = async (j: string) => { const r = await request(app).get(`/consultation/api/${j}`); return { statut: r.status, corps: r.body as unknown, robots: r.headers["x-robots-tag"] }; };
    const inconnu = await lire("x".repeat(32));
    expect(inconnu.statut).toBe(404);
    expect((await lire(jeton)).statut).toBe(200);
    const demande = await a.delete("/auth/me").send({ password: "correct-horse-battery", confirm: "SUPPRIMER" });
    expect(demande.status).toBe(202);
    expect(await lire(jeton)).toEqual(inconnu);
    const annulation = decodeURIComponent((demande.body.mail.link as string).split("#jeton=")[1]!);
    expect((await request(app).post("/auth/cancel-deletion").send({ token: annulation })).status).toBe(200);
    expect((await lire(jeton)).statut).toBe(200);
    for (const etat of ["suspended", "closed"]) {
      await pool.query("UPDATE users SET status = $1 WHERE id = $2", [etat, id]);
      expect(await lire(jeton), etat).toEqual(inconnu);
    }
  });

  it("compte exigé pour créer ; un autre compte ne voit ni ne révoque", async () => {
    expect((await request(app).get("/sandbox/consultations")).status).toBe(401);
    const a = await compte("consult-c@example.com");
    const b = await compte("consult-d@example.com");
    const c = await a.post("/sandbox/consultations").send({ nom: "A", modele: dessin(), mesure: true });
    expect((await b.get("/sandbox/consultations")).body.liens).toEqual([]);
    expect((await b.post(`/sandbox/consultations/${c.body.lien.jeton}/revoquer`).send({})).status).toBe(404);
    expect((await request(app).get(`/consultation/api/${c.body.lien.jeton}`)).status).toBe(200);
  });

  it("accepte un dessin au-delà de la limite générale de 256 ko", async () => {
    const a = await compte("consult-e@example.com");
    // 800 rectangles posés en une seule opération (un rectangle par opération recopie le modèle : plus de 20 s).
    const segments = Array.from({ length: 800 }, (_, i) => [v3(i * 5, 0, 0), v3(i * 5 + 4, 0, 0), v3(i * 5 + 4, 3, 0), v3(i * 5, 3, 0)]).flatMap((p) => p.map((a, k) => [a, p[(k + 1) % 4]!] as const));
    const grand = JSON.parse(JSON.stringify(ajouterSegments(modeleVide(), segments).modele));
    expect(JSON.stringify(grand).length).toBeGreaterThan(256 * 1024);
    const c = await a.post("/sandbox/consultations").send({ nom: "Grand", modele: grand, mesure: true });
    expect(c.status).toBe(201);
  });
  it("tous les liens actifs restent listés (révocables) ; 200 liens actifs au plus → 409 limite", async () => {
    const a = await compte("consult-f@example.com");
    const id = (await pool.query<{ id: string }>("SELECT id FROM users WHERE email = $1", ["consult-f@example.com"])).rows[0]!.id;
    // 199 liens actifs anciens, puis 250 liens révoqués plus récents (ils repousseraient les actifs d'une liste « 200 derniers »).
    await pool.query(
      `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, cree_le)
       SELECT md5('actif' || i), $1, 'Actif ' || i, '{}'::jsonb, true, now() - interval '30 days' + i * interval '1 second' FROM generate_series(1, $2::int) i`,
      [id, LIENS_ACTIFS_MAX - 1],
    );
    await pool.query(
      `INSERT INTO sandbox_consultations (jeton, proprietaire_id, nom, modele, mesure, cree_le, revoque_le)
       SELECT md5('revoque' || i), $1, 'Révoqué ' || i, '{}'::jsonb, true, now() - interval '1 day' + i * interval '1 second', now() FROM generate_series(1, 250) i`,
      [id],
    );
    expect((await a.post("/sandbox/consultations").send({ nom: "Dernier", modele: dessin(), mesure: true })).status).toBe(201);
    const trop = await a.post("/sandbox/consultations").send({ nom: "Trop", modele: dessin(), mesure: true });
    expect(trop.status).toBe(409);
    expect(trop.body.error).toBe("limite");
    const liens = (await a.get("/sandbox/consultations")).body.liens as { jeton: string; revoqueLe: string | null }[];
    expect(liens.filter((l) => l.revoqueLe === null)).toHaveLength(LIENS_ACTIFS_MAX);
    expect(liens.filter((l) => l.revoqueLe !== null)).toHaveLength(200);
    // Révoquer libère une place.
    const plusAncien = liens.filter((l) => l.revoqueLe === null).at(-1)!.jeton;
    expect((await a.post(`/sandbox/consultations/${plusAncien}/revoquer`).send({})).status).toBe(200);
    expect((await a.post("/sandbox/consultations").send({ nom: "Après", modele: dessin(), mesure: true })).status).toBe(201);
  });

  it("(F12, lot 5c) texture servie par le serveur : lisible par le lien sans compte, seulement si le dessin l'emploie", async () => {
    await pool.query("DELETE FROM sandbox_textures_derives");
    await pool.query("DELETE FROM sandbox_textures");
    const bloc = (nom: string, donnees: Buffer) => { const b = Buffer.alloc(12 + donnees.length); b.writeUInt32BE(donnees.length, 0); b.write(nom, 4, "latin1"); donnees.copy(b, 8); return b; };
    const png = (largeur: number, hauteur: number, graine: number, note = "") => {
      const ihdr = Buffer.alloc(13);
      ihdr.writeUInt32BE(largeur, 0);
      ihdr.writeUInt32BE(hauteur, 4);
      return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), bloc("IHDR", ihdr), ...(note ? [bloc("tEXt", Buffer.from(note))] : []), bloc("IDAT", Buffer.from([graine])), bloc("IEND", Buffer.alloc(0))]);
    };
    const a = await compte("consult-tex@example.com");
    const deposer = (octets: Buffer) => a.post("/sandbox/textures").set("Content-Type", "application/octet-stream").set("X-Fadi-Nom", "brique.png").send(octets);
    const employee = png(8000, 4000, 1, "NOTE-PRIVEE");
    const autre = png(16, 16, 2);
    expect((await deposer(employee)).status).toBe(201);
    expect((await deposer(autre)).status).toBe(201);
    const e = createHash("sha256").update(employee).digest("hex");
    const x = createHash("sha256").update(autre).digest("hex");
    const ajout = ajouterDepuisBibliotheque(dessin() as Modele, {
      id: "brique", version: 1, nom: "Brique", categorie: "Maçonnerie", couleur: "#a0522d", source: "Fiche d'essai 2026",
      texture: { empreinte: e, largeur: 2, hauteur: 1, licence: "CC0", largeurPx: 8000, hauteurPx: 4000, type: "image/png" },
    });
    if (ajout.deja) throw new Error("matière déjà là");
    // Seules les matières que porte le dessin voyagent avec sa copie.
    const pose = JSON.parse(JSON.stringify(ajout.modele)) as { racine: { faces: Record<string, { materiauRecto?: string }> }; annotations: { materiaux: Record<string, unknown> } };
    Object.values(pose.racine.faces)[0]!.materiauRecto = Object.keys(pose.annotations.materiaux)[0]!;
    const c = await a.post("/sandbox/consultations").send({ nom: "Textures", modele: pose, echeance: null, mesure: false });
    expect(c.status).toBe(201);
    const jeton = c.body.lien.jeton as string;
    const sansCompte = request(app);
    const etat = await sansCompte.get(`/consultation/api/${jeton}/textures/${e}`);
    expect(etat.status).toBe(200);
    expect(etat.body.texture).toMatchObject({ empreinte: e, nom: "Texture", pixels: { largeur: 8000, hauteur: 4000 } });
    // Les trois adresses de texture suivent aussi l'état du compte.
    const adresses = ["", "/original", "/derives/1k.webp"].map((f) => `/consultation/api/${jeton}/textures/${e}${f}`);
    await pool.query("UPDATE users SET deletion_requested_at = now() WHERE email = $1", ["consult-tex@example.com"]);
    for (const adresse of adresses) {
      const r = await request(app).get(adresse);
      expect({ statut: r.status, corps: r.body }, adresse).toEqual({ statut: 404, corps: { error: "indisponible", message: "Lien indisponible." } });
    }
    await pool.query("UPDATE users SET deletion_requested_at = NULL WHERE email = $1", ["consult-tex@example.com"]);
    const original = await request(app).get(`/consultation/api/${jeton}/textures/${e}/original`).buffer(true).parse((res, cb) => {
      const morceaux: Buffer[] = [];
      res.on("data", (k: Buffer) => morceaux.push(k));
      res.on("end", () => cb(null, Buffer.concat(morceaux)));
    });
    expect(original.status).toBe(200);
    expect(Buffer.compare(original.body as Buffer, png(8000, 4000, 1))).toBe(0);
    // Dérivé pas encore produit : 404 comme par le compte.
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${e}/derives/1k.webp`)).status).toBe(404);
    // Une image rangée que le dessin n'emploie pas : le jeton ne l'ouvre pas.
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${x}`)).status).toBe(404);
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${x}/original`)).status).toBe(404);
    // Lien révoqué : plus rien.
    expect((await a.post(`/sandbox/consultations/${jeton}/revoquer`).send({})).status).toBe(200);
    expect((await request(app).get(`/consultation/api/${jeton}/textures/${e}/original`)).status).toBe(404);
    await pool.query("DELETE FROM sandbox_textures_derives");
    await pool.query("DELETE FROM sandbox_textures");
  });
});
