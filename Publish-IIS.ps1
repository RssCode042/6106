param([string]$Output = "$PSScriptRoot/artifacts/iis")
$ErrorActionPreference = 'Stop'
Push-Location $PSScriptRoot
try {
    npm.cmd ci
    if ($LASTEXITCODE -ne 0) { throw 'npm ci failed' }
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed' }
    dotnet publish server/Taxi6106.Web.csproj -c Release -o $Output --nologo
    if ($LASTEXITCODE -ne 0) { throw 'Server publish failed' }
    Write-Host "Ready: $Output. Deploy the WHOLE folder, including its generated web.config; configure the server secrets separately."
} finally { Pop-Location }
