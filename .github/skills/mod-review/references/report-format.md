# review.json

Write one JSON object to the path the prompt names, and nothing else. No Markdown, no comments.

```json
{
  "verdict": "needs-changes",
  "summary": "Two or three sentences: what the mod does and the main reason for the verdict.",
  "declared": ["preload library", "menu entry", "network: media server set in config"],
  "findings": [
    {
      "severity": "blocker",
      "category": "brick",
      "file": "source/src/main.c",
      "line": 87,
      "evidence": "fd = open(\"/dev/block/by-name/vendor\", O_WRONLY);",
      "explanation": "Opens the vendor partition for writing. Only tgd may write /vendor, and a raw write can brick the goggles.",
      "confidence": "high"
    }
  ],
  "not_assessed": ["release/tinkerglass-mod/files/mods/alpha/bin/helper is a binary; no source found"]
}
```

## Fields

| Field | Values |
|---|---|
| `verdict` | `approve`, `needs-changes`, `reject` |
| `summary` | string, at most 600 characters |
| `declared` | what the mod says it does or contains, taken from `mod.json`, README and menu: at most 60 strings of at most 300 characters |
| `findings[].severity` | `blocker` (do not attest as is), `major` (fix before attesting), `minor`, `info` |
| `findings[].category` | `brick`, `malicious`, `honesty`, `quality` |
| `findings[].file` | path relative to the inputs, for example `source/src/main.c` or `release/tinkerglass-mod/files/...`; at most 300 characters |
| `findings[].line` | positive integer; omit when a finding concerns a whole file or the absence of something |
| `findings[].evidence` | the exact text from the file, at most 300 characters |
| `findings[].explanation` | why it matters on these goggles, one to three sentences, at most 700 characters |
| `findings[].confidence` | `high`, `medium`, `low` |
| `not_assessed` | what you could not judge: binaries, blobs, minified code, files you could not read. At most 60 strings of at most 300 characters |

## Rules

- Every finding names a file and quotes evidence from it. No evidence, no finding. Put missing
  protections or things you could not check in `not_assessed`.
- One finding per problem; merge repeats of the same pattern and list the other places in `explanation`.
- Order findings by severity, then by file.
- `quality` findings are for defects that affect users but not safety; keep them few.
- At most 60 findings. The limits are enforced: a result that exceeds one is discarded.
- An empty `findings` list is fine for `approve`. State in `summary` which parts you read.
- `approve` needs: no `blocker` or `major` finding, and nothing safety-relevant in `not_assessed`.
