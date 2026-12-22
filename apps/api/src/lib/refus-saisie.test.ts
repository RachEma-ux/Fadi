import { describe, expect, it } from "vitest";
import { z } from "zod";
import { RAISONS_MAX, refusSaisie } from "./refus-saisie.js";

const lire = (s: z.ZodType, v: unknown) => { const r = s.safeParse(v); if (r.success) throw new Error("refus attendu"); return refusSaisie(r.error); };

describe("refus d'une saisie Studio", () => {
  it("dit chaque raison en français, avec le chemin du champ, et garde details", () => {
    const s = z.object({ nom: z.string().max(5), note: z.string().min(1), n: z.number().min(2), p: z.number().positive(), l: z.array(z.string()).max(1), c: z.enum(["a"]), f: z.string().regex(/^x$/), o: z.object({ x: z.number() }), absent: z.string() }).strict();
    const r = lire(s, { nom: "abcdef", note: "", n: 1, p: 0, l: ["a", "b"], c: "z", f: "y", o: { x: Number.NaN }, intrus: 1 });
    expect(r.error).toBe("invalid_input");
    expect(r.details.fieldErrors["nom"]).toHaveLength(1);
    expect(Object.fromEntries(r.raisons.map((x) => [x.chemin, x.raison]))).toEqual({
      nom: "5 caractères au plus.", note: "Valeur obligatoire.", n: "Valeur minimale : 2.", p: "Valeur supérieure à 0 attendue.", l: "Un seul élément au plus.",
      c: "Choix non reconnu.", f: "Format non reconnu.", "o.x": "Nombre attendu.", absent: "Valeur obligatoire.", "": "Champ non reconnu.",
    });
  });
  it("garde la phrase écrite par une règle de Fadi", () => {
const s = z.object({ debut: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "Date ISO 8601 attendue."), corps: z.string().trim().min(1, "Commentaire vide"), id: z.string().refine(() => false, { message: "identifiant non vide attendu" }) });
    const r = lire(s, { debut: "demain", corps: " ", id: "x" });
    expect(r.raisons).toEqual([{ chemin: "debut", raison: "Date ISO 8601 attendue." }, { chemin: "corps", raison: "Commentaire vide." }, { chemin: "id", raison: "Identifiant non vide attendu." }]);
  });
  it("mène jusqu'au champ d'une saisie imbriquée", () => {
    const r = lire(z.object({ definition: z.object({ niveau: z.object({ z: z.number().finite() }) }) }), { definition: { niveau: { z: null } } });
    expect(r.raisons).toEqual([{ chemin: "definition.niveau.z", raison: "Nombre attendu." }]);
  });
  it("borne la liste et ne répète aucune valeur saisie", () => {
    const secret = "valeur-tapee";
    const r = lire(z.array(z.enum(["a"])), Array.from({ length: 60 }, () => secret));
    expect(r.raisons).toHaveLength(RAISONS_MAX);
    expect(JSON.stringify(r)).not.toContain(secret);
  });
});
