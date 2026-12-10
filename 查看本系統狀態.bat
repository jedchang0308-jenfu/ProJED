@echo off
setlocal
pushd "%~dp0" || exit /b 1
call npm.cmd run dev:local %* -- --status
set "local_exit=%errorlevel%"
popd
exit /b %local_exit%
