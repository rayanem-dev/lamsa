#!/bin/sh
# Tous les tests, chacun sur une base de TEST remise à vide. RAZ = commande qui vide la base.
set -e
cd "$(dirname "$0")/.."
: "${RAZ:?définir RAZ, la commande qui vide la base de test}"
export LAMSA_DATA_DIR="${LAMSA_DATA_DIR:-$(mktemp -d)}"
node tests/android.test.js
node tests/deploiement.test.js
for t in api console agenda gestion ecrans; do sh -c "$RAZ"; node tests/$t.test.js; done
