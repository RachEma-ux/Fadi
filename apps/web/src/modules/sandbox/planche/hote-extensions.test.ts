/** Hôte d'une extension (protocole 1.0, lot 1) : espace isolé durable, limites de temps, arrêt et redémarrage. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ajouterRectangle, BORNES_EXTENSION, creerExecutantExtension, DEMANDES_EXTENSION, PERMISSIONS_EXTENSION, demandeProtocole, enregistrerSchemaParametrique, executerScript, modifierAnnotations, REGLAGES_DEFAUT, type SchemaParametrique, modeleVide, v3, validerPaquetExtension, type AccesPlanche, type AdaptateurBooleens, type AdaptateurPlans, type AvisExtension, type DemandeSaisie, type ValeursSaisie, type ExecutantExtension, type Id, type Modele, type PaquetExtension, VERSION_PROTOCOLE } from "@parcours/sandbox-planche-model";
import { creerHoteExtension, type OptionsHoteExtension, type WorkerExtension } from "./hote-extensions";
import { creerCompteurOccupation, type TempsPage } from "./occupation-extension";
import type { ExecutionScript, IssueScript } from "./scripts-execution";
import type { DemandeScript } from "./scripts-planche.worker";

const lu = validerPaquetExtension(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../e2e/donnees/essai-socle.fadi-addon.json", import.meta.url)), "utf8")));
if (!lu.ok) throw new Error(`extension d'essai refusée : ${lu.detail}`);
const ESSAI: PaquetExtension = lu.paquet;
const lu2 = validerPaquetExtension(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../e2e/donnees/essai-modele.fadi-addon.json", import.meta.url)), "utf8")));
if (!lu2.ok) throw new Error(`extension d'essai du lot 2 refusée : ${lu2.detail}`);
const ESSAI_MODELE: PaquetExtension = lu2.paquet;
const lu3 = validerPaquetExtension(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../e2e/donnees/essai-commandes.fadi-addon.json", import.meta.url)), "utf8")));
if (!lu3.ok) throw new Error(`extension d'essai du lot 3 refusée : ${lu3.detail}`);
const ESSAI_COMMANDES: PaquetExtension = lu3.paquet;
/** Même extension d'essai, avec un autre code (essais des refus). */
const avecCode = (code: string, permissions = ESSAI_COMMANDES.fiche.permissions): PaquetExtension => ({ ...ESSAI_COMMANDES, fiche: { ...ESSAI_COMMANDES.fiche, permissions }, code });
/** Un panneau déclaré par la fiche d'essai. */
const PANNEAU = "releve";
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Fenêtre de saisie de remplacement : retient les demandes, la recette répond ou laisse l'hôte la fermer. */
function saisieFausse() {
  const ouvertes: { demande: DemandeSaisie; repondre: (v: ValeursSaisie | null) => void; fermee: boolean }[] = [];
  const saisir = (demande: DemandeSaisie) => {
    let repondre: (v: ValeursSaisie | null) => void = () => {};
    const reponse = new Promise<ValeursSaisie | null>((r) => (repondre = r));
    const x = { demande, repondre, fermee: false };
    ouvertes.push(x);
    return { reponse, fermer: () => void (x.fermee = true) };
  };
  /** Attend la prochaine fenêtre (une de plus qu'à l'appel). */
  const attendre = async () => {
    const avant = ouvertes.length;
    for (let i = 0; i < 200 && ouvertes.length === avant; i++) await pause(2);
    return ouvertes[ouvertes.length - 1]!;
  };
  return { ouvertes, saisir, attendre };
}

/** Planche de remplacement : un modèle, une sélection, et les pas d'annulation appliqués. */
function plancheFausse() {
  const etat = { modele: modeleVide() as Modele, selection: [] as Id[], pas: [] as string[] };
  const acces: AccesPlanche = {
    modele: () => etat.modele,
    selection: () => etat.selection,
    dans: () => undefined,
    appliquer: (travail, nom) => {
      etat.modele = travail;
      etat.pas.push(nom);
      return true;
    },
    selectionner: (ids) => void (etat.selection = [...ids]),
  };
  return { etat, acces };
}

/**
 * Worker de remplacement : le vrai exécutant, dans le même fil, avec des messages différés comme entre deux fils.
 * `muet` nomme les appels qui ne répondent jamais (une boucle sans fin ne peut pas tourner dans le fil des tests).
 */
function faux(o: { muet?: readonly string[]; journal: string[] } = { journal: [] }) {
  const crees: { termine: boolean }[] = [];
  const creer = (): WorkerExtension => {
    const etat = { termine: false };
    crees.push(etat);
    let x: ExecutantExtension | null = null;
    const w: WorkerExtension = {
      onmessage: null,
      onerror: null,
      terminate: () => void (etat.termine = true),
      postMessage: (m) => {
        const brut = JSON.parse(JSON.stringify(m)) as { demarrer?: { fiche: { id: string; version: string }; code: string }; nom?: string };
        setTimeout(() => {
          if (etat.termine) return;
          const rendre = (r: unknown) => setTimeout(() => !etat.termine && w.onmessage?.({ data: JSON.parse(JSON.stringify(r)) }), 0);
          if (brut.demarrer) {
            x = creerExecutantExtension(brut.demarrer, rendre);
            const erreur = x.demarrer();
            rendre({ demarre: erreur === null, erreur });
            return;
          }
          if (brut.nom && o.muet?.includes(brut.nom)) return;
          x?.recevoir(brut);
        }, 0);
      },
    };
    return w;
  };
  return { creer, crees };
}

describe("hôte d'une extension — l'extension d'essai du socle", () => {
  it("démarre au premier appel seulement, reste en vie et garde son état d'un appel à l'autre", async () => {
    const journal: string[] = [];
    const f = faux();
    const h = creerHoteExtension(ESSAI, { creer: f.creer, surJournal: (l) => journal.push(l) });
    expect(h.enMarche()).toBe(false);
    expect(f.crees).toHaveLength(0);
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "fini", resultat: { appels: 1, selection: 0 } });
    expect(await h.appeler("evenement", "selection.change", ["a", "b", "c"])).toEqual({ genre: "fini", resultat: null });
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "fini", resultat: { appels: 2, selection: 3 } });
    expect(f.crees).toHaveLength(1);
    expect(h.enMarche()).toBe(true);
    expect(journal).toEqual(["prête", "appel 1", "appel 2"]);
  });

  it("les appels passent un par un, dans l'ordre demandé", async () => {
    const f = faux();
    const h = creerHoteExtension(ESSAI, { creer: f.creer });
    const issues = await Promise.all([h.appeler("demande", "commande.compter"), h.appeler("demande", "commande.compter"), h.appeler("demande", "commande.compter")]);
    expect(issues.map((i) => (i.genre === "fini" ? (i.resultat as { appels: number }).appels : i.genre))).toEqual([1, 2, 3]);
    expect(f.crees).toHaveLength(1);
  });

  it("délai dépassé : l'espace isolé est arrêté, l'appel rend « delai », et l'extension redémarre à neuf au prochain appel", async () => {
    const f = faux({ muet: ["commande.boucler"], journal: [] });
    const h = creerHoteExtension(ESSAI, { creer: f.creer, delaiCommandeMs: 40, delaiEvenementMs: 20 });
    expect(await h.appeler("demande", "commande.compter")).toMatchObject({ genre: "fini", resultat: { appels: 1 } });
    expect(await h.appeler("demande", "commande.boucler")).toEqual({ genre: "delai" });
    expect(f.crees[0]!.termine).toBe(true);
    expect(h.enMarche()).toBe(false);
    expect(await h.appeler("demande", "commande.compter")).toMatchObject({ genre: "fini", resultat: { appels: 1 } });
    expect(f.crees).toHaveLength(2);
  });

  it("un événement a sa propre limite, plus courte que celle d'une commande", async () => {
    const f = faux({ muet: ["selection.change"], journal: [] });
    const h = creerHoteExtension(ESSAI, { creer: f.creer, delaiCommandeMs: 5000, delaiEvenementMs: 20 });
    const debut = Date.now();
    expect(await h.appeler("evenement", "selection.change", [])).toEqual({ genre: "delai" });
    expect(Date.now() - debut).toBeLessThan(1000);
  });

  it("le temps où la Planche est occupée ne compte pas dans le délai d'une extension qui a répondu", async () => {
    const occuper = (ms: number) => {
      for (const fin = Date.now() + ms; Date.now() < fin; );
    };
    let muet = false;
    const creer = (): WorkerExtension => {
      const w: WorkerExtension = {
        onmessage: null,
        onerror: null,
        terminate: () => {},
        postMessage: (m) => {
          const recu = m as { demarrer?: unknown; id?: number };
          if (recu.demarrer) return void setTimeout(() => w.onmessage?.({ data: { demarre: true, erreur: null } }), 0);
          // Le dessin occupe le fil plus longtemps que le délai ; la réponse n'est lue que quelques millisecondes après.
          setTimeout(() => occuper(250), 0);
          if (!muet) setTimeout(() => setTimeout(() => w.onmessage?.({ data: { protocole: VERSION_PROTOCOLE, sorte: "reponse", id: recu.id, ok: true, resultat: null } }), 5), 0);
        },
      };
      return w;
    };
    const h = creerHoteExtension(ESSAI, { creer, delaiEvenementMs: 200 });
    expect(await h.appeler("evenement", "selection.change", [])).toMatchObject({ genre: "fini" });
    // Une extension qui ne répond jamais est toujours arrêtée, même si la Planche a été occupée entre-temps.
    muet = true;
    const debut = Date.now();
    expect(await h.appeler("evenement", "selection.change", [])).toEqual({ genre: "delai" });
    expect(Date.now() - debut).toBeLessThan(1500);
  });

  it("demande sans traitement : erreur nommée du protocole, l'extension reste en marche", async () => {
    const f = faux();
    const h = creerHoteExtension(ESSAI, { creer: f.creer });
    expect(await h.appeler("demande", "commande.absente")).toEqual({ genre: "erreur", nom: "demande_inconnue", detail: "commande.absente" });
    expect(h.enMarche()).toBe(true);
  });

  it("arrêt à la demande pendant un appel : l'appel rend « arrete »", async () => {
    const f = faux({ muet: ["commande.boucler"], journal: [] });
    const h = creerHoteExtension(ESSAI, { creer: f.creer });
    await h.appeler("demande", "commande.compter");
    const enCours = h.appeler("demande", "commande.boucler");
    await new Promise((r) => setTimeout(r, 5));
    h.arreter();
    expect(await enCours).toEqual({ genre: "arrete" });
    expect(f.crees[0]!.termine).toBe(true);
  });

  it("arrêt à la demande : les appels qui attendaient rendent « arrete » sans relancer l'extension ; un appel fait ensuite la relance", async () => {
    const f = faux({ muet: ["commande.boucler"], journal: [] });
    const h = creerHoteExtension(ESSAI, { creer: f.creer });
    const premier = h.appeler("demande", "commande.boucler");
    const second = h.appeler("demande", "commande.compter");
    await new Promise((r) => setTimeout(r, 5));
    h.arreter();
    expect(await premier).toEqual({ genre: "arrete" });
    expect(await second).toEqual({ genre: "arrete" });
    expect(h.enMarche()).toBe(false);
    expect(f.crees).toHaveLength(1);
    expect(await h.appeler("demande", "commande.compter")).toMatchObject({ genre: "fini" });
    expect(f.crees).toHaveLength(2);
  });

  it("démarrage manqué : le motif est rendu et l'espace isolé est arrêté", async () => {
    const f = faux();
    const h = creerHoteExtension({ ...ESSAI, code: 'const m = import("ailleurs");' }, { creer: f.creer });
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "demarrage", erreur: { genre: "import" } });
    expect(h.enMarche()).toBe(false);
    expect(f.crees[0]!.termine).toBe(true);
  });

  it("espace isolé impossible à créer, ou réponse illisible : « panne », jamais d'exception", async () => {
    const h = creerHoteExtension(ESSAI, {
      creer: () => {
        throw new Error("pas de Worker");
      },
    });
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "panne" });
  });

  it("une demande de l'extension hors de la table du protocole est refusée par son nom", async () => {
    const recus: unknown[] = [];
    const creer = (): WorkerExtension => {
      const w: WorkerExtension = {
        onmessage: null,
        onerror: null,
        terminate: () => {},
        postMessage: (m) => {
          const brut = JSON.parse(JSON.stringify(m)) as { demarrer?: unknown; sorte?: string; id?: number };
          setTimeout(() => {
            if (brut.demarrer) return w.onmessage?.({ data: { demarre: true, erreur: null } });
            if (brut.sorte === "reponse") return void recus.push(brut);
            // L'extension tente d'appeler le serveur avant de répondre : la Planche refuse, puis reçoit la réponse.
            w.onmessage?.({ data: { protocole: "1.0", sorte: "demande", id: 7, nom: "serveur.appeler", donnees: null } });
            w.onmessage?.({ data: { protocole: "1.0", sorte: "reponse", id: brut.id, ok: true, resultat: "fait" } });
          }, 0);
        },
      };
      return w;
    };
    const h = creerHoteExtension(ESSAI, { creer });
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "fini", resultat: "fait" });
    await new Promise((r) => setTimeout(r, 5));
    expect(recus).toEqual([{ protocole: VERSION_PROTOCOLE, sorte: "reponse", id: 7, ok: false, resultat: null, erreur: { nom: "demande_inconnue", detail: "serveur.appeler" } }]);
  });
});

// Schéma et paramètre de projet de recette (valeurs de test, pas des données de projet).
const poteaux: SchemaParametrique = { id: "poteaux", nom: "Poteaux (essai)", version: 1, noeuds: [
  { id: "zero", type: "parametre", valeur: 0 }, { id: "nb", type: "parametre", valeur: 3 }, { id: "pas", type: "parametre", valeur: 2 },
  { id: "section", type: "parametre", valeur: 0.25 }, { id: "h", type: "lecture", parametre: "Hauteur" },
  { id: "x", type: "serie", nombre: "nb", debut: "zero", pas: "pas" },
  { id: "forme", type: "geometrie", forme: "boite", origine: ["x", "zero", "zero"], mesure: ["section", "section", "h"] },
] };
const plancheAvecSchema = () => {
  const p = plancheFausse();
  const m = modifierAnnotations(modeleVide(), (a) => { a.reglages = { ...REGLAGES_DEFAUT, parametres: { p1: { id: "p1", nom: "Hauteur", valeur: 3 } } }; }).modele;
  p.etat.modele = enregistrerSchemaParametrique(m, poteaux)!;
  return p;
};

/**
 * Horloge simulée : le temps n'avance que par les minuteurs et par le travail (`travailler`), noté à part. Le compteur
 * doit retrouver exactement ce travail : une porte qui l'oublie se voit tout de suite.
 */
function horloge() {
  const h = { t: 0, travail: 0 };
  const vraiImmediat = setImmediate;
  let n = 0;
  const file = new Map<number, { quand: number; f: () => void }>();
  const poser = (f: () => void, ms = 0) => (file.set(++n, { quand: h.t + ms, f }), n);
  vi.stubGlobal("performance", { now: () => h.t });
  vi.stubGlobal("setTimeout", poser);
  vi.stubGlobal("clearTimeout", (id: number) => void file.delete(id));
  const temps: TempsPage = { maintenant: () => h.t, apresTaches: (f) => void poser(f), image: (f) => void poser(() => f(h.t)) };
  const travailler = (ms: number) => {
    h.t += ms;
    h.travail += ms;
  };
  /** Joue les minuteurs jusqu'à `fin`, ou jusqu'à ce que `arret` soit vrai. */
  const jouer = async (fin: number, arret: () => boolean = () => false) => {
    while (!arret()) {
      await new Promise((r) => vraiImmediat(r));
      let id = 0;
      for (const [k, x] of file) if (!id || x.quand < file.get(id)!.quand) id = k;
      const x = file.get(id);
      if (!x || x.quand > fin) {
        h.t = Math.max(h.t, fin);
        return;
      }
      file.delete(id);
      h.t = Math.max(h.t, x.quand);
      x.f();
    }
    await new Promise((r) => vraiImmediat(r));
  };
  return { h, temps, travailler, jouer };
}

/** Extension de remplacement : chaque message met 1 ms à arriver, et sa lecture coûte `lecture` ms à la page. */
interface Fausse {
  readonly demander: (nom: string, donnees?: unknown) => void;
  readonly finir: (id: number) => void;
}
function extension(o: { readonly surAppel: (x: Fausse, appel: { id: number; nom: string }) => void; readonly surReponse?: (x: Fausse, reponse: { id: number; resultat: unknown }) => void; readonly lire?: () => void; readonly envoi?: () => void }) {
  const etat = { crees: 0, demandes: 0, appels: [] as string[] };
  const creer = (): WorkerExtension => {
    etat.crees++;
    let mort = false;
    const rendre = (data: unknown) => void setTimeout(() => !mort && w.onmessage?.({ get data() { o.lire?.(); return data; } }), 1);
    const x: Fausse = {
      demander: (nom, donnees = null) => rendre(demandeProtocole(++etat.demandes, nom, donnees)),
      finir: (id) => rendre({ protocole: VERSION_PROTOCOLE, sorte: "reponse", id, ok: true, resultat: null }),
    };
    const w: WorkerExtension = {
      onmessage: null,
      onerror: null,
      terminate: () => void (mort = true),
      postMessage: (m) => {
        const recu = m as { demarrer?: unknown; sorte?: string; id: number; nom: string; resultat: unknown };
        o.envoi?.();
        if (recu.demarrer) return rendre({ demarre: true, erreur: null });
        if (recu.sorte === "reponse") return o.surReponse?.(x, recu);
        etat.appels.push(recu.nom);
        o.surAppel(x, recu);
      },
    };
    return w;
  };
  return { etat, creer };
}

describe("compteur d'occupation : rien n'échappe au plafond, à l'horloge simulée", () => {
  afterEach(() => void vi.unstubAllGlobals());
  const PLAFOND = BORNES_EXTENSION.plafondOccupationMs, FENETRE = BORNES_EXTENSION.fenetreOccupationMs;
  const TOUTES = [...PERMISSIONS_EXTENSION];
  const luPanneau = validerPaquetExtension(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../e2e/donnees/essai-panneau.fadi-addon.json", import.meta.url)), "utf8")));
  if (!luPanneau.ok) throw new Error(luPanneau.detail);
  const paquet: PaquetExtension = { ...luPanneau.paquet, fiche: { ...luPanneau.paquet.fiche, permissions: TOUTES }, code: "" };
  const dix = (f: () => void) => { for (let i = 0; i < 10; i++) f(); };
  const polygone = { polygones: [{ exterieur: [[0, 0], [2, 0], [2, 3], [0, 3]] }] };
  /** Planche où chaque lecture du modèle, ou chaque calcul géométrique, prend 20 ms. */
  const planche = (travailler: (ms: number) => void): AccesPlanche => {
    const plans: AdaptateurPlans = { coupe: () => [], projection: () => [], union: (ps) => (travailler(20), [...ps]) };
    return { ...plancheFausse().acces, modele: () => (travailler(20), modeleVide()), booleens: () => ({ union: (a) => a, difference: (a) => a, intersection: (a) => a, plans }) };
  };
  const monter = (e: ReturnType<typeof extension>, x: ReturnType<typeof horloge>, plus: Partial<OptionsHoteExtension> = {}) => {
    const compteur = creerCompteurOccupation({ temps: x.temps });
    const surBlocage = vi.fn();
    return { compteur, surBlocage, hote: creerHoteExtension(paquet, { creer: e.creer, acces: planche(x.travailler), chargerGeometrie: () => Promise.resolve(), compteur, surBlocage, ...plus }) };
  };
  /** Arrêtée une fois, au plafond, et plus aucun appel n'atteint l'extension ensuite. */
  const arretDefinitif = async (m: ReturnType<typeof monter>, e: ReturnType<typeof extension>, x: ReturnType<typeof horloge>) => {
    expect(m.surBlocage).toHaveBeenCalledTimes(1);
    expect(x.h.travail).toBeGreaterThanOrEqual(PLAFOND * 0.98);
    expect(x.h.travail).toBeLessThan(PLAFOND * 1.02 + 400);
    expect(m.hote.enMarche()).toBe(false);
    const { crees } = e.etat, appels = e.etat.appels.length;
    const issues = [m.hote.appeler("evenement", "modele.change"), m.hote.appeler("demande", "panneau.releve.etat"), m.hote.appeler("demande", "commande.essai")];
    await x.jouer(x.h.t + 2 * FENETRE);
    expect(await Promise.all(issues)).toEqual([{ genre: "arrete" }, { genre: "arrete" }, { genre: "arrete" }]);
    expect([e.etat.crees, e.etat.appels.length]).toEqual([crees, appels]);
    m.compteur.relancer();
    void m.hote.appeler("demande", "commande.essai");
    await x.jouer(x.h.t + 10);
    expect(e.etat.crees).toBe(crees + 1);
  };

  for (const sorte of ["evenement", "demande"] as const)
    for (const [nom, donnees] of [["modele.lire", null], ["geometrie.union", polygone]] as const)
      it(`rafale de ${nom} dans un appel (${sorte})`, async () => {
        const x = horloge();
        const e = extension({ surAppel: (f) => dix(() => f.demander(nom, donnees)), surReponse: (f) => f.demander(nom, donnees) });
        const m = monter(e, x);
        void m.hote.appeler(sorte, "essai");
        await x.jouer(200_000, () => m.compteur.bloque());
        expect(x.h.t).toBeLessThan(FENETRE);
        await arretDefinitif(m, e, x);
      });

  it("rafale pendant une fenêtre de saisie ouverte ; l'attente de la personne, elle, ne compte pas", async () => {
    const demande = { titre: "T", champs: [{ id: "a", libelle: "A", genre: "case" }] };
    for (const rafale of [false, true]) {
      const x = horloge();
      let appel = 0;
      const e = extension({ surAppel: (f, a) => { appel = a.id; f.demander("saisie.demander", demande); if (rafale) dix(() => f.demander("modele.lire")); }, surReponse: (f) => (rafale ? f.demander("modele.lire") : f.finir(appel)) });
      const fermer = vi.fn();
      const m = monter(e, x, { saisir: () => ({ reponse: new Promise((r) => void setTimeout(() => r({ a: true }), 600_000)), fermer }) });
      let issue: unknown;
      void m.hote.appeler("demande", "essai").then((i) => (issue = i));
      await x.jouer(700_000, () => issue !== undefined);
      expect(issue).toMatchObject({ genre: rafale ? "arrete" : "fini" });
      if (rafale) { expect(fermer).toHaveBeenCalled(); await arretDefinitif(m, e, x); }
      else expect(m.compteur.total()).toBe(0);
      vi.unstubAllGlobals();
    }
  });

  it("messages lourds hors de tout appel : leur lecture compte en entier", async () => {
    const x = horloge();
    const e = extension({ surAppel: (f, a) => { f.finir(a.id); f.demander("journal.afficher", { ligne: "x" }); }, surReponse: (f) => f.demander("journal.afficher", { ligne: "x" }), lire: () => x.travailler(100) });
    const m = monter(e, x);
    void m.hote.appeler("demande", "essai");
    await x.jouer(200_000, () => m.compteur.bloque());
    await arretDefinitif(m, e, x);
  });

  it("une page de panneau qui relance son action quel que soit le résultat, avec un redessin de 300 ms : un seul arrêt", async () => {
    const x = horloge();
    const e = extension({ surAppel: (f, a) => { f.demander("panneau.ouvrir", { panneau: PANNEAU }); f.finir(a.id); } });
    // Le redessin que l'action provoque se fait après le message, dans une tâche à part.
    const m = monter(e, x, { panneau: { envoyer: () => true, ouvrir: () => (setTimeout(() => x.travailler(300), 0), true) } });
    let encore = true;
    const relancer = (): unknown => encore && m.hote.appeler("demande", `panneau.${PANNEAU}.etat`).then(() => setTimeout(relancer, 1));
    relancer();
    await x.jouer(400_000, () => m.surBlocage.mock.calls.length > 0);
    const travail = x.h.travail;
    await x.jouer(x.h.t + 500);
    expect(x.h.travail - travail).toBeLessThanOrEqual(300);
    expect(m.surBlocage).toHaveBeenCalledTimes(1);
    expect(travail).toBeLessThan(PLAFOND * 1.02 + 400);
    encore = false;
    await x.jouer(x.h.t + 10);
  });

  it("les appels déjà en file ne prennent pas le relais de celui qui est arrêté", async () => {
    const x = horloge();
    const e = extension({ surAppel: (f) => dix(() => f.demander("modele.lire")), surReponse: (f) => f.demander("modele.lire") });
    const m = monter(e, x);
    const issues = Array.from({ length: 8 }, () => m.hote.appeler("evenement", "modele.change"));
    await x.jouer(400_000, () => m.compteur.bloque());
    await x.jouer(x.h.t + 100);
    expect(await Promise.all(issues)).toEqual(issues.map(() => ({ genre: "arrete" })));
    expect(e.etat.appels).toEqual(["modele.change"]);
    await arretDefinitif(m, e, x);
  });

  it("gestes d'outil enchaînés et minuteries enchaînées : même compteur", async () => {
    for (const nom of ["outil.essai.deplacement", "minuterie"]) {
      const x = horloge();
      let appel = 0, reste = 0;
      const e = extension({ surAppel: (f, a) => { appel = a.id; reste = 100; f.demander("modele.lire"); }, surReponse: (f) => {
        if (reste-- > 0) return f.demander(reste === 0 && nom === "minuterie" ? "minuterie.armer" : "modele.lire", reste === 0 ? { delaiMs: 0 } : null);
        f.finir(appel);
      } });
      const m = monter(e, x);
      const bouger = (): unknown => m.hote.appeler("demande", nom).then((i) => i.genre === "fini" && nom !== "minuterie" && bouger());
      bouger();
      await x.jouer(400_000, () => m.compteur.bloque());
      await arretDefinitif(m, e, x);
      vi.unstubAllGlobals();
    }
  });

  it("une extension ne lance aucune commande, action ou geste elle-même : la demande est refusée, aucun appel ne part", async () => {
    const x = horloge();
    const recues: unknown[] = [];
    let appel = 0;
    const noms = ["commande.essai", "outil.essai.clic", "panneau.releve.etat"];
    const e = extension({ surAppel: (f, a) => { appel = a.id; for (const n of noms) f.demander(n); }, surReponse: (f, r) => { if (recues.push((r as { erreur?: unknown }).erreur) === noms.length) f.finir(appel); } });
    void monter(e, x).hote.appeler("demande", "commande.essai");
    await x.jouer(30_000);
    expect(recues).toEqual(noms.map((detail) => ({ nom: "demande_inconnue", detail })));
    expect(e.etat.appels).toEqual(["commande.essai"]);
  });

  it("une extension mesurée n'est jamais arrêtée : 200 ms de demandes par seconde pendant cinq minutes", async () => {
    const x = horloge();
    let appel = 0, reste = 0;
    const e = extension({ surAppel: (f, a) => { appel = a.id; reste = 10; f.demander("modele.lire"); }, surReponse: (f) => {
      if (reste-- > 0) return f.demander(reste === 0 ? "minuterie.armer" : "modele.lire", reste === 0 ? { delaiMs: 1000 } : null);
      f.finir(appel);
    } });
    const surEcheance = vi.fn();
    const m = monter(e, x, { surEcheance });
    void m.hote.appeler("evenement", "selection.change");
    await x.jouer(300_000);
    expect(m.surBlocage).not.toHaveBeenCalled();
    expect(surEcheance.mock.calls.length).toBeGreaterThan(200);
  });

  // ——— Toute porte est reliée au compteur : ce que chacune fait faire à la page est compté, à la milliseconde près.
  /** Ce que chaque demande du protocole reçoit ici ; une demande nouvelle sans ligne fait échouer l'essai. */
  const DONNEES: Record<string, unknown> = {
    "message.afficher": { texte: "a", genre: "info" },
    "saisie.demander": { titre: "T", champs: [{ id: "a", libelle: "A", genre: "case" }] },
    "fichiers.ouvrir": { titre: "T", extensions: [".txt"] },
    "fichiers.enregistrer": { nom: "a.txt", texte: "abc" },
    "panneau.envoyer": { panneau: PANNEAU, donnees: 1 },
    "panneau.ouvrir": { panneau: PANNEAU },
    "minuterie.armer": { delaiMs: 5 },
    "geometrie.union": polygone,
    "schemas.executer": { id: "poteaux" },
    "modele.modifier": { fonction: "ligne", arguments: [[0, 0, 0], [1, 0, 0]] },
    "journal.afficher": { ligne: "x" },
  };
  it.each(Object.keys(DEMANDES_EXTENSION))("porte « %s » : tout le travail est compté", async (nom) => {
    const x = horloge();
    const cout = <T,>(v: T): T => (x.travailler(7), v);
    // Chaque réponse de la personne ou d'un module arrive plus tard ; chaque appel à la Planche coûte 7 ms, ainsi que la lecture d'un message.
    const plusTard = <T,>(v: T) => new Promise<T>((r) => void setTimeout(() => r(v), 50));
    const fichier = { nom: "a.txt", get texte() { return cout("abc"); } };
    // Exhaustif : une option nouvelle de l'hôte (donc une porte nouvelle) doit être ajoutée ici, sinon les types échouent.
    const options: Required<Omit<OptionsHoteExtension, "creer" | "compteur" | "delaiCommandeMs" | "delaiEvenementMs" | "libelleEcheance" | "surBlocage">> = {
      acces: new Proxy({ ...plancheAvecSchema().acces, booleens: planche(x.travailler).booleens! }, { get: (cible, cle) => { const v = Reflect.get(cible, cle) as unknown; return typeof v === "function" ? (...a: unknown[]) => cout((v as (...x: unknown[]) => unknown)(...a)) : v; } }),
      chargerGeometrie: () => plusTard(null),
      surJournal: () => cout(undefined),
      surEcheance: () => cout(undefined),
      surAvis: () => cout(undefined),
      saisir: () => cout({ reponse: plusTard({ a: true }), fermer: () => undefined }),
      fichiers: { ouvrir: () => cout({ reponse: plusTard(fichier), fermer: () => undefined }), enregistrer: () => cout({ reponse: plusTard(true), fermer: () => undefined }) },
      panneau: { envoyer: () => cout(true), ouvrir: () => cout(true) },
      lancerScript: (d) => {
        const r = executerScript(d.code, d.modele, d.lectureSchema ? { lectureSchema: d.lectureSchema } : {});
        return cout({ issue: plusTard<IssueScript>({ genre: "fini", modele: r.erreur ? null : r.modele, journal: r.journal, crees: r.crees, erreur: r.erreur }), arreter: () => undefined });
      },
    };
    let appel = 0, servie = false;
    const e = extension({ surAppel: (f, a) => { appel = a.id; if (a.nom === "essai") f.demander(nom, DONNEES[nom] ?? null); else f.finir(a.id); }, surReponse: (f, r) => { servie = (r as { ok?: boolean }).ok === true; f.finir(appel); }, lire: () => x.travailler(7), envoi: () => x.travailler(3) });
    // Sans la sonde qui mesure la suite d'un travail : chaque porte doit compter par elle-même.
    const compteur = creerCompteurOccupation({ temps: { maintenant: x.temps.maintenant, apresTaches: () => undefined } });
    const issue = creerHoteExtension(paquet, { creer: () => cout(e.creer()), compteur, ...options }).appeler("demande", "essai");
    await x.jouer(1000);
    expect((await issue).genre).toBe("fini");
    // Les demandes données ci-dessus sont servies jusqu'au bout, leur suite différée comprise.
    if (nom in DONNEES) expect(servie).toBe(true);
    expect(x.h.travail).toBeGreaterThanOrEqual(28);
    expect(compteur.total()).toBe(x.h.travail);
  });

  it("porte de la panne : ce qui se fait quand l'espace isolé tombe est compté", async () => {
    const x = horloge();
    let w: WorkerExtension | null = null;
    const e = extension({ surAppel: (f) => { f.demander("saisie.demander", DONNEES["saisie.demander"]); setTimeout(() => w!.onerror?.(new Event("error")), 20); } });
    const compteur = creerCompteurOccupation({ temps: { maintenant: x.temps.maintenant, apresTaches: () => undefined } });
    const hote = creerHoteExtension(paquet, { creer: () => (w = e.creer()), compteur, saisir: () => ({ reponse: new Promise(() => undefined), fermer: () => x.travailler(40) }) });
    const issue = hote.appeler("demande", "essai");
    await x.jouer(1000);
    expect(await issue).toEqual({ genre: "panne" });
    expect([x.h.travail, compteur.total()]).toEqual([40, 40]);
  });

  it("les portes de la Planche elle-même : page du panneau et compteur prêté à chaque hôte", () => {
    const lire = (f: string) => readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8");
    const installees = lire("./extensions-installees.tsx"), hote = lire("./hote-extensions.ts"), page = lire("./Planche.tsx");
    // Une seule écoute de messages, et elle passe par la porte ; la réponse aussi.
    expect(installees.match(/addEventListener\("message"/g)).toHaveLength(1);
    expect(installees).toContain("porte(() => traiter(e.data))");
    expect(installees.match(/e\.data/g)).toHaveLength(1);
    // Un message du Worker n'est lu que dans la porte.
    expect(hote.match(/onmessage = \(e\)/g)).toHaveLength(1);
    expect(hote).toContain("w.onmessage = (e) => porte(() => recevoir(e.data));");
    // Un seul endroit crée un hôte, avec le compteur gardé par la Planche ; un seul relance, au bouton.
    expect(page.match(/creerHoteExtension\(/g)).toHaveLength(1);
    expect(page).toContain("compteur: compteurExtension(id),");
    expect(page.match(/\.relancer\(\)/g)).toHaveLength(1);
  });
});

describe("hôte d'une extension — lot 2 : modèle, opération, sélection", () => {
  it("opération explicite : la boîte est posée en un seul pas d'annulation, groupée et sélectionnée", async () => {
    const p = plancheFausse();
    const h = creerHoteExtension(ESSAI_MODELE, { creer: faux().creer, acces: p.acces });
    const r = await h.appeler("demande", "commande.poser-boite");
    expect(r).toMatchObject({ genre: "fini", resultat: { crees: 1 } });
    expect(p.etat.pas).toEqual(["Poser une boîte"]);
    const objets = Object.keys(p.etat.modele.racine.occurrences);
    expect(objets).toHaveLength(1);
    expect(p.etat.selection).toEqual(objets);
    expect(await h.appeler("demande", "commande.compter")).toEqual({ genre: "fini", resultat: { faces: 0, aretes: 0, objets: 1, selection: 1 } });
  });

  it("modification sans opération : une opération automatique au nom de la commande, validée à la fin", async () => {
    const p = plancheFausse();
    const h = creerHoteExtension(ESSAI_MODELE, { creer: faux().creer, acces: p.acces });
    expect(await h.appeler("demande", "commande.sans-operation")).toEqual({ genre: "fini", resultat: "fait" });
    expect(p.etat.pas).toEqual(["commande.sans-operation"]);
    expect(Object.keys(p.etat.modele.racine.faces)).toHaveLength(1);
  });

  it("seconde opération : l'extension reçoit l'erreur par son nom ; commande en échec ou arrêtée au délai : rien n'est appliqué", async () => {
    vi.useFakeTimers();
    try {
      const p = plancheFausse();
      const h = creerHoteExtension(ESSAI_MODELE, { creer: faux({ muet: ["commande.trainer"], journal: [] }).creer, acces: p.acces, delaiCommandeMs: 40 });
      const appeler = async (nom: string) => {
        const resultat = h.appeler("demande", nom);
        await vi.runAllTimersAsync();
        return resultat;
      };

      expect(await appeler("commande.deux-operations")).toEqual({ genre: "fini", resultat: "operation_deja_ouverte" });
      expect(await appeler("commande.echouer")).toMatchObject({ genre: "erreur", nom: "echec_extension" });
      expect(await appeler("commande.trainer")).toEqual({ genre: "delai" });
      expect(p.etat.pas).toEqual([]);
      expect(Object.keys(p.etat.modele.racine.aretes)).toHaveLength(0);
      // L'extension repart à neuf et sert de nouveau.
      expect(await appeler("commande.sans-operation")).toEqual({ genre: "fini", resultat: "fait" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("dessin changé pendant une commande sans opération : la commande rend « operation_refusee », rien n'est appliqué", async () => {
    const p = plancheFausse();
    const f = faux();
    // L'utilisateur dessine juste après que l'extension a ouvert son opération (première lecture du modèle par l'hôte).
    const autre = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    let lectures = 0;
    const acces: AccesPlanche = {
      ...p.acces,
      modele: () => {
        const m = p.etat.modele;
        if (++lectures === 1) queueMicrotask(() => void (p.etat.modele = autre));
        return m;
      },
    };
    const h = creerHoteExtension(ESSAI_MODELE, { creer: f.creer, acces });
    const enCours = h.appeler("demande", "commande.sans-operation");
    expect(await enCours).toMatchObject({ genre: "erreur", nom: "operation_refusee" });
    expect(p.etat.modele).toBe(autre);
    expect(p.etat.pas).toEqual([]);
  });

  it("sans accès à la Planche, ou sans la permission : la demande est refusée par son nom", async () => {
    const sansAcces = creerHoteExtension(ESSAI_MODELE, { creer: faux().creer });
    expect(await sansAcces.appeler("demande", "commande.compter")).toMatchObject({ genre: "erreur", nom: "echec_extension", detail: expect.stringContaining("demande_inconnue") as unknown });
    const p = plancheFausse();
    const sansPermission = creerHoteExtension({ ...ESSAI_MODELE, fiche: { ...ESSAI_MODELE.fiche, permissions: ["modele.lire"] } }, { creer: faux().creer, acces: p.acces });
    expect(await sansPermission.appeler("demande", "commande.sans-operation")).toMatchObject({ genre: "erreur", nom: "echec_extension", detail: expect.stringContaining("permission_refusee") as unknown });
    expect(p.etat.pas).toEqual([]);
  });
});


describe("hôte d'une extension — protocole 1.4 : moteur des opérations planes chargé à la demande", () => {
  it("geometrie.union attend le chargement du moteur (hors délai de l'appel), une seule fois, puis répond", async () => {
    const p = plancheFausse();
    let moteur: AdaptateurBooleens | null = null;
    let chargements = 0;
    const plans: AdaptateurPlans = { coupe: () => [], projection: () => [], union: (ps) => [...ps] };
    const chargerGeometrie = async () => {
      chargements++;
      await pause(120);
      moteur = { union: (a) => a, difference: (a) => a, intersection: (a) => a, plans };
    };
    const code = 'planche.sur("commande.union", async () => (await planche.geometrie.union([{ exterieur: [[0, 0], [2, 0], [2, 3], [0, 3]] }])).aire);';
    const h = creerHoteExtension(avecCode(code, ["modele.lire"]), { creer: faux().creer, delaiCommandeMs: 80, acces: { ...p.acces, booleens: () => moteur }, chargerGeometrie: () => (moteur ? Promise.resolve() : chargerGeometrie()) });
    expect(await h.appeler("demande", "commande.union")).toEqual({ genre: "fini", resultat: 6 });
    expect(await h.appeler("demande", "commande.union")).toEqual({ genre: "fini", resultat: 6 });
    expect(chargements).toBe(1);
  });
});

describe("hôte d'une extension — lot 3 : commandes, avis, saisie", () => {
  it("une commande reçoit la langue, dessine dans une opération et pose un avis ; le libellé nomme l'opération automatique", async () => {
    const p = plancheFausse();
    const avis: AvisExtension[] = [];
    const h = creerHoteExtension(ESSAI_COMMANDES, { creer: faux().creer, acces: p.acces, surAvis: (a) => avis.push(a) });
    expect((await h.appeler("demande", "commande.poser-boite", { langue: "en" })).genre).toBe("fini");
    expect(p.etat.pas).toEqual(["Poser une boîte"]);
    expect(avis).toEqual([{ texte: "Box placed.", genre: "info" }]);
    expect(await h.appeler("demande", "commande.compter", { langue: "fr" })).toMatchObject({ genre: "fini", resultat: { objets: 1 } });
    expect(avis[1]!.texte).toMatch(/1 objet\(s\)\.$/);
    // Opération automatique : nommée par le libellé donné à l'appel, pas par le nom technique de la demande.
    const q = plancheFausse();
    const g = creerHoteExtension(avecCode('planche.sur("commande.trait", async () => { await planche.modele.ligne([0, 0, 0], [1, 0, 0]); });'), { creer: faux().creer, acces: q.acces });
    expect((await g.appeler("demande", "commande.trait", null, "Essai : Tracer")).genre).toBe("fini");
    expect(q.etat.pas).toEqual(["Essai : Tracer"]);
  });

  it("saisie : l'extension reçoit les valeurs, ou « rien » si la fenêtre est annulée", async () => {
    const p = plancheFausse();
    const s = saisieFausse();
    const avis: AvisExtension[] = [];
    const h = creerHoteExtension(ESSAI_COMMANDES, { creer: faux().creer, acces: p.acces, surAvis: (a) => avis.push(a), saisir: s.saisir });
    const appel = h.appeler("demande", "commande.boite-sur-mesure", { langue: "fr" });
    const fenetre = await s.attendre();
    expect(fenetre.demande.titre).toBe("Dimensions de la boîte");
    expect(fenetre.demande.champs.map((c) => `${c.id}:${c.genre}`)).toEqual(["nom:texte", "largeur:nombre", "profondeur:nombre", "hauteur:nombre", "forme:choix", "grouper:case"]);
    fenetre.repondre({ nom: "Socle", largeur: 2.5, profondeur: 1, hauteur: 0.5, forme: "pleine", grouper: true });
    expect(await appel).toMatchObject({ genre: "fini", resultat: { nom: "Socle", largeur: 2.5 } });
    expect(p.etat.pas).toHaveLength(1);
    expect(p.etat.selection).toHaveLength(1);
    expect(avis.at(-1)).toEqual({ texte: "Boîte dessinée : 2.5 × 1 × 0.5 m", genre: "info" });

    const annulee = h.appeler("demande", "commande.boite-sur-mesure", { langue: "fr" });
    (await s.attendre()).repondre(null);
    expect(await annulee).toEqual({ genre: "fini", resultat: null });
    expect(p.etat.pas).toHaveLength(1);
    expect(avis.at(-1)).toEqual({ texte: "Saisie annulée : rien n'a été dessiné.", genre: "alerte" });
  });

  it("le délai de la commande ne court pas pendant la saisie ; il reprend ensuite, avec ce qu'il restait", async () => {
    const s = saisieFausse();
    const code = 'planche.sur("commande.demander", async () => { const v = await planche.saisie.demander("T", [{ id: "a", libelle: "A", genre: "case" }]); return v; });\nplanche.sur("commande.puis-trainer", async () => { await planche.saisie.demander("T", [{ id: "a", libelle: "A", genre: "case" }]); await new Promise(() => {}); });';
    const h = creerHoteExtension(avecCode(code), { creer: faux().creer, delaiCommandeMs: 60, saisir: s.saisir });
    const appel = h.appeler("demande", "commande.demander");
    const fenetre = await s.attendre();
    await pause(150);
    expect(h.enMarche()).toBe(true);
    fenetre.repondre({ a: true });
    expect(await appel).toEqual({ genre: "fini", resultat: { a: true } });
    // Après la réponse, l'extension qui ne rend plus la main est arrêtée au délai, comme toute commande.
    const lente = h.appeler("demande", "commande.puis-trainer");
    (await s.attendre()).repondre({ a: false });
    expect(await lente).toEqual({ genre: "delai" });
    expect(h.enMarche()).toBe(false);
  });

  it("l'arrêt pendant une saisie referme la fenêtre ; une réponse tardive n'atteint plus personne", async () => {
    const s = saisieFausse();
    const h = creerHoteExtension(ESSAI_COMMANDES, { creer: faux().creer, acces: plancheFausse().acces, surAvis: () => {}, saisir: s.saisir });
    const appel = h.appeler("demande", "commande.boite-sur-mesure", { langue: "fr" });
    const fenetre = await s.attendre();
    h.arreter();
    expect(await appel).toEqual({ genre: "arrete" });
    expect(fenetre.fermee).toBe(true);
    fenetre.repondre({ nom: "x", largeur: 1, profondeur: 1, hauteur: 1, forme: "pleine", grouper: false });
    await pause(10);
    expect(h.enMarche()).toBe(false);
  });

  it("refus nommés : sans la permission « messages », forme invalide, seconde fenêtre, saisie dans un événement, avis bornés", async () => {
    const s = saisieFausse();
    const avis: AvisExtension[] = [];
    const nom = 'async (f) => { try { await f(); return "aucune erreur"; } catch (e) { return e.name + " : " + e.message; } }';
    const code = `const essayer = ${nom};
planche.sur("commande.avis-vide", () => essayer(() => planche.message.afficher("")));
planche.sur("commande.saisie-vide", () => essayer(() => planche.saisie.demander("T", [])));
planche.sur("commande.deux", () => essayer(async () => { planche.saisie.demander("T", [{ id: "a", libelle: "A", genre: "case" }]); await planche.saisie.demander("U", [{ id: "b", libelle: "B", genre: "case" }]); }));
planche.sur("modele.change", () => essayer(() => planche.saisie.demander("T", [{ id: "a", libelle: "A", genre: "case" }])).then((r) => planche.afficher(r)));
planche.sur("commande.bavarde", async () => { for (let i = 0; i < 9; i++) await planche.message.afficher("avis " + i); return "fait"; });`;
    const journal: string[] = [];
    const h = creerHoteExtension(avecCode(code), { creer: faux().creer, surAvis: (a) => avis.push(a), saisir: s.saisir, surJournal: (l) => journal.push(l) });
    expect(await h.appeler("demande", "commande.avis-vide")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : avis/) });
    expect(await h.appeler("demande", "commande.saisie-vide")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : saisie : de 1 à 12 champs/) });
    const deux = h.appeler("demande", "commande.deux");
    expect(await deux).toMatchObject({ genre: "fini", resultat: "argument_invalide : saisie : une fenêtre est déjà ouverte" });
    // La fin de la commande referme la fenêtre restée ouverte.
    expect(s.ouvertes).toHaveLength(1);
    expect(s.ouvertes[0]!.fermee).toBe(true);
    expect((await h.appeler("evenement", "modele.change")).genre).toBe("fini");
    expect(journal).toEqual(["argument_invalide : saisie : pendant une commande seulement"]);
    expect(await h.appeler("demande", "commande.bavarde")).toEqual({ genre: "fini", resultat: "fait" });
    expect(avis.map((a) => a.texte)).toEqual(["avis 0", "avis 1", "avis 2", "avis 3", "avis 4"]);

    const sans = creerHoteExtension(avecCode(code, ["modele.lire"]), { creer: faux().creer, surAvis: (a) => avis.push(a), saisir: s.saisir });
    expect(await sans.appeler("demande", "commande.avis-vide")).toMatchObject({ genre: "fini", resultat: "permission_refusee : messages" });
    // Planche sans affichage branché (aucun `surAvis`) : la demande n'existe pas pour l'extension.
    const nue = creerHoteExtension(avecCode(code), { creer: faux().creer });
    expect(await nue.appeler("demande", "commande.avis-vide")).toMatchObject({ genre: "fini", resultat: "demande_inconnue : message.afficher" });
  });
});

describe("événements et minuteries (lot 7)", () => {
  /** Planche de remplacement qui retient le contexte de chaque application (discrète ou non, marque). */
  function plancheSuivie() {
    const etat = { modele: modeleVide() as Modele, applications: [] as { nom: string; discrete: boolean; marque: unknown }[] };
    const acces: AccesPlanche = {
      modele: () => etat.modele,
      selection: () => [],
      dans: () => undefined,
      appliquer: (travail, nom, _crees, contexte) => {
        etat.modele = travail;
        etat.applications.push({ nom, discrete: contexte?.discrete === true, marque: contexte?.marque });
        return true;
      },
      selectionner: () => {},
    };
    return { etat, acces };
  }
  const PERMISSIONS = ["modele.lire", "modele.modifier", "evenements"] as const;
  const attendreQue = async (f: () => boolean) => {
    for (let i = 0; i < 300 && !f(); i++) await pause(2);
  };

  it("une réaction à un événement modifie le dessin dans une opération discrète, avec la marque de l'appel", async () => {
    const p = plancheSuivie();
    const code = 'planche.sur("modele.change", async () => { await planche.modele.ligne([0, 0, 0], [1, 0, 0]); });\nplanche.sur("commande.tracer", async () => { await planche.modele.ligne([0, 0, 0], [0, 1, 0]); });';
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, acces: p.acces });
    expect((await h.appeler("demande", "commande.tracer", null, "Tracer")).genre).toBe("fini");
    expect((await h.appeler("evenement", "modele.change", null, "Réaction", { rebond: 2 })).genre).toBe("fini");
    expect(p.etat.applications).toEqual([
      { nom: "Tracer", discrete: false, marque: undefined },
      { nom: "Réaction", discrete: true, marque: { rebond: 2 } },
    ]);
  });

  it("une minuterie appelle sa fonction une fois, après la commande ; elle garde la marque et fait son propre pas", async () => {
    const p = plancheSuivie();
    const journal: string[] = [];
    const echeances: string[] = [];
    const code = 'planche.sur("commande.differer", async () => { const id = await planche.minuterie.dans(20, async () => { planche.afficher("échéance"); await planche.modele.ligne([0, 0, 0], [1, 1, 0]); }); planche.afficher("armée " + id); return id; });';
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, acces: p.acces, surJournal: (l) => journal.push(l), surEcheance: (i) => echeances.push(i.genre), libelleEcheance: "Action différée" });
    expect(await h.appeler("demande", "commande.differer", null, "Différer", { rebond: 1 })).toEqual({ genre: "fini", resultat: 1 });
    expect(journal).toEqual(["armée 1"]);
    await attendreQue(() => echeances.length > 0);
    expect(echeances).toEqual(["fini"]);
    expect(journal).toEqual(["armée 1", "échéance"]);
    expect(p.etat.applications).toEqual([{ nom: "Action différée", discrete: false, marque: { rebond: 1 } }]);
    await pause(40);
    expect(echeances).toHaveLength(1);
  });

  it("une minuterie annulée ou perdue à l'arrêt ne sonne pas", async () => {
    const echeances: string[] = [];
    const journal: string[] = [];
    const code = 'planche.sur("commande.armer-puis-annuler", async () => { const id = await planche.minuterie.dans(15, () => planche.afficher("ne doit pas sonner")); await planche.minuterie.annuler(id); return id; });\nplanche.sur("commande.armer", () => planche.minuterie.dans(15, () => planche.afficher("ne doit pas sonner")));';
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, surJournal: (l) => journal.push(l), surEcheance: (i) => echeances.push(i.genre) });
    expect((await h.appeler("demande", "commande.armer-puis-annuler")).genre).toBe("fini");
    expect((await h.appeler("demande", "commande.armer")).genre).toBe("fini");
    h.arreter();
    await pause(60);
    expect(echeances).toEqual([]);
    expect(journal).toEqual([]);
    expect(h.enMarche()).toBe(false);
  });

  it("refus nommés : sans la permission « evenements », délai hors bornes, onze minuteries", async () => {
    const nom = 'async (f) => { try { await f(); return "aucune erreur"; } catch (e) { return e.name + " : " + e.message; } }';
    const code = `const essayer = ${nom};
planche.sur("commande.armer", () => essayer(() => planche.minuterie.dans(10000, () => {})));
planche.sur("commande.trop-long", () => essayer(() => planche.minuterie.dans(600001, () => {})));
planche.sur("commande.negatif", () => essayer(() => planche.minuterie.dans(-1, () => {})));
planche.sur("commande.onze", () => essayer(async () => { for (let i = 0; i < 11; i++) await planche.minuterie.dans(10000, () => {}); }));`;
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer });
    expect(await h.appeler("demande", "commande.trop-long")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : delaiMs/) });
    expect(await h.appeler("demande", "commande.negatif")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : delaiMs/) });
    expect(await h.appeler("demande", "commande.onze")).toMatchObject({ genre: "fini", resultat: "argument_invalide : 10 minuteries au plus à la fois" });
    h.arreter();
    const sans = creerHoteExtension(avecCode(code, ["modele.lire"]), { creer: faux().creer });
    expect(await sans.appeler("demande", "commande.armer")).toMatchObject({ genre: "fini", resultat: "permission_refusee : evenements" });
    sans.arreter();
  });

  it("l'extension d'essai du lot 7 est admise ; elle compte les changements et lit les unités", async () => {
    const lu7 = validerPaquetExtension(JSON.parse(readFileSync(fileURLToPath(new URL("../../../../e2e/donnees/essai-evenements.fadi-addon.json", import.meta.url)), "utf8")));
    if (!lu7.ok) throw new Error(`extension d'essai du lot 7 refusée : ${lu7.detail}`);
    expect(lu7.paquet.fiche.abonnements).toEqual(["projet.ouvert", "projet.enregistre", "modele.change", "selection.change"]);
    const p = plancheSuivie();
    const avis: AvisExtension[] = [];
    const h = creerHoteExtension(lu7.paquet, { creer: faux().creer, acces: { ...p.acces, separateur: () => "." }, surAvis: (a) => avis.push(a) });
    expect((await h.appeler("evenement", "modele.change", { ajoutes: [], modifies: [], supprimes: [], origine: "utilisateur", tronque: false }, "Réaction")).genre).toBe("fini");
    expect(p.etat.applications).toEqual([{ nom: "Réaction", discrete: true, marque: undefined }]);
    expect(await h.appeler("demande", "commande.etat")).toMatchObject({ genre: "fini", resultat: { changements: 1, origines: ["utilisateur"] } });
    expect(await h.appeler("demande", "commande.mesurer")).toMatchObject({ genre: "fini", resultat: { unites: { longueur: "m", separateur: "." }, matieres: 0, balises: 0 } });
    expect(avis.at(-1)?.texte).toBe("1.50 m · 2.25 m² · 0 matière(s) · 0 balise(s)");
    h.arreter();
  });

  it("une échéance qui ne rend pas la main est arrêtée au délai d'un événement", async () => {
    const echeances: string[] = [];
    const code = 'planche.sur("commande.armer", () => planche.minuterie.dans(5, () => new Promise(() => {})));';
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, delaiEvenementMs: 40, surEcheance: (i) => echeances.push(i.genre) });
    expect((await h.appeler("demande", "commande.armer")).genre).toBe("fini");
    await attendreQue(() => echeances.length > 0);
    expect(echeances).toEqual(["delai"]);
    expect(h.enMarche()).toBe(false);
  });
});

describe("fichiers (lot 7)", () => {
  /** Fenêtres de remplacement : retiennent les demandes, la recette répond ou laisse l'hôte fermer. */
  function fichiersFaux() {
    const ouvertes: { sorte: "ouvrir" | "enregistrer"; demande: unknown; repondre: (v: unknown) => void; fermee: boolean }[] = [];
    const fenetre = (sorte: "ouvrir" | "enregistrer") => (demande: unknown) => {
      let repondre: (v: unknown) => void = () => {};
      const reponse = new Promise<unknown>((r) => (repondre = r));
      const x = { sorte, demande, repondre, fermee: false };
      ouvertes.push(x);
      return { reponse: reponse as Promise<never>, fermer: () => void (x.fermee = true) };
    };
    const attendre = async () => {
      const avant = ouvertes.length;
      for (let i = 0; i < 200 && ouvertes.length === avant; i++) await pause(2);
      return ouvertes[ouvertes.length - 1]!;
    };
    return { ouvertes, attendre, fichiers: { ouvrir: fenetre("ouvrir"), enregistrer: fenetre("enregistrer") } };
  }
  const nom = 'async (f) => { try { return await f(); } catch (e) { return e.name + " : " + e.message; } }';
  const code = `const essayer = ${nom};
planche.sur("commande.ouvrir", () => essayer(() => planche.fichiers.ouvrir([".csv"])));
planche.sur("commande.enregistrer", () => essayer(() => planche.fichiers.enregistrer("liste.csv", "a;b")));
planche.sur("commande.chemin", () => essayer(() => planche.fichiers.enregistrer("../liste.csv", "a;b")));
planche.sur("commande.page", () => essayer(() => planche.fichiers.ouvrir([".html"])));
planche.sur("modele.change", () => essayer(() => planche.fichiers.ouvrir()).then((r) => planche.afficher(r)));`;
  const PERMISSIONS = ["modele.lire", "fichiers"] as const;

  it("ouvrir : l'extension reçoit le seul fichier choisi, relu ; le délai ne court pas pendant le choix", async () => {
    const f = fichiersFaux();
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, delaiCommandeMs: 60, fichiers: f.fichiers });
    const appel = h.appeler("demande", "commande.ouvrir");
    const fenetre = await f.attendre();
    expect(fenetre).toMatchObject({ sorte: "ouvrir", demande: { types: [".csv"] } });
    await pause(150);
    expect(h.enMarche()).toBe(true);
    fenetre.repondre({ nom: "/home/moi/liste.csv", texte: "a;b\n1;2" });
    expect(await appel).toEqual({ genre: "fini", resultat: { nom: "liste.csv", texte: "a;b\n1;2" } });

    const renonce = h.appeler("demande", "commande.ouvrir");
    (await f.attendre()).repondre(null);
    expect(await renonce).toEqual({ genre: "fini", resultat: null });

    const autreType = h.appeler("demande", "commande.ouvrir");
    (await f.attendre()).repondre({ nom: "notes.txt", texte: "x" });
    expect(await autreType).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : fichier d'un autre type/) });
    h.arreter();
  });

  it("enregistrer : vrai si l'utilisateur accepte, faux s'il renonce ; l'arrêt referme la fenêtre", async () => {
    const f = fichiersFaux();
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, fichiers: f.fichiers });
    const accepte = h.appeler("demande", "commande.enregistrer");
    const fenetre = await f.attendre();
    expect(fenetre).toMatchObject({ sorte: "enregistrer", demande: { nom: "liste.csv", texte: "a;b" } });
    fenetre.repondre(true);
    expect(await accepte).toEqual({ genre: "fini", resultat: true });
    const refuse = h.appeler("demande", "commande.enregistrer");
    (await f.attendre()).repondre(false);
    expect(await refuse).toEqual({ genre: "fini", resultat: false });
    const arrete = h.appeler("demande", "commande.enregistrer");
    const derniere = await f.attendre();
    h.arreter();
    expect(await arrete).toEqual({ genre: "arrete" });
    expect(derniere.fermee).toBe(true);
  });

  it("refus nommés : sans la permission, chemin, type étranger, hors d'une commande, Planche sans fenêtre", async () => {
    const f = fichiersFaux();
    const journal: string[] = [];
    const h = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer, fichiers: f.fichiers, surJournal: (l) => journal.push(l) });
    expect(await h.appeler("demande", "commande.chemin")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : nom : nom de fichier simple/) });
    expect(await h.appeler("demande", "commande.page")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : types/) });
    expect((await h.appeler("evenement", "modele.change")).genre).toBe("fini");
    expect(journal).toEqual(["argument_invalide : fichiers : pendant une commande seulement"]);
    expect(f.ouvertes).toHaveLength(0);
    h.arreter();
    const sans = creerHoteExtension(avecCode(code, ["modele.lire"]), { creer: faux().creer, fichiers: f.fichiers });
    expect(await sans.appeler("demande", "commande.ouvrir")).toMatchObject({ genre: "fini", resultat: "permission_refusee : fichiers" });
    sans.arreter();
    const nue = creerHoteExtension(avecCode(code, [...PERMISSIONS]), { creer: faux().creer });
    expect(await nue.appeler("demande", "commande.ouvrir")).toMatchObject({ genre: "fini", resultat: "demande_inconnue : fichiers.ouvrir" });
    nue.arreter();
  });
});

describe("fichiers archivés en base (protocole 1.2)", () => {
  const essayer = 'async (f) => { try { return await f(); } catch (e) { return e.name + " : " + e.message; } }';
  const code = `const essayer = ${essayer};
planche.sur("commande.regles", () => essayer(() => planche.fichiers.ouvrir([".json"], { archiver: true })));
planche.sur("commande.flux", () => essayer(() => planche.fichiers.ouvrir([".json"], { archiver: true, flux: true })));`;
  const ARCHIVE = { id: "sbxfic_1", empreinte: "b".repeat(64), ajouteLe: "2026-11-27T12:00:00.000Z" };
  const choisir = (v: unknown) => ({ ouvrir: (demande: unknown) => ({ reponse: Promise.resolve(v) as Promise<never>, fermer: () => void demande }), enregistrer: () => ({ reponse: Promise.resolve(false) as Promise<never>, fermer: () => {} }) });

  it("le fichier choisi est archivé avant d'être rendu : l'extension reçoit son archive", async () => {
    const recus: unknown[] = [];
    // La fenêtre rend aussi les octets d'origine (marque d'ordre comprise) : l'archive les reçoit tels quels, l'extension jamais.
    const octets = new Uint8Array([0xef, 0xbb, 0xbf, 0x7b, 0x7d]);
    const fichiers = { ...choisir({ nom: "regles.json", texte: "{}", octets }), archiver: async (f: unknown, o?: Uint8Array) => (recus.push(f, o), { ok: true as const, archive: ARCHIVE }) };
    const h = creerHoteExtension(avecCode(code, ["fichiers"]), { creer: faux().creer, fichiers });
    expect(await h.appeler("demande", "commande.regles")).toEqual({ genre: "fini", resultat: { nom: "regles.json", texte: "{}", archive: ARCHIVE } });
    expect(recus).toEqual([{ nom: "regles.json", texte: "{}" }, octets]);
    h.arreter();
  });

  it("archivage refusé ou impossible : le fichier arrive sans archive, avec le motif ; jamais en flux", async () => {
    const refus = creerHoteExtension(avecCode(code, ["fichiers"]), { creer: faux().creer, fichiers: { ...choisir({ nom: "regles.json", texte: "{}" }), archiver: async () => ({ ok: false as const, motif: "connexion" as const }) } });
    expect(await refus.appeler("demande", "commande.regles")).toEqual({ genre: "fini", resultat: { nom: "regles.json", texte: "{}", archive: null, archiveRefus: "connexion" } });
    refus.arreter();
    const panne = creerHoteExtension(avecCode(code, ["fichiers"]), { creer: faux().creer, fichiers: { ...choisir({ nom: "regles.json", texte: "{}" }), archiver: () => Promise.reject(new Error("x")) } });
    expect(await panne.appeler("demande", "commande.regles")).toMatchObject({ genre: "fini", resultat: { archive: null, archiveRefus: "impossible" } });
    expect(await panne.appeler("demande", "commande.flux")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : archiver : pas en flux/) });
    panne.arreter();
    const sans = creerHoteExtension(avecCode(code, ["fichiers"]), { creer: faux().creer, fichiers: choisir({ nom: "regles.json", texte: "{}" }) });
    expect(await sans.appeler("demande", "commande.regles")).toMatchObject({ genre: "fini", resultat: { archive: null, archiveRefus: "indisponible" } });
    sans.arreter();
  });
});

describe("fichiers en flux et délai (protocole 1.1)", () => {
  function fenetres() {
    const ouvertes: { sorte: string; demande: unknown; repondre: (v: unknown) => void }[] = [];
    const fenetre = (sorte: string) => (demande: unknown) => {
      let repondre: (v: unknown) => void = () => {};
      const reponse = new Promise<unknown>((r) => (repondre = r));
      ouvertes.push({ sorte, demande, repondre });
      return { reponse: reponse as Promise<never>, fermer: () => {} };
    };
    const attendre = async () => {
      const avant = ouvertes.length;
      for (let i = 0; i < 500 && ouvertes.length === avant; i++) await pause(2);
      return ouvertes[ouvertes.length - 1]!;
    };
    return { ouvertes, attendre, fichiers: { ouvrir: fenetre("ouvrir"), enregistrer: fenetre("enregistrer") } };
  }
  const essayer = 'const essayer = async (f) => { try { return await f(); } catch (e) { return e.name + " : " + e.message; } };';
  const code = `${essayer}
let garde = null;
planche.sur("commande.lire", () => essayer(async () => { const f = await planche.fichiers.ouvrir([".dxf"], { flux: true }); garde = f; const t = await f.texte(); return [f.nom, f.taille, t.length]; }));
planche.sur("commande.relire", () => essayer(() => garde.lire(0, 10)));
planche.sur("commande.ecrire", () => essayer(() => planche.fichiers.enregistrer("plan.dxf", "y".repeat(1300000))));
planche.sur("commande.modele", () => essayer(async () => (await planche.modele.lire()).faces.length));`;

  it("un plan de plus de 1 000 000 caractères est lu en flux ; le jeton ne survit pas à la commande", async () => {
    const f = fenetres();
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "fichiers"]), { creer: faux().creer, fichiers: f.fichiers });
    const appel = h.appeler("demande", "commande.lire");
    const fenetre = await f.attendre();
    expect(fenetre.demande).toEqual({ types: [".dxf"], flux: true });
    fenetre.repondre({ nom: "plan.dxf", texte: "0\nLINE\n".repeat(200_000) });
    expect(await appel).toEqual({ genre: "fini", resultat: ["plan.dxf", 1_400_000, 1_400_000] });
    expect(await h.appeler("demande", "commande.relire")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : jeton/) });
    h.arreter();
  });

  it("un texte long est enregistré par morceaux : la fenêtre reçoit le fichier entier", async () => {
    const f = fenetres();
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "fichiers"]), { creer: faux().creer, fichiers: f.fichiers });
    const appel = h.appeler("demande", "commande.ecrire");
    const fenetre = await f.attendre();
    expect(fenetre.sorte).toBe("enregistrer");
    expect((fenetre.demande as { nom: string; texte: string }).texte).toHaveLength(1_300_000);
    fenetre.repondre(true);
    expect(await appel).toEqual({ genre: "fini", resultat: true });
    h.arreter();
  });

  it("le temps que la Planche passe à servir une demande ne compte pas dans le délai de la commande", async () => {
    const { acces } = plancheFausse();
    const lente: AccesPlanche = {
      ...acces,
      modele: () => {
        const fin = Date.now() + 120;
        while (Date.now() < fin) {
          /* la Planche travaille (un plan de milliers de segments) */
        }
        return acces.modele();
      },
    };
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "fichiers"]), { creer: faux().creer, acces: lente, delaiCommandeMs: 60 });
    expect(await h.appeler("demande", "commande.modele")).toEqual({ genre: "fini", resultat: 0 });
    h.arreter();
  });
});

describe("panneau d'une extension (lot 4)", () => {
  const PANNEAU = { id: "reglages", titre: { fr: "Réglages", en: "Settings" }, page: "reglages.html", icone: "reglages.svg" };
  const avecPanneau = (code: string, permissions: readonly string[] = ["modele.lire", "panneau"]): PaquetExtension => {
    const p = avecCode(code, permissions as PaquetExtension["fiche"]["permissions"]);
    return { ...p, fiche: { ...p.fiche, panneaux: [PANNEAU] }, pages: { ...p.pages, "reglages.html": "<p>Réglages</p>", "reglages.svg": "<svg></svg>" } };
  };
  const nom = 'async (f) => { try { return await f(); } catch (e) { return e.name + " : " + e.message; } }';
  const code = `const essayer = ${nom};
planche.panneau.sur("reglages", "poser", (d) => essayer(async () => ({ envoye: await planche.panneau.envoyer("reglages", { recu: d }) })));
planche.sur("commande.ouvrir", () => essayer(() => planche.panneau.ouvrir("reglages")));
planche.sur("commande.autre", () => essayer(() => planche.panneau.envoyer("autre", 1)));`;

  it("une action de la page est une demande ; l'extension envoie des données à la page et ouvre le panneau", async () => {
    const recus: unknown[] = [];
    const ouverts: string[] = [];
    let ouvert = false;
    const panneau = { envoyer: (id: string, d: unknown) => (ouvert ? (recus.push([id, d]), true) : false), ouvrir: (id: string) => (ouverts.push(id), (ouvert = true)) };
    const h = creerHoteExtension(avecPanneau(code), { creer: faux().creer, panneau });
    expect(await h.appeler("demande", "panneau.reglages.poser", { h: 1 })).toEqual({ genre: "fini", resultat: { envoye: false } });
    expect(await h.appeler("demande", "commande.ouvrir")).toEqual({ genre: "fini", resultat: true });
    expect(ouverts).toEqual(["reglages"]);
    expect(await h.appeler("demande", "panneau.reglages.poser", { h: 2 })).toEqual({ genre: "fini", resultat: { envoye: true } });
    expect(recus).toEqual([["reglages", { recu: { h: 2 } }]]);
    expect(await h.appeler("demande", "panneau.reglages.inconnue")).toMatchObject({ genre: "erreur", nom: "demande_inconnue" });
    h.arreter();
  });

  it("refus nommés : panneau hors de la fiche, sans la permission, Planche sans panneau", async () => {
    const panneau = { envoyer: () => true, ouvrir: () => true };
    const h = creerHoteExtension(avecPanneau(code), { creer: faux().creer, panneau });
    expect(await h.appeler("demande", "commande.autre")).toMatchObject({ genre: "fini", resultat: expect.stringMatching(/^argument_invalide : panneau/) });
    h.arreter();
    const sans = creerHoteExtension(avecPanneau(code, ["modele.lire"]), { creer: faux().creer, panneau });
    expect(await sans.appeler("demande", "commande.ouvrir")).toMatchObject({ genre: "fini", resultat: "permission_refusee : panneau" });
    sans.arreter();
    const nue = creerHoteExtension(avecPanneau(code), { creer: faux().creer });
    expect(await nue.appeler("demande", "commande.ouvrir")).toMatchObject({ genre: "fini", resultat: "demande_inconnue : panneau.ouvrir" });
    nue.arreter();
  });
});

describe("hôte d'une extension — protocole 1.15 : appel d'un schéma enregistré (A14.3, CG-9)", () => {
  /** Worker de script de remplacement : le même code, dans le fil des tests, après `attente` ms ; ou jamais (`muet`). */
  const scripts = (o: { attente?: number; muet?: boolean } = {}) => {
    const lances: DemandeScript[] = [];
    let arretes = 0;
    const lancer = (d: DemandeScript): ExecutionScript => {
      lances.push(d);
      let rendre: (i: IssueScript) => void = () => {};
      const issue = new Promise<IssueScript>((r) => (rendre = r));
      if (!o.muet) setTimeout(() => {
        const r = executerScript(d.code, d.modele, d.lectureSchema ? { lectureSchema: d.lectureSchema } : {});
        rendre({ genre: "fini", modele: r.erreur ? null : r.modele, journal: r.journal, crees: r.crees, erreur: r.erreur });
      }, o.attente ?? 0);
      return { issue, arreter: () => { arretes++; rendre({ genre: "arrete" }); } };
    };
    return { lancer, lances, arretes: () => arretes };
  };
  const essayer = 'async function essayer(f) { try { return await f(); } catch (e) { return e.name + " : " + e.message; } }\n';
  const code = essayer + `
planche.sur("commande.variante", async (d) => {
  const liste = await planche.schemas.lister();
  const r = await planche.schemas.executer("poteaux", { parametres: { hauteur: d && d.hauteur } });
  return { liste, r };
});
planche.sur("commande.refus", (d) => essayer(() => planche.schemas.executer(d.id, d.options)));
let dernier = null;
planche.sur("selection.change", async () => { dernier = await essayer(() => planche.schemas.executer("poteaux")); });
planche.sur("commande.dernier", () => dernier);`;

  it("une commande liste les schémas et pose une variante en un seul pas ; les réglages du projet restent intacts", async () => {
    const p = plancheAvecSchema();
    const avant = p.etat.modele;
    const s = scripts();
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "modele.modifier"]), { creer: faux().creer, acces: p.acces, lancerScript: s.lancer });
    const r = await h.appeler("demande", "commande.variante", { hauteur: 4.5 }, "Variante de poteaux");
    expect(r).toMatchObject({ genre: "fini", resultat: {
      liste: [{ id: "poteaux", nom: "Poteaux (essai)", version: 1, groupe: null, parametres: ["Hauteur"], controles: {} }],
      r: { schema: { id: "poteaux", version: "schema-v1" }, parametres: { Hauteur: 4.5 } },
    } });
    expect(p.etat.pas).toEqual(["Variante de poteaux"]);
    expect(s.lances).toHaveLength(1);
    expect(s.lances[0]!.modele.annotations?.reglages?.parametres?.["p1"]?.valeur).toBe(4.5);
    expect(p.etat.modele.annotations?.reglages?.parametres).toEqual(avant.annotations?.reglages?.parametres);
    const groupe = (r as { resultat: { r: { groupe: string } } }).resultat.r.groupe;
    expect(p.etat.modele.annotations?.schemasParametriques?.["poteaux"]?.groupe).toBe(groupe);
    const zs = Object.values(p.etat.modele.definitions).flatMap((d) => Object.values(d.contenu.sommets).map((x) => x.position.z));
    expect(Math.max(...zs)).toBeCloseTo(4.5, 12);
    h.arreter();
  });

  it("le délai de la commande est suspendu pendant l'exécution du schéma", async () => {
    const p = plancheAvecSchema();
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "modele.modifier"]), { creer: faux().creer, acces: p.acces, lancerScript: scripts({ attente: 150 }).lancer, delaiCommandeMs: 60 });
    expect((await h.appeler("demande", "commande.variante", { hauteur: 3 })).genre).toBe("fini");
    expect(p.etat.pas).toHaveLength(1);
    h.arreter();
  });

  it("arrêt de l'extension pendant l'exécution : le schéma est arrêté, rien n'est appliqué", async () => {
    const p = plancheAvecSchema();
    const avant = p.etat.modele;
    const s = scripts({ muet: true });
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "modele.modifier"]), { creer: faux().creer, acces: p.acces, lancerScript: s.lancer });
    const issue = h.appeler("demande", "commande.variante", { hauteur: 3 });
    for (let i = 0; i < 200 && s.lances.length === 0; i++) await pause(2);
    expect(s.lances).toHaveLength(1);
    h.arreter();
    expect(await issue).toEqual({ genre: "arrete" });
    expect(s.arretes()).toBe(1);
    expect(p.etat.modele).toBe(avant);
    expect(p.etat.pas).toEqual([]);
  });

  it("refus nommés : surcharge non lue, schéma inconnu, événement, permission ; rien n'est appliqué ni lancé", async () => {
    const p = plancheAvecSchema();
    const avant = p.etat.modele;
    const s = scripts();
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "modele.modifier"]), { creer: faux().creer, acces: p.acces, lancerScript: s.lancer });
    expect(await h.appeler("demande", "commande.refus", { id: "poteaux", options: { parametres: { Largeur: 1 } } })).toEqual({ genre: "fini", resultat: "schema_refuse : parametre" });
    expect(await h.appeler("demande", "commande.refus", { id: "inconnu" })).toEqual({ genre: "fini", resultat: "objet_introuvable : inconnu" });
    expect((await h.appeler("evenement", "selection.change", [])).genre).toBe("fini");
    expect(await h.appeler("demande", "commande.dernier")).toEqual({ genre: "fini", resultat: "argument_invalide : schemas.executer : pendant une commande seulement" });
    const sans = creerHoteExtension(avecCode(code, ["modele.lire"]), { creer: faux().creer, acces: p.acces, lancerScript: s.lancer });
    expect(await sans.appeler("demande", "commande.refus", { id: "poteaux" })).toEqual({ genre: "fini", resultat: "permission_refusee : modele.modifier" });
    expect(s.lances).toHaveLength(0);
    expect(p.etat.modele).toBe(avant);
    expect(p.etat.pas).toEqual([]);
    h.arreter();
    sans.arreter();
  });

  it("dessin changé pendant l'exécution : révision périmée, rien n'est appliqué", async () => {
    const p = plancheAvecSchema();
    const s = scripts({ attente: 30 });
    const h = creerHoteExtension(avecCode(code, ["modele.lire", "modele.modifier"]), { creer: faux().creer, acces: p.acces, lancerScript: s.lancer });
    const issue = h.appeler("demande", "commande.refus", { id: "poteaux" });
    for (let i = 0; i < 200 && s.lances.length === 0; i++) await pause(2);
    const autre = modifierAnnotations(p.etat.modele, (a) => { a.reglages = { ...a.reglages! }; }).modele;
    p.etat.modele = autre;
    expect(await issue).toEqual({ genre: "fini", resultat: "schema_refuse : perime" });
    expect(p.etat.modele).toBe(autre);
    expect(p.etat.pas).toEqual([]);
    h.arreter();
  });
});
