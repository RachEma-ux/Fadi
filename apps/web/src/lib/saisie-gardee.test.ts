import { describe, expect, it, vi } from "vitest";
import { EcartServeur, SaisieGardee, UnSeulEnvoi, memeContenu, oublierSaisies, saisiePour, viderSiInchange } from "./saisie-gardee";

/** Réponse commandée par l'essai : aucune attente fixe. */
function reponse<T>() {
  let rendre!: (v: T) => void, refuser!: (e: unknown) => void;
  const promesse = new Promise<T>((a, b) => { rendre = a; refuser = b; });
  return { promesse, rendre, refuser };
}
const tour = () => new Promise<void>((r) => setTimeout(r, 0));

describe("saisie gardée pendant l'enregistrement", () => {
  it("garde ce qui est tapé pendant l'envoi, puis l'envoie fondé sur la valeur enregistrée", async () => {
    const s = new SaisieGardee("");
    const r = reponse<string>();
    s.taper("Zone I");
    const fin = s.soumettre("Zone I", () => r.promesse);
    s.taper("Zone I secteur 5");
    s.recevoir("Zone I"); // l'écran relit le serveur avant la fin de l'envoi
    expect(s.etat().saisie).toBe("Zone I secteur 5");
    r.rendre("Zone I");
    await fin;
    expect(s.etat()).toMatchObject({ saisie: "Zone I secteur 5", base: "Zone I", autre: null, echec: false });
    const second = vi.fn(async () => "Zone I secteur 5");
    await s.soumettre("Zone I secteur 5", second);
    expect(second).toHaveBeenCalledWith("Zone I");
    expect(s.propre()).toBe(true);
  });

  it("reprend la forme du serveur si rien n'a changé depuis l'envoi", async () => {
    const s = new SaisieGardee("");
    s.taper("1,50");
    await s.soumettre("1.5", async () => "1.5");
    expect(s.etat().saisie).toBe("1.5");
  });

  it("deux validations pendant un envoi partent l'une après l'autre, chacune sur la précédente", async () => {
    const s = new SaisieGardee("a");
    const r1 = reponse<string>(), bases: string[] = [];
    s.taper("b");
    const f1 = s.soumettre("b", (base) => { bases.push(base); return r1.promesse; });
    s.taper("c");
    const f2 = s.soumettre("c", async (base) => { bases.push(base); return "c"; });
    await tour();
    expect(bases).toEqual(["a"]);
    r1.rendre("b");
    await Promise.all([f1, f2]);
    expect(bases).toEqual(["a", "b"]);
    expect(s.etat()).toMatchObject({ saisie: "c", base: "c", envois: [] });
  });

  it("une file extérieure reçoit aussitôt les deux envois, le second fondé sur le premier", async () => {
    const s = new SaisieGardee("a");
    const r1 = reponse<string>(), r2 = reponse<string>(), bases: string[] = [];
    s.taper("b");
    const f1 = s.soumettre("b", (base) => { bases.push(base); return r1.promesse; }, { file: true });
    s.taper("c");
    const f2 = s.soumettre("c", (base) => { bases.push(base); return r2.promesse; }, { file: true });
    expect(bases).toEqual(["a", "b"]);
    r1.rendre("b"); await f1;
    expect(s.etat().saisie).toBe("c");
    r2.rendre("c"); await f2;
    expect(s.propre()).toBe(true);
  });

  it("revenir au texte d'origine pendant l'envoi est une modification : il part aussi", async () => {
    const s = new SaisieGardee("a");
    const r = reponse<string>(), second = vi.fn(async () => "a");
    s.taper("b");
    const f1 = s.soumettre("b", () => r.promesse);
    s.taper("a");
    const f2 = s.soumettre("a", second);
    r.rendre("b");
    await Promise.all([f1, f2]);
    expect(second).toHaveBeenCalledWith("b");
    expect(s.etat().saisie).toBe("a");
  });

  it("un échec garde la saisie, le dit, et valider de nouveau renvoie", async () => {
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", async () => { throw new Error("500"); });
    expect(s.etat()).toMatchObject({ saisie: "b", base: "a", echec: true });
    const second = vi.fn(async () => "b");
    await s.soumettre("b", second);
    expect(second).toHaveBeenCalledWith("a");
    expect(s.etat()).toMatchObject({ saisie: "b", echec: false });
  });

  it("après un échec, l'envoi suivant se fonde sur ce que le serveur porte vraiment", async () => {
    const s = new SaisieGardee("a");
    const r = reponse<string>(), second = vi.fn(async () => "c");
    s.taper("b");
    const f1 = s.soumettre("b", () => r.promesse);
    s.taper("c");
    const f2 = s.soumettre("c", second);
    r.refuser(new Error("500"));
    await Promise.all([f1, f2]);
    expect(second).toHaveBeenCalledWith("a");
    expect(s.etat()).toMatchObject({ saisie: "c", echec: false });
  });

  it("la valeur d'un autre membre remplace un champ intact, et se montre à côté d'une saisie en cours", () => {
    const intact = new SaisieGardee("a");
    intact.recevoir("x");
    expect(intact.etat()).toMatchObject({ saisie: "x", autre: null });
    const enCours = new SaisieGardee("a");
    enCours.taper("ma saisie");
    enCours.recevoir("x");
    expect(enCours.etat()).toMatchObject({ saisie: "ma saisie", autre: { valeur: "x" } });
    enCours.recevoir("ma saisie");
    expect(enCours.etat()).toMatchObject({ saisie: "ma saisie", autre: null });
  });

  it("un refus montre la valeur du serveur et garde la saisie ; valider ensuite la remplace en connaissance de cause", async () => {
    const s = new SaisieGardee("a");
    s.taper("b");
    await s.soumettre("b", async () => { throw new EcartServeur("x"); });
    expect(s.etat()).toMatchObject({ saisie: "b", autre: { valeur: "x" } });
    const second = vi.fn(async () => "b");
    await s.soumettre("b", second);
    expect(second).toHaveBeenCalledWith("x");
  });

  it("un refus déjà consigné ailleurs rend le champ au serveur, sauf s'il a changé depuis l'envoi", async () => {
    const intact = new SaisieGardee("a");
    intact.taper("b");
    await intact.soumettre("b", async () => { throw new EcartServeur("x", true); });
    expect(intact.etat()).toMatchObject({ saisie: "x", base: "x" });
    const modifie = new SaisieGardee("a");
    modifie.taper("b");
    const r = reponse<string>();
    const fin = modifie.soumettre("b", () => r.promesse);
    modifie.taper("b suite");
    r.refuser(new EcartServeur("x", true));
    await fin;
    expect(modifie.etat()).toMatchObject({ saisie: "b suite", autre: { valeur: "x" } });
  });

  it("un écran en retard sur la réponse ne ramène pas l'ancienne valeur", async () => {
    const s = new SaisieGardee({ nom: "a" }, memeContenu);
    s.taper({ nom: "b" });
    await s.soumettre({ nom: "b" }, async () => ({ nom: "b" }));
    s.recevoir({ nom: "a" }); // même valeur que celle déjà affichée, nouvel objet
    expect(s.etat().saisie).toEqual({ nom: "b" });
    s.recevoir({ nom: "b" });
    expect(s.etat()).toMatchObject({ saisie: { nom: "b" }, autre: null });
  });

  it("une valeur inchangée n'est pas envoyée", async () => {
    const s = new SaisieGardee("a"), envoi = vi.fn(async () => "a");
    await s.soumettre("a", envoi);
    expect(envoi).not.toHaveBeenCalled();
  });

  it("une saisie non enregistrée est retrouvée à la réouverture de l'écran, puis oubliée à la déconnexion", () => {
    const s = saisiePour("projet:champ", "a");
    s.taper("b");
    expect(saisiePour("projet:champ", "a")).toBe(s);
    expect(saisiePour("projet:autre", "a")).not.toBe(s);
    oublierSaisies();
    expect(saisiePour("projet:champ", "a").etat().saisie).toBe("a");
  });
});

describe("champ vidé après l'envoi", () => {
  it("se vide s'il contient encore le texte envoyé, garde le message suivant sinon", () => {
    expect(viderSiInchange("Premier")("Premier ")).toBe("");
    expect(viderSiInchange("Premier")("Second")).toBe("Second");
  });
});

describe("un seul envoi à la fois", () => {
  it("un double clic n'envoie qu'une demande", async () => {
    const r = reponse<string>(), envoi = vi.fn(() => r.promesse), etats: boolean[] = [];
    const v = new UnSeulEnvoi((x) => etats.push(x));
    const premier = v.lancer({ nom: "z" }, envoi);
    expect(await v.lancer({ nom: "z" }, envoi)).toBeUndefined();
    r.rendre("ok");
    expect(await premier).toBe("ok");
    expect(envoi).toHaveBeenCalledTimes(1);
    expect(etats).toEqual([true, false]);
  });
  it("la même demande après un échec garde sa clé ; un autre contenu, ou la suivante après un succès, en reçoit une nouvelle", async () => {
    let n = 0;
    const cles: string[] = [], v = new UnSeulEnvoi(undefined, () => `cle-${++n}`);
    const echec = async (c: string) => { cles.push(c); throw new Error("réseau"); };
    const succes = async (c: string) => { cles.push(c); };
    await expect(v.lancer("a", echec)).rejects.toThrow("réseau");
    await v.lancer("a", succes);
    await v.lancer("a", succes);
    await expect(v.lancer("b", echec)).rejects.toThrow();
    await v.lancer("c", succes);
    expect(cles).toEqual(["cle-1", "cle-1", "cle-2", "cle-3", "cle-4"]);
  });
});
