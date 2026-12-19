import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { stripXlsxMedia } from '../src/utils/stripXlsxMedia';

describe('stripXlsxMedia', () => {
  it('elimina medios y dibujos sin modificar las hojas ni shared strings', async () => {
    const zip = new JSZip();
    zip.file(
      'xl/worksheets/sheet1.xml',
      '<worksheet><sheetData/><drawing r:id="rId1"/></worksheet>'
    );
    zip.file(
      'xl/worksheets/_rels/sheet1.xml.rels',
      '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/></Relationships>'
    );
    zip.file('xl/sharedStrings.xml', '<sst><si><t>Producto</t></si></sst>');
    zip.file('xl/media/image1.png', new Uint8Array([1, 2, 3]));
    zip.file('xl/drawings/drawing1.xml', '<xdr:wsDr/>');

    const source = new File([await zip.generateAsync({ type: 'blob' })], 'lista.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    const result = await stripXlsxMedia(source);
    const cleanedZip = await JSZip.loadAsync(result.file);

    expect(result.removedImageCount).toBe(1);
    expect(Object.keys(cleanedZip.files)).not.toContain('xl/media/image1.png');
    expect(Object.keys(cleanedZip.files)).not.toContain('xl/drawings/drawing1.xml');
    expect(await cleanedZip.file('xl/worksheets/sheet1.xml')?.async('string')).toBe(
      '<worksheet><sheetData/></worksheet>'
    );
    expect(await cleanedZip.file('xl/sharedStrings.xml')?.async('string')).toBe(
      '<sst><si><t>Producto</t></si></sst>'
    );
    expect(await cleanedZip.file('xl/worksheets/_rels/sheet1.xml.rels')?.async('string')).toBe(
      '<Relationships><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="../comments1.xml"/></Relationships>'
    );
  });

  it('devuelve el archivo original cuando no hay entradas en xl/media', async () => {
    const zip = new JSZip();
    zip.file('xl/worksheets/sheet1.xml', '<worksheet/>');
    const source = new File([await zip.generateAsync({ type: 'blob' })], 'lista.xlsx');

    const result = await stripXlsxMedia(source);

    expect(result.file).toBe(source);
    expect(result.removedImageCount).toBe(0);
  });
});
