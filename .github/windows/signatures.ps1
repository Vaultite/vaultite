# Windows' signatures in dist-app (release.yml). Signed (WIN_SIGNED=true), the installers and the app's .exe need a valid,
# timestamped one by PUBLISHER, other files a valid one by anyone (an .exe without is an error); unsigned, it lists them.
$ErrorActionPreference = "Stop"
$signed = $env:WIN_SIGNED -eq "true"
$installers = @(Get-ChildItem dist-app -Filter "*-Setup-*.exe")
if ($installers.Count -eq 0) { Write-Output "::error::no installer in dist-app"; exit 1 }
$unpacked = @(Get-ChildItem dist-app -Directory -Filter "win*-unpacked")
$app = @($unpacked | Get-ChildItem -Recurse -File -Include *.exe, *.dll, *.node)
$main = @($unpacked | Get-ChildItem -File -Filter *.exe | ForEach-Object FullName)
if ($app.Count -eq 0) { Write-Output "::error::no unpacked app in dist-app"; exit 1 }

$rows = @(); $bad = @(); $loose = @()
foreach ($f in $installers + $app) {
  $sig = Get-AuthenticodeSignature -LiteralPath $f.FullName
  $by = if ($sig.SignerCertificate) { $sig.SignerCertificate.GetNameInfo("SimpleName", $false) } else { "" }
  $stamped = $null -ne $sig.TimeStamperCertificate
  $ours = $sig.Status -eq "Valid" -and $by -eq $env:PUBLISHER -and $stamped
  $name = [IO.Path]::GetRelativePath((Resolve-Path dist-app).Path, $f.FullName)
  $rows += "| $name | $($sig.Status) | $by | $(if ($stamped) { 'yes' } else { 'no' }) |"
  $mustBeOurs = $installers.FullName -contains $f.FullName -or $main -contains $f.FullName
  if ($signed -and -not ($ours -or (-not $mustBeOurs -and $sig.Status -eq "Valid"))) {
    if ($f.Extension -eq ".exe") { $bad += "$name ($($sig.Status), by '$by', timestamp: $stamped)" } else { $loose += $name }
  }
}

$state = if ($signed) { "signed by $env:PUBLISHER" } else { "not signed (no Azure Artifact Signing set up)" }
$summary = @("### Windows ($env:RUNNER_ARCH): $state", "", "| File | Signature | By | Timestamp |", "| --- | --- | --- | --- |") + $rows
if ($env:GITHUB_STEP_SUMMARY) { $summary | Out-File -Append -Encoding utf8 $env:GITHUB_STEP_SUMMARY }
$counts = ($rows | ForEach-Object { ($_ -split "\|")[2].Trim() } | Group-Object | ForEach-Object { "$($_.Count) $($_.Name)" }) -join ", "
Write-Output "$($rows.Count) files, $state`: $counts"
$rows | ForEach-Object { Write-Output $_ }

if ($loose.Count) { Write-Output "::warning::not signed: $($loose -join ', ')" }
if ($bad.Count) {
  foreach ($b in $bad) { Write-Output "::error::not signed as it should be (the installers and the app's .exe: by $env:PUBLISHER, with a timestamp): $b" }
  exit 1
}
