import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, v3, type Modele, type OperationDeclaree } from "@parcours/sandbox-planche-model";
import { creerSynchroServeur, estDessinVide, type EtatServeur } from "./synchro-serveur";
import type { IssueEnvoi } from "./planches-client";

function banc(reponses: IssueEnvoi[], vide?: (m: Modele) => boolean) {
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
    ...(vide ? { vide } : {}),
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
    expect(await b.s.versionConnue("p")).toBe(0);
    await b.s.enregistre("p", "P", m);
    // P.118 bis (revue B) : la version connue part avec la publication, pour qu'un lien ne vise pas une Planche retirée.
    expect(await b.s.versionConnue("p")).toBe(3);
    expect(await b.s.oublierPlanche("p")).toBe(3);
    expect(await b.s.versionConnue("p")).toBe(0);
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
});

describe("P.118 bis, constat c — navigateur neuf : 409 sur le brouillon", () => {
  // Banc du constat : le serveur a déjà le brouillon du compte (version 3) ; ce navigateur ne le connaît pas (version 0).
  function navigateurNeuf() {
    const envois: number[] = [];
    const annonces: EtatServeur[] = [];
    const s = creerSynchroServeur({
      envoyer: async (_id, _nom, _m, base) => {
        envois.push(base);
        return base === 3 ? { genre: "enregistre", version: 4, modifieLe: "t4" } : { genre: "conflit", serveur: { id: "brouillon", nom: "Maison", version: 3, modifieLe: "t3" } };
      },
      lireVersions: async () => ({}),
      ecrireVersions: async () => undefined,
      annoncer: (_id, e) => annonces.push(e),
      vide: estDessinVide,
    });
    return { s, envois, annonces };
  }
  const trace = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(4, 0, 0), v3(0, 3, 0)).modele;

  it("le brouillon vide enregistré à l'ouverture ne part pas : ni requête, ni conflit", async () => {
    const n = navigateurNeuf();
    await n.s.enregistre("brouillon", "Brouillon", modeleVide());
    expect(n.envois).toEqual([]);
    expect(n.annonces).toEqual([{ genre: "inconnu" }]);
  });
  it("au premier trait, il part sur la version 0 : le conflit voulu (rien n'est écrasé) s'ouvre", async () => {
    const n = navigateurNeuf();
    await n.s.enregistre("brouillon", "Brouillon", modeleVide());
    await n.s.enregistre("brouillon", "Brouillon", trace);
    expect(n.envois).toEqual([0]);
    expect(n.annonces.at(-1)?.genre).toBe("conflit");
  });
  it("une Planche déjà connue du serveur part même vidée (l'effacement est un dessin)", async () => {
    const b = banc([{ genre: "enregistre", version: 1, modifieLe: "t1" }, { genre: "enregistre", version: 2, modifieLe: "t2" }], estDessinVide);
    await b.s.enregistre("p", "P", trace);
    expect(b.envois).toHaveLength(1);
    await b.s.enregistre("p", "P", modeleVide());
    expect(b.envois.map((e) => e.base)).toEqual([0, 1]);
  });
  it("dessin vide : rien de créé", () => {
    expect(estDessinVide(modeleVide())).toBe(true);
    expect(estDessinVide(trace)).toBe(false);
    expect(estDessinVide({ ...modeleVide(), prochainId: 2 })).toBe(false);
  });
});
