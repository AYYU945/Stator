[CmdletBinding()]
param(
  [Parameter(Mandatory = $true)]
  [ValidatePattern('^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$')]
  [string]$Version,

  [string]$AssetDir = '',

  [string]$ReleaseBaseUrl = '',

  [string]$OutRoot = (Join-Path $PSScriptRoot 'manifests')
)

$ErrorActionPreference = 'Stop'

$PackageId = 'AYYU945.Stator'
$Publisher = 'AYYU945'
$PackageName = 'Stator'
$ManifestVersion = '1.9.0'
$ReleaseUrl = "https://github.com/AYYU945/Stator/releases/tag/v$Version"
$NotesUrl = "https://github.com/AYYU945/Stator/blob/v$Version/CHANGELOG.md"

if (-not $ReleaseBaseUrl) {
  $ReleaseBaseUrl = "https://github.com/AYYU945/Stator/releases/download/v$Version"
}

$Assets = @(
  @{
    FileName = "Stator_${Version}_x64-setup.exe"
    InstallerType = 'nullsoft'
    Scope = 'user'
  },
  @{
    FileName = "Stator_${Version}_x64_en-US.msi"
    InstallerType = 'wix'
    Scope = 'machine'
  }
)

$TempDir = $null
$Installers = @()

try {
  foreach ($asset in $Assets) {
    $fileName = $asset.FileName
    $url = "$ReleaseBaseUrl/$fileName"
    $localPath = $null

    if ($AssetDir) {
      $candidate = Join-Path $AssetDir $fileName
      if (Test-Path $candidate) {
        $localPath = $candidate
      }
    } else {
      if (-not $TempDir) {
        $TempDir = Join-Path ([System.IO.Path]::GetTempPath()) "stator-winget-$Version-$([guid]::NewGuid().ToString('N'))"
        New-Item -ItemType Directory -Path $TempDir -Force | Out-Null
      }
      $downloadPath = Join-Path $TempDir $fileName
      Write-Host "Downloading $url ..."
      try {
        Invoke-WebRequest -Uri $url -OutFile $downloadPath -UseBasicParsing
        $localPath = $downloadPath
      } catch {
        Write-Warning "Skipping unavailable asset ${fileName}: $($_.Exception.Message)"
      }
    }

    if ($localPath) {
      $sha256 = (Get-FileHash -Path $localPath -Algorithm SHA256).Hash.ToUpperInvariant()
      $Installers += [PSCustomObject]@{
        Architecture = 'x64'
        InstallerType = $asset.InstallerType
        Scope = $asset.Scope
        InstallerUrl = $url
        InstallerSha256 = $sha256
      }
      Write-Host "Hashed $fileName -> $sha256"
    }
  }

  if ($Installers.Count -eq 0) {
    throw "No release installers found for v$Version (checked Stator_${Version}_x64-setup.exe and Stator_${Version}_x64_en-US.msi)."
  }

  $TargetDir = Join-Path $OutRoot "a\$Publisher\$PackageName\$Version"
  New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null

  $VersionYaml = @"
# Created using Stator packaging/winget/generate-manifest.ps1
# yaml-language-server: `$schema=https://aka.ms/winget-manifest.version.$ManifestVersion.schema.json

PackageIdentifier: $PackageId
PackageVersion: $Version
DefaultLocale: en-US
ManifestType: version
ManifestVersion: $ManifestVersion
"@

  $InstallerEntries = ($Installers | ForEach-Object {
    @"
- Architecture: $($_.Architecture)
  InstallerType: $($_.InstallerType)
  Scope: $($_.Scope)
  InstallerUrl: $($_.InstallerUrl)
  InstallerSha256: $($_.InstallerSha256)
"@
  }) -join "`n"

  $InstallerYaml = @"
# Created using Stator packaging/winget/generate-manifest.ps1
# yaml-language-server: `$schema=https://aka.ms/winget-manifest.installer.$ManifestVersion.schema.json

PackageIdentifier: $PackageId
PackageVersion: $Version
Platform:
- Windows.Desktop
MinimumOSVersion: 10.0.17763.0
UpgradeBehavior: install
Commands:
- stator
FileExtensions:
- mp4
- mov
- webm
- png
- jpg
- webp
- avif
- gif
Installers:
$InstallerEntries
ManifestType: installer
ManifestVersion: $ManifestVersion
"@

  $LocaleYaml = @"
# Created using Stator packaging/winget/generate-manifest.ps1
# yaml-language-server: `$schema=https://aka.ms/winget-manifest.defaultLocale.$ManifestVersion.schema.json

PackageIdentifier: $PackageId
PackageVersion: $Version
PackageLocale: en-US
Publisher: $Publisher
PublisherUrl: https://github.com/AYYU945
PublisherSupportUrl: https://github.com/AYYU945/Stator/issues
PackageName: $PackageName
PackageUrl: https://github.com/AYYU945/Stator
License: MIT
LicenseUrl: https://github.com/AYYU945/Stator/blob/main/LICENSE
Copyright: Copyright (c) AYYU945
ShortDescription: Local-first media workstation for video, audio, images, GIFs, SVGs, and PDFs with zero uploads.
Description: Stator Desktop is an open-source Tauri v2 media workstation featuring zero-copy FFmpeg streaming, hardware encoder probing, direct folder export, and a zero-daemon Agents Control Center for local MCP workflows.
Moniker: stator
Tags:
- ffmpeg
- video
- image
- audio
- gif
- media
- converter
- compressor
- privacy
- local-first
- tauri
ReleaseNotesUrl: $NotesUrl
ManifestType: defaultLocale
ManifestVersion: $ManifestVersion
"@

  $Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllText((Join-Path $TargetDir "$PackageId.yaml"), ($VersionYaml.TrimEnd() + "`n"), $Utf8NoBom)
  [System.IO.File]::WriteAllText((Join-Path $TargetDir "$PackageId.installer.yaml"), ($InstallerYaml.TrimEnd() + "`n"), $Utf8NoBom)
  [System.IO.File]::WriteAllText((Join-Path $TargetDir "$PackageId.locale.en-US.yaml"), ($LocaleYaml.TrimEnd() + "`n"), $Utf8NoBom)

  Write-Host ""
  Write-Host "Generated WinGet manifests in: $TargetDir"
  Write-Host "Validate with: winget validate --manifest `"$TargetDir`""
  Write-Host "Release page:  $ReleaseUrl"
} finally {
  if ($TempDir -and (Test-Path $TempDir)) {
    Remove-Item -Path $TempDir -Recurse -Force -ErrorAction SilentlyContinue
  }
}
