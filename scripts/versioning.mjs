#!/usr/bin/env node

import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url))
const repositoryRoot = path.resolve(scriptDirectory, '..')
const semverPattern =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/
const releaseHeadingPattern =
  /^##\s+(?:\[(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]|(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?))\s+-\s+(\d{4}-\d{2}-\d{2})\s*$/gm
const unreleasedHeadingPattern = /^##\s+(?:\[Unreleased\]|Unreleased)\s*$/gm
const artifactVersionPattern =
  /ChatDeepSeek(?:-Setup)?-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)-x64\.exe/g
const writeStdout = (message) => process.stdout.write(`${message}\n`)
const writeStderr = (message) => process.stderr.write(`${message}\n`)

export const parseSemver = (value) => {
  if (typeof value !== 'string') {
    return null
  }
  const match = semverPattern.exec(value)
  if (!match) {
    return null
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? '',
  }
}

const comparePrerelease = (left, right) => {
  if (left === right) {
    return 0
  }
  if (!left) {
    return 1
  }
  if (!right) {
    return -1
  }

  const leftParts = left.split('.')
  const rightParts = right.split('.')
  const count = Math.max(leftParts.length, rightParts.length)

  for (let index = 0; index < count; index += 1) {
    const leftPart = leftParts[index]
    const rightPart = rightParts[index]
    if (leftPart === undefined) {
      return -1
    }
    if (rightPart === undefined) {
      return 1
    }
    if (leftPart === rightPart) {
      continue
    }

    const leftNumeric = /^\d+$/.test(leftPart)
    const rightNumeric = /^\d+$/.test(rightPart)
    if (leftNumeric && rightNumeric) {
      return Number(leftPart) - Number(rightPart)
    }
    if (leftNumeric) {
      return -1
    }
    if (rightNumeric) {
      return 1
    }
    return leftPart.localeCompare(rightPart)
  }

  return 0
}

export const compareSemver = (left, right) => {
  const leftVersion = parseSemver(left)
  const rightVersion = parseSemver(right)
  if (!leftVersion || !rightVersion) {
    throw new Error(`Cannot compare invalid semantic versions: ${left}, ${right}`)
  }

  for (const field of ['major', 'minor', 'patch']) {
    if (leftVersion[field] !== rightVersion[field]) {
      return leftVersion[field] - rightVersion[field]
    }
  }

  return comparePrerelease(leftVersion.prerelease, rightVersion.prerelease)
}

const isValidDate = (value) => {
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
}

export const validateVersionState = ({ packageText, changelog, tag = '', readmes = {} }) => {
  const errors = []
  let packageVersion = ''

  try {
    const packageJson = JSON.parse(packageText)
    packageVersion = typeof packageJson.version === 'string' ? packageJson.version : ''
  } catch (error) {
    errors.push(`package.json is not valid JSON: ${error.message}`)
  }

  if (!parseSemver(packageVersion)) {
    errors.push(
      `package.json version must be valid SemVer, received "${packageVersion || 'missing'}".`
    )
  }

  const unreleasedHeadings = [...changelog.matchAll(unreleasedHeadingPattern)]
  if (unreleasedHeadings.length !== 1) {
    errors.push('CHANGELOG.md must contain exactly one "## Unreleased" section.')
  }

  const releases = [...changelog.matchAll(releaseHeadingPattern)].map((match) => ({
    version: match[1] ?? match[2],
    date: match[3],
    index: match.index ?? 0,
  }))

  if (releases.length === 0) {
    errors.push('CHANGELOG.md must contain at least one dated release section.')
  }

  const seenVersions = new Set()
  for (const [index, release] of releases.entries()) {
    if (!isValidDate(release.date)) {
      errors.push(`CHANGELOG.md has an invalid release date: ${release.version} ${release.date}.`)
    }
    if (seenVersions.has(release.version)) {
      errors.push(`CHANGELOG.md contains duplicate version ${release.version}.`)
    }
    seenVersions.add(release.version)

    const previous = releases[index - 1]
    if (previous && compareSemver(previous.version, release.version) <= 0) {
      errors.push(
        `CHANGELOG.md releases must be newest first: ${previous.version} must be newer than ${release.version}.`
      )
    }
  }

  if (releases[0] && packageVersion && releases[0].version !== packageVersion) {
    errors.push(
      `package.json version ${packageVersion} does not match the latest changelog release ${releases[0].version}.`
    )
  }

  const unreleasedHeading = unreleasedHeadings[0]
  if (unreleasedHeading && releases[0] && unreleasedHeading.index > releases[0].index) {
    errors.push('The "## Unreleased" section must appear before all dated releases.')
  }

  const knownHeadings = new Set([
    'Unreleased',
    '[Unreleased]',
    ...releases.flatMap((release) => [release.version, `[${release.version}]`]),
  ])
  for (const match of changelog.matchAll(/^##\s+(.+?)\s*$/gm)) {
    const heading = match[1]
    const versionHeading = heading.match(
      /^((?:\[)?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\])?)(?:\s+-\s+\d{4}-\d{2}-\d{2})?$/
    )
    if (!knownHeadings.has(heading) && !versionHeading) {
      errors.push(`CHANGELOG.md has an unsupported level-two heading: "${heading}".`)
    }
  }

  if (tag && tag !== `v${packageVersion}`) {
    errors.push(`Release tag ${tag} must match package version v${packageVersion}.`)
  }

  for (const [name, text] of Object.entries(readmes)) {
    for (const match of text.matchAll(artifactVersionPattern)) {
      if (match[1] !== packageVersion) {
        errors.push(
          `${name} references desktop artifact version ${match[1]}, expected ${packageVersion}.`
        )
      }
    }
  }

  return { errors, packageVersion, releases, unreleasedHeading }
}

export const resolveNextVersion = (currentVersion, requestedVersion) => {
  if (!parseSemver(currentVersion)) {
    throw new Error(`Current version is not valid SemVer: ${currentVersion}`)
  }

  const current = parseSemver(currentVersion)
  let nextVersion = requestedVersion
  if (requestedVersion === 'major') {
    nextVersion = `${current.major + 1}.0.0`
  } else if (requestedVersion === 'minor') {
    nextVersion = `${current.major}.${current.minor + 1}.0`
  } else if (requestedVersion === 'patch') {
    nextVersion = `${current.major}.${current.minor}.${current.patch + 1}`
  }

  if (!parseSemver(nextVersion)) {
    throw new Error('Version must be one of major, minor, patch, or a valid SemVer such as 0.9.0.')
  }
  if (compareSemver(nextVersion, currentVersion) <= 0) {
    throw new Error(`Next version ${nextVersion} must be newer than ${currentVersion}.`)
  }

  return nextVersion
}

const readProject = async () => {
  const readText = (name) => readFile(path.join(repositoryRoot, name), 'utf8')
  const [packageText, changelog, readme, readmeZh] = await Promise.all([
    readText('package.json'),
    readText('CHANGELOG.md'),
    readText('README.md'),
    readText('README.zh-CN.md'),
  ])
  return {
    packageText,
    changelog,
    readmes: { 'README.md': readme, 'README.zh-CN.md': readmeZh },
  }
}

const assertValid = (state) => {
  if (state.errors.length > 0) {
    throw new Error(state.errors.map((error) => `- ${error}`).join('\n'))
  }
}

const check = async (tag) => {
  const state = await readProject()
  const result = validateVersionState({ ...state, tag })
  assertValid(result)
  writeStdout(
    `Version check passed: ${result.packageVersion}; changelog and desktop artifact names are consistent.`
  )
}

const findUnreleasedBody = (changelog) => {
  const heading = /^##\s+(?:\[Unreleased\]|Unreleased)\s*$/m.exec(changelog)
  if (!heading) {
    throw new Error('Missing "## Unreleased" section.')
  }

  const bodyStart = heading.index + heading[0].length
  const nextHeadingPattern = /^##\s+/gm
  nextHeadingPattern.lastIndex = bodyStart
  const nextHeading = nextHeadingPattern.exec(changelog)
  const bodyEnd = nextHeading?.index ?? changelog.length
  return {
    start: heading.index,
    end: bodyEnd,
    body: changelog.slice(bodyStart, bodyEnd).trim(),
  }
}

export const archiveUnreleased = (changelog, version, date) => {
  const unreleased = findUnreleasedBody(changelog)
  const replacement = `## Unreleased\n\n- No unreleased changes.\n\n## ${version} - ${date}\n\n${unreleased.body}\n\n`
  return changelog.slice(0, unreleased.start) + replacement + changelog.slice(unreleased.end)
}

const bump = async (requestedVersion) => {
  if (!requestedVersion) {
    throw new Error('Usage: pnpm version:bump <major|minor|patch|X.Y.Z>')
  }

  const project = await readProject()
  const currentState = validateVersionState(project)
  assertValid(currentState)

  const nextVersion = resolveNextVersion(currentState.packageVersion, requestedVersion)
  const unreleased = findUnreleasedBody(project.changelog)
  const hasEntries = unreleased.body
    .split(/\r?\n/)
    .some((line) => /^[-*]\s+\S/.test(line) && !/^[-*]\s+No unreleased changes\.?$/i.test(line))

  if (!hasEntries) {
    throw new Error(
      'Add at least one user-visible entry under "## Unreleased" before cutting a release.'
    )
  }

  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  const changelog = archiveUnreleased(project.changelog, nextVersion, date)

  const packageText = project.packageText.replace(
    /("version"\s*:\s*")[^"]+(")/,
    `$1${nextVersion}$2`
  )
  const readmes = Object.fromEntries(
    Object.entries(project.readmes).map(([name, text]) => [
      name,
      text
        .replaceAll(
          `ChatDeepSeek-${currentState.packageVersion}-x64.exe`,
          `ChatDeepSeek-${nextVersion}-x64.exe`
        )
        .replaceAll(
          `ChatDeepSeek-Setup-${currentState.packageVersion}-x64.exe`,
          `ChatDeepSeek-Setup-${nextVersion}-x64.exe`
        ),
    ])
  )

  const nextState = validateVersionState({ packageText, changelog, readmes })
  assertValid(nextState)

  await Promise.all([
    writeFile(path.join(repositoryRoot, 'package.json'), packageText),
    writeFile(path.join(repositoryRoot, 'CHANGELOG.md'), changelog),
    writeFile(path.join(repositoryRoot, 'README.md'), readmes['README.md']),
    writeFile(path.join(repositoryRoot, 'README.zh-CN.md'), readmes['README.zh-CN.md']),
  ])

  writeStdout(`Version bumped from ${currentState.packageVersion} to ${nextVersion}.`)
  writeStdout('Next: run pnpm verify && pnpm build, review the diff, then tag the release commit.')
}

const [command = 'check', ...args] = process.argv.slice(2)

try {
  if (command === 'check') {
    const tagIndex = args.indexOf('--tag')
    await check(tagIndex >= 0 ? (args[tagIndex + 1] ?? '') : '')
  } else if (command === 'bump') {
    await bump(args[0])
  } else {
    writeStderr('Usage: node scripts/versioning.mjs <check|bump> [version] [--tag vX.Y.Z]')
    process.exit(1)
  }
} catch (error) {
  writeStderr(`Version check failed:\n${error.message}`)
  process.exit(1)
}
