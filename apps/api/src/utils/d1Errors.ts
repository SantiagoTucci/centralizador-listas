export const D1_QUOTA_ERROR_MESSAGE =
  'Se alcanzó un límite de uso de la base D1. Esperá a que se restablezca la cuota e intentá nuevamente.';

export function getD1QuotaErrorMessage(error: unknown): string | null {
  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const isD1Error = /\bD1\b|D1_ERROR|SQLITE/i.test(message);
  const isQuotaError =
    /quota|too many rows|(?:daily|free[- ]tier|read|write)[^\n]{0,40}limit|limit[^\n]{0,40}(?:exceeded|reached)/i.test(
      message
    );

  return isD1Error && isQuotaError ? D1_QUOTA_ERROR_MESSAGE : null;
}
