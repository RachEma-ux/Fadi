import { lazy, Suspense, useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { oublierSaisiesDe } from "./lib/saisie-gardee";
import { useAuth } from "./lib/auth-context";
import { ScrollReset } from "./lib/scroll-reset";
import { RequireAuth } from "./routes/RequireAuth";
import { LoginPage } from "./routes/LoginPage";
import { RegisterPage } from "./routes/RegisterPage";
import { AppShell } from "./routes/AppShell";
import { AccueilPage } from "./routes/AccueilPage";
import { ProjectsPage } from "./routes/ProjectsPage";
import { HarmoniePage } from "./routes/HarmoniePage";
import { ParametresPage } from "./routes/ParametresPage";
import { BoitePage } from "./routes/BoitePage";
import { CollaborationPage } from "./routes/CollaborationPage";
import { AnnulerSuppressionPage, InvitationPage, MotDePasseOubliePage, ReinitialiserPage, VerifierEmailPage } from "./routes/ComptePages";

// Les pages lourdes (projet ouvert avec ses sept modules, bibliothèque des bâtiments) sont chargées à leur première ouverture ;
// l'enveloppe (connexion, accueil, liste des projets) reste légère. Le moteur de l'Atelier est lui-même un morceau séparé.
const PageConsultation = lazy(() => import("./modules/sandbox/consultation/PageConsultation").then((m) => ({ default: m.PageConsultation })));
// Contenu d'un projet montré par un autre membre : lecteurs de la Planche, chargés à la demande.
const PageContenu = lazy(() => import("./modules/projet-contenus/PageContenu").then((m) => ({ default: m.PageContenu })));
const PagePresentation = lazy(() => import("./modules/sandbox/presentation/PagePresentation").then((m) => ({ default: m.PagePresentation })));
const PageEditionFeuille = lazy(() => import("./modules/sandbox/planche/page-edition-feuille").then((m) => ({ default: m.PageEditionFeuille })));
const PageSandbox = lazy(() => import("./modules/sandbox/PageSandbox").then((m) => ({ default: m.PageSandbox })));
const Partager = lazy(() => import("./modules/projet-contenus/PartagerCarte").then((m) => ({ default: m.Partager })));
const PageGeoData = lazy(() => import("./modules/geodata/PageGeoData").then((m) => ({ default: m.PageGeoData })));
const StudioShell = lazy(() => import("./modules/studio/StudioShell").then((m) => ({ default: m.StudioShell })));
const ProjectShell = lazy(() => import("./routes/ProjectShell").then((m) => ({ default: m.ProjectShell })));
const ProjectCockpitPage = lazy(() => import("./modules/pilotage/ProjectCockpitPage").then((m) => ({ default: m.ProjectCockpitPage })));
const BuildingLibraryPage = lazy(() => import("./modules/bibliotheque/BuildingLibraryPage").then((m) => ({ default: m.BuildingLibraryPage })));
// Administration de la plateforme (comptes) : chargée à la demande, comme le Studio.
// Espace d'organisation (organisations, phase 5) : chargé à la demande.
const OrganisationsPage = lazy(() => import("./routes/organisations/OrganisationsPage").then((m) => ({ default: m.OrganisationsPage })));
const MesRevuesPage = lazy(() => import("./routes/revues/RevuesPage").then((m) => ({ default: m.MesRevuesPage })));
const RevuePage = lazy(() => import("./routes/revues/RevuesPage").then((m) => ({ default: m.RevuePage })));
// Extensions de la Planche (page de la barre latérale) : chargée à la demande.
const ExtensionsPage = lazy(() => import("./routes/addons/ExtensionsPage").then((m) => ({ default: m.ExtensionsPage })));
const OrganisationPage = lazy(() => import("./routes/organisations/OrganisationsPage").then((m) => ({ default: m.OrganisationPage })));
const AdminUsersPage = lazy(() => import("./routes/admin/AdminUsersPage").then((m) => ({ default: m.AdminUsersPage })));
const AdminJournalPage = lazy(() => import("./routes/admin/AdminJournalPage").then((m) => ({ default: m.AdminJournalPage })));
const AdminFournisseursPage = lazy(() => import("./routes/admin/AdminFournisseursPage").then((m) => ({ default: m.AdminFournisseursPage })));
const AdminTransmissionsStudio05Page = lazy(() => import("./routes/admin/AdminTransmissionsStudio05Page").then((m) => ({ default: m.AdminTransmissionsStudio05Page })));
const AdminTransmissionsStudio06Page = lazy(() => import("./routes/admin/AdminTransmissionsStudio06Page").then((m) => ({ default: m.AdminTransmissionsStudio06Page })));
const BuildingCasePage = lazy(() => import("./modules/bibliotheque/BuildingLibraryPage").then((m) => ({ default: m.BuildingCasePage })));

const Loading = () => (
  <p role="status" className="loading-notice">
    Chargement…
  </p>
);

/** Écrans d'administration masqués tant que le serveur ne les active pas pour ce compte (la protection reste serveur). */
function AdminRoute({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const refuse = !user?.adminEnabled;
  const perdu = !!user && refuse;
  // Rôle perdu : la fiche d'un fournisseur commencée ne peut plus partir.
  useEffect(() => { if (perdu) oublierSaisiesDe("fournisseurs-carte"); }, [perdu]);
  return !refuse ? <>{children}</> : <Navigate to="/accueil" replace />;
}

/**
 * Sandbox : le compte est lu ici, hors du module (frontière d'indépendance du Sandbox, `independance.test.ts`), et
 * transmis seulement pour ranger localement les images Blender par compte (F23.R).
 */
function RouteSandbox() {
  const { user } = useAuth();
  // Adresse qui nomme un autre dessin alors que la Planche est déjà à l'écran : elle ne la lit qu'à son ouverture.
  const dessin = new URLSearchParams(useLocation().search).get("planche");
  return <PageSandbox key={dessin} compteImagesBlender={user?.id ?? null} />;
}

export function App() {
  const { loading } = useAuth();

  if (loading) {
    return (
      <p role="status" className="loading-notice">
        Chargement…
      </p>
    );
  }

  return (
    <>
      {/* Avant les routes : sa remise à zéro (effet de mise en page) précède les effets des écrans qui ciblent un panneau. */}
      <ScrollReset />
      <Routes>
        <Route path="/connexion" element={<LoginPage />} />
        <Route path="/inscription" element={<RegisterPage />} />
        <Route path="/feuille-emise/:jeton" element={<Suspense fallback={<Loading />}><PageEditionFeuille /></Suspense>} />
        <Route path="/feuille-en-vigueur/:jeton" element={<Suspense fallback={<Loading />}><PageEditionFeuille courant /></Suspense>} />
        {/* Pages publiques des comptes : le jeton du lien reçu est dans le fragment (#jeton=…). */}
        <Route path="/compte/invitation" element={<InvitationPage />} />
        {/* Lien d'inscription (Issue #425) : même page, chemin distinct de celui des invitations. */}
        <Route path="/compte/creer" element={<InvitationPage />} />
        <Route path="/compte/mot-de-passe-oublie" element={<MotDePasseOubliePage />} />
        <Route path="/compte/reinitialiser" element={<ReinitialiserPage />} />
        <Route path="/compte/verifier-email" element={<VerifierEmailPage />} />
        <Route path="/compte/annuler-suppression" element={<AnnulerSuppressionPage />} />
        {/* Lien de consultation d'une Planche (cas 4, étape 7d) : copie figée, lecture seule, sans compte. */}
        <Route
          path="/consultation/:jeton"
          element={
            <Suspense fallback={<Loading />}>
              <PageConsultation />
            </Suspense>
          }
        />
        {/* Présentation 3D publiée (cas 4, lot C2, étape 5) : réservée aux organisations du propriétaire, jamais publique ; la
            page demande la connexion elle-même, sans rien montrer du projet. */}
        <Route
          path="/presentation/:jeton"
          element={
            <Suspense fallback={<Loading />}>
              <PagePresentation />
            </Suspense>
          }
        />
        {/* Planche, carte ou présentation montrée aux membres d'un projet : lecture seule, plein écran, hors de l'enveloppe. */}
        <Route
          path="/projets/:projectId/contenus/:contenuId/:genre"
          element={
            <RequireAuth>
              <Suspense fallback={<Loading />}>
                <PageContenu />
              </Suspense>
            </RequireAuth>
          }
        />

        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          <Route path="/accueil" element={<AccueilPage />} />
          <Route path="/projets" element={<ProjectsPage />} />
          {/* Studio : une seule entrée ; son enveloppe lit l'adresse et montre « adresse non reconnue » plutôt qu'un repli. */}
          <Route
            path="/studio/*"
            element={
              <Suspense fallback={<Loading />}>
                <StudioShell />
              </Suspense>
            }
          />
          {/* Sandbox : 8ᵉ module, autonome (lot 1) ; l'ancienne adresse de la Console du Studio y redirige. */}
          <Route
            path="/sandbox"
            element={
              <Suspense fallback={<Loading />}>
                <RouteSandbox />
              </Suspense>
            }
          />
          {/* GeoData : 9ᵉ module, autonome des projets (ADR-GEODATA-01/02) ; la page est la carte elle-même. */}
          <Route
            path="/geodata/*"
            element={
              <Suspense fallback={<Loading />}>
                <PageGeoData partage={(c) => <Suspense fallback={<Loading />}><Partager key={c.id} {...c} /></Suspense>} />
              </Suspense>
            }
          />
          <Route path="/collaboration" element={<CollaborationPage />} />
          <Route path="/boite" element={<BoitePage />} />
          <Route
            path="/projets/:projectId"
            element={
              <Suspense fallback={<Loading />}>
                <ProjectShell />
              </Suspense>
            }
          />
          <Route path="/projets/:projectId/pilotage" element={<Suspense fallback={<Loading />}><ProjectCockpitPage /></Suspense>} />
          <Route path="/harmonie" element={<HarmoniePage />} />
          <Route
            path="/bibliotheque/batiments"
            element={
              <Suspense fallback={<Loading />}>
                <BuildingLibraryPage />
              </Suspense>
            }
          />
          <Route
            path="/bibliotheque/batiments/:id"
            element={
              <Suspense fallback={<Loading />}>
                <BuildingCasePage />
              </Suspense>
            }
          />
          <Route path="/parametres" element={<ParametresPage />} />
          {/* Revue externe (phase 4) : espace du destinataire, hors du module projet. */}
          <Route path="/revues" element={<Suspense fallback={<Loading />}><MesRevuesPage /></Suspense>} />
          <Route path="/revues/:packageId" element={<Suspense fallback={<Loading />}><RevuePage /></Suspense>} />
          <Route path="/extensions" element={<Suspense fallback={<Loading />}><ExtensionsPage /></Suspense>} />
          <Route path="/organisations" element={<Suspense fallback={<Loading />}><OrganisationsPage /></Suspense>} />
          <Route path="/organisations/:orgId" element={<Suspense fallback={<Loading />}><OrganisationPage /></Suspense>} />
          <Route path="/admin/utilisateurs" element={<AdminRoute><Suspense fallback={<Loading />}><AdminUsersPage /></Suspense></AdminRoute>} />
          <Route path="/admin/journal" element={<AdminRoute><Suspense fallback={<Loading />}><AdminJournalPage /></Suspense></AdminRoute>} />
          <Route path="/admin/cartes" element={<AdminRoute><Suspense fallback={<Loading />}><AdminFournisseursPage /></Suspense></AdminRoute>} />
          <Route path="/admin/transmissions-studio05" element={<AdminRoute><Suspense fallback={<Loading />}><AdminTransmissionsStudio05Page /></Suspense></AdminRoute>} />
          <Route path="/admin/transmissions-studio06" element={<AdminRoute><Suspense fallback={<Loading />}><AdminTransmissionsStudio06Page /></Suspense></AdminRoute>} />
        </Route>

        <Route path="/" element={<Navigate to="/accueil" replace />} />
        <Route path="*" element={<Navigate to="/accueil" replace />} />
      </Routes>
    </>
  );
}
