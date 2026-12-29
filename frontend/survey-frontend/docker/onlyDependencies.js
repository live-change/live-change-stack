#!/usr/bin/env node

import fs from "fs/promises"

function parseArgs(argv) {
  const include = []
  const exclude = []
  let packageJsonPath = "package.json"

  for(let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if(arg === "--include") {
      const value = argv[++i]
      if(!value) throw new Error("--include requires a regex")
      include.push(value)
      continue
    }
    if(arg === "--exclude") {
      const value = argv[++i]
      if(!value) throw new Error("--exclude requires a regex")
      exclude.push(value)
      continue
    }
    if(arg.startsWith("-")) {
      throw new Error("Unknown argument: " + arg)
    }
    packageJsonPath = arg
  }

  return { include, exclude, packageJsonPath }
}

function matchesAny(name, patterns) {
  return patterns.some(pattern => new RegExp(pattern).test(name))
}

function filterDeps(deps, include, exclude) {
  const filtered = {}
  for(const [name, version] of Object.entries(deps || {})) {
    if(include.length && !matchesAny(name, include)) continue
    if(exclude.length && matchesAny(name, exclude)) continue
    filtered[name] = version
  }
  return filtered
}

const { include, exclude, packageJsonPath } = parseArgs(process.argv.slice(2))
const packageData = JSON.parse(await fs.readFile(packageJsonPath))

console.log(JSON.stringify({
  dependencies: filterDeps(packageData.dependencies, include, exclude),
  devDependencies: filterDeps(packageData.devDependencies, include, exclude)
}, null, 2))
