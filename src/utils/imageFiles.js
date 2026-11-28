const browserReadyImageTypes = new Set(['image/jpeg', 'image/png', 'image/webp'])

async function imageAsJpeg(file, maxDimension, quality) {
  const source = URL.createObjectURL(file)
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('Não foi possível abrir esta foto. No iPhone, escolha uma imagem em formato mais compatível.'))
      element.src = source
    })
    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob) throw new Error('Não foi possível preparar esta foto para o envio.')
    return new File([blob], `${file.name.replace(/\.[^.]+$/, '') || 'foto'}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  } finally {
    URL.revokeObjectURL(source)
  }
}

export async function prepareImageFile(file, { maxBytes, conversionThreshold = maxBytes, maxDimension = 2200, quality = .88 } = {}) {
  if (!file?.type?.startsWith('image/') && !/\.(heic|heif)$/i.test(file?.name || '')) throw new Error('Selecione uma foto válida.')
  const needsConversion = !browserReadyImageTypes.has(file.type) || file.size > conversionThreshold
  const prepared = needsConversion ? await imageAsJpeg(file, maxDimension, quality) : file
  if (maxBytes && prepared.size > maxBytes) throw new Error('A foto ficou muito grande. Escolha outra imagem ou reduza o tamanho antes de enviar.')
  return prepared
}
