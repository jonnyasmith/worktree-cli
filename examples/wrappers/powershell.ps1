function wt {
  param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $Args
  )

  $exe = (Get-Command wt -CommandType Application).Source

  # Only intercept remove when targets are named: capturing stdout for
  # --json would stop the interactive picker from drawing (ADR 0001).
  $positionals = @()
  $skipNext = $false
  foreach ($arg in $Args) {
    if ($skipNext) { $skipNext = $false; continue }
    if ($arg -eq '--repo') { $skipNext = $true; continue }
    if ($arg -like '--*') { continue }
    $positionals += $arg
  }
  $command = if ($positionals.Count -gt 0) { $positionals[0] } else { '' }
  if ($command -eq 'remove' -and $positionals.Count -lt 2) {
    & $exe @Args
    return $LASTEXITCODE
  }

  $json = & $exe @Args --json
  $rc = $LASTEXITCODE
  if ($rc -ne 0 -and $command -ne 'remove') {
    $json | Write-Error
    return $rc
  }

  $result = $json | ConvertFrom-Json
  if ($result.command -eq 'create' -and $result.ok) {
    Set-Location -LiteralPath $result.createdPath
  }
  elseif ($result.command -eq 'remove' -and $result.returnPath) {
    # Rescue the shell if its directory was just removed — even on a
    # partial failure the current worktree may be among the removed.
    if (-not (Test-Path -LiteralPath (Get-Location).Path)) {
      Set-Location -LiteralPath $result.returnPath
    }
  }

  if ($result.message) {
    if ($rc -ne 0) {
      [Console]::Error.WriteLine($result.message)
    }
    else {
      Write-Output $result.message
    }
  }
  return $rc
}

Set-Alias worktree wt
