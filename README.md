# tinkerglass-mods

Mod review for [tinkerglass](https://github.com/tinkerglass-org/tinkerglass). Mods run on the
goggles, which have no recovery mode, so a maintainer reviews a mod's source before the
marketplace trusts it.

Writing a mod? Start from the [mod template](https://github.com/tinkerglass-org/tinkerglass-mod-template),
tag a release, then submit it here.

1. **Submit:** open a [Mod review](../../issues/new?template=mod-review.yml) issue with the link to the
   release to review.
2. **Review:** a workflow first checks the release with `tg mod review`: the repository has the
   `tinkerglass-mod` topic, a stable release exists with `tinkerglass-mod[-variant].zip` archives
   of at most 32 MiB that are valid mod releases, and each has a build provenance attestation
   from the mod's own repository at that tag. The result is commented on the issue.
   Edit the issue, or comment `/recheck` (issue author or maintainer), to check again after the release changed.
   Only when a maintainer (maintain or admin permission) comments `/ai-review` on the issue, and the
   checks pass, an AI-assisted review runs on the source at the built commit (the [mod-review skill](.github/skills/mod-review/SKILL.md): malicious
   behaviour, anything that could brick the goggles). It is advisory; maintainers read the code
   and discuss findings in the issue.
3. **Attest:** if the review passes, a maintainer (maintain or admin permission) comments
   `/attest <sha256>...`, naming the SHA-256 of every archive they reviewed (shown in the checks
   comment; the AI review comment ends with the full command for the archives it read).
   The `mod-attest` workflow checks the release again, requires its archives to be exactly those,
   and signs a vouch statement for each with `tg mod attest` through Sigstore, as the
   workflow itself (the certificate names this repository's `mod-attest.yml` on `main`, which
   tinkerglass lists in `trusted_maintainers`). `/attest dry-run <sha256>...` does everything but the signing.
   The issue is labelled `review:attested` and closed as completed. Changed code is a new version
   and needs a new review.

## Slash commands

Comment them on a Mod Review issue; the command must start the comment. The workflow reacts with 👀
when it accepts a command and 👎 when the commenter may not use it.

| Command | Who | What |
|---|---|---|
| `/recheck` | the issue's author, or a maintainer | run the pre-checks again, for example after the release changed |
| `/ai-review` | maintainers | run the AI-assisted review; needs passing checks |
| `/attest <sha256>...` | maintainers | sign a vouch statement for each reviewed archive; closes the issue as completed |
| `/attest dry-run <sha256>...` | maintainers | everything `/attest` does except signing and closing |

Maintainers are people with maintain or admin permission on this repository, which includes the
organization's owners.

## Workflows

| Workflow | Runs on | What |
|---|---|---|
| [mod-review-fields.yml](.github/workflows/mod-review-fields.yml) | issue opened or edited | sets the Mod Owner, Mod Repo and Mod Version issue fields from the release link |
| [mod-review.yml](.github/workflows/mod-review.yml) | issue opened or edited; `/recheck`, `/ai-review`; manual | pre-checks with `tg mod review`, the AI review, the comments and `review:*` labels |
| [mod-attest.yml](.github/workflows/mod-attest.yml) | `/attest` | signs the vouch statements and records the result |

**mod-review.yml** has three jobs. `authorize` decides whether the commenter may run the command.
`checks` runs `tg mod review` and posts the checks comment: topic, release, archives, size,
contents, build provenance, and whether earlier versions of the mod were approved (an earlier
review issue for the same owner and repository, closed as completed; the release is the one its
attestation comment names, or else its issue fields). `ai` runs only on
`/ai-review` and with passing checks: the Copilot CLI with the
[mod-review skill](.github/skills/mod-review/SKILL.md), read-only and without a write token, on the
source at the commit the provenance names. `report` validates and escapes the result, then updates
one checks comment and one AI comment and sets the labels. Run it by hand with
`gh workflow run mod-review.yml -f issue=<number> -f ai=false`.

An invalid AI report gets one correction attempt; it is never published unless it validates.
Failed reviews have no AI verdict label. Check the workflow's `ai-comment` artifact for diagnostics.
If the Copilot account's monthly quota is exhausted, restore quota or update `COPILOT_GITHUB_TOKEN`
before requesting another review.
The review uses the model and reasoning effort in the repository variables `COPILOT_MODEL` (default
`gpt-6.2-sol`) and `COPILOT_EFFORT` (default `high`), or Copilot's automatic choice if the token's
account does not have the model; the AI comment names the model.

**mod-attest.yml** checks the release again and signs only if its archives have exactly the SHA-256
digests named in the command, so neither an edited release link nor a replaced asset is attested
unseen. It signs as the workflow through Sigstore (`id-token: write`); the certificate names this
repository, `mod-attest.yml` and `main`. tinkerglass trusts those bundles because this repository
is in `trusted_maintainers`, so keep `main` protected. The result is the attestation comment with the
Rekor log index, the `review:attested` label, and the closed issue.
If attestation fails, inspect the workflow log; a signature or upload may already exist even when
the workflow did not complete.

| Label | Set by | Meaning |
|---|---|---|
| `review:checks-passed`, `review:checks-failed` | mod-review | result of the pre-checks |
| `review:ai-approve`, `review:ai-changes`, `review:ai-reject` | mod-review | verdict of the AI review; removed when the checks run again |
| `review:attested` | mod-attest | a maintainer attested the release |

Setup: `main` protected by a ruleset (pull request with approval, no force push or deletion); an
environment `attest`, restricted to `main`, with required reviewers, holding the secret
`TG_PROXY_ADMIN_KEY` (Ed25519 private key PEM whose public half is the mod proxy's `adminPublicKey`)
to upload attestations to the proxy, with no repository or organization copy of it; the secret
`COPILOT_GITHUB_TOKEN` (a fine-grained personal access token with the "Copilot Requests" permission)
for the AI review; and the `review:*` labels (from the organization's
`labels.yml`). Both workflows use tinkerglass `main`; each review uses the same resolved commit for
its checks and AI rules.

## In the marketplace

- **Attested** mods are shown by default.
- **Unattested** mods are not trusted. They are listed only if untrusted mods are enabled in the
  development settings.
