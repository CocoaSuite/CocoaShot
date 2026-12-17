import { canvas, ctx2d } from './util'

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg',
  webp: 'image/webp', avif: 'image/avif', heic: 'image/heic', heif: 'image/heif',
  bmp: 'image/bmp', gif: 'image/gif', ico: 'image/x-icon', cur: 'image/x-icon',
  svg: 'image/svg+xml', tiff: 'image/tiff', tif: 'image/tiff'
}
export function imageMime(ext: string, type = '') {
  return type.startsWith('image/') ? type : MIME[ext] || ''
}

/** Use the fast bitmap path when available; Safari can reject options or the
 * format even when its native HTML image decoder supports it. */
export async function decodeBrowserImage(blob: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'default', premultiplyAlpha: 'none' })
      try {
        const c = canvas(bmp.width, bmp.height)
        ctx2d(c).drawImage(bmp, 0, 0)
        return c
      } finally { bmp.close() }
    } catch { /* fall through to the native image element */ }
  }
  const url = URL.createObjectURL(blob)
  try {
    const img = new Image()
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = () => reject(new Error('Could not decode this image. Try PNG or JPEG.'))
      img.src = url
    })
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('The image has no pixels')
    const c = canvas(img.naturalWidth, img.naturalHeight)
    ctx2d(c).drawImage(img, 0, 0)
    return c
  } finally { URL.revokeObjectURL(url) }
}
