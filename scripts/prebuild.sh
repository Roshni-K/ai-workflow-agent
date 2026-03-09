#!/bin/sh

# For staging/non-production builds, use .env.staging instead of .env.production
if test "$BUILD_ENV_VAL" = "non-production"
  then
    rm -f ./.env.production
    mv ./.env.staging ./.env.production
  fi