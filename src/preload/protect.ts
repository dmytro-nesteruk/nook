/// <reference lib="dom" />
// Tracking protection inside pages (privacy.ts registers it for every frame). What applies to this
// frame is decided by the main process (main/protection.ts, frameProtection): it knows the tab's page,
// the settings and the site exceptions. Sites get nothing from here but less to track them by.
import { contextBridge, ipcRenderer } from 'electron'

import type { FrameProtection } from '../shared/types'

/** FRAME_PROTECTION in shared/types.ts. Only types come from there: a sandboxed preload is one file, it can't load a shared chunk. */
const FRAME_PROTECTION = 'nook:frame-protection'

const p = ipcRenderer.sendSync(FRAME_PROTECTION) as FrameProtection | null

// Another site's frame (an ad, a counter, a like button): its scripts can't keep cookies either. The
// network side (Cookie, Set-Cookie) is in main/protection.ts.
if (p?.blockCookies) {
  contextBridge.executeInMainWorld({
    func: () => {
      const cookie = Object.getOwnPropertyDescriptor(Document.prototype, 'cookie')
      Object.defineProperty(Document.prototype, 'cookie', {
        get: function cookie() {
          return ''
        },
        set: function cookie() {},
        configurable: true,
        enumerable: cookie?.enumerable ?? true,
      })
      // The Cookie Store API: empty, and writes go nowhere.
      const store = typeof CookieStore === 'undefined' ? null : CookieStore.prototype
      if (store) {
        const none = (value: unknown) =>
          function () {
            return Promise.resolve(value)
          }
        Object.defineProperty(store, 'get', { value: none(null), writable: true, configurable: true })
        Object.defineProperty(store, 'getAll', { value: none([]), writable: true, configurable: true })
        Object.defineProperty(store, 'set', { value: none(undefined), writable: true, configurable: true })
        Object.defineProperty(store, 'delete', { value: none(undefined), writable: true, configurable: true })
      }
    },
  })
}

// Fingerprinting protection and the detailed client hints. One function in the page's world: it gets
// only its arguments, so everything it needs is inside it.
if (p && (p.noiseSeed !== null || p.hideHints)) {
  contextBridge.executeInMainWorld({
    func: (seed: number | null, hideHints: boolean) => {
      // Replaced functions read as the browser's own: toString() gives "[native code]", as a site
      // checking for tampering expects.
      const disguised = new WeakMap<object, string>()
      const nativeToString = Function.prototype.toString
      const toString = function toString(this: unknown) {
        const name = typeof this === 'function' ? disguised.get(this) : undefined
        return name !== undefined ? `function ${name}() { [native code] }` : nativeToString.call(this)
      }
      disguised.set(toString, 'toString')
      Object.defineProperty(Function.prototype, 'toString', { value: toString, writable: true, configurable: true })

      /** Replaces proto[name] (a method) with make(original). */
      // A browser function of any shape: the replacements pass their arguments through as they came.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      type Fn = (...args: any[]) => any
      const method = <T extends object>(proto: T | undefined, name: string, make: (orig: Fn) => Fn) => {
        const d = proto && Object.getOwnPropertyDescriptor(proto, name)
        if (!d || typeof d.value !== 'function') return
        const fn = make(d.value)
        disguised.set(fn, name)
        Object.defineProperty(proto, name, { ...d, value: fn })
      }
      /** Replaces proto's getter `name` with one returning value(original getter's result). */
      const getter = <T extends object>(proto: T | undefined, name: string, value: (orig: unknown) => unknown) => {
        const d = proto && Object.getOwnPropertyDescriptor(proto, name)
        if (!d?.get) return
        const orig = d.get
        const get = {
          get [name](): unknown {
            return value(orig.call(this))
          },
        }
        const fn = Object.getOwnPropertyDescriptor(get, name)!.get!
        disguised.set(fn, `get ${name}`)
        Object.defineProperty(proto, name, { ...d, get: fn })
      }

      // Not in TypeScript's DOM types yet.
      const UAData = (globalThis as { NavigatorUAData?: { prototype: object } }).NavigatorUAData
      if (hideHints && UAData) {
        // Only what every site gets anyway (brands, mobile, platform); the detailed ones come back empty.
        method(UAData.prototype, 'getHighEntropyValues', (orig) => {
          return function getHighEntropyValues(this: unknown, hints: string[]) {
            return orig.call(this, []).then((low: Record<string, unknown>) => {
              const out: Record<string, unknown> = { ...low }
              for (const h of Array.isArray(hints) ? hints : []) {
                if (h in out) continue
                out[h] = h === 'fullVersionList' ? [] : h === 'formFactors' ? [] : h === 'wow64' ? false : ''
              }
              return out
            })
          }
        })
      }

      if (seed === null) return

      // The noise: a fixed pseudo-random number per (seed, index), so reading the same thing twice gives
      // the same result, as a real device would.
      const rand = (i: number): number => {
        let h = Math.imul(i ^ seed, 0x9e3779b1)
        h ^= h >>> 15
        h = Math.imul(h, 0x85ebca6b)
        h ^= h >>> 13
        return h >>> 0
      }
      /** Flips the lowest bit of a colour channel in about one pixel of 24 (fully transparent ones stay). */
      const noisePixels = (data: Uint8ClampedArray | Uint8Array): void => {
        for (let p = 0; p < data.length; p += 4) {
          const r = rand(p >> 2)
          if (r % 24 !== 0 || data[p + 3] === 0) continue
          data[p + ((r >>> 8) % 3)] ^= 1
        }
      }
      // Fingerprinting canvases are small; large ones (games, editors) are read as they are, and fast.
      const SMALL = 512 * 512

      // ----- Canvas: what is read out gets the noise; the canvas itself stays as drawn. -----
      method(CanvasRenderingContext2D.prototype, 'getImageData', (orig) => {
        return function getImageData(this: CanvasRenderingContext2D, ...args: unknown[]) {
          const img: ImageData = orig.apply(this, args)
          if (img.width * img.height <= SMALL) noisePixels(img.data)
          return img
        }
      })
      /** A copy of a small canvas with the noise, to export instead of it. */
      const noisyCopy = (canvas: HTMLCanvasElement): HTMLCanvasElement | null => {
        const { width, height } = canvas
        if (!width || !height || width * height > SMALL) return null
        const copy = document.createElement('canvas')
        copy.width = width
        copy.height = height
        const ctx = copy.getContext('2d')
        if (!ctx) return null
        ctx.drawImage(canvas, 0, 0)
        const img = ctx.getImageData(0, 0, width, height) // the noise is added here (getImageData above)
        ctx.putImageData(img, 0, 0)
        return copy
      }
      method(HTMLCanvasElement.prototype, 'toDataURL', (orig) => {
        return function toDataURL(this: HTMLCanvasElement, ...args: unknown[]) {
          return orig.apply(noisyCopy(this) ?? this, args)
        }
      })
      method(HTMLCanvasElement.prototype, 'toBlob', (orig) => {
        return function toBlob(this: HTMLCanvasElement, ...args: unknown[]) {
          return orig.apply(noisyCopy(this) ?? this, args)
        }
      })

      // ----- WebGL: the graphics card's name is generic, read pixels get the noise. -----
      const UNMASKED_VENDOR = 0x9245
      const UNMASKED_RENDERER = 0x9246
      for (const gl of [
        typeof WebGLRenderingContext === 'undefined' ? undefined : WebGLRenderingContext.prototype,
        typeof WebGL2RenderingContext === 'undefined' ? undefined : WebGL2RenderingContext.prototype,
      ]) {
        method(gl, 'getParameter', (orig) => {
          return function getParameter(this: WebGLRenderingContext, name: number) {
            // What the plain VENDOR and RENDERER say ("WebKit", "WebKit WebGL"): the same everywhere.
            if (name === UNMASKED_VENDOR) return orig.call(this, this.VENDOR)
            if (name === UNMASKED_RENDERER) return orig.call(this, this.RENDERER)
            return orig.call(this, name)
          }
        })
        method(gl, 'readPixels', (orig) => {
          return function readPixels(this: WebGLRenderingContext, ...args: unknown[]) {
            const r = orig.apply(this, args)
            const out = args[6]
            if (out instanceof Uint8Array && out.length <= SMALL * 4) noisePixels(out)
            return r
          }
        })
      }

      // ----- Audio: a far from audible noise (1e-7) on the samples and spectra scripts read. -----
      const noised = new WeakSet<object>()
      const noiseFloats = (data: Float32Array, scale: number): void => {
        for (let i = 0; i < data.length; i++) data[i] += ((rand(i) & 0xffff) / 0xffff - 0.5) * scale
      }
      method(AudioBuffer.prototype, 'getChannelData', (orig) => {
        return function getChannelData(this: AudioBuffer, channel: number) {
          const data: Float32Array = orig.call(this, channel)
          // Once per channel: the data is the buffer's own, the noise must not pile up.
          if (!noised.has(data)) {
            noised.add(data)
            noiseFloats(data, 2e-7)
          }
          return data
        }
      })
      method(AudioBuffer.prototype, 'copyFromChannel', (orig) => {
        return function copyFromChannel(this: AudioBuffer, dest: Float32Array, ...rest: unknown[]) {
          orig.call(this, dest, ...rest)
          noiseFloats(dest, 2e-7)
        }
      })
      method(AnalyserNode.prototype, 'getFloatFrequencyData', (orig) => {
        return function getFloatFrequencyData(this: AnalyserNode, dest: Float32Array) {
          orig.call(this, dest)
          noiseFloats(dest, 1e-4)
        }
      })

      // ----- Hardware: the common values instead of this machine's. -----
      getter(Navigator.prototype, 'hardwareConcurrency', () => 8)
      if ('deviceMemory' in Navigator.prototype) getter(Navigator.prototype, 'deviceMemory', () => 8)
    },
    args: [p.noiseSeed, p.hideHints],
  })
}
