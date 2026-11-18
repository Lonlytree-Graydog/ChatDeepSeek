import fs from 'node:fs'
import { app, BrowserWindow, dialog, ipcMain, Menu, session, shell } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startServer } from '../server.js'

const MAIN_DIR = path.dirname(fileURLToPath(import.meta.url))
const APP_ROOT = path.resolve(MAIN_DIR, '..')
const ICON_PATH = path.join(APP_ROOT, 'assets', 'deepseek-icon.png')
const DEFAULT_DESKTOP_PORT = 32178
const STABLE_DATA_DIRECTORY = path.resolve(
  process.env.CHATDEEPSEEK_DATA_ROOT?.trim() || path.join(app.getPath('appData'), 'ChatDeepSeek')
)
const BOOTSTRAP_FILE = path.join(STABLE_DATA_DIRECTORY, 'bootstrap.json')
const LEGACY_DATA_DIRECTORY = path.join(app.getPath('appData'), 'DeepSeek Chat Demo')
const SKIPPED_DATA_ENTRIES = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'GrShaderCache',
  'ShaderCache',
  'DevToolsActivePort',
  'SingletonCookie',
  'SingletonLock',
  'SingletonSocket',
  'LOCK',
  'LOG',
  'bootstrap.json',
])

let backend
let backendOrigin
let mainWindow
let dataDirectoryWarning

const readBootstrap = () => {
  try {
    const value = JSON.parse(fs.readFileSync(BOOTSTRAP_FILE, 'utf8'))
    return value && typeof value === 'object' ? value : null
  } catch {
    return null
  }
}

const writeBootstrap = (dataDirectory, migrateFrom, desktopPort) => {
  fs.mkdirSync(STABLE_DATA_DIRECTORY, { recursive: true })
  fs.writeFileSync(
    BOOTSTRAP_FILE,
    `${JSON.stringify(
      {
        dataDirectory,
        ...(migrateFrom ? { migrateFrom } : {}),
        ...(desktopPort ? { desktopPort } : {}),
      },
      null,
      2
    )}\n`,
    { encoding: 'utf8', mode: 0o600 }
  )
}

const isPathInside = (parent, child) => {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

const hasApplicationData = (directory) =>
  ['IndexedDB', 'Local Storage', 'settings.json'].some((name) =>
    fs.existsSync(path.join(directory, name))
  )

const directorySize = (directory) =>
  fs.readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
    const entryPath = path.join(directory, entry.name)
    return total + (entry.isDirectory() ? directorySize(entryPath) : fs.statSync(entryPath).size)
  }, 0)

const copyApplicationData = (source, destination) => {
  if (source === destination) {
    return
  }
  if (isPathInside(source, destination) || isPathInside(destination, source)) {
    throw new Error('The selected data directory overlaps the current data directory.')
  }
  fs.mkdirSync(destination, { recursive: true })
  fs.cpSync(source, destination, {
    recursive: true,
    force: true,
    errorOnExist: false,
    filter: (entry) => !SKIPPED_DATA_ENTRIES.has(path.basename(entry)),
  })
}

const initializeDataDirectory = () => {
  fs.mkdirSync(STABLE_DATA_DIRECTORY, { recursive: true })
  const bootstrap = readBootstrap()

  if (
    !bootstrap &&
    !hasApplicationData(STABLE_DATA_DIRECTORY) &&
    hasApplicationData(LEGACY_DATA_DIRECTORY)
  ) {
    copyApplicationData(LEGACY_DATA_DIRECTORY, STABLE_DATA_DIRECTORY)
  }

  const requested =
    process.env.CHATDEEPSEEK_DATA_DIR?.trim() || bootstrap?.dataDirectory || STABLE_DATA_DIRECTORY
  const destination = path.resolve(requested)
  const source =
    typeof bootstrap?.migrateFrom === 'string' ? path.resolve(bootstrap.migrateFrom) : null
  fs.mkdirSync(destination, { recursive: true })

  if (source && source !== destination && fs.existsSync(source)) {
    try {
      copyApplicationData(source, destination)
      writeBootstrap(destination)
    } catch (error) {
      dataDirectoryWarning =
        error instanceof Error ? error.message : 'Unable to migrate the local data directory.'
      writeBootstrap(source)
      return source
    }
  }

  return destination
}

const selectDesktopPort = (directory) => {
  const bootstrap = readBootstrap()
  const savedPort = Number(bootstrap?.desktopPort)
  const savedPortName = `http_127.0.0.1_${savedPort}.indexeddb.leveldb`
  if (
    bootstrap?.dataDirectory === directory &&
    Number.isInteger(savedPort) &&
    savedPort >= 1024 &&
    savedPort <= 65535 &&
    fs.existsSync(path.join(directory, 'IndexedDB', savedPortName))
  ) {
    return savedPort
  }

  const indexedDbDirectory = path.join(directory, 'IndexedDB')
  if (!fs.existsSync(indexedDbDirectory)) {
    writeBootstrap(directory, undefined, DEFAULT_DESKTOP_PORT)
    return DEFAULT_DESKTOP_PORT
  }
  const candidates = fs
    .readdirSync(indexedDbDirectory, { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() &&
        /^http_127\.0\.0\.1_\d+\.indexeddb\.leveldb$/.test(entry.name)
    )
    .map((entry) => {
      const port = Number(entry.name.match(/_(\d+)\.indexeddb/)?.[1])
      return {
        name: entry.name,
        port,
        size: directorySize(path.join(indexedDbDirectory, entry.name)),
        modifiedAt: fs.statSync(path.join(indexedDbDirectory, entry.name)).mtimeMs,
      }
    })
    .filter((entry) => Number.isInteger(entry.port))
    .sort((a, b) => b.size - a.size || b.modifiedAt - a.modifiedAt)
  const latest = candidates[0]
  const desktopPort = latest?.port ?? DEFAULT_DESKTOP_PORT
  writeBootstrap(directory, undefined, desktopPort)
  return desktopPort
}

const dataDirectory = initializeDataDirectory()
const desktopPort = selectDesktopPort(dataDirectory)
app.setName('ChatDeepSeek')
app.setPath('userData', dataDirectory)

const openExternal = (url) => {
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      void shell.openExternal(url)
    }
  } catch {
    // Ignore malformed links.
  }
}

const isLocalUrl = (url) => {
  try {
    return new URL(url).origin === backendOrigin
  } catch {
    return false
  }
}

const configurePermissions = () => {
  const isLocalAudioRequest = (requestingUrl, mediaTypes = []) =>
    isLocalUrl(requestingUrl) &&
    mediaTypes.length === 1 &&
    mediaTypes[0] === 'audio'
  const isLocalFullscreenRequest = (permission, requestingUrl) =>
    (permission === 'fullscreen' || permission === 'automatic-fullscreen') &&
    isLocalUrl(requestingUrl)

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, requestingOrigin, details) =>
      ((permission === 'fullscreen' || permission === 'automatic-fullscreen') &&
        requestingOrigin === backendOrigin) ||
      (permission === 'media' &&
        requestingOrigin === backendOrigin &&
        Array.isArray(details.mediaTypes) &&
        details.mediaTypes.length === 1 &&
        details.mediaTypes[0] === 'audio')
  )
  session.defaultSession.setPermissionRequestHandler(
    (_webContents, permission, callback, details) => {
      callback(
        isLocalFullscreenRequest(permission, details.requestingUrl) ||
          (permission === 'media' &&
            isLocalAudioRequest(details.requestingUrl, details.mediaTypes ?? []))
      )
    }
  )
}

const createWindow = async () => {
  mainWindow = new BrowserWindow({
    title: 'ChatDeepSeek',
    width: 1280,
    height: 860,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#151517',
    autoHideMenuBar: true,
    icon: ICON_PATH,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(MAIN_DIR, 'preload.cjs'),
    },
  })

  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => {
    mainWindow = undefined
  })
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isLocalUrl(url)) {
      openExternal(url)
    }
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (!isLocalUrl(url)) {
      event.preventDefault()
      openExternal(url)
    }
  })

  await mainWindow.loadURL(backendOrigin)
}

const bootstrap = async () => {
  ipcMain.handle('desktop:get-app-info', () => ({
    name: app.getName(),
    version: app.getVersion(),
    dataDirectory: app.getPath('userData'),
    defaultDataDirectory: STABLE_DATA_DIRECTORY,
    platform: process.platform,
    arch: process.arch,
    electronVersion: process.versions.electron,
    chromeVersion: process.versions.chrome,
  }))
  ipcMain.handle('desktop:choose-data-directory', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select ChatDeepSeek data directory',
      properties: ['openDirectory', 'createDirectory'],
    })
    if (result.canceled || !result.filePaths[0]) {
      return { canceled: true }
    }
    return { canceled: false, path: path.resolve(result.filePaths[0]) }
  })
  ipcMain.handle('desktop:apply-data-directory', (_event, requestedDirectory) => {
    const destination =
      typeof requestedDirectory === 'string'
        ? path.resolve(requestedDirectory)
        : STABLE_DATA_DIRECTORY
    const current = path.resolve(app.getPath('userData'))
    if (current === destination) {
      return { ok: true, dataDirectory: current, willMigrate: false, unchanged: true }
    }
    if (
      destination !== STABLE_DATA_DIRECTORY &&
      (isPathInside(current, destination) || isPathInside(destination, current))
    ) {
      return { ok: false, error: 'overlap' }
    }

    fs.mkdirSync(destination, { recursive: true })
    const entries = fs.readdirSync(destination).filter((name) => !SKIPPED_DATA_ENTRIES.has(name))
    if (entries.length > 0 && !hasApplicationData(destination)) {
      return { ok: false, error: 'not-empty' }
    }

    writeBootstrap(
      destination,
      entries.length === 0 && !hasApplicationData(destination) ? current : undefined
    )
    return {
      ok: true,
      dataDirectory: destination,
      willMigrate: entries.length === 0 && !hasApplicationData(destination),
    }
  })

  backend = await startServer({
    host: '127.0.0.1',
    port: desktopPort,
    dataDir: app.getPath('userData'),
    distDir: path.join(APP_ROOT, 'dist'),
  })
  backendOrigin = `http://${backend.host}:${backend.port}`
  configurePermissions()
  Menu.setApplicationMenu(null)
  await createWindow()
  if (dataDirectoryWarning) {
    void dialog.showMessageBox(mainWindow, {
      type: 'warning',
      title: 'ChatDeepSeek',
      message: 'The configured data directory could not be used.',
      detail: `${dataDirectoryWarning}\n\nChatDeepSeek continued with the previous data location.`,
    })
  }
}

const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) {
      return
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore()
    }
    mainWindow.focus()
  })

  app.whenReady().then(bootstrap).catch((error) => {
    dialog.showErrorBox(
      'ChatDeepSeek',
      `Unable to start the local backend.\n\n${error instanceof Error ? error.message : String(error)}`
    )
    app.quit()
  })
}

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && backendOrigin) {
    void createWindow()
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('before-quit', () => {
  backend?.server.close()
})
