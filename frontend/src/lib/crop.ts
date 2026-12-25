/** The part of a picture that is going to be used. `x` and `y` say which point of the picture is in
 * the middle, from 0 to 1, and a zoom of 1 is the smallest one that covers everything. */
export type Crop = { image: HTMLImageElement; zoom: number; x: number; y: number }

export const CROP_SIZE = { width: 600, height: 1250 } // the same as in the API
export const MAX_ZOOM = 4

/** Size of the whole picture when the part to use measures `width` × `height`. */
export function fullSize({ image, zoom }: Crop, width: number, height: number) {
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight) * zoom
  return { width: image.naturalWidth * scale, height: image.naturalHeight * scale }
}

/** The same crop, but without going out of the picture. */
export function keepInside(crop: Crop): Crop {
  const { width, height } = CROP_SIZE
  const full = fullSize(crop, width, height)
  const clamp = (value: number, half: number) => Math.min(1 - half, Math.max(half, value))
  return {
    ...crop,
    x: clamp(crop.x, width / full.width / 2),
    y: clamp(crop.y, height / full.height / 2),
  }
}

export async function readImage(file: File): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = URL.createObjectURL(file)
  try {
    await image.decode()
  } catch {
    URL.revokeObjectURL(image.src)
    throw new Error('Ese archivo no es una imagen que se pueda abrir. Prueba con un JPG o un PNG.')
  }
  return image
}

export async function cropToBlob(crop: Crop): Promise<Blob> {
  const { width, height } = CROP_SIZE
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const full = fullSize(crop, width, height)
  const context = canvas.getContext('2d')!
  context.imageSmoothingQuality = 'high'
  context.drawImage(
    crop.image,
    width / 2 - crop.x * full.width,
    height / 2 - crop.y * full.height,
    full.width,
    full.height,
  )
  // Safari doesn't write WebP and gives a PNG instead, which is fine too
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9))
  if (!blob) throw new Error('No se ha podido recortar la imagen')
  return blob
}
