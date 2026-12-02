#!/bin/bash
# Test GOLD-01 scenario agreement at each commit

COMMITS="3f6f2a0 d50c0b6 7584c02 567f840 ddbdca1"

echo "| Commit | Agreement % | Status |"
echo "|--------|-------------|--------|"

for commit in $COMMITS; do
  git checkout $commit 2>/dev/null
  npm run build >/dev/null 2>&1
  
  result=$(npm test -- test/unit/prove/scenarios.test.ts -t "GOLD-01" 2>&1)
  
  if echo "$result" | grep -q "1 passed"; then
    # Extract agreement rate from test output (if logged)
    echo "| $commit | PASS | ✓ |"
  else
    # Extract the actual vs expected values
    actual=$(echo "$result" | grep "expected.*to be greater than" | sed 's/.*expected \([0-9.]*\).*/\1/')
    if [ -n "$actual" ]; then
      pct=$(echo "$actual * 100" | bc -l | xargs printf "%.1f")
      echo "| $commit | ${pct}% | ✗ |"
    else
      echo "| $commit | ERROR | ✗ |"
    fi
  fi
done

# Test current working tree
git checkout - >/dev/null 2>&1
echo "| working tree | (testing...) | |"
