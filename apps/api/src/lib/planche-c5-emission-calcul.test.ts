/**
 * Compute Engine, lot B8.2b : émission C5 régénérée dans un processus séparé. Le vrai processus (source TypeScript, par
 * son lanceur de développement) rend les mêmes octets que `preparerEmissionC5` ; un refus reste motivé ; délai et
 * panne donnent un refus du calcul, jamais un lot ; la sortie est validée (EX-063). Jalon synthétique d'essai.
 */
import { describe, expect, it } from "vitest";
import { creerFeuille, modeleVide, poserJalon, poserRevision, preparerEmissionC5, registreVide } from "@parcours/sandbox-planche-model";
import { avecPlaceDeLecture } from "./lecture-a-part.js";
import { EMISSIONS_PAR_COMPTE, motifSortieEmissionC5, preparerEmissionC5HorsFil } from "./planche-c5-emission-calcul.js";

const date = "2026-12-20T09:10:00.000Z";
function jalon() {
  const f = creerFeuille(modeleVide(), { numero: "A101", nom: "Plan initial" });
  if (!f.ok) throw new Error("feuille");
  const m = poserRevision(f.modele, { indice: "A", statut: "Partagé" }).modele;
  const j = poserJalon(registreVide(), m, { id: "j1", nom: "Premier", date });
  return { m, j };
}
const jeu = { date, sorties: ["pdf", "dxf"], jeu: "Jeu", destinataire: "", schema: "IFC4", georef: false } as const;

describe("B8.2b — émission C5 hors de la boucle de l'API", () => {
  it("le travailleur rend les octets, le nom et les empreintes de preparerEmissionC5", async () => {
    const { m, j } = jalon();
    const attendu = preparerEmissionC5(j.jalon, m, { ...jeu, sorties: [...jeu.sorties] });
    if (!attendu.ok) throw new Error(attendu.motif);
    const r = await preparerEmissionC5HorsFil("compte", { jalon: j.jalon, contenu: j.contenu, jeu });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Buffer.from(r.octets).equals(Buffer.from(attendu.lot.octets))).toBe(true);
    expect({ archive: r.archive, manifeste: r.empreinteManifeste, sha256: r.sha256 }).toEqual({ archive: attendu.lot.archive, manifeste: attendu.lot.empreinteManifeste, sha256: attendu.sha256 });
  }, 60_000);

  it("refus motivé du calcul (jeu vide) rendu tel quel", async () => {
    const { j } = jalon();
    expect(await preparerEmissionC5HorsFil("compte", { jalon: j.jalon, contenu: j.contenu, jeu: { ...jeu, jeu: " " } })).toEqual({ ok: false, motif: "jeu" });
  }, 60_000);

  it("délai dépassé : refus « emission_delai », travailleur arrêté", async () => {
    const { j } = jalon();
    expect(await preparerEmissionC5HorsFil("compte", { jalon: j.jalon, contenu: j.contenu, jeu }, { delaiMs: 1 })).toEqual({ ok: false, motif: "emission_delai" });
  });

  it("travailleur introuvable ou en panne : refus « emission_indisponible »", async () => {
    const { j } = jalon();
    const absent = new URL("./planche-c5-emission-absent.mjs", import.meta.url);
    expect(await preparerEmissionC5HorsFil("compte", { jalon: j.jalon, contenu: j.contenu, jeu }, { cible: absent })).toEqual({ ok: false, motif: "emission_indisponible" });
    const panne = new URL("../testing/planche-c5-panne.mjs", import.meta.url);
    expect(await preparerEmissionC5HorsFil("compte", { jalon: j.jalon, contenu: j.contenu, jeu }, { cible: panne })).toEqual({ ok: false, motif: "emission_indisponible" });
  });

  it("file des émissions : un autre partage du même compte passe après, un autre compte attend son tour ; au-delà de la borne, refus ; la place se libère", async () => {
    const { j } = jalon();
    const e = { jalon: j.jalon, contenu: j.contenu, jeu };
    const nomme = (n: number) => preparerEmissionC5HorsFil("a", { ...e, jeu: { ...jeu, jeu: `Jeu ${n}` } });
    const fins: number[] = [];
    const premier = preparerEmissionC5HorsFil("a", e);
    const suivants = Array.from({ length: EMISSIONS_PAR_COMPTE - 1 }, (_, n) => nomme(n).then((r) => { fins.push(n); return r; }));
    expect(await nomme(99)).toEqual({ ok: false, motif: "emission_indisponible" });
    const autre = preparerEmissionC5HorsFil("b", e);
    expect([(await premier).ok, (await autre).ok, ...(await Promise.all(suivants)).map((r) => r.ok)]).toEqual([true, true, true, true, true]);
    expect(fins).toEqual([0, 1, 2]);
    expect((await preparerEmissionC5HorsFil("a", e)).ok).toBe(true);
  }, 60_000);

  it("le même partage envoyé deux fois à la fois : un seul calcul, le même lot pour les deux ; ensuite, un calcul neuf", async () => {
    const { j } = jalon();
    const e = { jalon: j.jalon, contenu: j.contenu, jeu };
    const [x, y] = await Promise.all([preparerEmissionC5HorsFil("a", e), preparerEmissionC5HorsFil("a", { ...e })]);
    expect(x.ok).toBe(true);
    expect(y).toBe(x);
    const z = await preparerEmissionC5HorsFil("a", e);
    expect(z).toEqual(x);
    expect(z).not.toBe(x);
  }, 60_000);

  it("une lecture de fichier en cours du même compte ne refuse pas un partage", async () => {
    const { j } = jalon();
    let finir!: () => void;
    const lecture = avecPlaceDeLecture("a", (tour) => tour(() => new Promise<string>((r) => { finir = () => r("lue"); })));
    const partage = preparerEmissionC5HorsFil("a", { jalon: j.jalon, contenu: j.contenu, jeu });
    setTimeout(() => finir(), 300);
    expect([await lecture, (await partage).ok]).toEqual(["lue", true]);
  }, 60_000);

  it("une émission en cours ne retient pas une lecture de fichier", async () => {
    const { j } = jalon();
    let emise = false;
    const emission = preparerEmissionC5HorsFil("a", { jalon: j.jalon, contenu: j.contenu, jeu }).finally(() => { emise = true; });
    const avant = await avecPlaceDeLecture("b", (tour) => tour(() => Promise.resolve(emise)));
    expect(avant).toBe(false);
    expect((await emission).ok).toBe(true);
  }, 60_000);

  it("sortie validée : forme, taille, empreintes", () => {
    const ok = { ok: true, octets: new Uint8Array(3), archive: "a.zip", empreinteManifeste: "a".repeat(64), sha256: "b".repeat(64) };
    expect(motifSortieEmissionC5(ok)).toBeNull();
    expect(motifSortieEmissionC5({ ok: false, motif: "jalon" })).toBeNull();
    expect(motifSortieEmissionC5({ ...ok, octets: [1, 2] })).toBe("octets invalides");
    expect(motifSortieEmissionC5({ ...ok, octets: new Uint8Array(5 * 1024 * 1024 + 1) })).toBe("octets invalides");
    expect(motifSortieEmissionC5({ ...ok, sha256: "x" })).toBe("empreinte invalide");
    expect(motifSortieEmissionC5({ ok: false, motif: "" })).toBe("motif invalide");
    expect(motifSortieEmissionC5(null)).toBe("sortie invalide");
  });
});
