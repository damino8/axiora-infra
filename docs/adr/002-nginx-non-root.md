# ADR-002 : image Nginx sans privilèges, build multi-stage

## Contexte
Le frontend est une SPA statique.

## Décision
Build Node en multi-stage, exécution sur `nginx-unprivileged` (port 8080), `apk upgrade` dans l'étage final, aucun fichier `.env` copié.

## Conséquences
Image réduite, surface d'attaque limitée. Trivy : 20 vulnérabilités avant correctif, 6 après (nginx, correctif amont non encore publié), risque résiduel documenté.
