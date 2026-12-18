# WinGet Packaging (`AYYU945.Stator`)

This folder prepares Stator Desktop for the Windows Package Manager (`microsoft/winget-pkgs`).

- **PackageIdentifier:** `AYYU945.Stator`
- **Publisher:** `AYYU945`
- **PackageName:** `Stator` (matches Tauri `productName` in Add / Remove Programs)
- **License:** `MIT`

## First Submission (2 Steps)

1. **Generate & validate the multi-file manifest** (downloads `Stator_<version>_x64-setup.exe` and `Stator_<version>_x64_en-US.msi` from GitHub Releases and computes SHA-256 digests, or pass `-AssetDir <path>` to hash local files):

   ```powershell
   .\packaging\winget\generate-manifest.ps1 -Version "2.1.1"
   winget validate --manifest .\packaging\winget\manifests\a\AYYU945\Stator\2.1.1
   ```

   Alternatively, bootstrap interactively with `wingetcreate`:

   ```powershell
   winget install Microsoft.WingetCreate
   wingetcreate new https://github.com/AYYU945/Stator/releases/download/v2.1.1/Stator_2.1.1_x64-setup.exe
   ```

2. **Open a PR to `microsoft/winget-pkgs`:** copy `packaging/winget/manifests/a/AYYU945/Stator/<version>/` into your fork's `manifests/a/AYYU945/Stator/<version>/` (or let `wingetcreate new --submit` open the PR directly).

## Future Releases

Once `AYYU945.Stator` is merged into `microsoft/winget-pkgs`, update any new release in one command:

```powershell
wingetcreate update AYYU945.Stator --urls https://github.com/AYYU945/Stator/releases/download/v<VERSION>/Stator_<VERSION>_x64-setup.exe https://github.com/AYYU945/Stator/releases/download/v<VERSION>/Stator_<VERSION>_x64_en-US.msi --version <VERSION> --submit
```

Or regenerate the static YAML files locally with `.\packaging\winget\generate-manifest.ps1 -Version "<VERSION>"`.
