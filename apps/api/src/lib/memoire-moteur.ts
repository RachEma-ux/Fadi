/**
 * Mémoire d'un moteur WebAssembly bornée dans un lecteur à part : les limites de Node ne comptent que les objets
 * JavaScript. Au-delà, l'agrandissement échoue et le moteur s'arrête. À importer avant le moteur, dans un lecteur
 * seulement : la borne vaut pour tout le processus.
 */
import { MEMOIRE_LECTURE_MO } from "./lecture-a-part.js";

interface Memoire { readonly buffer: ArrayBufferLike; grow(pages: number): number }
const { Memory } = (globalThis as unknown as { WebAssembly: { Memory: { prototype: Memoire } } }).WebAssembly;
const agrandir = Memory.prototype.grow;
/** Vrai quand un moteur a demandé plus de mémoire que la borne. */
export const memoireMoteur = { atteinte: false };
Memory.prototype.grow = function (this: Memoire, pages: number): number {
  if (this.buffer.byteLength + pages * 65_536 > MEMOIRE_LECTURE_MO.moteur * 1024 * 1024) {
    memoireMoteur.atteinte = true;
    throw new RangeError("mémoire du moteur de lecture épuisée");
  }
  return agrandir.call(this, pages);
};
