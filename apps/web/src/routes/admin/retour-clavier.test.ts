import { describe, expect, it } from "vitest";
import { focusARendre } from "./retour-clavier";

describe("retour du clavier après une décision", () => {
  const body = {} as HTMLElement;
  const element = () => ({ ownerDocument: { body } }) as unknown as Element;
  const corps = Object.assign(body, { ownerDocument: { body } }) as unknown as Element;
  const dedans = element(), ailleurs = element();
  const detail = { contains: (n: Node) => n === (dedans as unknown as Node) } as unknown as Element;

  it("rend le focus perdu ou resté dans le détail", () => {
    for (const actif of [null, corps, dedans]) expect(focusARendre(actif, detail)).toBe(true);
  });

  it("ne le reprend pas à qui est déjà allé ailleurs", () => {
    expect(focusARendre(ailleurs, detail)).toBe(false);
    expect(focusARendre(ailleurs, null)).toBe(false);
  });
});
