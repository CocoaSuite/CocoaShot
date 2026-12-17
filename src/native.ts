export interface OpenedFile { name: string; path?: string; data: ArrayBuffer; type?: string }

interface Native {
  platform: string
  openDialog(kind?: string): Promise<OpenedFile | null>
  readPath(p: string): Promise<OpenedFile | null>
  saveDialog(name: string, filters: { name: string; extensions: string[] }[], dir?: string): Promise<string | null>
  pickFolder(dir?: string): Promise<string | null>
  writePath(p: string, data: Uint8Array): Promise<string>
  joinPath(a: string, b: string): Promise<string>
  defaultFolder(): Promise<string>
  showInFolder(p: string): Promise<void>
  recent(): Promise<RecentItem[]>
  addRecent(i: RecentItem): Promise<RecentItem[]>
  exists?(p: string): Promise<boolean>
  pathForFile?(f: File): string | undefined
  saveRecovery(d: Uint8Array, id?: string): Promise<void>
  /** Recovery copies of unsaved images, one per image. Older versions returned a single ArrayBuffer. */
  loadRecovery(): Promise<{ id: string; data: ArrayBuffer }[] | ArrayBuffer | null>
  clearRecovery(id?: string): Promise<void>
  clipboardImage(): Promise<ArrayBuffer | null>
  copyImage(png: Uint8Array): Promise<void>
  modelsSize(): Promise<number>
  modelsFolder(): Promise<void>
  dataFolder(): Promise<void>
  ai(op: string, args?: any, onProgress?: (p: any) => void): Promise<any>
  aiCancel(): Promise<void>
  onOpenFile(cb: (f: OpenedFile) => void): void
  onWantClose(cb: () => void): void
  closeNow(): void
  setTitle(t: string): void
  toggleFullScreen(): Promise<boolean>
  onFullScreen(cb: (on: boolean) => void): void
  setTitleBar(color: string, symbolColor: string, height?: number): void
  appVersion(): Promise<string>
  appStarted?(): void
  updateCheck(): Promise<UpdateInfo>
  updateDownload(onProgress?: (p: { loaded: number; total: number }) => void): Promise<{ name: string; kind?: 'code' | 'installer' }>
  updateInstall(): Promise<'quitting' | 'restarting' | 'opened'>
  openReleases(): Promise<void>
  appIcon?(): Promise<AppIconTheme>
  setAppIcon?(t: AppIconTheme): Promise<AppIconTheme>
  createShortcut?(): Promise<string>
}

export type AppIconTheme = 'amethyst' | 'midnight'

export interface UpdateInfo {
  current: string; latest: string | null; newer: boolean; page: string
  name?: string; notes?: string; date?: string; asset?: { name: string; size: number; kind?: 'code' | 'installer' } | null
}

export interface RecentItem { name: string; path: string; at: number; thumb?: string }

export const native: Native | null = (window as any).cocoaNative || null
export const isDesktop = !!native
export const isMac = (native?.platform || navigator.platform).toLowerCase().includes('mac')

/** Some iOS browsers require the file input to be attached to the document and
 * activated synchronously in the original button gesture. Keep it alive until selection. */
let pendingPicker: (() => void) | null = null
export function pickLocal(accept: string): Promise<OpenedFile | null> {
  pendingPicker?.()
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.tabIndex = -1
    input.setAttribute('aria-hidden', 'true')
    // Do not use display:none or detach the element: both can break WebKit's picker.
    Object.assign(input.style, { position: 'fixed', left: '0', top: '0', width: '1px', height: '1px', opacity: '0', pointerEvents: 'none' })
    let settled = false
    const cleanup = () => {
      if (settled) return false
      settled = true
      input.remove()
      if (pendingPicker === cancel) pendingPicker = null
      return true
    }
    const cancel = () => { if (cleanup()) resolve(null) }
    const fail = (error: unknown) => { if (cleanup()) reject(error) }
    pendingPicker = cancel
    input.addEventListener('cancel', cancel, { once: true })
    input.addEventListener('change', async () => {
      const file = input.files?.[0]
      if (!file) return cancel()
      try {
        let data: ArrayBuffer
        try { data = await file.arrayBuffer() }
        catch {
          data = await new Promise<ArrayBuffer>((res, rej) => {
            const reader = new FileReader()
            reader.onload = () => res(reader.result as ArrayBuffer)
            reader.onerror = () => rej(reader.error || new Error('Could not read the file'))
            reader.onabort = () => rej(new Error('File reading was cancelled'))
            reader.readAsArrayBuffer(file)
          })
        }
        if (cleanup()) resolve({ name: file.name, type: file.type, data })
      } catch (error) { fail(error) }
    }, { once: true })
    document.body.append(input)
    try { input.click() } catch (error) { fail(error) }
  })
}

export function downloadLocal(name: string, data: Uint8Array) {
  const a = document.createElement('a')
  const url = URL.createObjectURL(new Blob([data as any], {type:'application/octet-stream'}))
  a.href = url
  a.download = name
  a.style.display = 'none'
  document.body.append(a)
  try { a.click() }
  finally { a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000) }
}
