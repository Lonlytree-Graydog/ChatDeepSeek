import { spawnSync } from 'node:child_process'

const repositoryCheck = spawnSync('git', ['rev-parse', '--is-inside-work-tree'], {
  encoding: 'utf8',
})

if (repositoryCheck.status !== 0 || repositoryCheck.stdout.trim() !== 'true') {
  process.exit(0)
}

const settings = [
  ['core.hooksPath', '.githooks'],
  ['commit.template', '.gitmessage'],
]

for (const [key, value] of settings) {
  const result = spawnSync('git', ['config', '--local', key, value], { stdio: 'inherit' })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

process.stdout.write('Git commit hook and commit template enabled for this repository.\n')
