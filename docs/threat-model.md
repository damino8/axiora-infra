# Modèle de menaces (STRIDE, simplifié)

| Actif / flux | Menace | Mesure en place | Risque résiduel |
|---|---|---|---|
| API de file | Usurpation d'identité, contournement du quota | Jeton signé HMAC, identité lue dans le jeton, quota et limite de débit | Jeton simulé ; JWT Supabase en production |
| API de file | Déni de service | Limite de débit par IP, corps limité à 4 Ko | Limite par IP faussée derrière un proxy |
| Redis | Accès latéral depuis un pod compromis | NetworkPolicies : accès limité à queue-api et workers | Pas de règles de sortie (egress) |
| Pods | Élévation de privilèges | Non-root, système de fichiers en lecture seule, seccomp, capacités retirées | Aucun connu |
| Images | Composants vulnérables, image altérée | Trivy en CI, npm retiré du runtime, SBOM, signature Cosign | Pas d'admission contrôlée dans le cluster |
| Secrets | Fuite de clés | Aucun secret dans Git, Secret Kubernetes, push protection | Secrets non chiffrés au repos (Sealed Secrets à ajouter) |
| Données | Redis non persistant | Documenté | Perte de tâches si redémarrage |
