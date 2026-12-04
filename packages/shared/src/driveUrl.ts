export type GoogleDriveResourceType = 'spreadsheet' | 'file';

export interface ParsedDriveUrl {
  fileId: string;
  resourceType: GoogleDriveResourceType;
  canonicalUrl: string;
}

const ALLOWED_GOOGLE_HOSTS = new Set([
  'drive.google.com',
  'docs.google.com',
]);

/**
 * Valida estrictamente una URL de Google Drive o Google Sheets y extrae su File ID.
 * Previene ataques SSRF asegurando que solo se consulten dominios legítimos de Google.
 */
export function parseGoogleDriveUrl(rawUrl: string): ParsedDriveUrl {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('La URL ingresada no tiene un formato válido.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('La URL de Google Drive debe utilizar HTTPS.');
  }

  if (!ALLOWED_GOOGLE_HOSTS.has(parsed.hostname)) {
    throw new Error('Solo se permiten enlaces oficiales de drive.google.com o docs.google.com.');
  }

  // Caso 1: Google Sheets nativo -> https://docs.google.com/spreadsheets/d/<ID>/edit...
  const sheetsMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{10,})/);
  if (sheetsMatch?.[1]) {
    return {
      fileId: sheetsMatch[1],
      resourceType: 'spreadsheet',
      canonicalUrl: `https://docs.google.com/spreadsheets/d/${sheetsMatch[1]}/edit`,
    };
  }

  // Caso 2: Archivo en Google Drive -> https://drive.google.com/file/d/<ID>/view...
  const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]{10,})/);
  if (fileMatch?.[1]) {
    return {
      fileId: fileMatch[1],
      resourceType: 'file',
      canonicalUrl: `https://drive.google.com/file/d/${fileMatch[1]}/view`,
    };
  }

  // Caso 3: Enlace con query param ?id=<ID> (ej. drive.google.com/open?id=... o /uc?id=...)
  const queryId = parsed.searchParams.get('id');
  if (queryId && /^[a-zA-Z0-9_-]{10,}$/.test(queryId)) {
    return {
      fileId: queryId,
      resourceType: 'file',
      canonicalUrl: `https://drive.google.com/file/d/${queryId}/view`,
    };
  }

  throw new Error(
    'No se pudo identificar el ID del archivo en la URL de Google Drive. Asegurate de copiar el enlace para compartir del archivo.'
  );
}
