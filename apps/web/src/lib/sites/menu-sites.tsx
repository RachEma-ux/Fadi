/**
 * Menu « Sites » partagé (27 novembre 2026, maquettes validées par le maître d'ouvrage) : la Planche du Sandbox et GeoData
 * offrent les mêmes articles — Nouveau site de projet…, Ouvrir un site de projet…, Sauvegarder, Sauvegarder sous… |
 * Importer un site…, Exporter le site… — sur la même base dédiée (`/sites/api`). Chaque module garde son propre bouton ou
 * menu ; ce fichier porte l'état du site ouvert, les actions et les fenêtres « Nouveau », « Ouvrir » et « Sauvegarder sous ».
 *
 * Le module fournit ce qu'il sait du lieu (Planche : son Emplacement ; GeoData : le centre de la carte) par `etatModule`,
 * et reçoit le site ouvert par `onOuvert`. Rien n'est inventé : ce que le module ne connaît pas reste « non évalué ».
 */
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { NATURES_TRAVAUX, type FicheSite, type LienSite, type MotifUniteParcelle, type NatureTravaux, type ObservationsSite } from "@parcours/domain-model";
import { adresseExport, contenuDe, creerSite, ErreurSites, importerSite, lierSite, lireSite, listerSites, sauvegarderSite, sauvegarderSiteSous, type ContenuSiteTransmis, type ResumeSite, type SiteOuvert } from "./client";
import { estMotifUniteParcelle, motifParcelleNonEvaluee, MOTIFS_UNITE_PARCELLE } from "./messages";
import "./sites.css";

/** Pour la Planche, qui ne lit pas le modèle du domaine directement : l'Emplacement tiré d'un site. */
export { emplacementDepuisSite } from "@parcours/domain-model";

/** Libellés des articles, dans l'ordre de la maquette (le séparateur vient après « Sauvegarder sous… »). */
export const ARTICLES_SITES = {
  nouveau: "Nouveau site de projet…",
  ouvrir: "Ouvrir un site de projet…",
  sauvegarder: "Sauvegarder",
  sauvegarderSous: "Sauvegarder sous…",
  importer: "Importer un site…",
  exporter: "Exporter le site…",
} as const;

export type ArticleSites = keyof typeof ARTICLES_SITES;
export const ORDRE_ARTICLES: readonly (ArticleSites | "separateur")[] = ["nouveau", "ouvrir", "sauvegarder", "sauvegarderSous", "separateur", "importer", "exporter"];

const NATURES: Record<NatureTravaux, string> = { construction: "Construction neuve", renovation: "Rénovation" };

/** Ce que le module sait du lieu : position déclarée, nord, altitude, nom du lieu (champs absents = rien d'écrit). */
export interface EtatModuleSite {
  readonly observations?: Partial<Pick<ObservationsSite, "geographic" | "nord" | "altitudeReference">>;
  readonly lieu?: string;
}

export interface OptionsSitesProjet {
  /** Lien du module vers le site (la Planche courante) ; `null` = aucun lien enregistré (GeoData). */
  readonly lien: LienSite | null;
  readonly etatModule: () => EtatModuleSite;
  /** Site ouvert dont le module peut reprendre la position. */
  readonly onOuvert: (site: SiteOuvert) => void;
}

type Dialogue = null | "nouveau" | "ouvrir" | "sauvegarder-sous";

type NoteSite = { texte: string; erreur: boolean; motif?: MotifUniteParcelle };

function noteErreur(e: unknown): NoteSite {
  if (!(e instanceof ErreurSites)) return { texte: "Opération impossible.", erreur: true };
  const { motif } = e;
  if (!estMotifUniteParcelle(motif)) return { texte: e.message, erreur: true };
  return { texte: MOTIFS_UNITE_PARCELLE[motif], erreur: true, motif };
}

function noteParcelle(site: SiteOuvert | null): NoteSite | null {
  const motif = site?.qualificationParcelle?.motif;
  return estMotifUniteParcelle(motif) ? { texte: motifParcelleNonEvaluee(motif), erreur: false, motif } : null;
}

function fusionner(c: ContenuSiteTransmis, etat: EtatModuleSite): ContenuSiteTransmis {
  const o = etat.observations ?? {};
  return {
    ...c,
    fiche: { ...c.fiche, ...(etat.lieu !== undefined && !c.fiche.lieu ? { lieu: etat.lieu } : {}) },
    observations: {
      ...c.observations,
      ...(o.geographic !== undefined ? { geographic: o.geographic } : {}),
      ...(o.nord !== undefined ? { nord: o.nord } : {}),
      ...(o.altitudeReference !== undefined ? { altitudeReference: o.altitudeReference } : {}),
    },
  };
}

const VIDE: Omit<ContenuSiteTransmis, "fiche"> = { parcelle: null, observations: { frontageEdge: null, approachStatus: "hypothesis", priority: "balanced", frontContext: "unknown", backContext: "unknown", source: "", note: "", geographic: null, observedAt: null, nord: null, altitudeReference: null }, altimetrie: null, zone: null };

export function useSitesProjet({ lien, etatModule, onOuvert }: OptionsSitesProjet) {
  const [dialogue, setDialogue] = useState<Dialogue>(null);
  const [note, setNote] = useState<NoteSite | null>(null);
  const [occupe, setOccupe] = useState(false);
  const fichier = useRef<HTMLInputElement | null>(null);
  const rappels = useRef({ etatModule, onOuvert });
  rappels.current = { etatModule, onOuvert };
  const cleLien = lien ? `${lien.genre}:${lien.cible}` : "";
  const portee = useMemo(() => ({ cleLien }), [cleLien]);
  const porteeCourante = useRef(portee);
  porteeCourante.current = portee;
  const [selection, setSelection] = useState<{ portee: typeof portee; site: SiteOuvert | null; consultation: SiteOuvert | null } | null>(null);
  const site = selection?.portee === portee ? selection.site : null;
  const consultation = selection?.portee === portee ? selection.consultation : null;
  const siteOuvert = consultation ?? site;

  // Le site déjà rattaché (Planche rouverte) est retrouvé dans la base, sans toucher à la Planche.
  useEffect(() => {
    setDialogue(null);
    setNote(null);
    setOccupe(false);
    if (!lien) return;
    let actif = true;
    listerSites(lien)
      .then((l) => (l[0] ? lireSite(l[0].id) : null))
      .then((s) => {
        if (!actif || !s) return;
        setSelection((avant) => {
          if (avant?.portee === portee) {
            return avant.site ? avant : { ...avant, site: s };
          }
          return { portee, site: s, consultation: s.qualificationParcelle ? s : null };
        });
      }, () => undefined);
    return () => {
      actif = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portee]);

  const executer = useCallback(async (f: () => Promise<string | NoteSite | null>) => {
    setOccupe(true);
    setNote(null);
    try {
      const resultat = await f();
      if (porteeCourante.current !== portee) return false;
      if (resultat) setNote(typeof resultat === "string" ? { texte: resultat, erreur: false } : resultat);
      return true;
    } catch (e) {
      if (porteeCourante.current === portee) setNote(noteErreur(e));
      return false;
    } finally {
      if (porteeCourante.current === portee) setOccupe(false);
    }
  }, [portee]);

  const retenir = (s: SiteOuvert) => {
    if (porteeCourante.current !== portee) return;
    setSelection((avant) => s.qualificationParcelle
      ? { portee, site: avant?.portee === portee ? avant.site : null, consultation: s }
      : { portee, site: s, consultation: null });
  };

  const ouvert = (s: SiteOuvert, texte: string) => {
    if (porteeCourante.current !== portee) return null;
    retenir(s);
    if (s.qualificationParcelle) return null;
    rappels.current.onOuvert(s);
    return texte;
  };

  function ouvrirDialogue(d: Dialogue) {
    setNote(null);
    setDialogue(d);
  }

  function contenuASauvegarder(s: SiteOuvert): ContenuSiteTransmis {
    const contenu = contenuDe(s);
    // Avec une parcelle non évaluée, le lieu et les observations du module restent indépendants du site.
    if (s.qualificationParcelle) {
      const { motif } = s.qualificationParcelle;
      // Une parcelle illisible ressort à null ; envoyer ce null demanderait sa suppression.
      if (s.parcelle === null) throw new ErreurSites(400, MOTIFS_UNITE_PARCELLE[motif], ["parcelle"], motif);
      return contenu;
    }
    return fusionner(contenu, rappels.current.etatModule());
  }

  const actions: Record<ArticleSites, () => void> = {
    nouveau: () => ouvrirDialogue("nouveau"),
    ouvrir: () => ouvrirDialogue("ouvrir"),
    sauvegarder: () => {
      if (!siteOuvert) return ouvrirDialogue("nouveau");
      void executer(async () => {
        const s = await sauvegarderSite(siteOuvert, contenuASauvegarder(siteOuvert), consultation ? undefined : lien ?? undefined);
        retenir(s);
        return `Site « ${s.fiche.nom} » sauvegardé (révision ${s.revision}).`;
      });
    },
    sauvegarderSous: () => ouvrirDialogue("sauvegarder-sous"),
    importer: () => fichier.current?.click(),
    exporter: () => {
      if (!siteOuvert) return;
      const a = document.createElement("a");
      a.href = adresseExport(siteOuvert.id);
      a.download = "";
      document.body.append(a);
      a.click();
      a.remove();
      setNote({ texte: `Fichier du site « ${siteOuvert.fiche.nom} » téléchargé.`, erreur: false });
    },
  };

  const disponible: Record<ArticleSites, boolean> = { nouveau: true, ouvrir: true, sauvegarder: true, sauvegarderSous: siteOuvert !== null, importer: true, exporter: siteOuvert !== null };

  const valider = (fiche: FicheSite) =>
    executer(async () => {
      if (dialogue === "sauvegarder-sous" && siteOuvert) {
        const contenu = contenuASauvegarder({ ...siteOuvert, fiche });
        const s = await sauvegarderSiteSous(siteOuvert, contenu, consultation ? undefined : lien ?? undefined);
        retenir(s);
        return `Site enregistré sous « ${s.fiche.nom} ».`;
      }
      const s = await creerSite(fusionner({ ...VIDE, fiche }, rappels.current.etatModule()), lien ?? undefined);
      retenir(s);
      return `Site « ${s.fiche.nom} » créé.`;
    }).then((ok) => ok && setDialogue(null));

  const ouvrirId = (id: string) =>
    executer(async () => {
      const s = await lireSite(id);
      if (porteeCourante.current !== portee) return null;
      // Une parcelle non évaluée ouvre une consultation. Seuls les sites qualifiés sont rattachés au module.
      return ouvert(lien && !s.qualificationParcelle ? await lierSite(id, lien, s.revision) : s, "");
    }).then((ok) => {
      if (ok) setDialogue(null);
    });

  const lireFichier = (f: File | undefined) => {
    if (!f) return;
    void executer(async () => {
      const texte = await f.text();
      if (porteeCourante.current !== portee) return null;
      const s = await importerSite(f.name, texte, lien ?? undefined);
      return ouvert(s, `Site « ${s.fiche.nom} » importé.`);
    });
  };

  const notification = note?.motif ? note : noteParcelle(consultation);
  const fenetres = (
    <>
      <input ref={fichier} type="file" accept=".json,application/json" hidden onChange={(e) => { lireFichier(e.target.files?.[0]); e.target.value = ""; }} data-sites-fichier />
      {!dialogue && notification && <p className="sites-notification" role={notification.erreur ? "alert" : "status"} data-sites-motif={notification.motif}>{notification.texte}</p>}
      {dialogue === "ouvrir" && <DialogueOuvrir occupe={occupe} erreur={note?.erreur ? note : null} onOuvrir={ouvrirId} onFermer={() => ouvrirDialogue(null)} />}
      {(dialogue === "nouveau" || dialogue === "sauvegarder-sous") && (
        <DialogueFiche
          titre={dialogue === "nouveau" ? "Nouveau site de projet" : "Sauvegarder le site sous"}
          initiale={dialogue === "sauvegarder-sous" && siteOuvert ? { ...siteOuvert.fiche, nom: "" } : { nom: "", nature: null, lieu: rappels.current.etatModule().lieu ?? "" }}
          occupe={occupe}
          erreur={note?.erreur ? note : null}
          onValider={valider}
          onFermer={() => ouvrirDialogue(null)}
        />
      )}
    </>
  );

  return { site, siteOuvert, actions, disponible, fenetres, note: dialogue || note?.motif ? null : note, effacerNote: () => setNote(null), occupe };
}

function Fenetre({ titre, children, onFermer }: { titre: string; children: React.ReactNode; onFermer: () => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input, select, button")?.focus();
  }, []);
  return (
    <div className="sites-fond" onPointerDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div ref={ref} className="sites-fenetre" role="dialog" aria-modal="true" aria-label={titre} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onFermer(); } }} data-sites-fenetre>
        <h2>{titre}</h2>
        {children}
      </div>
    </div>
  );
}

function DialogueFiche({ titre, initiale, occupe, erreur, onValider, onFermer }: { titre: string; initiale: FicheSite; occupe: boolean; erreur: NoteSite | null; onValider: (f: FicheSite) => void; onFermer: () => void }) {
  const [nom, setNom] = useState(initiale.nom);
  const [nature, setNature] = useState<NatureTravaux | "">(initiale.nature ?? "");
  const [lieu, setLieu] = useState(initiale.lieu);
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    onValider({ nom: nom.trim(), nature: nature || null, lieu: lieu.trim() });
  };
  return (
    <Fenetre titre={titre} onFermer={onFermer}>
      <form onSubmit={soumettre}>
        <label>
          Nom du site
          <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={120} required data-sites-nom />
        </label>
        <label>
          Nature des travaux
          <select value={nature} onChange={(e) => setNature(e.target.value as NatureTravaux | "")} data-sites-nature>
            <option value="">Non renseignée</option>
            {NATURES_TRAVAUX.map((n) => <option key={n} value={n}>{NATURES[n]}</option>)}
          </select>
        </label>
        <label>
          Lieu
          <input value={lieu} onChange={(e) => setLieu(e.target.value)} maxLength={120} data-sites-lieu />
        </label>
        {erreur && <p className="sites-erreur" role="alert" data-sites-motif={erreur.motif}>{erreur.texte}</p>}
        <div className="sites-boutons">
          <button type="button" onClick={onFermer}>Annuler</button>
          <button type="submit" className="sites-principal" disabled={occupe || !nom.trim()} data-sites-valider>Enregistrer</button>
        </div>
      </form>
    </Fenetre>
  );
}

function DialogueOuvrir({ occupe, erreur, onOuvrir, onFermer }: { occupe: boolean; erreur: NoteSite | null; onOuvrir: (id: string) => void; onFermer: () => void }) {
  const [liste, setListe] = useState<readonly ResumeSite[] | null>(null);
  const [echec, setEchec] = useState<NoteSite | null>(null);
  const [choisi, setChoisi] = useState<string | null>(null);
  useEffect(() => {
    listerSites().then(setListe, (e: unknown) => setEchec(noteErreur(e)));
  }, []);
  const alerte = echec ?? erreur;
  return (
    <Fenetre titre="Ouvrir un site de projet" onFermer={onFermer}>
      {liste === null && !echec && <p>Chargement des sites…</p>}
      {liste !== null && liste.length === 0 && <p>Aucun site de projet enregistré pour ce compte.</p>}
      {liste !== null && liste.length > 0 && (
        <ul className="sites-liste" role="listbox" aria-label="Sites de projet">
          {liste.map((s) => (
            <li key={s.id} role="option" aria-selected={choisi === s.id} tabIndex={0} onClick={() => setChoisi(s.id)} onDoubleClick={() => onOuvrir(s.id)} onKeyDown={(e) => { if (e.key === "Enter") onOuvrir(s.id); if (e.key === " ") { e.preventDefault(); setChoisi(s.id); } }} data-sites-ligne={s.id}>
              <strong translate="no">{s.nom}</strong>
              <span translate="no">{[s.nature ? NATURES[s.nature as NatureTravaux] : null, s.lieu || null].filter(Boolean).join(" · ")}</span>
              <span>{new Date(s.modifieLe).toLocaleDateString()}</span>
            </li>
          ))}
        </ul>
      )}
      {alerte && <p className="sites-erreur" role="alert" data-sites-motif={alerte.motif}>{alerte.texte}</p>}
      <div className="sites-boutons">
        <button type="button" onClick={onFermer}>Annuler</button>
        <button type="button" className="sites-principal" disabled={occupe || !choisi} onClick={() => choisi && onOuvrir(choisi)} data-sites-ouvrir>Ouvrir</button>
      </div>
    </Fenetre>
  );
}
