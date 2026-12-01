# @retailflow/config

Shared TypeScript presets used by the RetailFlow workspace.

- `tsconfig/base.json` — strict ESM defaults.
- `tsconfig/node.json` — Node.js services and libraries.
- `tsconfig/react.json` — Vite/React applications.

Consume a preset with:

```json
{
  "extends": "@retailflow/config/tsconfig/node.json"
}
```
