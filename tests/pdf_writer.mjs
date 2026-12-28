// Writes small PDF files for the tests, one string per line of text.

/** A PDF with one page for each list of lines. Nobody knows the password of a locked one. */
export function writePdfDocument(pages, { isLocked = false } = {}) {
  const objects = [], add = body => (objects.push(body), objects.length);
  const catalog = add(''), tree = add(''), font = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'), kids = [];
  for (const lines of pages) {
    const text = 'BT /F1 12 Tf 14 TL 50 780 Td ' + lines.map(l => `(${l.replace(/[\\()]/g, c => '\\' + c)}) Tj T*`).join(' ') + ' ET';
    const content = add(`<< /Length ${Buffer.byteLength(text, 'latin1')} >>\nstream\n${text}\nendstream`);
    kids.push(add(`<< /Type /Page /Parent ${tree} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${tree} 0 R >>`;
  objects[tree - 1] = `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map(k => k + ' 0 R').join(' ')}] >>`;
  const lock = isLocked ? ` /ID [<00><00>] /Encrypt << /Filter /Standard /V 1 /R 2 /P -4 /O <${'5a'.repeat(32)}> /U <${'a5'.repeat(32)}> >>` : '';
  let file = '%PDF-1.4\n'; const starts = [];
  objects.forEach((body, i) => { starts.push(file.length); file += `${i + 1} 0 obj\n${body}\nendobj\n`; });
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map(s => String(s).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R${lock} >>\nstartxref\n${file.length}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}
