#!/usr/bin/env bash
# Release's Windows signing setup (release.yml): Azure Artifact Signing or SSL.com eSigner by which secrets are set, neither
# when none is (a warning), a release error when one is half set up or both are. Sets WIN_SIGNED for signatures.ps1.
set -euo pipefail
azure=(AZURE_TENANT_ID AZURE_CLIENT_ID AZURE_CLIENT_SECRET AZURE_SIGN_ENDPOINT AZURE_SIGN_ACCOUNT AZURE_SIGN_PROFILE)
sslcom=(SSL_COM_USERNAME SSL_COM_PASSWORD SSL_COM_CREDENTIAL_ID SSL_COM_TOTP_SECRET)
given() { for v in "$@"; do if [ -n "${!v:-}" ]; then echo "$v"; fi; done; }
missing() { for v in "$@"; do if [ -z "${!v:-}" ]; then echo "$v"; fi; done; }
unsigned() {
  echo "::warning::Windows' installer isn't signed ($1: see the top of release.yml)"
  echo "WIN_SIGNED=false" >> "$GITHUB_ENV"; exit 0
}
fail() { echo "::error::$1 (see the top of release.yml)"; exit 1; }

a=$(given "${azure[@]}"); s=$(given "${sslcom[@]}")
if [ -z "$a$s${WIN_SIGN_PUBLISHER:-}" ]; then unsigned "no signing set up"; fi
if [ -n "$a" ] && [ -n "$s" ]; then fail "both Azure Artifact Signing and SSL.com eSigner are set up: keep one"; fi
if [ -z "$a$s" ]; then fail "WIN_SIGN_PUBLISHER is set, but neither Azure Artifact Signing nor SSL.com eSigner is"; fi
if [ -n "$a" ]; then name="Azure Artifact Signing"; group=("${azure[@]}"); else name="SSL.com eSigner"; group=("${sslcom[@]}"); fi
gap=$(missing "${group[@]}" WIN_SIGN_PUBLISHER | xargs)
if [ -n "$gap" ]; then fail "$name is half set up, missing $gap"; fi

if [ -n "$a" ]; then
  # (each file's own signature, .dll and .node too: Smart App Control checks what the app loads)
  npm pkg set "build.win.azureSignOptions.endpoint=$AZURE_SIGN_ENDPOINT" "build.win.azureSignOptions.codeSigningAccountName=$AZURE_SIGN_ACCOUNT" \
    "build.win.azureSignOptions.certificateProfileName=$AZURE_SIGN_PROFILE" "build.win.azureSignOptions.publisherName=$WIN_SIGN_PUBLISHER"
  npm pkg set --json 'build.win.signExts=[".dll", ".node"]'
else
  # Each eSigner signing is paid for: releases only, and only the .exe files that aren't signed already (the installer,
  # its uninstaller, the app and elevate.exe; ConPTY's OpenConsole.exe is Microsoft's), once each (sha256 alone).
  # esigner.cjs runs CodeSignTool's jar on each, in place, with setup-java's Java (release.yml, on WIN_SIGNER): its own,
  # 11.0.2, trusts none of SSL.com's servers, and its .bat would hand the password to cmd's parser.
  if [ "${STABLE:-}" != true ]; then unsigned "SSL.com eSigner signs releases only, not nightlies"; fi
  url=https://github.com/SSLcom/CodeSignTool/releases/download/v1.3.2/CodeSignTool-v1.3.2-windows.zip
  sum=4afc32e8b7f79bbe1de7e4e7049aaad4e0f754357613b9bbec0e3052f06fd36b
  zip="$RUNNER_TEMP/codesigntool.zip" dir="$RUNNER_TEMP/codesigntool"
  curl -fsSL -o "$zip" "$url"
  echo "$sum  $zip" | sha256sum -c --quiet -
  unzip -q "$zip" -d "$dir" -x '__MACOSX/*' 'jdk-*'
  echo "CODESIGNTOOL_DIR=$dir" >> "$GITHUB_ENV"
  echo "WIN_SIGNER=esigner" >> "$GITHUB_ENV"
  npm pkg set "build.win.signtoolOptions.sign=./.github/windows/esigner.cjs" "build.win.signtoolOptions.publisherName=$WIN_SIGN_PUBLISHER"
  npm pkg set --json 'build.win.signtoolOptions.signingHashAlgorithms=["sha256"]' 'build.win.signExts=["!OpenConsole.exe"]'
fi
echo "WIN_SIGNED=true" >> "$GITHUB_ENV"
echo "Windows' installer and app are signed with $name, as $WIN_SIGN_PUBLISHER"
