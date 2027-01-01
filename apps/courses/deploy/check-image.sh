#!/usr/bin/env bash
# Builds the image, and checks that Courses runs in it the way Kubernetes runs it, and commits what changes.
set -euo pipefail

cd "$(dirname "$0")/../../.."
image=courses:check
container="courses-check-$$"
volume="$container"
trap 'docker rm --force "$container" >/dev/null 2>&1 || true; docker volume rm "$volume" >/dev/null 2>&1 || true' EXIT

docker build --platform linux/amd64 --file apps/courses/Dockerfile --tag "$image" .
docker volume create "$volume" >/dev/null

# A course, in a clone of a repository that stands in for the one on GitHub.
docker run --rm --interactive --volume "$volume:/data" --env HOME=/tmp "$image" bash -s <<'SETUP'
set -euo pipefail
ssh -V 2>/dev/null
git config --global user.name check
git config --global user.email check@example.com
git config --global init.defaultBranch main
git init --quiet --bare /data/remote.git
git clone --quiet /data/remote.git /data/courses 2>/dev/null
cd /data/courses
mkdir -p databases/sources
cat >databases/course.json <<'COURSE'
{
  "title": "Databases",
  "mission": "Find out why a query is slow, and fix it.",
  "topics": [{ "id": "indexes", "title": "Indexes", "question": "Why is this query slow?", "requires": [] }]
}
COURSE
echo "Indexes." >databases/sources/scope.md
git add --all
git commit --quiet --message "Add a course"
git push --quiet --set-upstream origin main
echo "An edit by hand." >>databases/sources/scope.md
SETUP

docker run --detach --name "$container" --read-only --tmpfs /tmp --cap-drop ALL \
  --env HOME=/tmp --env COURSES_SYNC=true \
  --env GIT_AUTHOR_NAME=check --env GIT_AUTHOR_EMAIL=check@example.com \
  --env GIT_COMMITTER_NAME=check --env GIT_COMMITTER_EMAIL=check@example.com \
  --volume "$volume:/data" --publish 127.0.0.1::3790 "$image" >/dev/null
url="http://$(docker port "$container" 3790/tcp)"

pushed() { docker exec "$container" git --git-dir /data/remote.git log --format=%s main | grep --quiet --line-regexp "Edit files by hand"; }
for _ in $(seq 30); do
  if curl --silent --fail "$url/api/courses" | grep --quiet Databases && pushed; then
    works=true
    break
  fi
  sleep 1
done
if [ "${works:-}" != true ]; then
  docker logs "$container" >&2
  echo "Courses does not answer, or does not push." >&2
  exit 1
fi
curl --silent --fail --output /dev/null "$url/"

docker stop --time 20 "$container" >/dev/null
code="$(docker inspect --format '{{.State.ExitCode}}' "$container")"
# 130 is how Node exits when Effect has shut everything down.
if [ "$code" != 130 ] && [ "$code" != 0 ]; then
  echo "Courses stopped with code $code instead of shutting down." >&2
  exit 1
fi
echo "The image works, and commits and pushes changes."
