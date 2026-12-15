#!/bin/sh
set -eu
cd "$(dirname "$0")"
npm --prefix frontend ci
npm --prefix frontend run build
mvn -f backend/pom.xml clean package
npm --prefix frontend run offline
npm --prefix frontend test
