import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { AccessGateOverlay } from './components/AccessGateOverlay';
import { AdminWorkspaceTab } from './components/AdminWorkspaceTab';
import { AgreementsSection } from './components/AgreementsSection';
import { ClsTariffsTab } from './components/ClsTariffsTab';
import { GoogleSheetsConnectModal } from './components/GoogleSheetsConnectModal';
import { HeroBanner } from './components/HeroBanner';
import { PdaCalculatorTab } from './components/PdaCalculatorTab';
import { PdaControlTab } from './components/PdaControlTab';
import { PdfPreviewModal } from './components/PdfPreviewModal';
import { PortTariffsTab } from './components/PortTariffsTab';
import {
  classifyDedicatedService,
  ServiceTariffsTab,
  type DedicatedServiceKind,
} from './components/ServiceTariffsTab';
import {
  TariffEditorModal,
  type EditorModalMode,
} from './components/TariffEditorModal';
import { TopBar } from './components/TopBar';
import { UploadAgreementModal } from './components/UploadAgreementModal';
import { WorkbookTabsBar } from './components/WorkbookTabsBar';
import {
  deleteAgreement,
  deletePdaRecord,
  deleteTariff,
  ensureCloudCatalogHydrated,
  fetchAgreements,
  fetchBootstrap,
  fetchPdaConfig,
  fetchPdaOpsRates,
  fetchPdaRecords,
  fetchTariffs,
  getLastCloudCatalogVersion,
  isStaticHostingMode,
  publishCurrentCatalogToCloud,
  toggleAgreementVisibility,
} from './lib/api';
import {
  normalizeAccessEmail,
  PRIMARY_ADMIN_EMAIL,
  resolveRequestedViewFromSearch,
  resolveUserCloudRole,
  testFirestoreConnection,
} from './lib/firebaseAccess';
import { subscribeCloudCatalogVersion } from './lib/firebaseCatalog';
import {
  signInWithGoogleAccount,
  signOutGoogleWorkspace,
  subscribeGoogleAuthState,
} from './lib/googleAuth';
import type { PdaOpsRateRecord, PdaSavedRecord, PdaWorkspaceConfig } from './lib/pdaTypes';
import {
  DEFAULT_VESSEL_VARS,
  filterAgreements,
  filterPortTariffs,
  generateCsvContent,
} from './lib/tariffLogic';
import type {
  AccessRole,
  AgreementRecord,
  ClsClientRecord,
  DirectorySummary,
  FilterState,
  LanguageMode,
  PortalSettings,
  PortRecord,
  SubterminalRecord,
  TariffCategory,
  TariffRecord,
  TerminalRecord,
  ViewMode,
  WorkbookTab,
} from './lib/types';

const DEFAULT_SETTINGS: PortalSettings = {
  brandName: 'ISS Port Tariff Black Label',
  eyebrowText: 'ISS Marine Services Mexico · Inteligencia de costos marítimos',
  heroTitle: 'Tarifario Portuario,',
  heroHighlight: 'Servicios Portuarios y Acuerdos CLS',
  heroSubtitle:
    'Consulte tarifas oficiales por puerto, terminal y subterminal separadas de Agenciamiento, Husbandry Services, Crew Change y acuerdos CLS.',
  heroImageUrl: '/assets/hero_maritime_terminal.jpg',
  logoImageUrl: '/assets/inchcape_logo.png',
  logoOpacity: 0.9,
  defaultRoe: 19.5,
  footerText:
    'ISS Marine Services Mexico · Port Tariff Black Label · Tarifas sujetas a vigencia oficial y ROE aplicable',
  sheetsBridgeUrl: '',
  sheetsSpreadsheetUrl: '',
  lastSyncAt: null,
};

const EMPTY_SUMMARY: DirectorySummary = {
  totalPorts: 0,
  totalTerminals: 0,
  totalSubterminals: 0,
  totalPortTariffs: 0,
  totalClsClients: 0,
  totalClsTariffs: 0,
  totalSurcharges: 0,
  publicAgreements: 0,
};

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [ports, setPorts] = useState<PortRecord[]>([]);
  const [terminals, setTerminals] = useState<TerminalRecord[]>([]);
  const [subterminals, setSubterminals] = useState<SubterminalRecord[]>([]);
  const [clsClients, setClsClients] = useState<ClsClientRecord[]>([]);
  const [cargoServices, setCargoServices] = useState<string[]>([]);
  const [settings, setSettings] = useState<PortalSettings>(DEFAULT_SETTINGS);
  const [summary, setSummary] = useState<DirectorySummary>(EMPTY_SUMMARY);

  const [tariffs, setTariffs] = useState<TariffRecord[]>([]);
  const [agreements, setAgreements] = useState<AgreementRecord[]>([]);
  const [pdaConfig, setPdaConfig] = useState<PdaWorkspaceConfig | null>(null);
  const [pdaRecords, setPdaRecords] = useState<PdaSavedRecord[]>([]);
  const [pdaOpsRates, setPdaOpsRates] = useState<PdaOpsRateRecord[]>([]);
  const [recordToLoadInCalc, setRecordToLoadInCalc] = useState<PdaSavedRecord | null>(null);

  const [language, setLanguage] = useState<LanguageMode>('es');
  const [role, setRole] = useState<AccessRole>('public');
  const [activeTab, setActiveTab] = useState<WorkbookTab>('port_tariffs');
  const [viewMode, setViewMode] = useState<ViewMode>('ledger');

  // Cloud Auth & RBAC Link State
  const initialLinkState = useMemo(
    () =>
      typeof window !== 'undefined'
        ? resolveRequestedViewFromSearch(window.location.search)
        : { requestedView: null, inviteEmail: null },
    []
  );
  const [requestedView, setRequestedView] = useState<AccessRole | null>(
    initialLinkState.requestedView
  );
  const inviteEmail = initialLinkState.inviteEmail;
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [checkingAccess, setCheckingAccess] = useState(false);
  const [maxAuthorizedRole, setMaxAuthorizedRole] = useState<AccessRole>('public');
  const [signInModalOpen, setSignInModalOpen] = useState(false);

  const [filters, setFilters] = useState<FilterState>({
    portId: 'coatzacoalcos',
    terminalId: 'all',
    subterminalId: 'all',
    chapter: 'all',
    clsClientId: 'all',
    cargoService: 'all',
    includeGeneralFederal: true,
    searchQuery: '',
    roe: 19.5,
  });

  // Modals State
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorMode, setEditorMode] = useState<EditorModalMode>('tariff');
  const [editorCategory, setEditorCategory] = useState<TariffCategory>('port');
  const [editorClsId, setEditorClsId] = useState<string>('cls-direct');
  const [editorChapter, setEditorChapter] = useState<string | undefined>(undefined);
  const [editorCargoService, setEditorCargoService] = useState<string | undefined>(undefined);
  const [editorConcept, setEditorConcept] = useState<string | undefined>(undefined);
  const [editingTariff, setEditingTariff] = useState<TariffRecord | null>(null);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadDefaultClsId, setUploadDefaultClsId] = useState<string | undefined>(undefined);

  const [sheetsModalOpen, setSheetsModalOpen] = useState(false);
  const [previewAgreement, setPreviewAgreement] = useState<AgreementRecord | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadAllData = useCallback(async () => {
    try {
      setLoadError(null);
      const [boot, allTariffs, allAgreements, remotePdaCfg, remotePdaRecs, remoteOpsRates] =
        await Promise.all([
          fetchBootstrap(),
          fetchTariffs(true),
          fetchAgreements(false),
          fetchPdaConfig().catch(() => null),
          fetchPdaRecords().catch(() => [] as PdaSavedRecord[]),
          fetchPdaOpsRates().catch(() => [] as PdaOpsRateRecord[]),
        ]);
      setPorts(boot.ports);
      setTerminals(boot.terminals);
      setSubterminals(boot.subterminals);
      setClsClients(boot.clsClients);
      setCargoServices(boot.cargoServices);
      setSettings(boot.settings);
      setSummary(boot.summary);
      setTariffs(allTariffs);
      setAgreements(allAgreements);
      setPdaConfig(remotePdaCfg);
      setPdaRecords(remotePdaRecs);
      setPdaOpsRates(remoteOpsRates);

      setFilters((prev) => {
        const hasPort =
          prev.portId === 'all' || boot.ports.some((p) => p.id === prev.portId);
        return {
          ...prev,
          portId: hasPort ? prev.portId : boot.ports[0]?.id ?? 'all',
          roe: boot.settings.defaultRoe || prev.roe,
        };
      });
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Error al cargar el tarifario.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAllData();
    void testFirestoreConnection();
  }, [loadAllData]);

  // Subscribe to Firebase Auth & verify assigned cloud role from Firestore
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeGoogleAuthState((user) => {
      if (!active) return;
      setAuthUser(user);
      setAuthReady(true);
      if (!user) {
        setMaxAuthorizedRole('public');
        setRole('public');
        setCheckingAccess(false);
        return;
      }

      // Primary Admin enters directly as Administrador immediately with zero prompt or wait
      const isPrimaryAdmin =
        Boolean(user.emailVerified) &&
        normalizeAccessEmail(user.email || '') === PRIMARY_ADMIN_EMAIL;
      if (isPrimaryAdmin) {
        setMaxAuthorizedRole('admin');
        setCheckingAccess(false);
        if (requestedView === 'public') {
          setRole('public');
        } else {
          setRole('admin');
          setSignInModalOpen(false);
          if (requestedView === 'admin') {
            setActiveTab('admin');
          } else {
            setActiveTab((prev) => (prev === 'port_tariffs' ? 'pda_calculator' : prev));
          }
        }
        return;
      }

      setCheckingAccess(true);
      resolveUserCloudRole(user)
        .then((resolved) => {
          if (!active) return;
          setMaxAuthorizedRole(resolved.role);
          if (requestedView === 'public') {
            setRole('public');
          } else if (requestedView === 'admin') {
            if (resolved.role === 'admin') {
              setRole('admin');
              setActiveTab('admin');
            } else {
              setRole('public');
            }
          } else if (requestedView === 'user') {
            if (resolved.role === 'admin' || resolved.role === 'user') {
              setRole('user');
              setActiveTab((prev) => (prev === 'port_tariffs' ? 'pda_calculator' : prev));
            } else {
              setRole('public');
            }
          } else if (resolved.role !== 'public') {
            setRole(resolved.role);
            setSignInModalOpen(false);
            setActiveTab((prev) => (prev === 'port_tariffs' ? 'pda_calculator' : prev));
          } else {
            setRole('public');
          }
        })
        .catch((err) => {
          if (!active) return;
          console.error('Error resolving cloud role:', err);
          setMaxAuthorizedRole('public');
          setRole('public');
        })
        .finally(() => {
          if (active) setCheckingAccess(false);
        });
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [requestedView]);

  const maxAuthorizedRoleRef = useRef<AccessRole>(maxAuthorizedRole);
  maxAuthorizedRoleRef.current = maxAuthorizedRole;
  const lastAuthHydrationKeyRef = useRef<string | null>(null);
  const autoPublishedCloudRef = useRef(false);

  // Re-hydrate shared cloud catalog with private tariffs once an authorized user/admin signs in
  useEffect(() => {
    if (loading || !authReady || checkingAccess || maxAuthorizedRole === 'public') return;
    if (!isStaticHostingMode()) return;
    const key = `${authUser?.uid || 'anon'}:${maxAuthorizedRole}`;
    if (lastAuthHydrationKeyRef.current === key) return;
    lastAuthHydrationKeyRef.current = key;

    let cancelled = false;
    void ensureCloudCatalogHydrated(true, true).then(() => {
      if (!cancelled) {
        void loadAllData();
      }
    });
    return () => {
      cancelled = true;
    };
  }, [loading, authReady, checkingAccess, maxAuthorizedRole, authUser?.uid, loadAllData]);

  // Live real-time cloud catalog updates: whenever Admin uploads/edits tariffs, all users refresh automatically
  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeCloudCatalogVersion((cloudVersion) => {
      if (!active || !isStaticHostingMode()) return;
      const currentVersion = getLastCloudCatalogVersion() ?? 0;
      if (cloudVersion > currentVersion) {
        const includePrivate = maxAuthorizedRoleRef.current !== 'public';
        void ensureCloudCatalogHydrated(includePrivate, true).then(() => {
          if (active) {
            void loadAllData();
          }
        });
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadAllData]);

  // One-time automatic migration: if Admin already loaded tariffs locally before cloud sync existed, publish them once
  useEffect(() => {
    if (loading || role !== 'admin' || !authUser?.emailVerified) return;
    if (!isStaticHostingMode() || autoPublishedCloudRef.current) return;
    if (getLastCloudCatalogVersion() !== 0) return;

    const hasCustomLocalCatalog =
      Boolean(settings.lastSyncAt) ||
      clsClients.some((c) => !c.isDirect) ||
      tariffs.some((t) => t.tariffCategory === 'cls');
    if (!hasCustomLocalCatalog) return;

    autoPublishedCloudRef.current = true;
    void publishCurrentCatalogToCloud()
      .then((res) => {
        showToast(
          `Tarifario publicado automáticamente en la nube (${res.tariffCount} tarifas disponibles para todos los usuarios).`
        );
      })
      .catch((err) => {
        console.warn('Auto cloud publish skipped:', err);
        autoPublishedCloudRef.current = false;
      });
  }, [loading, role, authUser?.emailVerified, settings.lastSyncAt, clsClients, tariffs, showToast]);

  const isLockedPublicLink = requestedView === 'public';

  function handleRoleChange(nextRole: AccessRole) {
    if (isLockedPublicLink) return;
    const allowedRole: AccessRole =
      nextRole === 'admin'
        ? maxAuthorizedRole === 'admin'
          ? 'admin'
          : maxAuthorizedRole
        : nextRole === 'user'
          ? maxAuthorizedRole === 'admin' || maxAuthorizedRole === 'user'
            ? 'user'
            : 'public'
          : 'public';

    setRole(allowedRole);
    if (allowedRole !== 'admin' && activeTab === 'admin') {
      setActiveTab('port_tariffs');
    } else if (
      allowedRole === 'public' &&
      (activeTab === 'pda_calculator' || activeTab === 'pda_control')
    ) {
      setActiveTab('port_tariffs');
    }
  }

  async function handleGooglePortalSignIn(
    loginHint?: string | null,
    forceSelectAccount = false
  ) {
    await signInWithGoogleAccount(loginHint, forceSelectAccount);
  }

  async function handleGooglePortalSignOut() {
    await signOutGoogleWorkspace();
    setMaxAuthorizedRole('public');
    setRole('public');
    setActiveTab('port_tariffs');
    showToast('Sesión cerrada.');
  }

  function handleContinueAsPublic() {
    setRequestedView('public');
    setRole('public');
    setSignInModalOpen(false);
    setActiveTab('port_tariffs');
    if (typeof window !== 'undefined') {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('view', 'public');
      nextUrl.searchParams.delete('invite');
      window.history.replaceState({}, '', nextUrl.toString());
    }
  }

  // Partition tariffs cleanly into workbook sheets
  const allPortTariffs = useMemo(
    () => tariffs.filter((t) => t.tariffCategory === 'port'),
    [tariffs]
  );

  const directServiceTariffs = useMemo(
    () => tariffs.filter((t) => t.tariffCategory === 'cls' && t.clsClientId === 'cls-direct'),
    [tariffs]
  );

  const agencyTariffs = useMemo(
    () => directServiceTariffs.filter((t) => classifyDedicatedService(t) === 'agency'),
    [directServiceTariffs]
  );

  const husbandryTariffs = useMemo(
    () => directServiceTariffs.filter((t) => classifyDedicatedService(t) === 'husbandry'),
    [directServiceTariffs]
  );

  const crewChangeTariffs = useMemo(
    () => directServiceTariffs.filter((t) => classifyDedicatedService(t) === 'crew_change'),
    [directServiceTariffs]
  );

  const clsOnlyTariffs = useMemo(
    () => tariffs.filter((t) => t.tariffCategory === 'cls' && t.clsClientId !== 'cls-direct'),
    [tariffs]
  );

  const filteredPortTariffs = useMemo(
    () => filterPortTariffs(tariffs, filters),
    [tariffs, filters]
  );

  const filteredAgreements = useMemo(
    () =>
      filterAgreements(
        agreements,
        { clsClientId: filters.clsClientId, searchQuery: '' },
        role !== 'admin'
      ),
    [agreements, filters.clsClientId, role]
  );

  const tabCounts = useMemo(
    () => ({
      portTariffs: allPortTariffs.length,
      agency: agencyTariffs.length,
      husbandry: husbandryTariffs.length,
      crewChange: crewChangeTariffs.length,
      clsTariffs: clsOnlyTariffs.length,
      agreements: filteredAgreements.length,
      pdaRecords: pdaRecords.length,
    }),
    [
      allPortTariffs.length,
      agencyTariffs.length,
      husbandryTariffs.length,
      crewChangeTariffs.length,
      clsOnlyTariffs.length,
      filteredAgreements.length,
      pdaRecords.length,
    ]
  );

  function handleExportCsv() {
    let rows = filteredPortTariffs;
    if (activeTab === 'agency') rows = agencyTariffs;
    else if (activeTab === 'husbandry') rows = husbandryTariffs;
    else if (activeTab === 'crew_change') rows = crewChangeTariffs;
    else if (activeTab === 'cls_tariffs') rows = clsOnlyTariffs;

    const csv = generateCsvContent(rows, filters.roe);
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tarifario_iss_${activeTab}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`CSV exportado (${rows.length} tarifas).`);
  }

  function openAddServiceTariff(
    kind: DedicatedServiceKind,
    preset?: { chapter?: string; concept?: string }
  ) {
    setEditingTariff(null);
    setEditorMode('tariff');
    setEditorCategory('cls');
    setEditorClsId('cls-direct');
    setEditorConcept(preset?.concept);
    if (kind === 'agency') {
      setEditorChapter(preset?.chapter || 'Agency Fee');
      setEditorCargoService('Agenciamiento (Agency Fee)');
    } else if (kind === 'husbandry') {
      setEditorChapter(preset?.chapter || 'Husbandry Services');
      setEditorCargoService('Husbandry Services');
    } else {
      setEditorChapter(preset?.chapter || 'Crew Change Services');
      setEditorCargoService('Crew Change Services');
    }
    setEditorOpen(true);
  }

  function handleQuickAddTariff() {
    if (activeTab === 'agency' || activeTab === 'husbandry' || activeTab === 'crew_change') {
      openAddServiceTariff(activeTab);
      return;
    }
    setEditingTariff(null);
    setEditorMode('tariff');
    setEditorCategory(activeTab === 'cls_tariffs' ? 'cls' : 'port');
    setEditorClsId(filters.clsClientId !== 'all' ? filters.clsClientId : 'cls-direct');
    setEditorChapter(undefined);
    setEditorCargoService(undefined);
    setEditorConcept(undefined);
    setEditorOpen(true);
  }

  async function handleDeleteTariff(tariff: TariffRecord) {
    if (role !== 'admin') return;
    try {
      const res = await deleteTariff(tariff.id);
      setTariffs((prev) => prev.filter((t) => t.id !== tariff.id));
      setSummary(res.summary);
      showToast('Tarifa eliminada.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.');
    }
  }

  async function handleToggleAgreement(agreement: AgreementRecord) {
    if (role !== 'admin') return;
    try {
      const res = await toggleAgreementVisibility(agreement.id, !agreement.isPublic);
      setAgreements((prev) => prev.map((a) => (a.id === agreement.id ? res.agreement : a)));
      setSummary(res.summary);
      showToast(
        res.agreement.isPublic
          ? 'Acuerdo visible en Vista Pública.'
          : 'Acuerdo oculto de Vista Pública.'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar acuerdo.');
    }
  }

  async function handleDeleteAgreement(agreement: AgreementRecord) {
    if (role !== 'admin') return;
    try {
      const res = await deleteAgreement(agreement.id);
      setAgreements((prev) => prev.filter((a) => a.id !== agreement.id));
      setSummary(res.summary);
      showToast('Acuerdo CLS eliminado.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al eliminar acuerdo.');
    }
  }

  const needsFullscreenGate =
    (requestedView === 'user' &&
      (!authReady || checkingAccess || maxAuthorizedRole === 'public')) ||
    (requestedView === 'admin' &&
      (!authReady || checkingAccess || maxAuthorizedRole !== 'admin'));

  if (needsFullscreenGate) {
    const targetRole = requestedView === 'admin' ? 'admin' : 'user';
    const isAuthorizedForTarget =
      targetRole === 'admin'
        ? maxAuthorizedRole === 'admin'
        : maxAuthorizedRole === 'admin' || maxAuthorizedRole === 'user';

    return (
      <AccessGateOverlay
        mode="fullscreen"
        targetRole={targetRole}
        brandName={settings.brandName}
        inviteEmail={inviteEmail}
        authUser={authUser}
        authReady={authReady}
        checkingAccess={checkingAccess}
        authorizedRole={maxAuthorizedRole}
        isAuthorizedForTarget={isAuthorizedForTarget}
        onSignIn={handleGooglePortalSignIn}
        onSignOut={handleGooglePortalSignOut}
        onContinuePublic={handleContinueAsPublic}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#070B10] text-[#F1F5F9] selection:bg-[#C6A15B]/30 selection:text-white flex flex-col">
      <TopBar
        brandName={settings.brandName}
        role={role}
        maxAuthorizedRole={maxAuthorizedRole}
        isLockedPublicLink={isLockedPublicLink}
        authUser={authUser}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onRoleChange={handleRoleChange}
        onOpenSignIn={() => setSignInModalOpen(true)}
        onSignOut={() => void handleGooglePortalSignOut()}
      />

      <HeroBanner
        settings={settings}
        summary={summary}
        language={language}
        onLanguageChange={setLanguage}
      />

      <WorkbookTabsBar
        activeTab={activeTab}
        role={role}
        counts={tabCounts}
        onSelectTab={setActiveTab}
        onQuickAddTariff={handleQuickAddTariff}
        onOpenGoogleSheets={() => setSheetsModalOpen(true)}
      />

      <main className="flex-1 mx-auto w-full max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="py-20 text-center text-sm text-[#8FA0B5]">
            Cargando hojas del tarifario marítimo...
          </div>
        ) : loadError ? (
          <div className="mx-auto max-w-xl py-16 text-center space-y-4">
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-sm text-rose-200">
              {loadError}
            </div>
            <button
              type="button"
              onClick={() => void loadAllData()}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#C6A15B] text-[#070B10] cursor-pointer"
            >
              Reintentar
            </button>
          </div>
        ) : (
          <>
            {/* HOJA 1: GASTOS PORTUARIOS (ORDEN MARÍTIMO OFICIAL + FICHAS + MATRIZ) */}
            {activeTab === 'port_tariffs' && (
              <PortTariffsTab
                ports={ports}
                terminals={terminals}
                subterminals={subterminals}
                allPortTariffs={allPortTariffs}
                filteredTariffs={filteredPortTariffs}
                filters={filters}
                language={language}
                viewMode={viewMode}
                role={role}
                onFilterChange={(patch) => {
                  setFilters((prev) => ({ ...prev, ...patch }));
                }}
                onResetFilters={() =>
                  setFilters({
                    portId: 'coatzacoalcos',
                    terminalId: 'all',
                    subterminalId: 'all',
                    chapter: 'all',
                    clsClientId: 'all',
                    cargoService: 'all',
                    includeGeneralFederal: true,
                    searchQuery: '',
                    roe: settings.defaultRoe || 19.5,
                  })
                }
                onViewModeChange={setViewMode}
                onExportCsv={handleExportCsv}
                onEditTariff={(t) => {
                  setEditingTariff(t);
                  setEditorMode('tariff');
                  setEditorCategory('port');
                  setEditorChapter(undefined);
                  setEditorCargoService(undefined);
                  setEditorOpen(true);
                }}
                onDeleteTariff={(t) => void handleDeleteTariff(t)}
              />
            )}

            {/* HOJA 2: AGENCIAMIENTO */}
            {activeTab === 'agency' && (
              <ServiceTariffsTab
                kind="agency"
                tariffs={agencyTariffs}
                roe={filters.roe}
                language={language}
                role={role}
                onEditTariff={(t) => {
                  setEditingTariff(t);
                  setEditorMode('tariff');
                  setEditorCategory('cls');
                  setEditorOpen(true);
                }}
                onDeleteTariff={(t) => void handleDeleteTariff(t)}
                onAddServiceTariff={openAddServiceTariff}
                onOpenGoogleSheets={() => setSheetsModalOpen(true)}
              />
            )}

            {/* HOJA 3: HUSBANDRY SERVICES */}
            {activeTab === 'husbandry' && (
              <ServiceTariffsTab
                kind="husbandry"
                tariffs={husbandryTariffs}
                roe={filters.roe}
                language={language}
                role={role}
                onEditTariff={(t) => {
                  setEditingTariff(t);
                  setEditorMode('tariff');
                  setEditorCategory('cls');
                  setEditorOpen(true);
                }}
                onDeleteTariff={(t) => void handleDeleteTariff(t)}
                onAddServiceTariff={openAddServiceTariff}
                onOpenGoogleSheets={() => setSheetsModalOpen(true)}
              />
            )}

            {/* HOJA 4: CREW CHANGE SERVICES */}
            {activeTab === 'crew_change' && (
              <ServiceTariffsTab
                kind="crew_change"
                tariffs={crewChangeTariffs}
                roe={filters.roe}
                language={language}
                role={role}
                onEditTariff={(t) => {
                  setEditingTariff(t);
                  setEditorMode('tariff');
                  setEditorCategory('cls');
                  setEditorOpen(true);
                }}
                onDeleteTariff={(t) => void handleDeleteTariff(t)}
                onAddServiceTariff={openAddServiceTariff}
                onOpenGoogleSheets={() => setSheetsModalOpen(true)}
              />
            )}

            {/* HOJA 5: TARIFAS CLS (SOLO CLS REALES REGISTRADOS O IMPORTADOS) */}
            {activeTab === 'cls_tariffs' && (
              <ClsTariffsTab
                clsClients={clsClients}
                clsTariffs={clsOnlyTariffs}
                agreements={agreements}
                selectedClsId={filters.clsClientId}
                roe={filters.roe}
                language={language}
                role={role}
                onSelectCls={(clsId) => setFilters((prev) => ({ ...prev, clsClientId: clsId }))}
                onEditTariff={(t) => {
                  setEditingTariff(t);
                  setEditorMode('tariff');
                  setEditorCategory('cls');
                  setEditorOpen(true);
                }}
                onDeleteTariff={(t) => void handleDeleteTariff(t)}
                onAddClsTariff={(clsId, preset) => {
                  setEditingTariff(null);
                  setEditorMode('tariff');
                  setEditorCategory('cls');
                  setEditorClsId(clsId);
                  setEditorChapter(preset?.chapter ?? 'Agenciamiento');
                  setEditorCargoService(preset?.cargoService ?? 'Agenciamiento (Agency Fee)');
                  setEditorConcept(preset?.concept);
                  setEditorOpen(true);
                }}
                onUploadAgreementForCls={(clsId) => {
                  setUploadDefaultClsId(clsId);
                  setUploadOpen(true);
                }}
                onPreviewAgreement={setPreviewAgreement}
                onOpenGoogleSheets={() => setSheetsModalOpen(true)}
                onOpenManageCls={() => setActiveTab('admin')}
              />
            )}

            {/* HOJA 6: ACUERDOS CLS (DESCARGA PÚBLICA) */}
            {activeTab === 'agreements' && (
              <AgreementsSection
                agreements={filteredAgreements}
                role={role}
                onOpenUpload={() => {
                  setUploadDefaultClsId(
                    filters.clsClientId !== 'all' && filters.clsClientId !== 'cls-direct'
                      ? filters.clsClientId
                      : undefined
                  );
                  setUploadOpen(true);
                }}
                onPreview={setPreviewAgreement}
                onTogglePublic={(a) => void handleToggleAgreement(a)}
                onDelete={(a) => void handleDeleteAgreement(a)}
              />
            )}

            {/* HOJA 7 (USUARIO Y ADMINISTRADOR): CALCULADORA PDA */}
            {activeTab === 'pda_calculator' && role !== 'public' && (
              <PdaCalculatorTab
                role={role}
                ports={ports}
                terminals={terminals}
                clsClients={clsClients}
                allTariffs={tariffs}
                settings={settings}
                defaultRoe={filters.roe}
                pdaConfig={pdaConfig}
                savedRecords={pdaRecords}
                opsRates={pdaOpsRates}
                recordToLoad={recordToLoadInCalc}
                onRecordLoaded={() => setRecordToLoadInCalc(null)}
                onPdaConfigChanged={setPdaConfig}
                onPdaRecordAdded={(rec) => setPdaRecords((prev) => [rec, ...prev])}
                onPdaRecordUpdated={(rec) =>
                  setPdaRecords((prev) => prev.map((r) => (r.id === rec.id ? rec : r)))
                }
                onPdaRecordDeleted={(id) =>
                  setPdaRecords((prev) => prev.filter((r) => r.id !== id))
                }
                onOpsRateUpserted={(rate) =>
                  setPdaOpsRates((prev) => {
                    const exists = prev.some((r) => r.id === rate.id);
                    return exists
                      ? prev.map((r) => (r.id === rate.id ? rate : r))
                      : [rate, ...prev];
                  })
                }
                onOpsRateDeleted={(id) =>
                  setPdaOpsRates((prev) => prev.filter((r) => r.id !== id))
                }
                onMasterSheetUrlSaved={setSettings}
                onOpenPdaControl={() => setActiveTab('pda_control')}
                onNotify={showToast}
              />
            )}

            {/* HOJA 8 (USUARIO Y ADMINISTRADOR): CONTROL DE PDA */}
            {activeTab === 'pda_control' && role !== 'public' && (
              <PdaControlTab
                role={role}
                records={pdaRecords}
                ports={ports}
                terminals={terminals}
                pdaConfig={pdaConfig}
                settings={settings}
                onLoadInCalculator={(rec) => {
                  setRecordToLoadInCalc(rec);
                  setActiveTab('pda_calculator');
                  showToast(`Cargada PDA "${rec.vesselName} · ${rec.product}" en Calculadora.`);
                }}
                onNewPda={() => {
                  setRecordToLoadInCalc(null);
                  setActiveTab('pda_calculator');
                }}
                onDeleteRecord={async (id) => {
                  try {
                    await deletePdaRecord(id, role);
                    setPdaRecords((prev) => prev.filter((r) => r.id !== id));
                    showToast('PDA eliminada del Control de PDA.');
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : 'No se pudo eliminar.');
                  }
                }}
                onNotify={showToast}
              />
            )}

            {/* HOJA 9 (SOLO ADMINISTRADOR): PANEL COMPLETO DE ADMINISTRACIÓN */}
            {activeTab === 'admin' && role === 'admin' && (
              <AdminWorkspaceTab
                ports={ports}
                terminals={terminals}
                subterminals={subterminals}
                clsClients={clsClients}
                settings={settings}
                authUser={authUser}
                onSettingsUpdated={(updated) => {
                  setSettings(updated);
                  if (updated.defaultRoe) {
                    setFilters((prev) => ({ ...prev, roe: updated.defaultRoe }));
                  }
                }}
                onDataReloaded={loadAllData}
                onOpenGoogleSheets={() => setSheetsModalOpen(true)}
                onNotify={showToast}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-white/10 bg-[#05080C] py-6 mt-8 print:hidden">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-[#8FA0B5]">
          <div>{settings.footerText}</div>
          <div className="font-mono text-[11px] text-[#64748B]">
            ROE {filters.roe.toFixed(2)} · {summary.totalPorts} puertos · {summary.totalClsClients} CLS
          </div>
        </div>
      </footer>

      {/* Focused Modals */}
      <TariffEditorModal
        open={editorOpen}
        mode={editorMode}
        role={role}
        editingTariff={editingTariff}
        defaultCategory={editorCategory}
        defaultPortId={filters.portId}
        defaultClsId={editorClsId}
        defaultChapter={editorChapter}
        defaultCargoService={editorCargoService}
        defaultConcept={editorConcept}
        ports={ports}
        terminals={terminals}
        subterminals={subterminals}
        clsClients={clsClients}
        cargoServices={cargoServices}
        vesselVars={DEFAULT_VESSEL_VARS}
        onClose={() => setEditorOpen(false)}
        onTariffSaved={(saved, newSummary, isEdit) => {
          setTariffs((prev) =>
            isEdit ? prev.map((t) => (t.id === saved.id ? saved : t)) : [saved, ...prev]
          );
          setSummary(newSummary);
          showToast(isEdit ? 'Tarifa actualizada.' : 'Tarifa registrada.');
        }}
        onSurchargeCreated={() => {}}
        onHierarchyChanged={loadAllData}
      />

      <UploadAgreementModal
        open={uploadOpen}
        clsClients={clsClients}
        ports={ports}
        cargoServices={cargoServices}
        defaultClsClientId={uploadDefaultClsId}
        onClose={() => setUploadOpen(false)}
        onUploaded={(agr, newSummary) => {
          setAgreements((prev) => [agr, ...prev]);
          setSummary(newSummary);
          showToast(`Acuerdo CLS "${agr.title}" publicado.`);
        }}
      />

      <GoogleSheetsConnectModal
        open={sheetsModalOpen}
        defaultSpreadsheetUrl={settings.sheetsSpreadsheetUrl}
        allTariffs={tariffs}
        clsClients={clsClients}
        pdaRecords={pdaRecords}
        opsRates={pdaOpsRates}
        onClose={() => setSheetsModalOpen(false)}
        onImported={async (msg) => {
          await loadAllData();
          showToast(msg);
        }}
        onMasterSheetUrlSaved={setSettings}
      />

      <PdfPreviewModal
        agreement={previewAgreement}
        onClose={() => setPreviewAgreement(null)}
      />

      {signInModalOpen && (
        <AccessGateOverlay
          mode="modal"
          targetRole="user"
          brandName={settings.brandName}
          inviteEmail={inviteEmail}
          authUser={authUser}
          authReady={authReady}
          checkingAccess={checkingAccess}
          authorizedRole={maxAuthorizedRole}
          isAuthorizedForTarget={maxAuthorizedRole !== 'public'}
          onSignIn={handleGooglePortalSignIn}
          onSignOut={handleGooglePortalSignOut}
          onContinuePublic={() => setSignInModalOpen(false)}
          onClose={() => setSignInModalOpen(false)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-xl border border-[#C6A15B]/40 bg-[#0F1824] px-4 py-3 text-xs font-medium text-white shadow-2xl print:hidden"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
