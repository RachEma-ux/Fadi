/**
 * Administration : ce qui reste en base des comptes fermés, en nombres seulement. Le relevé se lance à l'ouverture de la
 * section ; il ne fait que lire. Une table illisible est dite, jamais comptée zéro.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { accountApi, type ReleveComptesFermes } from "../../lib/api";
import { LOCALE, NOMBRES } from "../../lib/i18n";
import { SectionPliee } from "../SectionPliee";
import { apiMessage } from "./ComptesUI";

const A_EFFACER: readonly [keyof ReleveComptesFermes["aEffacer"], string][] = [
  ["planches", "Planches, versions et fichiers importés"],
  ["sites", "Sites de projet et parcelles"],
  ["geodata", "Zones, cartes et sources GeoData"],
  ["etudes", "Études des Studios 05 et 06"],
  ["liens", "Liens de partage et présentations"],
  ["preferences", "Préférences et réglages"],
];
const GARDE: readonly [keyof ReleveComptesFermes["garde"], string][] = [
  ["etudes", "Études publiées chez autrui et feuilles émises, sans nom"],
  ["contributions", "Commentaires, révisions et décisions, « Compte supprimé »"],
  ["journaux", "Journaux, identifiant seul"],
];
const nombre = (n: number) => n.toLocaleString(NOMBRES);
const pluriel = (n: number, un: string, plusieurs: string) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;
const somme = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

export function ComptesFermes() {
  const corbeille = useQuery({ queryKey: ["admin", "trash"], queryFn: accountApi.adminTrash, retry: false }).data;
  const [ouvert, setOuvert] = useState(false);
  const q = useQuery({ queryKey: ["admin", "closed-accounts"], queryFn: accountApi.adminClosedAccounts, enabled: ouvert, retry: false });
  const r = q.data;
  return (
    <section className="panel" data-comptes-fermes>
      <SectionPliee titre="Comptes fermés : données restantes" onOuverture={setOuvert}
        resume={corbeille ? `${pluriel(corbeille.closedAccounts, "compte fermé", "comptes fermés")} · ${pluriel(corbeille.items.length, "suppression en attente", "suppressions en attente")}` : ""}>
        <p className="panel-sub">Des nombres seulement, sans adresse, nom ni contenu. Rien ne s’efface d’ici.</p>
        {q.isLoading && <p role="status">Lecture en cours…</p>}
        {q.isError && <p role="alert">{apiMessage(q.error, "Relevé indisponible.")}</p>}
        {r && (
          <>
            {r.tablesNonLues > 0 && <p role="alert">{r.tablesNonLues > 1 ? `Relevé incomplet : ${nombre(r.tablesNonLues)} tables n’ont pas pu être lues.` : "Relevé incomplet : une table n’a pas pu être lue."}</p>}
            <h3>{`Encore en base : ${pluriel(somme(r.aEffacer), "ligne", "lignes")}`}</h3>
            <ul>{A_EFFACER.map(([cle, titre]) => <li key={cle}>{`${titre} : ${nombre(r.aEffacer[cle])}`}</li>)}</ul>
            {r.effacementsProgrammes > 0 && <p data-effacements-programmes>{`Effacement programmé à la date annoncée : ${pluriel(r.effacementsProgrammes, "compte fermé", "comptes fermés")}.`}</p>}
            <h3>{`Gardé : ${pluriel(somme(r.garde), "ligne", "lignes")}`}</h3>
            <ul>{GARDE.map(([cle, titre]) => <li key={cle}>{`${titre} : ${nombre(r.garde[cle])}`}</li>)}</ul>
            <p><small className="h7-muted">{`Nombres relevés le ${new Date(r.releveLe).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" })}.`}</small></p>
          </>
        )}
      </SectionPliee>
    </section>
  );
}
