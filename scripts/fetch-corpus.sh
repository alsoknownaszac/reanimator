#!/bin/bash
set -e

# Corpus fetch script for Spike 01
# Downloads spreadsheets from Enron corpus (Nuix archive) via GitHub
# Stops at ≥3,000 files with formulas OR 5 GB downloaded

REPO_URL="https://github.com/SheetJS/enron_xls"
ARCHIVE="nuix"
DATA_DIR="spike/data"
OUT_DIR="spike/out"
CLONE_DIR="$DATA_DIR/enron_xls_repo"
MANIFEST_FILE="$OUT_DIR/corpus-manifest.json"
MAX_SIZE_BYTES=$((5 * 1024 * 1024 * 1024))  # 5 GB
MIN_FILES_WITH_FORMULAS=3000

# Create directories
mkdir -p "$DATA_DIR/$ARCHIVE"
mkdir -p "$OUT_DIR"

# Initialize counters
TOTAL_BYTES=0
XLSX_COUNT=0
XLS_COUNT=0
XLSB_COUNT=0
NON_SPREADSHEET_COUNT=0
FILES_WITH_FORMULAS_COUNT=0

# Track start time for speed measurement
START_TIME=$(date +%s)

# Clone repository if not already cloned
if [ ! -d "$CLONE_DIR" ]; then
  echo "Cloning repository (this will download ~500MB)..."
  git clone --depth 1 --filter=blob:none --sparse "$REPO_URL" "$CLONE_DIR"
  cd "$CLONE_DIR"
  git sparse-checkout set "$ARCHIVE"
  cd -
  echo "Repository cloned successfully."
else
  echo "Repository already exists, using cached version."
fi

# Get file list from cloned repository
echo "Processing files from $CLONE_DIR/$ARCHIVE..."

# Find all files in the nuix directory
cd "$CLONE_DIR/$ARCHIVE"
FILES_TO_PROCESS=$(find . -type f)
cd - > /dev/null

TOTAL_FILES_FOUND=$(echo "$FILES_TO_PROCESS" | wc -l)
echo "Found $TOTAL_FILES_FOUND files to process"

# Process files
PROCESSED=0
for REL_PATH in $FILES_TO_PROCESS; do
  # Check size limit
  if [ $TOTAL_BYTES -ge $MAX_SIZE_BYTES ]; then
    echo "Reached 5 GB limit. Stopping."
    break
  fi

  # Check formula file count limit
  if [ $FILES_WITH_FORMULAS_COUNT -ge $MIN_FILES_WITH_FORMULAS ]; then
    echo "Reached $MIN_FILES_WITH_FORMULAS files with formulas. Stopping."
    break
  fi

  # Source and destination paths
  SRC_FILE="$CLONE_DIR/$ARCHIVE/$REL_PATH"
  DEST_FILE="$DATA_DIR/$ARCHIVE/$REL_PATH"

  # Skip if already processed
  if [ -f "$DEST_FILE" ]; then
    continue
  fi

  # Create destination directory
  mkdir -p "$(dirname "$DEST_FILE")"

  # Copy file
  cp "$SRC_FILE" "$DEST_FILE"
  
  FILE_SIZE=$(stat -f%z "$DEST_FILE" 2>/dev/null || stat -c%s "$DEST_FILE" 2>/dev/null || echo 0)
  TOTAL_BYTES=$((TOTAL_BYTES + FILE_SIZE))
  
  # Classify using Node.js and our classify.ts module
  CLASSIFICATION=$(npx tsx -e "
    import { classifyFile, hasFormulas } from './spike/lib/classify.ts';
    try {
      const type = classifyFile('$DEST_FILE');
      const hasFormula = hasFormulas('$DEST_FILE');
      console.log(type + '|' + hasFormula);
    } catch(e) {
      console.log('non-spreadsheet|false');
    }
  " 2>/dev/null || echo "non-spreadsheet|false")
  
  FILE_TYPE=$(echo "$CLASSIFICATION" | cut -d'|' -f1)
  HAS_FORMULAS=$(echo "$CLASSIFICATION" | cut -d'|' -f2)
  
  # Count by type
  case "$FILE_TYPE" in
    "XLSX")
      XLSX_COUNT=$((XLSX_COUNT + 1))
      ;;
    "XLS")
      XLS_COUNT=$((XLS_COUNT + 1))
      ;;
    "XLSB")
      XLSB_COUNT=$((XLSB_COUNT + 1))
      ;;
    *)
      NON_SPREADSHEET_COUNT=$((NON_SPREADSHEET_COUNT + 1))
      ;;
  esac
  
  # Count formulas
  if [ "$HAS_FORMULAS" = "true" ]; then
    FILES_WITH_FORMULAS_COUNT=$((FILES_WITH_FORMULAS_COUNT + 1))
  fi
  
  PROCESSED=$((PROCESSED + 1))
  
  # Progress every 50 files
  if [ $((PROCESSED % 50)) -eq 0 ]; then
    TOTAL_FILES=$((XLSX_COUNT + XLS_COUNT + XLSB_COUNT + NON_SPREADSHEET_COUNT))
    echo "Processed $PROCESSED/$TOTAL_FILES_FOUND files, $FILES_WITH_FORMULAS_COUNT with formulas ($(($TOTAL_BYTES / 1024 / 1024)) MB)"
    
    # Check download speed
    CURRENT_TIME=$(date +%s)
    ELAPSED=$((CURRENT_TIME - START_TIME))
    if [ $ELAPSED -gt 10 ]; then
      SPEED_BYTES_PER_SEC=$((TOTAL_BYTES / ELAPSED))
      SPEED_MB_PER_SEC=$(echo "scale=2; $SPEED_BYTES_PER_SEC / 1024 / 1024" | bc)
      
      # Estimate remaining time
      if [ $FILES_WITH_FORMULAS_COUNT -gt 0 ]; then
        FILES_PER_SEC=$(echo "scale=4; $FILES_WITH_FORMULAS_COUNT / $ELAPSED" | bc)
        REMAINING_FILES=$((MIN_FILES_WITH_FORMULAS - FILES_WITH_FORMULAS_COUNT))
        ESTIMATED_REMAINING_SEC=$(echo "scale=0; $REMAINING_FILES / $FILES_PER_SEC" | bc)
        ESTIMATED_REMAINING_MIN=$(echo "scale=0; $ESTIMATED_REMAINING_SEC / 60" | bc)
        
        echo "Speed: $SPEED_MB_PER_SEC MB/s, Est. remaining: ${ESTIMATED_REMAINING_MIN}min"
        
        # Check if speed is too slow
        SPEED_CHECK=$(echo "$SPEED_MB_PER_SEC < 2" | bc)
        if [ "$SPEED_CHECK" -eq 1 ] && [ $ELAPSED -gt 60 ] && [ $ESTIMATED_REMAINING_MIN -gt 45 ]; then
          echo "WARNING: Speed < 2 MB/s, estimated time > 45 minutes"
          echo "Measured speed: $SPEED_MB_PER_SEC MB/s"
        fi
      fi
    fi
  fi
done

# Write manifest
RETRIEVAL_DATE=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

cat > "$MANIFEST_FILE" <<EOF
{
  "source": "$REPO_URL",
  "archive": "$ARCHIVE",
  "retrievalDate": "$RETRIEVAL_DATE",
  "downloadSizeBytes": $TOTAL_BYTES,
  "files": {
    "XLSX": $XLSX_COUNT,
    "XLS": $XLS_COUNT,
    "XLSB": $XLSB_COUNT,
    "nonSpreadsheet": $NON_SPREADSHEET_COUNT
  },
  "filesWithFormulas": $FILES_WITH_FORMULAS_COUNT
}
EOF

echo "Download complete!"
echo "Total files: $((XLSX_COUNT + XLS_COUNT + XLSB_COUNT + NON_SPREADSHEET_COUNT))"
echo "Files with formulas: $FILES_WITH_FORMULAS_COUNT"
echo "Total size: $(($TOTAL_BYTES / 1024 / 1024)) MB"
echo "Manifest written to $MANIFEST_FILE"


# Write manifest
RETRIEVAL_DATE=$(date -u +"%Y-%m-%dT%H:%M:%S.000Z")

cat > "$MANIFEST_FILE" <<EOF
{
  "source": "$REPO_URL",
  "archive": "$ARCHIVE",
  "retrievalDate": "$RETRIEVAL_DATE",
  "downloadSizeBytes": $TOTAL_BYTES,
  "files": {
    "XLSX": $XLSX_COUNT,
    "XLS": $XLS_COUNT,
    "XLSB": $XLSB_COUNT,
    "nonSpreadsheet": $NON_SPREADSHEET_COUNT
  },
  "filesWithFormulas": $FILES_WITH_FORMULAS_COUNT
}
EOF

echo "Download complete!"
echo "Total files: $((XLSX_COUNT + XLS_COUNT + XLSB_COUNT + NON_SPREADSHEET_COUNT))"
echo "Files with formulas: $FILES_WITH_FORMULAS_COUNT"
echo "Total size: $(($TOTAL_BYTES / 1024 / 1024)) MB"
echo "Manifest written to $MANIFEST_FILE"
