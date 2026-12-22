import { describe, expect, it } from "vitest";
import { dessinVierge, modeleVide, type Modele, type OperationDeclaree } from "@parcours/sandbox-planche-model";
import { creerSynchroServeur, type EtatServeur, type IssueReprise } from "./synchro-serveur";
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
    expect(await b.s.adopterSi("p", 2, () => { poses += 1; return true; })).toBe(false);
    expect(poses).toBe(0);
    expect(b.versions()).toEqual({ p: 1 });
    // Contrôle refusé par la Planche : la version n'avance pas.
    const c = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }]);
    await c.s.enregistre("p", "P", m);
    expect(await c.s.adopterSi("p", 2, () => false)).toBe(false);
    expect(c.versions()).toEqual({ p: 1 });
    // Geste fait pendant l'adoption : il passe après la transition, sur la version adoptée.
    const d = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "enregistre", version: 3, modifieLe: "t3" }]);
    await d.s.enregistre("p", "P", m);
    let geste: Promise<unknown> | undefined;
    const adoption = d.s.adopterSi("p", 2, () => { geste = d.s.enregistre("p", "P", m); return true; });
    expect(await adoption).toBe(true);
    await geste;
    expect(d.envois.map((e) => e.base)).toEqual([0, 2]);
    expect(d.versions()).toEqual({ p: 3 });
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
