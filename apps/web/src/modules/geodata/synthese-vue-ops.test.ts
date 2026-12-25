/** C02-184 : la synthèse de la vue ne relit une couche que si sa clé de lecture change. */
import { describe, expect, it } from "vitest";
import { type VueCouche, cleLectureVue, couchesARelire, vuesAvecReponse, vuesEnLecture } from "./synthese-vue-ops";

const E = [0.1, 0.2, 0.3, 0.4];
const ok = (cle: string): VueCouche => ({ cle, etat: "ok", codes: ["a"], total: 1, tronque: false });
const couches = [{ coucheId: "c1", versionId: "v1" }, { coucheId: "c2", versionId: "v2" }];
const cle = (g = 0, e = E) => (k: { versionId: string }) => cleLectureVue(e, k.versionId, g);

describe("C02-184 · synthèse de la vue", () => {
  it("même emprise, même version, même génération : aucune couche « ok » n'est relue ni repassée en chargement", () => {
    const vues = new Map([["c1", ok(cle()(couches[0]!))], ["c2", ok(cle()(couches[1]!))]]);
    expect(couchesARelire(vues, couches, cle())).toEqual([]);
    const apres = vuesEnLecture(vues, couches, new Map());
    expect([...apres.values()].map((v) => v.etat)).toEqual(["ok", "ok"]);
  });

  it("l'emprise, la version ou les données changent : la couche est relue ; une erreur se relit", () => {
    const vues = new Map<string, VueCouche>([["c1", ok(cle()(couches[0]!))], ["c2", { ...ok(cle()(couches[1]!)), etat: "erreur" }]]);
    expect(couchesARelire(vues, couches, cle()).map((k) => k.coucheId)).toEqual(["c2"]);
    expect(couchesARelire(vues, couches, cle(1)).map((k) => k.coucheId)).toEqual(["c1", "c2"]);
    expect(couchesARelire(vues, couches, cle(0, [0.1, 0.2, 0.3, 0.41])).length).toBe(2);
    expect(couchesARelire(vues, [{ coucheId: "c1", versionId: "v9" }], cle())).toHaveLength(1);
  });

  it("une couche en lecture pour la même clé n'est pas relancée ; une réponse dépassée est ignorée", () => {
    const k1 = cle()(couches[0]!);
    const enCours = vuesEnLecture(new Map(), couches.slice(0, 1), new Map([["c1", k1]]));
    expect(enCours.get("c1")?.etat).toBe("chargement");
    expect(couchesARelire(enCours, couches.slice(0, 1), cle())).toEqual([]);
    expect(vuesAvecReponse(enCours, "c1", ok("autre")).get("c1")?.etat).toBe("chargement");
    expect(vuesAvecReponse(enCours, "c1", ok(k1)).get("c1")?.etat).toBe("ok");
  });

  it("une couche qui n'est plus montrée disparaît ; le dernier résultat reste affiché pendant la relecture", () => {
    const vues = new Map([["c1", ok("x")], ["c2", ok("y")]]);
    const apres = vuesEnLecture(vues, couches.slice(0, 1), new Map([["c1", "z"]]));
    expect([...apres.keys()]).toEqual(["c1"]);
    expect(apres.get("c1")).toMatchObject({ cle: "z", etat: "chargement", codes: ["a"], total: 1 });
  });
});
