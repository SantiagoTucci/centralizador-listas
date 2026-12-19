import { Cloud, RefreshCw } from 'lucide-react';
import type { CloudflareUsage, CloudflareUsageMetric } from '../types';

interface CloudflareUsageCardProps {
  usage: CloudflareUsage | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const numberFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const percentFormatter = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function UsageProgress({ label, metric }: { label: string; metric: CloudflareUsageMetric }) {
  const progressColor =
    metric.percentUsed >= 90
      ? 'bg-red-500'
      : metric.percentUsed >= 70
        ? 'bg-amber-500'
        : 'bg-emerald-500';

  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-xs">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="tabular-nums text-slate-600">
          {formatNumber(metric.used)} / {formatNumber(metric.limit)} (
          {percentFormatter.format(metric.percentUsed)}%)
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, metric.percentUsed)}
        aria-valuetext={`${formatNumber(metric.used)} de ${formatNumber(metric.limit)}, ${percentFormatter.format(metric.percentUsed)} por ciento`}
        className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={`h-full rounded-full transition-[width] ${progressColor}`}
          style={{ width: `${Math.min(100, metric.percentUsed)}%` }}
        />
      </div>
      <p className="mt-1 text-xs text-slate-500">
        {metric.overLimit > 0
          ? `Excedido por ${formatNumber(metric.overLimit)}`
          : `Restan ${formatNumber(metric.remaining)}`}
      </p>
    </div>
  );
}

export function CloudflareUsageCard({
  usage,
  loading,
  error,
  onRefresh,
}: CloudflareUsageCardProps) {
  return (
    <section
      aria-labelledby="cloudflare-usage-title"
      className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-900">
            <Cloud className="h-5 w-5" />
          </span>
          <div>
            <h2 id="cloudflare-usage-title" className="text-base font-semibold text-blue-950">
              Consumo Cloudflare ($5/mes)
            </h2>
            <p className="text-xs text-slate-500">Uso del Worker y de la base ferresur-db</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      {loading ? (
        <p role="status" className="mt-4 text-sm text-slate-500">
          Consultando métricas de Cloudflare…
        </p>
      ) : error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : usage?.configured === false ? (
        <p role="status" className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Monitor no configurado. {usage.message} La administración y las importaciones siguen
          disponibles.
        </p>
      ) : usage?.configured ? (
        <>
          <div className="mt-4 grid gap-3 border-b border-slate-100 pb-4 sm:grid-cols-3">
            <div>
              <p className="text-xs text-slate-500">Peticiones Worker · hoy UTC</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                {formatNumber(usage.today.workerRequests)}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Consultas D1 · hoy</p>
              <p className="mt-0.5 text-lg font-semibold tabular-nums text-slate-900">
                {formatNumber(usage.today.d1ReadQueries + usage.today.d1WriteQueries)}
              </p>
              <p className="text-xs text-slate-500">
                {formatNumber(usage.today.d1ReadQueries)} lectura ·{' '}
                {formatNumber(usage.today.d1WriteQueries)} escritura
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Filas D1 · hoy</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900">
                {formatNumber(usage.today.d1RowsRead)} leídas
              </p>
              <p className="text-xs tabular-nums text-slate-500">
                {formatNumber(usage.today.d1RowsWritten)} escritas
              </p>
            </div>
          </div>

          <div className="mt-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-800">Acumulado últimos 30 días</h3>
              <span className="text-xs text-slate-500">Desde {usage.periodStart} UTC</span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <UsageProgress label="Peticiones Worker" metric={usage.last30Days.workerRequests} />
              <UsageProgress label="Filas leídas D1" metric={usage.last30Days.d1RowsRead} />
              <UsageProgress label="Filas escritas D1" metric={usage.last30Days.d1RowsWritten} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Estimación de GraphQL Analytics frente a los topes incluidos del plan; puede diferir
            de la facturación. Se mide ferresur-api y ferresur-db; los topes se comparten por cuenta.
            La ventana móvil de 30 días UTC no necesariamente coincide con el ciclo de facturación.
          </p>
        </>
      ) : (
        <p role="status" className="mt-4 text-sm text-slate-500">
          Las métricas se cargarán al ingresar al panel.
        </p>
      )}
    </section>
  );
}
