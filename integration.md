# DPIP Screening — Digital Verification and CBS Implementation integration

This repository contains the **shared DPIP component, model and service**, not the host DAS application's `digital-verification.component.ts/html` or `cbs-decision.component.ts/html`. Apply the parent examples below to the DAS frontend. Do not change existing Name Screening behavior.

## Current backend contract: centralized DPIP enablement

`AppStateEnum.ISDPIPENABLED` represents the global `IS_DPIP_ENABLED` flag. **True means enabled.** The DPIP API no longer returns `body.dpipBypassed` and the shared component no longer exposes `(dpipBypassedChange)`. Do **not** check `typeof this.isDpIpEnable` in `processDpipResponse()`: the flag is owned by the parent and has no relationship to validating an API response. The child validates `success`, `body`, `leadId` and `leadPhase`, then processes identifiers, status and validity.

| App-state loaded | `IS_DPIP_ENABLED` | Name Screening | DPIP Screening | Screening approval requirement |
| --- | --- | --- | --- | --- |
| No | Unknown | Show | Not mounted | Block until app state resolves |
| Yes | `false` | Show | Not mounted; no DPIP API call | Name Screening only |
| Yes | `true` | Show | Mounted; fetch phase-specific history | Both Name Screening and DPIP must pass |

There is no longer a lead-level bypass flag or hidden-but-mounted DPIP panel.

## Digital Verification and CBS parent TypeScript

Both parents need a **reactive** app-state flag. The service exposes signal-style `loaded()` and `isEnabled(AppStateEnum.ISDPIPENABLED)()`. Do **not** read it just once in `ngOnInit()`, because the app state can load later.

For a parent **not already injecting** `AppStateService`, use:

```ts
import { computed, inject } from '@angular/core';

private readonly appStateService = inject(AppStateService);
private readonly dpipEnabledFlag =
  this.appStateService.isEnabled(AppStateEnum.ISDPIPENABLED);

readonly isDpIpEnable = computed(() =>
  this.appStateService.loaded() && this.dpipEnabledFlag()
);
```

If a parent **already injects** `AppStateService` via its constructor (as Digital Verification does in the reviewed screenshots), keep that injection and initialize the computed signal **in the constructor body, after `super()`** to avoid referencing a constructor parameter property before it is initialized:

```ts
readonly isDpIpEnable: Signal<boolean>;

constructor(
  // existing parameters, including:
  private appStateService: AppStateService
) {
  super();
  const flag = this.appStateService.isEnabled(AppStateEnum.ISDPIPENABLED);
  this.isDpIpEnable = computed(() =>
    this.appStateService.loaded() && flag()
  );
}
```

Import `Signal` and `computed` from `@angular/core` and retain all other constructor parameters. These are **two alternatives**; use only one. Do not add a second injection of the same service. Keep other `ngOnInit()` work, but remove the old one-time DPIP flag assignment.

Remove obsolete `dpipBypassed` properties, `onDpipBypassedChange` handlers and `(dpipBypassedChange)` template bindings from both parents. Keep `dpipScreeningValidity` and `onDpipScreeningValidityChange`.

For **Digital Verification**, ensure its existing TS-only `isScreeningValid` getter uses the centralized flag, without bypass checks:

```ts
get isScreeningValid(): boolean {
  if (!this.appStateService.loaded()) return false;
  if (!this.nameScreeningValidity.valid) return false;
  return !this.isDpIpEnable() || this.dpipScreeningValidity.valid;
}
```

This getter may remain because it is called from TypeScript, not the DPIP template. Preserve the existing deviation, CSP, CBS address and authorization checks in `canApprove`. If CBS has an approval or other decision gate involving DPIP, apply the same feature-aware screening validity rule there.

## Digital Verification HTML

Within the existing lead-details guard, leave the Name Screening panel always present. Wrap the **sibling** DPIP expansion panel in `@if (isDpIpEnable())`. Do not use `=== false` or `[style.display]`. Place the child **outside** the panel header:

```html
@if (isDpIpEnable()) {
  <mat-expansion-panel class="mat-elevation-z0 top-expansion-panel" [expanded]="true">
    <mat-expansion-panel-header class="top-expansion-panel-header">
      <mat-panel-title class="top-expansion-panel-title">DPIP Screening</mat-panel-title>
    </mat-expansion-panel-header>
    <div class="dpip-panel-body">
      <app-dpip-screening
        [leadId]="leadDetails.leadId"
        [leadPhase]="dpipLeadPhase"
        [isEditable]="leadDetails?.phase === dpipLeadPhase && stepDetails?.stepStatus?.isEditable === true"
        [refreshHistoryVersion]="dpipHistoryRefreshVersion"
        (valueChange)="onDpipScreeningValidityChange($event)">
      </app-dpip-screening>
    </div>
  </mat-expansion-panel>
}
```

Use `NriLeadPhase.DIGITAL_VERIFICATION` for `dpipLeadPhase`. Reuse existing editability restrictions. Keep the optional refresh input only if that parent already has `dpipHistoryRefreshVersion`.

## CBS Decision / CBS Implementation HTML

Keep the existing Name Screening card visible and unchanged. Wrap the independent DPIP card:

```html
@if (isDpIpEnable()) {
  <mat-card class="my-2 dpip-cbs-card">
    <mat-card-header class="dpip-screen-header">
      <mat-card-title class="dpip-screen-title">DPIP Screening</mat-card-title>
    </mat-card-header>
    <mat-card-content class="dpip-screen-content">
      <app-dpip-screening
        [leadId]="leadDetails?.leadId"
        [leadPhase]="dpipLeadPhase"
        [isEditable]="leadDetails?.phase === dpipLeadPhase && stepDetails?.stepStatus?.isEditable === true"
        [refreshHistoryVersion]="dpipHistoryRefreshVersion"
        (valueChange)="onDpipScreeningValidityChange($event)">
      </app-dpip-screening>
    </mat-card-content>
  </mat-card>
}
```

Use `NriLeadPhase.CBS_IMPLEMENTATION` for `dpipLeadPhase`. Do not change CBS table widths or the existing Name Screening refresh. If a refresh increments `dpipHistoryRefreshVersion`, do it only while DPIP is enabled.

## Shared DPIP component behavior

- A history GET is made only when the parent mounts the enabled child with lead ID and phase.
- A successful history GET with a null body shows a manual **Trigger DPIP Screening** button (when editable). No automatic screening trigger.
- Existing history shows **Re-Trigger DPIP Screening** (when editable). Re-trigger does not rely on response `retriggerAllowed`. Backend authorization still applies.
- The trigger response may contain a complete DPIP body or a success acknowledgment followed by a history GET.
- `processDpipResponse()` validates the matching lead and phase but does not read app-state flags or require `dpipBypassed`.
- Matching identifier types in `matchedParameters` are shown in red in the table. Initial highlighting requires the history API to return this field.
- Only uncontradicted `NO_MATCH` with no API/EIS error emits `valid: true`; match, alert, errors, unknown and pending are invalid.
- `readJsonObject<T>()` retains the guarded JSON parse because the contract permits request/response as serialized JSON strings or objects.
- Global HTTP error handling remains in the host application. Name Screening is unchanged.

## SIT verification

1. Configuration not loaded: no DPIP panel and approval remains blocked.
2. Configuration loaded with DPIP disabled: Name Screening only, no DPIP API call; approval uses Name Screening plus existing checks.
3. Configuration loaded with DPIP enabled: child mounts and calls GET history with the correct lead/phase.
4. DPIP enabled, Name Screening MATCH, DPIP NO_MATCH: approval blocked.
5. DPIP enabled, both screenings NO_MATCH: screening gate passes, subject to all other workflow checks.
6. No history: manual Trigger button; history exists: Re-Trigger button; read-only step: disabled.
7. History has `matchedParameters: ["MOBILE"]`: Mobile Number row is highlighted immediately on load.
8. DPIP MATCH, ALERT, API_ERROR, unknown status or malformed EIS response: no screening approval.
9. Toggle configuration while the screen is open: panel is added/removed reactively without refreshing.
10. Name Screening and existing CBS table layout remain unchanged.

The reference repository does not contain the host parent sources, so the examples require application-side integration and a local Angular build.
