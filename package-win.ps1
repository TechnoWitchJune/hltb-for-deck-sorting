<#
.SYNOPSIS
    Builds HLTB for Deck into a Decky-installable zip on Windows.

.DESCRIPTION
    Produces the same layout the CI release workflow does:

        hltb-for-deck/
            plugin.json
            package.json
            dist/index.js

    The frontend is rebuilt first unless -SkipBuild is passed. That default is
    deliberate: dist/ is gitignored, so a fresh clone has none, and a stale one
    silently packages an older plugin than the source you are looking at --
    which looks exactly like the new features never having been written.

.PARAMETER OutputDirectory
    Where to write the zip. Defaults to .\build inside the repo.

.PARAMETER Version
    Version for the zip filename. Defaults to the version in package.json.

.PARAMETER SkipBuild
    Package the existing dist/ without rebuilding. Only useful when you have
    just built by hand and know it is current.

.EXAMPLE
    .\package-win.ps1

.EXAMPLE
    .\package-win.ps1 -OutputDirectory D:\decky -Version 1.5.0
#>
param(
    [string]$OutputDirectory = "",
    [string]$Version = "",
    [switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Root

# The folder name Decky installs under. Matches the CI artifact and upstream, so
# this fork replaces an existing install instead of sitting beside it as a
# duplicate that would fight over the same plugin name.
$PluginFolder = "hltb-for-deck-sorting"

foreach ($required in @("plugin.json", "package.json", "rollup.config.mjs")) {
    if (-not (Test-Path (Join-Path $Root $required))) {
        throw "Not a HLTB for Deck checkout: missing $required"
    }
}

if ([string]::IsNullOrWhiteSpace($Version)) {
    try {
        $Version = (Get-Content (Join-Path $Root "package.json") -Raw | ConvertFrom-Json).version
    } catch {
        throw "Could not read the version from package.json: $($_.Exception.Message)"
    }
}
if ([string]::IsNullOrWhiteSpace($Version)) { $Version = "0.0.0" }

if ([string]::IsNullOrWhiteSpace($OutputDirectory)) {
    $OutputDirectory = Join-Path $Root "build"
}
$OutputDirectory = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Path $OutputDirectory -Force | Out-Null

# ---------------------------------------------------------------- build

if ($SkipBuild) {
    Write-Host "Skipping build at your request; packaging the existing dist/."
} else {
    # pnpm is what the lockfile and CI use, and it is strongly preferred: react
    # and react-dom are deliberately not installed (the Steam client supplies
    # them at runtime) and only pnpm honours the peerDependencyRules in
    # package.json that allow that. npm is kept as a fallback with
    # --legacy-peer-deps, which ignores the same peers for a different reason.
    #
    # Installing with plain npm is what previously pulled a decky-frontend-lib
    # newer than the lockfile's and produced a plugin that killed Steam on
    # install, so the lockfile is not an optional detail here.
    $pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
    $npm = Get-Command npm -ErrorAction SilentlyContinue

    if ($pnpm) {
        if (-not (Test-Path (Join-Path $Root "node_modules"))) {
            Write-Host "Installing dependencies with pnpm..."
            & pnpm install
            if ($LASTEXITCODE -ne 0) { throw "pnpm install failed." }
        }
        Write-Host "Building..."
        & pnpm run build
        if ($LASTEXITCODE -ne 0) { throw "pnpm run build failed." }
    } elseif ($npm) {
        if (-not (Test-Path (Join-Path $Root "node_modules"))) {
            Write-Host "pnpm not found; installing with npm --legacy-peer-deps..."
            & npm install --legacy-peer-deps --no-package-lock
            if ($LASTEXITCODE -ne 0) { throw "npm install failed." }
        }
        Write-Host "Building..."
        & npm run build
        if ($LASTEXITCODE -ne 0) { throw "npm run build failed." }
    } else {
        throw "Neither pnpm nor npm is on PATH. Install Node.js first."
    }
}

$Bundle = Join-Path $Root "dist\index.js"
if (-not (Test-Path $Bundle)) {
    throw "dist\index.js is missing. Run without -SkipBuild, or run the build by hand."
}

# A zip whose bundle predates the sources is the failure this script exists to
# prevent, so say so rather than shipping it quietly.
$newestSource = Get-ChildItem (Join-Path $Root "src") -Recurse -File |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 1
if ($newestSource -and $newestSource.LastWriteTime -gt (Get-Item $Bundle).LastWriteTime) {
    Write-Warning "dist\index.js is older than $($newestSource.Name). The zip may not contain your latest changes."
}

# --------------------------------------------------------------- stage

$Stage = Join-Path ([System.IO.Path]::GetTempPath()) ("HltbForDeckRelease-{0}" -f $PID)
# Guard against a surprising TEMP sending Remove-Item somewhere it should not go.
$tempRoot = ([IO.Path]::GetFullPath([IO.Path]::GetTempPath())).TrimEnd('\') + '\'
if (-not ([IO.Path]::GetFullPath($Stage)).StartsWith($tempRoot, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Staging must remain inside the temporary directory."
}
if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }

$PluginRoot = Join-Path $Stage $PluginFolder
New-Item -ItemType Directory -Path (Join-Path $PluginRoot "dist") -Force | Out-Null

Copy-Item (Join-Path $Root "plugin.json") $PluginRoot -Force
# package.json is not just metadata in the installed plugin: Decky reads its
# "type" field to decide whether to load the bundle as an ES module or as a
# legacy IIFE, and this bundle only works on the former. Shipping it is required.
Copy-Item (Join-Path $Root "package.json") $PluginRoot -Force
Copy-Item $Bundle (Join-Path $PluginRoot "dist") -Force

# Carried so a stack trace from the device names real files and lines. Decky
# serves it from the plugin directory alongside the bundle.
$SourceMap = "$Bundle.map"
if (Test-Path $SourceMap) {
    Copy-Item $SourceMap (Join-Path $PluginRoot "dist") -Force
}

# Carried when present so the installed plugin states its own licence.
foreach ($optional in @("LICENSE", "Readme.md", "README.md")) {
    $path = Join-Path $Root $optional
    if (Test-Path $path) { Copy-Item $path $PluginRoot -Force }
}

# ----------------------------------------------------------------- zip

$zip = Join-Path $OutputDirectory ("HLTB-for-Deck-Sorting_{0}.zip" -f $Version)
if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path $PluginRoot -DestinationPath $zip -CompressionLevel Optimal

Remove-Item $Stage -Recurse -Force

Write-Host ""
Write-Host "Created $zip"
Write-Host "Install with Decky -> Settings -> Developer -> Install plugin from ZIP."
