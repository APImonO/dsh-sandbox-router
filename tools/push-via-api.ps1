# Push the working tree to GitHub through the REST API.
#
# Why this exists: some networks/machines cannot use `git push` over HTTPS
# (github.com:443 blocked, or the process sandbox forbids the named pipes git's
# helper needs) while `gh` and api.github.com keep working. GitHub's Git Data
# API can create the same commit over HTTPS to api.github.com.
#
# Requirements: `gh` installed and authenticated (`gh auth status`).
# Usage:
#   powershell -NoProfile -File tools/push-via-api.ps1 -Repo owner/name [-Branch main] [-Message "msg"]

param(
  [Parameter(Mandatory = $true)][string]$Repo,
  [string]$Branch = 'main',
  [string]$Message = 'chore: update from working tree',
  [string]$Root = ''
)

$ErrorActionPreference = 'Stop'
if (-not $Root) { $Root = Split-Path -Parent (Split-Path -Parent $PSCommandPath) }

$work = Join-Path ([System.IO.Path]::GetTempPath()) ("dsh-push-" + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $work | Out-Null
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)

function Write-Json([string]$path, [string]$text) { [System.IO.File]::WriteAllText($path, $text, $utf8NoBom) }

function Invoke-Gh {
  param([string]$Method, [string]$Path, [string]$BodyFile, [string]$OutFile)
  $argLine = "api --method $Method $Path"
  if ($BodyFile) { $argLine += " --input `"$BodyFile`"" }
  cmd.exe /c "gh $argLine > `"$OutFile`" 2>`"$OutFile.err`"" | Out-Null
  $raw = if (Test-Path $OutFile) { [System.IO.File]::ReadAllText($OutFile) } else { '' }
  if (-not $raw.Trim()) {
    $err = if (Test-Path "$OutFile.err") { [System.IO.File]::ReadAllText("$OutFile.err") } else { '' }
    throw "empty response for $Method $Path :: $err"
  }
  return ($raw | ConvertFrom-Json)
}

$files = Get-ChildItem $Root -Recurse -File -Force |
  Where-Object {
    $_.FullName -notmatch '\\\.git\\' -and
    $_.FullName -notmatch '\\node_modules\\' -and
    $_.Name -notmatch '\.tgz$'
  } |
  ForEach-Object { [pscustomobject]@{ rel = ($_.FullName.Substring($Root.Length + 1) -replace '\\', '/'); full = $_.FullName } }
"files: $($files.Count)"

$ref = Invoke-Gh -Method 'GET' -Path "repos/$Repo/git/ref/heads/$Branch" -OutFile (Join-Path $work 'ref.out')
$parent = $ref.object.sha
$parentInfo = Invoke-Gh -Method 'GET' -Path "repos/$Repo/git/commits/$parent" -OutFile (Join-Path $work 'parent.out')
"parent: $($parent.Substring(0,8))"

$entries = @()
foreach ($f in $files) {
  $entries += @{ path = $f.rel; mode = '100644'; type = 'blob'; content = [System.IO.File]::ReadAllText($f.full) }
}
$treeBody = @{ base_tree = $parentInfo.tree.sha; tree = $entries } | ConvertTo-Json -Depth 8 -Compress
$tf = Join-Path $work 'tree.json'; Write-Json $tf $treeBody
$tree = Invoke-Gh -Method 'POST' -Path "repos/$Repo/git/trees" -BodyFile $tf -OutFile (Join-Path $work 'tree.out')
"tree: $($tree.sha.Substring(0,8))"

$commitBody = @{ message = $Message; tree = $tree.sha; parents = @($parent) } | ConvertTo-Json -Depth 4 -Compress
$cf = Join-Path $work 'commit.json'; Write-Json $cf $commitBody
$commit = Invoke-Gh -Method 'POST' -Path "repos/$Repo/git/commits" -BodyFile $cf -OutFile (Join-Path $work 'commit.out')
"commit: $($commit.sha.Substring(0,8))"

$refBody = @{ sha = $commit.sha; force = $false } | ConvertTo-Json -Compress
$rf = Join-Path $work 'ref.json'; Write-Json $rf $refBody
$updated = Invoke-Gh -Method 'PATCH' -Path "repos/$Repo/git/refs/heads/$Branch" -BodyFile $rf -OutFile (Join-Path $work 'ref.out')
"pushed -> $($updated.object.sha.Substring(0,8))"
Remove-Item $work -Recurse -Force -ErrorAction SilentlyContinue
