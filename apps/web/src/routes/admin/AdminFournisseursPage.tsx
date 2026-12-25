/**
 * Administration de la plateforme — fournisseurs de cartes (T11-6, maquette visée le 21.12.2026). Fonds de carte
 * fournis par Fadi à tous les comptes de GeoData : MapTiler (clé dérivée posée à la main) et les fournisseurs du
 * catalogue GeoData (relais quand leurs conditions l'autorisent). Le tableau ne montre que les fournisseurs enregistrés.
 * Une clé est en écriture seule : la page ne la relit jamais et oublie la saisie dès qu'elle est envoyée. La protection
 * est au serveur (404 pour un non-administrateur, 403 sans double authentification prouvée par la session).
 */
import { useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../../lib/api";
import { dateHeure, fournisseursCarteApi, TEXTE_ESSAI, type FicheFournisseur, type ModeFournisseur, type ResultatEssai, type SaisieFournisseur, type StyleCarte } from "../../lib/fournisseurs-carte-admin";
import { IconeFournisseurs } from "../../components/comptes/IconeFournisseurs";
import { useOnline } from "../../components/SyncIndicator";
import { MfaRequired, MfaSessionRequired } from "./AdminUsersPage";
import { AvisChamp } from "../../lib/avis-champ";
import { cleBrouillonGarde } from "../../lib/saisie-gardee";
import { useFicheGardee } from "../../lib/use-saisie-gardee";
import { AdminNav } from "./AdminNav";
import "../../components/comptes/comptes.css";

const CLE_REQUETE = ["admin", "fournisseurs-carte"] as const;
const MAPTILER = "maptiler";

type Edition = { creation: true; saisie: SaisieFournisseur } | { creation: false; saisie: SaisieFournisseur; fiche: FicheFournisseur };
type Essai = { le: string; resultat: ResultatEssai };

const vide = (): SaisieFournisseur => ({
  id: "", nom: "", type: "xyz", mode: "relais", actif: true, styles: [{ id: "", libelle: "", modele: "" }], attribution: "", zoomMax: null,
  conditions: { relaisAutorise: false, exportAutorise: false, reference: null, justification: null },
});
const saisieDe = (f: FicheFournisseur): SaisieFournisseur => ({ id: f.id, nom: f.nom, type: f.type, mode: f.mode, actif: f.actif, styles: f.styles.map((s) => ({ ...s })), attribution: f.attribution, zoomMax: f.zoomMax, conditions: { ...f.conditions } });
/** Message d'erreur en phrases séparées : chacune est un texte à part, traduit tel quel (D-163). */
const messageErreur = (e: unknown): string[] => {
  if (e instanceof ApiError) {
    const erreurs = (e.body as { erreurs?: unknown } | undefined)?.erreurs;
    if (Array.isArray(erreurs) && erreurs.length) return erreurs.map(String);
    return [e.serverMessage ?? `Refus du serveur (${e.code}).`];
  }
  return ["Serveur injoignable : réessayez."];
};
const Phrases = ({ texte }: { texte: readonly string[] }) => <>{texte.map((x, i) => <span key={i}>{i > 0 && " "}<span>{x}</span></span>)}</>;
// Textes à traduire séparés des données (D-163) : le libellé d'un style reste tel quel.
const stylesDe = (f: FicheFournisseur) => (f.styles.length === 1 ? <>{"1 style : "}<span>{f.styles[0]!.libelle.toLowerCase()}</span></> : `${f.styles.length} styles`);

export function AdminFournisseursPage() {
  const online = useOnline();
  const client = useQueryClient();
  const q = useQuery({ queryKey: CLE_REQUETE, queryFn: () => fournisseursCarteApi.lister(), retry: false });
  const [edition, setEdition] = useState<Edition | null>(null);
  const [cleDe, setCleDe] = useState<string | null>(null);
  const [essais, setEssais] = useState<Record<string, Essai>>({});
  const [message, setMessage] = useState<{ ok: boolean; texte: readonly string[] } | null>(null);

  if (q.error instanceof ApiError && q.error.code === "mfa_required") return <MfaRequired />;
  if (q.error instanceof ApiError && q.error.code === "mfa_session_required") return <MfaSessionRequired />;
  if (q.error instanceof ApiError && q.error.status === 404) {
    return <main className="admin-page"><h1>Administration</h1><p role="alert">Page introuvable : l’administration est réservée aux administrateurs de la plateforme, ou n’est pas activée sur ce serveur.</p></main>;
  }
  const fournisseurs = q.data?.fournisseurs ?? [];
  const relire = () => client.invalidateQueries({ queryKey: CLE_REQUETE });

  const essayer = async (f: FicheFournisseur) => {
    try {
      const { resultat } = await fournisseursCarteApi.essayer(f.id);
      setEssais((e) => ({ ...e, [f.id]: { le: new Date().toISOString(), resultat } }));
    } catch (e) { setMessage({ ok: false, texte: messageErreur(e) }); }
  };
  const supprimer = async (f: FicheFournisseur) => {
    if (!window.confirm(`Supprimer le fournisseur « ${f.nom} » et sa clé ? Ses fonds disparaissent de GeoData pour tous les comptes.`)) return;
    try {
      await fournisseursCarteApi.supprimer(f.id);
      if (edition && !edition.creation && edition.fiche.id === f.id) setEdition(null);
      if (cleDe === f.id) setCleDe(null);
      setMessage({ ok: true, texte: [`Fournisseur « ${f.nom} » supprimé.`] });
      await relire();
    } catch (e) { setMessage({ ok: false, texte: messageErreur(e) }); }
  };
  const ficheCle = fournisseurs.find((f) => f.id === cleDe) ?? null;

  return (
    <main className="admin-page" data-admin-fournisseurs>
      <h1>Administration</h1>
      <AdminNav />
      <section className="panel" aria-labelledby="admin-fournisseurs-titre">
        <div className="admin-fournisseurs-entete">
          <div>
            <h2 id="admin-fournisseurs-titre"><IconeFournisseurs nom="carte" taille={22} />Fournisseurs de cartes</h2>
            <p className="panel-sub">Fonds de carte fournis par Fadi à tous les comptes de GeoData. Les clés sont chiffrées sur le serveur et ne sont jamais réaffichées.</p>
            <p className="panel-sub">Seuls MapTiler et les fournisseurs du catalogue GeoData peuvent être ajoutés.</p>
          </div>
          <button type="button" className="button-primary" data-fournisseur-ajouter disabled={!online} onClick={() => { setEdition({ creation: true, saisie: vide() }); setMessage(null); }}><IconeFournisseurs nom="ajouter" />Ajouter un fournisseur</button>
        </div>
        {message && <p role={message.ok ? "status" : "alert"} className={message.ok ? "h7-muted" : "form-error"} data-fournisseurs-message><Phrases texte={message.texte} /></p>}
        {q.isLoading && <p className="h7-muted">Chargement…</p>}
        {q.data && (fournisseurs.length === 0 ? <p className="h7-muted" data-fournisseurs-vide>Aucun fournisseur enregistré : GeoData ne propose que les fonds configurés sur ce serveur et les clés personnelles.</p> : (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="Fournisseurs de cartes">
            <table className="admin-table admin-fournisseurs-table">
              <thead><tr><th>Fournisseur</th><th>Mode</th><th>Clé</th><th>État</th><th>Actions</th></tr></thead>
              <tbody>
                {fournisseurs.map((f) => {
                  const cle = f.secrets.find((s) => s.nature === f.natureCle);
                  const essai = essais[f.id];
                  return (
                    <tr key={f.id} data-fournisseur={f.id}>
                      <td data-label="Fournisseur"><strong>{f.nom}</strong><small className="h7-muted">{stylesDe(f)}</small></td>
                      <td data-label="Mode">
                        <span className="admin-fournisseurs-mode"><IconeFournisseurs nom={f.mode === "relais" ? "relais" : "cle"} />{f.mode === "relais" ? "Relais" : "Clé dérivée"}</span>
                        <small className="h7-muted">{f.mode === "relais" ? "Relais autorisé par les conditions" : "Restreinte à l’adresse de Fadi"}</small>
                      </td>
                      <td data-label="Clé">
                        {!f.cleRequise ? <span className="admin-fournisseurs-cle ok"><IconeFournisseurs nom="valide" />Non requise</span>
                          : cle?.present && cle.poseLe ? <span className="admin-fournisseurs-cle ok"><IconeFournisseurs nom="valide" />{"Posée le "}<span>{dateHeure(cle.poseLe).date}</span></span>
                            : <span className="admin-fournisseurs-cle attente"><IconeFournisseurs nom="alerte" />Absente</span>}
                      </td>
                      <td data-label="État">
                        {f.utilisable ? <span className="badge" data-fournisseur-etat="utilisable"><i />Utilisable</span>
                          : <span className="badge badge-validation-none" data-fournisseur-etat={f.actif ? "inutilisable" : "inactif"}><i />{f.actif ? "Inutilisable" : "Inactif"}</span>}
                      </td>
                      <td data-label="Actions">
                        <div className="admin-trash-actions">
                          <button type="button" className="button-secondary" data-fournisseur-essayer disabled={!online} onClick={() => void essayer(f)}><IconeFournisseurs nom="essayer" />Essayer</button>
                          <button type="button" className="button-secondary" data-fournisseur-modifier disabled={!online} onClick={() => { setEdition({ creation: false, saisie: saisieDe(f), fiche: f }); setMessage(null); }}><IconeFournisseurs nom="modifier" />Modifier</button>
                          {f.cleRequise && <button type="button" className="button-secondary" data-fournisseur-cle disabled={!online} onClick={() => { setCleDe(f.id); setMessage(null); }}><IconeFournisseurs nom="cle" />Clé</button>}
                          <button type="button" className="danger-button" data-fournisseur-supprimer disabled={!online} onClick={() => void supprimer(f)}><IconeFournisseurs nom="supprimer" />Supprimer</button>
                        </div>
                        {essai && (() => {
                          const { date, heure } = dateHeure(essai.le);
                          const ok = essai.resultat === "valide";
                          return <p role="status" className={ok ? "admin-fournisseurs-essai ok" : "admin-fournisseurs-essai refus"} data-fournisseur-essai={essai.resultat}><IconeFournisseurs nom={ok ? "valide" : "refuse"} />{`Essai du ${date} à ${heure} : ${TEXTE_ESSAI[essai.resultat]}`}</p>;
                        })()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </section>
      {(edition || ficheCle) && (
        <div className="admin-fournisseurs-bas">
          {edition && <FormulaireFournisseur key={edition.creation ? "creation" : `${edition.fiche.id}:${edition.fiche.revision}`} edition={edition} online={online}
            onAnnuler={() => setEdition(null)}
            onEnregistre={async (f) => { setEdition(null); setMessage({ ok: true, texte: [`Fournisseur « ${f.nom} » enregistré.`] }); await relire(); }} />}
          {ficheCle && <PanneauCle key={ficheCle.id} fiche={ficheCle} online={online} onChange={relire} />}
        </div>
      )}
    </main>
  );
}

const LIBELLES_FOURNISSEUR = { id: "Identifiant", nom: "Nom affiché", type: "Type", mode: "Mode d’accès", actif: "État", styles: "Styles", attribution: "Attribution", zoomMax: "Zoom maximal", conditions: "Conditions du fournisseur" } as const;
function FormulaireFournisseur({ edition, online, onAnnuler, onEnregistre }: { edition: Edition; online: boolean; onAnnuler: () => void; onEnregistre: (f: FicheFournisseur) => Promise<void> }) {
  // Fiche gardée quand la page est quittée ; la clé du fournisseur, elle, ne l'est jamais (`PanneauCle`).
  const { s, changer: setS, ecarts, vider, enregistree } = useFicheGardee<SaisieFournisseur>(edition.creation ? cleBrouillonGarde("fournisseurs-carte", "nouveau") : cleBrouillonGarde("fournisseurs-carte", "fiche", edition.fiche.id), edition.saisie, LIBELLES_FOURNISSEUR);
  const [erreur, setErreur] = useState<readonly string[] | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const maptiler = s.id === MAPTILER;
  const set = (patch: Partial<SaisieFournisseur>) => setS((x) => ({ ...x, ...patch }));
  const setCond = (patch: Partial<SaisieFournisseur["conditions"]>) => setS((x) => ({ ...x, conditions: { ...x.conditions, ...patch } }));
  const setStyle = (i: number, patch: Partial<StyleCarte>) => setS((x) => ({ ...x, styles: x.styles.map((st, j) => (j === i ? { ...st, ...patch } : st)) }));
  const envoyer = async (e: FormEvent) => {
    e.preventDefault();
    setEnvoi(true);
    setErreur(null);
    // MapTiler est du type maptiler, en clé dérivée seulement (aucun accord de relais) ; tout autre fournisseur est XYZ.
    const saisie: SaisieFournisseur = { ...s, id: s.id.trim(), type: maptiler ? "maptiler" : "xyz", mode: maptiler ? "cle-derivee" : s.mode, conditions: { ...s.conditions, relaisAutorise: maptiler ? false : s.conditions.relaisAutorise } };
    try {
      const r = edition.creation ? await fournisseursCarteApi.creer(saisie) : await fournisseursCarteApi.remplacer(saisie, edition.fiche.revision);
      enregistree(s, edition.creation ? edition.saisie : saisieDe(r.fournisseur));
      await onEnregistre(r.fournisseur);
    } catch (err) { setErreur(messageErreur(err)); } finally { setEnvoi(false); }
  };
  const titre = edition.creation ? "Ajouter un fournisseur" : `Modifier : ${edition.fiche.nom}`;
  return (
    <section className="panel admin-fournisseurs-fiche" aria-labelledby="admin-fournisseur-fiche" data-fournisseur-fiche>
      <h2 id="admin-fournisseur-fiche"><IconeFournisseurs nom="modifier" taille={20} />{titre}</h2>
      {!edition.creation && <p className="panel-sub">{`Révision ${edition.fiche.revision}, modifiée le ${dateHeure(edition.fiche.modifieLe).date}.`}</p>}
      <form className="account-form" onSubmit={(e) => void envoyer(e)}>
        <div className="admin-fournisseurs-ligne">
          <label>Identifiant<input name="id" value={s.id} readOnly={!edition.creation} required maxLength={40} onChange={(e) => set({ id: e.target.value })} /><small className="h7-muted">Fixé à la création.</small></label>
          <label>Nom affiché<input name="nom" value={s.nom} required maxLength={60} onChange={(e) => set({ nom: e.target.value })} /></label>
          <label>Zoom maximal<input name="zoomMax" type="number" min={1} max={24} value={s.zoomMax ?? ""} onChange={(e) => set({ zoomMax: e.target.value === "" ? null : Number(e.target.value) })} /><small className="h7-muted">Vide : celui du fournisseur.</small></label>
        </div>
        <fieldset>
          <legend>Mode d’accès</legend>
          <label className="admin-fournisseurs-choix"><input type="radio" name="mode" checked={maptiler || s.mode === "cle-derivee"} onChange={() => set({ mode: "cle-derivee" as ModeFournisseur })} />Clé dérivée : le navigateur reçoit une clé restreinte à l’adresse de Fadi</label>
          <label className="admin-fournisseurs-choix"><input type="radio" name="mode" checked={!maptiler && s.mode === "relais"} disabled={maptiler} onChange={() => set({ mode: "relais" })} />Relais par le serveur : aucune clé au navigateur</label>
          {maptiler && <p className="admin-fournisseurs-avis"><IconeFournisseurs nom="info" />Indisponible pour MapTiler : aucun accord de relais n’est déclaré.</p>}
        </fieldset>
        <fieldset>
          <legend>Styles <small className="h7-muted">{"(adresse de tuiles en https, jetons {z}, {x}, {y} et {cle})"}</small></legend>
          {s.styles.map((st, i) => (
            <div className="admin-fournisseurs-style" key={i}>
              <input aria-label="Identifiant du style" value={st.id} required maxLength={40} onChange={(e) => setStyle(i, { id: e.target.value })} />
              <input aria-label="Libellé du style" value={st.libelle} required maxLength={60} onChange={(e) => setStyle(i, { libelle: e.target.value })} />
              <input aria-label="Adresse de tuiles" value={st.modele} required maxLength={500} translate="no" onChange={(e) => setStyle(i, { modele: e.target.value })} />
              <button type="button" className="link-button admin-fournisseurs-retirer-style" aria-label={`Retirer le style ${st.libelle || i + 1}`} disabled={s.styles.length <= 1} onClick={() => set({ styles: s.styles.filter((_, j) => j !== i) })}><IconeFournisseurs nom="retirer-style" taille={18} /></button>
            </div>
          ))}
          <button type="button" className="button-secondary" disabled={s.styles.length >= 10} onClick={() => set({ styles: [...s.styles, { id: "", libelle: "", modele: "" }] })}><IconeFournisseurs nom="ajouter-style" />Ajouter un style</button>
        </fieldset>
        <label>Attribution<input name="attribution" value={s.attribution} required maxLength={200} onChange={(e) => set({ attribution: e.target.value })} /><small className="h7-muted">Obligatoire : affichée sur chaque carte, telle que l’exigent les conditions du fournisseur.</small></label>
        <fieldset>
          <legend>Conditions du fournisseur</legend>
          <label className="admin-fournisseurs-choix"><input type="checkbox" checked={!maptiler && s.conditions.relaisAutorise} disabled={maptiler} onChange={(e) => setCond({ relaisAutorise: e.target.checked })} />Les conditions autorisent le relais des tuiles par le serveur de Fadi</label>
          <label className="admin-fournisseurs-choix"><input type="checkbox" checked={s.conditions.exportAutorise} onChange={(e) => setCond({ exportAutorise: e.target.checked })} />Les conditions autorisent l’export d’une carte sur ce fond</label>
        </fieldset>
        <label>Référence des conditions<input name="reference" value={s.conditions.reference ?? ""} maxLength={300} onChange={(e) => setCond({ reference: e.target.value || null })} /><small className="h7-muted">Adresse des conditions ou référence d’un accord, jamais une clé.</small></label>
        <label>Justification<input name="justification" value={s.conditions.justification ?? ""} maxLength={500} placeholder="Requise si l’export est autorisé." onChange={(e) => setCond({ justification: e.target.value || null })} /></label>
        {ecarts.map((avis, i) => <AvisChamp key={i} id={`fournisseur-ecart-${i}`} avis={avis} />)}
        {erreur && <p role="alert" className="form-error" data-fournisseur-erreur><Phrases texte={erreur} /></p>}
        <div className="admin-trash-actions">
          <button type="submit" className="button-primary" data-fournisseur-enregistrer disabled={!online || envoi}><IconeFournisseurs nom="enregistrer" />Enregistrer</button>
          <button type="button" className="button-secondary" onClick={() => { vider(); onAnnuler(); }}>Annuler</button>
        </div>
      </form>
    </section>
  );
}

export function PanneauCle({ fiche, online, onChange }: { fiche: FicheFournisseur; online: boolean; onChange: () => Promise<void> }) {
  const [valeur, setValeur] = useState("");
  const [etat, setEtat] = useState<{ ok: boolean; texte: readonly string[] } | null>(null);
  const [sansChiffrement, setSansChiffrement] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [origine, setOrigine] = useState(false);
  // Revue de A (P1) : la nature suit le mode de la fiche ; changer de mode ne réutilise jamais la clé de l'autre nature.
  const nature = fiche.natureCle;
  const navigateur = nature === "jeton-navigateur";
  const cle = fiche.secrets.find((s) => s.nature === nature);
  const agir = async (f: () => Promise<void>, ok: string) => {
    setEnvoi(true);
    setEtat(null);
    try {
      await f();
      setEtat({ ok: true, texte: [ok] });
      await onChange();
    } catch (e) {
      if (e instanceof ApiError && e.code === "encryption_unavailable") setSansChiffrement(true);
      else setEtat({ ok: false, texte: messageErreur(e) });
    } finally {
      // La saisie est oubliée dès l'envoi, réussi ou non : la page ne garde jamais une clé ; la confirmation est
      // redemandée à chaque pose.
      setValeur("");
      setOrigine(false);
      setEnvoi(false);
    }
  };
  return (
    <section className="panel admin-fournisseurs-cle-panneau" aria-labelledby="admin-fournisseur-cle" data-fournisseur-cle-panneau>
      <h2 id="admin-fournisseur-cle"><IconeFournisseurs nom="cle" taille={20} />{navigateur ? `Clé navigateur : ${fiche.nom}` : `Clé serveur : ${fiche.nom}`}</h2>
      <p className="h7-muted" data-fournisseur-cle-usage>
        {navigateur
          ? "Remise au navigateur des comptes GeoData actifs (fond, altimétrie, Parcelle) ; chaque remise est inscrite au journal, sans la valeur."
          : "Utilisée par le serveur de Fadi pour le relais seulement ; jamais remise au navigateur."}
      </p>
      <p className="admin-fournisseurs-note"><IconeFournisseurs nom="chiffre" />Chiffrée sur le serveur, jamais réaffichée.</p>
      {cle?.present && cle.poseLe && (
        <p className="admin-fournisseurs-cle ok" data-fournisseur-cle-posee><IconeFournisseurs nom="valide" />
          {navigateur && cle.origineConfirmee
            ? `Clé posée le ${dateHeure(cle.poseLe).date} à ${dateHeure(cle.poseLe).heure}, origine confirmée.`
            : `Clé posée le ${dateHeure(cle.poseLe).date} à ${dateHeure(cle.poseLe).heure}.`}
        </p>
      )}
      {sansChiffrement && (
        <p role="alert" className="form-error admin-fournisseurs-avis" data-fournisseur-sans-chiffrement><IconeFournisseurs nom="alerte" />Le chiffrement des secrets n’est pas configuré sur ce serveur : aucune clé n’est enregistrée.</p>
      )}
      <form className="account-form" onSubmit={(e) => { e.preventDefault(); if (valeur && (!navigateur || origine)) void agir(() => fournisseursCarteApi.poserCle(fiche.id, nature, valeur, origine), "Clé enregistrée."); }}>
        <label>Nouvelle clé
          <span className="admin-fournisseurs-saisie-cle">
            <input type="password" name="cle" autoComplete="off" spellCheck={false} translate="no" maxLength={2000} value={valeur} placeholder="Saisir la clé pour la remplacer" onChange={(e) => setValeur(e.target.value)} />
            <IconeFournisseurs nom="masque" taille={18} />
          </span>
          <small className="h7-muted">La valeur saisie n’est ni affichée ni conservée par la page.</small>
        </label>
        {navigateur && (
          <div className="admin-fournisseurs-origine" data-fournisseur-cle-origine>
            <label className="admin-fournisseurs-choix"><input type="checkbox" name="origineRestreinte" checked={origine} onChange={(e) => setOrigine(e.target.checked)} />Je confirme que cette clé est restreinte à l’adresse de Fadi chez le fournisseur.</label>
            <small className="h7-muted">Exigé : sans cette confirmation, le serveur refuse la clé.</small>
          </div>
        )}
        {fiche.type === "maptiler" && <p className="h7-muted">Pour MapTiler, posez une clé restreinte à l’adresse de Fadi, créée dans votre compte MapTiler, jamais la clé principale.</p>}
        {etat && <p role={etat.ok ? "status" : "alert"} className={etat.ok ? "h7-muted" : "form-error"}><Phrases texte={etat.texte} /></p>}
        <div className="admin-trash-actions">
          <button type="submit" className="button-primary" data-fournisseur-cle-enregistrer disabled={!online || envoi || !valeur || sansChiffrement || (navigateur && !origine)}><IconeFournisseurs nom="enregistrer-cle" />Enregistrer la clé</button>
          {cle?.present && <button type="button" className="danger-button" data-fournisseur-cle-retirer disabled={!online || envoi} onClick={() => { if (window.confirm(`Retirer la clé de « ${fiche.nom} » ? Ses fonds disparaissent de GeoData.`)) void agir(() => fournisseursCarteApi.retirerCle(fiche.id, nature), "Clé retirée."); }}><IconeFournisseurs nom="retirer-cle" />Retirer la clé</button>}
        </div>
        <p className="h7-muted">Chaque pose et chaque retrait sont inscrits au journal d’activité.</p>
      </form>
    </section>
  );
}
