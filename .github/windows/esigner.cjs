// electron-builder's sign hook for SSL.com eSigner (release.yml sets it): CodeSignTool, unpacked in CODESIGNTOOL_DIR, signs
// each file in place and SSL.com timestamps it. Its own Java runs it: its .bat would hand the password to cmd's parser.
const { execFileSync } = require("node:child_process")
const fs = require("node:fs")
const path = require("node:path")

/** The one entry in `dir` whose name starts with `prefix`. */
function only(dir, prefix) {
  const found = fs.readdirSync(dir).filter((f) => f.startsWith(prefix))
  if (found.length !== 1) throw new Error(`esigner.cjs: ${found.length} entries named ${prefix}* in ${dir}`)
  return path.join(dir, found[0])
}

exports.sign = async function sign({ path: file }) {
  const dir = process.env.CODESIGNTOOL_DIR
  const e = process.env
  const java = path.join(only(dir, "jdk-"), "bin", "java.exe"), jar = only(path.join(dir, "jar"), "code_sign_tool-")
  const out = execFileSync(java, ["-jar", jar, "sign", `-username=${e.SSL_COM_USERNAME}`, `-password=${e.SSL_COM_PASSWORD}`,
    `-credential_id=${e.SSL_COM_CREDENTIAL_ID}`, `-totp_secret=${e.SSL_COM_TOTP_SECRET}`, `-input_file_path=${file}`, "-override=true"],
  { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 300_000 })
  // (CodeSignTool can print its error and still exit 0)
  if (!/Code signed successfully/i.test(out)) throw new Error(`esigner.cjs: CodeSignTool didn't sign ${file}: ${out.trim()}`)
}
