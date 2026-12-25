import { z } from "zod";
import { RevisionEtudeSchema } from "./studio-etude.js";

/**
 * Aperçu géométrique des variantes d'une comparaison enregistrée. Toutes les cartes partagent le même cadre, nord en
 * haut. Les traces sont en mètres par rapport au centre du cadre : l'aperçu ne porte ni coordonnée géographique, ni
 * origine, ni projection. Il illustre la comparaison et ne sert à aucun calcul.
 */
export const CADRE_APERCU = { largeur: 400, hauteur: 210, marge: 12, varianteMinimale: 24 } as const;
/** Couches dessinées au plus : une trame distincte pour chacune. */
export const COUCHES_APERCU_MAX = 3;
/** Sommets dessinés au plus, par couche. Au-delà, la couche n'est pas dessinée du tout. */
export const SOMMETS_APERCU_MAX = 5000;
/** Tracés au plus dans une liste, quel que soit leur nombre de sommets. */
export const TRACES_APERCU_MAX = 5000;

const metres = z.number().min(-1e6).max(1e6);
/** Lignes ou contours fermés ; un trou est un contour de plus. */
const traces = z.array(z.array(z.tuple([metres, metres])).min(2)).max(TRACES_APERCU_MAX);
/** Les contours des zones sont saisis à la main ; ceux d'une couche viennent d'une source, d'où leur plafond de sommets. */
const tracesCouche = traces.refine(lignes => lignes.reduce((somme, ligne) => somme + ligne.length, 0) <= SOMMETS_APERCU_MAX);
const nom = z.string().max(500);

export const ApercuVariantesSchema = z.discriminatedUnion("etat", [
  z.strictObject({
    etat: z.literal("dessine"),
    /** Largeur du cadre commun. `resserre` : cadré sur les variantes, trop petites dans la zone d'étude entière. */
    largeurM: z.number().positive().max(1e6),
    resserre: z.boolean(),
    /** Contour de la zone d'étude dans le cadre ; vide s'il n'y passe pas. */
    etude: traces,
    variantes: z.array(z.discriminatedUnion("etat", [
      z.strictObject({ scenario: RevisionEtudeSchema, etat: z.literal("dessinee"), traces: traces.min(1) }),
      // GeoData ne garde que la géométrie de la révision courante d'une zone.
      z.strictObject({ scenario: RevisionEtudeSchema, etat: z.literal("non_conservee") }),
      z.strictObject({ scenario: RevisionEtudeSchema, etat: z.literal("indisponible") }),
    ])).max(3),
    couches: z.array(z.discriminatedUnion("etat", [
      z.strictObject({
        etat: z.literal("dessinee"), titre: nom, libelle: nom, traces: tracesCouche,
        /** Part de la zone d'étude que la source déclare renseigner : sans elle, un vide ne prouve rien. */
        emprise: z.enum(["entiere", "partielle", "non_declaree"]),
      }),
      z.strictObject({ etat: z.enum(["trop_detaillee", "non_mesurable", "au_dela"]), titre: nom, libelle: nom }),
    ])),
    /** Couches retirées, ou dont le contenu n'est plus celui que désigne la comparaison : leur nombre. */
    couchesDisparues: z.int().nonnegative(),
    /** Couches que les droits du lecteur ne permettent pas de lire : leur nombre, jamais leur nom. */
    couchesIllisibles: z.int().nonnegative(),
  }),
  z.strictObject({
    etat: z.literal("indisponible"),
    motif: z.enum(["zone_etude_non_conservee", "trop_etendue"]).optional(),
  }),
]);
export type ApercuVariantes = z.infer<typeof ApercuVariantesSchema>;
