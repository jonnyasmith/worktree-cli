#!/usr/bin/env bash
wt() {
  local output rc subcommand created_path message arg command_name skip_repo_value

  if [ "$#" -eq 0 ]; then
    command wt
    return $?
  fi

  command_name=""
  skip_repo_value=false
  for arg in "$@"; do
    if [ "$skip_repo_value" = true ]; then
      skip_repo_value=false
      continue
    fi

    case "$arg" in
      --json|--help|-h)
        command wt "$@"
        return $?
        ;;
      --repo)
        skip_repo_value=true
        ;;
      --repo=*)
        ;;
      *)
        if [ -z "$command_name" ]; then
          command_name="$arg"
        fi
        ;;
    esac
  done

  case "$command_name" in
    create|c)
      ;;
    setup|s|list|ls)
      command wt "$@"
      return $?
      ;;
    *)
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
