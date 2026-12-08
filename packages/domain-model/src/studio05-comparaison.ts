import { z } from "zod";

export interface Regle { poids: number; sens: "croissant" | "decroissant"; minimum: number | null }
export interface Variante { id: string; valeurs: (number | null)[] }

export function classer(variantes: Variante[], regles: Regle[]) {
  const poidsCorrects = regles.length > 0 && regles.every(r => Number.isFinite(r.poids) && r.poids >= 0 && r.poids <= 100)
    && regles.reduce((n, r) => n + r.poids, 0) === 100;
  return variantes.map(v => {
    const contributions: number[] = [];
    let motif = poidsCorrects ? "" : "Le total des poids doit atteindre 100.";
    regles.forEach((r, i) => {
      if (r.minimum !== null && (!Number.isFinite(r.minimum) || r.minimum < 0 || r.minimum > 100)) {
        motif = "Seuil impératif hors de la plage 0 à 100.";
        return;
      }
      if (r.poids === 0 && r.minimum === null) { contributions.push(0); return; }
      const valeur = v.valeurs[i];
      if (valeur == null || !Number.isFinite(valeur) || valeur < 0 || valeur > 100) {
        motif ||= "Mesure requise indisponible.";
        return;
      }
      const normalisee = r.sens === "croissant" ? valeur : 100 - valeur;
      if (r.minimum !== null && normalisee < r.minimum) motif = "Contrainte impérative non satisfaite.";
      contributions.push(normalisee * r.poids / 100);
    });
    return { id: v.id, motif, contributions, score: motif ? null : contributions.reduce((n, x) => n + x, 0) };
  }).sort((a,b) => (b.score ?? -1) - (a.score ?? -1) || a.id.localeCompare(b.id));
}

export function sensibilite(variantes: Variante[], regles: Regle[]) {
  const tete = (rr: Regle[]) => {
    const eligibles = classer(variantes,rr).filter(v => v.score !== null);
    return eligibles.filter(v => Math.abs(v.score! - eligibles[0]!.score!) < 1e-9).map(v => v.id).sort().join(", ");
  };
  const avant = tete(regles);
  if (!avant) return [];
  const changements = [];
  for (const [i, source] of regles.entries()) {
    for (const [j, cible] of regles.entries()) {
      if (i === j || source.poids < 5 || cible.poids > 95) continue;
      const rr = regles.map((r,k) => ({ ...r, poids: r.poids + (k === i ? -5 : k === j ? 5 : 0) }));
      const apres = tete(rr);
      if (avant !== apres) changements.push({ i, j, avant, apres });
    }
  }
  return changements;
}

const id = z.string().min(1).max(160);
const pourcentage = z.number().min(0).max(100);
const zoneSchema = z.strictObject({ id, revision: z.int().positive() });
const coucheSchema = z.strictObject({ id, version: id });
const critereSchema = z.strictObject({
  couche: coucheSchema.nullable(), sens: z.enum(["croissant","decroissant"]), minimum: pourcentage.nullable(),
});
const mesureSchema = z.strictObject({
  scenario: z.int().min(0).max(2), critere: z.int().min(0).max(3),
  zone: zoneSchema, couche: coucheSchema, sourceId: id, empreinte: id, periode: z.string().max(2000).nullable(),
  repere: z.literal("EPSG:6933"), valeur: pourcentage, surfaceM2: z.number().positive(),
});
const scoreSchema = z.strictObject({
  id: z.enum(["A","B","C"]), score: pourcentage.nullable(), motif: z.string().max(180),
  contributions: z.array(pourcentage).max(4),
});
export const LectureComparaisonSchema = z.strictObject({
  format: z.literal("studio05.lecture-comparaison/1"), methode: z.literal("emprise-couche-sur-perimetre/1"),
  poids: z.array(z.int().min(0).max(100)).length(4), mesures: z.array(mesureSchema).min(1).max(12),
  scores: z.array(scoreSchema).min(2).max(3),
});
export type LectureComparaison = z.infer<typeof LectureComparaisonSchema>;
export const ComparaisonEtudeSchema = z.strictObject({
  format: z.literal("studio05.comparaison-emprises/1"), scenarios: z.array(zoneSchema.nullable()).length(3),
  criteres: z.array(critereSchema).length(4), lecture: LectureComparaisonSchema.optional(),
}).superRefine((d,ctx) => {
  const ids = d.scenarios.flatMap(s => s ? [s.id] : []);
  if (new Set(ids).size !== ids.length) ctx.addIssue({code:"custom", message:"Périmètre dupliqué."});
  const l = d.lecture;
  if (!l) return;
  const couples = new Set<string>();
  for (const m of l.mesures) {
    const s=d.scenarios[m.scenario], c=d.criteres[m.critere]?.couche;
    const cle=m.scenario+"-"+m.critere;
    if (couples.has(cle) || !s || s.id!==m.zone.id || s.revision!==m.zone.revision ||
        !c || c.id!==m.couche.id || c.version!==m.couche.version)
      ctx.addIssue({code:"custom",message:"Mesure hors de la révision de comparaison."});
    couples.add(cle);
  }
  const variantes = d.scenarios.flatMap((s,i) => s ? [{id:"ABC"[i]!,valeurs:d.criteres.map((_,j) =>
    l.mesures.find(m=>m.scenario===i && m.critere===j)?.valeur ?? null)}] : []);
  const scores = classer(variantes,d.criteres.map((c,i)=>({...c,poids:l.poids[i]!})));
  if (scores.length!==l.scores.length || scores.some((v,i)=>{
    const r=l.scores[i];
    return !r || v.id!==r.id || v.motif!==r.motif || v.score!==r.score ||
      v.contributions.length!==r.contributions.length || v.contributions.some((x,j)=>x!==r.contributions[j]);
  })) ctx.addIssue({code:"custom",message:"Le classement ne reproduit pas les mesures."});
});
export type ComparaisonEtude = z.infer<typeof ComparaisonEtudeSchema>;
export function comparaisonInitiale(): ComparaisonEtude {
  return { format:"studio05.comparaison-emprises/1", scenarios:[null,null,null],
    criteres:Array.from({length:4},()=>({couche:null,sens:"croissant",minimum:null})) };
}
