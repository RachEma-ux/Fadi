/** G1-015 : portée privée explicite dans la demande de plan, aucun repli en portée commune après un refus. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { demandePlan, envoyerPlan } from "./PlansAcquisition";

const base = { source: "s1", cible: { type: "terrain", fiche: "fiche-essai" }, modalite: "permanent", aLaDemande: false, budget: { octets: 10, requetes: 1 } };

describe("G1-015 · plan d'acquisition", () => {
  it("la portée part toujours dans la demande, privée comme commune", () => {
    expect(demandePlan({ ...base, portee: "privee" })).toMatchObject({ portee: "privee" });
    expect(demandePlan({ ...base, portee: "commune" })).toMatchObject({ portee: "commune" });
    expect(Object.hasOwn(demandePlan({ ...base, portee: "privee" }), "portee")).toBe(true);
  });

  it("un refus du serveur n'entraîne aucun second envoi, jamais en portée commune", async () => {
    const creer = vi.fn().mockRejectedValue(new Error("refus"));
    await expect(envoyerPlan(creer, demandePlan({ ...base, portee: "privee" }))).rejects.toThrow("refus");
    expect(creer).toHaveBeenCalledTimes(1);
    expect(creer.mock.calls[0]![0]).toMatchObject({ portee: "privee" });
    expect(creer.mock.calls.some((c) => (c[0] as { portee?: string }).portee === "commune")).toBe(false);
  });

  it("le formulaire propose la portée, « Donnée privée » par défaut", async () => {
    const { PlansAcquisition } = await import("./PlansAcquisition");
    // Fermé au départ : un seul bouton ; la portée est dans le formulaire ouvert (vérifié par le code source du panneau).
    expect(renderToStaticMarkup(createElement(PlansAcquisition, { source: "s1" }))).toContain("data-gd-plan-preparer");
    const source = await import("node:fs").then((fs) => fs.readFileSync(new URL("./PlansAcquisition.tsx", import.meta.url), "utf8"));
    expect(source).toMatch(/useState<PorteeDonnee>\("privee"\)/);
    expect(source).toContain("data-gd-plan-portee");
  });
});
