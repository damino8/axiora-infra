# ADR-003 : nombre de réplicas laissé au HPA

## Contexte
Terraform déclare le déploiement ; le HPA modifie le nombre de réplicas.

## Décision
`lifecycle { ignore_changes = [spec[0].replicas] }` dans Terraform. HPA de 2 à 6 réplicas, cible CPU 50 %.

## Conséquences
Pas de conflit entre Terraform et l'autoscaler. La cible a été abaissée à 10 % pour la démonstration, Nginx consommant très peu de CPU.
