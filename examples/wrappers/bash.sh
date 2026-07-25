#!/usr/bin/env bash
wt() {
  local output rc subcommand created_path return_path message arg command_name skip_repo_value has_target

  if [ "$#" -eq 0 ]; then
    command wt
    return $?
  fi

  command_name=""
  skip_repo_value=false
  has_target=false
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
      --*)
        ;;
      *)
        if [ -z "$command_name" ]; then
          command_name="$arg"
        else
          has_target=true
        fi
        ;;
    esac
  done

  case "$command_name" in
    create|c)
      ;;
    remove)
      # Only intercept named targets: capturing stdout for --json would
      # stop the interactive picker from drawing (ADR 0001).
      if [ "$has_target" = false ]; then
        command wt "$@"
        return $?
      fi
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
  if [ $rc -ne 0 ] && [ "$command_name" != "remove" ]; then
    printf '%s\n' "$output" >&2
    return $rc
  fi

  subcommand="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.command ?? "");')"
  message="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.message ?? "");')"
  if [ "$subcommand" = "create" ] && [ $rc -eq 0 ]; then
    created_path="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.createdPath ?? "");')"
    cd "$created_path" || return $?
  elif [ "$subcommand" = "remove" ]; then
    # Rescue the shell if its directory was just removed — even on a
    # partial failure the current worktree may be among the removed.
    if [ ! -d "$PWD" ]; then
      return_path="$(printf '%s' "$output" | node -e 'const fs = require("node:fs"); const data = JSON.parse(fs.readFileSync(0, "utf8")); process.stdout.write(data.returnPath ?? "");')"
      if [ -n "$return_path" ]; then
        cd "$return_path" || return $?
      fi
    fi
  fi

  if [ -n "$message" ]; then
    if [ $rc -ne 0 ]; then
      printf '%s\n' "$message" >&2
    else
      printf '%s\n' "$message"
    fi
  fi
  return $rc
}

worktree() {
  wt "$@"
}
