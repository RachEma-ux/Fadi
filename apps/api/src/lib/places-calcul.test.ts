import { describe, expect, it } from "vitest";
import { avecPlaceDeCalcul, occupationCalcul, PLACES_CALCUL } from "./places-calcul.js";

/** Calcul qui dure jusqu'à ce que l'essai le termine. */
function calcul() {
  let finir!: () => void, echouer!: () => void;
  const fin = new Promise<string>((oui, non) => { finir = () => oui("fait"); echouer = () => non(new Error("panne")); });
  const etat = { commence: false };
  return { etat, finir, echouer, faire: () => { etat.commence = true; return fin; } };
}
const tours = () => new Promise((r) => { setTimeout(r, 5); });
const LIBRE = { enCours: 0, enAttente: 0 };

describe("places de calcul de l'API", () => {
  it("jamais plus de calculs que de places, servis dans l'ordre", async () => {
    const c = Array.from({ length: PLACES_CALCUL + 3 }, calcul);
    const issues = c.map((x) => avecPlaceDeCalcul(x.faire));
    expect(c.map((x) => x.etat.commence)).toEqual([true, true, false, false, false]);
    c[1]!.finir();
    await issues[1];
    await tours();
    expect(c.map((x) => x.etat.commence)).toEqual([true, true, true, false, false]);
    expect(occupationCalcul()).toEqual({ enCours: PLACES_CALCUL, enAttente: 2 });
    for (const x of c) x.finir();
    expect(await Promise.all(issues)).toEqual(Array(c.length).fill("fait"));
    expect(occupationCalcul()).toEqual(LIBRE);
  });

  it("une panne rend sa place ; une demande abandonnée ou trop longtemps en attente ne commence jamais", async () => {
    const [a, b, abandonne, tardif, suivant] = Array.from({ length: 5 }, calcul) as [ReturnType<typeof calcul>, ReturnType<typeof calcul>, ReturnType<typeof calcul>, ReturnType<typeof calcul>, ReturnType<typeof calcul>];
    const arret = new AbortController();
    const enPanne = avecPlaceDeCalcul(a.faire);
    const long = avecPlaceDeCalcul(b.faire);
    const annulee = avecPlaceDeCalcul(abandonne.faire, { signal: arret.signal });
    const expiree = avecPlaceDeCalcul(tardif.faire, { attenteMs: 1 });
    const servie = avecPlaceDeCalcul(suivant.faire);
    arret.abort();
    expect(await annulee).toBeNull();
    expect(await expiree).toBeNull();
    expect(await avecPlaceDeCalcul(abandonne.faire, { signal: arret.signal })).toBeNull();
    expect(suivant.etat.commence).toBe(false);
    a.echouer();
    await expect(enPanne).rejects.toThrow("panne");
    await tours();
    expect(suivant.etat.commence).toBe(true);
    // Annuler après le début ne rend pas la place d'un autre : c'est le calcul qui s'arrête.
    b.finir(); suivant.finir();
    await Promise.all([long, servie]);
    expect([abandonne.etat.commence, tardif.etat.commence]).toEqual([false, false]);
    expect(occupationCalcul()).toEqual(LIBRE);
  });

  it("un calcul bref dont l'échéance court n'attend pas, et les autres l'attendent", async () => {
    const pleins = Array.from({ length: PLACES_CALCUL }, calcul);
    const bref = calcul(), suivant = calcul();
    const issues = pleins.map((x) => avecPlaceDeCalcul(x.faire));
    const immediate = avecPlaceDeCalcul(bref.faire, { sansAttendre: true });
    const apres = avecPlaceDeCalcul(suivant.faire);
    expect(bref.etat.commence).toBe(true);
    pleins[0]!.finir();
    await issues[0];
    await tours();
    expect(suivant.etat.commence).toBe(false);
    bref.finir();
    await immediate;
    await tours();
    expect(suivant.etat.commence).toBe(true);
    pleins[1]!.finir(); suivant.finir();
    await Promise.all([...issues, apres]);
    expect(occupationCalcul()).toEqual(LIBRE);
  });
});
