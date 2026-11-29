# Coûts et migration

## Situation actuelle
Cluster k3d, Docker, Terraform, Helm, k6, KEDA, Prometheus et Grafana : exécutés localement, sans coût. GitHub (dépôt, Actions, GHCR) : offre gratuite. Supabase et OpenAI : selon l'usage et le plan en vigueur.

## Migration
L'architecture reste identique ; seul l'hébergeur change (provider Terraform). Ordres de grandeur à vérifier chez les fournisseurs : un VPS unique avec k3s pour une démonstration, puis plusieurs nœuds et un plan Supabase payant, puis Redis persistant ou managé.

## Pilotage
Les montées en charge se décident sur des mesures : CPU, latence p95, longueur de file, taux d'erreurs 429.

## Coûts IA
Quota par utilisateur (HTTP 429 au-delà de 20 demandes par jour), file qui lisse les pics, plafond de dépense à définir côté fournisseur.
