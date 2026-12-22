/** Verify that a download really contains a PDF instead of an error page. */
export async function validatePdfBlob(blob) {
  if (!(blob instanceof Blob) || blob.size < 5) throw new Error('Arquivo PDF vazio ou inválido.')
  const prefix = new TextDecoder().decode(await blob.slice(0, 1024).arrayBuffer())
  if (!prefix.includes('%PDF-')) throw new Error('O arquivo recebido não é um PDF válido.')
  return blob
}

export function pdfFilename(value, fallback = 'documento') {
  const name = String(value || fallback).replace(/\.pdf$/i, '')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase()
  return `${name.slice(0, 160) || fallback}.pdf`
}

/** Safari needs an attached anchor and time to consume the Blob URL. */
export function clickPdfDownload(url, filename) {
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  try { link.click() } finally { link.remove() }
}

