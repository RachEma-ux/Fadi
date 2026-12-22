/**
 * F19, jalons sur le compte (suite du lot 1, 30.11.2026) : jalons, registre et informations d'une Planche suivent son
 * dessin sur le serveur, pour la retrouver entière sur un autre appareil. La copie du navigateur reste la première
 * écrite ; l'envoi suit (après chaque enregistrement du dessin et chaque changement du registre ou des informations),
 * sans bloquer. Un jalon qui n'est pas sur le compte se dit dans « Versions et jalons » (`sorts`) ; l'envoi est repris à
 * l'ouverture de la Planche et à son prochain enregistrement.
 */
import { fusionnerRegistres, memesRegistres, type InfosPlancheCompte, type RegistreVersions } from "@parcours/sandbox-planche-model";
import { envoyerJalonServeur, envoyerVersionsServeur, lireVersionsServeur, type SortJalon } from "./planches-client";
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
  /** Où en est le contenu de chaque jalon de la Planche `id`, après chaque échange avec le serveur. */
  readonly sorts?: (id: string, sorts: ReadonlyMap<string, SortJalon>) => void;
  readonly delai?: number;
}): SuiviVersionsCompte {
  const attentes = new Map<string, ReturnType<typeof setTimeout>>();
  const enCours = new Map<string, Promise<void>>();
  const sortsDe = new Map<string, ReadonlyMap<string, SortJalon>>();
  const dire = (id: string, sorts: ReadonlyMap<string, SortJalon>) => {
    sortsDe.set(id, sorts);
    o.sorts?.(id, sorts);
  };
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
    const ici = await chargerRegistre(id);
    const rep = await envoyerVersionsServeur(id, infosCompteDe(info), ici);
    if (!rep) {
      dire(id, new Map(ici.jalons.map((j) => [j.id, sortsDe.get(id)?.get(j.id) ?? "attente"])));
      return;
    }
    const reuni = await reunirIci(id, rep.registre);
    const ranges = new Set(rep.jalons);
    const sorts = new Map<string, SortJalon>();
    for (const j of reuni.jalons) {
      const contenu = ranges.has(j.id) ? null : await contenuJalonIci(id, j.id);
      sorts.set(j.id, ranges.has(j.id) ? "range" : contenu ? await envoyerJalonServeur(id, j.id, contenu) : "ailleurs");
    }
    dire(id, sorts);
  };
  const suivi: SuiviVersionsCompte = {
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
      const registre = await reunirIci(id, s.registre);
      // Un jalon posé ici et jamais arrivé sur le compte repart dès l'ouverture, sans attendre un changement du dessin.
      if (registre.jalons.some((j) => !s.jalons.includes(j.id))) suivi.signaler(id);
      else dire(id, new Map(registre.jalons.map((j) => [j.id, "range"])));
      return { infos: s.infos, registre };
    },
  };
  return suivi;
}
