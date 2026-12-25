import express from "express";

/**
 * X-164 : un contour va jusqu'à 10 000 sommets, soit environ 640 ko en GeoJSON avec toutes ses décimales et une altitude.
 * La limite générale de 256 ko (app.ts) le refusait avant que la route ne le lise. Les routes qui reçoivent un contour
 * lisent donc leur corps elles-mêmes, une fois le compte vérifié ; elles sont nommées par `CHEMINS_CONTOUR`.
 */
export const OCTETS_CONTOUR_MAX = 1024 * 1024;
export const corpsContour: ReturnType<typeof express.json> = express.json({ limit: OCTETS_CONTOUR_MAX });

const CHEMINS_CONTOUR = /^\/geodata\/api\/(?:zones(?:\/[^/]+)?|decoupages\/zones|admin\/versions\/[^/]+\/publier)$/;
export const recoitUnContour = (chemin: string): boolean => CHEMINS_CONTOUR.test(chemin);
