/** F20.4 — le même jeu de numéros est lu par le registre, les préférences et Scripts. */
export const NUMEROS_MACRO = [1,2,3,4,5,6,7,8,9] as const;
export type NumeroMacro = typeof NUMEROS_MACRO[number];
export const estNumeroMacro=(v:unknown):v is NumeroMacro=>typeof v==="number"&&Number.isInteger(v)&&v>=1&&v<=9;
