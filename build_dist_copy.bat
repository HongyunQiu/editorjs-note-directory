@echo off
setlocal enabledelayedexpansion

echo Building editorjs-note-directory...

if not exist "node_modules\vite" (
    echo vite dependency not found. Running npm install...
    call npm install
    set INSTALL_RESULT=!ERRORLEVEL!
    if !INSTALL_RESULT! NEQ 0 (
        echo npm install failed with code !INSTALL_RESULT!
        exit /b !INSTALL_RESULT!
    )
)

call npm run build
set BUILD_RESULT=!ERRORLEVEL!

echo.
echo Build finished with code !BUILD_RESULT!

if !BUILD_RESULT! NEQ 0 (
    echo Build failed with code !BUILD_RESULT!
    exit /b !BUILD_RESULT!
)

if not exist "dist\noteDirectory.umd.js" exit /b 1
if not exist "dist\noteDirectory.mjs" exit /b 1

if not exist "..\..\QNotes\public\vendor\editorjs-note-directory" (
    mkdir "..\..\QNotes\public\vendor\editorjs-note-directory"
)

copy /Y "dist\noteDirectory.umd.js" "..\..\QNotes\public\vendor\editorjs-note-directory\noteDirectory.umd.js" >nul
if !ERRORLEVEL! NEQ 0 exit /b !ERRORLEVEL!

copy /Y "dist\noteDirectory.mjs" "..\..\QNotes\public\vendor\editorjs-note-directory\noteDirectory.mjs" >nul
if !ERRORLEVEL! NEQ 0 exit /b !ERRORLEVEL!

echo editorjs-note-directory build and copy completed successfully.
exit /b 0
