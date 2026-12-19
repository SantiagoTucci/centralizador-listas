import type { CloudflareUsage, CloudflareUsageMetric } from '@ferresur/shared';
import type { Env } from '../types';

const WORKER_REQUEST_LIMIT = 10_000_000;
const D1_ROWS_READ_LIMIT = 25_000_000_000;
const D1_ROWS_WRITTEN_LIMIT = 50_000_000;

const CLOUDFLARE_GRAPHQL_QUERY = `
  query FerresurUsage(
    $accountTag: string!
    $scriptName: string!
    $databaseId: string!
    $todayStart: string!
    $periodStart: string!
    $now: string!
    $today: Date!
    $periodStartDate: Date!
  ) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        workerToday: workersInvocationsAdaptive(
          limit: 10000
          filter: {
            scriptName: $scriptName
            datetime_geq: $todayStart
            datetime_leq: $now
          }
        ) {
          sum { requests }
        }
        workerLast30Days: workersInvocationsAdaptive(
          limit: 10000
          filter: {
            scriptName: $scriptName
            datetime_geq: $periodStart
            datetime_leq: $now
          }
        ) {
          sum { requests }
        }
        d1Today: d1AnalyticsAdaptiveGroups(
          limit: 10000
          filter: {
            databaseId: $databaseId
            date_geq: $today
            date_leq: $today
          }
        ) {
          sum { readQueries writeQueries rowsRead rowsWritten }
        }
        d1Last30Days: d1AnalyticsAdaptiveGroups(
          limit: 10000
          filter: {
            databaseId: $databaseId
            date_geq: $periodStartDate
            date_leq: $today
          }
        ) {
          sum { rowsRead rowsWritten }
        }
      }
    }
  }
`;

interface AnalyticsRecord {
  sum?: Record<string, number | null | undefined> | null;
}

interface CloudflareAnalyticsAccount {
  workerToday?: AnalyticsRecord[] | null;
  workerLast30Days?: AnalyticsRecord[] | null;
  d1Today?: AnalyticsRecord[] | null;
  d1Last30Days?: AnalyticsRecord[] | null;
}

interface CloudflareAnalyticsResponse {
  data?: {
    viewer?: {
      accounts?: CloudflareAnalyticsAccount[] | null;
    } | null;
  } | null;
  errors?: Array<{ message: string }>;
}

function sumMetric(records: AnalyticsRecord[] | null | undefined, metric: string): number {
  if (!records) {
    throw new Error(`Cloudflare Analytics no devolvió el conjunto de métricas ${metric}.`);
  }

  return records.reduce((total, record) => {
    const value = record.sum?.[metric];
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`Cloudflare Analytics devolvió un valor inválido para ${metric}.`);
    }
    return total + value;
  }, 0);
}

function createUsageMetric(used: number, limit: number): CloudflareUsageMetric {
  const safeUsed = Math.max(0, used);
  return {
    used: safeUsed,
    limit,
    remaining: Math.max(0, limit - safeUsed),
    overLimit: Math.max(0, safeUsed - limit),
    percentUsed: Math.round((safeUsed / limit) * 10_000) / 100,
  };
}

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export async function getCloudflareUsage(
  env: Env,
  now = new Date()
): Promise<CloudflareUsage> {
  const accountId = env.CF_ACCOUNT_ID?.trim();
  const apiToken = env.CF_API_TOKEN?.trim();
  const databaseId = env.CF_D1_DATABASE_ID?.trim();
  const scriptName = env.CF_WORKER_SCRIPT_NAME?.trim();
  const missing = [
    !accountId ? 'CF_ACCOUNT_ID' : null,
    !apiToken ? 'CF_API_TOKEN' : null,
    !databaseId ? 'CF_D1_DATABASE_ID' : null,
    !scriptName ? 'CF_WORKER_SCRIPT_NAME' : null,
  ].filter((name): name is string => name !== null);

  if (!accountId || !apiToken || !databaseId || !scriptName) {
    return {
      configured: false,
      message: `Falta configurar: ${missing.join(', ')}.`,
    };
  }

  const todayDate = utcDate(now);
  const todayStart = `${todayDate}T00:00:00.000Z`;
  const periodStartDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29)
  );
  const periodStart = `${utcDate(periodStartDate)}T00:00:00.000Z`;

  const response = await fetch('https://api.cloudflare.com/client/v4/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query: CLOUDFLARE_GRAPHQL_QUERY,
      variables: {
        accountTag: accountId,
        scriptName,
        databaseId,
        todayStart,
        periodStart,
        now: now.toISOString(),
        today: todayDate,
        periodStartDate: utcDate(periodStartDate),
      },
    }),
  });

  const payload = (await response.json()) as CloudflareAnalyticsResponse;
  if (!response.ok || payload.errors?.length) {
    const messages = payload.errors?.map((error) => error.message).join('; ');
    throw new Error(
      messages || `Cloudflare Analytics respondió con HTTP ${response.status}.`
    );
  }

  const account = payload.data?.viewer?.accounts?.[0];
  if (!account) {
    throw new Error('Cloudflare Analytics no devolvió datos para la cuenta configurada.');
  }

  const todayReadQueries = sumMetric(account.d1Today, 'readQueries');
  const todayWriteQueries = sumMetric(account.d1Today, 'writeQueries');
  const todayRowsRead = sumMetric(account.d1Today, 'rowsRead');
  const todayRowsWritten = sumMetric(account.d1Today, 'rowsWritten');
  const periodRowsRead = sumMetric(account.d1Last30Days, 'rowsRead');
  const periodRowsWritten = sumMetric(account.d1Last30Days, 'rowsWritten');

  return {
    configured: true,
    fetchedAt: now.toISOString(),
    periodStart: utcDate(periodStartDate),
    today: {
      workerRequests: sumMetric(account.workerToday, 'requests'),
      d1ReadQueries: todayReadQueries,
      d1WriteQueries: todayWriteQueries,
      d1RowsRead: todayRowsRead,
      d1RowsWritten: todayRowsWritten,
    },
    last30Days: {
      workerRequests: createUsageMetric(
        sumMetric(account.workerLast30Days, 'requests'),
        WORKER_REQUEST_LIMIT
      ),
      d1RowsRead: createUsageMetric(periodRowsRead, D1_ROWS_READ_LIMIT),
      d1RowsWritten: createUsageMetric(periodRowsWritten, D1_ROWS_WRITTEN_LIMIT),
    },
  };
}
