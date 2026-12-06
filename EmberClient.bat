@echo off
setlocal EnableExtensions

title Ember Client - Updater ^& Launcher

rem ============================================================================
rem  Ember Client - Safe GitHub Updater & Launcher
rem  ----------------------------------------------------------------------------
rem  How to change the GitHub repository URL or default branch:
rem    1. Edit REPO_URL below to point to your GitHub repository (.git URL).
rem    2. Edit DEFAULT_BRANCH below if your repository uses a branch other than
rem       "main" (for example, "master").
rem    3. Never put passwords, Personal Access Tokens, or secrets in this file.
rem ============================================================================

set "REPO_URL=https://github.com/itzgraytop/Ember-Client.git"
set "DEFAULT_BRANCH=main"

rem Always run from the folder where EmberClient.bat is located
cd /d "%~dp0"

echo ============================================================
echo   Ember Client - Checking for updates from GitHub
echo ============================================================
echo.

rem 1. Verify Git is installed
where git >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Git is not installed or was not found in your PATH.
    echo.
    echo Git is required to check for and apply updates from GitHub.
    echo Please install Git for Windows from:
    echo   https://git-scm.com/download/win
    echo.
    echo After installing Git, close this window and open EmberClient.bat again.
    goto :fail
)

rem 2. Verify this folder is a valid Git clone (do not delete or replace it)
git rev-parse --is-inside-work-tree >nul 2>&1
if errorlevel 1 (
    echo [ERROR] This folder is not a Git clone of Ember Client.
    echo   Current folder: "%CD%"
    echo.
    echo No files were deleted or modified. To use automatic GitHub updates,
    echo clone the repository into a new folder by opening PowerShell or Command
    echo Prompt and running:
    echo.
    echo   git clone %REPO_URL%
    echo.
    echo Then run EmberClient.bat from inside that cloned folder.
    goto :fail
)

rem 3. Verify the "origin" remote exists
git remote get-url origin >nul 2>&1
if errorlevel 1 (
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

rem 4. Refuse to update if there are uncommitted local changes (never overwrite user files)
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

rem 5. Ensure we are on the repository's default branch safely
set "CURRENT_BRANCH="
for /f "usebackq delims=" %%B in (`git rev-parse --abbrev-ref HEAD 2^>nul`) do set "CURRENT_BRANCH=%%B"

if /i not "%CURRENT_BRANCH%"=="%DEFAULT_BRANCH%" (
    echo Switching from branch "%CURRENT_BRANCH%" to "%DEFAULT_BRANCH%"...
    git checkout "%DEFAULT_BRANCH%"
    if errorlevel 1 (
        echo.
        echo [ERROR] Could not safely switch to branch "%DEFAULT_BRANCH%".
        echo Resolve the branch state manually and try again.
        goto :fail
    )
)

rem Record current commit before updating so we can detect package.json changes
set "OLD_HEAD="
for /f "usebackq delims=" %%H in (`git rev-parse HEAD 2^>nul`) do set "OLD_HEAD=%%H"

rem 6. Fetch latest commits from GitHub
echo Fetching latest updates from origin/%DEFAULT_BRANCH%...
git fetch origin "%DEFAULT_BRANCH%"
if errorlevel 1 (
    echo.
    echo [ERROR] Failed to fetch updates from GitHub.
    echo Check your internet connection, repository URL, or Git credentials.
    goto :fail
)

rem 7. Apply updates safely using fast-forward only (never force-reset or discard work)
echo Applying updates safely ^(fast-forward only^)...
git pull --ff-only origin "%DEFAULT_BRANCH%"
if errorlevel 1 (
    echo.
    echo [ERROR] Could not fast-forward local branch "%DEFAULT_BRANCH%" to origin/%DEFAULT_BRANCH%.
    echo Your local branch may have unpushed commits or diverged history.
    echo EmberClient.bat stopped without overwriting any files.
    echo Run "git status" to inspect and merge or rebase manually.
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

rem 8. Verify project files and Node.js / npm are available to launch Ember Client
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

rem 9. Install dependencies if node_modules is missing or package files changed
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

rem 10. Launch Ember Client using the project's existing launch command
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

:fail
echo.
echo Press any key to close this window...
pause >nul
endlocal
exit /b 1
