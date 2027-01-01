/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6) — côté navigateur : file d'envoi (une opération à la fois, la suivante
 * reportée sur ce que le serveur a enregistré), refus annoncé, annuler / rétablir ses seules opérations. Serveur simulé
 * avec la même règle de report que la route (`reporterOperation`).
 */
import { describe, expect, it } from "vitest";
import { aContenuSite, ajouterRectangle, creerGroupeDepuisFaces, appliquerDeltaPlanche, differencePlanche, marquerSiteImporte, modeleVide, modelePartage, modifierAnnotations, REGLAGES_DEFAUT, EN_TETE_TRACES, effacerEntites, poserOmbres, rendreReserve, reporterOperation, tracesDe, type OmbreCapturee, suivreSiteImporte, v3, type DeltaPlanche, type Modele, type PositionAnnoncee } from "@parcours/sandbox-planche-model";
import { ApiSessionsDessin, SuiviSession, couleursParticipants, estInvite, zeroAEnvoyer, operationAAnnulerSession, operationARetablirSession, reprendreSessionCourante, type Appel, type OperationSession } from "./session-dessin";

const rectangle = (m: Modele, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Serveur simulé : opérations dans l'ordre d'arrivée, report, conflit 409. */
function serveur(base: Modele) {
  const ops: OperationSession[] = [];
  const requetes = new Map<string, OperationSession>();
  const modeleA = (n: number) => ops.slice(0, n).reduce((m, o) => appliquerDeltaPlanche(m, o.delta), base);
  let attente: Promise<void> | null = null;
  const appel: Appel = async (adresse, init) => {
    if (attente) await attente;
    const reponse = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status });
    if (init?.method === "POST" && adresse.endsWith("/operations")) {
      const c = JSON.parse(String(init.body)) as { baseSeq: number; delta: DeltaPlanche; libelle: string; requestId: string; annule?: number };
      const deja = requetes.get(c.requestId);
      if (deja) return reponse(200, { seq: deja.seq, delta: deja.delta, rejoue: true });
      const r = reporterOperation(modeleA(c.baseSeq), ops.slice(c.baseSeq).map((o) => o.delta), c.delta);
      if (!r.ok) return reponse(409, { error: "conflit", entrees: r.entrees, seq: ops.length });
      ops.push({ seq: ops.length + 1, auteurId: "moi", auteur: "Moi", libelle: c.libelle, delta: json(r.delta), annule: c.annule ?? null });
      requetes.set(c.requestId, ops[ops.length - 1]!);
      return reponse(201, { seq: ops.length, delta: r.delta, rejoue: false });
    }
    const depuis = Number(new URL(adresse, "http://x").searchParams.get("depuis") ?? 0);
    return reponse(200, { session: {}, participants: [], droit: "dessine", operations: ops.slice(depuis) });
  };
  return {
    api: new ApiSessionsDessin(appel),
    appel,
    ops,
    /** Opération d'un autre, enregistrée directement. */
    autre: (delta: DeltaPlanche) => ops.push({ seq: ops.length + 1, auteurId: "lea", auteur: "Léa", libelle: "Rectangle", delta: json(delta), annule: null }),
    retenir: () => { let liberer!: () => void; attente = new Promise((r) => { liberer = r; }); return () => { attente = null; liberer(); }; },
  };
}

function suivi(base: Modele, s: ReturnType<typeof serveur>, position: PositionAnnoncee = null) {
  const dessins: Modele[] = [];
  const refus: string[] = [];
  const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], { dessin: (m) => dessins.push(m), refus: (r) => refus.push(r.genre === "refus" ? r.code : r.genre), etat: () => {} }, position);
  return { sv, dessins, refus };
}
const attendre = async (f: () => boolean) => { for (let i = 0; i < 200 && !f(); i++) await new Promise((r) => setTimeout(r, 1)); };

describe("dessiner à plusieurs — suivi de la session", () => {
  it.each([
    { cas: "arrêt pendant le GET", premier: 200, second: 200, arret: "pendant", lectures: 1, applique: false },
    { cas: "arrêt entre le GET et son rappel", premier: 200, second: 200, arret: "avant-affichage", lectures: 1, applique: true },
    { cas: "transport puis succès", premier: "transport", second: 200, arret: null, lectures: 2, applique: true },
    { cas: "503 puis succès", premier: 503, second: 200, arret: null, lectures: 2, applique: true },
    { cas: "corps 200 interrompu puis succès", premier: "corps-interrompu", second: 200, arret: null, lectures: 2, applique: true },
    { cas: "deux corps 200 interrompus", premier: "corps-interrompu", second: "corps-interrompu", arret: null, lectures: 2, applique: false },
    { cas: "second échec borné", premier: 503, second: 500, arret: null, lectures: 2, applique: false },
    { cas: "403 sans reprise", premier: 403, second: 200, arret: null, lectures: 1, applique: false },
    { cas: "arrêt après la panne, avant la reprise", premier: "transport", second: 200, arret: "avant-reprise", lectures: 1, applique: false },
  ])("relit une annonce autonome — $cas", async ({ premier, second, arret, lectures, applique }) => {
    const base = json(modeleVide()), distant = rectangle(base, 0);
    const s = serveur(base);
    s.autre(differencePlanche(base, distant)!);
    const appels: string[] = [];
    let liberer!: () => void;
    const retenue = new Promise<void>(resoudre => { liberer = resoudre; });
    const api = new ApiSessionsDessin(async (adresse, init) => {
      appels.push(adresse);
      expect(init?.method ?? "GET").toBe("GET");
      const initiale = appels.length === 1;
      if (initiale) await retenue;
      const statut = initiale ? premier : second;
      if (statut === "corps-interrompu") {
        const corps = new ReadableStream<Uint8Array>({
          start(controleur) { controleur.enqueue(new TextEncoder().encode('{"operations":')); },
          pull(controleur) { controleur.error(new TypeError("Corps de réponse interrompu")); },
        });
        return new Response(corps, { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (typeof statut !== "number") throw new TypeError("Transport indisponible");
      return new Response(JSON.stringify(statut === 200 ? { operations: s.ops } : { error: "indisponible" }), { status: statut });
    });
    const { sv, dessins, refus } = suivi(base, { ...s, api });
    if (arret === "avant-reprise") {
      const lire = api.lire.bind(api);
      api.lire = async (...args) => {
        const resultat = await lire(...args);
        if (appels.length === 1 && resultat.genre === "hors-ligne") sv.arreter();
        return resultat;
      };
    }
    const relire = sv.relire.bind(sv);
    const cycles: Promise<readonly OperationSession[]>[] = [];
    sv.relire = () => {
      const cycle = relire().then(nouvelles => {
        if (arret === "avant-affichage") sv.arreter();
        return nouvelles;
      });
      cycles.push(cycle);
      return cycle;
    };

    sv.annonce(1);
    expect(appels).toHaveLength(1);
    expect(sv.seq).toBe(0);
    if (arret === "pendant") sv.arreter();
    liberer();
    expect(cycles).toHaveLength(1);
    await expect(cycles[0]!).resolves.toHaveLength(applique ? 1 : 0);

    expect(appels).toEqual(Array<string>(lectures).fill("/projects/p1/sessions-dessin/sd_1?depuis=0"));
    expect(refus).toEqual([]);
    expect(sv.seq).toBe(applique ? 1 : 0);
    expect(sv.operations.map(o => o.seq)).toEqual(applique ? [1] : []);
    expect(dessins).toEqual(applique && arret !== "avant-affichage" ? [sv.dessin] : []);
    if (applique) expect(differencePlanche(sv.dessin, distant)).toBeNull();
    else {
      expect(sv.dessin).toBe(base);
      expect(sv.etats).toEqual([base]);
    }
  });


  it.each(["suivi actif", "passage de A à B", "démontage"])("raccorde le dessin après une reprise — %s", async cas => {
    const base = json(modeleVide()), distant = rectangle(base, 0);
    const sa = serveur(base);
    sa.autre(differencePlanche(base, distant)!);
    const { sv: a } = suivi(base, sa);
    const baseB = rectangle(base, 12);
    const { sv: b } = suivi(baseB, serveur(baseB));
    let courant = a;
    const affichages: Modele[] = [];
    const liberer = sa.retenir();

    const reprise = reprendreSessionCourante(() => courant, dessin => affichages.push(dessin));
    if (cas !== "suivi actif") a.arreter();
    if (cas === "passage de A à B") courant = b;
    liberer();
    await reprise;

    expect(affichages).toEqual(cas === "suivi actif" ? [a.dessin] : []);
    expect(a.seq).toBe(cas === "suivi actif" ? 1 : 0);
    expect(b.seq).toBe(0);
  });

  it.each([
    { declencheur: "reprise", disponibleDabord: "initial" },
    { declencheur: "reprise", disponibleDabord: "rattrapage" },
    { declencheur: "annonce", disponibleDabord: "initial" },
    { declencheur: "annonce", disponibleDabord: "rattrapage" },
  ])("sérialise $declencheur et édition locale, disponibilité $disponibleDabord", async ({ declencheur, disponibleDabord }) => {
    const base = json(modeleVide());
    const distant = rectangle(base, 0), local = rectangle(base, 6);
    const s = serveur(base);
    s.autre(differencePlanche(base, distant)!);
    const appels: string[] = [], instantanes: number[][] = [];
    const publications: { modele: Modele; journal: number[] }[] = [];
    const refus: string[] = [];
    const porte = () => {
      let ouvrir!: () => void;
      const ouverte = new Promise<void>(resoudre => { ouvrir = resoudre; });
      return { ouverte, ouvrir };
    };
    const initialConstitue = porte(), initial = porte(), rattrapage = porte();
    const tour = () => new Promise<void>(resoudre => setImmediate(resoudre));
    const lire = s.api.lire.bind(s.api), operation = s.api.operation.bind(s.api);
    let lectures = 0;
    s.api.lire = async (...args) => {
      const rang = ++lectures;
      appels.push(`GET ${args[2]}`);
      const resultat = await lire(...args);
      instantanes[rang - 1] = resultat.genre === "ok" ? resultat.valeur.operations.map(o => o.seq) : [];
      if (rang === 1) {
        initialConstitue.ouvrir();
        await initial.ouverte;
      } else if (rang === 2) await rattrapage.ouverte;
      return resultat;
    };
    s.api.operation = (...args) => {
      appels.push(`POST ${args[2].baseSeq}`);
      return operation(...args);
    };
    const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], {
      dessin: (modele, nouvelles) => publications.push({ modele, journal: nouvelles.map(o => o.seq) }),
      refus: r => refus.push(r.genre === "refus" ? r.code : r.genre),
      etat: () => {},
    }, null);

    const reprise = declencheur === "reprise" ? sv.reprendre() : undefined;
    if (declencheur === "annonce") sv.annonce(1);
    await initialConstitue.ouverte;
    sv.operer("Édition locale", base, local);
    const appelsAvantRetourInitial = [...appels];
    const [premiere, seconde] = disponibleDabord === "initial" ? [initial, rattrapage] : [rattrapage, initial];
    premiere.ouvrir();
    await tour();
    const publicationsAvantSeconde = publications.length;
    seconde.ouvrir();
    await reprise;
    await tour();

    expect(appelsAvantRetourInitial).toEqual(["GET 0"]);
    expect(publicationsAvantSeconde).toBe(0);
    expect(appels).toEqual(["GET 0", "POST 1", "GET 1"]);
    expect(instantanes).toEqual([[1], [2]]);
    expect(refus).toEqual([]);
    expect(s.ops.map(o => [o.seq, o.libelle])).toEqual([[1, "Rectangle"], [2, "Édition locale"]]);
    expect(sv.operations.map(o => o.seq)).toEqual([1, 2]);
    expect(sv.seq).toBe(2);
    expect(sv.enAttente).toBe(0);
    expect(publications).toEqual([{ modele: sv.dessin, journal: [1, 2] }]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(2);
  });

  it.each([
    { declencheur: "annonce", pannePost: true, panneLectures: false, arret: false },
    { declencheur: "reprise", pannePost: true, panneLectures: false, arret: false },
    { declencheur: "annonce", pannePost: false, panneLectures: true, arret: false },
    { declencheur: "reprise", pannePost: false, panneLectures: true, arret: false },
    { declencheur: "annonce", pannePost: true, panneLectures: true, arret: false },
    { declencheur: "reprise", pannePost: true, panneLectures: true, arret: false },
    { declencheur: "annonce", pannePost: true, panneLectures: true, arret: true },
    { declencheur: "reprise", pannePost: true, panneLectures: true, arret: true },
  ])("livre le journal après $declencheur (panne POST $pannePost, deux GET $panneLectures, arrêt $arret)", async ({ declencheur, pannePost, panneLectures, arret }) => {
    const base = json(modeleVide());
    const distant = rectangle(base, 0), local = rectangle(base, 6);
    const s = serveur(base);
    s.autre(differencePlanche(base, distant)!);
    let liberer!: () => void, signalerFin!: () => void;
    const lectureInitiale = new Promise<void>(resoudre => { liberer = resoudre; });
    const premierCycleFini = new Promise<void>(resoudre => { signalerFin = resoudre; });
    const appels: string[] = [], ids: string[] = [], refus: string[] = [], reprises: Modele[] = [];
    const publications: { modele: Modele; journal: number[] }[] = [];
    const lire = s.api.lire.bind(s.api), operation = s.api.operation.bind(s.api);
    let echecsLecture = panneLectures ? 2 : 0;
    s.api.lire = async (...args) => {
      appels.push(`GET ${args[2]}`);
      if (appels.length === 1) await lectureInitiale;
      if (s.ops.length === 2 && echecsLecture > 0) {
        echecsLecture--;
        return { genre: "hors-ligne" };
      }
      return lire(...args);
    };
    s.api.operation = (...args) => {
      appels.push(`POST ${args[2].baseSeq}`);
      ids.push(args[2].requestId);
      if (pannePost && ids.length === 1) return Promise.resolve({ genre: "hors-ligne" });
      return operation(...args);
    };
    const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], {
      dessin: (modele, nouvelles) => publications.push({ modele, journal: nouvelles.map(o => o.seq) }),
      refus: r => refus.push(r.genre === "refus" ? r.code : r.genre),
      etat: () => { if (ids.length) signalerFin(); },
    }, null);
    const reprendre = () => reprendreSessionCourante(() => sv, m => reprises.push(m));
    const initiale = declencheur === "reprise" ? reprendre() : undefined;
    if (declencheur === "annonce") sv.annonce(1);
    sv.operer("Édition locale", base, local);
    liberer();
    await premierCycleFini;
    await initiale;

    if (pannePost) {
      expect(appels).toEqual(["GET 0", "POST 1"]);
      expect(s.ops).toHaveLength(1);
      expect(sv.enAttente).toBe(1);
      expect(sv.envoiTermine).toBe(false);
      expect(publications).toEqual([]);
      expect(reprises).toEqual([]);
      await reprendre();
      expect(ids).toEqual([ids[0], ids[0]]);
    }

    const envois = pannePost ? ["POST 1", "POST 1"] : ["POST 1"];
    if (panneLectures) {
      expect(appels).toEqual(["GET 0", ...envois, "GET 1", "GET 1"]);
      expect(sv.seq).toBe(1);
      expect(sv.envoiTermine).toBe(false);
      expect(publications).toEqual([]);
      expect(reprises).toEqual([]);
      if (arret) sv.arreter();
      await reprendre();
      if (arret) {
        expect(appels).toEqual(["GET 0", ...envois, "GET 1", "GET 1"]);
        expect(sv.seq).toBe(1);
        expect(publications).toEqual([]);
        expect(reprises).toEqual([]);
      } else {
        expect(appels).toEqual(["GET 0", ...envois, "GET 1", "GET 1", "GET 1"]);
      }
    } else {
      expect(appels).toEqual(["GET 0", ...envois, "GET 1"]);
    }

    expect(s.ops.map(o => [o.seq, o.libelle])).toEqual([[1, "Rectangle"], [2, "Édition locale"]]);
    expect(refus).toEqual([]);
    if (!arret) {
      expect(sv.seq).toBe(2);
      expect(sv.envoiTermine).toBe(true);
      expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(2);
      expect(publications).toEqual([{ modele: sv.dessin, journal: [1, 2] }]);
      await sv.reprendre();
      expect(appels.at(-1)).toBe("GET 2");
      expect(publications).toHaveLength(1);
    }
  });

  it("relit une écriture confirmée avant d'envoyer l'édition en file", async () => {
    const base = json(modeleVide());
    const premier = rectangle(base, 0), second = rectangle(premier, 6);
    const s = serveur(base);
    const lire = s.api.lire.bind(s.api), operation = s.api.operation.bind(s.api);
    const appels: string[] = [], journal: number[][] = [];
    let signalerFin!: () => void;
    const premierCycleFini = new Promise<void>(resoudre => { signalerFin = resoudre; });
    s.api.lire = (...args) => {
      appels.push(`GET ${args[2]}`);
      return appels.length <= 3 ? Promise.resolve({ genre: "hors-ligne" }) : lire(...args);
    };
    s.api.operation = (...args) => {
      appels.push(`POST ${args[2].baseSeq}`);
      return operation(...args);
    };
    const sv = new SuiviSession(s.api, "p1", "sd_1", base, [], {
      dessin: (_, nouvelles) => journal.push(nouvelles.map(o => o.seq)),
      refus: () => {},
      etat: () => { if (appels.length >= 3) signalerFin(); },
    }, null);
    sv.operer("Première", base, premier);
    sv.operer("Seconde", premier, second);
    await premierCycleFini;

    expect(appels).toEqual(["POST 0", "GET 0", "GET 0"]);
    expect(sv.enAttente).toBe(1);
    expect(journal).toEqual([]);
    await sv.reprendre();

    expect(appels).toEqual(["POST 0", "GET 0", "GET 0", "GET 0", "POST 1", "GET 1"]);
    expect(s.ops.map(o => o.libelle)).toEqual(["Première", "Seconde"]);
    expect(journal).toEqual([[1, 2]]);
    expect(differencePlanche(sv.dessin, second)).toBeNull();
  });

  it("attend la relecture d'une proposition acceptée avant de rendre le suivi disponible", async () => {
    const base = json(modeleVide()), apres = rectangle(base, 0);
    const s = serveur(base);
    const lire = s.api.lire.bind(s.api);
    let lectures = 0;
    s.api.lire = (...args) => ++lectures <= 2 ? Promise.resolve({ genre: "hors-ligne" }) : lire(...args);
    const { sv, dessins } = suivi(base, s);
    const proposition = { planche: "pl1", id: "p1", empreinte: "essai" };

    expect(await sv.accepterProposition(proposition, base, apres, "Proposition")).toBe(true);
    expect(lectures).toBe(2);
    expect(sv.envoiTermine).toBe(false);
    expect(dessins).toEqual([]);
    await sv.reprendre();

    expect(lectures).toBe(3);
    expect(s.ops).toHaveLength(1);
    expect(dessins).toEqual([sv.dessin]);
    expect(sv.envoiTermine).toBe(true);
    expect(differencePlanche(sv.dessin, apres)).toBeNull();
  });

  it.each([
    { proposition: false, corps: "interrompu", pannes: 1, lecture: "normale" },
    { proposition: true, corps: "interrompu", pannes: 1, lecture: "normale" },
    { proposition: false, corps: "delta absent", pannes: 1, lecture: "normale" },
    { proposition: false, corps: "interrompu", pannes: 2, lecture: "normale" },
    { proposition: true, corps: "interrompu", pannes: 2, lecture: "normale" },
    { proposition: false, corps: "interrompu", pannes: 1, lecture: "premier GET en panne" },
    { proposition: true, corps: "interrompu", pannes: 1, lecture: "arrêt" },
    { proposition: false, corps: "perdu avec les en-têtes", pannes: 1, lecture: "normale" },
  ])("rapproche le POST au corps $corps (proposition $proposition, $pannes panne(s), lecture $lecture)", async ({ proposition, corps, pannes, lecture }) => {
    const base = json(modeleVide()), apres = rectangle(base, 0);
    const s = serveur(base);
    const appels: string[] = [], corpsPost: string[] = [], journal: number[][] = [];
    let premierGetApresPost = true;
    const api = new ApiSessionsDessin(async (adresse, init) => {
      const estPost = init?.method === "POST";
      if (estPost) {
        corpsPost.push(String(init.body));
        appels.push(`POST ${JSON.parse(String(init.body)).baseSeq}`);
      } else {
        appels.push(`GET ${new URL(adresse, "http://x").searchParams.get("depuis")}`);
        if (corpsPost.length && premierGetApresPost) {
          premierGetApresPost = false;
          if (lecture === "arrêt") sv.arreter();
          if (lecture === "premier GET en panne") throw new TypeError("Lecture indisponible");
        }
      }
      const reponse = await s.appel(adresse, init);
      if (!estPost || corpsPost.length > pannes) return reponse;
      if (corps === "perdu avec les en-têtes") {
        sv.annonce(1);
        throw new TypeError("Réponse non reçue");
      }
      if (corps === "delta absent") return new Response(JSON.stringify({ seq: 1, rejoue: false }), { status: reponse.status });
      const flux = new ReadableStream<Uint8Array>({
        start(controleur) { controleur.enqueue(new TextEncoder().encode('{"seq":')); },
        pull(controleur) { controleur.error(new TypeError("Corps de réponse interrompu")); },
      });
      return new Response(flux, { status: reponse.status });
    });
    const sv = new SuiviSession(api, "p1", "sd_1", base, [], {
      dessin: (_, nouvelles) => journal.push(nouvelles.map(o => o.seq)),
      refus: () => { throw new Error("Issue inconnue annoncée comme un refus"); },
      etat: () => {},
    }, null);

    if (proposition) {
      const resultat = await sv.accepterProposition({ planche: "pl1", id: "p1", empreinte: "essai" }, base, apres, "Édition");
      expect(resultat).toBe(pannes === 1 && lecture !== "arrêt");
    } else {
      const reprise = sv.reprendre();
      sv.operer("Édition", base, apres);
      await reprise;
    }

    const debut = proposition ? [] : ["GET 0"];
    if (lecture === "arrêt") {
      await sv.reprendre();
      expect(appels).toEqual(["POST 0", "GET 0"]);
      expect(s.ops).toHaveLength(1);
      expect(sv.envoiTermine).toBe(false);
      expect(journal).toEqual([]);
      return;
    }
    if (corps === "perdu avec les en-têtes") {
      expect(appels).toEqual([...debut, "POST 0", "GET 0"]);
      expect(journal).toEqual([]);
      await sv.reprendre();
    }
    if (pannes === 2) {
      expect(appels).toEqual([...debut, "POST 0", "GET 0", "POST 0"]);
      expect(sv.envoiTermine).toBe(false);
      expect(journal).toEqual([]);
      await sv.reprendre();
      expect(appels).toEqual([...debut, "POST 0", "GET 0", "POST 0", "GET 1", "POST 0", "GET 1"]);
    } else {
      const relectures = lecture === "premier GET en panne" ? ["GET 0", "GET 0"] : ["GET 0"];
      expect(appels).toEqual([...debut, "POST 0", ...relectures, "POST 0", "GET 1"]);
    }
    expect(new Set(corpsPost).size).toBe(1);
    expect(s.ops).toHaveLength(1);
    expect(sv.envoiTermine).toBe(true);
    expect(journal).toEqual([[1]]);
    expect(differencePlanche(sv.dessin, apres)).toBeNull();
  });

  it.each([
    { enregistre: true, situation: "proposition enregistrée, réponse perdue" },
    { enregistre: false, situation: "POST non reçu" },
  ])("garde la proposition en attente après deux GET en échec — $situation", async ({ enregistre }) => {
    const base = json(modeleVide()), premier = rectangle(base, 0), second = rectangle(premier, 6);
    const s = serveur(base);
    const appels: string[] = [], requetes: string[] = [], journal: number[][] = [], refus: string[] = [];
    const acquittements: { statut: number; rejoue: boolean }[] = [];
    let signalerFin!: () => void;
    const finEdition = new Promise<void>(resoudre => { signalerFin = resoudre; });
    let lectures = 0;
    const api = new ApiSessionsDessin(async (adresse, init) => {
      if (init?.method === "POST") {
        const corps = String(init.body);
        requetes.push(corps);
        appels.push(`POST ${JSON.parse(corps).baseSeq}`);
        if (requetes.length === 1 && !enregistre) throw new TypeError("POST non reçu");
        const reponse = await s.appel(adresse, init);
        acquittements.push({ statut: reponse.status, rejoue: (await reponse.clone().json()).rejoue });
        if (requetes.length === 1) throw new TypeError("Réponse perdue avant les en-têtes");
        return reponse;
      }
      appels.push(`GET ${new URL(adresse, "http://x").searchParams.get("depuis")}`);
      if (++lectures === 1) throw new TypeError("Lecture indisponible");
      if (lectures === 2) return new Response("{}", { status: 503 });
      return s.appel(adresse, init);
    });
    const sv = new SuiviSession(api, "p1", "sd_1", base, [], {
      dessin: (_, nouvelles) => {
        journal.push(nouvelles.map(o => o.seq));
        if (nouvelles.some(o => o.seq === 2)) signalerFin();
      },
      refus: r => refus.push(r.genre === "refus" ? r.code : r.genre),
      etat: () => {},
    }, null);

    expect(await sv.accepterProposition({ planche: "pl1", id: "p1", empreinte: "essai" }, base, premier, "Proposition")).toBe(false);
    expect(appels).toEqual(["POST 0", "GET 0", "GET 0"]);
    expect(acquittements).toEqual(enregistre ? [{ statut: 201, rejoue: false }] : []);
    expect(s.ops.map(o => o.seq)).toEqual(enregistre ? [1] : []);
    expect(sv.seq).toBe(0);
    expect(sv.envoiTermine).toBe(false);
    expect(journal).toEqual([]);
    expect(refus).toEqual([]);

    await sv.reprendre();
    expect(appels).toEqual(["POST 0", "GET 0", "GET 0", "GET 0", "POST 0", enregistre ? "GET 1" : "GET 0"]);
    expect(requetes).toEqual([requetes[0], requetes[0]]);
    expect(acquittements.at(-1)).toEqual(enregistre ? { statut: 200, rejoue: true } : { statut: 201, rejoue: false });
    expect(s.ops.map(o => [o.seq, o.libelle])).toEqual([[1, "Proposition"]]);
    expect(sv.envoiTermine).toBe(true);
    expect(journal).toEqual([[1]]);
    expect(differencePlanche(sv.dessin, premier)).toBeNull();

    sv.operer("Édition", premier, second);
    await finEdition;
    expect(appels).toEqual(["POST 0", "GET 0", "GET 0", "GET 0", "POST 0", enregistre ? "GET 1" : "GET 0", "POST 1", "GET 1"]);
    expect(s.ops.map(o => [o.seq, o.libelle])).toEqual([[1, "Proposition"], [2, "Édition"]]);
    expect(sv.enAttente).toBe(0);
    expect(sv.envoiTermine).toBe(true);
    expect(journal).toEqual([[1], [2]]);
    expect(refus).toEqual([]);
    expect(differencePlanche(sv.dessin, second)).toBeNull();
  });

  it.each([
    { seq: 0, rejoue: false }, { seq: -1, rejoue: false }, { seq: 0.5, rejoue: false },
    { seq: Number.MAX_SAFE_INTEGER + 1, rejoue: false }, { seq: 4, rejoue: false }, { seq: 4, rejoue: true },
  ])("écarte une séquence d’acquittement impossible : $seq (rejeu $rejoue)", async ({ seq, rejoue }) => {
    const api = new ApiSessionsDessin(async () => new Response(JSON.stringify({ seq, delta: {}, rejoue }), { status: rejoue ? 200 : 201 }));
    const r = await api.operation("p1", "sd_1", { baseSeq: 4, delta: {}, libelle: "Édition", requestId: "essai" });
    expect(r.genre).toBe("incertain");
  });

  it.each([
    { proposition: false, status: 503 }, { proposition: true, status: 503 },
    { proposition: false, status: 500 }, { proposition: true, status: 500 },
  ])("préserve l'envoi incertain après $status (proposition $proposition)", async ({ proposition, status }) => {
    const base = json(modeleVide()), premier = rectangle(base, 0), second = rectangle(premier, 6);
    const s = serveur(base);
    const requetes: string[] = [], journal: number[][] = [], refus: string[] = [];
    const api = new ApiSessionsDessin(async (adresse, init) => {
      if (init?.method !== "POST") return s.appel(adresse, init);
      requetes.push(String(init.body));
      if (requetes.length === 2) return new Response("{}", { status });
      const r = await s.appel(adresse, init);
      return requetes.length === 1 ? new Response('{"seq":', { status: r.status }) : r;
    });
    const sv = new SuiviSession(api, "p1", "sd_1", base, [], {
      dessin: (_, nouvelles) => journal.push(nouvelles.map(o => o.seq)),
      refus: r => refus.push(r.genre === "refus" ? r.code : r.genre),
      etat: () => {},
    }, null);

    const debut = proposition
      ? sv.accepterProposition({ planche: "pl1", id: "p1", empreinte: "essai" }, base, premier, "Première")
      : sv.reprendre();
    if (!proposition) sv.operer("Première", base, premier);
    sv.operer("Seconde", premier, second);
    await debut;
    expect(sv.seq).toBe(1);
    expect(sv.envoiTermine).toBe(false);
    expect(sv.enAttente).toBe(proposition ? 1 : 2);
    expect(requetes).toEqual([requetes[0], requetes[0]]);
    expect(journal).toEqual([]);
    expect(refus).toEqual([]);

    await sv.reprendre();
    expect(requetes).toHaveLength(4);
    expect(requetes[2]).toBe(requetes[0]);
    expect(s.ops.map(o => [o.seq, o.libelle])).toEqual([[1, "Première"], [2, "Seconde"]]);
    expect(journal).toEqual([[1, 2]]);
    expect(refus).toEqual([]);
    expect(sv.envoiTermine).toBe(true);
  });

  it.each([
    { baseSeq: 4, seq: 5001, proposition: false, genre: "incertain" },
    { baseSeq: 4, seq: 5001, proposition: true, genre: "incertain" },
    { baseSeq: 4, seq: 6, proposition: true, genre: "incertain" },
    { baseSeq: 4, seq: 6, proposition: false, genre: "ok" },
    { baseSeq: 4999, seq: 5000, proposition: true, genre: "ok" },
  ])("valide la séquence $seq après la base $baseSeq (proposition $proposition)", async ({ baseSeq, seq, proposition, genre }) => {
    const api = new ApiSessionsDessin(async () => new Response(JSON.stringify({ seq, delta: {}, rejoue: false }), { status: 201 }));
    const r = await api.operation("p1", "sd_1", {
      baseSeq, delta: {}, libelle: "Édition", requestId: "essai",
      ...(proposition ? { propositionAgent: { planche: "pl1", id: "p1", empreinte: "essai" } } : {}),
    });
    expect(r.genre).toBe(genre);
  });

  it.each(["succès", "arrêt", "panne"])("édition locale pendant le troisième GET — %s", async (cas) => {
    const base = json(modeleVide()), premier = rectangle(base, 0);
    const s = serveur(base), { sv, dessins, refus } = suivi(base, s);
    const lire = s.api.lire.bind(s.api), operation = s.api.operation.bind(s.api);
    const posts: string[] = [], ids: string[] = [];
    let lectures = 0;
    s.api.operation = async (...args) => {
      posts.push(args[2].libelle);
      ids.push(args[2].requestId);
      if (cas === "panne" && posts.length === 2) {
        sv.annonce(3);
        return { genre: "hors-ligne" };
      }
      return operation(...args);
    };
    s.api.lire = async (...args) => {
      const reponse = await lire(...args);
      if (++lectures === 2) {
        s.autre(differencePlanche(premier, rectangle(premier, 6))!);
        sv.annonce(2);
      } else if (lectures === 3) {
        sv.operer("Suite", premier, rectangle(premier, 3));
        if (cas === "arrêt") { sv.annonce(3); sv.arreter(); }
      }
      return reponse;
    };
    sv.operer("Début", base, premier);
    sv.annonce(1);
    await attendre(() => lectures >= (cas === "arrêt" ? 3 : 4));
    if (cas === "arrêt") {
      expect(lectures).toBe(3);
      expect(posts).toEqual(["Début"]);
      expect(dessins).toHaveLength(0);
      expect(sv.enAttente).toBe(0);
      return;
    }
    expect(posts).toEqual(["Début", "Suite"]);
    if (cas === "panne") {
      expect(sv.enAttente).toBe(1);
      await sv.reprendre();
      expect(posts).toEqual(["Début", "Suite", "Suite"]);
      expect(ids[2]).toBe(ids[1]);
    }
    expect(refus).toEqual([]);
    expect(s.ops.map(o => o.libelle)).toEqual(["Début", "Rectangle", "Suite"]);
    expect(sv.seq).toBe(3);
    expect(sv.enAttente).toBe(0);
    expect(dessins).toHaveLength(1);
    expect(Object.keys(dessins[0]!.racine.faces)).toHaveLength(3);
  });

  it("applique le rétablissement annoncé pendant la dernière relecture de l’hôte", async () => {
    const poser = (m: Modele, x: number) => creerGroupeDepuisFaces(m, [[[v3(x, 0, 0), v3(x + 1, 0, 0), v3(x, 1, 0)]]]).modele;
    const base = json(poser(modeleVide(), 0));
    const s = serveur(base);
    const { sv, dessins } = suivi(base, s);
    const efface = { ...base, racine: { ...base.racine, occurrences: {} } };
    sv.operer("Gomme", base, efface);
    await attendre(() => dessins.length > 0);
    const lire = s.api.lire.bind(s.api);
    let lectures = 0;
    s.api.lire = async (...args) => {
      const reponse = await lire(...args);
      if (++lectures === 2) {
        // La réponse est déjà constituée quand Léa rétablit son objet.
        s.autre(differencePlanche(base, poser(base, 3))!);
        sv.annonce(3);
      }
      return reponse;
    };
    expect(sv.annuler(sv.operations[0]!, "Annuler Gomme")).toBe(true);
    sv.annonce(2); // Écho de notre propre opération avant la réponse du POST.
    await attendre(() => dessins.length === 2);
    expect(s.ops).toHaveLength(3);
    expect(Object.keys(dessins.at(-1)!.racine.occurrences)).toHaveLength(2);
    expect(sv.seq).toBe(3);
  });

  it("une opération faite pendant qu'une autre est en route part ensuite, reportée sur ce que le serveur a enregistré", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, dessins } = suivi(base, s);
    const liberer = s.retenir();
    const m1 = rectangle(base, 2);
    sv.operer("Rectangle", base, m1);
    // Pendant ce temps, Léa enregistre un rectangle ; puis une seconde opération est faite ici.
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m2 = rectangle(m1, 5);
    sv.operer("Rectangle", m1, m2);
    liberer();
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["lea", "moi", "moi"]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(4);
    expect(dessins.at(-1)).toBe(sv.dessin);
  });

  it("annuler l'import d'un site retire ses objets, pas la mémoire du dessin", async () => {
    const base = json(rectangle(modeleVide(), 0)), s = serveur(base), { sv, dessins } = suivi(base, s);
    sv.operer("Importer", base, suivreSiteImporte(base, marquerSiteImporte(rectangle(base, 2))));
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(sv.annuler(sv.operations[0]!, "Annuler")).toBe(true);
    await attendre(() => sv.seq === 2);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(1);
    expect(aContenuSite(sv.dessin)).toBe(true);
  });

  it("conflit : annoncé, la file est vidée, rien n'est fusionné en silence", async () => {
    const base = json(rectangle(modeleVide(), 0));
    const s = serveur(base);
    const { sv, refus } = suivi(base, s);
    const face = Object.keys(base.racine.faces)[0]!;
    const { pousserTirer } = await import("@parcours/sandbox-planche-model");
    s.autre(differencePlanche(base, pousserTirer(base, face, 1).modele)!);
    sv.operer("Pousser", base, pousserTirer(base, face, 2).modele);
    await attendre(() => refus.length > 0);
    expect(refus).toEqual(["conflit"]);
    expect(sv.enAttente).toBe(0);
    expect(s.ops).toHaveLength(1);
  });

  it("création renumérotée par le serveur : l'édition en file suit les nouveaux numéros (codex PR #578)", async () => {
    const base = json(modeleVide());
    const s = serveur(base);
    const { sv, dessins, refus } = suivi(base, s);
    const liberer = s.retenir();
    // Léa crée d'abord ; ici, un rectangle puis le déplacement d'un de ses sommets, en file.
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    const m1 = rectangle(base, 0);
    sv.operer("Rectangle", base, m1);
    const { deplacer } = await import("@parcours/sandbox-planche-model");
    const arete = Object.keys(m1.racine.aretes)[0]!;
    const m2 = deplacer(m1, [arete], v3(0, 0, 1)).modele;
    sv.operer("Déplacer", m1, m2);
    liberer();
    await attendre(() => sv.enAttente === 0 && dessins.length > 0);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.auteurId)).toEqual(["lea", "moi", "moi"]);
    // Le rectangle de Léa est intact ; l'arête déplacée est la sienne (renumérotée), montée de 1.
    const zs = Object.values(sv.dessin.racine.sommets).map((x) => x.position.z);
    expect(zs.filter((z) => Math.abs(z - 1) < 1e-9)).toHaveLength(2);
    expect(Object.values(sv.dessin.racine.sommets).filter((x) => x.position.x >= 9 && x.position.z !== 0)).toHaveLength(0);
  });

  it("Annuler → Rétablir → Annuler, seul : chaque pas est accepté (codex PR #578)", async () => {
    const base = json(modeleVide());
    const s = serveur(base);
    const { sv, refus } = suivi(base, s);
    sv.operer("Rectangle", base, rectangle(base, 0));
    await attendre(() => s.ops.length === 1 && sv.enAttente === 0);
    const pas = async (o: OperationSession | null, n: number) => {
      expect(o).not.toBeNull();
      await attendre(() => sv.annuler(o!, "Annuler"));
      await attendre(() => s.ops.length === n && sv.seq === n && sv.enAttente === 0);
    };
    await pas(operationAAnnulerSession(sv.operations, "moi"), 2);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(0);
    await pas(operationARetablirSession(sv.operations, "moi"), 3);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(1);
    await pas(operationAAnnulerSession(sv.operations, "moi"), 4);
    expect(refus).toEqual([]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(0);
  });

  const annulerLaMienne = (sv: SuiviSession) => () => {
    const o = operationAAnnulerSession(sv.operations, "moi");
    return o && { operation: o, libelle: `Annuler : ${o.libelle}` };
  };

  it("Annuler demandé pendant la relecture de sa propre opération : il attend son tour et vise la bonne", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv, refus } = suivi(base, s);
    const premier = rectangle(base, 0);
    sv.operer("Premier", base, premier);
    await attendre(() => !sv.occupe && sv.seq === 1);
    const lire = s.api.lire.bind(s.api);
    let relu!: () => void;
    const retenue = new Promise<void>((r) => { relu = r; });
    s.api.lire = async (...a) => { await retenue; return lire(...a); };
    sv.operer("Second", premier, rectangle(premier, 5));
    await attendre(() => s.ops.length === 2 && sv.enAttente === 0);
    // Enregistrée, pas encore relue : la file est vide, mais la dernière opération n'est pas connue ici.
    expect([sv.seq, sv.occupe]).toEqual([1, true]);
    sv.differer(annulerLaMienne(sv));
    relu();
    await attendre(() => !sv.occupe);
    expect(s.ops.map((o) => [o.libelle, o.annule])).toEqual([["Premier", null], ["Second", null], ["Annuler : Second", 2]]);
    expect(refus).toEqual([]);
    expect(Object.keys(sv.dessin.racine.faces)).toEqual(Object.keys(premier.racine.faces));
  });

  it("deux Annuler puis un nouveau tracé pendant l'envoi : exécutés dans l'ordre des gestes", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv, refus } = suivi(base, s);
    const a = rectangle(base, 0), b = rectangle(a, 5), c = rectangle(b, 9);
    const liberer = s.retenir();
    sv.operer("A", base, a);
    sv.operer("B", a, b);
    sv.differer(annulerLaMienne(sv));
    sv.differer(annulerLaMienne(sv));
    sv.operer("C", b, c);
    liberer();
    await attendre(() => !sv.occupe);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.libelle)).toEqual(["A", "B", "Annuler : B", "Annuler : A", "C"]);
    expect(Object.keys(sv.dessin.racine.faces)).toHaveLength(1);
  });

  it("l'opération que l'on annulait est refusée : l'annulation tombe avec elle, la précédente reste", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv, refus } = suivi(base, s);
    const a = rectangle(base, 0);
    sv.operer("A", base, a);
    await attendre(() => !sv.occupe);
    s.api.operation = async () => ({ genre: "refus", status: 409, code: "conflit", message: "" });
    sv.operer("B", a, rectangle(a, 5));
    sv.differer(annulerLaMienne(sv));
    await attendre(() => !sv.occupe);
    expect(refus).toHaveLength(1);
    expect(s.ops.map((o) => o.libelle)).toEqual(["A"]);
  });

  it("relecture en panne : rien n'est annulé à tort, l'annulation part au retour de la connexion", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv } = suivi(base, s);
    const a = rectangle(base, 0);
    sv.operer("A", base, a);
    await attendre(() => !sv.occupe);
    const lire = s.api.lire;
    s.api.lire = async () => ({ genre: "hors-ligne" });
    sv.operer("B", a, rectangle(a, 5));
    await attendre(() => s.ops.length === 2 && sv.enAttente === 0 && sv.occupe);
    sv.differer(annulerLaMienne(sv));
    await new Promise((r) => setTimeout(r, 20));
    expect(s.ops).toHaveLength(2);
    s.api.lire = lire;
    await sv.reprendre();
    expect(s.ops.map((o) => o.libelle)).toEqual(["A", "B", "Annuler : B"]);
    expect(sv.occupe).toBe(false);
  });

  it("proposition acceptée, relecture en panne : Annuler vise la proposition, pas l'opération d'avant", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv } = suivi(base, s);
    sv.operer("A", base, rectangle(base, 0));
    await attendre(() => !sv.occupe);
    const lire = s.api.lire;
    s.api.lire = async () => ({ genre: "hors-ligne" });
    expect(await sv.accepterProposition({ planche: "p", id: "x", empreinte: "e" }, sv.dessin, rectangle(sv.dessin, 5), "Proposition")).toBe(true);
    expect(sv.occupe).toBe(true);
    sv.differer(annulerLaMienne(sv));
    await new Promise((r) => setTimeout(r, 20));
    s.api.lire = lire;
    await sv.reprendre();
    expect(s.ops.map((o) => [o.libelle, o.annule])).toEqual([["A", null], ["Proposition", null], ["Annuler : Proposition", 2]]);
  });

  it("rien à annuler : le geste différé ne bloque pas la file", async () => {
    const base = json(modeleVide()), s = serveur(base), { sv } = suivi(base, s);
    s.autre(differencePlanche(base, rectangle(base, 9))!);
    sv.annonce(1);
    sv.differer(annulerLaMienne(sv));
    await attendre(() => !sv.occupe);
    expect([s.ops.length, sv.seq]).toEqual([1, 1]);
  });

  it("annuler et rétablir ne visent que ses propres opérations", () => {
    const o = (seq: number, auteurId: string, annule: number | null = null): OperationSession => ({ seq, auteurId, auteur: auteurId, libelle: `op${seq}`, delta: {}, annule });
    const ops = [o(1, "moi"), o(2, "lea"), o(3, "moi"), o(4, "lea")];
    expect(operationAAnnulerSession(ops, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(ops, "moi")).toBeNull();
    const apres = [...ops, o(5, "moi", 3)];
    expect(operationAAnnulerSession(apres, "moi")?.seq).toBe(1);
    expect(operationARetablirSession(apres, "moi")?.seq).toBe(5);
    // Rétablir (annuler l'annulation) : l'opération 3 est de nouveau la dernière à annuler.
    const retabli = [...apres, o(6, "moi", 5)];
    expect(operationAAnnulerSession(retabli, "moi")?.seq).toBe(3);
    expect(operationARetablirSession(retabli, "moi")).toBeNull();
    // Une opération nouvelle efface ce qu'on pouvait rétablir.
    expect(operationARetablirSession([...apres, o(6, "moi")], "moi")).toBeNull();
    expect(operationAAnnulerSession([o(1, "lea")], "moi")).toBeNull();
  });

  it("ce que l'hôte garde pour lui ne part ni à l'ouverture ni avec une opération", async () => {
    const fiche = (m: Modele, client: string, adresse: string) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), ficheProjet: { maitreOuvrage: client, adresse } }; }).modele;
    const corps: string[] = [];
    const ouverture = new ApiSessionsDessin(async (_a, init) => { corps.push(String(init?.body)); return new Response("{}", { status: 201 }); });
    const avant = fiche(modeleVide(), "Client", "ADRESSE-1");
    await ouverture.ouvrir("p1", { plancheId: "a", nom: "A", modele: avant, requestId: "r", zero: zeroAEnvoyer(null, null) });
    expect(corps[0]).toContain("Client");
    expect(corps[0]).not.toContain("ADRESSE");

    const base = json(modelePartage(avant, null)), s = serveur(base), { sv, refus } = suivi(base, s);
    sv.operer("Adresse", avant, fiche(avant, "Client", "ADRESSE-2")); // rien à transmettre : aucune opération
    sv.operer("Fiche", avant, fiche(avant, "Autre", "ADRESSE-2"));
    await attendre(() => sv.enAttente === 0 && s.ops.length > 0);
    expect(refus).toEqual([]);
    expect(s.ops.map((o) => o.libelle)).toEqual(["Fiche"]);
    expect(JSON.stringify(s.ops)).toContain("Autre");
    expect(JSON.stringify(s.ops)).not.toContain("ADRESSE");
  });

  describe("ombres capturées, sans Emplacement annoncé", () => {
    const ombre = (): OmbreCapturee => {
      const p = [v3(30, 0, 0), v3(32, 0, 0), v3(32, 1, 0), v3(30, 1, 0)];
      return { nom: "Ombre 21.06 14 h 00", cle: "c", date: { mois: 6, jour: 21 }, heure: 14, legale: true, azimut: 200, hauteur: 60, direction: v3(0, 0, 1), segments: p.map((a, i) => [a, p[(i + 1) % 4]!] as const), aire: 2, aireFace: 10, hypotheses: [], conformite: "non-evaluee" };
    };
    const capturer = (m: Modele) => poserOmbres(m, [ombre()], 2026).modele;
    const noms = (m: Modele) => Object.values(m.definitions).map((d) => d.nom);

    it("capture faite pendant que Léa dessine : rien de l'ombre ne part, et l'hôte la retrouve sous son nouveau numéro", async () => {
      const base = json(modeleVide()), s = serveur(base), { sv, refus } = suivi(base, s), liberer = s.retenir();
      s.autre(differencePlanche(base, rectangle(base, 9))!);
      const local = capturer(base);
      sv.operer("Capturer l'ombre", base, local);
      liberer();
      await attendre(() => sv.envoiTermine);
      expect(refus).toEqual([]);
      expect(JSON.stringify(s.ops)).not.toMatch(/Ombre \d|14 h 00/);
      const vu = sv.rendre(sv.dessin, local);
      expect(noms(vu)).toEqual(["Ombre 21.06 14 h 00"]);
      const [d] = Object.values(vu.definitions);
      expect(Object.keys(vu.definitions)).not.toEqual(Object.keys(local.definitions));
      expect(Object.keys(d!.contenu.aretes)).toHaveLength(4);
      expect(Object.keys(vu.racine.faces)).toHaveLength(1);
      // Relue une seconde fois, elle n'est pas renumérotée à nouveau.
      expect(differencePlanche(sv.rendre(sv.dessin, vu), vu)).toBeNull();
    });

    it("geste fait avant la relecture du précédent, pendant que Léa dessine : l'ombre retrouve son tracé, le geste reste juste", async () => {
      const base = json(modeleVide()), s = serveur(base);
      let liberer = () => {}, lectures = 0;
      const api = new ApiSessionsDessin(async (adresse, init) => {
        if (init?.method !== "POST" && ++lectures === 1) await new Promise<void>((r) => { liberer = r; });
        return s.appel(adresse, init);
      });
      let ecran = base;
      const sv: SuiviSession = new SuiviSession(api, "p1", "sd_1", base, [], { dessin: (m) => { ecran = sv.rendre(m, ecran); }, refus: () => { throw new Error("refusé"); }, etat: () => {} }, null);
      const geste = (libelle: string, apres: Modele) => { const avant = ecran; ecran = apres; sv.operer(libelle, avant, apres); };
      const lea = (x: number) => { const m = s.ops.reduce((a, o) => appliquerDeltaPlanche(a, o.delta), base); s.autre(differencePlanche(m, rectangle(m, x))!); };
      lea(20);
      geste("Rectangle", rectangle(ecran, 0));
      await attendre(() => lectures === 1);
      // Le premier geste est enregistré sous d'autres numéros, pas encore relu.
      geste("Capturer l'ombre", capturer(ecran));
      lea(30);
      liberer();
      await attendre(() => sv.envoiTermine);
      const [d] = Object.values(ecran.definitions);
      expect(noms(ecran)).toEqual(["Ombre 21.06 14 h 00"]);
      expect(Object.keys(d!.contenu.aretes)).toHaveLength(4);
      expect(Object.keys(ecran.racine.faces)).toHaveLength(3);
      expect(differencePlanche(modelePartage(ecran, null), sv.dessin)).toBeNull();
    });

    it("la page annonce à chaque appel qu'elle sait remettre le tracé", async () => {
      const annonces: (string | null)[] = [];
      const api = new ApiSessionsDessin(async (_a, init) => { annonces.push(new Headers(init?.headers).get(EN_TETE_TRACES)); return new Response("{}"); });
      await api.lire("p", "s");
      await api.ouvrir("p", { plancheId: "b", nom: "n", modele: modeleVide(), requestId: "r", zero: null as never });
      await api.operation("p", "s", { baseSeq: 0, delta: {}, libelle: "x", requestId: "r" });
      expect(annonces).toEqual(["1", "1", "1"]);
    });

    it("l'hôte l'efface puis annule : elle revient entière ; ce qu'il y change seul reste chez lui", async () => {
      const m = capturer(json(modeleVide())), depart = json(modelePartage(m, null)), s = serveur(depart), { sv } = suivi(depart, s);
      expect(noms(depart)).toEqual(["Réservé à l'hôte"]);
      const o = Object.keys(m.racine.occurrences)[0]!, sans = effacerEntites(m, [o]).modele;
      sv.operer("Effacer", m, sans);
      await attendre(() => sv.envoiTermine);
      const efface = sv.rendre(sv.dessin, sans);
      expect(efface.racine.occurrences).toEqual({});
      expect(sv.annuler(s.ops[0]!, "Effacer (annulé)")).toBe(true);
      await attendre(() => sv.envoiTermine);
      const revenu = sv.rendre(sv.dessin, efface);
      expect(differencePlanche(revenu, m)).toBeNull();
      expect(differencePlanche(rendreReserve(sv.dessin, m, null, tracesDe(m)), m)).toBeNull();
      const [d] = Object.values(m.definitions), renomme: Modele = { ...m, definitions: { [d!.id]: { ...d!, nom: "Mon étude" } } };
      sv.operer("Renommer", m, renomme);
      await attendre(() => sv.envoiTermine);
      expect(s.ops).toHaveLength(2);
      expect(noms(sv.rendre(sv.dessin, renomme))).toEqual(["Mon étude"]);
    });
  });

  it("hôte muet : l'ouverture dit « position non partagée », et une position posée ensuite ne part pas ; annoncée, elle part", async () => {
    const poser = (m: Modele, e: number) => modifierAnnotations(m, (a) => { a.reglages = { ...(a.reglages ?? REGLAGES_DEFAUT), pointDeBase: { e, n: 2, systeme: "EPSG:26191", rotation: 0 } }; }).modele;
    const corps: { position: unknown }[] = [];
    const ouverture = new ApiSessionsDessin(async (_a, init) => { corps.push(JSON.parse(String(init?.body)) as { position: unknown }); return new Response("{}", { status: 201 }); });
    const vide = modifierAnnotations(modeleVide(), (a) => { a.reglages = REGLAGES_DEFAUT; }).modele, pose = poser(vide, 432109.5);
    for (const modele of [vide, pose]) await ouverture.ouvrir("p1", { plancheId: "a", nom: "A", modele, requestId: "r", zero: zeroAEnvoyer(null, null) });
    expect(corps.map((c) => c.position)).toEqual([null, "point"]);
    expect(JSON.stringify(corps[1])).toContain("432109.5");
    for (const [position, attendu] of [[null, []], ["point", ["Position"]]] as const) {
      const base = json(vide), s = serveur(base), { sv } = suivi(base, s, position);
      sv.operer("Position", vide, pose);
      sv.operer("Rectangle", pose, rectangle(pose, 0));
      await attendre(() => sv.enAttente === 0 && s.ops.some((o) => o.libelle === "Rectangle"));
      expect(s.ops.map((o) => o.libelle)).toEqual([...attendu, "Rectangle"]);
      expect(JSON.stringify(s.ops).includes("432109.5")).toBe(position !== null);
    }
  });

  it("un compte pas encore connu n'est pas pris pour l'hôte", () => {
    const session = { hoteId: "hote" } as Parameters<typeof estInvite>[0] extends infer S ? NonNullable<S> extends { session: infer F } ? F : never : never;
    expect(estInvite(null)).toBe(false);
    expect(estInvite({ moi: null, session })).toBe(true);
    expect(estInvite({ moi: "lea", session })).toBe(true);
    expect(estInvite({ moi: "hote", session })).toBe(false);
  });

  it("±0,00 envoyé : sans altitude, ni système ni statut (le serveur refuserait l'ouverture)", () => {
    expect(zeroAEnvoyer(null, { systemeVertical: "", statut: "estimee" })).toEqual({ altitude: null, systemeVertical: "", statut: null });
    expect(zeroAEnvoyer(0, { systemeVertical: "NGM", statut: "estimee" })).toEqual({ altitude: 0, systemeVertical: "NGM", statut: "estimee" });
    expect(zeroAEnvoyer(4, undefined)).toEqual({ altitude: 4, systemeVertical: "", statut: null });
  });

  it("couleurs : une par autre participant, la sienne exclue, stables dans l'ordre de la liste", () => {
    const c = couleursParticipants([{ userId: "hote" }, { userId: "moi" }, { userId: "lea" }], "moi");
    expect([...c.keys()]).toEqual(["hote", "lea"]);
    expect(c.get("hote")).not.toBe(c.get("lea"));
    expect([...c.values()].every((x) => x.startsWith("rgb("))).toBe(true);
  });
});
