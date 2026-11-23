$ErrorActionPreference = "Stop"

$containerName = "pm-app"
Set-Location (Join-Path $PSScriptRoot "..")

docker build -t pm-app .
docker rm -f $containerName *> $null 2>&1
docker run -d --name $containerName --mount "type=volume,source=pm-data,target=/data" --env-file .env -p 8000:8000 pm-app

Write-Host "Running at http://localhost:8000"
