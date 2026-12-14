$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$target = (Get-Location).Path
if (!(Test-Path (Join-Path $target 'package.json')) -or !(Test-Path (Join-Path $target 'src/main.js'))) {
  throw 'Run this script from the root folder of your existing wolf project (the folder containing package.json and src/main.js).'
}
New-Item -ItemType Directory -Force -Path (Join-Path $target 'src'),(Join-Path $target 'tests') | Out-Null
Copy-Item (Join-Path $root 'src/digit-engine.js') (Join-Path $target 'src/digit-engine.js') -Force
Copy-Item (Join-Path $root 'src/digits-pro.js') (Join-Path $target 'src/digits-pro.js') -Force
Copy-Item (Join-Path $root 'tests/digits.test.mjs') (Join-Path $target 'tests/digits.test.mjs') -Force
$main = Join-Path $target 'src/main.js'
$content = Get-Content $main -Raw
if ($content -notmatch 'digits-pro\.js') {
  if ($content -notmatch 'import ["'']\./digits\.js["''];') { throw 'Could not find the existing import for ./digits.js; no changes were made to main.js.' }
  $content = [regex]::Replace($content, '(import ["'']\./digits\.js["''];)', '$1' + "`r`nimport './digits-pro.js';", 1)
  Set-Content -Path $main -Value $content -Encoding utf8
}
Write-Host 'Digit Intelligence Lab update installed.' -ForegroundColor Green
Write-Host 'Next run: npm test, then npm run build.'
