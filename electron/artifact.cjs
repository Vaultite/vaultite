// A release's files once built, before the update lists take their checksums: a dmg signed, notarized and stapled
// like its app (it opens with no warning even offline), an AppImage given what AppImage managers update it by.
const { execFileSync } = require("node:child_process")
const { identity, notarize } = require("./sign.cjs")
const { appImage } = require("./appimage.cjs")

exports.default = async function artifactBuildCompleted(context) {
  if (!process.env.VAULTITE_RELEASE) return
  if (context.file.endsWith(".dmg")) {
    execFileSync("codesign", ["--force", "--timestamp", "--sign", identity(), context.file], { stdio: "inherit" })
    notarize(context.file)
  } else if (context.file.endsWith(".AppImage")) await appImage(context)
}
