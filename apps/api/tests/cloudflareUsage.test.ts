import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCloudflareUsage } from '../src/services/cloudflareUsage.service';
import type { Env } from '../src/types';

function createConfiguredEnv(): Env {
  return {
    DB: {} as D1Database,
    CF_ACCOUNT_ID: 'account-id',
    CF_API_TOKEN: 'analytics-token',
    CF_D1_DATABASE_ID: 'database-id',
    CF_WORKER_SCRIPT_NAME: 'ferresur-api',
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('consumo de Cloudflare', () => {
  it('devuelve un estado explícito cuando faltan credenciales', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const usage = await getCloudflareUsage(
      { DB: {} as D1Database },
      new Date('2026-12-19T13:00:00.000Z')
    );

    expect(usage).toEqual({
      configured: false,
      message: 'Falta configurar: CF_ACCOUNT_ID, CF_API_TOKEN, CF_D1_DATABASE_ID, CF_WORKER_SCRIPT_NAME.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('agrega Analytics y calcula el uso y saldo de los límites', async () => {
    let requestBody = '';
    vi.stubGlobal(
      'fetch',
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        requestBody = String(init?.body);
        return new Response(
          JSON.stringify({
            data: {
              viewer: {
                accounts: [
                  {
                    workerToday: [{ sum: { requests: 123 } }],
                    workerLast30Days: [{ sum: { requests: 6_000_000 } }, { sum: { requests: 1_000_000 } }],
                    d1Today: [
                      {
                        sum: {
                          readQueries: 17,
                          writeQueries: 6,
                          rowsRead: 1_200,
                          rowsWritten: 34,
                        },
                      },
                    ],
                    d1Last30Days: [
                      { sum: { rowsRead: 10_000_000_000, rowsWritten: 20_000_000 } },
                      { sum: { rowsRead: 1_000_000_000, rowsWritten: 5_000_000 } },
                    ],
                  },
                ],
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
    );

    const usage = await getCloudflareUsage(
      createConfiguredEnv(),
      new Date('2026-12-19T13:00:00.000Z')
    );

    expect(usage).toEqual({
      configured: true,
      fetchedAt: '2026-12-19T13:00:00.000Z',
      periodStart: '2026-11-20',
      today: {
        workerRequests: 123,
        d1ReadQueries: 17,
        d1WriteQueries: 6,
        d1RowsRead: 1_200,
        d1RowsWritten: 34,
      },
      last30Days: {
        workerRequests: {
          used: 7_000_000,
          limit: 10_000_000,
          remaining: 3_000_000,
          overLimit: 0,
          percentUsed: 70,
        },
        d1RowsRead: {
          used: 11_000_000_000,
          limit: 25_000_000_000,
          remaining: 14_000_000_000,
          overLimit: 0,
          percentUsed: 44,
        },
        d1RowsWritten: {
          used: 25_000_000,
          limit: 50_000_000,
          remaining: 25_000_000,
          overLimit: 0,
          percentUsed: 50,
        },
      },
    });

    const request = JSON.parse(requestBody) as {
      variables: { accountTag: string; databaseId: string; scriptName: string };
    };
    expect(request.variables).toMatchObject({
      accountTag: 'account-id',
      databaseId: 'database-id',
      scriptName: 'ferresur-api',
    });
  });

  it('informa uso por encima del límite sin representar saldo negativo', async () => {
    vi.stubGlobal('fetch', async () =>
      new Response(
        JSON.stringify({
          data: {
            viewer: {
              accounts: [
                {
                  workerToday: [{ sum: { requests: 0 } }],
                  workerLast30Days: [{ sum: { requests: 11_000_000 } }],
                  d1Today: [
                    {
                      sum: {
                        readQueries: 0,
                        writeQueries: 0,
                        rowsRead: 0,
                        rowsWritten: 0,
                      },
                    },
                  ],
                  d1Last30Days: [{ sum: { rowsRead: 0, rowsWritten: 0 } }],
                },
              ],
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const usage = await getCloudflareUsage(
      createConfiguredEnv(),
      new Date('2026-12-19T13:00:00.000Z')
    );

    expect(usage.configured).toBe(true);
    if (usage.configured) {
      expect(usage.last30Days.workerRequests).toMatchObject({
        remaining: 0,
        overLimit: 1_000_000,
        percentUsed: 110,
      });
    }
  });
});
