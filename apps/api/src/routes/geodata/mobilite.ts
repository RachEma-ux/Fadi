import { Router } from "express";
import { z } from "zod";
import { lireDroits, verifierUsage } from "@parcours/geodata-model";
import { espacePersonnel, introuvable, requete } from "../../lib/geodata/acces.js";
import { calculerTrajet, champsEquipement, champsReseau, limiteArcs, SQL_ARCS, SQL_EQUIPEMENT, SQL_NOEUD_DEPART } from "../../lib/geodata/trajets-acces.js";
import { lireSite } from "../../lib/sites/depot.js";
import { coucheConsultable } from "./consultation.js";

export const mobiliteRouter = Router();
const id = z.string().trim().min(1).max(200);
const commun = { equipements: id, code: id };
const entree = z.discriminatedUnion("methode", [
  z.object({ ...commun, methode: z.literal("offre") }),
  z.object({ ...commun, methode: z.literal("directe"), lon: z.number().min(-180).max(180), lat: z.number().min(-90).max(90) }),
  z.object({ ...commun, methode: z.enum(["distance-reseau", "temps-reseau"]), reseau: id, depart: id, mode: z.enum(["marche", "velo", "voiture", "pmr"]),
    site: z.object({ id, revision: z.number().int().positive() }) }),
]);
function qualifiee(c: Record<string, unknown>, champs: readonly string[], type: string) {
  const exposes = c.proprietes_exposees;
  return c.type_geometrie === type && c.qualification === "qualifiee" && !c.synthetique &&
    typeof c.periode === "string" && !!c.periode.trim() && Array.isArray(exposes) && champs.every(k => exposes.includes(k));
}
function trace(c: Record<string, unknown>) {
  return { source: c.source_titre, producteur: c.producteur, version: c.version_id, periode: c.periode, empreinte: c.empreinte };
}

mobiliteRouter.post("/studio05/mobilite", async (req, res) => {
  const saisie = entree.safeParse(req.body);
  if (!saisie.success) { res.status(400).json({ motif: "parametres-invalides" }); return; }
  const p = saisie.data;
  const espace = (await espacePersonnel(req.user!.id)).id;
  const equip = await coucheConsultable(espace, p.equipements);
  if (!equip) return introuvable(res);
  const calculPermis = (c: Record<string, unknown>) => verifierUsage(lireDroits(c.droits), "calcul").ok;
  if (!calculPermis(equip)) { res.status(403).json({ motif: "usage-refuse" }); return; }
  if (!qualifiee(equip, champsEquipement, "point")) { res.json({ motif: "source-inadaptee" }); return; }
  const [e] = await requete(SQL_EQUIPEMENT,
    [p.equipements, p.code, p.methode === "directe" ? p.lon : null, p.methode === "directe" ? p.lat : null]);
  if (!e) return introuvable(res);
  const props = e.proprietes as Record<string, unknown>;
  if (![props.categorie, props.portee_service].every(v => typeof v === "string" && v.trim())) {
    res.json({ motif: "offre-non-documentee" }); return;
  }
  /** Un champ exposé mais vide, ou fait d'espaces, n'est pas documenté : il vaut absence. */
  const expose = (k: string) => (equip.proprietes_exposees as string[]).includes(k) && typeof props[k] === "string" && props[k].trim() ? props[k].trim() : null;
  const offre = { nom: e.nom ?? p.code, categorie: props.categorie, portee: props.portee_service, horaires: expose("horaires"), accessibilite: expose("accessibilite") };
  const sources = [trace(equip)];
  const base = { methode: p.methode, versionMethode: 1, offre, sources };
  if (p.methode === "offre") { res.json(base); return; }
  if (p.methode === "directe") { res.json({ ...base, valeur: e.distance, unite: "m" }); return; }
  const reseau = await coucheConsultable(espace, p.reseau);
  if (!reseau) return introuvable(res);
  if (!calculPermis(reseau)) { res.status(403).json({ motif: "usage-refuse" }); return; }
  sources.push(trace(reseau));
  const requis = p.methode === "temps-reseau" ? [...champsReseau, "duree_s"] : champsReseau;
  if (!qualifiee(reseau, requis, "ligne")) { res.json({ ...base, motif: "source-inadaptee" }); return; }
  const arrivee = expose("noeud_acces");
  if (typeof arrivee !== "string" || expose("couche_reseau") !== p.reseau) { res.json({ ...base, motif: "acces-non-reference" }); return; }
  // Relecture (P2) : le nœud de départ n'est pas libre. Il doit être un nœud du réseau pour ce mode, et le nœud de ce
  // réseau le plus proche de la position du site du contexte de l'étude (site lisible par le compte, révision exacte).
  const site = await lireSite(req.user!.id, p.site.id);
  if (!site) return introuvable(res);
  if (site.revision !== p.site.revision) { res.json({ ...base, motif: "revision-site" }); return; }
  if (!site.position) { res.json({ ...base, motif: "position-site-non-evaluee" }); return; }
  const noeuds = await requete(SQL_NOEUD_DEPART,
    [p.reseau, p.mode, site.position.longitude, site.position.latitude, p.depart]);
  const proche = noeuds[0];
  if (!proche || !proche.depart_present) { res.json({ ...base, mode: p.mode, motif: "depart-hors-reseau" }); return; }
  if (proche.noeud !== p.depart) { res.json({ ...base, mode: p.mode, motif: "depart-non-autorise" }); return; }
  const arcs = await requete(SQL_ARCS, [p.reseau, p.mode, limiteArcs + 1]);
  res.json({ ...base, mode: p.mode, ...calculerTrajet(arcs, p.depart, arrivee, p.mode, p.methode) });
});
