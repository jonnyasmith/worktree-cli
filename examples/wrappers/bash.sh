#!/usr/bin/env bash
worktree() {
  local output status command created_path

  output="$(wt "$@" --json)"
  status=$?
  if [ $status -ne 0 ]; then
    printf '%s\n' "$output" >&2
    return $status
  fi

  command="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.command ?? "");')"
  if [ "$command" = "create" ]; then
    created_path="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.createdPath ?? "");')"
    cd "$created_path" || return $?
  fi
}
