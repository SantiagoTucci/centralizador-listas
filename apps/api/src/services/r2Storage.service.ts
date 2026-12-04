/**
 * Almacena de manera opcional una copia de respaldo inmutable del archivo Excel original en Cloudflare R2.
 * Si el bucket no está habilitado en una cuenta gratuita sin tarjeta, la aplicación continúa funcionando sin fallar.
 */
export async function archiveOriginalExcelInR2(
  bucket: R2Bucket | undefined,
  listId: string,
  filename: string,
  buffer: ArrayBuffer
): Promise<string | null> {
  if (!bucket) {
    return null;
  }

  try {
    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const key = `lists/${listId}/${Date.now()}-${safeName}`;
    await bucket.put(key, buffer, {
      httpMetadata: {
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      },
    });
    return key;
  } catch {
    // No bloquear la importación si R2 no está aprovisionado en el entorno local/remoto
    return null;
  }
}

export async function deleteArchivedExcelFromR2(
  bucket: R2Bucket | undefined,
  objectKey: string | null | undefined
): Promise<void> {
  if (!bucket || !objectKey) return;
  try {
    await bucket.delete(objectKey);
  } catch {
    // Ignorar errores de limpieza en almacenamiento secundario
  }
}
