@echo off
setlocal EnableExtensions

title Ember Client - Updater, Launcher ^& Release Publisher

rem ============================================================================
rem  Ember Client - Safe GitHub Updater, Launcher & Release Publisher
rem  ----------------------------------------------------------------------------
rem  How to change the GitHub repository URL or default branch:
rem    1. Edit REPO_URL below to point to your GitHub repository (.git URL).
rem    2. Edit REPO_WEB_URL below to match the GitHub web URL (without .git).
rem    3. Edit DEFAULT_BRANCH below if your repository uses a branch other than
rem       "main" (for example, "master").
rem    4. Never put passwords, Personal Access Tokens, or secrets in this file.
rem ============================================================================

set "REPO_URL=https://github.com/itzgraytop/Ember-Client.git"
set "REPO_WEB_URL=https://github.com/itzgraytop/Ember-Client"
set "DEFAULT_BRANCH=main"

rem Always run from the folder where EmberClient.bat is located
cd /d "%~dp0"

echo ============================================================
echo   Ember Client - Updater, Launcher ^& Release Publisher
echo ============================================================
echo.

rem 1. Verify Git is installed
where git >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Git is not installed or was not found in your PATH.
    echo.
    echo Git is required to check for updates or publish releases on GitHub.
    echo Please install Git for Windows from:
    echo   https://git-scm.com/download/win
    echo.
    echo After installing Git, close this window and open EmberClient.bat again.
    goto :fail
)

rem 2. Verify this folder is a valid Git clone (do not delete or replace it)
git rev-parse --is-inside-work-tree >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] This folder is not a Git clone of Ember Client.
    echo   Current folder: "%CD%"
    echo.
    echo No files were deleted or modified. To use automatic GitHub updates or
    echo release publishing, clone the repository into a new folder:
    echo.
    echo   git clone %REPO_URL%
    echo.
    echo Then run EmberClient.bat from inside that cloned folder.
    goto :fail
)

rem 3. Verify the "origin" remote exists
git remote get-url origin >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] No Git remote named "origin" is configured in this repository.
    echo.
    echo To link this clone to your GitHub repository, run:
    echo   git remote add origin %REPO_URL%
    goto :fail
)

for /f "usebackq delims=" %%R in (`git remote get-url origin 2^>nul`) do set "CURRENT_REMOTE=%%R"
echo Remote origin : %CURRENT_REMOTE%
echo Target branch : %DEFAULT_BRANCH%
echo.

rem Allow direct CLI shortcuts: "EmberClient.bat release" or "EmberClient.bat launch"
if /i "%~1"=="release" goto :mode_release
if /i "%~1"=="launch" goto :mode_launch

echo Choose an action:
echo   [1] Update from GitHub and Launch Ember Client ^(default^)
echo   [2] Publish New GitHub Release ^(builds Windows Setup, Portable .exe ^& Linux AppImage^)
echo.
set "ACTION_CHOICE="
set /p "ACTION_CHOICE=Enter 1 or 2 [1]: "
if "%ACTION_CHOICE%"=="" set "ACTION_CHOICE=1"
if "%ACTION_CHOICE%"=="1" goto :mode_launch
if "%ACTION_CHOICE%"=="2" goto :mode_release

echo.
echo [ERROR] Invalid selection "%ACTION_CHOICE%". Please enter 1 or 2.
goto :fail

rem ============================================================================
rem  MODE 1: SAFE UPDATE FROM GITHUB & LAUNCH EMBER CLIENT
rem ============================================================================
:mode_launch
echo.
echo --- Checking for updates from GitHub ---

rem Refuse to update if there are uncommitted local changes (never overwrite user files)
set "DIRTY_FILES="
for /f "usebackq delims=" %%S in (`git status --porcelain 2^>nul`) do (
    if not defined DIRTY_FILES set "DIRTY_FILES=%%S"
)
if defined DIRTY_FILES (
    echo [ERROR] Local uncommitted changes were detected in this project folder.
    echo.
    echo To protect your work, EmberClient.bat will NOT reset or overwrite
    echo your local changes. Please commit, stash, or back up your changes first:
    echo   git status
    goto :fail
)

rem Ensure we are on the repository's default branch safely
set "CURRENT_BRANCH="
for /f "usebackq delims=" %%B in (`git rev-parse --abbrev-ref HEAD 2^>nul`) do set "CURRENT_BRANCH=%%B"

if /i not "%CURRENT_BRANCH%"=="%DEFAULT_BRANCH%" (
    echo Switching from branch "%CURRENT_BRANCH%" to "%DEFAULT_BRANCH%"...
    git checkout "%DEFAULT_BRANCH%"
    if not "%ERRORLEVEL%"=="0" (
        echo.
        echo [ERROR] Could not safely switch to branch "%DEFAULT_BRANCH%".
        goto :fail
    )
)

set "OLD_HEAD="
for /f "usebackq delims=" %%H in (`git rev-parse HEAD 2^>nul`) do set "OLD_HEAD=%%H"

echo Fetching latest updates from origin/%DEFAULT_BRANCH%...
git fetch origin "%DEFAULT_BRANCH%"
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Failed to fetch updates from GitHub.
    echo Check your internet connection, repository URL, or Git credentials.
    goto :fail
)

echo Applying updates safely ^(fast-forward only^)...
git pull --ff-only origin "%DEFAULT_BRANCH%"
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Could not fast-forward local branch "%DEFAULT_BRANCH%" to origin/%DEFAULT_BRANCH%.
    echo Your local branch may have unpushed commits or diverged history.
    echo EmberClient.bat stopped without overwriting any files.
    goto :fail
)

set "NEW_HEAD="
for /f "usebackq delims=" %%H in (`git rev-parse HEAD 2^>nul`) do set "NEW_HEAD=%%H"

echo.
if "%OLD_HEAD%"=="%NEW_HEAD%" (
    echo Ember Client is already up to date.
) else (
    echo Updated Ember Client safely to commit %NEW_HEAD:~0,7%.
)
echo.

if not exist "package.json" (
    echo [ERROR] package.json was not found in "%CD%".
    echo The Ember Client source files must be present in this repository before launching.
    goto :fail
)

where npm.cmd >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Node.js / npm ^(npm.cmd^) was not found in your PATH.
    echo Please install Node.js 20+ from https://nodejs.org/ and try again.
    goto :fail
)

set "NEED_NPM_INSTALL="
if not exist "node_modules" set "NEED_NPM_INSTALL=1"

if not "%OLD_HEAD%"=="%NEW_HEAD%" (
    if defined OLD_HEAD (
        for /f "usebackq delims=" %%F in (`git diff --name-only "%OLD_HEAD%" "%NEW_HEAD%" 2^>nul`) do (
            if /i "%%F"=="package.json" set "NEED_NPM_INSTALL=1"
            if /i "%%F"=="package-lock.json" set "NEED_NPM_INSTALL=1"
        )
    )
)

if defined NEED_NPM_INSTALL (
    echo Installing / updating npm dependencies...
    call npm.cmd install
    if not "%ERRORLEVEL%"=="0" (
        echo.
        echo [ERROR] "npm.cmd install" failed ^(exit code %ERRORLEVEL%^). Review the error above.
        goto :fail
    )
)

echo Starting Ember Client...
set "ELECTRON_RUN_AS_NODE="
call npm.cmd start
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Ember Client exited with an error ^(exit code %ERRORLEVEL%^).
    goto :fail
)

endlocal
exit /b 0

rem ============================================================================
rem  MODE 2: PUBLISH A NEW GITHUB RELEASE (WINDOWS SETUP + PORTABLE + LINUX)
rem ============================================================================
:mode_release
echo.
echo --- Publish New Ember Client GitHub Release ---

if not exist "package.json" (
    echo [ERROR] package.json was not found in "%CD%".
    goto :fail
)

where node >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Node.js was not found in your PATH.
    echo Please install Node.js 20+ from https://nodejs.org/ and try again.
    goto :fail
)

where npm.cmd >nul 2>&1
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] npm.cmd was not found in your PATH.
    goto :fail
)

rem Verify we are on the default branch
set "CURRENT_BRANCH="
for /f "usebackq delims=" %%B in (`git rev-parse --abbrev-ref HEAD 2^>nul`) do set "CURRENT_BRANCH=%%B"
if /i not "%CURRENT_BRANCH%"=="%DEFAULT_BRANCH%" (
    echo [ERROR] You are currently on branch "%CURRENT_BRANCH%".
    echo Switch to "%DEFAULT_BRANCH%" before publishing a release:
    echo   git checkout %DEFAULT_BRANCH%
    goto :fail
)

rem Fetch latest remote state and tags without modifying working tree
echo Syncing remote tags from origin...
git fetch origin "%DEFAULT_BRANCH%" --tags
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Failed to contact origin on GitHub. Check your internet or credentials.
    goto :fail
)

rem Read current version and compute suggested next patch version
for /f "usebackq delims=" %%V in (`node -e "const p=require('./package.json'); console.log(p.version);"`) do set "CUR_VER=%%V"
for /f "usebackq delims=" %%N in (`node -e "const p=require('./package.json'); const a=p.version.split('.').map(Number); console.log(a[0]+'.'+a[1]+'.'+((a[2]||0)+1));"`) do set "NEXT_VER=%%N"

echo Current package.json version : v%CUR_VER%
echo Suggested next release       : v%NEXT_VER%
echo.
set "TARGET_VER="
set /p "TARGET_VER=Enter release version without 'v' [%NEXT_VER%]: "
if "%TARGET_VER%"=="" set "TARGET_VER=%NEXT_VER%"

rem Validate semantic version format (X.Y.Z)
node -e "if (!/^\d+\.\d+\.\d+$/.test(process.argv[1])) process.exit(1);" "%TARGET_VER%"
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Invalid version "%TARGET_VER%". Use semantic version format like 0.1.3 or 1.0.0.
    goto :fail
)

set "RELEASE_TAG=v%TARGET_VER%"

rem Prevent overwriting any existing local or remote release tag
git rev-parse -q --verify "refs/tags/%RELEASE_TAG%" >nul 2>&1
if "%ERRORLEVEL%"=="0" (
    echo [ERROR] Tag "%RELEASE_TAG%" already exists!
    echo Choose a newer version number. EmberClient.bat will never overwrite existing releases.
    goto :fail
)

echo.
echo Pending files to be included in release %RELEASE_TAG%:
git status --short
echo.
set "CONFIRM_REL="
set /p "CONFIRM_REL=Run typecheck, commit, push to %DEFAULT_BRANCH%, and publish %RELEASE_TAG%? (Y/N): "
if /i not "%CONFIRM_REL%"=="Y" (
    echo Release cancelled. No files were changed or pushed.
    pause
    endlocal
    exit /b 0
)

rem Ensure dependencies exist for typecheck
if not exist "node_modules" (
    echo Installing npm dependencies before typecheck...
    call npm.cmd install
    if not "%ERRORLEVEL%"=="0" (
        echo [ERROR] "npm.cmd install" failed. Release aborted.
        goto :fail
    )
)

echo.
echo Running TypeScript typecheck...
call npm.cmd run typecheck
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Typecheck failed! Fix the errors above before publishing a release.
    goto :fail
)

echo.
echo Updating package.json version to %TARGET_VER%...
node -e "const fs=require('fs'); const p=JSON.parse(fs.readFileSync('package.json','utf8')); p.version=process.argv[1]; fs.writeFileSync('package.json', JSON.stringify(p, null, 2)+'\n', 'utf8');" "%TARGET_VER%"
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Failed to update package.json version.
    goto :fail
)

echo Staging and committing release %RELEASE_TAG%...
git add -A
git commit -m "Release %RELEASE_TAG%"
if not "%ERRORLEVEL%"=="0" (
    echo [ERROR] Git commit failed. Check git status and try again.
    goto :fail
)

echo Pushing %DEFAULT_BRANCH% to GitHub ^(no force-push^)...
git push origin "%DEFAULT_BRANCH%"
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Failed to push "%DEFAULT_BRANCH%" to origin.
    echo Pull remote changes first or check your GitHub authentication.
    goto :fail
)

echo Creating and pushing tag %RELEASE_TAG% ^(triggers Windows Setup, Portable .exe ^& Linux AppImage^)...
git tag "%RELEASE_TAG%"
git push origin "%RELEASE_TAG%"
if not "%ERRORLEVEL%"=="0" (
    echo.
    echo [ERROR] Failed to push tag "%RELEASE_TAG%".
    goto :fail
)

echo.
echo ============================================================
echo   Release %RELEASE_TAG% triggered on GitHub!
echo ============================================================
echo GitHub Actions is now automatically building and uploading:
echo   - Ember-Client-Setup.exe  ^(Windows Setup Installer^)
echo   - Ember.Client.exe        ^(Windows Portable^)
echo   - Ember-Client.AppImage   ^(Linux x64 AppImage^)
echo.
echo Track build progress : %REPO_WEB_URL%/actions
echo Release download URL : %REPO_WEB_URL%/releases/tag/%RELEASE_TAG%
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 0

:fail
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 1
