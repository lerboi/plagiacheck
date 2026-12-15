/**
 * Browser-only: makes every picture in the model embeddable. PDFs take PNG
 * and JPEG directly; GIF, BMP, WebP, TIFF (Safari) and SVG are redrawn on a
 * canvas first. Windows metafiles (EMF / WMF), common for old clip art and
 * pasted charts, can't be drawn by browsers and are left out.
 */
import { forEachImage, type DocModel, type ImageBlock } from "./model"

function isEmbeddable(data: Uint8Array): boolean {
  const png = data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4e && data[3] === 0x47
  const jpeg = data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff
  return png || jpeg
}

const EXT: Record<string, string> = {
  "image/gif": "gif",
  "image/bmp": "bmp",
  "image/x-bmp": "bmp",
  "image/webp": "webp",
  "image/tiff": "tiff",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
}

export async function prepareImages(model: DocModel): Promise<{ unsupported: number }> {
  const todo: ImageBlock[] = []
  forEachImage(model.blocks, (img) => {
    if (!isEmbeddable(img.data)) todo.push(img)
  })
  if (!todo.length) return { unsupported: 0 }
  const { imageForPdf } = await import("../files/image")
  let unsupported = 0
  for (const img of todo) {
    const ext = EXT[img.mime]
    if (!ext) {
      unsupported++
      continue
    }
    try {
      const out = await imageForPdf(new File([img.data as BlobPart], `picture.${ext}`, { type: img.mime }))
      img.data = out.bytes
      img.mime = out.kind === "png" ? "image/png" : "image/jpeg"
    } catch {
      unsupported++
    }
  }
  return { unsupported }
}
