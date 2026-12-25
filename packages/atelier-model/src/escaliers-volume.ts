/**
 * Escalier construit ou simple référence de plan (X-054) : la seule règle, pour la 3D, les métrés et les contrôles. Une
 * référence de plan répète sur un niveau un escalier qui part d'un autre ; un axe de longueur nulle ne dessine rien.
 */
import { distance } from "./geometrie.js";
import type { ParamsEscalier } from "./modele.js";

export const escalierEnVolume = (e: { params: ParamsEscalier }): boolean => !e.params.referencePlanSeulement && distance(e.params.a, e.params.b) >= 1e-9;
