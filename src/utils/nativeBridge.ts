import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor, type PluginListenerHandle } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { StatusBar, Style } from '@capacitor/status-bar'

export type SaveOrShareMethod = 'capacitor_share' | 'web_share' | 'download'

export interface SaveOrShareFileOptions {
  filename: string
  data: Blob | Uint8Array | ArrayBuffer | string
  mimeType?: string
  title?: string
  text?: string
  dialogTitle?: string
  preferWebShare?: boolean
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform()
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000
  const chunks: string[] = []
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length))
    chunks.push(String.fromCharCode(...slice))
  }
  return btoa(chunks.join(''))
}

async function toBase64(data: Blob | Uint8Array | ArrayBuffer | string): Promise<string> {
  if (typeof data === 'string') {
    const bytes = new TextEncoder().encode(data)
    return uint8ArrayToBase64(bytes)
  }
  if (data instanceof Blob) {
    const buffer = await data.arrayBuffer()
    return uint8ArrayToBase64(new Uint8Array(buffer))
  }
  if (data instanceof ArrayBuffer) {
    return uint8ArrayToBase64(new Uint8Array(data))
  }
  return uint8ArrayToBase64(data)
}

function toBlob(data: Blob | Uint8Array | ArrayBuffer | string, mimeType: string): Blob {
  if (data instanceof Blob) return data
  if (typeof data === 'string') {
    return new Blob([data], { type: mimeType })
  }
  if (data instanceof ArrayBuffer) {
    return new Blob([data], { type: mimeType })
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  return new Blob([copy], { type: mimeType })
}

/**
 * Unified file export/download helper.
 * - On native Android/iOS (Capacitor): encodes content as Base64, writes to Directory.Cache,
 *   and opens the native Share Sheet so users can save to File Manager or send via WhatsApp.
 * - On Web/Desktop: preserves existing Web Share / <a download> behavior unchanged.
 */
export async function saveOrShareFile(
  options: SaveOrShareFileOptions,
): Promise<SaveOrShareMethod> {
  const {
    filename,
    data,
    mimeType = 'application/octet-stream',
    title,
    text,
    dialogTitle,
    preferWebShare = false,
  } = options

  if (Capacitor.isNativePlatform()) {
    const base64Data = await toBase64(data)
    const written = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Cache,
    })

    try {
      await Share.share({
        title: title ?? filename,
        text,
        url: written.uri,
        dialogTitle: dialogTitle ?? filename,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      if (!/cancel/i.test(msg)) {
        throw err
      }
    }

    return 'capacitor_share'
  }

  const blob = toBlob(data, mimeType)

  if (preferWebShare) {
    try {
      const file = new File([blob], filename, { type: mimeType })
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title: title ?? filename,
          text,
          files: [file],
        })
        return 'web_share'
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error('Pengiriman berkas dibatalkan.')
      }
    }
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
  return 'download'
}

/**
 * Sync Android 16 edge-to-edge status bar icon contrast with active NetSplit theme.
 * - Light mode: Style.Light (dark icons on #F4F5F7)
 * - Dark mode: Style.Dark (light icons on #141619)
 */
export async function syncNativeStatusBar(theme: 'light' | 'dark'): Promise<void> {
  if (!Capacitor.isNativePlatform()) return

  try {
    await StatusBar.setOverlaysWebView({ overlay: true })
  } catch {
    // Edge-to-edge is already enforced on Android 15+/16
  }

  try {
    await StatusBar.setStyle({
      style: theme === 'dark' ? Style.Dark : Style.Light,
    })
  } catch {
    // Ignore unsupported platform errors
  }

  try {
    await StatusBar.setBackgroundColor({
      color: theme === 'dark' ? '#141619' : '#F4F5F7',
    })
  } catch {
    // Ignored on Android 15+/16 edge-to-edge
  }
}

/**
 * Registers Android system back gesture / button listener on native platforms.
 * Returns a cleanup function.
 */
export function registerNativeBackButton(onBack: () => void): () => void {
  if (!Capacitor.isNativePlatform()) {
    return () => {}
  }

  let disposed = false
  let handle: PluginListenerHandle | null = null

  void CapacitorApp.addListener('backButton', () => {
    onBack()
  }).then((listener) => {
    if (disposed) {
      void listener.remove()
    } else {
      handle = listener
    }
  })

  return () => {
    disposed = true
    if (handle) {
      void handle.remove()
      handle = null
    }
  }
}

export function exitNativeApp(): void {
  if (!Capacitor.isNativePlatform()) return
  void CapacitorApp.exitApp()
}

/**
 * Opens external URLs (e.g. https://wa.me/...) outside WebView on native Android.
 */
export function openExternalUrl(url: string): void {
  if (!url) return
  if (Capacitor.isNativePlatform()) {
    window.open(url, '_system', 'noopener,noreferrer')
    return
  }
  window.open(url, '_blank', 'noopener,noreferrer')
}

export function handleExternalLinkClick(
  e: { preventDefault: () => void },
  url: string,
): void {
  if (!Capacitor.isNativePlatform()) return
  e.preventDefault()
  openExternalUrl(url)
}
