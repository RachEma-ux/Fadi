import { describe, expect, it } from "vitest";
import { creerCalculs } from "./calculs";
import { ErreurGeoData } from "./client";

/** Lecture tenue à la main : elle répond quand l'essai le décide, même après son arrêt. */
function tenue<T>() {
  let repondre!: (v: T) => void, refuser!: (e: unknown) => void, signal!: AbortSignal;
  const reponse = new Promise<T>((r, x) => { repondre = r; refuser = x; });
  return { lire: (s: AbortSignal) => { signal = s; return reponse; }, repondre: (v: T) => repondre(v), refuser: (e: unknown) => refuser(e), get arretee() { return signal?.aborted ?? null; } };
}

describe("lectures calculées de GeoData", () => {
  it("une demande remplacée est arrêtée ; sa réponse tardive ne remplace jamais la dernière", async () => {
    const c = creerCalculs(), a = tenue<string>(), b = tenue<string>();
    const affiche: string[] = [];
    const suivre = (x: ReturnType<typeof c.lancer<string>>) => x.issue.then((i) => { if (i.etat === "ok") affiche.push(i.valeur); return i.etat; });
    const premiere = suivre(c.lancer("profil", a.lire)), seconde = suivre(c.lancer("profil", b.lire));
    expect([a.arretee, b.arretee]).toEqual([true, false]);
    b.repondre("nouveau");
    expect(await seconde).toBe("ok");
    a.repondre("ancien");
    expect(await premiere).toBe("ecartee");
    expect(affiche).toEqual(["nouveau"]);
    expect(c.etat()).toEqual({ enCours: 0, enFile: 0 });
  });

  it("annuler rend la place tout de suite : la demande en attente part", async () => {
    const c = creerCalculs(), longues = Array.from({ length: 4 }, () => tenue<number>()), suivante = tenue<number>();
    const lancees = longues.map((l, i) => c.lancer("k" + i, l.lire));
    const attente = c.lancer("k9", suivante.lire);
    expect(c.etat()).toEqual({ enCours: 4, enFile: 1 });
    expect(suivante.arretee).toBeNull();
    lancees[0]!.annuler();
    expect(c.etat()).toEqual({ enCours: 4, enFile: 0 });
    expect([longues[0]!.arretee, suivante.arretee]).toEqual([true, false]);
    suivante.repondre(9);
    expect(await attente.issue).toEqual({ etat: "ok", valeur: 9 });
    expect(await lancees[0]!.issue).toEqual({ etat: "ecartee" });
  });

  it("annulée avant d'être partie, une demande n'appelle jamais le serveur", async () => {
    const c = creerCalculs(), longues = Array.from({ length: 4 }, () => tenue<number>()), jamais = tenue<number>();
    longues.forEach((l, i) => c.lancer("k" + i, l.lire));
    c.lancer("compte", jamais.lire);
    c.annuler("compte");
    longues.forEach((l) => l.repondre(1));
    await Promise.resolve();
    expect(jamais.arretee).toBeNull();
  });

  it("les lectures de fond laissent une place à un geste", () => {
    const c = creerCalculs(), fond = Array.from({ length: 5 }, () => tenue<number>()), geste = tenue<number>();
    fond.forEach((l, i) => c.lancer("vue" + i, l.lire, { classe: "fond" }));
    expect(c.etat()).toEqual({ enCours: 3, enFile: 2 });
    c.lancer("point", geste.lire);
    expect(geste.arretee).toBe(false);
  });

  it("un refus garde son statut ; un délai dépassé se dit et arrête la lecture", async () => {
    const c = creerCalculs(), refus = new ErreurGeoData(429, "debit", "Trop de demandes."), a = tenue<number>(), lente = tenue<number>();
    const x = c.lancer("a", a.lire);
    a.refuser(refus);
    expect(await x.issue).toEqual({ etat: "erreur", erreur: refus });
    const i = await c.lancer("b", lente.lire, { delaiMs: 5 }).issue;
    expect(i.etat === "erreur" && (i.erreur as ErreurGeoData).code).toBe("delai");
    expect(lente.arretee).toBe(true);
    expect(c.etat()).toEqual({ enCours: 0, enFile: 0 });
  });
});
