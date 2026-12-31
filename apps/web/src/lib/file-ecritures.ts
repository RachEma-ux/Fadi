/**
 * Écritures locales dans l'ordre où elles sont demandées (CPT-136). Une écriture refusée faute de place est tentée
 * plusieurs fois : une plus récente de la même clé attend donc la fin de la première, sinon l'ancienne valeur, rejouée
 * après elle, la remplacerait. Deux clés différentes ne s'attendent pas.
 */
export class FileEcritures {
  private readonly enCours = new Map<string, Promise<unknown>>();
  private barriere: Promise<unknown> | null = null;

  /** Après tout ce qui est déjà demandé sur ces clés ; tout de suite si rien ne les occupe. */
  parCles<T>(cles: readonly string[], fn: () => Promise<T>): Promise<T> {
    const avant = cles.flatMap((c) => this.enCours.get(c) ?? []);
    if (this.barriere) avant.push(this.barriere);
    const promesse = apres(avant, fn);
    const fin = promesse.then(() => undefined, () => undefined);
    for (const c of cles) this.enCours.set(c, fin);
    void fin.then(() => { for (const c of cles) if (this.enCours.get(c) === fin) this.enCours.delete(c); });
    return promesse;
  }

  /** Seul : après tout ce qui est demandé, avant tout ce qui le sera (effacement de l'appareil ou d'un projet). */
  seul<T>(fn: () => Promise<T>): Promise<T> {
    const avant = [...this.enCours.values()];
    if (this.barriere) avant.push(this.barriere);
    const promesse = apres(avant, fn);
    const fin: Promise<unknown> = promesse.then(() => undefined, () => undefined);
    this.barriere = fin;
    void fin.then(() => { if (this.barriere === fin) this.barriere = null; });
    return promesse;
  }
}

const apres = <T>(avant: readonly Promise<unknown>[], fn: () => Promise<T>): Promise<T> => (avant.length ? Promise.all(avant).then(fn) : fn());
