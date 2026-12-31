/** Reads a picture of the user's own into colours. It is kept in memory and never leaves the device. */
import { setPicture } from './picture'

/** As many cells along each side as the view can show at most. */
const SIZE = 64

export async function loadPhoto(file: Blob): Promise<void> {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('no canvas')
  // The middle square: stretching a photo would look wrong.
  const edge = Math.min(image.width, image.height)
  context.drawImage(image, (image.width - edge) / 2, (image.height - edge) / 2, edge, edge, 0, 0, SIZE, SIZE)
  image.close()
  const { data } = context.getImageData(0, 0, SIZE, SIZE)
  setPicture((u, v) => {
    const at = (Math.floor(v * SIZE) * SIZE + Math.floor(u * SIZE)) * 4
    return `rgb(${data[at]},${data[at + 1]},${data[at + 2]})`
  })
}
