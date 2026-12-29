# frontend-template Docker image

The production image installs Node packages in two Yarn layers so a LiveChange bump does not reinstall Vue, PrimeVue and the rest of the app dependencies.

## Layers

1. Vendor: everything except `@live-change/*`
2. Full `package.json` dependencies, which adds `@live-change/*` on top of the vendor `node_modules`
3. App code (`front`, `server`, …) and `npm run build`

Source of versions is still `package.json`. Yarn, syncpack and ncu stay the place to change versions. The Docker files only split that list.

## Generating the layer files

From the frontend-template root:

```bash
./docker/onlyDependencies.js --exclude '^@live-change/' > package-deps-vendor.json
./docker/onlyDependencies.js > package-deps.json
```

`--include REGEX` keeps matching package names. `--exclude REGEX` drops matching names. Both can be used together. The second file must be the full dependency list, not `--include '^@live-change/'` alone — Yarn would treat vendor packages as extra and remove them.

Both generated files are gitignored.

## Local build

Needs Docker BuildKit and `$HOME/.npmrc` for private packages:

```bash
./docker/onlyDependencies.js --exclude '^@live-change/' > package-deps-vendor.json
./docker/onlyDependencies.js > package-deps.json
DOCKER_BUILDKIT=1 docker build \
  --secret id=npmrc,src=$HOME/.npmrc \
  --build-arg VERSION=local \
  -t frontend-template:local \
  .
```

Do not push from this check. `docker/build-docker-and-upload.sh` still tags and pushes to the registry.

A LiveChange version bump should reuse the vendor Yarn layer and rebuild from the second `yarn install`. A change only in `front/` or `server/` should reuse both Yarn layers.
