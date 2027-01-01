/**
 * Reliefs que le mode Profil / Coupe peut lire (C05-220) : le relief relié à une donnée retenue d'abord, puis les reliefs
 * publiés qui rencontrent la zone d'étude. Droit, fichier et système d'altitude viennent de la liste du serveur ; un relief
 * qui en manque est écarté avec son motif, jamais remplacé en silence.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { versionDuProfil, type EmpriseWgs84 } from "@parcours/geodata-model";
import { api, ErreurGeoData, type JeuTerrainRecu, type ZoneRecue } from "../../client";
import { empriseGeometrie } from "../../terrain-ops";
import { motifsModeTroisD, profilSource as m } from "./messages";
import type { SurfaceOuvrable, SurfacesSource } from "./surfaces-source";

/** Au-delà de ce pas de grille, un relief ne sert qu'à la vue régionale (décision Q01 : GLO-90 et ses 90 m, jamais GLO-30). */
export const PAS_REGIONAL_M = 60;

export type MotifRelief = keyof typeof m.motifs;
export interface ReliefProfil {
  readonly jeu: JeuTerrainRecu;
  readonly empreinte: string;
  /** Donnée retenue reliée à ce relief et à ce fichier. */
  readonly liaison: SurfaceOuvrable | null;
}
export interface ReliefEcarte { readonly cle: string; readonly titre: string; readonly motifs: readonly string[] }
export interface ReliefsProfil { readonly admis: readonly ReliefProfil[]; readonly ecartes: readonly ReliefEcarte[] }

const atteste = (jeu: JeuTerrainRecu): boolean => { try { versionDuProfil(jeu); return true; } catch { return false; } };

/** Tous les motifs d'écart d'un relief ; aucun : le relief est admis. */
export function motifsRelief(jeu: JeuTerrainRecu, avecZone: boolean): readonly MotifRelief[] {
  const pas = jeu.pas.metres, pasConnu = Number.isFinite(pas) && pas > 0, motifs: MotifRelief[] = [];
  if (jeu.droits.consultation !== "autorise" || jeu.droits.calcul !== "autorise") motifs.push("droits");
  if (jeu.acces === "a-la-demande") motifs.push("distant");
  else if (!atteste(jeu)) motifs.push("fichier");
  if (jeu.referenceVerticale.statut !== "declaree") motifs.push("reference");
  if (!pasConnu) motifs.push("pas");
  else if (avecZone && pas > PAS_REGIONAL_M) motifs.push("regional");
  return motifs;
}

export function reliefsProfil(jeux: readonly JeuTerrainRecu[], surfaces: SurfacesSource, avecZone: boolean): ReliefsProfil {
  const admis: ReliefProfil[] = [], ecartes: ReliefEcarte[] = [];
  const recus = new Set(jeux.map((j) => j.versionId));
  // Les liens fermés d'abord, puis les reliefs publiés de la grille la plus fine à la plus large : la première cause est la principale.
  for (const r of surfaces.refusees) if (r.motif !== motifsModeTroisD.surfaceNonQualifiee) ecartes.push({ cle: r.cle, titre: r.titre, motifs: [r.motif] });
  for (const { cle, lien } of surfaces.ouvertes) if (!recus.has(lien.versionId)) ecartes.push({ cle, titre: lien.titre, motifs: [avecZone ? m.motifs.horsZone : m.motifs.retire] });
  for (const jeu of [...jeux].sort((a, b) => a.pas.metres - b.pas.metres)) {
    const motifs = motifsRelief(jeu, avecZone);
    if (motifs.length) { ecartes.push({ cle: jeu.versionId, titre: jeu.titre, motifs: motifs.map((k) => m.motifs[k]) }); continue; }
    const { versionId, empreinte } = versionDuProfil(jeu);
    admis.push({ jeu, empreinte, liaison: surfaces.ouvertes.find(({ lien }) => lien.versionId === versionId && lien.empreinte === empreinte) ?? null });
  }
  return { admis: admis.sort((a, b) => Number(!!b.liaison) - Number(!!a.liaison)), ecartes };
}

/** Motif du mode fermé : la cause principale ; les autres se lisent dans la liste des reliefs écartés. */
export const motifSansRelief = ({ ecartes }: ReliefsProfil, avecZone: boolean): string => {
  const cause = ecartes[0]?.motifs[0];
  if (!cause) return avecZone ? m.aucunDansZone : m.aucun;
  // Le motif d'un lien fermé est déjà une phrase, la même que dans la 3D.
  return cause.endsWith(".") ? cause : `${m.aucunLisible} : ${cause}`;
};

export type LigneProfil = "ouest-est" | "sud-nord" | "points";
/** Choix de l'utilisateur, gardés quand les reliefs sont relus. `place` : de 1 à 99 % de l'emprise. */
export interface ChoixProfil { readonly versionId: string | null; readonly ligne: LigneProfil; readonly place: number; readonly points: string }

export type LectureReliefs = { readonly etat: "chargement" } | { readonly etat: "erreur" } | { readonly etat: "pret"; readonly reliefs: ReliefsProfil };
export interface EtatReliefsProfil {
  readonly lecture: LectureReliefs;
  readonly relecture: boolean;
  relire(): void;
  readonly choix: ChoixProfil;
  choisir(c: Partial<ChoixProfil>): void;
}

export function useReliefsProfil(surfaces: SurfacesSource, zone: ZoneRecue | null): EtatReliefsProfil {
  const emprise = useMemo<EmpriseWgs84 | null>(() => empriseGeometrie(zone?.geometrie ?? null), [zone]);
  const cle = JSON.stringify(emprise);
  const [tour, setTour] = useState(0);
  const [recu, setRecu] = useState<{ cle: string; tour: number; jeux: readonly JeuTerrainRecu[] | null } | null>(null);
  const [choix, setChoix] = useState<ChoixProfil>({ versionId: null, ligne: "ouest-est", place: 50, points: "" });
  useEffect(() => {
    let vivant = true;
    Promise.all((["MNT", "MNS"] as const).map((p) => api.terrainJeux(p, emprise)))
      .then((r) => r.flatMap(({ jeux }) => jeux))
      // Terrain non activé sur ce serveur (404) : aucun relief publié, ce n'est pas une panne à relancer.
      .catch((e: unknown) => e instanceof ErreurGeoData && e.statut === 404 ? [] : null)
      .then((jeux) => { if (vivant) setRecu({ cle, tour, jeux }); });
    return () => { vivant = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- la clé porte l'emprise.
  }, [cle, tour]);
  const relire = useCallback(() => setTour((n) => n + 1), []);
  const choisir = useCallback((c: Partial<ChoixProfil>) => setChoix((avant) => ({ ...avant, ...c })), []);
  // Pendant une relecture de la même emprise, la liste précédente reste : le relief et la ligne choisis ne sont pas perdus.
  const courant = recu?.cle === cle ? recu : null;
  const lecture = useMemo<LectureReliefs>(() => !courant ? { etat: "chargement" } : courant.jeux
    ? { etat: "pret", reliefs: reliefsProfil(courant.jeux, surfaces, !!emprise) } : { etat: "erreur" }, [courant, surfaces, emprise]);
  return { lecture, relecture: !!courant && courant.tour !== tour, relire, choix, choisir };
}
