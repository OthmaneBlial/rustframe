#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

mkdir -p "$repo_root/site/docs"
while IFS= read -r -d '' source_file; do
    relative_file="${source_file#"$repo_root/"}"
    mkdir -p "$(dirname "$repo_root/site/$relative_file")"
    cp "$source_file" "$repo_root/site/$relative_file"
done < <(find "$repo_root/docs" -type f -name '*.md' -not -path '*/launch/*' -print0)

mkdir -p "$repo_root/site/schemas/v1"
cp "$repo_root/schemas/v1/rustframe.schema.json" "$repo_root/site/schemas/v1/"

mkdir -p "$repo_root/site/schemas/file-associations/v1"
cp "$repo_root/schemas/file-associations/v1/file-associations.schema.json" \
  "$repo_root/site/schemas/file-associations/v1/"

mkdir -p "$repo_root/site/examples/apps"
cp "$repo_root/examples/html/"*.html "$repo_root/site/examples/apps/"

# llms.txt is what an AI assistant reads, so it carries the whole skill.
{
  cat "$repo_root/site/llms-header.txt"
  sed '1,/^---$/{1!{/^---$/!d;};}' "$repo_root/skills/rustframe-html-app/SKILL.md" | sed '1,/^---$/d' | sed 's/^# Write/## Write/; s/^## Rules/### Rules/; s/^## Manifest/### Manifest/; s/^## API/### API/; s/^## Check/### Check/'
} > "$repo_root/site/llms.txt"

echo "Synced docs and public schemas into site/"
