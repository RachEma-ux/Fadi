import { describe, expect, it } from "vitest";
import { essayerWorkerModule, type ConstructeurWorker } from "./worker-module";

/** Faux constructeurs : un navigateur récent lit `type`, un ancien l'ignore, un autre refuse la construction. */
function constructeur(comportement: "lit" | "ignore" | "refuse", journal: string[]): ConstructeurWorker {
  return class {
    constructor(_url: string | URL, options?: WorkerOptions) {
      if (comportement === "refuse") { void options?.type; throw new TypeError("module workers non pris en charge"); }
      if (comportement === "lit") journal.push(`type=${options?.type}`);
    }
    terminate() { journal.push("terminate"); }
  };
}

describe("Worker module : détection au départ (B8.2c-R)", () => {
  it("navigateur qui lit l'option type : oui, et le Worker d'essai est arrêté", () => {
    const j: string[] = [];
    expect(essayerWorkerModule(constructeur("lit", j))).toBe(true);
    expect(j).toEqual(["type=module", "terminate"]);
  });
  it("navigateur qui ignore l'option type (Chrome < 80, Safari < 15) : non", () => {
    const j: string[] = [];
    expect(essayerWorkerModule(constructeur("ignore", j))).toBe(false);
    expect(j).toEqual(["terminate"]);
  });
  it("navigateur qui refuse la construction (Firefox < 114) : non", () => {
    expect(essayerWorkerModule(constructeur("refuse", []))).toBe(false);
  });
  it("sans Worker : non", () => {
    expect(essayerWorkerModule(undefined)).toBe(false);
  });
});
