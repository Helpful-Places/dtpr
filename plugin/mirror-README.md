# DTPR plugins (private mirror)

This is a one-way, private mirror of the two Claude plugins in [`Helpful-Places/dtpr`](https://github.com/Helpful-Places/dtpr). It exists for organizations on Claude Team or Enterprise: claude.ai only syncs a plugin marketplace from a private or internal repository, and `Helpful-Places/dtpr` is public.

Do not edit here. Open pull requests against `Helpful-Places/dtpr`; its `pnpm sync:plugin` copies `.claude-plugin/`, `plugin/dtpr/` and `plugin/dtpr-studio/` here after a merge.

| Plugin | For | Readme |
| --- | --- | --- |
| `dtpr` | People deploying DTPR: draft a datachain describing an AI system, grade it for public comprehension, publish it on Clarable, suggest a missing element. | [`plugin/dtpr/README.md`](plugin/dtpr/README.md) |
| `dtpr-studio` | Maintainers working on DTPR itself: the taxonomy's categories, elements, symbols and translations, and the research corpus. Assumes a clone of `Helpful-Places/dtpr`. | [`plugin/dtpr-studio/README.md`](plugin/dtpr-studio/README.md) |

## Install

**Organization (claude.ai):** an Owner adds this repository as a plugin marketplace in Organization settings, through the organization's GitHub connection. Both plugins are listed in `.claude-plugin/marketplace.json`. Syncing a plugin does not add the connectors it bundles, so the Owner also adds them under Organization settings › Connectors: `https://api.dtpr.io/mcp` (no sign-in; both plugins use it) and `https://api.clarable.com/mcp` (the `dtpr` plugin's `dtpr-publish`). Each member then clicks **Connect** on both connectors; DTPR asks for no credentials, and Clarable opens a sign-in, where a new person can create an account.

**Claude Code**, for someone with read access to this repository:

```
/plugin marketplace add Helpful-Places/dtpr-plugin
/plugin install dtpr
```

The marketplace is named `dtpr`, like the public one. Add one or the other, not both.

Full install notes, for every host: <https://dtpr.io/docs/developers/agent-skills/install>.
