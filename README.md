# DPIP Screening — Angular integration reference

This repository contains the reusable **DPIP Screening** component, model and service for Digital Verification and CBS Implementation. The actual parent screens belong to the host DAS Angular application and are **not stored here**.

## Feature flag and display rules

DPIP visibility is controlled by the centralized `AppStateService` flag `IS_DPIP_ENABLED` (enum `AppStateEnum.ISDPIPENABLED`). The backend no longer returns `dpipBypassed`, and the shared DPIP component does not use or emit it.

| App state | Name Screening | DPIP Screening | Screening approval requirement |
| --- | --- | --- | --- |
| Not loaded | Show | Do not mount | Block pending configuration |
| Loaded, DPIP disabled | Show | Do not mount | Name Screening only |
| Loaded, DPIP enabled | Show | Mount and load history | Both screenings must pass |

See [integration.md](integration.md) for parent TypeScript and HTML changes; both parents wrap only the DPIP panel/card in `@if (isDpIpEnable())`. Name Screening is always visible.

## Shared component behavior

- The history API loads for the lead and phase when the enabled DPIP child mounts; screening is **not** triggered automatically.
- The manual **Trigger DPIP Screening** button appears when there is no history, and **Re-Trigger DPIP Screening** appears when history exists; buttons require an editable step and a supported phase.
- Only valid, uncontradicted `NO_MATCH` screening permits a positive DPIP validity event. `MATCH`, `ALERT`, `API_ERROR`, pending and errors do not.
- The response's `matchedParameters` highlights matching identifier rows in red (e.g. `MOBILE`). The history GET must include the saved parameters to highlight immediately.
- Request and response may be objects or serialized JSON strings; parsing remains guarded.
- No UI gate based on `retriggerAllowed`; backend authorization controls re-trigger permissions.
- Uses Font Awesome icons, a reusable trigger button template and a scrollable identifier table.

The project uses the host application's real `BANK_ENDP` APIs; it does not contain customer credentials. It has not been compiled against the full host application.
