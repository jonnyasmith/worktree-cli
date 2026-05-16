function worktree {
  param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $Args
  )

  $json = & wt @Args --json
  if ($LASTEXITCODE -ne 0) {
    $json | Write-Error
    return $LASTEXITCODE
  }

  $result = $json | ConvertFrom-Json
  if ($result.command -eq 'create' -and $result.ok) {
    Set-Location -LiteralPath $result.createdPath
  }
}
