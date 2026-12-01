---
name: Frontend Design
description: Build and review RetailFlow React and TypeScript interfaces with accessible components, responsive layouts, and reusable UI patterns. Use for POS screens, forms, dialogs, tables, design-system components, and frontend behavior.
---

# Frontend Design

Use this skill when building or changing React screens, shared components,
forms, dialogs, tables, or responsive layouts in RetailFlow.

## Non-negotiable rules

1. The API owns prices, discounts, tax, totals, permissions, and sale state.
   The UI displays server results and never treats a local calculation as
   authoritative.
2. Build with semantic HTML first. Add ARIA only when semantics cannot express
   the behavior.
3. Every interactive element must work with a keyboard and be usable with a
   screen reader.
4. Every screen must work at 320 CSS pixels, at 200% zoom, and on touch.
5. Use TypeScript strictly. Do not silence errors with `any`, `@ts-ignore`, or
   non-null assertions without a proven invariant and a comment.
6. Reuse the existing design tokens and primitives before creating new ones.
   Do not fork a component to change one visual detail.
7. Handle loading, empty, error, disabled, and success states deliberately.
8. Never display raw exception messages, stack traces, tokens, or internal IDs
   that the API did not mark as public.

## Project structure

- Organize by feature (`features/checkout`, `features/products`) with shared
  primitives in a `components/ui` or equivalent layer.
- Keep feature-specific business components out of the generic UI library.
- Co-locate tests, stories, and styles with the component when the project
  does so.
- Import from public feature entry points; avoid deep cross-feature imports.
- Keep route-level data loading in the route/page layer. Presentational
  components receive props and emit events.
- Follow the project's existing state and data-fetching approach. Do not add a
  second global state library for one screen.
- Prefer server state from the API over duplicating it in client stores. Keep
  local UI state local.

## TypeScript

- Enable and respect strict mode. Prefer `unknown` plus narrowing over `any`.
- Model mutually exclusive states with discriminated unions:

```ts
type PaymentState =
  | { status: "idle" }
  | { status: "submitting"; idempotencyKey: string }
  | { status: "failed"; message: string; retryable: boolean }
  | { status: "paid"; saleId: string };
```

- Use exhaustive `switch` checks with a `never` fallback for state machines.
- Derive types from the API contract where possible. Validate untrusted runtime
  data at the boundary if the project does not generate a validating client.
- Avoid optional props that can be `undefined` and also carry meaning. Use
  explicit variants or defaults.
- Type event handlers and refs precisely. Do not cast DOM nodes to bypass
  nullability.
- Keep domain calculations in typed, tested helpers, not inline JSX.
- Avoid enums when a string union is simpler, unless the project standard is
  enums.
- Do not use array index as a React key for lists that can reorder, insert, or
  delete. Use a stable server ID.
- Prefer `import type` for type-only imports where the toolchain supports it.

## React behavior

- Use function components and follow the Rules of Hooks. Do not call hooks
  conditionally or inside loops.
- Derive values during render instead of mirroring them into state. Do not
  store `total = subtotal + tax` in state.
- Use effects only to synchronize with external systems (network, DOM,
  subscriptions, timers). Do not use an effect to compute derived state.
- Clean up subscriptions, timers, and in-flight requests. Use
  `AbortController` for fetches where supported.
- Guard against stale async responses when the user changes cart, store, or
  filters.
- Use stable callback and memoization only where measurement shows a need.
  Do not wrap everything in `useMemo`/`useCallback`.
- Provide an error boundary around routes and major panels so one failure does
  not blank the POS.
- Use `useId` for generated label/description IDs. Do not invent global IDs.
- Keep forms controlled or uncontrolled consistently. Preserve user input on
  validation failure; never clear the cart because a request failed.
- Prevent duplicate submissions at the UI and server. Disable the action while
  pending and reuse the same idempotency key for a retry.
- Confirm destructive actions (void sale, refund, stock write-off) with a
  dialog that names the exact item and amount.
- Never use `window.confirm` or `alert` for critical POS flows unless the
  project explicitly standardizes on them.

## Accessibility

Target WCAG 2.2 AA.

- Use `<button>` for actions and `<a>` for navigation. Never attach click
  handlers to a bare `<div>` or `<span>`.
- Every form control has a visible, associated `<label>`. Placeholder text is
  not a label.
- Associate errors with `aria-describedby` and set `aria-invalid` on the field.
  Provide a summary of errors at the top of long forms and move focus to it.
- Use `aria-live="polite"` for non-urgent updates such as "Item added" and
  reserve `assertive` for errors that need immediate attention. Do not
  announce every keystroke or total recalculation.
- Icon-only buttons need an accessible name (`aria-label` or visually hidden
  text). Decorative icons are `aria-hidden="true"`.
- Maintain a visible focus indicator with sufficient contrast. Never set
  `outline: none` without an accessible replacement.
- Ensure a logical tab order and no keyboard traps. Dialogs trap focus
  intentionally, close on Escape, and return focus to the trigger.
- Use a native `<dialog>` or a proven accessible primitive for modals. Set
  `aria-labelledby`/`aria-describedby`, make the background inert, and do not
  nest dialogs.
- Use `aria-current` for the active navigation item and `aria-sort` on sortable
  table headers.
- Give data tables a caption and `<th scope="col">`/`<th scope="row">` as
  appropriate. On small screens, use a responsive card/list alternative rather
  than hiding data.
- Do not use color alone to communicate status. Pair color with text, icon, or
  pattern. Meet 4.5:1 contrast for normal text and 3:1 for large text and UI
  boundaries.
- Target at least 24x24 CSS pixels for pointer targets (WCAG 2.2 minimum), and
  prefer 44x44 for POS touch controls.
- Respect `prefers-reduced-motion`; avoid motion that is required to
  understand state.
- Support password managers and paste in auth forms. Do not block paste.
- Test at 200% browser zoom and with a screen reader on critical flows.

## POS-specific UI

- Keep the scanner input focused and ready. Do not steal focus while a dialog
  is open or while the user is typing in another field.
- Scanner keystrokes arrive rapidly and may end with Enter. Handle the scan
  without submitting the form twice, and restore focus after errors.
- Provide a visible scan target and a manual barcode/SKU entry fallback.
- Support keyboard-first operation: search/focus scan, quantity edit, remove
  line, open payment, confirm. Do not trigger shortcuts while focus is in a
  text field unless the shortcut is explicitly global and documented.
- Use large touch targets and a numeric keypad for quantity and cash tendered.
- Show line quantity, unit price, discounts, tax, and line total clearly.
  Display server-returned totals; if showing an optimistic estimate, label it
  and reconcile immediately.
- Format currency with `Intl.NumberFormat` using the sale currency and locale.
  Do not perform currency arithmetic on formatted strings.
- Show stock warnings and price changes before completing payment. Require
  confirmation when the server reprices the cart.
- Reflect payment state precisely: idle, submitting, authorized, captured,
  failed, cancelled. Do not show "Paid" on an authorization or a spinner that
  never resolves.
- On network failure, preserve the cart and payment attempt, explain what is
  known, and offer a safe retry. Never invite the cashier to re-run a payment
  without checking the idempotent result first.
- Provide an offline/connection indicator if the project supports offline mode;
  otherwise block completion with a clear message rather than pretending the
  sale succeeded.
- Make receipt/invoice preview and reprint actions obvious, and label reprints
  as duplicates.

## Responsive design

- Start mobile-first, then enhance for tablet and desktop. Use the project's
  breakpoints; do not invent one-off pixel values.
- Desktop POS commonly uses a product/search pane plus a cart pane. On narrow
  screens, use a cart drawer or dedicated cart view with a persistent summary
  and primary action.
- Avoid fixed heights that clip content when text grows or the keyboard opens.
  Use `min-height`, flexible layouts, and scrolling regions.
- Prevent unintended horizontal scrolling. Long product names wrap or truncate
  with an accessible full value.
- Keep primary actions reachable on small screens, with safe-area padding on
  iOS.
- Test 320px, 768px, 1024px, and 1440px widths, landscape orientation, and
  200% zoom. Test with touch and keyboard input.
- Tables and dense grids need a deliberate narrow-screen strategy: priority
  columns, horizontal scroll with an accessible label, or card rows.
- Do not hide essential actions or data on mobile; reorganize them.

## Reusable UI

- Build from design tokens for color, spacing, typography, radius, shadow, and
  focus rings. Do not hardcode hex values in feature components.
- Separate primitives (Button, Input, Dialog, Table) from feature components
  (CartLine, PaymentPanel).
- Design a small, composable API. Prefer `children` and slots over a growing
  list of boolean props. Use explicit variants for visual states.
- Forward refs and spread the necessary native props when wrapping form
  controls or focusable elements.
- Keep primitives accessible by default: labels, disabled states, focus,
  keyboard behavior, and error messaging belong in the primitive, not in every
  caller.
- Use composition for layout (`Stack`, `Grid`, `PageHeader`) rather than
  duplicating utility classes across screens.
- Avoid premature abstraction. Create a shared component after the second or
  third real use, not for a hypothetical one.
- Document each shared component with its states, accessibility notes, and an
  example. Keep examples current if the project uses Storybook or a similar
  catalog.
- Scope styles to avoid leaking into unrelated screens. Follow the project's
  CSS strategy (CSS Modules, Tailwind, vanilla-extract, etc.) rather than
  mixing approaches.
- Test shared components for keyboard behavior, focus, disabled state, and
  error state, not just appearance.

## Workflow

1. Find the existing screen, primitives, tokens, and patterns that solve a
   similar problem.
2. Define the states the UI must represent: loading, empty, populated, error,
   disabled, pending, success, and permission-denied.
3. Build the semantic structure and keyboard path before styling.
4. Wire server data through the established data layer; keep calculations on
   the server.
5. Add responsive behavior and verify at the required widths.
6. Add tests for user-visible behavior and accessibility-critical interactions.
7. Review the screen with keyboard only, then with a screen reader, then with
   touch.

## Validation requirements

Before considering the change complete:

- Typecheck, lint, and the component/unit test suite pass.
- No new `any`, unsafe cast, or disabled lint rule without justification.
- Every interactive element is reachable and operable by keyboard.
- Dialogs move focus in, trap it, close on Escape, and restore focus.
- Form errors are announced and associated with their fields.
- Axe or the project's accessibility test reports no new violations on the
  changed screen.
- The layout works at 320px, 768px, 1024px, and 200% zoom without horizontal
  scrolling or clipped primary actions.
- Loading, empty, error, and permission-denied states are implemented and
  reviewed.
- Double-clicking Pay or Submit cannot create a duplicate request.
- Currency, dates, and numbers use the correct locale and currency formatting.
- Server-returned totals are displayed exactly; any optimistic value is
  reconciled after the response.
- Screenshots or visual tests are updated intentionally if the project uses
  them.

## Common mistakes

- Clickable `<div>`/`<span>` elements with no keyboard support or role.
- Inputs without labels, or placeholder-only labels.
- Icon-only buttons with no accessible name.
- Removing focus outlines, or focus lost after a dialog closes.
- Color-only status indicators and insufficient contrast.
- Tiny touch targets on a POS tablet.
- Fixed-width layouts that scroll horizontally on mobile.
- Storing derived totals in state and letting them drift from the server.
- Recalculating authoritative prices or tax in the browser.
- Marking a payment successful before the server confirms capture.
- Not disabling submit, or generating a new idempotency key on retry.
- Using array indexes as keys for a reorderable cart.
- `useEffect` for derived values, or fetches without cleanup and cancellation.
- `any` casts to silence API mismatches instead of fixing the contract.
- Duplicating a shared component to tweak one style.
- Hardcoded colors and spacing outside the token system.
- Only testing the happy path on a wide desktop viewport.
- Toast-only errors that disappear before they can be read.
- Hiding required data or actions on mobile instead of reorganizing them.
