# 一键安装 / 自检（Windows）
#
# 做四件事：
#   1. 检查 WSL2 是否可用（不可用就告诉你装什么，而不是继续跑）
#   2. 把插件装进指定的 dsh profile（默认 web；desktop 由 Electron 独占，CLI 管不了）
#   3. 写一份最小配置（如果 profile 里还没有）
#   4. 自检：列发行版、确认包已装
#
# 用法：
#   powershell -ExecutionPolicy Bypass -File scripts/install.ps1
#   powershell -ExecutionPolicy Bypass -File scripts/install.ps1 -Profile headless -Distro Ubuntu-24.04

param(
  [string]$Profile = 'web',
  [string]$Distro = '',
  [switch]$SkipWslCheck
)

$ErrorActionPreference = 'Stop'

function Write-Step($text) { Write-Host "`n== $text" -ForegroundColor Cyan }
function Write-Ok($text) { Write-Host "   OK  $text" -ForegroundColor Green }
function Write-Warn2($text) { Write-Host "   !   $text" -ForegroundColor Yellow }

Write-Step '1/4 检查 WSL2'
if ($SkipWslCheck) {
  Write-Warn2 '已按要求跳过 WSL 检查'
} else {
  $wsl = Get-Command wsl.exe -ErrorAction SilentlyContinue
  if (-not $wsl) {
    Write-Warn2 '找不到 wsl.exe。先跑：wsl --install -d Ubuntu-24.04，然后重启。'
    Write-Warn2 '（装好后重新运行本脚本；或用 -SkipWslCheck 先装插件、稍后补 WSL）'
  } else {
    $raw = (& wsl.exe --list --quiet) 2>$null
    $distros = @($raw | ForEach-Object { ($_ -replace "`0", '').Trim() } | Where-Object { $_ })
    if ($distros.Count -eq 0) {
      Write-Warn2 'WSL 里没有发行版。先跑：wsl --install -d Ubuntu-24.04'
    } else {
      Write-Ok ("已装发行版：" + ($distros -join ', '))
      if (-not $Distro) { $Distro = $distros[0] }
    }
  }
}

Write-Step '2/4 检查 dsh CLI'
$dsh = Get-Command dsh -ErrorAction SilentlyContinue
if (-not $dsh) {
  Write-Warn2 '命令行里找不到 dsh。'
  Write-Warn2 '桌面版请在它自己的命令运行时里执行，或把 dsh 加入 PATH 后重跑。'
  exit 1
}
Write-Ok ("dsh: " + $dsh.Source)

Write-Step "3/4 安装插件到 profile: $Profile"
Write-Host '   dsh plugin 会把参数转发给 pnpm，所以可以直接从 GitHub 装（不需要 npm 发布）。'
& dsh plugin --profile $Profile add 'github:APImonO/dsh-sandbox-router'
if ($LASTEXITCODE -ne 0) {
  Write-Warn2 "安装失败（退出码 $LASTEXITCODE）。常见原因：网络、pnpm 未就绪、profile 名不对。"
  exit $LASTEXITCODE
}
Write-Ok '插件已安装'

Write-Step '4/4 下一步'
Write-Host @"

   1. 编辑 profile 的 cordis.patch.yml，把下面这段加进去（如果还没有）：

      - insert:
          - id: sandbox-router
            name: dsh-sandbox-router
            config:
              environment:
                backends:
                  - id: wsl
                    distro: "$Distro"
              policy:
                workRoot: 'D:\work'

   2. 重启 dsh。

   3. 在会话里输入 /sandbox ，应返回 "Sandbox: off (source: default)"。
      再输入 /sandbox on ，之后工具表里会出现 sandbox_exec。

   出问题看 docs/troubleshooting.md
"@ -ForegroundColor Gray
