$hostsPath = "$env:SystemRoot\System32\drivers\etc\hosts"
$line = "127.0.0.1 api.atrium.dev"
$content = Get-Content -Path $hostsPath -Raw -ErrorAction Stop
if ($content -notmatch '(?m)^\s*127\.0\.0\.1\s+.*\bapi\.atrium\.dev\b') {
  Add-Content -Path $hostsPath -Value "`r`n$line"
  Write-Host "Added: $line"
} else {
  Write-Host "Already present: api.atrium.dev"
}
Get-Content $hostsPath | Select-String "atrium"
