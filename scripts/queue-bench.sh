#!/bin/bash
# Usage: ./scripts/queue-bench.sh <nb_workers> <nb_jobs>
W=${1:-1}; N=${2:-40}
kubectl scale deployment/queue-worker -n axiora --replicas=$W >/dev/null
kubectl rollout status deployment/queue-worker -n axiora >/dev/null
kubectl exec -n axiora deploy/redis -- redis-cli flushall >/dev/null
START=$(date +%s)
for i in $(seq 1 $N); do
  curl -s -o /dev/null -X POST localhost:4000/jobs -H 'Content-Type: application/json' \
    -d "{\"userId\":\"u$((i%10))\",\"prompt\":\"robe $i\"}"
done
ACCEPT=$(( $(date +%s) - START ))
while true; do
  S=$(curl -s localhost:4000/stats)
  DONE=$(echo "$S" | grep -o '"done":[0-9]*' | cut -d: -f2)
  FAILED=$(echo "$S" | grep -o '"failed":[0-9]*' | cut -d: -f2)
  [ $((DONE + FAILED)) -ge $N ] && break
  sleep 2
done
TOTAL=$(( $(date +%s) - START ))
echo "workers=$W jobs=$N acceptation_API=${ACCEPT}s traitement_total=${TOTAL}s stats=$S"
