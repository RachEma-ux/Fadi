import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express from "express";
import { expect, it } from "vitest";
import { corpsContour, OCTETS_CONTOUR_MAX, recoitUnContour } from "./corps-contour.js";

it("X-164 : seules les routes qui reçoivent un contour lisent leur corps elles-mêmes", () => {
  for (const c of ["zones", "zones/gdzone-1", "decoupages/zones", "admin/versions/v1/publier"]) expect(recoitUnContour(`/geodata/api/${c}`), c).toBe(true);
  for (const c of ["zones/gdzone-1/archiver", "decoupages", "decoupages/relire", "analyses", "admin/versions/v1/retirer", "terrain/versions/v1/publier"])
    expect(recoitUnContour(`/geodata/api/${c}`), c).toBe(false);
  expect(recoitUnContour("/projects/geodata/api/zones")).toBe(false);
});

it("X-164 : 10 000 sommets passent la lecture du corps, au-delà de 1 Mo la demande est refusée (413)", async () => {
  const serveur = express().post("/", corpsContour, (req, res) => { res.json({ sommets: (req.body as { c: unknown[] }).c.length }); })
    .use((e: { status?: number }, _req: express.Request, res: express.Response, _next: express.NextFunction) => { res.status(e.status ?? 500).end(); })
    .listen(0, "127.0.0.1");
  await once(serveur, "listening");
  const envoyer = (body: string) => fetch(`http://127.0.0.1:${(serveur.address() as AddressInfo).port}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
  try {
    const plein = JSON.stringify({ c: Array.from({ length: 10_000 }, (_, i) => [-7.123456789012345 - i * 1e-7, 33.12345678901234 + i * 1e-7, 1234.567890123456]) });
    expect(plein.length).toBeGreaterThan(256 * 1024);
    const r = await envoyer(plein);
    expect([r.status, await r.json()]).toEqual([200, { sommets: 10_000 }]);
    expect((await envoyer(JSON.stringify({ c: "x".repeat(OCTETS_CONTOUR_MAX) }))).status).toBe(413);
  } finally { serveur.close(); }
});
