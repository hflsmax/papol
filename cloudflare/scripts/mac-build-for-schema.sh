#!/usr/bin/env bash
# Before production takes a schema, the Mac build that speaks it is out.
#
#   cloudflare/scripts/mac-build-for-schema.sh
#
# The Worker answers 426 to any desktop build compiled for another
# `schema_version` (docs/client-compatibility-gate.md) and sends its user to
# the newest release. So a deploy that moves the number while the newest
# release is still the old build leaves every Mac user with a panel that
# says "download" and a download that is told the same thing.
#
# This is run by the production deploy before it touches anything. It reads
# the schema of this checkout and the schema of the commit the latest
# release was tagged at. Equal, and there is nothing to do. Otherwise it
# asks the Papol macOS workflow for a patch release of main (unless one for
# this schema is already running), and waits until that release is
# published. A release that fails stops the deploy: production stays on the
# schema the installed builds speak.
#
# Nothing is remembered between runs: the releases and their tags are the
# record, so a deploy that was started by hand, retried, or queued behind
# another reaches the same answer.
#
# Needs gh with a token that may read the repository and write Actions
# (GH_TOKEN), jq, and GITHUB_REPOSITORY. WAIT_MINUTES (90) bounds the wait,
# POLL_SECONDS (30) spaces the questions.
set -euo pipefail

REPO=${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}
WORKFLOW=desktop-macos.yml
REGISTRY=schema/sync_registry.json
# What desktop-macos.yml calls a run that will publish (its run-name).
RELEASE_TITLE="Release Papol macOS"
WAIT_MINUTES=${WAIT_MINUTES:-90}
POLL_SECONDS=${POLL_SECONDS:-30}

say() { printf '%s\n' "$*"; }
die() { printf '::error::%s\n' "$*"; exit 1; }

# The schema a commit, branch or tag was written for. Fails when GitHub
# does not answer, so a hiccup is never read as "a different schema".
schema_at() {
  gh api -H 'Accept: application/vnd.github.raw' \
    "repos/$REPO/contents/$REGISTRY?ref=$1" | jq -er '.schema_version'
}

# The latest release's tag; empty when nothing has been released yet.
latest_tag() {
  local out
  if out=$(gh api "repos/$REPO/releases/latest" --jq '.tag_name' 2>&1); then
    printf '%s\n' "$out"
  elif grep -q '404' <<<"$out"; then
    printf '\n'
  else
    printf '%s\n' "$out" >&2
    return 1
  fi
}

# Whether the latest release is a build for schema $1. Prints what it found.
released() {
  local tag schema
  tag=$(latest_tag) || return 2
  [ -n "$tag" ] || { say "nothing has been released yet"; return 1; }
  schema=$(schema_at "$tag") || return 2
  say "the latest release, $tag, is a build for schema $schema"
  [ "$schema" = "$1" ]
}

# As `released`, but GitHub failing to answer is asked again, a few times.
released_for_sure() {
  local status attempt
  for attempt in 1 2 3 4 5; do
    status=0
    released "$1" || status=$?
    [ "$status" -eq 2 ] || return "$status"
    sleep "$POLL_SECONDS"
  done
  die "GitHub would not say what the latest release is"
}

# The releasing runs that are not finished, newest first: "id sha" lines.
running_releases() {
  gh api "repos/$REPO/actions/workflows/$WORKFLOW/runs?event=workflow_dispatch&per_page=30" \
    --jq ".workflow_runs[] | select(.status != \"completed\")
          | select(.display_title | startswith(\"$RELEASE_TITLE\"))
          | \"\(.id) \(.head_sha)\""
}

want=$(jq -er '.schema_version' "$REGISTRY")
say "this revision is schema $want"

if released_for_sure "$want"; then
  say "Mac users already have a build for it"
  exit 0
fi

# A release for this schema may already be on its way: an earlier deploy
# asked, or somebody ran ./deploy.sh macos release.
run=
while read -r id sha; do
  [ -n "$id" ] || continue
  if [ "$(schema_at "$sha")" = "$want" ]; then run=$id; break; fi
done < <(running_releases)

if [ -n "$run" ]; then
  say "a release for schema $want is already running"
else
  # A release is cut from main. If main has since moved to another schema,
  # the build it makes is not this revision's, and main's own deploy will
  # bring both across together.
  main=$(schema_at main)
  [ "$main" = "$want" ] \
    || die "main is on schema $main, this revision on $want: left to main's own deploy"
  started=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  say "asking the Papol macOS workflow for a patch release of main"
  gh api -X POST "repos/$REPO/actions/workflows/$WORKFLOW/dispatches" \
    -f ref=main -f 'inputs[release]=patch' >/dev/null
  for _ in $(seq 30); do
    run=$(gh api "repos/$REPO/actions/workflows/$WORKFLOW/runs?event=workflow_dispatch&per_page=10" \
      --jq "[.workflow_runs[] | select(.created_at >= \"$started\")] | last | .id // empty") || run=
    [ -n "$run" ] && break
    sleep 2
  done
  [ -n "$run" ] || die "the release run did not appear; look in the Actions tab"
fi
say "https://github.com/$REPO/actions/runs/$run"

# The release is the thing waited for, not the run: it is published by the
# run's last step, and it is what a Mac user is sent to.
deadline=$((SECONDS + WAIT_MINUTES * 60))
finished=0
while [ "$SECONDS" -lt "$deadline" ]; do
  sleep "$POLL_SECONDS"
  status=0
  released "$want" >/dev/null || status=$?
  if [ "$status" -eq 0 ]; then
    released "$want" || true
    say "Mac users have a build for schema $want; production can take it"
    exit 0
  fi
  state=$(gh api "repos/$REPO/actions/runs/$run" --jq '"\(.status) \(.conclusion)"') || continue
  case "$state" in
    "completed success")
      # Published a moment ago; give the releases list a few rounds.
      finished=$((finished + 1))
      [ "$finished" -lt 5 ] || die "the release run passed but the latest release is not a build for schema $want"
      ;;
    completed*)
      die "the Mac release failed (${state#completed }), so production keeps its schema: fix it, release (./deploy.sh macos release), and run this deploy again"
      ;;
  esac
done
die "no Mac release for schema $want after $WAIT_MINUTES minutes"
