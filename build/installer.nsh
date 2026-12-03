; 卸载时删掉开机自启的注册表项（值名和 src/main/autostart.ts 里的 AUTOSTART_NAME 一致）；升级重装时保留
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "DesktopPet"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "DesktopPet"
  ${endIf}
!macroend
