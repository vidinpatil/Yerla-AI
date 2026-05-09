@echo off
setlocal

for %%I in ("%~dp0..") do set "PROJECT_ROOT=%%~fI"
set "NODE_EXE=%PROJECT_ROOT%\vendor\node\win-x64\node.exe"
set "TAURI_CLI=%PROJECT_ROOT%\node_modules\@tauri-apps\cli\tauri.js"
set "CARGO_BIN=%USERPROFILE%\.cargo\bin"
set "VSWHERE=%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\vswhere.exe"
set "VCVARS="
set "VSINSTALL="

if not exist "%NODE_EXE%" (
  echo [tauri-cli] Pinned Node runtime not found at "%NODE_EXE%".
  exit /b 1
)

if not exist "%TAURI_CLI%" (
  echo [tauri-cli] Tauri CLI entry not found at "%TAURI_CLI%".
  exit /b 1
)

if not exist "%CARGO_BIN%\cargo.exe" (
  echo [tauri-cli] Cargo not found at "%CARGO_BIN%\cargo.exe".
  exit /b 1
)

if exist "%VSWHERE%" (
  for /f "usebackq delims=" %%I in (`"%VSWHERE%" -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 Microsoft.VisualStudio.Component.Windows10SDK.19041 -latest -property installationPath`) do (
    set "VSINSTALL=%%I"
  )
)

if defined VSINSTALL if exist "%VSINSTALL%\VC\Auxiliary\Build\vcvars64.bat" (
  set "VCVARS=%VSINSTALL%\VC\Auxiliary\Build\vcvars64.bat"
)

if not defined VCVARS if exist "%ProgramFiles(x86)%\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat" (
  set "VCVARS=%ProgramFiles(x86)%\Microsoft Visual Studio\2022\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
)

if not defined VCVARS if exist "%ProgramFiles(x86)%\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars64.bat" (
  set "VCVARS=%ProgramFiles(x86)%\Microsoft Visual Studio\2019\BuildTools\VC\Auxiliary\Build\vcvars64.bat"
)

if not defined VCVARS (
  echo [tauri-cli] Could not locate vcvars64.bat for MSVC.
  exit /b 1
)

call "%VCVARS%" >nul
set "PATH=%CARGO_BIN%;%PATH%"
"%NODE_EXE%" "%TAURI_CLI%" %*
exit /b %ERRORLEVEL%
