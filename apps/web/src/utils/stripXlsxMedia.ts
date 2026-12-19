export interface StrippedXlsxMediaResult {
  file: File;
  removedImageCount: number;
}

export async function stripXlsxMedia(file: File): Promise<StrippedXlsxMediaResult> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(file);
  const mediaFiles = Object.values(zip.files).filter(
    (entry) => entry.name.startsWith('xl/media/') && !entry.dir
  );

  if (mediaFiles.length === 0) {
    return { file, removedImageCount: 0 };
  }

  for (const entry of Object.values(zip.files)) {
    if (entry.name.startsWith('xl/media/') || entry.name.startsWith('xl/drawings/')) {
      zip.remove(entry.name);
      continue;
    }

    if (/^xl\/worksheets\/[^/]+\.xml$/.test(entry.name)) {
      const worksheetXml = await entry.async('string');
      zip.file(entry.name, worksheetXml.replace(/<(?:[\w.-]+:)?drawing\b[^>]*\/\s*>/g, ''));
      continue;
    }

    if (/^xl\/worksheets\/_rels\/[^/]+\.xml\.rels$/.test(entry.name)) {
      const relationshipsXml = await entry.async('string');
      const cleanedXml = relationshipsXml.replace(
        /<Relationship\b[^>]*\/\s*>/g,
        (relationship) => {
          const type = relationship.match(/\bType\s*=\s*["']([^"']+)["']/i)?.[1];
          const target = relationship.match(/\bTarget\s*=\s*["']([^"']+)["']/i)?.[1];
          return type?.endsWith('/drawing') || target?.includes('drawing') ? '' : relationship;
        }
      );
      zip.file(entry.name, cleanedXml);
    }
  }

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    file: new File([blob], file.name, { type: file.type, lastModified: file.lastModified }),
    removedImageCount: mediaFiles.length,
  };
}
