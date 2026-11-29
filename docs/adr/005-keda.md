# ADR-005 : KEDA plutôt qu'un HPA sur CPU pour les workers

## Contexte
Un worker en attente d'une API externe consomme peu de CPU ; un HPA sur CPU ne perçoit pas la charge.

## Décision
KEDA avec déclencheur Redis (5 tâches par worker), de 1 à 8 réplicas.

## Conséquences
Montée rapide selon la file, retour à 1 quand elle est vide. Ajoute l'opérateur KEDA au cluster.
