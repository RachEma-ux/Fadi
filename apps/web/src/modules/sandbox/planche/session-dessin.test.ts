/**
 * Dessiner à plusieurs (cas 4, lot C1, étape 6) — côté navigateur : file d'envoi (une opération à la fois, la suivante
 * reportée sur ce que le serveur a enregistré), refus annoncé, annuler / rétablir ses seules opérations. Serveur simulé
 * avec la même règle de report que la route (`reporterOperation`).
 */
import { describe, expect, it } from "vitest";
import { aContenuSite, ajouterRectangle, creerGroupeDepuisFaces, appliquerDeltaPlanche, differencePlanche, marquerSiteImporte, modeleVide, modelePartage, modifierAnnotations, REGLAGES_DEFAUT, reporterOperation, suivreSiteImporte, v3, type DeltaPlanche, type Modele, type PositionAnnoncee } from "@parcours/sandbox-planche-model";
import { ApiSessionsDessin, SuiviSession, couleursParticipants, estInvite, zeroAEnvoyer, operationAAnnulerSession, operationARetablirSession, reprendreSessionCourante, type OperationSession } from "./session-dessin";

const rectangle = (m: Modele, x: number) => ajouterRectangle(m, v3(x, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
const json = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** Serveur simulé : opérations dans l'ordre d'arrivée, report, conflit 409. */
function serveur(base: Modele) {
  const ops: OperationSession[] = [];
  const modeleA = (n: number) => ops.slice(0, n).reduce((m, o) => appliquerDeltaPlanche(m, o.delta), base);
  let attente: Promise<void> | null = null;
  const api = new ApiSessionsDessin(async (adresse, init) => {
    if (attente) await attente;
    const reponse = (status: number, corps: unknown) => new Response(JSON.stringify(corps), { status });
    if (init?.method === "POST" && adresse.endsWith("/operations")) {
      const c = JSON.parse(String(init.body)) as { baseSeq: number; delta: DeltaPlanche; libelle: string; annule?: number };
      const r = reporterOperation(modeleA(c.baseSeq), ops.slice(c.baseSeq).map((o) => o.delta), c.delta);
      if (!r.ok) return reponse(409, { error: "conflit", entrees: r.entrees, seq: ops.length });
      ops.push({ seq: ops.length + 1, auteurId: "moi", auteur: "Moi", libelle: c.libelle, delta: json(r.delta), annule: c.annule ?? null });
      return reponse(201, { seq: ops.length, delta: r.delta, rejoue: false });
    }
    const depuis = Number(new URL(adresse, "http://x").searchParams.get("depuis") ?? 0);
    return reponse(200, { session: {}, participants: [], droit: "dessine", operations: ops.slice(depuis) });
  });
  return {
    api,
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
