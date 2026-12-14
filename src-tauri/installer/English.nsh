; ${APP_NAME} Setup's English text: Tauri's own English file (tauri-cli 2.12) with plainer wording for
; closing ${APP_NAME}, for replacing an older version (installer/installer.nsi then only removes the old
; files, see "[APP]" there) and for the uninstaller's "delete data" box ("Also delete my notes", Dobo's exact label). Tauri needs every
; string it uses here: after a tauri-cli update, compare with its English.nsh and add any new one.
;
; [APP] Each line is `!insertmacro AppEn <name> "<text>"` (installer/ui.nsh): it makes both Tauri's
; LangString <name> (read as $(name) by Tauri's own code) and the define AppEn_<name>, which
; Setup's window reads through AppT, so that its words can switch to French and back while it is
; open (a LangString always gives the language Setup started in). French.nsh has the same names.
;
; [APP] English uses straight apostrophes (') here, as Pako's does; an app may use ’ instead in
; its own copy (Dobo does): keep it when merging. French always uses ’.
!insertmacro AppEn addOrReinstall "Add/Reinstall components"
!insertmacro AppEn alreadyInstalled "Already Installed"
!insertmacro AppEn alreadyInstalledLong "${PRODUCTNAME} ${VERSION} is already installed. Choose what you want to do, then click Next."
!insertmacro AppEn appRunning "{{product_name}} is open. Close it first, then try again."
!insertmacro AppEn appRunningOkKill "{{product_name}} is open.$\nClick OK to close it and continue."
!insertmacro AppEn chooseMaintenanceOption "Choose the maintenance option to perform."
!insertmacro AppEn chooseHowToInstall "Choose how you want to install ${PRODUCTNAME}."
!insertmacro AppEn createDesktop "Create desktop shortcut"
!insertmacro AppEn dontUninstall "Do not uninstall"
!insertmacro AppEn dontUninstallDowngrade "Don’t uninstall (going back to an older version without uninstalling isn’t possible with this installer)"
!insertmacro AppEn failedToKillApp "Couldn’t close {{product_name}}. Close it first, then try again."
; (tauri-cli 2.12.5's utils.nsh says it when Windows doesn't let Setup close the app.)
!insertmacro AppEn noPermissionToCloseApp "{{product_name}} can’t be closed from here. Close it yourself, then try again."
!insertmacro AppEn installingWebview2 "Installing WebView2…"
!insertmacro AppEn newerVersionInstalled "A newer version of ${PRODUCTNAME} is already installed. Installing an older version isn’t recommended: if you really want to, uninstall the current version first. Choose what you want to do, then click Next."
!insertmacro AppEn older "older"
!insertmacro AppEn olderOrUnknownVersionInstalled "An $R4 version of ${PRODUCTNAME} is installed. ${APP_NAME} Setup replaces it: your notes, settings, shortcuts and taskbar pin stay. Click Next to continue."
!insertmacro AppEn silentDowngrades "Going back to an older version isn’t possible with a silent install: use the installer with its window.$\n"
!insertmacro AppEn unableToUninstall "Couldn’t uninstall."
!insertmacro AppEn uninstallApp "Uninstall ${PRODUCTNAME}"
!insertmacro AppEn uninstallBeforeInstalling "Replace the installed version (recommended)"
!insertmacro AppEn unknown "unknown"
!insertmacro AppEn webview2AbortError "Couldn’t install WebView2: the app can’t run without it. Run the installer again."
!insertmacro AppEn webview2DownloadError "Error: downloading WebView2 failed ($0)"
!insertmacro AppEn webview2DownloadSuccess "WebView2 installer downloaded"
!insertmacro AppEn webview2Downloading "Downloading the WebView2 installer…"
!insertmacro AppEn webview2InstallError "Error: installing WebView2 failed (code $1)"
!insertmacro AppEn webview2InstallSuccess "WebView2 is installed"
!insertmacro AppEn deleteAppData "Also delete my notes"
; [APP] A silent or passive install's folder check (installer/hooks.nsh: AppCheckDir).
!insertmacro AppEn appDirNotWritable "${APP_NAME} Setup installs ${APP_NAME} for you only, without admin rights, so it needs a folder you can change. Windows doesn’t let you change $INSTDIR (folders like Program Files need admin rights).$\n$\nPick another folder, for example $LOCALAPPDATA\Programs\${APP_NAME}."
!insertmacro AppEn appDirNotWritableSilent "${APP_NAME} Setup installs ${APP_NAME} for you only, without admin rights, so it needs a folder you can change. Windows doesn’t let you change $INSTDIR (folders like Program Files need admin rights). Pick another folder with /D=, for example /D=$LOCALAPPDATA\Programs\${APP_NAME}$\n"
; [APP] ${APP_NAME} Setup's own window (installer/ui.nsh). Plain words, the window's exact labels.
!insertmacro AppEn appSetupTitle "${APP_NAME} Setup"
!insertmacro AppEn appVersion "Version ${VERSION}"
!insertmacro AppEn appTag "${APP_TAGLINE}"
!insertmacro AppEn appTagUpdate "Updates ${APP_NAME} $AppOldVersion to ${VERSION}"
!insertmacro AppEn appTagSame "${APP_NAME} ${VERSION} is installed: this installs it again"
!insertmacro AppEn appTagOlder "Puts back ${APP_NAME} ${VERSION} (you have $AppOldVersion)"
!insertmacro AppEn appUpdateTitle "Update ${APP_NAME}"
!insertmacro AppEn appInstallIn "Install in"
!insertmacro AppEn appChange "Change"
!insertmacro AppEn appPickFolder "Pick where to install ${APP_NAME}. ${APP_NAME} gets a folder of its own in it."
!insertmacro AppEn appDesktop "Desktop shortcut"
!insertmacro AppEn appStartWithWindows "Start ${APP_NAME} with Windows"
!insertmacro AppEn appBrowsers "Connect ${APP_NAME} to your browsers"
!insertmacro AppEn appBrowsersSub "So the browser extension can talk to ${APP_NAME}"
!insertmacro AppEn appTermsA "By installing, you accept the "
!insertmacro AppEn appTermsAUpdate "By updating, you accept the "
!insertmacro AppEn appTermsLink "terms of use"
!insertmacro AppEn appTermsB "."
!insertmacro AppEn appNoAdmin "No admin rights needed."
; [APP] What screen readers call the big button (its words are in its picture, art/).
!insertmacro AppEn appBtnInstall "Install"
!insertmacro AppEn appBtnUpdate "Update"
!insertmacro AppEn appBtnAgain "Install again"
!insertmacro AppEn appBtnOlder "Install this version"
!insertmacro AppEn appFolderAdmin "Windows only lets admins change this folder, so ${APP_NAME} couldn’t update itself there. Pick a folder of yours."
!insertmacro AppEn appFolderWrite "Windows doesn’t let you change this folder. Pick a folder of yours."
!insertmacro AppEn appFolderMissing "This drive or network folder can’t be reached. Pick another folder."
!insertmacro AppEn appFolderLong "This folder’s path is too long for Windows. Pick a shorter one."
!insertmacro AppEn appMoveHint "Click Change: ${APP_NAME} moves to the folder you pick, and your notes stay."
!insertmacro AppEn appMoveNote "${APP_NAME} moves to this folder. Your notes stay."
!insertmacro AppEn appChangeName "Change folder"
!insertmacro AppEn appOpenName "Open ${APP_NAME}"
!insertmacro AppEn appPrevSlide "Previous slide"
!insertmacro AppEn appNextSlide "Next slide"
!insertmacro AppEn appChoicesFailed "${APP_CHOICES_FAILED}"
!insertmacro AppEn appFailInstall "Couldn’t finish installing: Windows didn’t allow writing in $INSTDIR."
!insertmacro AppEn appFailFile "Couldn’t replace $AppFailName: another program may be using it. Close it, then run ${APP_NAME} Setup again."
!insertmacro AppEn appFolderData "${APP_NAME} keeps your notes in this folder. Pick another one."
; [APP] WebView2's data folder (app.nsh APP_WEBVIEW_DIR): not the notes.
!insertmacro AppEn appFolderWebview "${APP_NAME} keeps its own files in this folder. Pick another one."
!insertmacro AppEn appFolderPortable "A portable ${APP_NAME} is in this folder. Pick another one, so its notes stay with it."
!insertmacro AppEn appFolderPick "Pick a folder to install ${APP_NAME} in."
!insertmacro AppEn appIsOpen "${APP_NAME} is open: Setup closes it first. ${APP_IS_OPEN_NOTE}"
!insertmacro AppEn appInstalling "Installing ${APP_NAME}…"
!insertmacro AppEn appUpdating "Updating ${APP_NAME}…"
!insertmacro AppEn appInstallingAgain "Installing ${APP_NAME} again…"
!insertmacro AppEn appInstallingOlder "Installing ${APP_NAME} ${VERSION}…"
!insertmacro AppEn appDone "${APP_NAME} is installed"
!insertmacro AppEn appDoneUpdate "${APP_NAME} is up to date"
!insertmacro AppEn appDoneAgain "${APP_NAME} is installed again"
!insertmacro AppEn appDoneOlder "${APP_NAME} ${VERSION} is installed"
!insertmacro AppEn appDoneWhere "You’ll find it in the Start menu."
!insertmacro AppEn appDoneWhereDesktop "You’ll find it in the Start menu and on your desktop."
!insertmacro AppEn appClose "Close"
!insertmacro AppEn appCancel "Cancel"
!insertmacro AppEn appUninstall "Uninstall"
!insertmacro AppEn appUnTitle "Uninstall ${APP_NAME}"
!insertmacro AppEn appUnText "${APP_NAME} will be removed from this PC. ${APP_UN_KEEPS}"
!insertmacro AppEn appUnDataSub "${APP_UN_DATA_SUB}"
!insertmacro AppEn appUnPrivate "${APP_EXTRA_DATA_LABEL}"
!insertmacro AppEn appUnPrivateSub "${APP_EXTRA_DATA_SUB}"
!insertmacro AppEn appRemoving "Removing ${APP_NAME}…"
!insertmacro AppEn appUnDone "${APP_NAME} is uninstalled"
!insertmacro AppEn appUnDoneText "${APP_UN_DONE_TEXT}"
!insertmacro AppEn appOtherOpen "${APP_UN_KEPT}"
; [APP] The line under the progress bar while ${APP_EXE} is copied: "Copying ${APP_EXE}... 40%".
; NSIS reads ^Extract in the language Setup started in, so with French on it holds a variable that
; Setup sets to the words of the language shown (installer/ui.nsh: AppLangTexts).
!insertmacro AppEn appExtract "Copying "
!if ${APP_FRENCH} == 1
  LangString ^Extract ${LANG_ENGLISH} "$AppTxExtract"
!else
  LangString ^Extract ${LANG_ENGLISH} "Copying "
!endif
