#!/bin/zsh
cd "${0:A:h}"
if [[ ! -f backend/target/isecure.jar ]]; then
  echo "Build I Secure first using the steps in README.md."
  exit 1
fi
echo "Open http://127.0.0.1:8765 in your browser. Press Control-C to stop."
exec java -jar backend/target/isecure.jar
