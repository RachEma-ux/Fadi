/**
 * F19, jalons sur le compte (suite du lot 1, 30.11.2026) : jalons, registre et informations d'une Planche suivent son
 * dessin sur le serveur, pour la retrouver entière sur un autre appareil. La copie du navigateur reste la première
 * écrite ; l'envoi suit (après chaque enregistrement du dessin et chaque changement du registre ou des informations),
 * sans bloquer. Un jalon qui n'est pas sur le compte se dit dans « Versions et jalons » (`sorts`) ; l'envoi est repris à
 * l'ouverture de la Planche et à son prochain enregistrement.
 *
 * « Non lu » n'est jamais envoyé comme « vide » : chaque envoi porte la base lue du compte, et la réponse du serveur
 * revient dans l'index (`infosLues`). Une lecture qui échoue est reprise jusqu'à
 * ce qu'elle passe ; l'écran le dit pendant ce temps.
 */
import { fusionnerRegistres, memesRegistres, type InfosPlancheCompte, type RegistreVersions } from "@parcours/sandbox-planche-model";
import { envoyerJalonServeur, envoyerVersionsServeur, lireVersionsServeur, type SortJalon } from "./planches-client";
import { infosCompteDe, type InfoPlanche } from "./registre-planches";
import { chargerRegistre, contenuJalonIci, enregistrerRegistre } from "./versions-stockage";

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
  /** Informations lues du compte ; `envoyees` : celles qui venaient d'être envoyées. */
  readonly infosLues: (id: string, lues: InfosPlancheCompte | null, envoyees?: InfosPlancheCompte) => void;
  /** Compte de la Planche changé dans l'onglet : plus rien ne part ni ne se relit. */
  readonly arret?: AbortSignal;
  readonly delai?: number;
  /** Attentes avant chaque nouvelle lecture après un échec (ms) ; la dernière se répète tant que rien n'est lu. */
  readonly reprises?: readonly number[];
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
    const registre = await chargerRegistre(id);
    const info = o.info(id);
    if (!info || o.arret?.aborted) return;
    const envoyees = infosCompteDe(info);
    const rep = await envoyerVersionsServeur(id, envoyees, info.compte ?? null, registre);
    if (o.arret?.aborted) return;
    if (!rep) {
      dire(id, new Map(registre.jalons.map((j) => [j.id, sortsDe.get(id)?.get(j.id) ?? "attente"])));
      return;
    }
    o.infosLues(id, rep.infos, envoyees);
    const reuni = await reunirIci(id, rep.registre);
    const ranges = new Set(rep.jalons);
    const sorts = new Map<string, SortJalon>();
    for (const j of reuni.jalons) {
      const contenu = ranges.has(j.id) ? null : await contenuJalonIci(id, j.id);
      if (o.arret?.aborted) return;
      sorts.set(j.id, ranges.has(j.id) ? "range" : contenu ? await envoyerJalonServeur(id, j.id, contenu) : "ailleurs");
    }
    dire(id, sorts);
  };
  const reprises = o.reprises ?? [2000, 10000, 30000];
  const enReprise = new Set<string>();
  const tirer = async (id: string) => {
    const s = await lireVersionsServeur(id).catch(() => null);
    if (!s || o.arret?.aborted) return null;
    o.infosLues(id, s.infos);
    const registre = await reunirIci(id, s.registre);
    // Un jalon posé ici et jamais arrivé sur le compte repart dès l'ouverture, sans attendre un changement du dessin.
    if (registre.jalons.some((j) => !s.jalons.includes(j.id))) suivi.signaler(id);
    else dire(id, new Map(registre.jalons.map((j) => [j.id, "range"])));
    return { infos: s.infos, registre };
  };
  /** Relit plus tard les informations d'une Planche ouverte sans elles. */
  const reprendre = (id: string, essai = 0) => {
    const delai = reprises[Math.min(essai, reprises.length - 1)] ?? 30000;
    enReprise.add(id);
    setTimeout(() => {
      if (o.arret?.aborted || !o.info(id)?.nonLues) return void enReprise.delete(id);
      void tirer(id).then((r) => (r ? enReprise.delete(id) : reprendre(id, essai + 1)), () => reprendre(id, essai + 1));
    }, delai);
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
      const r = await tirer(id);
      if (!r && !enReprise.has(id)) reprendre(id);
      return r;
    },
  };
  return suivi;
}
