# ADR-001 : cluster local k3d plutôt qu'un serveur distant

## Contexte
Les fournisseurs cloud (Hetzner, AWS, Oracle) exigent un moyen de paiement, même pour les offres gratuites. Aucun n'était disponible.

## Décision
Utiliser k3d (k3s dans Docker) avec trois nœuds sur la machine de développement.

## Alternatives écartées
- VPS Hetzner : meilleur choix pour une production, indisponible faute de paiement.
- Minikube : un seul nœud, moins représentatif d'un cluster réel.

## Conséquences
Kubernetes réel, multi-nœuds, coût nul. Pas de disponibilité continue. Manifestes et Terraform réutilisables sur un cluster distant.
