import { describe, expect, it, vi } from "vitest";
import { dessinVierge, modeleVide, type Modele, type OperationDeclaree } from "@parcours/sandbox-planche-model";
import { creerSynchroServeur, type EtatServeur, type IssueReprise } from "./synchro-serveur";
import { empreinteAncienne, empreinteDessin } from "./empreinte-dessin";
import type { IssueEnvoi } from "./planches-client";

function banc(reponses: IssueEnvoi[], reprise?: () => Promise<IssueReprise>, dejaSurServeur?: (id: string, nom: string, m: Modele) => Promise<{ version: number; modifieLe: string; incarnation?: string } | null>) {
  const envois: { id: string; base: number; ops: readonly OperationDeclaree[] }[] = [];
  const annonces: [string, EtatServeur][] = [];
  let versions: Record<string, number> = {};
  const s = creerSynchroServeur({
    envoyer: async (id, _nom, _m: Modele, base, ops) => {
      envois.push({ id, base, ops });
      return reponses.shift() ?? { genre: "hors-ligne" };
    },
    lireVersions: async () => versions,
    ecrireVersions: async (v) => { versions = { ...v }; },
    annoncer: (id, e) => annonces.push([id, e]),
    ...(reprise ? { vierge: (_id, x) => dessinVierge(x), reprendreVierge: reprise } : {}),
    ...(dejaSurServeur ? { dejaSurServeur } : {}),
  });
  return { s, envois, annonces, versions: () => versions };
}
const m = modeleVide();

describe("Envoi des Planches au serveur (écart 7)", () => {
  it("première fois sur la version 0, puis sur la version rendue ; opérations déclarées une seule fois", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "enregistre", version: 2, modifieLe: "t2" }]);
    let acceptees = 0;
    await b.s.enregistre("p", "P", m, [{ extension: "escalier", nom: "Escalier" }], () => { acceptees += 1; });
    await b.s.enregistre("p", "P", m);
    expect(acceptees).toBe(1);
    expect(b.envois.map((e) => [e.base, e.ops.length])).toEqual([[0, 1], [1, 0]]);
    expect(b.versions()).toEqual({ p: 2 });
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "enregistre", version: 2, modifieLe: "t2" }]);
  });

  it("hors ligne : en attente, repris au retour avec le dernier dessin", async () => {
    const b = banc([{ genre: "hors-ligne" }, { genre: "enregistre", version: 1, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "attente" }]);
    await b.s.reprendre();
    expect(b.envois).toHaveLength(2);
    expect(b.annonces.at(-1)?.[1].genre).toBe("enregistre");
  });

  it("le compte de l'onglet change : plus rien ne part, ne se relit ni ne s'annonce, reprises comprises", async () => {
    const arret = new AbortController();
    const envois: number[] = [], annonces: string[] = [];
    let ecrites = 0;
    let rendre: (i: IssueEnvoi) => void = () => undefined;
    const s = creerSynchroServeur({
      arret: arret.signal,
      envoyer: (_id, _nom, _m, base) => { envois.push(base); return new Promise((ok) => { rendre = ok; }); },
      lireVersions: async () => ({}),
      ecrireVersions: async () => { ecrites += 1; },
      annoncer: (_id, e) => annonces.push(e.genre),
    });
    const enVol = s.enregistre("p", "P", m);
    await expect.poll(() => envois).toEqual([0]);
    void s.enregistre("p", "P", { ...m, prochainId: 9 });
    arret.abort();
    rendre({ genre: "hors-ligne" });
    await enVol;
    await s.reprendre();
    await s.enregistre("q", "Q", m);
    expect(envois).toEqual([0]);
    expect(annonces).toEqual(["envoi"]);
    expect(ecrites).toBe(0);
  });

  it("conflit : plus rien n'est envoyé avant le choix ; garder la mienne repart sur la version du serveur", async () => {
    const serveur = { id: "p", nom: "P", version: 5, modifieLe: "t5" };
    const b = banc([{ genre: "conflit", serveur }, { genre: "enregistre", version: 6, modifieLe: "t6" }]);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "conflit", serveur, versionBase: 0 }]);
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toHaveLength(1);
    await b.s.resoudre("p", { genre: "garderLaMienne", version: 5 });
    expect(b.envois.map((e) => e.base)).toEqual([0, 5]);
    expect(b.versions()).toEqual({ p: 6 });
  });

  it("Planche vide jamais modifiée : la version du compte est prise, aucun envoi, même si le dessin vide est redemandé", async () => {
    const duCompte: Modele = { ...m, prochainId: 9 };
    let lire = () => undefined as void;
    const b = banc([], () => new Promise((ok) => { lire = () => ok({ genre: "reprise", nom: "Relevé", modele: duCompte, version: 3, modifieLe: "t3" }); }));
    const premier = b.s.enregistre("brouillon", "Brouillon Sandbox", m);
    await new Promise((ok) => setTimeout(ok));
    const second = b.s.enregistre("brouillon", "Brouillon Sandbox", m);
    lire();
    await Promise.all([premier, second]);
    expect(b.envois).toEqual([]);
    expect(b.versions()).toEqual({ brouillon: 3 });
    expect(b.annonces.at(-1)).toEqual(["brouillon", { genre: "enregistre", version: 3, modifieLe: "t3" }]);
    // Le dessin repris, réécrit tel quel à l'ouverture, ne part pas ; le premier changement part sur sa version.
    await b.s.enregistre("brouillon", "Relevé", duCompte);
    expect(b.envois).toEqual([]);
    await b.s.enregistre("brouillon", "Relevé", { ...duCompte, prochainId: 10 });
    expect(b.envois.map((e) => e.base)).toEqual([3]);
  });

  it("Planche vide : absente du compte, elle part comme avant ; serveur injoignable, elle attend sans rien envoyer", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }], async () => ({ genre: "absente" }));
    await b.s.enregistre("p", "P", m);
    expect(b.envois.map((e) => e.base)).toEqual([0]);
    const c = banc([], async () => ({ genre: "hors-ligne" }));
    await c.s.enregistre("p", "P", m);
    expect(c.envois).toEqual([]);
    expect(c.annonces.at(-1)).toEqual(["p", { genre: "attente" }]);
  });

  it("dessinée pendant la lecture, ou vidée après un dessin : jamais prise d'office, l'envoi part sur la version 0", async () => {
    const dessine: Modele = { ...m, prochainId: 4 };
    const serveur = { id: "p", nom: "P", version: 2, modifieLe: "t2" };
    const b = banc([{ genre: "conflit", serveur }], async () => ({ genre: "modifiee" }));
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toEqual([]);
    await b.s.enregistre("p", "P", dessine);
    expect(b.envois.map((e) => e.base)).toEqual([0]);
    expect(b.annonces.at(-1)?.[1].genre).toBe("conflit");
  });

  it("adoption d'un résultat du serveur (contre-revue #767) : poser et avancer la version en une transition", async () => {
    // Geste avant l'adoption (envoi en attente) : rien n'est posé, la version reste 1, l'envoi part sur 1 (conflit).
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "hors-ligne" }]);
    await b.s.enregistre("p", "P", m);
    await b.s.enregistre("p", "P", m);
    let poses = 0;
    expect(await b.s.adopterSi("p", 2, () => { poses += 1; return true; }, async () => undefined)).toBe(false);
    expect(poses).toBe(0);
    expect(b.versions()).toEqual({ p: 1 });
    // Contrôle refusé par la Planche : la version n'avance pas.
    const c = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }]);
    await c.s.enregistre("p", "P", m);
    expect(await c.s.adopterSi("p", 2, () => false, async () => undefined)).toBe(false);
    expect(c.versions()).toEqual({ p: 1 });
    // Geste fait pendant l'adoption : il passe après la transition, sur la version adoptée.
    const d = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "enregistre", version: 3, modifieLe: "t3" }]);
    await d.s.enregistre("p", "P", m);
    let geste: Promise<unknown> | undefined;
    const adoption = d.s.adopterSi("p", 2, () => { geste = d.s.enregistre("p", "P", m); return true; }, async () => undefined);
    expect(await adoption).toBe(true);
    await geste;
    expect(d.envois.map((e) => e.base)).toEqual([0, 2]);
    expect(d.versions()).toEqual({ p: 3 });
  });

  it("adoption : le dessin est rangé avant sa version ; écriture impossible, la version rangée n'avance pas", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }]);
    await b.s.enregistre("p", "P", m);
    let versionsALEcriture: unknown;
    expect(await b.s.adopterSi("p", 2, () => true, async () => { versionsALEcriture = b.versions(); })).toBe(true);
    expect(versionsALEcriture).toEqual({ p: 1 });
    expect(b.versions()).toEqual({ p: 2 });
    expect(await b.s.adopterSi("p", 3, () => true, async () => { throw new Error("plein"); })).toBe(true);
    expect(b.versions()).toEqual({ p: 2 });
    expect(await b.s.version("p")).toBe(3);
  });

  it("dessin trop lourd : taille et limite annoncées, version gardée ; le dessin allégé part sur la même version", async () => {
    const b = banc([{ genre: "enregistre", version: 3, modifieLe: "t" }, { genre: "trop-lourd", octets: 9_730_000, limite: 8_388_608 }, { genre: "enregistre", version: 4, modifieLe: "u" }]);
    await b.s.enregistre("p", "P", m);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)?.[1]).toEqual({ genre: "refus", champ: null, operation: null, poids: { octets: 9_730_000, limite: 8_388_608 } });
    await b.s.reprendre();
    expect(b.envois).toHaveLength(2);
    expect(b.versions()).toEqual({ p: 3 });
    await b.s.enregistre("p", "P", m);
    expect(b.envois.at(-1)?.base).toBe(3);
    expect(b.annonces.at(-1)?.[1].genre).toBe("enregistre");
  });

  it("conflit résolu en adoptant la version du serveur : le dessin rechargé ne repart pas, le premier vrai trait part sur la version adoptée", async () => {
    const serveur = { id: "p", nom: "P", version: 6, modifieLe: "t6" };
    const duServeur: Modele = { ...m, prochainId: 7 };
    const etat: EtatServeur = { genre: "enregistre", version: 6, modifieLe: "t6" };
    const b = banc([{ genre: "conflit", serveur }, { genre: "enregistre", version: 8, modifieLe: "t8" }]);
    await b.s.enregistre("p", "P", m);
    expect(b.annonces.at(-1)?.[1].genre).toBe("conflit");
    await b.s.resoudre("p", { genre: "adopter", version: 6, repris: { nom: "P", modele: duServeur, etat } });
    // Rechargement : l'enregistrement automatique réécrit le dessin du serveur tel quel ; rien ne part (une écriture
    // d'ailleurs arrivée entre-temps le ferait tomber en conflit), la version adoptée est annoncée.
    await b.s.enregistre("p", "P", duServeur);
    expect(b.envois.map((e) => e.base)).toEqual([0]);
    expect(b.annonces.at(-1)).toEqual(["p", etat]);
    // Premier vrai trait : il part, sur la version adoptée.
    await b.s.enregistre("p", "P", { ...duServeur, prochainId: 8 });
    expect(b.envois.map((e) => e.base)).toEqual([0, 6]);
    expect(b.versions()).toEqual({ p: 8 });
    // Sans « repris » (avant ce correctif), le dessin rechargé repartait aussitôt sur la version adoptée.
    const c = banc([{ genre: "conflit", serveur }, { genre: "enregistre", version: 6, modifieLe: "t6" }]);
    await c.s.enregistre("p", "P", m);
    await c.s.resoudre("p", { genre: "adopter", version: 6 });
    await c.s.enregistre("p", "P", duServeur);
    expect(c.envois.map((e) => e.base)).toEqual([0, 6]);
  });

  it("adoption suivie d'un trait déjà différent du dessin adopté : il part, rien n'est étouffé", async () => {
    const b = banc([{ genre: "enregistre", version: 4, modifieLe: "t4" }]);
    const duServeur: Modele = { ...m, prochainId: 3 };
    await b.s.resoudre("p", { genre: "adopter", version: 3, repris: { nom: "P", modele: duServeur, etat: { genre: "enregistre", version: 3, modifieLe: "t3" } } });
    await b.s.enregistre("p", "P", { ...duServeur, prochainId: 4 });
    expect(b.envois.map((e) => e.base)).toEqual([3]);
    // Renommée seulement : le nom compte aussi, elle part.
    const c = banc([{ genre: "enregistre", version: 4, modifieLe: "t4" }]);
    await c.s.resoudre("p", { genre: "adopter", version: 3, repris: { nom: "P", modele: duServeur, etat: { genre: "enregistre", version: 3, modifieLe: "t3" } } });
    await c.s.enregistre("p", "Autre nom", duServeur);
    expect(c.envois.map((e) => e.base)).toEqual([3]);
  });

  it("refus d'une opération : arrêté jusqu'au prochain dessin ; l'opération annulée n'est plus déclarée", async () => {
    const op = { extension: "x", nom: "Escalier" };
    const b = banc([{ genre: "refus", champ: null, operation: { ...op, motif: "extension-non-installee" } }, { genre: "enregistre", version: 1, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m, [op]);
    expect(b.annonces.at(-1)?.[1].genre).toBe("refus");
    await b.s.enregistre("p", "P", m, []);
    expect(b.envois.map((e) => e.ops.length)).toEqual([1, 0]);
    expect(b.versions()).toEqual({ p: 1 });
  });

  it("Planche supprimée : plus d'envoi, sa version est rendue pour la retirer du serveur", async () => {
    const b = banc([{ genre: "enregistre", version: 3, modifieLe: "t" }]);
    await b.s.enregistre("p", "P", m);
    expect(await b.s.oublierPlanche("p")).toBe(3);
    expect(b.versions()).toEqual({});
    await b.s.reprendre();
    expect(b.envois).toHaveLength(1);
  });

  it("Planche supprimée pendant un envoi : l'envoi se termine, sa version est rendue, rien ne repart", async () => {
    let finir: (i: IssueEnvoi) => void = () => undefined;
    const envois: string[] = [];
    let versions: Record<string, number> = {};
    const s = creerSynchroServeur({
      envoyer: (id) => { envois.push(id); return new Promise<IssueEnvoi>((r) => { finir = r; }); },
      lireVersions: async () => versions,
      ecrireVersions: async (v) => { versions = { ...v }; },
      annoncer: () => undefined,
    });
    void s.enregistre("p", "P", m);
    await new Promise((r) => setTimeout(r, 0));
    void s.enregistre("p", "P", m);
    const oubli = s.oublierPlanche("p");
    finir({ genre: "enregistre", version: 1, modifieLe: "t" });
    expect(await oubli).toBe(1);
    expect(versions).toEqual({});
    await s.reprendre();
    expect(envois).toEqual(["p"]);
  });

  it("ouverture : le dessin que le serveur a déjà (même empreinte, même version) ne repart pas ; une copie locale différente part", async () => {
    const autre = { ...m, prochainId: m.prochainId + 1 };
    const connus = new Map<Modele, { version: number; modifieLe: string }>([[m, { version: 3, modifieLe: "t3" }]]);
    const b = banc([{ genre: "enregistre", version: 4, modifieLe: "t4" }], undefined, async (_id, _nom, x) => connus.get(x) ?? null);
    await b.s.resoudre("p", { genre: "adopter", version: 3 });
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toHaveLength(0);
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "enregistre", version: 3, modifieLe: "t3" }]);
    // Le geste suivant part, sans nouvelle comparaison.
    await b.s.enregistre("p", "P", autre);
    expect(b.envois.map((e) => e.base)).toEqual([3]);
    expect(b.versions()).toEqual({ p: 4 });
  });

  it("ouverture : même empreinte mais version connue différente, ou opérations à déclarer : le dessin part", async () => {
    const b = banc([{ genre: "enregistre", version: 6, modifieLe: "t6" }, { genre: "enregistre", version: 7, modifieLe: "t7" }], undefined, async () => ({ version: 5, modifieLe: "t5" }));
    await b.s.resoudre("p", { genre: "adopter", version: 4 });
    await b.s.enregistre("p", "P", m);
    await b.s.enregistre("p", "P", m, [{ extension: "escalier", nom: "Escalier" }]);
    expect(b.envois.map((e) => [e.base, e.ops.length])).toEqual([[4, 0], [6, 1]]);
  });

  it("ouverture avec une copie locale non envoyée : elle part, sur la version connue", async () => {
    const autre = { ...m, prochainId: m.prochainId + 1 };
    const b = banc([{ genre: "enregistre", version: 4, modifieLe: "t4" }], undefined, async (_id, _nom, x) => (x === m ? { version: 3, modifieLe: "t3" } : null));
    await b.s.resoudre("p", { genre: "adopter", version: 3 });
    await b.s.enregistre("p", "P", autre);
    expect(b.envois.map((e) => e.base)).toEqual([3]);
  });

  it("ouverture sans envoi : l'incarnation et la date données par le serveur au dernier envoi sont annoncées telles quelles", async () => {
    const b = banc([], undefined, async () => ({ version: 3, modifieLe: "2026-12-22T10:00:00Z", incarnation: "inc-3" }));
    await b.s.resoudre("p", { genre: "adopter", version: 3 });
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toHaveLength(0);
    // Le chiffrage, le comparatif et les agents lisent l'incarnation de cet état : elle ne doit pas manquer.
    expect(b.annonces.at(-1)).toEqual(["p", { genre: "enregistre", version: 3, modifieLe: "2026-12-22T10:00:00Z", incarnation: "inc-3" }]);
  });

  it("jamais envoyée (version 0) : part toujours, même si une empreinte est connue", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }], undefined, async () => ({ version: 0, modifieLe: "t0" }));
    await b.s.enregistre("p", "P", m);
    expect(b.envois.map((e) => e.base)).toEqual([0]);
  });
});

/**
 * Serveur et navigateur simulés : le serveur garde nom, dessin et version ; la mémoire du navigateur (versions connues)
 * est commune aux onglets, celle des écrits appartient à l'onglet. `page` = une vie de la page (un rechargement en ouvre
 * une autre sur le même onglet).
 */
describe("Envoi dont la réponse n'a pas été lue (page rechargée, réseau coupé)", () => {
  const dessin = (n: number): Modele => ({ ...m, prochainId: n });
  function monde() {
    const serveur = { version: 0, nom: "", modele: m as Modele };
    const connues: { v: Record<string, number> } = { v: {} };
    const ecrireServeur = (nom: string, modele: Modele, base: number): IssueEnvoi => {
      if (base !== serveur.version) return { genre: "conflit", serveur: { id: "p", nom: serveur.nom, version: serveur.version, modifieLe: "t" } };
      if (JSON.stringify([nom, modele]) !== JSON.stringify([serveur.nom, serveur.modele])) Object.assign(serveur, { version: serveur.version + 1, nom, modele });
      return { genre: "enregistre", version: serveur.version, modifieLe: "t" };
    };
    const page = (onglet: Map<string, readonly string[]>, perdre: "jamais" | "rechargement" | "coupure" | "avant-rangement" = "jamais") => {
      const annonces: EtatServeur[] = [];
      const acceptes: string[] = [];
      let perte = perdre;
      const s = creerSynchroServeur({
        envoyer: async (_id, nom, modele, base) => {
          const issue = ecrireServeur(nom, modele, base);
          if (perte === "rechargement") return new Promise<IssueEnvoi>(() => undefined);
          if (perte === "coupure") { perte = "jamais"; return { genre: "hors-ligne" }; }
          return issue;
        },
        lireVersions: async () => connues.v,
        ecrireVersions: async (v) => {
          if (perte === "avant-rangement") return new Promise<void>(() => undefined);
          connues.v = { ...v };
        },
        annoncer: (_id, e) => annonces.push(e),
        ecrits: {
          empreinte: async (nom, x) => JSON.stringify([nom, x]),
          lire: (id) => onglet.get(id) ?? [],
          ecrire: (id, l) => void onglet.set(id, [...l]),
          lireServeur: async () => ({ ...serveur, modifieLe: "t" }),
        },
      });
      return { s, annonces, acceptes, ecrire: (n: number) => s.enregistre("p", "P", dessin(n), [], () => acceptes.push(String(n))) };
    };
    return { serveur, connues, ecrireServeur, page };
  }
  const passerLaMain = () => new Promise((ok) => setTimeout(ok, 0));

  it("dessin accepté mais pas écrit dans le navigateur : la version rangée n'avance pas, la page suivante ne le remplace pas", async () => {
    const w = monde();
    const onglet = new Map<string, readonly string[]>();
    const ici = w.page(onglet);
    await ici.ecrire(2);
    await ici.s.enregistre("p", "P", dessin(3), [], undefined, Promise.resolve(false));
    // Un autre envoi range toutes les versions : celle de « p » reste celle du dessin de l'appareil.
    await ici.s.resoudre("q", { genre: "adopter", version: 7 });
    expect([w.serveur.version, w.connues.v, onglet.get("p")]).toEqual([2, { p: 1, q: 7 }, []]);
    expect(await ici.s.version("p")).toBe(2);
    // Page suivante : l'appareil n'a que le dessin 2, il ouvre le choix au lieu de remplacer le 3.
    const apres = w.page(onglet);
    await apres.ecrire(2);
    expect([w.serveur.version, w.serveur.modele, apres.annonces.at(-1)?.genre]).toEqual([2, dessin(3), "conflit"]);
    // Même page, une fois la place revenue : le dessin s'écrit, la version rangée suit.
    await ici.ecrire(3);
    expect([w.serveur.version, w.connues.v["p"], ici.annonces.at(-1)?.genre]).toEqual([2, 2, "enregistre"]);
  });

  it("version du compte posée mais pas écrite dans le navigateur : un autre envoi ne range pas sa version, puis elle l'est une fois écrite", async () => {
    const w = monde();
    const ici = w.page(new Map());
    await ici.ecrire(2);
    w.ecrireServeur("P", dessin(3), 1);
    const etat: EtatServeur = { genre: "enregistre", version: 2, modifieLe: "t" };
    await ici.s.adopterSi("p", 2, () => true, () => Promise.reject(new Error("place pleine")), { nom: "P", modele: dessin(3), etat });
    await ici.s.resoudre("q", { genre: "adopter", version: 7 });
    expect(w.connues.v).toEqual({ p: 1, q: 7 });
    await ici.ecrire(3);
    expect([w.serveur.version, w.connues.v["p"]]).toEqual([2, 2]);
  });

  it("réponse perdue d'un dessin pas écrit dans le navigateur : reconnu par cette page, jamais par la suivante", async () => {
    for (const suivante of [false, true]) {
      const w = monde();
      const onglet = new Map<string, readonly string[]>();
      await w.page(onglet).ecrire(2);
      const ici = w.page(onglet, "coupure");
      await ici.s.enregistre("p", "P", dessin(3), [], undefined, Promise.resolve(false));
      expect([w.serveur.version, w.connues.v["p"], onglet.get("p")]).toEqual([2, 1, []]);
      if (suivante) await w.page(onglet).ecrire(2);
      else await ici.s.reprendre();
      expect([w.serveur.version, w.serveur.modele, w.connues.v["p"]]).toEqual([2, dessin(3), 1]);
      if (!suivante) expect(ici.annonces.at(-1)?.genre).toBe("enregistre");
    }
  });

  it("rechargée pendant l'envoi : la page reconnaît son dessin, sans dialogue ni nouvelle version", async () => {
    const w = monde();
    const onglet = new Map<string, readonly string[]>();
    await w.page(onglet).ecrire(2);
    void w.page(onglet, "rechargement").ecrire(3);
    await passerLaMain();
    expect([w.serveur.version, w.connues.v["p"]]).toEqual([2, 1]);
    const apres = w.page(onglet);
    await apres.ecrire(3);
    expect(apres.annonces.map((e) => e.genre)).toEqual(["envoi", "enregistre"]);
    expect([w.serveur.version, w.connues.v["p"], apres.acceptes]).toEqual([2, 2, ["3"]]);
    await apres.ecrire(4);
    expect([w.serveur.version, w.connues.v["p"]]).toEqual([3, 3]);
  });

  it("rechargée dans l'autre langue pendant l'envoi : le brouillon sans nom choisi est reconnu, une autre écriture non", async () => {
    for (const ailleurs of [false, true]) {
      const serveur = { version: 1, nom: "Brouillon Sandbox", modele: dessin(1) };
      const onglet = new Map<string, readonly string[]>();
      const genres: string[] = [];
      const page = (perdre: boolean) => creerSynchroServeur({
        envoyer: async (id, nom, modele, base) => {
          if (base !== serveur.version) return { genre: "conflit", serveur: { id, nom: serveur.nom, version: serveur.version, modifieLe: "t" } };
          Object.assign(serveur, { version: base + 1, nom, modele });
          return perdre ? new Promise<IssueEnvoi>(() => undefined) : { genre: "enregistre", version: serveur.version, modifieLe: "t" };
        },
        lireVersions: async () => ({ p: 1 }),
        ecrireVersions: async () => undefined,
        annoncer: (_id, e) => genres.push(e.genre),
        ecrits: {
          empreinte: (nom, x) => empreinteDessin(x, nom),
          lire: (id) => onglet.get(id) ?? [],
          ecrire: (id, l) => void onglet.set(id, [...l]),
          lireServeur: async () => ({ ...serveur, modifieLe: "t" }),
        },
      });
      void page(true).enregistre("p", "Brouillon Sandbox", dessin(2));
      await vi.waitFor(() => expect(serveur.version).toBe(2));
      if (ailleurs) serveur.modele = dessin(9);
      genres.length = 0;
      await page(false).enregistre("p", "Sandbox draft", dessin(2));
      expect(genres).toEqual(["envoi", ailleurs ? "conflit" : "enregistre"]);
    }
  });

  it("envoi sans réponse parti d'une page en anglais d'avant la mise à jour : reconnu, même suivi d'un trait ; une autre écriture non", async () => {
    for (const cas of ["le même", "un trait de plus", "ailleurs"] as const) {
      const envoye = dessin(2), local = cas === "un trait de plus" ? dessin(3) : envoye;
      const serveur = { version: 2, nom: "Sandbox draft", modele: cas === "ailleurs" ? dessin(9) : envoye };
      const avant = [(await empreinteAncienne(envoye, "Sandbox draft"))!, ...(local === envoye ? [] : [(await empreinteAncienne(local, "Sandbox draft"))!])];
      const onglet = new Map<string, readonly string[]>([["p", avant]]);
      const genres: string[] = [];
      const s = creerSynchroServeur({
        envoyer: async (id, nom, modele, base) => {
          if (base !== serveur.version) return { genre: "conflit", serveur: { id, nom: serveur.nom, version: serveur.version, modifieLe: "t" } };
          Object.assign(serveur, { version: base + 1, nom, modele });
          return { genre: "enregistre", version: serveur.version, modifieLe: "t" };
        },
        lireVersions: async () => ({ p: 1 }),
        ecrireVersions: async () => undefined,
        annoncer: (_id, e) => genres.push(e.genre),
        ecrits: {
          empreinte: (nom, x) => empreinteDessin(x, nom),
          ancienne: (nom, x) => empreinteAncienne(x, nom),
          lire: (id) => onglet.get(id) ?? [],
          ecrire: (id, l) => void onglet.set(id, [...l]),
          lireServeur: async () => ({ ...serveur, modifieLe: "t" }),
        },
      });
      await s.enregistre("p", "Sandbox draft", local);
      expect([cas, genres.at(-1), serveur.version]).toEqual([cas, cas === "ailleurs" ? "conflit" : "enregistre", cas === "un trait de plus" ? 3 : 2]);
      if (cas !== "ailleurs") expect(onglet.get("p")).toEqual([]);
    }
  });

  it("rechargée après la réponse, avant que la version soit rangée : la page reconnaît encore son dessin", async () => {
    const w = monde();
    const onglet = new Map<string, readonly string[]>();
    await w.page(onglet).ecrire(2);
    const avant = w.page(onglet, "avant-rangement");
    void avant.ecrire(3);
    await passerLaMain();
    void avant.ecrire(4);
    await passerLaMain();
    expect([w.serveur.version, w.connues.v["p"]]).toEqual([2, 1]);
    // Le dernier dessin de l'onglet n'était pas encore parti : il suit celui que le serveur a déjà.
    const apres = w.page(onglet);
    await apres.ecrire(4);
    expect(apres.annonces.map((e) => e.genre)).not.toContain("conflit");
    expect([w.serveur.version, w.connues.v["p"]]).toEqual([3, 3]);
  });

  it("une seule empreinte par dessin : déjà sur le serveur, écrit sans réponse, puis accepté", async () => {
    const w = monde();
    const onglet = new Map<string, readonly string[]>();
    let hachages = 0;
    const acceptees: (string | null)[] = [];
    const page = (perdre = false) => creerSynchroServeur({
      envoyer: async (_id, nom, modele, base) => {
        const issue = w.ecrireServeur(nom, modele, base);
        return perdre ? new Promise<IssueEnvoi>(() => undefined) : issue;
      },
      lireVersions: async () => w.connues.v,
      ecrireVersions: async (v) => { w.connues.v = { ...v }; },
      annoncer: () => undefined,
      envoye: (_id, _nom, _modele, empreinte) => acceptees.push(empreinte),
      // Comme la Planche : la liste du serveur doit confirmer la version connue, avec l'empreinte du dernier accepté.
      dejaSurServeur: async (_id, _nom, _modele, empreinte) =>
        empreinte !== null && empreinte === acceptees.at(-1) && w.serveur.version === w.connues.v["p"] ? { version: w.serveur.version, modifieLe: "t" } : null,
      ecrits: {
        empreinte: async (nom, x) => { hachages++; return JSON.stringify([nom, x]); },
        lire: (id) => onglet.get(id) ?? [],
        ecrire: (id, l) => void onglet.set(id, [...l]),
        lireServeur: async () => ({ ...w.serveur, modifieLe: "t" }),
      },
    });
    await page().enregistre("p", "P", dessin(2));
    // Réouverture sans geste : rien ne part, et l'onglet ne garde aucun dessin « sans réponse ».
    const rouverte = page();
    await rouverte.enregistre("p", "P", dessin(2));
    expect([w.serveur.version, onglet.get("p"), hachages]).toEqual([1, [], 2]);
    // Rechargée pendant l'envoi suivant : la liste ne confirme plus, le dessin part et la page le reconnaît.
    void page(true).enregistre("p", "P", dessin(3));
    await passerLaMain();
    const apres = page();
    await apres.enregistre("p", "P", dessin(3));
    expect([w.serveur.version, w.connues.v["p"], acceptees.at(-1)]).toEqual([2, 2, JSON.stringify(["P", dessin(3)])]);
  });

  it("rechargée avec un dessin plus récent encore en attente : il repart sur la version reconnue", async () => {
    const w = monde();
    const onglet = new Map<string, readonly string[]>();
    const avant = w.page(onglet, "rechargement");
    void avant.ecrire(2);
    await passerLaMain();
    void avant.ecrire(3);
    await passerLaMain();
    const apres = w.page(onglet);
    await apres.ecrire(3);
    expect(apres.annonces.map((e) => e.genre)).not.toContain("conflit");
    expect([w.serveur.version, w.serveur.modele.prochainId, w.connues.v["p"]]).toEqual([2, 3, 2]);
  });

  it("réponse perdue sans rechargement : l'envoi repris reconnaît le sien, même après un nouveau trait", async () => {
    const w = monde();
    const p = w.page(new Map(), "coupure");
    await p.ecrire(2);
    expect(p.annonces.at(-1)).toEqual({ genre: "attente" });
    await p.ecrire(3);
    expect(p.annonces.map((e) => e.genre)).not.toContain("conflit");
    expect([w.serveur.version, w.serveur.modele.prochainId]).toEqual([2, 3]);
  });

  it("vrai conflit : un autre appareil a écrit, avant ou après l'envoi sans réponse, le dialogue s'ouvre", async () => {
    for (const ailleursApres of [false, true]) {
      const w = monde();
      const onglet = new Map<string, readonly string[]>();
      await w.page(onglet).ecrire(2);
      if (ailleursApres) {
        void w.page(onglet, "rechargement").ecrire(3);
        await passerLaMain();
      }
      w.ecrireServeur("P", dessin(9), w.serveur.version);
      const apres = w.page(onglet);
      await apres.ecrire(3);
      expect(apres.annonces.at(-1)?.genre).toBe("conflit");
      expect(w.serveur.modele.prochainId).toBe(9);
    }
  });

  it("un autre onglet du même navigateur n'est jamais pris pour soi", async () => {
    const w = monde();
    const a = new Map<string, readonly string[]>(), b = new Map<string, readonly string[]>();
    await w.page(a).ecrire(2);
    const pageB = w.page(b);
    await pageB.s.version("p");
    void w.page(a, "rechargement").ecrire(3);
    await passerLaMain();
    await pageB.ecrire(5);
    expect(pageB.annonces.at(-1)?.genre).toBe("conflit");
    // L'onglet A rechargé rouvre un dessin qui n'est pas le sien (écrit par B dans ce navigateur) : le choix reste à la personne.
    const pageA = w.page(a);
    await pageA.ecrire(5);
    expect(pageA.annonces.at(-1)?.genre).toBe("conflit");
    expect(w.serveur.modele.prochainId).toBe(3);
  });

  it("un dessin déjà accepté ne sert plus à reconnaître : revenir ailleurs à un ancien dessin reste un conflit", async () => {
    const w = monde();
    const p = w.page(new Map());
    await p.ecrire(2);
    await p.ecrire(3);
    w.ecrireServeur("P", dessin(2), 2);
    await p.ecrire(4);
    expect(p.annonces.at(-1)?.genre).toBe("conflit");
  });

  it("version du serveur prise pendant qu'un dessin d'avant attend : il ne part plus par-dessus elle", async () => {
    let finir: (x: IssueEnvoi) => void = () => undefined;
    const envois: number[] = [];
    const s = creerSynchroServeur({
      envoyer: (_id, _nom, _m, base) => { envois.push(base); return new Promise((f) => { finir = f; }); },
      lireVersions: async () => ({ p: 1, q: 1 }),
      ecrireVersions: async () => undefined,
      annoncer: () => undefined,
    });
    // L'envoi d'une autre Planche occupe la file ; le dessin d'avant attend derrière.
    void s.enregistre("q", "Q", m);
    expect(await s.repos("p", 5)).toBe(true);
    void s.enregistre("p", "P", { ...m, prochainId: 7 });
    // Ouverture de « p » : son envoi qui attend derrière un réseau muet ne la bloque pas sans fin.
    expect(await s.repos("p", 5)).toBe(false);
    const prise = s.resoudre("p", { genre: "adopter", version: 2 });
    await new Promise((f) => setTimeout(f, 0));
    finir({ genre: "enregistre", version: 1, modifieLe: "t" });
    await prise;
    await passerLaMain();
    expect(envois).toEqual([1]);
    expect(await s.version("p")).toBe(2);
  });

  // (X-433) Planche changée sur un autre appareil et inchangée ici : elle s'ouvre dans la version du compte.
  const compte = { ...modeleVide(), prochainId: 9 };
  const reprise = (range = true) => ({ genre: "reprise" as const, nom: "P", modele: compte, version: 4, modifieLe: "t4", incarnation: "i", range });
  const ouvrirAilleurs = (prendre: (modele: Modele) => Promise<ReturnType<typeof reprise> | null>) => {
    const envois: { base: number; modele: Modele }[] = [];
    const annonces: EtatServeur[] = [];
    const rangees: Record<string, number>[] = [];
    const s = creerSynchroServeur({
      envoyer: async (_id, _nom, modele, base) => {
        envois.push({ base, modele });
        return base === 4 ? { genre: "enregistre", version: 5, modifieLe: "t5" } : { genre: "conflit", serveur: { id: "p", nom: "P", version: 4, modifieLe: "t4" } };
      },
      lireVersions: async () => ({ p: 3 }),
      ecrireVersions: async (v) => { rangees.push(v); },
      annoncer: (_id, e) => { annonces.push(e); },
      ecrits: { empreinte: async (nom, modele) => `${nom}${modele.prochainId}`, lire: () => [], ecrire: () => undefined, lireServeur: async () => null },
      dejaSurServeur: async () => null,
      prendreDuCompte: (_id, modele) => prendre(modele),
    });
    return { s, envois, annonces, rangees };
  };

  it("changée ailleurs, inchangée ici : la version du compte est prise, rien ne part, puis le geste suivant part sur elle", async () => {
    const b = ouvrirAilleurs(async () => reprise());
    await b.s.enregistre("p", "P", m);
    expect(b.envois).toEqual([]);
    expect(b.annonces).toEqual([{ genre: "enregistre", version: 4, modifieLe: "t4", incarnation: "i" }]);
    expect(b.rangees).toEqual([{ p: 4 }]);
    // Le dessin posé s'enregistre ici : il ne repart pas.
    await b.s.enregistre("p", "P", compte);
    expect(b.envois).toEqual([]);
    const suite = { ...compte, prochainId: 10 };
    await b.s.enregistre("p", "P", suite);
    expect(b.envois).toEqual([{ base: 4, modele: suite }]);
  });

  it("doute : rien n'est pris, le dessin d'ici part et la question s'ouvre ; une lecture qui échoue aussi", async () => {
    for (const prendre of [async () => null, async () => { throw new Error("réseau"); }]) {
      const b = ouvrirAilleurs(prendre);
      await b.s.enregistre("p", "P", m);
      expect(b.envois).toEqual([{ base: 3, modele: m }]);
      expect(b.annonces.at(-1)?.genre).toBe("conflit");
    }
  });

  it("geste arrivé pendant une lecture lente : il n'est jamais retiré, il part et la question s'ouvre", async () => {
    let finir: (x: null) => void = () => undefined;
    const b = ouvrirAilleurs(() => new Promise((f) => { finir = f; }));
    const premier = b.s.enregistre("p", "P", m);
    await new Promise((f) => setTimeout(f, 0));
    const geste = { ...m, prochainId: 7 };
    const second = b.s.enregistre("p", "P", geste);
    finir(null);
    await Promise.all([premier, second]);
    expect(b.envois[0]?.base).toBe(3);
    expect(b.annonces.at(-1)?.genre).toBe("conflit");
    // « Garder la mienne » renvoie bien le dernier geste.
    await b.s.resoudre("p", { genre: "garderLaMienne", version: 4 });
    expect(b.envois.at(-1)).toEqual({ base: 4, modele: geste });
  });

  it("geste posé juste après la prise : il part sur la version prise, seul l'ancien dessin tombe", async () => {
    const geste = { ...compte, prochainId: 11 };
    let suite: Promise<unknown> = Promise.resolve();
    const b = ouvrirAilleurs(async () => { suite = b.s.enregistre("p", "P", geste); return reprise(); });
    await b.s.enregistre("p", "P", m);
    await suite;
    expect(b.envois).toEqual([{ base: 4, modele: geste }]);
  });

  it("version posée mais non rangée dans ce navigateur : sa version n'est pas écrite non plus", async () => {
    const b = ouvrirAilleurs(async () => reprise(false));
    await b.s.enregistre("p", "P", m);
    expect(b.rangees).toEqual([]);
    expect(await b.s.version("p")).toBe(4);
  });
});
