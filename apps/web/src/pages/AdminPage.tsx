import { useEffect, useMemo, useState } from 'react';
import { parseExcelBuffer } from '@ferresur/shared';
import {
  CheckCircle2,
  CloudDownload,
  ExternalLink,
  FileUp,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { CloudflareUsageCard } from '../components/CloudflareUsageCard';
import { ImportPreviewPanel } from '../components/ImportPreviewPanel';
import { apiService, getStoredAdminToken, setStoredAdminToken } from '../services/api';
import { deleteListIncrementally } from '../services/listDeletion';
import type {
  CloudflareUsage,
  CustomColumnMapping,
  ParseWorkbookResult,
  ParserDefinition,
  PriceListSummary,
  SourceType,
  Supplier,
} from '../types';
import { formatDateTime } from '../utils/formatters';
import { getListFreshness } from '../utils/listFreshness';
import { stripXlsxMedia } from '../utils/stripXlsxMedia';

export function AdminPage() {
  // Estado de autenticación administrativa
  const [adminToken, setAdminToken] = useState(getStoredAdminToken());
  const [tokenInput, setTokenInput] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(Boolean(getStoredAdminToken()));
  const [authError, setAuthError] = useState<string | null>(null);
  const [verifyingAuth, setVerifyingAuth] = useState(false);

  // Datos maestros
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [parsers, setParsers] = useState<ParserDefinition[]>([]);
  const [lists, setLists] = useState<PriceListSummary[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [cloudflareUsage, setCloudflareUsage] = useState<CloudflareUsage | null>(null);
  const [cloudflareUsageLoading, setCloudflareUsageLoading] = useState(false);
  const [cloudflareUsageError, setCloudflareUsageError] = useState<string | null>(null);

  // Alta rápida de proveedor
  const [newSupplierName, setNewSupplierName] = useState('');
  const [creatingSupplier, setCreatingSupplier] = useState(false);

  // Formulario de nueva lista + vista previa
  const [selectedSupplierId, setSelectedSupplierId] = useState('');
  const [listName, setListName] = useState('');
  const [sourceType, setSourceType] = useState<SourceType>('upload');
  const [driveUrl, setDriveUrl] = useState('');
  const [selectedParserId, setSelectedParserId] = useState('auto-configurable');
  const [workbookBuffer, setWorkbookBuffer] = useState<ArrayBuffer | null>(null);
  const [loadedFileLabel, setLoadedFileLabel] = useState<string | null>(null);
  const [optimizationNotice, setOptimizationNotice] = useState<string | null>(null);
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [customConfig, setCustomConfig] = useState<CustomColumnMapping>({
    sheetName: '',
    headerRow: 1,
    codeColumn: '',
    nameColumn: '',
    priceColumn: '',
    normalPriceColumn: '',
    dateColumn: '',
    defaultCurrency: 'ARS',
  });

  // Estados de operación y feedback
  const [fetchingWorkbook, setFetchingWorkbook] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [reimportingId, setReimportingId] = useState<string | null>(null);
  const [updatingFileForList, setUpdatingFileForList] = useState<PriceListSummary | null>(null);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingListName, setEditingListName] = useState('');
  const [savingListName, setSavingListName] = useState(false);
  const [deletingListId, setDeletingListId] = useState<string | null>(null);
  const [deletingRemaining, setDeletingRemaining] = useState<number | null>(null);
  const [deletingWaitingForD1, setDeletingWaitingForD1] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null
  );

  const loadAdminResources = async (): Promise<boolean> => {
    try {
      setLoadingData(true);
      const [supData, parserData, listData] = await Promise.all([
        apiService.getSuppliers(),
        apiService.getParsers(),
        apiService.getLists(),
      ]);
      setSuppliers(supData);
      setParsers(parserData);
      setLists(listData);
      if (!selectedSupplierId && supData[0]) {
        setSelectedSupplierId(supData[0].id);
      }
      return true;
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error cargando datos de administración.',
      });
      return false;
    } finally {
      setLoadingData(false);
    }
  };

  const loadCloudflareUsage = async () => {
    try {
      setCloudflareUsageLoading(true);
      setCloudflareUsageError(null);
      setCloudflareUsage(await apiService.getCloudflareUsage());
    } catch (err) {
      setCloudflareUsage(null);
      setCloudflareUsageError(
        err instanceof Error ? err.message : 'No se pudieron cargar las métricas de Cloudflare.'
      );
    } finally {
      setCloudflareUsageLoading(false);
    }
  };

  useEffect(() => {
    if (isUnlocked) {
      void loadAdminResources();
    }
  }, [isUnlocked]);

  useEffect(() => {
    if (isUnlocked) {
      void loadCloudflareUsage();
    } else {
      setCloudflareUsage(null);
      setCloudflareUsageError(null);
    }
  }, [isUnlocked]);

  // Re-evaluación automática de la vista previa cada vez que cambia el archivo, el parser o el mapeo de columnas
  const previewResult: ParseWorkbookResult | null = useMemo(() => {
    if (!workbookBuffer) return null;
    try {
      const effectiveConfig =
        showColumnMapper && customConfig.nameColumn && customConfig.priceColumn
          ? customConfig
          : null;
      return parseExcelBuffer(workbookBuffer, selectedParserId, effectiveConfig);
    } catch (err) {
      return {
        parserId: selectedParserId,
        parserName: 'Error de lectura',
        detectedSheets: [],
        selectedSheet: '',
        detectedHeaders: [],
        headerRowNumber: 1,
        items: [],
        issues: [
          {
            sheet: '',
            row: 1,
            severity: 'critical',
            code: 'UNRECOGNIZED_STRUCTURE',
            message:
              err instanceof Error
                ? err.message
                : 'El archivo seleccionado no es un libro Excel válido (.xlsx o .xls).',
          },
        ],
        hasCriticalErrors: true,
      };
    }
  }, [workbookBuffer, selectedParserId, customConfig, showColumnMapper]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) return;
    try {
      setVerifyingAuth(true);
      setAuthError(null);
      await apiService.verifyAdminToken(tokenInput);
      setStoredAdminToken(tokenInput);
      setAdminToken(tokenInput.trim());
      setIsUnlocked(true);
      setTokenInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Clave inválida.');
    } finally {
      setVerifyingAuth(false);
    }
  };

  const handleLogoutAdmin = () => {
    setStoredAdminToken('');
    setAdminToken('');
    setIsUnlocked(false);
  };

  const handleCreateSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSupplierName.trim()) return;
    try {
      setCreatingSupplier(true);
      setFeedback(null);
      const created = await apiService.createSupplier(newSupplierName);
      setSuppliers((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      setSelectedSupplierId(created.id);
      setNewSupplierName('');
      setFeedback({ type: 'success', text: `Proveedor "${created.name}" registrado.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo crear el proveedor.',
      });
    } finally {
      setCreatingSupplier(false);
    }
  };

  const handleLocalFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setWorkbookBuffer(null);
    setLoadedFileLabel(null);
    setOptimizationNotice(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) {
      setFeedback({
        type: 'error',
        text: 'Seleccioná un archivo con extensión .xlsx o .xls.',
      });
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        text: 'El archivo original supera el tamaño máximo permitido de 50 MB.',
      });
      return;
    }

    setFeedback(null);
    setFetchingWorkbook(true);
    try {
      const { file: cleanedFile, removedImageCount } = lower.endsWith('.xlsx')
        ? await stripXlsxMedia(file)
        : { file, removedImageCount: 0 };

      if (removedImageCount > 0) {
        const formatMegabytes = (bytes: number) =>
          new Intl.NumberFormat('es-AR', {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }).format(bytes / (1024 * 1024));
        setOptimizationNotice(
          `Se optimizaron ${removedImageCount} imágenes: ${formatMegabytes(file.size)} MB → ${formatMegabytes(cleanedFile.size)} MB.`
        );
      }

      if (cleanedFile.size > 10 * 1024 * 1024) {
        setFeedback({
          type: 'error',
          text: 'El archivo supera el tamaño máximo permitido de 10 MB después de optimizarlo.',
        });
        return;
      }

      const buf = await cleanedFile.arrayBuffer();
      setWorkbookBuffer(buf);
      setLoadedFileLabel(file.name);
      if (!listName.trim() && !updatingFileForList) {
        setListName(file.name.replace(/\.(xlsx|xls)$/i, ''));
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo procesar el archivo Excel.',
      });
    } finally {
      setFetchingWorkbook(false);
    }
  };

  const handleFetchFromGoogleDrive = async () => {
    if (!driveUrl.trim()) {
      setFeedback({ type: 'error', text: 'Pegá el enlace compartido de Google Drive.' });
      return;
    }

    try {
      setFetchingWorkbook(true);
      setFeedback(null);
      setOptimizationNotice(null);
      const { buffer, canonicalUrl } = await apiService.downloadGoogleDriveWorkbookBinary(driveUrl);
      setDriveUrl(canonicalUrl);
      setWorkbookBuffer(buffer);
      setLoadedFileLabel('Archivo obtenido desde Google Drive');
    } catch (err) {
      setWorkbookBuffer(null);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Error al leer el enlace de Google Drive.',
      });
    } finally {
      setFetchingWorkbook(false);
    }
  };

  const resetImportForm = () => {
    setListName('');
    setSourceType('upload');
    setDriveUrl('');
    setWorkbookBuffer(null);
    setLoadedFileLabel(null);
    setOptimizationNotice(null);
    setShowColumnMapper(false);
    setUpdatingFileForList(null);
    setCustomConfig({
      sheetName: '',
      headerRow: 1,
      codeColumn: '',
      nameColumn: '',
      priceColumn: '',
      normalPriceColumn: '',
      dateColumn: '',
      defaultCurrency: 'ARS',
    });
  };

  const handleConfirmPublish = async () => {
    if (!previewResult || previewResult.hasCriticalErrors) return;

    const effectiveConfig =
      showColumnMapper && customConfig.nameColumn && customConfig.priceColumn
        ? customConfig
        : null;

    try {
      setPublishing(true);
      setFeedback(null);

      if (updatingFileForList) {
        const updated = await apiService.reimportListFromDriveOrItems(updatingFileForList.id, {
          items: previewResult.items,
          sourceType,
          parserId: selectedParserId,
          parserConfig: effectiveConfig,
          driveUrl: sourceType === 'gdrive' ? driveUrl.trim() : null,
        });
        setLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
        setFeedback({
          type: 'success',
          text: `Lista "${updated.name}" actualizada con ${updated.itemCount} productos.`,
        });
        resetImportForm();
        return;
      }

      if (!selectedSupplierId) {
        setFeedback({ type: 'error', text: 'Seleccioná o creá primero un proveedor.' });
        return;
      }
      if (listName.trim().length < 2) {
        setFeedback({ type: 'error', text: 'Asigná un nombre claro a la lista (ej. Lista General).' });
        return;
      }

      const created = await apiService.createListWithItems({
        supplierId: selectedSupplierId,
        name: listName.trim(),
        sourceType,
        driveUrl: sourceType === 'gdrive' ? driveUrl.trim() : null,
        parserId: selectedParserId,
        parserConfig: effectiveConfig,
        items: previewResult.items,
      });

      setLists((prev) => [created, ...prev]);
      setFeedback({
        type: 'success',
        text: `Lista "${created.supplierName} – ${created.name}" publicada con ${created.itemCount} productos.`,
      });
      resetImportForm();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falló la publicación de la lista.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const handleQuickReimportDrive = async (list: PriceListSummary) => {
    try {
      setReimportingId(list.id);
      setFeedback(null);
      if (!list.driveUrl) throw new Error('La lista no tiene una URL de Google Drive configurada.');
      const { buffer, canonicalUrl } = await apiService.downloadGoogleDriveWorkbookBinary(list.driveUrl);
      const parsed = parseExcelBuffer(buffer, list.parserId, list.parserConfig);
      if (parsed.hasCriticalErrors) {
        throw new Error(parsed.issues[0]?.message || 'No se pudo interpretar la lista actualizada.');
      }
      const updated = await apiService.reimportListFromDriveOrItems(list.id, {
        items: parsed.items,
        sourceType: 'gdrive',
        parserId: list.parserId,
        parserConfig: list.parserConfig,
        driveUrl: canonicalUrl,
      });
      setLists((prev) => prev.map((l) => (l.id === updated.id ? updated : l)));
      setFeedback({
        type: 'success',
        text: `Lista "${updated.name}" re-importada desde Google Drive (${updated.itemCount} productos).${
          parsed.issues.length ? ` Se omitieron ${parsed.issues.length} fila(s) con advertencias.` : ''
        }`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar desde Google Drive.',
      });
      void loadAdminResources();
    } finally {
      setReimportingId(null);
    }
  };

  const handlePrepareManualUpdate = (list: PriceListSummary) => {
    setUpdatingFileForList(list);
    setSelectedSupplierId(list.supplierId);
    setListName(list.name);
    setSourceType(list.sourceType);
    setDriveUrl(list.driveUrl || '');
    setSelectedParserId(list.parserId);
    setCustomConfig(list.parserConfig ?? {
      sheetName: '',
      headerRow: 1,
      codeColumn: '',
      nameColumn: '',
      priceColumn: '',
      normalPriceColumn: '',
      dateColumn: '',
      defaultCurrency: 'ARS',
    });
    setShowColumnMapper(Boolean(list.parserConfig));
    setWorkbookBuffer(null);
    setLoadedFileLabel(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleStartRenameList = (list: PriceListSummary) => {
    setEditingListId(list.id);
    setEditingListName(list.name);
    setFeedback(null);
  };

  const handleCancelRenameList = () => {
    setEditingListId(null);
    setEditingListName('');
  };

  const handleSaveListName = async (list: PriceListSummary) => {
    const name = editingListName.trim();
    if (name.length < 2) {
      setFeedback({ type: 'error', text: 'El nombre de la lista debe tener al menos 2 caracteres.' });
      return;
    }

    try {
      setSavingListName(true);
      setFeedback(null);
      const updated = await apiService.updateListName(list.id, name);
      setLists((prev) => prev.map((current) => (current.id === updated.id ? updated : current)));
      setUpdatingFileForList((current) => (current?.id === updated.id ? updated : current));
      handleCancelRenameList();
      setFeedback({ type: 'success', text: `Nombre de la lista actualizado a "${updated.name}".` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo actualizar el nombre de la lista.',
      });
    } finally {
      setSavingListName(false);
    }
  };

  const handleDeleteList = async (list: PriceListSummary) => {
    if (deletingListId) return;
    const confirmed = window.confirm(
      `¿Eliminar definitivamente la lista "${list.supplierName} – ${list.name}" y sus ${list.itemCount} productos?`
    );
    if (!confirmed) return;

    try {
      setDeletingListId(list.id);
      setDeletingRemaining(list.itemCount);
      setDeletingWaitingForD1(false);
      setFeedback(null);
      await deleteListIncrementally(
        list.id,
        list.itemCount,
        apiService.deleteList,
        (remaining, waiting) => {
          setDeletingRemaining(remaining);
          setDeletingWaitingForD1(waiting);
        }
      );
      if (await loadAdminResources()) {
        setFeedback({ type: 'success', text: `Lista "${list.name}" eliminada.` });
      }
      setDeletingRemaining(null);
    } catch (err) {
      setDeletingRemaining(null);
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo eliminar la lista.',
      });
    } finally {
      setDeletingListId(null);
      setDeletingWaitingForD1(false);
    }
  };

  if (!isUnlocked) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
            <KeyRound className="h-5 w-5" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900">Acceso de Administración</h1>
          <p className="mt-1 text-sm text-slate-500">
            Ingresá la clave administrativa (`ADMIN_TOKEN`) para cargar, actualizar o eliminar listas de precios.
          </p>

          {authError && (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              {authError}
            </div>
          )}

          <form onSubmit={handleUnlock} className="mt-5 space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Clave Administrativa
              </label>
              <input
                type="password"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Ingresá tu ADMIN_TOKEN..."
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10"
              />
            </div>
            <button
              type="submit"
              disabled={verifyingAuth}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {verifyingAuth && <Loader2 className="h-4 w-4 animate-spin" />}
              Ingresar al panel
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-blue-950">
            Administración de Listas
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Importá archivos Excel desde tu computadora o Google Drive, verificá la vista previa y publicá.
          </p>
        </div>

        {adminToken && (
          <button
            type="button"
            onClick={handleLogoutAdmin}
            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            Cerrar sesión admin
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}
      {deletingListId && deletingRemaining !== null && (
        <p
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm font-medium text-blue-900"
        >
          Eliminando lista… faltan {deletingRemaining.toLocaleString('es-AR')} productos
          {deletingWaitingForD1 ? ' (esperando a D1...)' : '.'}
        </p>
      )}

      <CloudflareUsageCard
        usage={cloudflareUsage}
        loading={cloudflareUsageLoading}
        error={cloudflareUsageError}
        onRefresh={() => void loadCloudflareUsage()}
      />

      {/* Bloque 1: Proveedores + Importación con Vista Previa */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Columna izquierda: Alta rápida de proveedor */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-semibold text-blue-950">1. Proveedores</h2>
          <p className="mt-1 text-xs text-slate-500">
            Registrá cada proveedor antes de asociarle una o más listas de precios.
          </p>

          <form onSubmit={handleCreateSupplier} className="mt-4 flex gap-2">
            <input
              type="text"
              value={newSupplierName}
              onChange={(e) => setNewSupplierName(e.target.value)}
              placeholder="Ej: Proveedor A"
              className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              disabled={creatingSupplier || !newSupplierName.trim()}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-blue-950 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Agregar
            </button>
          </form>

          <div className="mt-4 max-h-48 overflow-y-auto">
            {suppliers.length === 0 ? (
              <p className="py-4 text-center text-xs text-slate-400">
                Aún no hay proveedores cargados.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {suppliers.map((s) => (
                  <li key={s.id} className="flex items-center justify-between py-2 text-slate-700">
                    <span className="font-medium">{s.name}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Columna derecha (2 cols): Importador de lista + Vista Previa */}
        <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6 lg:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {updatingFileForList
                  ? `Actualizar lista existente: ${updatingFileForList.supplierName} – ${updatingFileForList.name}`
                  : '2. Importar lista de precios'}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Los valores numéricos de fórmulas de Excel se interpretan y verifican antes de guardar.
              </p>
            </div>
            {updatingFileForList && (
              <button
                type="button"
                onClick={resetImportForm}
                className="text-xs font-medium text-slate-500 underline hover:text-slate-900"
              >
                Cancelar edición
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">Proveedor *</label>
              <select
                disabled={Boolean(updatingFileForList)}
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-slate-900 disabled:bg-slate-100"
              >
                <option value="">Seleccionar proveedor...</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-700">
                Nombre de la lista *
              </label>
              <input
                type="text"
                disabled={Boolean(updatingFileForList)}
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                placeholder="Ej: Lista general / Lista mayorista"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-slate-900 disabled:bg-slate-100"
              />
            </div>
          </div>

          {/* Selector de Parser modular */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700">
              Formato / Parser del proveedor
            </label>
            <select
              value={selectedParserId}
              onChange={(e) => setSelectedParserId(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-slate-900"
            >
              {parsers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Pestañas de fuente: Subida Manual vs Google Drive */}
          <div>
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  setSourceType('upload');
                  setWorkbookBuffer(null);
                  setLoadedFileLabel(null);
                  setOptimizationNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  sourceType === 'upload'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileUp className="h-3.5 w-3.5" />
                Subir Excel desde computadora
              </button>
              <button
                type="button"
                onClick={() => {
                  setSourceType('gdrive');
                  setWorkbookBuffer(null);
                  setLoadedFileLabel(null);
                  setOptimizationNotice(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition ${
                  sourceType === 'gdrive'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <CloudDownload className="h-3.5 w-3.5" />
                Importar desde Google Drive (URL)
              </button>
            </div>

            {sourceType === 'upload' ? (
              <div className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-5 text-center">
                <input
                  id="excel-file-input"
                  type="file"
                  accept=".xlsx,.xls"
                  onChange={handleLocalFileChange}
                  className="hidden"
                />
                <label
                  htmlFor="excel-file-input"
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50"
                >
                  <FileUp className="h-4 w-4" />
                  Seleccionar archivo .XLSX o .XLS
                </label>
                <p className="mt-2 text-xs text-slate-500">
                  {loadedFileLabel
                    ? `Archivo cargado: ${loadedFileLabel}`
                    : 'Archivo original hasta 50 MB; máximo 10 MB después de optimizar. El original no se modifica.'}
                </p>
                {optimizationNotice && (
                  <p className="mt-1 text-xs text-emerald-700">{optimizationNotice}</p>
                )}
              </div>
            ) : (
              <div className="mt-3 space-y-2">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="url"
                    value={driveUrl}
                    onChange={(e) => setDriveUrl(e.target.value)}
                    placeholder="https://drive.google.com/file/d/... o https://docs.google.com/spreadsheets/d/..."
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-slate-900"
                  />
                  <button
                    type="button"
                    disabled={fetchingWorkbook || !driveUrl.trim()}
                    onClick={handleFetchFromGoogleDrive}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-blue-950 px-4 py-2 text-sm font-medium text-white hover:bg-blue-900 disabled:opacity-50"
                  >
                    {fetchingWorkbook ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CloudDownload className="h-4 w-4" />
                    )}
                    Analizar enlace
                  </button>
                </div>
                <p className="text-xs text-slate-500">
                  El archivo en Google Drive debe tener permisos de lectura para &ldquo;Cualquier persona con el enlace&rdquo;.
                </p>
              </div>
            )}
          </div>

          {/* Panel de Vista Previa Obligatoria antes de Confirmar */}
          {previewResult && (
            <div className="space-y-4">
              <ImportPreviewPanel
                result={previewResult}
                customConfig={customConfig}
                onChangeCustomConfig={setCustomConfig}
                showColumnMapper={showColumnMapper}
                onToggleColumnMapper={() => setShowColumnMapper((v) => !v)}
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={publishing || previewResult.hasCriticalErrors}
                  onClick={handleConfirmPublish}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {publishing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {updatingFileForList
                    ? `Confirmar reemplazo (${previewResult.items.length} productos)`
                    : `Confirmar y publicar lista (${previewResult.items.length} productos)`}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Bloque 2: Tabla de listas existentes y acciones administrativas */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-blue-950">Listas registradas</h2>
            <p className="text-xs text-slate-500">
              Consultá el estado de la última importación, volvé a sincronizar desde Google Drive o reemplazá el archivo.
            </p>
          </div>
          {loadingData && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
        </div>

        {lists.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            No hay listas registradas todavía.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Proveedor / Lista</th>
                  <th className="px-5 py-3">Origen</th>
                  <th className="px-5 py-3">Productos</th>
                  <th className="px-5 py-3">Última importación</th>
                  <th className="px-5 py-3">Estado</th>
                  <th className="px-5 py-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lists.map((list) => (
                  <tr key={list.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3.5">
                      {editingListId === list.id ? (
                        <form
                          className="flex items-center gap-1.5"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void handleSaveListName(list);
                          }}
                        >
                          <span className="shrink-0 font-medium text-slate-600">{list.supplierName} –</span>
                          <input
                            autoFocus
                            aria-label="Nombre de la lista"
                            maxLength={150}
                            value={editingListName}
                            onChange={(event) => setEditingListName(event.target.value)}
                            className="min-w-0 flex-1 rounded-lg border border-slate-300 px-2 py-1 text-sm font-medium outline-none focus:border-blue-800"
                          />
                          <button
                            type="submit"
                            disabled={savingListName}
                            aria-label="Guardar nombre"
                            title="Guardar nombre"
                            className="rounded-md p-1.5 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50"
                          >
                            {savingListName ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Save className="h-4 w-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={savingListName}
                            onClick={handleCancelRenameList}
                            aria-label="Cancelar edición del nombre"
                            title="Cancelar"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </form>
                      ) : (
                        <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                          <span>{list.supplierName} – {list.name}</span>
                          <button
                            type="button"
                            onClick={() => handleStartRenameList(list)}
                            aria-label={`Editar nombre de ${list.name}`}
                            title="Editar nombre"
                            className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-900"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                      <Link
                        to={`/lists/${list.id}`}
                        className="text-xs font-medium text-slate-500 underline hover:text-slate-900"
                      >
                        Abrir vista de consulta
                      </Link>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {list.sourceType === 'gdrive' ? (
                        <div className="space-y-0.5">
                          <span className="font-medium text-slate-800">Google Drive</span>
                          {list.driveUrl && (
                            <a
                              href={list.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="flex items-center gap-1 text-slate-500 hover:text-slate-900"
                            >
                              Ver enlace <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                        </div>
                      ) : (
                        <span>Archivo local</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 tabular-nums text-slate-700">
                      {list.itemCount.toLocaleString('es-AR')}
                    </td>
                    <td
                      className={`px-5 py-3.5 text-xs ${getListFreshness(list.importedAt).className}`}
                      title={getListFreshness(list.importedAt).label}
                    >
                      {formatDateTime(list.importedAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        title={list.lastImportError || undefined}
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          list.lastImportStatus === 'success'
                            ? 'bg-emerald-50 text-emerald-700'
                            : list.lastImportStatus === 'error'
                              ? 'bg-red-50 text-red-700'
                              : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {list.lastImportStatus === 'success'
                          ? 'Correcta'
                          : list.lastImportStatus === 'error'
                            ? 'Con error'
                            : 'Pendiente'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {list.sourceType === 'gdrive' && list.driveUrl ? (
                          <button
                            type="button"
                            disabled={reimportingId === list.id}
                            onClick={() => handleQuickReimportDrive(list)}
                            title="Volver a importar desde Google Drive"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${reimportingId === list.id ? 'animate-spin' : ''}`}
                            />
                            Re-importar Drive
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => handlePrepareManualUpdate(list)}
                          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                        >
                          Subir nueva versión
                        </button>

                        <button
                          type="button"
                          disabled={deletingListId !== null}
                          onClick={() => handleDeleteList(list)}
                          aria-label={`Eliminar lista ${list.name}`}
                          title="Eliminar lista"
                          className="rounded-lg border border-red-200 bg-white p-1.5 text-red-600 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {deletingListId === list.id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
