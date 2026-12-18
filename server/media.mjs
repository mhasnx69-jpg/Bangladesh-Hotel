import sharp from 'sharp'
import { withIdentity } from './db.mjs'
import { permit, insist, text, uid } from './validation.mjs'
export async function storePhoto(u, p) {
  permit(u, 'owner', 'manager')
  const encoded = text(p.encoded, 20, 2100000),
    bytes = Buffer.from(encoded, 'base64')
  insist(bytes.length <= 1500000, 'Photo must be at most 1.5 MB')
  // Decode and re-encode only raster images. Metadata and the original file are discarded.
  const input = sharp(bytes, { limitInputPixels: 15000000 })
  const metadata = await input.metadata().catch(() => null)
  insist(
    metadata &&
      ['webp', 'jpeg', 'png'].includes(metadata.format) &&
      !(metadata.pages > 1),
    'Use a single JPEG, PNG, or WebP'
  )
  const resized = await input
    .rotate()
    .resize(1600, 1200, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 81 })
    .toBuffer()
  const id = uid()
  return withIdentity(u, async (tx) => {
    await tx.q('insert into media(id,caption,encoded) values($1,$2,$3)', [
      id,
      text(p.caption, 1, 100),
      resized.toString('base64'),
    ])
    await tx.audit('media.upload', id)
    return { url: '/api/media/' + id }
  })
}
