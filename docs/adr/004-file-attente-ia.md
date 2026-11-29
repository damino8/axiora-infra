# ADR-004 : file d'attente et workers pour les tâches IA

## Contexte
Les Edge Functions appellent OpenAI directement : timeouts, pas de file, pas d'autoscaling paramétrable, exposition aux erreurs 429 en cas de pic.

## Décision
API de file (validation, quotas), Redis, workers conteneurisés (3 tentatives, backoff exponentiel). Génération simulée pour ne consommer aucun quota.

## Conséquences
Acceptation immédiate des demandes. Traitement de 40 tâches : 172 s avec 1 worker, 59 s avec 4. Limites : Redis non persistant, pas d'accusé de réception, non relié au frontend.
