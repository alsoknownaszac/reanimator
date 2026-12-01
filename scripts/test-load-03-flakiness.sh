#!/bin/bash
PASS=0
FAIL=0

for i in {1..20}; do
  echo -n "Run $i/20: "
  if npx vitest run test/flow/load.test.ts -t "TC-LOAD-03" > /tmp/load-03-$i.log 2>&1; then
    echo "✓ PASS"
    ((PASS++))
  else
    echo "✗ FAIL"
    ((FAIL++))
  fi
done

echo ""
echo "Results: $PASS/20 passed, $FAIL/20 failed"

if [ $FAIL -gt 0 ]; then
  echo ""
  echo "First failure log:"
  for i in {1..20}; do
    if ! grep -q "Test Files.*passed" /tmp/load-03-$i.log 2>/dev/null; then
      tail -30 /tmp/load-03-$i.log
      break
    fi
  done
fi
