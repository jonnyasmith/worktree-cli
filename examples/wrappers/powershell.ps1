function wt {
  param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]] $Args
  )

  $exe = (Get-Command wt -CommandType Application).Source
  $json = & $exe @Args --json
  if ($LASTEXITCODE -ne 0) {
    $json | Write-Error
    return $LASTEXITCODE
  }

  $result = $json | ConvertFrom-Json
  if ($result.command -eq 'create' -and $result.ok) {
    Set-Location -LiteralPath $result.createdPath
  }
}

Set-Alias worktree wt
