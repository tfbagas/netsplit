/**
 * Local offline HTML5 Canvas image resizer & compressor.
 * Produces compact DataURL strings suitable for IndexedDB storage.
 */
export async function compressImageToDataUrl(
  file: File,
  options: {
    maxWidth: number
    maxHeight: number
    squareCrop?: boolean
    mimeType?: 'image/jpeg' | 'image/webp' | 'image/png'
    quality?: number
  },
): Promise<string> {
  const { maxWidth, maxHeight, squareCrop = false, mimeType = 'image/jpeg', quality = 0.86 } = options

  const bitmapUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Gagal membaca file gambar.'))
      el.src = bitmapUrl
    })

    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Browser tidak mendukung pengolahan gambar.')

    if (squareCrop) {
      const size = Math.min(maxWidth, maxHeight)
      canvas.width = size
      canvas.height = size
      const minSide = Math.min(img.naturalWidth, img.naturalHeight)
      const sx = Math.floor((img.naturalWidth - minSide) / 2)
      const sy = Math.floor((img.naturalHeight - minSide) / 2)
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, size, size)
      ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
    } else {
      const scale = Math.min(1, maxWidth / img.naturalWidth, maxHeight / img.naturalHeight)
      const targetW = Math.max(1, Math.round(img.naturalWidth * scale))
      const targetH = Math.max(1, Math.round(img.naturalHeight * scale))
      canvas.width = targetW
      canvas.height = targetH
      ctx.fillStyle = '#FFFFFF'
      ctx.fillRect(0, 0, targetW, targetH)
      ctx.drawImage(img, 0, 0, targetW, targetH)
    }

    return canvas.toDataURL(mimeType, quality)
  } finally {
    URL.revokeObjectURL(bitmapUrl)
  }
}
