import { expect, it } from "vitest";
import { verifierRecuProfil, versionDuProfil } from "./services.js";

it("lie le reçu au produit, à la version, aux droits et à chaque point hors lacune", () => {
  const v = versionDuProfil({ versionId: "mnt", empreinte: "a".repeat(64) });
  const a = { lon: 1, lat: 45, altitude: 0, source: "mnt" };
  const b = { ...a, lon: 2, altitude: 1 };
  const recu = { ...v, droits: { consultation: "autorise", calcul: "autorise" }, echantillons: [a,b] };
  const r = { points: [a,{ ...a, altitude: null, source: null },b], sources: [{ versionId: "mnt", produit: "MNT" }], recu };
  expect(() => verifierRecuProfil(r,v,"MNT")).not.toThrow();
  for (const faux of [null, { ...recu, droits: { calcul: "inconnu" } }, { ...recu, versionId: "autre" },
    { ...recu, empreinte: "b".repeat(64) }, { ...recu, echantillons: [b,a] }, { ...recu, echantillons: [a] }])
    expect(() => verifierRecuProfil({ ...r, recu:faux },v,"MNT")).toThrow();
  expect(() => verifierRecuProfil(r,v,"MNS")).toThrow();
  expect(() => versionDuProfil({ versionId: "seule" })).toThrow();
  // Ligne entièrement hors couverture : reçu vide admis, jamais avec une altitude ni sans point.
  const lacunes = r.points.map(p => ({ ...p, altitude: null, source: null }));
  const vide = { ...recu, echantillons: [] };
  expect(() => verifierRecuProfil({ ...r, points: lacunes, recu: vide },v,"MNT")).not.toThrow();
  expect(() => verifierRecuProfil({ ...r, recu: vide },v,"MNT")).toThrow();
  expect(() => verifierRecuProfil({ ...r, points: [], recu: vide },v,"MNT")).toThrow();
});
