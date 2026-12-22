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
import { api, apiColorgram, type CarteAvecStyleColorgram, type CarteRecue, type PaletteColorgramRecue, type ResumeBrouillonColorgram } from "../../client";
import type { ColorgramProps } from "./Colorgram";
import {
  adapterCatalogue, adapterPersonnelles, allerA, choixEnregistrementPalette, SESSION_LOCALE, ErreurColorgram, estConflit, favorisDemonstration,
  horlogeNavigateur, MESSAGES, messageErreur, paletteDeCarte, sessionDuBrouillon, sessionNeuve, SynchroBrouillon,
  type EtatCharge, type PaletteNommee,
} from "./colorgram-hote";

export type NoticeColorgram = { texte: string; erreur: boolean } | null;
type Hote = Omit<ColorgramProps<Mood>, "onClose">;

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
}): Hote {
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
  const [favoris, setFavoris] = useState<string[]>([]);
  const synchro = useRef<SynchroBrouillon | null>(null);
  const chargee = useRef<string | null>(null);
  /** Carte dont le brouillon vient d'être supprimé : il n'est pas recréé avant la prochaine modification. */
  const supprime = useRef<string | null>(null);
  const catalogueLu = useRef(false);
  // B2 : brouillons du compte (une ligne par carte), lus à la demande ; suppression en deux temps dans le panneau.
  const [brouillons, setBrouillons] = useState<{ etat: "repos" | "chargement" | "charges" | "erreur"; liste: ResumeBrouillonColorgram[]; limite: number | null; noms?: ReadonlyMap<string, string> }>({ etat: "repos", liste: [], limite: null });
  const [relecture, setRelecture] = useState(0);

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
      setPrivees(p.palettes); setFavoris(favorisDemonstration(f.favoris));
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
        // Sauf juste après « Supprimer le brouillon » : il ne revient qu'à la prochaine modification.
        if (supprime.current !== cle && sessionRef.current.mapId === cle && sessionRef.current.history.length > 1) synchro.current.programmer(sessionRef.current);
      }
      else { chargee.current = null; setNotice({ texte: `${MESSAGES.brouillonIndisponible} ${messageErreur(e)}`, erreur: true }); }
    });
    // Panneau fermé avant la réponse : le chargement reprendra à la prochaine ouverture.
    return () => { annule = true; if (!fini && chargee.current === cle) chargee.current = null; };
  }, [ouvert, cle, setSession, relirePalettes, relecture]);

  const changer = useCallback((s: SessionColorgram, immediat = false) => {
    supprime.current = null;
    setSession(s);
    const sy = synchro.current;
    if (!sy) return Promise.resolve();
    sy.programmer(s);
    return immediat ? sy.vider() : Promise.resolve();
  }, [setSession]);

  const lireBrouillons = useCallback(async () => {
    setBrouillons((b) => ({ ...b, etat: "chargement" }));
    try {
      // Nom de chaque carte (actives et archivées) : l'identifiant technique ne s'affiche jamais.
      const [r, actives, archivees] = await Promise.all([apiColorgram.brouillons(), api.cartes("active"), api.cartes("archivee")]);
      const noms = new Map([...actives.cartes, ...archivees.cartes].map((c) => [c.id, c.nom]));
      setBrouillons({ etat: "charges", liste: r.brouillons, limite: r.limite, noms });
    }
    catch (e) { setBrouillons((b) => ({ ...b, etat: "erreur" })); setNotice({ texte: `${MESSAGES.brouillonsIndisponibles} ${messageErreur(e)}`, erreur: true }); }
  }, []);

  /**
   * Suppression réelle : pour la carte active, l'écriture programmée est abandonnée AVANT la suppression (sinon la
   * synchronisation recréerait le brouillon) ; le brouillon ne revient qu'à la prochaine modification.
   */
  const supprimerBrouillon = useCallback(async (carteId: string) => {
    if (carteId === cle) {
      supprime.current = cle;
      const s = synchro.current; synchro.current = null; await s?.terminer();
    }
    try { await apiColorgram.supprimerBrouillon(carteId); }
    catch (e) { if ((e as { statut?: number }).statut !== 404) throw new ErreurColorgram(messageErreur(e)); }
    finally {
      if (carteId === cle) { chargee.current = null; setRelecture((n) => n + 1); }
      await lireBrouillons();
    }
  }, [cle, lireBrouillons]);

  return useMemo<Hote>(() => {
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
      favorites: favoris,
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
      onDeletePalette: async (id) => {
        try { await apiColorgram.supprimerPalette(id); } catch (e) { throw new ErreurColorgram(messageErreur(e)); }
        await relirePalettes();
      },
      onFavorite: async (id, favori) => {
        try {
          if (favori) await apiColorgram.ajouterFavori("demonstration", id); else await apiColorgram.retirerFavori("demonstration", id);
        } catch (e) { throw new ErreurColorgram(messageErreur(e)); }
        setFavoris((f) => (favori ? [...new Set([...f, id])] : f.filter((x) => x !== id)));
      },
      drafts: { state: brouillons.etat, list: brouillons.liste.map((b) => ({ map: b.carte, name: brouillons.noms?.get(b.carte) || null, revision: b.revision, modifiedAt: b.modifieLe, current: b.carte === cle })),
        limit: brouillons.limite, onRead: lireBrouillons, onDelete: supprimerBrouillon },
      mapStyle: carteEnregistree ? {
        saved: paletteDeCarte(carte) !== null,
        onSave: () => ecrireStyle(sessionRef.current.applied),
        // Les couleurs natives reviennent aussi à l'écran : la palette appliquée redevient l'origine (le rendu ne peint plus rien).
        onReset: async () => { await ecrireStyle(null); await changer(retirerApplique(sessionRef.current), true); },
      } : undefined,
    };
  }, [session, catalogue, privees, favoris, notice, etats, carte, changer, onCarte, relirePalettes, brouillons, cle, lireBrouillons, supprimerBrouillon]);
}
