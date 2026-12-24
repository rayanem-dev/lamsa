#!/bin/sh
# Test de bout en bout de l'API sur une base de TEST (vidée). Variables : LAMSA_DB_DSN, LAMSA_DB_USER, LAMSA_DB_PASS.
cd "$(dirname "$0")/.." && exec node tests/api.test.js
