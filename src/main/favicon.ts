// Favicon loading. The main process downloads the icon through the tab's session and hands
// the UI a small data: URL, so the UI itself fetches nothing from the network.
import { nativeImage } from 'electron'
import type { Session } from 'electron'

const MAX_FAVICON_BYTES = 256 * 1024
const MAX_SVG_BYTES = 16 * 1024
const TARGET = 32

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47])
const isPng = (buf: Buffer): boolean => buf.subarray(0, 4).equals(PNG_MAGIC)
/** ICO: reserved = 0, type = 1 (icon). */
const isIco = (buf: Buffer): boolean => buf.length >= 6 && buf.readUInt16LE(0) === 0 && buf.readUInt16LE(2) === 1

/** PNG/JPEG → data: URL with a 32×32 PNG (via nativeImage). */
function toPngDataUrl(buf: Buffer): string | null {
  const img = nativeImage.createFromBuffer(buf)
  if (img.isEmpty()) return null
  return img.resize({ width: TARGET, height: TARGET, quality: 'best' }).toDataURL()
}

/**
 * ICO is a container with several images of different sizes (PNG or BMP).
 * nativeImage can't read it, so we parse it ourselves:
 *   header (6 B) → 16-byte entries (width, height, …, size, offset) → data.
 * We take the image closest to 32×32. PNG is decoded via nativeImage, while BMP is wrapped
 * into a single-image ICO: the UI (Chromium) displays ICO on its own.
 */
function fromIco(buf: Buffer): string | null {
  const count = buf.readUInt16LE(4)
  type Entry = { size: number; offset: number; length: number }
  const entries: Entry[] = []
  for (let i = 0; i < count; i++) {
    const at = 6 + i * 16
    if (at + 16 > buf.length) break
    const size = buf[at] || 256 // 0 means 256
    const length = buf.readUInt32LE(at + 8)
    const offset = buf.readUInt32LE(at + 12)
    if (length > 0 && offset + length <= buf.length) entries.push({ size, offset, length })
  }
  if (!entries.length) return null
  // The smallest of those not smaller than 32; if there are none, the largest.
  const big = entries.filter((e) => e.size >= TARGET).sort((a, b) => a.size - b.size)
  const best = big[0] ?? entries.sort((a, b) => b.size - a.size)[0]
  const data = buf.subarray(best.offset, best.offset + best.length)

  if (isPng(data)) return toPngDataUrl(data)

  // BMP: build a single-image ICO (copy its 16-byte entry, change the offset).
  const index = entries.indexOf(best)
  const header = Buffer.alloc(6 + 16)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(1, 4)
  buf.copy(header, 6, 6 + index * 16, 6 + index * 16 + 16)
  header.writeUInt32LE(header.length, 6 + 12)
  return `data:image/x-icon;base64,${Buffer.concat([header, data]).toString('base64')}`
}

function decode(buf: Buffer, type: string): string | null {
  if (!buf.length || buf.length > MAX_FAVICON_BYTES) return null
  if (type === 'image/svg+xml' || buf.subarray(0, 5).toString() === '<svg ') {
    return buf.length <= MAX_SVG_BYTES ? `data:image/svg+xml;base64,${buf.toString('base64')}` : null
  }
  if (isIco(buf)) return fromIco(buf)
  return toPngDataUrl(buf)
}

/** Downloads the favicon through the tab's session and returns a small data: URL. */
export async function fetchFavicon(ses: Session, url: string | undefined): Promise<string | null> {
  if (!url) return null
  try {
    if (url.startsWith('data:image/')) {
      const comma = url.indexOf(',')
      const meta = url.slice(5, comma)
      const type = meta.split(';')[0]
      const body = url.slice(comma + 1)
      return decode(
        Buffer.from(
          meta.endsWith(';base64') ? body : decodeURIComponent(body),
          meta.endsWith(';base64') ? 'base64' : 'utf8',
        ),
        type,
      )
    }
    if (!/^https?:/i.test(url)) return null
    const res = await ses.fetch(url)
    if (!res.ok) return null
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim()
    return decode(Buffer.from(await res.arrayBuffer()), type)
  } catch {
    return null
  }
}
