import { useCallback, useEffect, useRef, useState } from 'react';
import POForm from './components/POForm';
import POList from './components/POList';
import POArchive from './components/POArchive';
import PaymentApprovalRun from './components/PaymentApprovalRun';
import NoticeOutbox from './components/NoticeOutbox';
import PaymentReleaseWorklist from './components/PaymentReleaseWorklist';
import Developments from './components/Developments';
import CVRPortfolio from './components/CVRPortfolio';
import CertificateRegister from './components/CertificateRegister';
import AdministrationModule from './components/admin/AdministrationModule';
import AdminPlatformProvisioningPage from './components/admin/AdminPlatformProvisioningPage';
import BrandHeader from './components/Brandheader';
import ApplicationSidebar from './components/ApplicationSidebar';
import BuildLiteHome from './components/BuildLiteHome';
import { CommercialAssistantProvider } from './commercialAssistant/CommercialAssistantContext';
import CommercialAssistantDrawer from './commercialAssistant/CommercialAssistantDrawer';
import { AdministrationWorkspace, CommercialWorkspace } from './components/layout/WorkspaceShell';
import { NavigationProvider } from './navigation/NavigationContext';
import { UnsavedChangesProvider } from './navigation/UnsavedChangesProvider.jsx';
import { useOptionalUnsavedChanges } from './navigation/UnsavedChangesContext.js';
import { dismissSetupAssistant } from './setup/SetupAssistant';
import { buildPoFormSeedFromSetup, loadSetupDraft } from './setup/setupDraft';
import { useBuildLitePrincipal } from './auth/BuildLiteAuthProvider';
import {
  CVR_AUTHORITY_CONFIGURATION_MESSAGE,
  isCvrAuthorityConfigurationValid,
} from './cvr/cvrPeriodAuthority';
import { shouldEnterCompanyReadiness } from './navigation/startupDestination';
import { parseSubcontractOrderKey } from './payments/packageKeyMigration';
import {
  homeApplicationRoute,
  parseApplicationRoute,
  writeApplicationRoute,
} from './navigation/applicationRoute';
import './styles/brand.css';
import './styles/po-module.css';

const HOME_VIEW = 'home';

function PlatformProvisioningApplication() {
  return <div id="app" className="platform-provisioning-app">
    <main className="po-app-main">
      <AdministrationWorkspace>
        <section className="po-module-card">
          <p className="po-eyebrow">Company setup</p>
          <h1>No company has been provisioned yet</h1>
          <p>Create the first company and its initial authorised administrator to begin using BuildLite.</p>
        </section>
        <AdminPlatformProvisioningPage />
      </AdministrationWorkspace>
    </main>
  </div>;
}

function TenantApplicationContent() {
  const principal = useBuildLitePrincipal();
  const unsavedChanges = useOptionalUnsavedChanges();
  const [initialRoute] = useState(() => parseApplicationRoute());
  const currentRouteRef = useRef(initialRoute);
  const [tab, setTab] = useState(
    initialRoute.view === 'setup' ? HOME_VIEW : initialRoute.view
  );
  const [setupLaunchSeed, setSetupLaunchSeed] = useState(null);
  const [listFocusPo, setListFocusPo] = useState(null);
  const [cvrNav, setCvrNav] = useState({
    developmentId: initialRoute.developmentId,
    periodKey: initialRoute.periodKey,
    cvrSubview: initialRoute.cvrSubview,
    cvrHierarchyFilterKey: initialRoute.cvrHierarchyFilterKey,
    workspaceTab: initialRoute.workspaceTab,
    packageKey: initialRoute.packageKey,
    packageTab: initialRoute.packageTab,
    plotMasterView: initialRoute.plotMasterView,
    certificateId: initialRoute.certificateId,
    certificateSearch: initialRoute.certificateSearch,
    certificateDevelopmentId: initialRoute.certificateDevelopmentId,
    certificateSupplierId: initialRoute.certificateSupplierId,
    certificateStatus: initialRoute.certificateStatus,
    certificateSort: initialRoute.certificateSort,
    certificatePage: initialRoute.certificatePage,
  });
  const [cvrRefresh, setCvrRefresh] = useState(0);
  const [adminDashboardReset, setAdminDashboardReset] = useState(0);
  const [adminLaunch, setAdminLaunch] = useState(
    initialRoute.administrationSection
      ? { section: initialRoute.administrationSection, companyTab: initialRoute.companyTab, returnDevelopment: null }
      : null
  );
  const [navigationOrigin, setNavigationOrigin] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const openSidebar = useCallback(() => setSidebarOpen(true), []);
  const toggleSidebar = useCallback(() => setSidebarCollapsed(value => !value), []);

  useEffect(() => {
    if (!localStorage.getItem('userEmail')) localStorage.setItem('userEmail', 'accounts@example.co.uk');
    if (!localStorage.getItem('userName')) localStorage.setItem('userName', 'Commercial Manager');
  }, []);

  const applyCanonicalRoute = useCallback((route) => {
    const next = route || homeApplicationRoute();
    currentRouteRef.current = next;
    setTab(next.view === 'setup' ? HOME_VIEW : next.view);
    setAdminLaunch(next.view === 'administration' && next.administrationSection
      ? {
          section: next.administrationSection,
          companyTab: next.companyTab,
          returnDevelopment: next.returnDevelopment || null,
        }
      : null);
    setCvrNav({
      developmentId: next.developmentId,
      periodKey: next.periodKey,
      cvrSubview: next.cvrSubview,
      cvrHierarchyFilterKey: next.cvrHierarchyFilterKey,
      workspaceTab: next.workspaceTab,
      packageKey: next.packageKey,
      packageTab: next.packageTab,
      plotMasterView: next.plotMasterView,
      certificateId: next.certificateId,
      certificateSearch: next.certificateSearch,
      certificateDevelopmentId: next.certificateDevelopmentId,
      certificateSupplierId: next.certificateSupplierId,
      certificateStatus: next.certificateStatus,
      certificateSort: next.certificateSort,
      certificatePage: next.certificatePage,
    });
  }, []);

  useEffect(() => {
    const restoreFromHistory = () => {
      const requestedRoute = parseApplicationRoute();
      if (!unsavedChanges?.isNavigationBlocked?.()) {
        applyCanonicalRoute(requestedRoute);
        return;
      }
      writeApplicationRoute(currentRouteRef.current, { replace: true });
      unsavedChanges.requestNavigation(() => {
        writeApplicationRoute(requestedRoute);
        applyCanonicalRoute(requestedRoute);
      });
    };
    window.addEventListener('popstate', restoreFromHistory);
    return () => window.removeEventListener('popstate', restoreFromHistory);
  }, [applyCanonicalRoute, unsavedChanges]);

  const navigateCanonical = useCallback((route, options) => {
    if (!writeApplicationRoute(route, options)) return;
    applyCanonicalRoute(route);
  }, [applyCanonicalRoute]);

  const certificateRegisterRoute = useCallback((overrides = {}) => ({
    ...homeApplicationRoute(),
    view: 'certificates',
    certificateSearch: cvrNav.certificateSearch,
    certificateDevelopmentId: cvrNav.certificateDevelopmentId,
    certificateSupplierId: cvrNav.certificateSupplierId,
    certificateStatus: cvrNav.certificateStatus,
    certificateSort: cvrNav.certificateSort,
    certificatePage: cvrNav.certificatePage,
    ...overrides,
  }), [
    cvrNav.certificateDevelopmentId, cvrNav.certificatePage,
    cvrNav.certificateSearch, cvrNav.certificateSort,
    cvrNav.certificateStatus, cvrNav.certificateSupplierId,
  ]);

  const handleCertificateWorkspaceRoute = useCallback((next, { replace = false } = {}) => {
    if (next?.navigationTarget === 'development-list') {
      navigateCanonical({ ...homeApplicationRoute(), view: 'developments' }, { replace });
      return;
    }
    if (!next?.developmentId) {
      navigateCanonical(certificateRegisterRoute(), { replace });
      return;
    }
    if (!next.packageKey) {
      navigateCanonical({ ...homeApplicationRoute(), view: 'developments', ...next }, { replace });
      return;
    }
    if (next.packageTab === 'certificates') {
      if (!next.certificateId) {
        navigateCanonical({ ...homeApplicationRoute(), view: 'developments', ...next }, { replace });
        return;
      }
      navigateCanonical(certificateRegisterRoute({
        developmentId: next.developmentId,
        packageKey: next.packageKey,
        certificateId: next.certificateId,
      }), { replace: true });
      return;
    }
    navigateCanonical({ ...homeApplicationRoute(), view: 'developments', ...next }, { replace });
  }, [certificateRegisterRoute, navigateCanonical]);

  const writeDevelopmentRoute = useCallback((next, options) => {
    const route = {
      ...homeApplicationRoute(),
      view: 'developments',
      ...next,
    };
    currentRouteRef.current = route;
    writeApplicationRoute(route, options);
  }, []);

  const writeAdministrationRoute = useCallback((administrationSection, options = {}) => {
    const companyTab = options.companyTab ?? (administrationSection === 'company' ? currentRouteRef.current?.companyTab || 'identity' : null);
    setAdminLaunch((current) => ({
      section: administrationSection || 'landing',
      companyTab,
      returnDevelopment: current?.returnDevelopment || null,
    }));
    const route = {
      ...homeApplicationRoute(),
      view: 'administration',
      administrationSection,
      companyTab,
    };
    currentRouteRef.current = route;
    writeApplicationRoute(route, { replace: options.replace === true });
  }, []);
  const handleAdministrationViewChange = useCallback((administrationSection) => {
    writeAdministrationRoute(administrationSection);
  }, [writeAdministrationRoute]);
  const handleAdministrationViewReplace = useCallback((administrationSection) => {
    writeAdministrationRoute(administrationSection, { replace: true });
  }, [writeAdministrationRoute]);
  const handleCompanyTabChange = useCallback((companyTab, options) => {
    writeAdministrationRoute('company', { companyTab, replace: options?.replace === true });
  }, [writeAdministrationRoute]);

  useEffect(() => {
    const route = currentRouteRef.current;
    if (!shouldEnterCompanyReadiness({ routeView: route.view, tenantReadiness: principal?.tenantReadiness })) return;
    navigateCanonical({ ...homeApplicationRoute(), view: 'administration', administrationSection: 'company-readiness' }, { replace: true });
  }, [navigateCanonical, principal?.tenantReadiness]);

  const handleLaunchPO = (seed = null) => {
    dismissSetupAssistant();
    setSetupLaunchSeed(seed || buildPoFormSeedFromSetup(loadSetupDraft()));
    navigateCanonical({ ...homeApplicationRoute(), view: 'form' });
  };

  const handleOpenDevelopments = () => {
    dismissSetupAssistant();
    navigateCanonical({ ...homeApplicationRoute(), view: 'developments' });
  };

  const handleOpenPackage = (orderKey) => {
    const identity = parseSubcontractOrderKey(orderKey);
    if (!identity?.developmentId) {
      handleOpenDevelopments();
      return;
    }
    navigateCanonical({
      ...homeApplicationRoute(),
      view: 'developments',
      developmentId: identity.developmentId,
      workspaceTab: 'packages',
      packageKey: orderKey,
      packageTab: 'overview',
    });
  };

  const handleTab = (nextTab) => {
    if (nextTab === 'administration' && tab === 'administration') {
      setAdminDashboardReset((value) => value + 1);
    }
    if (tab === 'form' && nextTab !== 'form') setSetupLaunchSeed(null);
    if (nextTab === 'administration') setAdminLaunch(null);
    navigateCanonical({ ...homeApplicationRoute(), view: nextTab });
  };

  const handleHomeNavigate = ({ view, section = null, returnDevelopment = null, developmentId = null, workspaceTab = null, periodKey = null, poNumber = null }) => {
    const tabByView = {
      home: 'home', administration: 'administration', cvrs: 'cvrs', developments: 'developments',
      'new-purchase-order': 'form', 'purchase-orders': 'list', archive: 'archive',
      'payment-approval': 'payment-approval', 'payment-release': 'payment-release', 'notice-outbox': 'notice-outbox',
    };
    if (view === 'administration') {
      setAdminLaunch({ section: section || 'landing', returnDevelopment });
      navigateCanonical({
        ...homeApplicationRoute(),
        view: 'administration',
        administrationSection: section || 'landing',
        returnDevelopment,
      });
      return;
    }
    if (view === 'developments' && developmentId) {
      if (periodKey) setCvrNav({ developmentId, periodKey });
      navigateCanonical({ ...homeApplicationRoute(), view: 'developments', developmentId, workspaceTab: workspaceTab || 'overview', periodKey });
      return;
    }
    if (view === 'purchase-orders' && poNumber) {
      handleViewPurchaseOrders(poNumber);
      return;
    }
    handleTab(tabByView[view] || HOME_VIEW);
  };

  const handleViewPurchaseOrders = (poNumber) => {
    setListFocusPo(poNumber || null);
    setSetupLaunchSeed(null);
    navigateCanonical({ ...homeApplicationRoute(), view: 'list' });
  };

  return <NavigationProvider><CommercialAssistantProvider><div id="app" className={`app-shell${sidebarCollapsed ? ' app-shell--collapsed' : ''}`}>
    <ApplicationSidebar activeTab={tab} collapsed={sidebarCollapsed} open={sidebarOpen} onTab={handleTab} onToggle={toggleSidebar} onClose={closeSidebar} />
    <div className="app-shell__stage">
    <BrandHeader navigationOpen={sidebarOpen} onOpenNavigation={openSidebar} />
    <CommercialAssistantDrawer />
    <main className="po-app-main">
      {tab === 'home' ? <CommercialWorkspace><BuildLiteHome onNavigate={handleHomeNavigate} /></CommercialWorkspace> : null}
      {tab === 'administration' ? <AdministrationModule dashboardResetToken={adminDashboardReset}
        initialView={adminLaunch?.section} returnDevelopment={adminLaunch?.returnDevelopment}
        initialCompanyTab={adminLaunch?.companyTab}
        onViewChange={handleAdministrationViewChange}
        onViewReplace={handleAdministrationViewReplace}
        onCompanyTabChange={handleCompanyTabChange}
        onReturnToDevelopment={(target) => {
          setAdminLaunch(null);
          setCvrNav({ developmentId: target.id, periodKey: null, workspaceTab: target.workspaceTab || 'overview' });
          navigateCanonical({
            ...homeApplicationRoute(), view: 'developments', developmentId: target.id,
            workspaceTab: target.workspaceTab || 'overview',
          });
        }} onLaunchPO={handleLaunchPO} onOpenDevelopments={handleOpenDevelopments} /> : null}
      {tab === 'cvrs' ? <CommercialWorkspace><CVRPortfolio refreshToken={cvrRefresh}
        onOpenDevelopmentCvr={(developmentId) => {
          setNavigationOrigin({ label: 'CVR Portfolio', returnTab: 'cvrs' });
          setCvrNav({ developmentId, periodKey: null, workspaceTab: 'cvr' });
          navigateCanonical({
            ...homeApplicationRoute(), view: 'developments', developmentId,
            workspaceTab: 'cvr',
          });
        }}
        onOpenDevelopmentPeriod={(developmentId, periodKey) => {
          setNavigationOrigin({ label: 'CVR Portfolio', returnTab: 'cvrs' });
          setCvrNav({ developmentId, periodKey, workspaceTab: 'cvr' });
          navigateCanonical({
            ...homeApplicationRoute(), view: 'developments', developmentId,
            periodKey, workspaceTab: 'cvr',
          });
        }} /></CommercialWorkspace> : null}
      {tab === 'certificates' ? (cvrNav.packageKey ? <Developments
        initialDevelopmentId={cvrNav.developmentId}
        initialWorkspaceTab="packages"
        initialPackageKey={cvrNav.packageKey}
        initialPackageTab="certificates"
        initialCertificateId={cvrNav.certificateId}
        navigationOrigin={{ label: 'Certificate Register', onReturn: () => navigateCanonical(certificateRegisterRoute()) }}
        onRouteChange={handleCertificateWorkspaceRoute}
        onRouteReplace={(next) => handleCertificateWorkspaceRoute(next, { replace: true })}
        onNavigate={handleHomeNavigate}
      /> : <CommercialWorkspace><CertificateRegister
        key={principal?.activeTenant?.clientId || 'active-company'}
        initialState={{ search: cvrNav.certificateSearch || '', developmentId: cvrNav.certificateDevelopmentId || '', supplierId: cvrNav.certificateSupplierId || '', status: cvrNav.certificateStatus || '', sort: cvrNav.certificateSort || 'newest', page: cvrNav.certificatePage || 1 }}
        onStateChange={(state) => navigateCanonical({ ...homeApplicationRoute(), view: 'certificates', certificateSearch: state.search, certificateDevelopmentId: state.developmentId, certificateSupplierId: state.supplierId, certificateStatus: state.status, certificateSort: state.sort, certificatePage: state.page }, { replace: true })}
        onOpenCertificate={(item, state) => navigateCanonical({
          ...homeApplicationRoute(), view: 'certificates', certificateSearch: state.search,
          certificateDevelopmentId: state.developmentId, certificateSupplierId: state.supplierId,
          certificateStatus: state.status, certificateSort: state.sort, certificatePage: state.page,
          developmentId: item.developmentId, packageKey: item.orderKey, certificateId: item.id,
        })} /></CommercialWorkspace>) : null}
      {tab === 'developments' ? <Developments
        initialDevelopmentId={cvrNav.developmentId}
          initialWorkspaceTab={cvrNav.workspaceTab || (cvrNav.developmentId ? 'cvr' : null)}
          initialPlotMasterView={cvrNav.plotMasterView}
        initialCvrPeriodKey={cvrNav.periodKey}
        initialCvrSubview={cvrNav.cvrSubview}
        initialCvrHierarchyFilterKey={cvrNav.cvrHierarchyFilterKey}
        initialPackageKey={cvrNav.packageKey}
        initialPackageTab={cvrNav.packageTab}
        navigationOrigin={navigationOrigin ? {
          label: navigationOrigin.label,
          onReturn: () => {
            navigateCanonical({ ...homeApplicationRoute(), view: navigationOrigin.returnTab || 'cvrs' });
            setNavigationOrigin(null);
          },
        } : null}
        onInitialDevelopmentHandled={() => {
          setNavigationOrigin(null);
          setCvrRefresh((value) => value + 1);
        }}
        onRouteChange={(next) => writeDevelopmentRoute(next)}
        onRouteReplace={(next) => writeDevelopmentRoute(next, { replace: true })}
        onNavigate={handleHomeNavigate} /> : null}
      {tab === 'form' ? <CommercialWorkspace><POForm setupLaunchSeed={setupLaunchSeed}
        onClearSetupLaunchSeed={() => setSetupLaunchSeed(null)} onViewPurchaseOrders={handleViewPurchaseOrders}
        onReviewAndApprove={handleViewPurchaseOrders} onCreateAnotherPO={() => setSetupLaunchSeed(null)}
        onCreateDevelopment={handleOpenDevelopments} onBack={() => navigateCanonical({ ...homeApplicationRoute(), view: 'list' })} /></CommercialWorkspace> : null}
      {tab === 'list' ? <CommercialWorkspace><POList focusPoNumber={listFocusPo}
        onFocusHandled={() => setListFocusPo(null)} onCreateFirstPO={() => navigateCanonical({ ...homeApplicationRoute(), view: 'form' })}
        onCreateDevelopment={handleOpenDevelopments} onOpenPackage={handleOpenPackage} /></CommercialWorkspace> : null}
      {tab === 'archive' ? <CommercialWorkspace><POArchive onOpenPackage={handleOpenPackage} /></CommercialWorkspace> : null}
      {tab === 'notice-outbox' ? <CommercialWorkspace><NoticeOutbox /></CommercialWorkspace> : null}
      {tab === 'payment-approval' ? <CommercialWorkspace><PaymentApprovalRun onOpenAccounts={() => handleHomeNavigate({ view: 'payment-release' })} /></CommercialWorkspace> : null}
      {tab === 'payment-release' ? <CommercialWorkspace><PaymentReleaseWorklist /></CommercialWorkspace> : null}
    </main>
    </div>
  </div></CommercialAssistantProvider></NavigationProvider>;
}

function ApplicationContent() {
  const principal = useBuildLitePrincipal();
  const canProvision = principal?.platformPermissions?.includes('platform.tenant_provision') === true;
  if (principal?.platformOnly === true && !principal.activeTenant && canProvision) {
    return <PlatformProvisioningApplication />;
  }
  if (principal?.activeTenant && !isCvrAuthorityConfigurationValid()) {
    return <main className="auth-configuration"><h1>BuildLite configuration error</h1><p>{CVR_AUTHORITY_CONFIGURATION_MESSAGE}</p></main>;
  }
  return <TenantApplicationContent />;
}

export default function App() {
  return <UnsavedChangesProvider><ApplicationContent /></UnsavedChangesProvider>;
}
