; 安装/卸载前强制结束旧进程，避免升级时旧卸载器报“无法关闭”。
; 只按本产品 exe 名匹配，不影响其他 Electron 应用。
!macro customCheckAppRunning
  DetailPrint "正在关闭运行中的商机运营台..."
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 1200
  ; 再补一刀，覆盖进程刚启动/正在退出竞态
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /T /IM "${APP_EXECUTABLE_FILENAME}"'
  Pop $0
  Sleep 800
!macroend

; 卸载时清掉应用自己注册的登录项，避免留下指向已删除 exe 的开机自启。
; Electron 用 appUserModelId / 应用名作为 Run 值名，这里把已知的几种都清掉。
!macro customUnInstall
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.greentag.leadops"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "商机运营台"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "leadops-desktop"
!macroend
