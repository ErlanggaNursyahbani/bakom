#!/usr/bin/env bash
# One-time, on the iMac in Terminal.app: add the Lark app that can DM Erlangga as lark-cli profile "bakom",
# beside the existing logins (they are not touched). The App Secret is typed at the prompt (not echoed, not stored
# anywhere but lark-cli's own keychain entry). App: Lark Developer Console > cli_aa15c2fbeee19ed3 > Credentials.
set -euo pipefail
export PATH="$HOME/.npm-global/bin:/usr/local/bin:$PATH"
read -rsp "App Secret cli_aa15c2fbeee19ed3: " SECRET; echo
[ -n "$SECRET" ] || { echo "Kosong, dibatalkan." >&2; exit 1; }
printf %s "$SECRET" | lark-cli config init --name bakom --app-id cli_aa15c2fbeee19ed3 --app-secret-stdin --brand lark
lark-cli --profile bakom whoami
