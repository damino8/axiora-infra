# Axiora : industrialisation cloud d'une plateforme e-commerce

Axiora est une plateforme e-commerce multi-boutiques avec des fonctions d'IA générative (descriptions produit, images, agent conseiller). Ce dépôt regroupe la partie infrastructure : conteneurisation, intégration et livraison continues, orchestration Kubernetes, infrastructure as code, autoscaling, supervision et traitement asynchrone des tâches IA.

Le code applicatif (React, Supabase, paiements) se trouve dans un dépôt privé. Ici figurent les éléments d'infrastructure, les scripts de test et les mesures.

Auteur : Amine Allah Ameur

## Périmètre

| Couche | Choix |
|---|---|
| Frontend | SPA React/Vite servie par Nginx sans privilèges, image multi-stage |
| Backend | Supabase (Postgres, Auth, Edge Functions), appels OpenAI côté serveur uniquement |
| Orchestration | Kubernetes (k3s via k3d, 1 serveur et 2 agents), Ingress Traefik |
| Infrastructure as code | Terraform, provider `kubernetes` |
| CI/CD | GitHub Actions : tests, build, analyse Trivy, publication sur GHCR |
| Autoscaling | HPA sur la CPU pour le web, KEDA sur la longueur de file pour les workers |
| Traitement IA | API de file, Redis, workers conteneurisés |
| Supervision | kube-prometheus-stack (Prometheus, Grafana) |
| Charge | k6 |

## Architecture

```mermaid
flowchart LR
  subgraph Livraison
    GH[GitHub Actions] --> G[GHCR]
    TF[Terraform]
  end
  subgraph Cluster[Cluster Kubernetes]
    I[Ingress Traefik] --> W[web : Nginx + SPA<br/>HPA 2 à 6]
    I --> A[queue-api<br/>validation, quotas]
    A --> R[(Redis)]
    R --> K[workers<br/>KEDA 1 à 8]
    M[Prometheus / Grafana]
  end
  U[Client] --> I
  W --> S[(Supabase)]
  S --> O[API OpenAI]
  TF -. déploie .-> Cluster
  G -. image .-> Cluster
  M -. métriques .-> W
  M -. métriques .-> K
```

Le frontend est sans état et peut être répliqué librement. Les tâches IA, longues et coûteuses, ne passent pas par le chemin de requête du site : l'API de file valide la demande, applique le quota de l'utilisateur et l'enfile, puis des workers la traitent à leur rythme.

## Décisions d'architecture

Les choix et leurs alternatives sont consignés dans `docs/adr/` :

1. Cluster local k3d plutôt qu'un serveur distant
2. Image Nginx sans privilèges, build multi-stage
3. HPA et Terraform : `ignore_changes` sur le nombre de réplicas
4. File d'attente et workers pour les tâches IA
5. KEDA plutôt qu'un HPA sur CPU pour les workers

## Mesures

Toutes les mesures ont été réalisées sur une seule machine (générateur de charge, cluster et navigateur partagent les mêmes ressources). Elles servent à comparer des configurations entre elles, pas à dimensionner une production. Les bruts se trouvent dans `docs/evidence/`.

**Image du frontend (Trivy, sévérités HIGH et CRITICAL)**

| Étape | Vulnérabilités |
|---|---|
| Image de base telle que publiée | 20 (5 critiques, 15 élevées) |
| Après `apk upgrade` dans le stage final | 6 (4 critiques, 2 élevées), toutes dans nginx |

Les six restantes ont un correctif amont (nginx 1.30.7) absent de l'image au moment du scan. Elles concernent le proxy mail, HTTP/2, HTTP/3, TLS et le resolver, fonctionnalités non activées dans `nginx/default.conf` (vérifié par recherche dans le fichier). Le TLS est destiné à être terminé en amont. Le scan est rejoué à chaque exécution du pipeline.

**Charge sur le frontend (k6, requêtes vers `/` uniquement)**

| Scénario | Utilisateurs virtuels | Requêtes | Débit | Erreurs | Latence p95 |
|---|---|---|---|---|---|
| Nominal, 2 réplicas | 100 | 5 418 | 45 req/s | 0 % | 3,14 ms |
| Nominal, 4 réplicas | 100 | 5 418 | 45 req/s | 0 % | 3,10 ms |
| Stress, sans temps de pause | 300 | 873 105 | 7 276 req/s | 0 % | 58,2 ms |

Les résultats à 2 et 4 réplicas sont équivalents : à cette charge, le service statique n'est pas le facteur limitant. Les réplicas supplémentaires apportent de la tolérance aux pannes, pas de gain de latence.

**Autoscaling du frontend (HPA)**

Sous le test de stress, le déploiement passe de 2 à 4 puis 6 réplicas en moins d'une minute, et revient à 2 environ cinq minutes après la fin de la charge (fenêtre de stabilisation par défaut). Pour la démonstration, la cible CPU a été abaissée à 10 % car Nginx consomme très peu de CPU. Le manifeste versionné conserve 50 %.

**File d'attente et workers (génération simulée : 3 s par tâche, 20 % d'échecs, 3 tentatives, backoff exponentiel)**

| Workers | Tâches | Acceptation par l'API | Traitement total | Tâches abouties | Reprises |
|---|---|---|---|---|---|
| 1 | 40 | < 1 s | 172 s | 40 | 11 |
| 4 | 40 | < 1 s | 59 s | 40 | 16 |

Le gain est d'un facteur 2,9 et non 4 : les reprises avec backoff et la dernière vague incomplète allongent la fin du traitement. Le nombre de reprises varie d'un essai à l'autre car les échecs sont tirés au hasard.

Le quota par utilisateur (20 demandes par jour) renvoie HTTP 429 à partir de la 21e demande. KEDA fait varier les workers de 1 à 8 (seuil : 5 tâches en attente par worker) et les ramène à 1 quand la file est vide.

## Captures

| Cluster | Autoscaling HPA |
|---|---|
| ![Cluster](docs/screenshots/cluster.png) | ![HPA](docs/screenshots/hpa.png) |

| Autoscaling KEDA | Supervision |
|---|---|
| ![KEDA](docs/screenshots/keda.png) | ![Grafana](docs/screenshots/grafana.png) |

## Reproduire

Prérequis : Docker, `k3d`, `kubectl`, `helm`, `terraform`.

L'image `axiora-web` est construite depuis le dépôt privé ; le `Dockerfile` présent ici sert de référence. La partie file d'attente est entièrement reproductible depuis ce dépôt.

```bash
k3d cluster create axiora --agents 2 -p "8082:80@loadbalancer"

# File d'attente
docker build -t axiora-queue:local services/queue
k3d image import axiora-queue:local -c axiora
kubectl create namespace axiora
kubectl apply -f k8s/queue/redis.yaml -f k8s/queue/api.yaml -f k8s/queue/worker.yaml

# KEDA
helm repo add kedacore https://kedacore.github.io/charts
helm install keda kedacore/keda --namespace keda --create-namespace --wait
kubectl apply -f k8s/queue/keda.yaml

# Mesure du traitement
kubectl port-forward -n axiora svc/queue-api 4000:4000 &
./scripts/queue-bench.sh 1 40
./scripts/queue-bench.sh 4 40
```

Avec l'image web disponible localement :

```bash
k3d image import axiora-web:local -c axiora
terraform -chdir=infra/terraform init
terraform -chdir=infra/terraform apply
kubectl apply -f k8s/hpa.yaml
k6 run loadtest/web.js
```

## Sécurité

- Aucun secret dans le dépôt ni dans l'image. Seules des valeurs publiques sont compilées dans le bundle frontend ; une recherche de motifs de clés dans l'image publiée ne retourne rien.
- Les clés OpenAI, Paddle et la clé `service_role` n'existent que côté serveur.
- Conteneurs sans privilèges, capacités Linux supprimées, limites de CPU et de mémoire.
- Durcissement des pods : Trivy config signalait 12 problèmes (6 HIGH, 6 MEDIUM) sur les manifestes ; après ajout de `readOnlyRootFilesystem`, `seccompProfile: RuntimeDefault`, `runAsNonRoot` et suppression des capacités, le scan n'en signale plus. Vérifié : écriture refusée sur le système de fichiers racine. Rapports dans `docs/evidence/security/`.
- Isolation réseau : NetworkPolicies (refus par défaut en entrée, Redis accessible uniquement depuis queue-api et les workers). Vérifié : un pod non autorisé est bloqué, un pod autorisé se connecte (`docs/evidence/security/netpol-test.txt`). Limites : pas de politique de sortie (egress), et les services web et queue-api acceptent toute source.
- API de file authentifiée : jeton signé (HMAC-SHA256) obligatoire, identité lue dans le jeton et non dans le corps, quota par identité, limite de débit par IP, corps limité à 4 Ko, jobs lisibles par leur seul propriétaire. Avant : 25 requêtes avec 25 identités fictives passaient toutes ; après : 401 sans jeton valide, 429 au-delà du quota (`docs/evidence/security/`). Limites : jeton simulé (en production, JWT Supabase vérifié avec la clé publique), pas de TLS en local, limite par IP faussée derrière un proxy.
- Image de la file d'attente : premier scan Trivy à 6 vulnérabilités HIGH, toutes dans le npm embarqué par l'image de base (aucune dans les dépendances applicatives). Correction par build multi-stage, npm absent de l'image finale : 0 vulnérabilité HIGH ou CRITICAL. SBOM CycloneDX versionné. Rapports dans `docs/evidence/security/`.
- Intégrité des images : l'image de la file est signée avec Cosign (clé publique `cosign.pub`), la vérification réussit sur l'image signée et échoue sur une image non signée (`docs/evidence/security/cosign-test.txt`). La signature porte sur le digest, pas sur le tag. Limites : clé gérée localement, pas encore de politique d'admission (Kyverno) dans le cluster.
- Le pipeline exécute les tests, un audit des dépendances de production et l'analyse Trivy avant toute publication d'image.

## Limites connues

- Environnement local : pas de haute disponibilité réelle, pas d'accès public permanent, pas de TLS.
- La génération d'images dans la file est simulée. Une version réelle appellerait l'API de génération, avec les clés dans un Secret Kubernetes et un plafonnement du débit conforme aux limites du fournisseur, ce qui borne le nombre utile de workers.
- Redis n'est pas persistant et les tâches n'ont pas d'accusé de réception : une tâche en cours peut être perdue si un worker est supprimé.
- La file n'est pas reliée au frontend ni à Supabase (statuts, décompte des crédits).
- Les tests de charge ne couvrent ni Supabase ni OpenAI.
- Les images ne sont pas déployées automatiquement sur le cluster : la CI publie sur GHCR, le cluster utilise des images importées localement.

## Évolutions envisagées

- Redis Streams avec groupes de consommateurs et acquittement, stockage persistant.
- Migration vers un serveur distant par changement de fournisseur Terraform, domaine et certificats automatisés (cert-manager).
- Déploiement continu depuis GHCR, Secrets chiffrés, Alertmanager.
- Exposition des métriques de file à Prometheus et alertes sur le temps d'attente.
