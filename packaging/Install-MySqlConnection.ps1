$ErrorActionPreference = "Stop"

$packageDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$backend = Join-Path $packageDir "resources\device_edge\device_edge.exe"
$sampleConfig = Join-Path $packageDir "resources\device-edge.config.sample.json"
$configDir = Join-Path $env:APPDATA "industrial-chamber-platform-desktop"
$configPath = Join-Path $configDir "device-edge.config.json"

if (-not (Test-Path $backend)) { throw "未找到随包后端：$backend。请确认脚本位于解压后的程序目录。" }
if (-not (Test-Path $sampleConfig)) { throw "未找到默认配置：$sampleConfig。请确认已完整解压程序。" }

New-Item -ItemType Directory -Force -Path $configDir | Out-Null
if (-not (Test-Path $configPath)) {
    Copy-Item -LiteralPath $sampleConfig -Destination $configPath
}

$config = Get-Content -LiteralPath $configPath -Raw -Encoding UTF8 | ConvertFrom-Json
$db = $config.database
$hostInput = Read-Host "MySQL 地址 [$($db.host)]"
$db.host = if ([string]::IsNullOrWhiteSpace($hostInput)) { $db.host } else { $hostInput.Trim() }
$portInput = Read-Host "MySQL 端口 [$($db.port)]"
if (-not [string]::IsNullOrWhiteSpace($portInput)) {
    $parsedPort = 0
    if (-not [int]::TryParse($portInput, [ref]$parsedPort) -or $parsedPort -lt 1 -or $parsedPort -gt 65535) {
        throw "端口无效：$portInput"
    }
    $db.port = $parsedPort
}
$nameInput = Read-Host "数据库名 [$($db.name)]"
if (-not [string]::IsNullOrWhiteSpace($nameInput)) { $db.name = $nameInput.Trim() }
$userInput = Read-Host "MySQL 用户 [$($db.user)]"
if (-not [string]::IsNullOrWhiteSpace($userInput)) { $db.user = $userInput.Trim() }
$db.enabled = $true
$passwordEnv = [string]$db.password_env
if ([string]::IsNullOrWhiteSpace($passwordEnv)) { throw "配置中的 database.password_env 为空" }

$securePassword = Read-Host "请输入该 MySQL 用户的密码" -AsSecureString
$passwordPtr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPtr)
} finally {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPtr)
}

$envValueBefore = [Environment]::GetEnvironmentVariable($passwordEnv, "Process")
$tempConfigPath = Join-Path $env:TEMP ("chamber-mysql-check-" + [guid]::NewGuid().ToString("N") + ".json")
try {
    [Environment]::SetEnvironmentVariable($passwordEnv, $password, "Process")
    $json = $config | ConvertTo-Json -Depth 20
    [IO.File]::WriteAllText($tempConfigPath, $json, [Text.UTF8Encoding]::new($false))
    & $backend check-db --config $tempConfigPath
    if ($LASTEXITCODE -ne 0) { throw "MySQL 连接校验失败（退出码 $LASTEXITCODE）。请检查地址、端口、数据库名、账号密码及该账号的数据库权限。" }

    [IO.File]::WriteAllText($configPath, $json, [Text.UTF8Encoding]::new($false))
    [Environment]::SetEnvironmentVariable($passwordEnv, $password, "User")
    Write-Host "密码变量 $passwordEnv 已保存到当前 Windows 用户环境变量。新启动的程序会读取它。" -ForegroundColor Green
} catch {
    [Environment]::SetEnvironmentVariable($passwordEnv, $envValueBefore, "Process")
    throw
} finally {
    if (Test-Path $tempConfigPath) { Remove-Item -LiteralPath $tempConfigPath -Force }
    $password = $null
    $securePassword.Dispose()
}

$exe = Join-Path $packageDir "Industrial Chamber Platform.exe"
if (Test-Path $exe) {
    Start-Process -FilePath $exe
} else {
    Write-Warning "数据库连接通过，但未找到桌面程序：$exe"
}
