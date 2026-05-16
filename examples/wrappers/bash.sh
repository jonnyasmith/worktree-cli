#!/usr/bin/env bash
wt() {
  local output rc subcommand created_path message arg

  if [ "$#" -eq 0 ]; then
    command wt
    return $?
  fi

  for arg in "$@"; do
    if [ "$arg" = "--json" ]; then
      command wt "$@"
      return $?
    fi
  done

  case "$1" in
    --help|-h|list|ls|setup)
      command wt "$@"
      return $?
      ;;
  esac

  output="$(command wt "$@" --json)"
  rc=$?
  if [ $rc -ne 0 ]; then
    printf '%s\n' "$output" >&2
    return $rc
  fi

  subcommand="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.command ?? "");')"
  message="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.message ?? "");')"
  if [ "$subcommand" = "create" ]; then
    created_path="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.createdPath ?? "");')"
    cd "$created_path" || return $?
  fi

  if [ -n "$message" ]; then
    printf '%s\n' "$message"
  fi
}

worktree() {
  wt "$@"
}
