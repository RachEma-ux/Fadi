/**
 * B7-2 · écran « Rôles GeoData » de l'administrateur GeoData (☰ › Administration GeoData) : qui porte chaque rôle, donner
 * un rôle à une adresse exacte, retirer un rôle. Deux temps et un motif pour chaque geste. Le serveur refait tous les
 * contrôles, dont celui du dernier administrateur.
 */
import { useCallback, useEffect, useState } from "react";
import type { RoleGeoData } from "@parcours/geodata-model";
import {
  adresseSaisie, comptesDuRole, dernierAdministrateur, effetDon, effetRetrait, resumeComptes, roleDecrit, ROLES, type AttributionRecue,
} from "../administration-roles-ops";
import { dateFr, motifValable } from "../administration-versions-ops";
import { apiAdministration, ErreurGeoData } from "../client";
import { ConfirmationGeste } from "./ConfirmationGeste";
import { IconeTabler } from "./IconeTabler";

const texteErreur = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Second temps d'un geste : saisie du motif, envoi, refus affiché sur place. */
function GesteConfirme(p: {
  readonly titre: string; readonly effets: readonly string[]; readonly danger: boolean;
  readonly envoyer: (motif: string) => Promise<void>; readonly onAbandon: () => void;
}) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [refus, setRefus] = useState<readonly string[]>([]);
  const confirmer = async () => {
    const m = motifValable(motif);
    if (m === null || envoi) return;
    setEnvoi(true); setRefus([]);
    try { await p.envoyer(m); } catch (e) { setRefus([texteErreur(e)]); } finally { setEnvoi(false); }
  };
  return <ConfirmationGeste titre={p.titre} effets={p.effets} danger={p.danger} motif={motif} envoi={envoi} refus={refus} onMotif={setMotif}
    onConfirmer={() => void confirmer()} onAbandon={p.onAbandon} />;
}

function DonnerRole(p: { readonly onFait: (avis: string) => void }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<RoleGeoData>("gestionnaire-donnees");
  const [confirme, setConfirme] = useState(false);
  const adresse = adresseSaisie(email);
  const envoyer = async (motif: string) => {
    const r = await apiAdministration.donnerRole(adresse!, role, motif);
    setEmail(""); setConfirme(false);
    p.onFait(r.resultat === "deja" ? "Ce compte a déjà ce rôle : rien n'a changé." : "Rôle donné.");
  };
  return (
    <div className="gd-gabarit-formulaire" data-gd-donner-role>
      <label>Adresse e-mail exacte du compte
        <input type="email" value={email} maxLength={254} autoComplete="off" spellCheck={false} disabled={confirme} onChange={(e) => setEmail(e.target.value)} data-gd-adresse /></label>
      <label>Rôle
        <select value={role} disabled={confirme} onChange={(e) => setRole(e.target.value as RoleGeoData)} data-gd-role>
          {ROLES.map((r) => <option key={r.role} value={r.role}>{r.nom}</option>)}
        </select></label>
      {!confirme && <div className="gd-actions"><button type="button" disabled={!adresse} onClick={() => setConfirme(true)} data-gd-donner>
        <IconeTabler nom="plus" /> Donner ce rôle</button></div>}
      {confirme && <GesteConfirme titre="Confirmer l'attribution du rôle" effets={effetDon(role)} danger={false} envoyer={envoyer} onAbandon={() => setConfirme(false)} />}
    </div>
  );
}

function LigneCompte(p: { readonly attribution: AttributionRecue; readonly dernier: boolean; readonly onFait: (avis: string) => void; readonly onPerimee: () => void }) {
  const x = p.attribution;
  const [ouvert, setOuvert] = useState(false);
  const envoyer = async (motif: string) => {
    try {
      await apiAdministration.retirerRole(x.userId, x.role, motif);
    } catch (e) {
      // Rôles changés entre-temps par un autre compte : la liste est relue.
      if (e instanceof ErreurGeoData && (e.statut === 404 || e.code === "dernier_administrateur")) p.onPerimee();
      throw e;
    }
    p.onFait("Rôle retiré.");
  };
  const le = dateFr(x.attribueLe);
  return (
    <li className="gd-carte-couche">
      <strong translate="no">{x.email}</strong>
      <p className="gd-discret">{le ? `Rôle donné le ${le}` : "Date : Non évalué"}</p>
      {!x.actif && <p className="gd-discret">Ce compte n'est pas actif.</p>}
      {p.dernier && <p className="gd-discret" data-gd-dernier>Dernier administrateur : donnez d'abord ce rôle à un autre compte pour pouvoir le retirer.</p>}
      {!p.dernier && !ouvert && <div className="gd-actions"><button type="button" onClick={() => setOuvert(true)} data-gd-retirer>
        <IconeTabler nom="row-remove" /> Retirer ce rôle</button></div>}
      {ouvert && <GesteConfirme titre="Confirmer le retrait du rôle" effets={effetRetrait(x)} danger envoyer={envoyer} onAbandon={() => setOuvert(false)} />}
    </li>
  );
}

/** Contenu de l'écran, sans lecture réseau. */
export function VueRoles(p: {
  readonly attributions: readonly AttributionRecue[] | null; readonly erreur: string | null; readonly avis: string | null;
  readonly onFermer: () => void; readonly onFait: (avis: string) => void; readonly onPerimee: () => void;
}) {
  const lues = p.attributions;
  return (
    <section className="gd-ecran-gabarits gd-administration" role="dialog" aria-modal="false" aria-labelledby="gd-roles-titre" data-gd-administration-roles>
      <div className="gd-gabarits-entete">
        <h2 id="gd-roles-titre"><IconeTabler nom="shield-lock" /> Rôles GeoData</h2>
        <button type="button" onClick={p.onFermer} data-gd-fermer><IconeTabler nom="arrow-left" /> Retour à la carte</button>
      </div>
      <p className="gd-discret">Réservé à l'administrateur GeoData. Ces rôles ne valent que pour GeoData.</p>
      {p.avis && <p role="status">{p.avis}</p>}
      {p.erreur && <p role="alert" className="gd-alerte">Rôles illisibles : <span>{p.erreur}</span></p>}
      {!lues && !p.erreur && <p className="gd-discret">Lecture des rôles…</p>}
      {lues && ROLES.map((r) => {
        const comptes = comptesDuRole(lues, r.role);
        return (
          <details key={r.role} className="gd-carte-couche" data-gd-section={r.role}>
            <summary className="gd-jeu-sommaire">
              <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
              <span className="gd-jeu-texte"><span className="gd-jeu-titre">{roleDecrit(r.role).nom}</span><span className="gd-discret">{resumeComptes(comptes.length)}</span></span>
            </summary>
            <p className="gd-discret">{r.permet}</p>
            <ul className="gd-liste">{comptes.map((x) => <LigneCompte key={x.userId} attribution={x} dernier={dernierAdministrateur(lues, x)} onFait={p.onFait} onPerimee={p.onPerimee} />)}</ul>
          </details>
        );
      })}
      {lues && (
        <details className="gd-carte-couche" data-gd-section="donner">
          <summary className="gd-jeu-sommaire">
            <span className="gd-jeu-chevron"><IconeTabler nom="chevron-right" /></span>
            <span className="gd-jeu-texte"><span className="gd-jeu-titre">Donner un rôle</span></span>
          </summary>
          <DonnerRole onFait={p.onFait} />
        </details>
      )}
    </section>
  );
}

export function AdministrationRoles(p: { readonly onFermer: () => void }) {
  const [attributions, setAttributions] = useState<readonly AttributionRecue[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [avis, setAvis] = useState<string | null>(null);
  const charger = useCallback(async () => {
    try {
      setAttributions((await apiAdministration.roles()).roles);
      setErreur(null);
    } catch (e) {
      // Rôle perdu (403) : la liste des comptes n'est plus à montrer ; autre échec : la dernière liste lue reste visible.
      if (e instanceof ErreurGeoData && e.statut === 403) setAttributions(null);
      setErreur(texteErreur(e));
    }
  }, []);
  useEffect(() => { void charger(); }, [charger]);
  return <VueRoles attributions={attributions} erreur={erreur} avis={avis} onFermer={p.onFermer}
    onPerimee={() => { setAvis("Les rôles ont changé entre-temps : la liste est relue, vérifiez-la avant de recommencer."); void charger(); }}
    onFait={(texte) => { setAvis(texte); void charger(); }} />;
}
