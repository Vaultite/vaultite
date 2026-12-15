const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")
const { appendBlockmap } = require("app-builder-lib/out/targets/differentialUpdateInfoBuilder")

const GITHUB_REPO = "Vaultite|vaultite"
const NIGHTLY_PREFIX = "Vaultite-Nightly-"

function ghReleasesZsync(name, version) {
  const tagOrLatestRelease = name.startsWith(NIGHTLY_PREFIX) ? "nightly" : "latest"
  if (!name.includes(version)) throw new Error(`${name}: its name doesn't hold its version ${version}`)
  return `gh-releases-zsync|${GITHUB_REPO}|${tagOrLatestRelease}|${name.replace(version, "*")}.zsync`
}

function elf64SectionNamed(fd, wanted) {
  const read = (at, n) => { const b = Buffer.alloc(n); fs.readSync(fd, b, 0, n, at); return b }
  const h = read(0, 64)
  const isLittleEndianElf64 = h.readUInt32BE(0) === 0x7f454c46 && h[4] === 2 && h[5] === 1
  if (!isLittleEndianElf64) throw new Error("the AppImage's runtime isn't a little-endian ELF64")
  const shoff = Number(h.readBigUInt64LE(0x28)), shentsize = h.readUInt16LE(0x3a), shnum = h.readUInt16LE(0x3c)
  const section = (i) => {
    const s = read(shoff + i * shentsize, shentsize)
    return { name: s.readUInt32LE(0), offset: Number(s.readBigUInt64LE(0x18)), size: Number(s.readBigUInt64LE(0x20)) }
  }
  const names = section(h.readUInt16LE(0x3e))
  const strings = read(names.offset, names.size)
  for (let i = 0; i < shnum; i++) {
    const s = section(i)
    if (strings.toString("latin1", s.name, strings.indexOf(0, s.name)) === wanted) return s
  }
  throw new Error(`the AppImage's runtime has no ${wanted} section`)
}

function stripElectronBuilderBlockmap(fd) {
  const size = fs.fstatSync(fd).size, blockmapSizeField = Buffer.alloc(4)
  fs.readSync(fd, blockmapSizeField, 0, 4, size - 4)
  fs.ftruncateSync(fd, size - 4 - blockmapSizeField.readUInt32BE(0))
}

function writeUpdateInformation(fd, info) {
  const s = elf64SectionNamed(fd, ".upd_info")
  const bytes = Buffer.alloc(s.size)
  if (bytes.write(info) >= s.size) throw new Error(`update information longer than .upd_info's ${s.size} bytes: ${info}`)
  fs.writeSync(fd, bytes, 0, s.size, s.offset)
}

exports.appImage = async function appImage(context) {
  const name = path.basename(context.file)
  const fd = fs.openSync(context.file, "r+")
  try {
    stripElectronBuilderBlockmap(fd)
    writeUpdateInformation(fd, ghReleasesZsync(name, context.packager.appInfo.version))
  } finally { fs.closeSync(fd) }
  Object.assign(context.updateInfo, await appendBlockmap(context.file))
  fs.rmSync(`${context.file}.zsync`, { force: true })
  execFileSync("zsyncmake", ["-u", name, "-o", `${name}.zsync`, name], { cwd: path.dirname(context.file), stdio: "inherit" })
}
