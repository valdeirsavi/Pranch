/**
 * Gera um PDF de uma página contendo uma única imagem JPEG, sem dependências.
 *
 * O JPEG é embutido como XObject com filtro DCTDecode (o leitor de PDF decodifica
 * o JPEG diretamente), e a página tem o tamanho da prancha: 1 px do quadro = 0,75 pt.
 *
 * @param {Uint8Array} jpg      bytes do JPEG
 * @param {number} imgW         largura do JPEG em pixels
 * @param {number} imgH         altura do JPEG em pixels
 * @param {number} W            largura da prancha em px do quadro
 * @param {number} H            altura da prancha em px do quadro
 * @returns {Blob} application/pdf
 */
export function makePDF(jpg, imgW, imgH, W, H) {
  const pw = +(W * 0.75).toFixed(2);
  const ph = +(H * 0.75).toFixed(2);
  const enc = new TextEncoder();
  const parts = [];
  const offs = [];
  let len = 0;
  const add = p => { const b = typeof p === 'string' ? enc.encode(p) : p; parts.push(b); len += b.length; };
  const obj = (n, body) => {
    offs[n] = len;
    add(`${n} 0 obj\n`);
    for (const p of [].concat(body)) add(p);
    add('\nendobj\n');
  };
  const content = `q\n${pw} 0 0 ${ph} 0 0 cm\n/Im0 Do\nQ`;

  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, [
    `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
    jpg,
    '\nendstream',
  ]);
  obj(5, `<< /Length ${enc.encode(content).length} >>\nstream\n${content}\nendstream`);

  const xref = len;
  const rows = [1, 2, 3, 4, 5].map(n => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('');
  add(`xref\n0 6\n0000000000 65535 f \n${rows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts, { type: 'application/pdf' });
}
