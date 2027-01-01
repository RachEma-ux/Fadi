/**
 * Version du calcul des documents dérivés de l'Atelier (Compute Engine, PLA-064, CPT-086).
 *
 * Une empreinte ne porte que les entrées d'un document. Si le code qui dessine change de résultat, les mêmes entrées
 * donnent un autre fichier : sans version, un document déjà produit resterait dit « à jour ». La version du calcul entre
 * donc dans l'empreinte (fraîcheur au catalogue, cartouche) et dans la clé de calcul du navigateur (`VERSION_GENERATION`).
 *
 * Quand changer une version : dès que `version-calcul.test.ts` ou `version-calcul-classes.test.ts` rougit, c'est-à-dire dès que le même modèle ne donne plus
 * les mêmes octets. Les documents produits avant sont alors dits périmés, jamais refaits d'office.
 * Exception : si seule l'empreinte au catalogue change (elle couvre une entrée oubliée) et que les octets restent les mêmes, la
 * version ne change pas ; on relève la valeur figée de l'essai.
 */

/** Première version : les empreintes déjà enregistrées ne la nomment pas, et restent valables telles quelles. */
export const VERSION_INITIALE = "1";

/** Vues et feuilles : génération, composition, sorties SVG, PDF et DXF. 2 : un mur dessiné porte le vide de toutes ses baies.
 * 3 : côtés des corps extrudés tournés vers l'extérieur, altitudes propres à chaque sommet, ouvrages de rampe pleins. */
export const VERSION_CALCUL_DESSINS: string = "3";
/** Maquette IFC. 2 : escaliers et rampes déclarés réunis, renvois de plan omis, matières des Planches, côtés tournés vers l'extérieur. */
export const VERSION_CALCUL_IFC: string = "2";
/** Rapport HTML des quantités. 2 : un sommet de dalle répété n'est lu qu'une fois, la dalle est évaluée. */
export const VERSION_CALCUL_QUANTITES: string = "2";

/** Entrées à hacher, avec la version du calcul au-delà de la première. */
export const entreesVersionnees = <T extends object>(entrees: T, version: string): T | (T & { calcul: string }) =>
  version === VERSION_INITIALE ? entrees : { ...entrees, calcul: version };
