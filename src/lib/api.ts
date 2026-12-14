import { getStaticAgreementDataUrl, staticStore } from './staticLocalStore';
import type {
  AgreementRecord,
  BootstrapPayload,
  ClsClientRecord,
  DirectorySummary,
  PortalSettings,
  PortRecord,
  SubterminalRecord,
  SurchargeFormInput,
  SurchargeRecord,
  TariffFormInput,
  TariffRecord,
  TerminalRecord,
} from './types';

// Automatically detects whether an Express backend is reachable (/api/bootstrap returns JSON)
// or if the app is running as a static deployment (e.g. GitHub Pages).
let backendMode: 'unknown' | 'express' | 'static' = 'unknown';

async function tryExpressRequest<T>(
  requestFn: () => Promise<Response>,
  staticFallback: () => T | Promise<T>
): Promise<T> {
  if (backendMode === 'static') {
    return staticFallback();
  }

  let res: Response;
  try {
    res = await requestFn();
  } catch {
    if (backendMode === 'unknown') {
      backendMode = 'static';
      return staticFallback();
    }
    throw new Error('No se pudo conectar con el servidor.');
  }

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const isJson = contentType.includes('application/json');

  // On static hosts (GitHub Pages), /api/* returns 404/405 HTML instead of JSON
  if (!isJson && (res.status === 404 || res.status === 405 || !res.ok)) {
    backendMode = 'static';
    return staticFallback();
  }

  if (backendMode === 'unknown' && isJson) {
    backendMode = 'express';
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof (data as { error?: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Error de servidor (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export function isStaticHostingMode(): boolean {
  return backendMode === 'static';
}

export function resolveAgreementFileUrl(
  agreementId: string,
  mode: 'download' | 'preview'
): string {
  if (backendMode === 'static') {
    const dataUrl = getStaticAgreementDataUrl(agreementId);
    if (dataUrl) return dataUrl;
  }
  return `/api/agreements/${encodeURIComponent(agreementId)}/${mode}`;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  return tryExpressRequest(
    () => fetch('/api/bootstrap'),
    () => staticStore.bootstrap()
  );
}

export async function fetchTariffs(includePrivate = true): Promise<TariffRecord[]> {
  const data = await tryExpressRequest<{ tariffs: TariffRecord[] }>(
    () => fetch(`/api/tariffs?includePrivate=${includePrivate ? 'true' : 'false'}`),
    () => ({ tariffs: staticStore.fetchTariffs(includePrivate) })
  );
  return data.tariffs;
}

export async function createTariff(
  input: TariffFormInput
): Promise<{ tariff: TariffRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/tariffs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createTariff(input)
  );
}

export async function updateTariff(
  id: string,
  input: TariffFormInput
): Promise<{ tariff: TariffRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch(`/api/tariffs/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.updateTariff(id, input)
  );
}

export async function deleteTariff(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/tariffs/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteTariff(id)
  );
}

export async function createPort(input: {
  name: string;
  code: string;
  state: string;
  coast: string;
  authority: string;
}): Promise<{ port: PortRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/ports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createPort(input)
  );
}

export async function deletePort(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/ports/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deletePort(id)
  );
}

export async function createTerminal(input: {
  portId: string;
  code: string;
  name: string;
  operator: string;
  specialty: string;
  berths: number;
  maxDraftM: number;
  notes: string;
}): Promise<{ terminal: TerminalRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/terminals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createTerminal(input)
  );
}

export async function deleteTerminal(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/terminals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteTerminal(id)
  );
}

export async function createSubterminal(input: {
  portId: string;
  terminalId: string;
  code: string;
  name: string;
  berthPosition: string;
  notes: string;
}): Promise<{ subterminal: SubterminalRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/subterminals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createSubterminal(input)
  );
}

export async function deleteSubterminal(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/subterminals/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteSubterminal(id)
  );
}

export async function createClsClient(input: {
  code: string;
  name: string;
  category: string;
  contactEmail: string;
  billingCurrency: 'USD' | 'MXN';
  notes: string;
}): Promise<{ clsClient: ClsClientRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/cls-clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createClsClient(input)
  );
}

export async function deleteClsClient(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/cls-clients/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteClsClient(id)
  );
}

export async function fetchSurcharges(): Promise<SurchargeRecord[]> {
  const data = await tryExpressRequest<{ surcharges: SurchargeRecord[] }>(
    () => fetch('/api/surcharges'),
    () => ({ surcharges: staticStore.fetchSurcharges() })
  );
  return data.surcharges;
}

export async function createSurcharge(
  input: SurchargeFormInput
): Promise<{ surcharge: SurchargeRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch('/api/surcharges', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.createSurcharge(input)
  );
}

export async function deleteSurcharge(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/surcharges/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteSurcharge(id)
  );
}

export async function fetchAgreements(publicOnly = false): Promise<AgreementRecord[]> {
  const data = await tryExpressRequest<{ agreements: AgreementRecord[] }>(
    () => fetch(`/api/agreements?publicOnly=${publicOnly ? 'true' : 'false'}`),
    () => ({ agreements: staticStore.fetchAgreements(publicOnly) })
  );
  return data.agreements;
}

export function uploadAgreementWithProgress(
  payload: {
    file: File;
    title: string;
    clsClientId: string;
    portId: string | null;
    cargoService: string;
    referenceCode: string;
    effectiveDate: string;
    expiryDate: string | null;
    isPublic: boolean;
  },
  onProgress: (percent: number) => void
): Promise<{ agreement: AgreementRecord; summary: DirectorySummary }> {
  if (backendMode === 'static') {
    return staticStore.uploadAgreement(payload, onProgress);
  }
  return new Promise((resolve, reject) => {
    const formData = new FormData();
    formData.append('file', payload.file);
    formData.append('title', payload.title);
    formData.append('clsClientId', payload.clsClientId);
    if (payload.portId) formData.append('portId', payload.portId);
    formData.append('cargoService', payload.cargoService);
    formData.append('referenceCode', payload.referenceCode);
    formData.append('effectiveDate', payload.effectiveDate);
    if (payload.expiryDate) formData.append('expiryDate', payload.expiryDate);
    formData.append('isPublic', payload.isPublic ? 'true' : 'false');

    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/agreements/upload', true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      const contentType = (xhr.getResponseHeader('content-type') || '').toLowerCase();
      if (!contentType.includes('application/json') && (xhr.status === 404 || xhr.status === 405)) {
        backendMode = 'static';
        staticStore.uploadAgreement(payload, onProgress).then(resolve, reject);
        return;
      }
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300) {
          onProgress(100);
          resolve(data as { agreement: AgreementRecord; summary: DirectorySummary });
        } else {
          reject(new Error(data.error || `Error al subir archivo (${xhr.status})`));
        }
      } catch {
        reject(new Error('Respuesta inesperada al subir el documento.'));
      }
    };

    xhr.onerror = () => reject(new Error('Error de red al cargar el acuerdo CLS.'));
    xhr.send(formData);
  });
}

export async function toggleAgreementVisibility(
  id: string,
  isPublic: boolean
): Promise<{ agreement: AgreementRecord; summary: DirectorySummary }> {
  return tryExpressRequest(
    () =>
      fetch(`/api/agreements/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isPublic }),
      }),
    () => staticStore.toggleAgreementVisibility(id, isPublic)
  );
}

export async function deleteAgreement(
  id: string
): Promise<{ deleted: boolean; summary: DirectorySummary }> {
  return tryExpressRequest(
    () => fetch(`/api/agreements/${encodeURIComponent(id)}`, { method: 'DELETE' }),
    () => staticStore.deleteAgreement(id)
  );
}

export async function updatePortalSettings(
  input: Partial<PortalSettings>
): Promise<{ settings: PortalSettings }> {
  return tryExpressRequest(
    () =>
      fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      }),
    () => staticStore.updateSettings(input)
  );
}

export async function uploadPortalMedia(
  file: File,
  target: 'hero' | 'logo'
): Promise<{ url: string; settings: PortalSettings }> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('target', target);
  return tryExpressRequest(
    () =>
      fetch('/api/settings/upload-media', {
        method: 'POST',
        body: formData,
      }),
    () => staticStore.uploadMedia(file, target)
  );
}

export async function importCsvText(csvText: string): Promise<{
  portsCreated: number;
  terminalsCreated: number;
  tariffsInserted: number;
  summary: DirectorySummary;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/import/csv', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ csvText }),
      }),
    () => staticStore.importCsv(csvText)
  );
}

export async function fetchSheetsBridgeScript(): Promise<{ script: string }> {
  return tryExpressRequest(
    () => fetch('/api/sheets/script'),
    () => ({
      script:
        '// En GitHub Pages utilice la conexión directa con Google Sheets (OAuth) desde el botón "Conectar Google Sheets".',
    })
  );
}

export async function pushPortalToSheets(bridgeUrl: string): Promise<{
  ok: boolean;
  spreadsheetUrl?: string;
  counts?: Record<string, number>;
  message: string;
  settings: PortalSettings;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/sheets/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeUrl }),
      }),
    () => {
      throw new Error(
        'El puente Apps Script requiere servidor Node. En GitHub Pages use la conexión directa de Google Sheets (OAuth).'
      );
    }
  );
}

export async function pullSheetsIntoPortal(bridgeUrl: string): Promise<{
  ok: boolean;
  updatedTariffs: number;
  insertedTariffs: number;
  updatedClsClients: number;
  message: string;
  settings: PortalSettings;
  summary: DirectorySummary;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/sheets/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bridgeUrl }),
      }),
    () => {
      throw new Error(
        'El puente Apps Script requiere servidor Node. En GitHub Pages use la conexión directa de Google Sheets (OAuth).'
      );
    }
  );
}

export async function importLiveGoogleSheets(payload: {
  spreadsheetUrl: string;
  replaceExisting: boolean;
  tabs: Array<{
    title: string;
    target: string;
    rows: Array<Record<string, unknown>>;
  }>;
}): Promise<{
  ok: boolean;
  counts: {
    portTariffs: number;
    agency: number;
    husbandry: number;
    crewChange: number;
    clsTariffs: number;
    clsClientsCreated: number;
    portsCreated: number;
    terminalsCreated: number;
    productRates?: number;
  };
  settings: PortalSettings;
  summary: DirectorySummary;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/sheets/import-live', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }),
    () => staticStore.importLiveGoogleSheets(payload)
  );
}

export async function fetchPdaConfig(): Promise<import('./pdaTypes').PdaWorkspaceConfig | null> {
  const data = await tryExpressRequest<{ config: import('./pdaTypes').PdaWorkspaceConfig | null }>(
    () => fetch('/api/pda/config'),
    () => ({ config: staticStore.fetchPdaConfig() })
  );
  return data.config;
}

export async function savePdaConfig(
  config: import('./pdaTypes').PdaWorkspaceConfig,
  role: string
): Promise<import('./pdaTypes').PdaWorkspaceConfig> {
  const data = await tryExpressRequest<{ config: import('./pdaTypes').PdaWorkspaceConfig }>(
    () =>
      fetch('/api/pda/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-portal-role': role },
        body: JSON.stringify({ config }),
      }),
    () => ({ config: staticStore.savePdaConfig(config) })
  );
  return data.config;
}

export async function resetPdaConfig(role: string): Promise<void> {
  await tryExpressRequest(
    () =>
      fetch('/api/pda/config', {
        method: 'DELETE',
        headers: { 'x-portal-role': role },
      }),
    () => {
      staticStore.resetPdaConfig();
      return { reset: true };
    }
  );
}

export async function fetchPdaRecords(): Promise<import('./pdaTypes').PdaSavedRecord[]> {
  const data = await tryExpressRequest<{ records: import('./pdaTypes').PdaSavedRecord[] }>(
    () => fetch('/api/pda/records'),
    () => ({ records: staticStore.fetchPdaRecords() })
  );
  return data.records;
}

export async function savePdaRecord(
  payload: Omit<import('./pdaTypes').PdaSavedRecord, 'id' | 'createdAt' | 'updatedAt'>,
  role: string
): Promise<{
  record: import('./pdaTypes').PdaSavedRecord;
  opsRate: import('./pdaTypes').PdaOpsRateRecord | null;
}> {
  return tryExpressRequest(
    () =>
      fetch('/api/pda/records', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-portal-role': role },
        body: JSON.stringify(payload),
      }),
    () => staticStore.savePdaRecord(payload)
  );
}

export async function savePdaDriveFolder(
  folderUrl: string,
  folderName: string,
  role: string
): Promise<{ pdaDriveFolderUrl: string; pdaDriveFolderName: string }> {
  return tryExpressRequest(
    () =>
      fetch('/api/pda/drive-folder', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-portal-role': role },
        body: JSON.stringify({ folderUrl, folderName }),
      }),
    () => staticStore.savePdaDriveFolder(folderUrl, folderName)
  );
}

export async function updatePdaRecordLinks(
  id: string,
  links: { sheetUrl?: string | null; drivePdfUrl?: string | null; driveFolderId?: string | null },
  role: string
): Promise<import('./pdaTypes').PdaSavedRecord> {
  const data = await tryExpressRequest<{ record: import('./pdaTypes').PdaSavedRecord }>(
    () =>
      fetch(`/api/pda/records/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-portal-role': role },
        body: JSON.stringify(links),
      }),
    () => ({ record: staticStore.updatePdaRecordLinks(id, links) })
  );
  return data.record;
}

export async function deletePdaRecord(id: string, role: string): Promise<void> {
  await tryExpressRequest(
    () =>
      fetch(`/api/pda/records/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-portal-role': role },
      }),
    () => {
      staticStore.deletePdaRecord(id);
      return { deleted: true };
    }
  );
}

export async function fetchPdaOpsRates(): Promise<import('./pdaTypes').PdaOpsRateRecord[]> {
  const data = await tryExpressRequest<{ opsRates: import('./pdaTypes').PdaOpsRateRecord[] }>(
    () => fetch('/api/pda/ops-rates'),
    () => ({ opsRates: staticStore.fetchPdaOpsRates() })
  );
  return data.opsRates;
}

export async function upsertPdaOpsRate(
  input: {
    portId: string;
    portName?: string;
    terminalId?: string;
    terminalName?: string;
    product: string;
    vesselType?: string;
    purpose?: string;
    opsRate: number;
    opsRateUnit?: string;
    quantityUnit?: string;
    notes?: string;
  },
  role: string
): Promise<import('./pdaTypes').PdaOpsRateRecord> {
  const data = await tryExpressRequest<{ opsRate: import('./pdaTypes').PdaOpsRateRecord }>(
    () =>
      fetch('/api/pda/ops-rates', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'x-portal-role': role },
        body: JSON.stringify(input),
      }),
    () => ({ opsRate: staticStore.upsertPdaOpsRate(input) })
  );
  return data.opsRate;
}

export async function deletePdaOpsRate(id: string, role: string): Promise<void> {
  await tryExpressRequest(
    () =>
      fetch(`/api/pda/ops-rates/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'x-portal-role': role },
      }),
    () => {
      staticStore.deletePdaOpsRate(id);
      return { deleted: true };
    }
  );
}
