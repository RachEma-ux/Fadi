/**
 * F19, jalons sur le compte (suite du lot 1, 30.11.2026) : jalons, registre et informations d'une Planche suivent son
 * dessin sur le serveur, pour la retrouver entière sur un autre appareil. Rien de visible : la copie du navigateur reste
 * la première écrite ; l'envoi suit (après chaque enregistrement du dessin et chaque changement du registre ou des
 * informations), sans bloquer ni rien signaler s'il échoue (hors ligne, compte absent, Planche pas encore sur le serveur :
 * le prochain enregistrement du dessin le reprend).
 */
import { fusionnerRegistres, memesRegistres, type InfosPlancheCompte, type RegistreVersions } from "@parcours/sandbox-planche-model";
import { envoyerJalonServeur, envoyerVersionsServeur, lireVersionsServeur } from "./planches-client";
import type { InfoPlanche } from "./registre-planches";
import { chargerRegistre, contenuJalonIci, enregistrerRegistre } from "./versions-stockage";

/** Informations de l'index qui suivent la Planche sur le compte. */
export const infosCompteDe = (p: InfoPlanche): InfosPlancheCompte => ({ altitudeRef: p.altitudeRef, ...(p.altitudeQualite ? { altitudeQualite: p.altitudeQualite } : {}), ...(p.origine ? { origine: p.origine } : {}), ...(p.brouillonDe ? { brouillonDe: p.brouillonDe } : {}) });

export interface SuiviVersionsCompte {
  /** Demande l'envoi des informations, du registre et des jalons manquants de la Planche `id` (regroupé, en fond). */
  signaler(id: string): void;
  /** Relit ce que le serveur garde de `id` et le réunit au registre d'ici ; `null` si rien n'a pu être lu. */
  tirer(id: string): Promise<{ readonly infos: InfosPlancheCompte | null; readonly registre: RegistreVersions } | null>;
}

export function creerSuiviVersionsCompte(o: {
  /** Informations courantes de la Planche dans l'index ; `undefined` si elle n'y est plus. */
  readonly info: (id: string) => InfoPlanche | undefined;
  /** Le registre d'ici a changé (réunion avec celui du serveur). */
  readonly registreChange: (id: string, r: RegistreVersions) => void;
  readonly delai?: number;
}): SuiviVersionsCompte {
  const attentes = new Map<string, ReturnType<typeof setTimeout>>();
  const enCours = new Map<string, Promise<void>>();
  const reunirIci = async (id: string, serveur: RegistreVersions): Promise<RegistreVersions> => {
    const ici = await chargerRegistre(id);
    const reuni = fusionnerRegistres(ici, serveur);
    if (!memesRegistres(reuni, ici)) {
      await enregistrerRegistre(id, reuni);
      o.registreChange(id, reuni);
    }
    return reuni;
  };
  const pousser = async (id: string) => {
    const info = o.info(id);
    if (!info) return;
    const rep = await envoyerVersionsServeur(id, infosCompteDe(info), await chargerRegistre(id));
    if (!rep) return;
    const reuni = await reunirIci(id, rep.registre);
    const ranges = new Set(rep.jalons);
    for (const j of reuni.jalons) {
      if (ranges.has(j.id)) continue;
      const contenu = await contenuJalonIci(id, j.id);
      if (contenu) await envoyerJalonServeur(id, j.id, contenu);
    }
  };
  return {
    signaler(id) {
      const t = attentes.get(id);
      if (t) clearTimeout(t);
      attentes.set(
        id,
        setTimeout(() => {
          attentes.delete(id);
          // Un envoi à la fois par Planche : le suivant part après le précédent.
          const suite = (enCours.get(id) ?? Promise.resolve()).then(() => pousser(id)).catch(() => undefined);
          enCours.set(id, suite);
        }, o.delai ?? 400),
      );
    },
    async tirer(id) {
      const s = await lireVersionsServeur(id).catch(() => null);
      if (!s) return null;
      return { infos: s.infos, registre: await reunirIci(id, s.registre) };
    },
  };
}
