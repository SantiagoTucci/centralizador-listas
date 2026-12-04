import { parseGoogleDriveUrl, type ParsedDriveUrl } from '@ferresur/shared';

export interface DownloadedDriveFile {
  buffer: ArrayBuffer;
  parsedUrl: ParsedDriveUrl;
  contentType: string;
}

/**
 * Proveedor modular para obtener archivos desde Google Drive.
 * - Prioriza en el MVP archivos compartidos con permiso de lectura mediante enlace ("Cualquier persona con el enlace").
 * - Deja preparada la interfaz `GoogleDriveAuthCredentials` para archivos privados vía Google Drive API v3
 *   sin exponer credenciales ni tokens jamás al frontend.
 */
export interface GoogleDriveAuthCredentials {
  apiKey?: string;
  oauthAccessToken?: string;
}

const ALLOWED_BINARY_CONTENT_HINTS = [
  'spreadsheetml',
  'ms-excel',
  'octet-stream',
  'application/zip',
  'application/x-ole-storage',
];

export async function downloadExcelFromGoogleDrive(
  rawUrl: string,
  maxBytes: number,
  credentials?: GoogleDriveAuthCredentials
): Promise<DownloadedDriveFile> {
  const parsedUrl = parseGoogleDriveUrl(rawUrl);

  let downloadUrl: string;
  const headers: Record<string, string> = {
    Accept:
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet, application/vnd.ms-excel, application/octet-stream',
  };

  if (credentials?.oauthAccessToken) {
    // Arquitectura lista para OAuth / Service Account con archivos privados
    headers['Authorization'] = `Bearer ${credentials.oauthAccessToken}`;
    downloadUrl =
      parsedUrl.resourceType === 'spreadsheet'
        ? `https://www.googleapis.com/drive/v3/files/${parsedUrl.fileId}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
        : `https://www.googleapis.com/drive/v3/files/${parsedUrl.fileId}?alt=media`;
  } else if (credentials?.apiKey && parsedUrl.resourceType === 'file') {
    downloadUrl = `https://www.googleapis.com/drive/v3/files/${parsedUrl.fileId}?alt=media&key=${encodeURIComponent(
      credentials.apiKey
    )}`;
  } else {
    // Descarga pública directa para archivos compartidos ("Cualquier persona con el enlace puede ver")
    downloadUrl =
      parsedUrl.resourceType === 'spreadsheet'
        ? `https://docs.google.com/spreadsheets/d/${parsedUrl.fileId}/export?format=xlsx`
        : `https://drive.google.com/uc?export=download&id=${parsedUrl.fileId}&confirm=t`;
  }

  let response: Response;
  try {
    response = await fetch(downloadUrl, {
      method: 'GET',
      redirect: 'follow',
      headers,
    });
  } catch {
    throw new Error('No fue posible conectar con Google Drive. Intentá nuevamente en unos segundos.');
  }

  if (response.status === 401 || response.status === 403) {
    throw new Error(
      'Acceso denegado por Google Drive. Verificá que el archivo tenga permisos de lectura configurados en "Cualquier persona con el enlace".'
    );
  }

  if (response.status === 404) {
    throw new Error(
      'El archivo de Google Drive no existe o el enlace es privado y requiere permisos de acceso.'
    );
  }

  if (!response.ok) {
    throw new Error(`Google Drive devolvió un estado inesperado (${response.status}).`);
  }

  const contentType = (response.headers.get('content-type') || '').toLowerCase();

  // Si un enlace privado redirige a la pantalla HTML de inicio de sesión de Google Accounts, devuelve 200 text/html
  if (contentType.includes('text/html')) {
    throw new Error(
      'El enlace de Google Drive no es de descarga pública (solicita iniciar sesión con una cuenta de Google). Configurá el archivo como "Cualquier persona con el enlace puede leer".'
    );
  }

  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader && Number(contentLengthHeader) > maxBytes) {
    throw new Error(
      `El archivo supera el tamaño máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`
    );
  }

  const buffer = await response.arrayBuffer();

  if (buffer.byteLength === 0) {
    throw new Error('El archivo descargado desde Google Drive está vacío.');
  }

  if (buffer.byteLength > maxBytes) {
    throw new Error(
      `El archivo supera el tamaño máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`
    );
  }

  // Verificación mágica de cabeceras binarias: ZIP/XLSX (PK) o OLE2/XLS (ÐÏà)
  const magic = new Uint8Array(buffer.slice(0, 4));
  const isZipXlsx = magic[0] === 0x50 && magic[1] === 0x4b;
  const isOleXls = magic[0] === 0xd0 && magic[1] === 0xcf && magic[2] === 0x11 && magic[3] === 0xe0;

  if (!isZipXlsx && !isOleXls) {
    const looksKnownMime = ALLOWED_BINARY_CONTENT_HINTS.some((hint) => contentType.includes(hint));
    if (!looksKnownMime) {
      throw new Error(
        'El recurso de Google Drive no es un archivo Excel válido (.xlsx o .xls) o requiere permisos adicionales.'
      );
    }
  }

  return {
    buffer,
    parsedUrl,
    contentType: contentType || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
}
