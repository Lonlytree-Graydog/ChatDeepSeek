import fs from 'node:fs'
import path from 'node:path'

/** Chromium 可重建的缓存、进程锁，以及应用自己的定位文件不参与迁移。 */
export const SKIPPED_DATA_ENTRIES = new Set([
  'Cache',
  'Code Cache',
  'GPUCache',
  'DawnGraphiteCache',
  'DawnWebGPUCache',
  'GrShaderCache',
  'ShaderCache',
  'GPUPersistentCache',
  'DevToolsActivePort',
  'SingletonCookie',
  'SingletonLock',
  'SingletonSocket',
  'LOCK',
  'LOG',
  'lockfile',
  'bootstrap.json',
])

export const isPathInside = (parent, child) => {
  const relative = path.relative(parent, child)
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative))
}

export const hasApplicationData = (directory) =>
  ['IndexedDB', 'Local Storage', 'settings.json'].some((name) =>
    fs.existsSync(path.join(directory, name))
  )

/** 环境变量覆盖只对当前进程有效，不能替换用户已保存的数据位置。 */
export const shouldPersistStartupDataDirectory = (override) =>
  !(typeof override === 'string' && override.trim().length > 0)

export const directorySize = (directory) =>
  fs.readdirSync(directory, { withFileTypes: true }).reduce((total, entry) => {
    const entryPath = path.join(directory, entry.name)
    return total + (entry.isDirectory() ? directorySize(entryPath) : fs.statSync(entryPath).size)
  }, 0)

const usableEntries = (directory) =>
  fs.readdirSync(directory).filter((name) => !SKIPPED_DATA_ENTRIES.has(name))

/**
 * 判断目标目录是应接收迁移的空目录、应直接复用的 ChatDeepSeek 数据目录，
 * 还是不能安全使用的目录。只创建目录，不复制数据。
 */
export const inspectDataDirectoryChange = (current, destination) => {
  const currentPath = path.resolve(current)
  const destinationPath = path.resolve(destination)
  if (currentPath === destinationPath) {
    return {
      ok: true,
      unchanged: true,
      willMigrate: false,
      dataDirectory: currentPath,
    }
  }
  if (isPathInside(currentPath, destinationPath) || isPathInside(destinationPath, currentPath)) {
    return { ok: false, error: 'overlap' }
  }

  fs.mkdirSync(destinationPath, { recursive: true })
  const entries = usableEntries(destinationPath)
  const existingApplicationData = hasApplicationData(destinationPath)
  if (entries.length > 0 && !existingApplicationData) {
    return { ok: false, error: 'not-empty' }
  }
  return {
    ok: true,
    unchanged: false,
    willMigrate: entries.length === 0 && !existingApplicationData,
    dataDirectory: destinationPath,
  }
}

/**
 * 仅迁移用户数据，跳过可重建缓存和进程锁。调用发生在应用启动阶段，
 * 此时源 userData 已不再被 Chromium 占用，可避免复制运行中的 LevelDB。
 */
export const copyApplicationData = (source, destination) => {
  const sourcePath = path.resolve(source)
  const destinationPath = path.resolve(destination)
  if (sourcePath === destinationPath) {
    return
  }
  if (isPathInside(sourcePath, destinationPath) || isPathInside(destinationPath, sourcePath)) {
    throw new Error('The selected data directory overlaps the current data directory.')
  }

  /*
   * 逐文件复制，避免 Node 24 在 Windows 上跨盘执行 fs.cpSync 时直接终止进程。
   * 目标目录已经做过空目录/应用数据目录检查，因此只补写文件，不清理用户内容。
   */
  const copyDirectory = (from, to) => {
    fs.mkdirSync(to, { recursive: true })
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (SKIPPED_DATA_ENTRIES.has(entry.name)) {
        continue
      }
      const sourceEntry = path.join(from, entry.name)
      const destinationEntry = path.join(to, entry.name)
      if (entry.isDirectory()) {
        copyDirectory(sourceEntry, destinationEntry)
      } else if (entry.isFile()) {
        fs.copyFileSync(sourceEntry, destinationEntry)
      }
    }
  }
  copyDirectory(sourcePath, destinationPath)
}
