#!/usr/bin/env bash
set -e

DIR="$( dirname -- "$( readlink -f -- "$0"; )"; )"

pushd "$DIR/.."

  source ./docker/parse-args-and-config.sh

  echo "Building ${NAME}:${VERSION}-${DEPLOYMENT}"

  set -ex

  ./docker/onlyDependencies.js --exclude '^@live-change/' > package-deps-vendor.json
  ./docker/onlyDependencies.js > package-deps.json

  docker build \
    -t ${NAME}:${VERSION}-${DEPLOYMENT}\
    -t ${NAME}:${DEPLOYMENT}\
    -t ${REPO}/${NAME}:${VERSION}-${DEPLOYMENT}\
    -t ${REPO}/${NAME}:${DEPLOYMENT}\
    --secret id=npmrc,src=$HOME/.npmrc\
    --build-arg VERSION=${VERSION}-${DEPLOYMENT}\
    --build-arg BASE_HREF=${BASE_HREF}\
    .

  docker push ${REPO}/${NAME}:${VERSION}-${DEPLOYMENT}
  docker push ${REPO}/${NAME}:${DEPLOYMENT}

  set +x

  echo "Done building ${NAME}:${VERSION}-${DEPLOYMENT}"

popd
