# @retailflow/contracts

Runtime-validated API contracts shared by the RetailFlow API and web client.

Schemas are defined with Zod and exported as both schemas and inferred TypeScript types. The
package is compiled to `dist` before the applications start, so both sides always validate the same
wire format.

```ts
import { healthEnvelopeSchema, type HealthStatus } from '@retailflow/contracts';
```
