/**
 * Compute Engine, lot B8.2b : émission C5 régénérée dans un `worker_threads`. Le vrai travailleur (source TypeScript, par
 * le travailleur de développement) rend les mêmes octets que `preparerEmissionC5` ; un refus reste motivé ; délai et
 * panne donnent un refus du calcul, jamais un lot ; la sortie est validée (EX-063). Jalon synthétique d'essai.
 */
import { describe, expect, it } from "vitest";
import { creerFeuille, modeleVide, poserJalon, poserRevision, preparerEmissionC5, registreVide } from "@parcours/sandbox-planche-model";
import { CALCULS_C5_SIMULTANES_MAX, calculsC5EnCours, motifSortieEmissionC5, preparerEmissionC5HorsFil } from "./planche-c5-emission-calcul.js";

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
    const r = await preparerEmissionC5HorsFil({ jalon: j.jalon, contenu: j.contenu, jeu });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(Buffer.from(r.octets).equals(Buffer.from(attendu.lot.octets))).toBe(true);
    expect({ archive: r.archive, manifeste: r.empreinteManifeste, sha256: r.sha256 }).toEqual({ archive: attendu.lot.archive, manifeste: attendu.lot.empreinteManifeste, sha256: attendu.sha256 });
  }, 60_000);

  it("refus motivé du calcul (jeu vide) rendu tel quel", async () => {
    const { j } = jalon();
    expect(await preparerEmissionC5HorsFil({ jalon: j.jalon, contenu: j.contenu, jeu: { ...jeu, jeu: " " } })).toEqual({ ok: false, motif: "jeu" });
  }, 60_000);

  it("délai dépassé : refus « emission_delai », travailleur arrêté", async () => {
    const { j } = jalon();
    expect(await preparerEmissionC5HorsFil({ jalon: j.jalon, contenu: j.contenu, jeu }, { delaiMs: 1 })).toEqual({ ok: false, motif: "emission_delai" });
  });

  it("travailleur introuvable ou en panne : refus « emission_indisponible »", async () => {
    const { j } = jalon();
    const absent = new URL("./planche-c5-emission-absent.mjs", import.meta.url);
    expect(await preparerEmissionC5HorsFil({ jalon: j.jalon, contenu: j.contenu, jeu }, { cible: absent })).toEqual({ ok: false, motif: "emission_indisponible" });
    const panne = new URL("data:text/javascript,throw new Error('panne')");
    expect(await preparerEmissionC5HorsFil({ jalon: j.jalon, contenu: j.contenu, jeu }, { cible: panne })).toEqual({ ok: false, motif: "emission_indisponible" });
  });

  it("au plus deux calculs simultanés : le troisième est refusé « emission_indisponible », la place se libère ensuite", async () => {
    const { j } = jalon();
    const lent = new URL("data:text/javascript,setInterval(() => {}, 1000)");
    const e = { jalon: j.jalon, contenu: j.contenu, jeu };
    expect(CALCULS_C5_SIMULTANES_MAX).toBe(2);
    const occupes = [preparerEmissionC5HorsFil(e, { cible: lent, delaiMs: 2_000 }), preparerEmissionC5HorsFil(e, { cible: lent, delaiMs: 2_000 })];
    expect(calculsC5EnCours()).toBe(2);
    expect(await preparerEmissionC5HorsFil(e)).toEqual({ ok: false, motif: "emission_indisponible" });
    expect(await Promise.all(occupes)).toEqual([{ ok: false, motif: "emission_delai" }, { ok: false, motif: "emission_delai" }]);
    expect(calculsC5EnCours()).toBe(0);
    const r = await preparerEmissionC5HorsFil(e);
    expect(r.ok).toBe(true);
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
