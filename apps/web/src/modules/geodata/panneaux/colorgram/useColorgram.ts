/**
 * Colorgram, lot CG-B « branchement » (#692) : hôte React du panneau, branché sur la persistance CG-C (`apiColorgram`).
 * La logique (session, anti-rebond, conflits, adaptation du catalogue) vit dans `colorgram-hote.ts`, testée hors React.
 *
 * - Carte enregistrée : à la première ouverture du panneau, brouillon du compte, catalogue (ambiances, palettes de
 *   démonstration), palettes privées et favoris sont lus ; chaque modification écrit le brouillon (anti-rebond, révision
 *   attendue ; 409 → brouillon serveur rechargé et utilisateur prévenu) ; « Enregistrer le style avec la carte » passe
 *   par la révision de la carte.
 * - Carte non enregistrée : le panneau fonctionne en local et dit que l'enregistrement nécessite une carte enregistrée.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appliquer, colorgramShades, retirerApplique, COLORGRAM_DEFAULT_PROFILE, COLORGRAM_MOODS, editColorgramSession, type Mood, type SessionColorgram } from "@parcours/geodata-model";
import { apiColorgram, type CarteAvecStyleColorgram, type CarteRecue, type PaletteColorgramRecue } from "../../client";
import type { ColorgramProps } from "./Colorgram";
import {
  adapterCatalogue, adapterPersonnelles, allerA, choixEnregistrementPalette, choixRenommagePalette, SESSION_LOCALE, ErreurColorgram, estConflit, favorisParGenre,
  horlogeNavigateur, MESSAGES, messageErreur, paletteDeCarte, sessionDuBrouillon, sessionNeuve, SynchroBrouillon,
  type EtatCharge, type FavorisParGenre, type PaletteNommee,
} from "./colorgram-hote";

export type NoticeColorgram = { texte: string; erreur: boolean } | null;
type Hote = Omit<ColorgramProps<Mood>, "onClose">;
/** Listes de palettes pour la provenance de l'export ; null = liste non lue. */
export type ListesProvenance = { privees: PaletteNommee[] | null; demonstrations: PaletteNommee[] | null };
export type HoteColorgram = Hote & { listesPourExport?: () => Promise<ListesProvenance> };

export function useColorgram({ carte, ouvert, onCarte, localeEnregistreeSous }: {
  carte: CarteRecue | null;
  /**
   * Identifiant de la carte qui vient d'être créée depuis la carte locale (« Enregistrer sous » d'une carte jamais
   * enregistrée) : seule cette carte reprend la session locale. Ouvrir une carte existante part de sa palette enregistrée.
   */
  localeEnregistreeSous?: { readonly current: string | null };
  /** Panneau ouvert : les lectures serveur n'ont lieu qu'à la première ouverture pour une carte. */
  ouvert: boolean;
  /** Carte révisée par « Enregistrer le style avec la carte » : l'hôte de la page met à jour sa carte. */
  onCarte: (c: CarteAvecStyleColorgram) => void;
}): HoteColorgram {
  const cle = carte?.id ?? SESSION_LOCALE;
  const carteRef = useRef(carte);
  carteRef.current = carte;
  const [session, setSessionEtat] = useState<SessionColorgram>(() => sessionNeuve(cle, String(carte?.revision ?? 0), paletteDeCarte(carte), horlogeNavigateur));
  const sessionRef = useRef(session);
  const setSession = useCallback((s: SessionColorgram) => { sessionRef.current = s; setSessionEtat(s); }, []);
  const [notice, setNotice] = useState<NoticeColorgram>(null);
  const [etats, setEtats] = useState<{ ambiances: EtatCharge; palettes: EtatCharge }>({ ambiances: "chargement", palettes: "chargement" });
  const [catalogue, setCatalogue] = useState<ReturnType<typeof adapterCatalogue> | null>(null);
  const [privees, setPrivees] = useState<PaletteColorgramRecue[]>([]);
  const [favoris, setFavoris] = useState<FavorisParGenre>({ demonstration: [], personnelle: [] });
  const synchro = useRef<SynchroBrouillon | null>(null);
  const chargee = useRef<string | null>(null);
  const catalogueLu = useRef(false);
  /** GWS-557 : palettes privées lues au moins une fois (une liste vide lue n'est pas une liste absente). */
  const priveesLues = useRef(false);

  // Changement de carte : nouvelle session (palette enregistrée avec la carte, sinon origine), écriture précédente vidée.
  useEffect(() => {
    const c = carteRef.current;
    const avant = sessionRef.current;
    // Carte locale qui vient d'être enregistrée : la session de la page est gardée et rattachée à la carte.
    if (c && avant.mapId === SESSION_LOCALE && localeEnregistreeSous?.current === c.id) setSession({ ...avant, mapId: cle, baseMapRevision: String(c.revision) });
    else if (avant.mapId !== cle) setSession(sessionNeuve(cle, String(c?.revision ?? 0), paletteDeCarte(c), horlogeNavigateur));
    setNotice(c ? null : { texte: MESSAGES.carteNonEnregistree, erreur: false });
    chargee.current = null;
    return () => { const s = synchro.current; synchro.current = null; if (s) void s.vider().finally(() => s.arreter()); };
  }, [cle, setSession, localeEnregistreeSous]);

  const relirePalettes = useCallback(async () => {
    try {
      const [p, f] = await Promise.all([apiColorgram.palettes(), apiColorgram.favoris()]);
      setPrivees(p.palettes); setFavoris(favorisParGenre(f.favoris)); priveesLues.current = true;
    } catch (e) { setNotice({ texte: `${MESSAGES.palettesIndisponibles} ${messageErreur(e)}`, erreur: true }); }
  }, []);

  // Première ouverture : catalogue (une fois), palettes et favoris ; brouillon de la carte enregistrée.
  useEffect(() => {
    if (!ouvert || chargee.current === cle) return;
    chargee.current = cle;
    let annule = false, fini = false;
    // Rappels de la synchronisation : sans effet une fois la carte active changée (l'écriture de l'ancienne carte peut
    // finir après l'ouverture de la nouvelle).
    const active = () => (carteRef.current?.id ?? SESSION_LOCALE) === cle;
    if (!catalogueLu.current) {
      catalogueLu.current = true;
      apiColorgram.catalogue().then((c) => { const a = adapterCatalogue(c); setCatalogue(a); setEtats(a.etats); },
        (e: unknown) => { catalogueLu.current = false; setEtats({ ambiances: "erreur", palettes: "erreur" }); setNotice({ texte: `${MESSAGES.catalogueIndisponible} ${messageErreur(e)}`, erreur: true }); });
      void relirePalettes();
    }
    if (cle === SESSION_LOCALE) return;
    const ecrire = (k: string, r: number | null, s: SessionColorgram) => apiColorgram.ecrireBrouillon(k, r, s);
    const rappels = {
      ecrit: () => { if (active()) setNotice((n) => (n?.erreur ? null : n)); },
      conflit: (b: Parameters<typeof sessionDuBrouillon>[0] | null) => {
        if (!active()) return;
        const s = b ? sessionDuBrouillon(b) : null;
        if (s) setSession(s);
        setNotice({ texte: MESSAGES.conflitBrouillon, erreur: true });
      },
      erreur: (m: string) => { if (active()) setNotice({ texte: m, erreur: true }); },
    };
    apiColorgram.brouillon(cle).then((b) => {
      if (annule) return;
      fini = true;
      const s = sessionDuBrouillon(b);
      synchro.current = new SynchroBrouillon(cle, b.revision, ecrire, rappels);
      if (s) setSession(s); else setNotice({ texte: MESSAGES.brouillonIllisible, erreur: true });
    }, (e: unknown) => {
      if (annule) return;
      fini = true;
      // 404 : aucun brouillon encore, il sera créé à la première modification ; autre échec : travail local seulement.
      if ((e as { statut?: number }).statut === 404) {
        synchro.current = new SynchroBrouillon(cle, null, ecrire, rappels);
        // Session reprise d'une carte locale avec des modifications : elle devient le premier brouillon de la carte.
        if (sessionRef.current.mapId === cle && sessionRef.current.history.length > 1) synchro.current.programmer(sessionRef.current);
      }
      else { chargee.current = null; setNotice({ texte: `${MESSAGES.brouillonIndisponible} ${messageErreur(e)}`, erreur: true }); }
    });
    // Panneau fermé avant la réponse : le chargement reprendra à la prochaine ouverture.
    return () => { annule = true; if (!fini && chargee.current === cle) chargee.current = null; };
  }, [ouvert, cle, setSession, relirePalettes]);

  const changer = useCallback((s: SessionColorgram, immediat = false) => {
    setSession(s);
    const sy = synchro.current;
    if (!sy) return Promise.resolve();
    sy.programmer(s);
    return immediat ? sy.vider() : Promise.resolve();
  }, [setSession]);

  return useMemo<HoteColorgram>(() => {
    const parametres = catalogue?.parametres;
    const carteEnregistree = carte !== null;
    const exigerCarte = () => { const c = carteRef.current; if (!c) throw new ErreurColorgram(MESSAGES.carteNonEnregistree); return c; };
    const ecrireStyle = async (palette: SessionColorgram["applied"] | null) => {
      const c = exigerCarte();
      try {
        onCarte(await apiColorgram.enregistrerStyleCarte(c.id, c.revision, palette, palette ? sessionRef.current.appliedStyle.styleRevision : undefined));
      } catch (e) { throw new ErreurColorgram(estConflit(e) ? MESSAGES.conflitCarte : messageErreur(e)); }
    };
    const personnelles: PaletteNommee[] = adapterPersonnelles(privees);
    return {
      session,
      moods: COLORGRAM_MOODS,
      moodParameters: (m) => parametres?.get(m),
      random: Math.random,
      catalog: catalogue?.demonstrations ?? [],
      personal: personnelles,
      favorites: favoris.demonstration,
      personalFavorites: favoris.personnelle,
      defaults: COLORGRAM_DEFAULT_PROFILE.roles,
      shades: colorgramShades,
      notice,
      catalogState: etats,
      onEdit: async (edit, action) => {
        const r = editColorgramSession(sessionRef.current, edit, { id: horlogeNavigateur.id(), at: horlogeNavigateur.maintenant(), action });
        if (!r.ok) throw new ErreurColorgram(MESSAGES.editionRefusee);
        if (r.value !== sessionRef.current) await changer(r.value);
      },
      onHistory: async (cursor) => { const s = allerA(sessionRef.current, cursor); if (s !== sessionRef.current) await changer(s); },
      // « Appliquer » : style de la carte active, brouillon écrit tout de suite ; aucune carte enregistrée n'est touchée.
      onApply: async () => { await changer(appliquer(sessionRef.current), true); },
      // Palettes privées et favoris : propres au compte, disponibles aussi pour une carte non enregistrée.
      onSavePalette: async (nom, palette) => {
        const choix = choixEnregistrementPalette(nom, privees);
        try {
          if (choix.type === "creer") await apiColorgram.creerPalette(choix.nom, palette);
          else await apiColorgram.modifierPalette(choix.id, { revisionAttendue: choix.revision, nom: choix.nom, palette });
        } catch (e) {
          if (estConflit(e)) { await relirePalettes(); throw new ErreurColorgram(MESSAGES.conflitPalette); }
          throw new ErreurColorgram(messageErreur(e));
        }
        await relirePalettes();
      },
      onRenamePalette: async (id, nom) => {
        const choix = choixRenommagePalette(id, nom, privees);
        if (!choix.ok) { if (choix.motif === "paletteIntrouvable") await relirePalettes(); throw new ErreurColorgram(MESSAGES[choix.motif]); }
        try { await apiColorgram.modifierPalette(choix.id, { revisionAttendue: choix.revision, nom: choix.nom }); } catch (e) {
          if (estConflit(e)) { await relirePalettes(); throw new ErreurColorgram(MESSAGES.conflitPalette); }
          throw new ErreurColorgram(messageErreur(e));
        }
        await relirePalettes();
      },
      onDeletePalette: async (id) => {
        try { await apiColorgram.supprimerPalette(id); } catch (e) { throw new ErreurColorgram(messageErreur(e)); }
        await relirePalettes();
      },
      onFavorite: async (id, favori, privee) => {
        const genre = privee ? "personnelle" : "demonstration";
        try {
          if (favori) await apiColorgram.ajouterFavori(genre, id); else await apiColorgram.retirerFavori(genre, id);
        } catch (e) { throw new ErreurColorgram(messageErreur(e)); }
        setFavoris((f) => ({ ...f, [genre]: favori ? [...new Set([...f[genre], id])] : f[genre].filter((x) => x !== id) }));
      },
      mapStyle: carteEnregistree ? {
        saved: paletteDeCarte(carte) !== null,
        onSave: () => ecrireStyle(sessionRef.current.applied),
        // Les couleurs natives reviennent aussi à l'écran : la palette appliquée redevient l'origine (le rendu ne peint plus rien).
        onReset: async () => { await ecrireStyle(null); await changer(retirerApplique(sessionRef.current), true); },
      } : undefined,
      // GWS-557 : listes pour la provenance de l'image exportée, lues ici si le panneau n'a pas encore été ouvert ; null si
      // la lecture échoue (provenance « non évaluée »).
      listesPourExport: async () => {
        const [privees2, demonstrations] = await Promise.all([
          priveesLues.current ? personnelles : apiColorgram.palettes().then((p) => adapterPersonnelles(p.palettes), () => null),
          catalogue ? catalogue.demonstrations : apiColorgram.catalogue().then((c) => adapterCatalogue(c).demonstrations, () => null),
        ]);
        return { privees: privees2, demonstrations };
      },
    };
  }, [session, catalogue, privees, favoris, notice, etats, carte, changer, onCarte, relirePalettes]);
}
