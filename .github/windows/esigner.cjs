const { spawnSync } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")

function onlyEntryStarting(dir, prefix) {
  const found = fs.readdirSync(dir).filter((f) => f.startsWith(prefix))
  if (found.length !== 1) throw new Error(`esigner.cjs: ${found.length} entries named ${prefix}* in ${dir}`)
  return path.join(dir, found[0])
}

exports.sign = async function signWithCodeSignTool({ path: file }) {
  const dir = process.env.CODESIGNTOOL_DIR
  const e = process.env
  const java = path.join(e.JAVA_HOME, "bin", "java.exe"), jar = onlyEntryStarting(path.join(dir, "jar"), "code_sign_tool-")
  const r = spawnSync(java, ["-jar", jar, "sign", `-username=${e.SSL_COM_USERNAME}`, `-password=${e.SSL_COM_PASSWORD}`,
    `-credential_id=${e.SSL_COM_CREDENTIAL_ID}`, `-totp_secret=${e.SSL_COM_TOTP_SECRET}`, `-input_file_path=${file}`, "-override=true"],
  { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 })
  const said = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim()
  if (r.status !== 0 || !/Code signed successfully/i.test(r.stdout ?? "")) throw new Error(`esigner.cjs: CodeSignTool didn't sign ${file} (exit ${r.status}): ${said || r.error}`)
}
