/**
 * Copie sur l'appareil d'une saisie gardée (`saisie-gardee.ts`), pour qu'elle survive au rechargement de la page et au
 * changement de langue. Rangée au nom du compte dans `local-store.ts` : elle part avec lui (BD-7.4). Seulement ce que la
 * personne a écrit elle-même ; jamais un contenu reçu d'un projet, d'un fichier ou d'un autre membre.
 */
import { localStore } from "./local-store";
import { memeContenu } from "./saisie-gardee";

const cle = (compte: string, nom: string) => `saisie-gardee:${compte}:${nom}`;
/** `jeton` change à chaque écriture : deux onglets ne s'effacent pas l'un l'autre. */
interface Rangee { readonly jeton: string; readonly valeur: unknown }

function lireRangee(texte: string | null): Rangee | null {
  try {
    const r = JSON.parse(texte ?? "null") as Partial<Rangee> | null;
    return typeof r?.jeton === "string" && r.valeur !== undefined ? { jeton: r.jeton, valeur: r.valeur } : null;
  } catch { return null; }
}

/** Ce que l'appareil garde pour ce compte ; la forme de `valeur` reste à contrôler par l'écran. */
export const lireCopie = async (compte: string, nom: string): Promise<Rangee | null> => lireRangee(await localStore.getValue(cle(compte, nom)));

export class CopieSurAppareil {
  private chaine: Promise<unknown> = Promise.resolve();
  private jeton: string | null;
  private contenu: unknown;
  private enAttente = 0;
  /** `lue` : la copie trouvée à l'ouverture de l'écran. */
  constructor(private readonly compte: string, private readonly nom: string, lue: { jeton: string; valeur: unknown } | null = null) {
    this.jeton = lue?.jeton ?? null;
    this.contenu = lue?.valeur ?? null;
  }

  /** L'appareil porte déjà cette valeur (`null` : rien), et aucune écriture en route ne la changera. */
  porte(valeur: unknown): boolean { return this.enAttente === 0 && memeContenu(this.contenu, valeur); }

  /** `null` retire la copie. Rend `false` si elle n'est pas écrite : stockage refusé, compte parti, ou autre onglet passé avant. */
  ecrire(valeur: unknown): Promise<boolean> {
    this.enAttente++;
    const suite = this.chaine.then(() => this.remplacer(valeur)).finally(() => { this.enAttente--; });
    this.chaine = suite;
    return suite;
  }

  private async remplacer(valeur: unknown): Promise<boolean> {
    const jeton = valeur === null ? null : crypto.randomUUID();
    const fait = await localStore.remplacerValeurSi(cle(this.compte, this.nom), this.compte, (present) => (lireRangee(present)?.jeton ?? null) === this.jeton,
      jeton === null ? null : JSON.stringify({ jeton, valeur }));
    if (fait) this.jeton = jeton;
    // Retrait refusé : la copie est maintenant celle d'un autre onglet, il n'y a plus rien à retirer ici.
    if (fait || valeur === null) this.contenu = valeur;
    return fait;
  }
}
