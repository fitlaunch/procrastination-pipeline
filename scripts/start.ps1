$ErrorActionPreference = "Stop"

$containerName = "pm-app"
Set-Location (Join-Path $PSScriptRoot "..")

docker build -t pm-app .
if ($LASTEXITCODE) { exit $LASTEXITCODE }
docker rm -f $containerName *> $null 2>&1
docker run -d --name $containerName --mount "type=volume,source=pm-data,target=/data" --env-file .env -p 127.0.0.1:8000:8000 pm-app
if ($LASTEXITCODE) { exit $LASTEXITCODE }

Write-Host "Running at http://localhost:8000"
