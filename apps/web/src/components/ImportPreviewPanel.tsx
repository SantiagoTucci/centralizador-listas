import { AlertCircle, AlertTriangle, CheckCircle2, SlidersHorizontal } from 'lucide-react';
import type { CustomColumnMapping, ParseWorkbookResult } from '../types';
import { formatPrice, formatPriceDate } from '../utils/formatters';

interface ImportPreviewPanelProps {
  result: ParseWorkbookResult;
  customConfig: CustomColumnMapping;
  onChangeCustomConfig: (next: CustomColumnMapping) => void;
  showColumnMapper: boolean;
  onToggleColumnMapper: () => void;
}

export function ImportPreviewPanel({
  result,
  customConfig,
  onChangeCustomConfig,
  showColumnMapper,
  onToggleColumnMapper,
}: ImportPreviewPanelProps) {
  const criticalIssues = result.issues.filter((i) => i.severity === 'critical');
  const warningIssues = result.issues.filter((i) => i.severity === 'warning');
  const previewRows = result.items.slice(0, 15);

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {result.hasCriticalErrors ? (
            <AlertCircle className="h-5 w-5 text-red-600" />
          ) : (
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          )}
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              Vista previa de interpretación ({result.items.length} productos válidos)
            </h4>
            <p className="text-xs text-slate-500">
              Hoja activa: <span className="font-medium text-slate-700">{result.selectedSheet || '—'}</span> ·
              Encabezado detectado en fila <span className="font-medium text-slate-700">{result.headerRowNumber}</span>
            </p>
          </div>
        </div>

        {result.parserId === 'auto-configurable' && (
          <button
            type="button"
            onClick={onToggleColumnMapper}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            {showColumnMapper ? 'Ocultar ajuste de columnas' : 'Configurar columnas manualmente'}
          </button>
        )}
      </div>

      {/* Configurador de columnas cuando el formato del Excel es particular o no fue reconocido */}
      {(showColumnMapper || criticalIssues.some((i) => i.code === 'UNRECOGNIZED_STRUCTURE')) &&
        result.parserId === 'auto-configurable' && (
          <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <p className="mb-3 text-xs font-medium text-slate-700">
              Indicá la hoja, fila de títulos y la letra o nombre de cada columna de este Excel:
            </p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Hoja del Excel</label>
                <select
                  value={customConfig.sheetName || result.selectedSheet}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, sheetName: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  {result.detectedSheets.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Fila de encabezado (1, 2, 5...)
                </label>
                <input
                  type="number"
                  min={1}
                  max={150}
                  value={customConfig.headerRow ?? result.headerRowNumber}
                  onChange={(e) =>
                    onChangeCustomConfig({
                      ...customConfig,
                      headerRow: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Moneda por defecto</label>
                <select
                  value={customConfig.defaultCurrency || 'ARS'}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, defaultCurrency: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                >
                  <option value="ARS">ARS ($)</option>
                  <option value="USD">USD (US$)</option>
                  <option value="EUR">EUR (€)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Columna Código (opcional, ej. A)
                </label>
                <input
                  type="text"
                  placeholder="Ej: A o CODIGO"
                  value={customConfig.codeColumn || ''}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, codeColumn: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Columna Producto / Nombre *
                </label>
                <input
                  type="text"
                  placeholder="Ej: B o DESCRIPCION"
                  value={customConfig.nameColumn}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, nameColumn: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Columna Precio final *
                </label>
                <input
                  type="text"
                  placeholder="Ej: C o PRECIO FINAL"
                  value={customConfig.priceColumn}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, priceColumn: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Columna Precio normal (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: D o PRECIO BASE"
                  value={customConfig.normalPriceColumn || ''}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, normalPriceColumn: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Columna Fecha del precio (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: E o FECHA"
                  value={customConfig.dateColumn || ''}
                  onChange={(e) =>
                    onChangeCustomConfig({ ...customConfig, dateColumn: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm"
                />
              </div>
            </div>

            {result.detectedHeaders.length > 0 && (
              <p className="mt-2.5 text-xs text-slate-500">
                Columnas vistas en esa fila:{' '}
                <span className="font-mono text-slate-700">{result.detectedHeaders.join(' | ')}</span>
              </p>
            )}
          </div>
        )}

      {/* Errores críticos: bloquean la publicación de la lista */}
      {criticalIssues.length > 0 && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3.5 text-xs text-red-900">
          <p className="font-semibold">
            No se puede publicar esta lista hasta resolver {criticalIssues.length} problema(s) crítico(s):
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            {criticalIssues.slice(0, 8).map((issue, idx) => (
              <li key={idx}>{issue.message}</li>
            ))}
          </ul>
          {criticalIssues.length > 8 && (
            <p className="mt-1 italic">...y {criticalIssues.length - 8} errores adicionales.</p>
          )}
        </div>
      )}

      {/* Advertencias no bloqueantes */}
      {warningIssues.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-medium">Hay {warningIssues.length} advertencia(s) en los datos importados:</p>
            <p className="mt-0.5 text-amber-800">{warningIssues[0]?.message}</p>
          </div>
        </div>
      )}

      {/* Muestra de los primeros productos y precios interpretados */}
      {previewRows.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="border-b border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-600">
            Muestra de verificación (primeros {previewRows.length} de {result.items.length} productos)
          </div>
          <div className="max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white text-slate-500 shadow-sm">
                <tr>
                  <th className="px-3.5 py-2 font-medium">Código</th>
                  <th className="px-3.5 py-2 font-medium">Producto</th>
                  <th className="whitespace-nowrap px-3.5 py-2 text-right font-medium">Precio normal</th>
                  <th className="whitespace-nowrap px-3.5 py-2 text-right font-medium">Precio final</th>
                  <th className="whitespace-nowrap px-3.5 py-2 font-medium">Fecha del precio</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {previewRows.map((item, idx) => (
                  <tr key={`${item.rowNumber}-${idx}`} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-3.5 py-2 font-mono text-slate-600">
                      {item.code || '—'}
                    </td>
                    <td className="px-3.5 py-2 text-slate-900">{item.name}</td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-right text-[15px] font-semibold tabular-nums text-slate-700">
                      {item.normalPrice === null || item.normalPrice === undefined
                        ? '—'
                        : formatPrice(item.normalPrice, item.currency)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-right text-[15px] font-bold tabular-nums text-emerald-700">
                      {formatPrice(item.price, item.currency)}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2 text-slate-600">
                      {formatPriceDate(item.priceDate)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
