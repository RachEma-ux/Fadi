/**
 * T12-5 · Studio 05, onglet Données → « Contextes GeoData ». Les jeux préparés dans GeoData sont pliés par défaut ;
 * chaque ouverture recompte l'état des couches sur le serveur. « Importer » demande les seules couches prêtes : le serveur
 * les recompte, et refuse tout (409) si une seule ne l'est plus, avec l'état courant. Les objets restent dans la mémoire
 * de l'onglet, avec leur provenance ; l'étude ne retient que la référence du jeu (T12-5b), relue à chaque retour.
 * Client API partagé seulement ; aucun import du module GeoData.
 */
import { useEffect, useRef, useState } from "react";
import { SectionPliee } from "./SectionPliee";
import type { ContexteGeoDataStudio05 } from "@parcours/domain-model";
import { ApiError, apiRequest } from "../../../lib/api";
import { IconeAnalyse } from "../etudes/IconeAnalyse";
import {
  API_JEUX_CONTEXTE, couchesPretes, couchesRevisionActuelle, etatRetenu, ligneCouche, lireEtatJeu, lireImport, lireJeux, provenance,
  referenceDeImport, retenir, sommaireJeu, texteAttribution, titreImport, texteImporter, texteRefusImport, texteBornageRetenu, texteRetenu, titreRetenu,
  type CoucheEtat, type EtatJeu, type ImportJeu, type JeuListe,
} from "./contextes-geodata";

type Lecture<T> = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: T };

/** Avertissement de l'import (coordinateur, 22.12.2026) : les objets ne sont pas enregistrés ; seule la référence l'est (T12-5b). */
export const IMPORT_DE_SESSION = "Objets importés pour cette session seulement. L'étude retient la référence du jeu (révision, couches, date), jamais les objets : enregistrez l'étude pour la garder, puis relisez les objets à votre retour.";

/**
 * Annonces et objets relus d'un jeu retenu : rangés à part de ceux de sa carte dans la liste des jeux, pour qu'un
 * message ou un import ne s'affiche qu'à l'endroit du geste (P3 de la relecture du 22.12.2026, message 409 doublé).
 */
const cleRetenu = (jeuId: string): string => `retenu:${jeuId}`;

const ICONES_ETAT = { prete: "check", depassement: "alert-triangle", "non-evaluee": "circle-dashed" } as const;

/** Une carte de jeu, pliée ; son état n'est demandé qu'à l'ouverture. Rendu pur, testé sans DOM. */
export function CarteJeu({ jeu, etat, ouvert, enCours, annonce, importe, basculer, importer, relire }: {
  jeu: JeuListe;
  etat: Lecture<EtatJeu> | null;
  ouvert: boolean;
  enCours: boolean;
  annonce: string | null;
  importe: ImportJeu | null;
  basculer: (ouvert: boolean) => void;
  importer: () => void;
  relire: () => void;
}) {
  const e = etat?.etat === "prete" ? etat.valeur : null;
  const pretes = e ? couchesPretes(e).length : 0;
  const attribution = e ? texteAttribution(e) : null;
  // SectionPliee ne rend pas sa bascule : l'événement « toggle » ne remonte pas, il est capté sur la carte (phase de
  // capture) pour recompter l'état à l'ouverture.
  const bascule = useRef(basculer);
  bascule.current = basculer;
  const suivreBascule = (carte: HTMLElement | null) => {
    if (!carte) return;
    const h = (ev: Event) => { if (ev.target instanceof HTMLDetailsElement && ev.target.parentElement === carte) bascule.current(ev.target.open); };
    carte.addEventListener("toggle", h, true);
    return () => carte.removeEventListener("toggle", h, true);
  };
  return (
    <article aria-label={`Jeu de contexte « ${jeu.nom} »`} className="as-contexte-jeu" ref={suivreBascule}>
      <SectionPliee titre={<span translate="no">{jeu.nom}</span>} resume={sommaireJeu(jeu, e)} ouverte={ouvert}>
        {etat?.etat === "chargement" && <p role="status">Recompte des couches…</p>}
        {etat?.etat === "erreur" && (
          <p><span role="alert">État du jeu illisible.</span>{" "}
            <button type="button" onClick={relire}><IconeAnalyse nom="refresh" taille={18} />Recompter</button>
          </p>
        )}
        {e && (
          <>
            <ul className="as-contexte-couches">
              {e.couches.map((c) => (
                <li key={c.coucheId} data-etat={c.etat.etat}>
                  <IconeAnalyse nom={ICONES_ETAT[c.etat.etat]} taille={18} />{ligneCouche(c)}
                </li>
              ))}
            </ul>
            {attribution && <p>{attribution}</p>}
            <p>
              <button type="button" className="as-primary" disabled={pretes === 0 || enCours} onClick={importer}>
                <IconeAnalyse nom="file-import" taille={18} />{texteImporter(pretes)}
              </button>{" "}
              <button type="button" disabled={enCours} onClick={relire}><IconeAnalyse nom="refresh" taille={18} />Recompter</button>
            </p>
          </>
        )}
        <p role="status" aria-live="polite">{annonce ?? ""}</p>
        {importe && (
          <section aria-label="Couches importées">
            <h4>{titreImport(importe.lueLe, importe.jeu.revision)}</h4>
            <p className="as-contexte-session"><IconeAnalyse nom="info-circle" taille={18} />{IMPORT_DE_SESSION}</p>
            <ul>
              {importe.couches.map((c) => (
                <li key={c.coucheId}>{provenance(c)}{c.attribution && <> · <span translate="no">{c.attribution}</span></>}</li>
              ))}
            </ul>
          </section>
        )}
      </SectionPliee>
    </article>
  );
}

/** Lecture de l'état d'un jeu retenu : `null` = jeu absent ou illisible pour ce compte. */
export type LectureRetenu = { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: EtatJeu | null };

/** Relecture de l'état d'un jeu retenu : 404 = jeu absent ou illisible pour ce compte, autre échec = erreur. */
export const lireRetenu = (lire: () => Promise<EtatJeu | null>): Promise<LectureRetenu> =>
  lire().then((valeur): LectureRetenu => ({ etat: "prete", valeur }),
    (err: unknown): LectureRetenu => err instanceof ApiError && err.status === 404 ? { etat: "prete", valeur: null } : { etat: "erreur" });

/**
 * T12-8 · Refus 409 d'un import : l'annonce, l'état de la liste des jeux et, si le jeu est retenu par l'étude, l'état
 * retenu sont relus (corps du refus s'il porte l'état, sinon nouvelle lecture). Sans cela, la carte retenue disait encore
 * « À jour » et ne proposait pas « Passer à la révision actuelle » avant un rechargement de la page.
 */
export function traiterRefusImport(err: ApiError, cle: string, retenu: boolean, actions: {
  annoncer: (cle: string, texte: string) => void;
  poserEtat: (e: EtatJeu) => void;
  recompter: () => void;
  relireListe: () => void;
  poserLectureRetenu: (l: LectureRetenu) => void;
  lireEtat: () => Promise<EtatJeu | null>;
}): Promise<void> {
  const corps = (err.body ?? {}) as Record<string, unknown>;
  const courant = lireEtatJeu(corps);
  const ids = Array.isArray(corps["coucheIds"]) ? corps["coucheIds"].filter((x): x is string => typeof x === "string") : [];
  actions.annoncer(cle, texteRefusImport(err.code, ids, courant));
  if (courant) actions.poserEtat(courant);
  else actions.recompter();
  if (err.code === "revision_conflict") actions.relireListe();
  if (!retenu) return Promise.resolve();
  if (courant) {
    actions.poserLectureRetenu({ etat: "prete", valeur: courant });
    return Promise.resolve();
  }
  actions.poserLectureRetenu({ etat: "chargement" });
  return lireRetenu(actions.lireEtat).then(actions.poserLectureRetenu);
}

/** Un jeu retenu par l'étude, relu au retour. Rendu pur, testé sans DOM. */
export function CarteRetenue({ reference, lecture, enCours, annonce, importe, relire, passer, retirer }: {
  reference: ContexteGeoDataStudio05;
  lecture: LectureRetenu;
  enCours: boolean;
  annonce: string | null;
  importe: ImportJeu | null;
  relire: () => void;
  passer: () => void;
  retirer: () => void;
}) {
  const e = lecture.etat === "prete" ? etatRetenu(reference, lecture.valeur) : null;
  return (
    <li className="as-contexte-retenu" data-cas={e?.cas ?? "chargement"}>
      {/* Le nom d'un jeu est une donnée (non traduite) ; le libellé de repli est un texte d'interface (traduit). */}
      {(() => {
        const t = e ? titreRetenu(reference, e) : reference.nom ?? "Jeu de contexte non accessible";
        return t === reference.nom ? <strong translate="no">{t}</strong> : <strong>{t}</strong>;
      })()}
      {e ? <span>{texteRetenu(reference, e)}</span> : lecture.etat === "erreur"
        ? <span role="alert">Relecture du jeu impossible pour le moment.</span> : <span role="status">Relecture du jeu dans GeoData…</span>}
      {texteBornageRetenu(reference) && <span data-contexte-bornage>{texteBornageRetenu(reference)}</span>}
      {e?.cas === "couches" && <ul className="as-contexte-couches">{e.lignes.map((l, i) => <li key={i}><IconeAnalyse nom="alert-triangle" taille={18} />{l}</li>)}</ul>}
      <p className="as-contexte-actions">
        <button type="button" disabled={e?.cas !== "a-jour" || enCours} onClick={relire}><IconeAnalyse nom="file-search" taille={18} />Relire les objets</button>{" "}
        {e?.cas === "revision" && (
          <><button type="button" disabled={enCours} onClick={passer}><IconeAnalyse nom="arrow-forward-up" taille={18} />Passer à la révision actuelle</button>{" "}</>
        )}
        <button type="button" disabled={enCours} onClick={retirer}><IconeAnalyse nom="trash" taille={18} />Retirer de l'étude</button>
      </p>
      <p role="status" aria-live="polite">{annonce ?? ""}</p>
      {importe && (
        <ul aria-label="Objets relus">
          {importe.couches.map((c) => <li key={c.coucheId}>{provenance(c)}{c.attribution && <> · <span translate="no">{c.attribution}</span></>}</li>)}
        </ul>
      )}
    </li>
  );
}

/** Résumé d'une ligne de la section : jeux retenus dans l'étude, puis jeux préparés dans GeoData (aucun nombre inventé). */
export function resumeContextes(retenus: number, liste: { etat: "chargement" } | { etat: "erreur" } | { etat: "prete"; valeur: readonly unknown[] }): string {
  const nb = (n: number) => n.toLocaleString("fr-FR");
  const retenu = retenus === 0 ? "Aucun jeu retenu dans l'étude" : retenus === 1 ? "1 jeu retenu dans l'étude" : `${nb(retenus)} jeux retenus dans l'étude`;
  if (liste.etat === "chargement") return `${retenu} · Chargement…`;
  if (liste.etat === "erreur") return `${retenu} · Jeux de contexte illisibles`;
  const n = liste.valeur.length;
  return `${retenu} · ${n === 0 ? "aucun jeu préparé dans GeoData" : n === 1 ? "1 jeu préparé dans GeoData" : `${nb(n)} jeux préparés dans GeoData`}`;
}

export function ContextesGeoData({ retenus, modifierRetenus }: {
  /** Jeux retenus par le brouillon de l'étude (références seulement). */
  retenus: readonly ContexteGeoDataStudio05[];
  modifierRetenus: (liste: ContexteGeoDataStudio05[]) => void;
}) {
  const [liste, definirListe] = useState<Lecture<JeuListe[]>>({ etat: "chargement" });
  const [essai, definirEssai] = useState(0);
  const [ouverts, definirOuverts] = useState<ReadonlySet<string>>(new Set());
  const [etats, definirEtats] = useState<Readonly<Record<string, Lecture<EtatJeu>>>>({});
  const [annonces, definirAnnonces] = useState<Readonly<Record<string, string>>>({});
  const [imports, definirImports] = useState<Readonly<Record<string, ImportJeu>>>({});
  const [lecturesRetenus, definirLecturesRetenus] = useState<Readonly<Record<string, LectureRetenu>>>({});
  const [enCours, definirEnCours] = useState<string | null>(null);
  const controleurs = useRef(new Map<string, AbortController>());
  const retenusCourants = useRef(retenus);
  retenusCourants.current = retenus;

  useEffect(() => {
    const c = new AbortController();
    definirListe({ etat: "chargement" });
    void apiRequest<unknown>(API_JEUX_CONTEXTE, { cache: "no-store", signal: c.signal }).then((r) => {
      const jeux = lireJeux(r);
      if (!c.signal.aborted) definirListe(jeux ? { etat: "prete", valeur: jeux } : { etat: "erreur" });
    }).catch(() => { if (!c.signal.aborted) definirListe({ etat: "erreur" }); });
    return () => c.abort();
  }, [essai]);

  useEffect(() => () => { for (const c of controleurs.current.values()) c.abort(); }, []);

  const lireEtat = (id: string, signal: AbortSignal) =>
    apiRequest<unknown>(`${API_JEUX_CONTEXTE}/${encodeURIComponent(id)}/etat`, { cache: "no-store", signal }).then(lireEtatJeu);

  /** Au retour, chaque jeu retenu est relu une fois (état seulement, aucun objet sans geste). */
  const clesRetenus = retenus.map((r) => `${r.jeuId}@${r.revision}`).join(",");
  useEffect(() => {
    const c = new AbortController();
    for (const r of retenusCourants.current) {
      definirLecturesRetenus((a) => ({ ...a, [r.jeuId]: { etat: "chargement" } }));
      void lireRetenu(() => lireEtat(r.jeuId, c.signal)).then((l) => {
        if (!c.signal.aborted) definirLecturesRetenus((a) => ({ ...a, [r.jeuId]: l }));
      });
    }
    return () => c.abort();
  }, [clesRetenus]);

  const recompter = (id: string) => {
    controleurs.current.get(id)?.abort();
    const c = new AbortController();
    controleurs.current.set(id, c);
    definirEtats((avant) => ({ ...avant, [id]: { etat: "chargement" } }));
    void lireEtat(id, c.signal).then((e) => {
      if (!c.signal.aborted) definirEtats((avant) => ({ ...avant, [id]: e ? { etat: "prete", valeur: e } : { etat: "erreur" } }));
    }).catch(() => { if (!c.signal.aborted) definirEtats((avant) => ({ ...avant, [id]: { etat: "erreur" } })); });
  };

  const basculer = (id: string, ouvert: boolean) => {
    definirOuverts((avant) => {
      const s = new Set(avant);
      if (ouvert) s.add(id); else s.delete(id);
      return s;
    });
    if (ouvert) recompter(id);
    else controleurs.current.get(id)?.abort();
  };

  const annoncer = (id: string, t: string) => definirAnnonces((a) => ({ ...a, [id]: t }));

  /**
   * Import à une révision et pour des couches données : réussi, la référence est retenue dans le brouillon ; refusé
   * (409), rien n'est importé ni retenu, l'état recompté est montré.
   */
  const lancerImport = (jeuId: string, revision: number, couches: readonly Pick<CoucheEtat, "coucheId" | "versionId">[], cle: string = jeuId) => {
    definirEnCours(jeuId);
    annoncer(cle, "Import en cours : le serveur recompte chaque couche…");
    void apiRequest<unknown>(`${API_JEUX_CONTEXTE}/${encodeURIComponent(jeuId)}/import`, {
      method: "POST", cache: "no-store",
      body: JSON.stringify({ revisionAttendue: revision, couches: couches.map((c) => ({ coucheId: c.coucheId, versionId: c.versionId })) }),
    }).then((r) => {
      const lu = lireImport(r);
      if (!lu) throw new Error("import illisible");
      definirImports((a) => ({ ...a, [cle]: lu }));
      const n = lu.couches.reduce((s, c) => s + c.objets.length, 0);
      const nouvelle = retenir(retenusCourants.current, referenceDeImport(lu));
      if (nouvelle) modifierRetenus(nouvelle);
      annoncer(cle, `Import terminé : ${lu.couches.length === 1 ? "1 couche" : `${lu.couches.length} couches`}, ${n === 1 ? "1 objet" : `${n} objets`}, avec leur provenance.`
        + (nouvelle ? "" : " Référence non retenue : l'étude garde 10 jeux au plus."));
      definirLecturesRetenus((a) => ({ ...a, [jeuId]: { etat: "prete", valeur: { revision: lu.jeu.revision, couches: lu.couches.map((c) => ({
        coucheId: c.coucheId, versionId: c.versionId, titre: c.titre,
        etat: { etat: "prete", disponibles: c.objets.length, retenus: c.objets.length, plafond: c.plafond } })) } } }));
    }).catch((err: unknown) => {
      if (err instanceof ApiError && err.status === 409) {
        return traiterRefusImport(err, cle, retenusCourants.current.some((r) => r.jeuId === jeuId), {
          annoncer,
          poserEtat: (courant) => definirEtats((avant) => ({ ...avant, [jeuId]: { etat: "prete", valeur: courant } })),
          recompter: () => recompter(jeuId),
          relireListe: () => definirEssai((n) => n + 1),
          poserLectureRetenu: (l) => definirLecturesRetenus((a) => ({ ...a, [jeuId]: l })),
          lireEtat: () => lireEtat(jeuId, new AbortController().signal),
        });
      }
      annoncer(cle, err instanceof ApiError && err.status === 404 ? "Ce jeu n'existe plus dans GeoData : rien n'a été importé."
        : "Import impossible pour le moment : rien n'a été importé.");
    }).finally(() => definirEnCours(null));
  };

  const importer = (j: JeuListe) => {
    const e = etats[j.id];
    if (e?.etat !== "prete") return;
    const pretes = couchesPretes(e.valeur);
    if (pretes.length) lancerImport(j.id, e.valeur.revision, pretes);
  };

  /** Révision changée : geste explicite, jamais automatique ; couches retenues encore présentes et prêtes. */
  const passer = (r: ContexteGeoDataStudio05) => {
    const cle = cleRetenu(r.jeuId);
    definirEnCours(r.jeuId);
    void lireEtat(r.jeuId, new AbortController().signal).then((e) => {
      const couches = e ? couchesRevisionActuelle(r, e) : [];
      if (!e || couches.length === 0) {
        definirEnCours(null);
        annoncer(cle, "Aucune couche retenue n'est prête à la révision actuelle : rien n'a été importé.");
        return;
      }
      lancerImport(r.jeuId, e.revision, couches, cle);
    }).catch(() => {
      definirEnCours(null);
      annoncer(cle, "Import impossible pour le moment : rien n'a été importé.");
    });
  };

  return (
    <section aria-labelledby="as-contextes-geodata" className="as-contextes-geodata">
      {/* Règle du 22.12.2026 : section pliée par défaut, résumé d'état jamais coupé ; une lecture en échec l'ouvre. */}
      <SectionPliee data-donnees-section="contextes" entier ouvrirSi={liste.etat === "erreur"}
        titre={<><IconeAnalyse nom="file-import" taille={22} /><span id="as-contextes-geodata">Contextes GeoData</span></>}
        resume={resumeContextes(retenus.length, liste)}>
      <p>Jeux de contexte préparés dans GeoData, Cartes thématiques, Données, Mettre à disposition. Seules les couches prêtes sont importées, avec leur provenance.</p>
      {retenus.length > 0 && (
        <section aria-labelledby="as-contextes-retenus">
          <h3 id="as-contextes-retenus">Retenus dans l'étude</h3>
          <ul className="as-contexte-retenus">
            {retenus.map((r) => (
              <CarteRetenue key={r.jeuId} reference={r} lecture={lecturesRetenus[r.jeuId] ?? { etat: "chargement" }} enCours={enCours === r.jeuId}
                annonce={annonces[cleRetenu(r.jeuId)] ?? null} importe={imports[cleRetenu(r.jeuId)] ?? null}
                relire={() => lancerImport(r.jeuId, r.revision, r.couches, cleRetenu(r.jeuId))} passer={() => passer(r)}
                retirer={() => modifierRetenus(retenus.filter((x) => x.jeuId !== r.jeuId))} />
            ))}
          </ul>
        </section>
      )}
      {liste.etat === "chargement" && <p role="status">Chargement…</p>}
      {liste.etat === "erreur" && (
        <p><span role="alert">Jeux de contexte illisibles.</span>{" "}
          <button type="button" onClick={() => definirEssai((n) => n + 1)}><IconeAnalyse nom="reload" taille={18} />Réessayer</button>
        </p>
      )}
      {liste.etat === "prete" && liste.valeur.length === 0 && <p>Aucun jeu de contexte : préparez-en un dans GeoData, Cartes thématiques, Données, Mettre à disposition.</p>}
      {liste.etat === "prete" && liste.valeur.map((j) => (
        <CarteJeu key={j.id} jeu={j} etat={etats[j.id] ?? null} ouvert={ouverts.has(j.id)} enCours={enCours === j.id}
          annonce={annonces[j.id] ?? null} importe={imports[j.id] ?? null}
          basculer={(o) => basculer(j.id, o)} importer={() => importer(j)} relire={() => recompter(j.id)} />
      ))}
      </SectionPliee>
    </section>
  );
}
