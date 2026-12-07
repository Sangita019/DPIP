# DPIP integration in Digital Verification and CBS Decision

These instructions are for the host DAS Angular application. This repository contains the **reusable DPIP component only**; it does not contain `digital-verification.component.ts/html` or `cbs-decision.component.ts/html`. Preserve all existing Name Screening files and API calls.

## Final display and approval rules

| Global `IS_DPIP_ENABLED` | Lead `dpipBypassed` | Name Screening | DPIP Screening | Screening gate |
| --- | --- | --- | --- | --- |
| Not loaded | Any | Show | Do not mount | Block until app-state configuration loads |
| `false` | Any | Show | Do not mount or call DPIP APIs | Name Screening validity only |
| `true` | `true` | Show | Mounted but hidden | Name Screening validity only |
| `true` | `false` | Show | Show | Both Name Screening and DPIP validity |
| `true` | `undefined` | Show | Mount to load DPIP history | Block until bypass is resolved |

The approval gate is **provisional** until confirmed by the workflow owner. Do not change backend authorization or legacy CIF/account-status checks based only on UI visibility.

## Centralized app-state feature flag: Digital Verification and CBS Decision

The DAS application has `AppStateEnum.ISDPIPENABLED = 'IS_DPIP_ENABLED'` and a signal-based `AppStateService` with `loaded()` and `isEnabled(flag)()`. **The flag means DPIP is enabled when true.** Do not use `@if (isDpIpEnable === false)` to show the panel: that inverts the feature flag. When using a signal, call it as `isDpIpEnable()` in templates.

Add the following to **each parent** (Digital Verification and CBS Decision), using the project's existing import paths for `AppStateService` and `AppStateEnum`:

```ts
import { computed, inject } from '@angular/core';

private readonly appStateService = inject(AppStateService);
private readonly dpipEnabledFlag =
  this.appStateService.isEnabled(AppStateEnum.ISDPIPENABLED);

readonly isDpIpEnable = computed(() =>
  this.appStateService.loaded() && this.dpipEnabledFlag()
);
```

If either parent **already injects** `AppStateService`, reuse that injected instance instead of injecting twice. Be careful with a class-field initializer that accesses a *constructor parameter property*: use `inject()`, or initialize the signal after the constructor-injected service is assigned. The computed signal responds if app-state configuration loads asynchronously; a one-time `ngOnInit()` check does not. No new helper methods or getters in HTML are required.

Keep **Name Screening** outside the feature-flag condition. In **Digital Verification**, wrap the existing sibling DPIP expansion panel:

```html
@if (isDpIpEnable()) {
  <mat-expansion-panel
    class="mat-elevation-z0 top-expansion-panel"
    [expanded]="true"
    [style.display]="dpipBypassed === true ? 'none' : null">

    <mat-expansion-panel-header class="top-expansion-panel-header">
      <mat-panel-title class="top-expansion-panel-title">
        DPIP Screening
      </mat-panel-title>
    </mat-expansion-panel-header>

    <div class="dpip-panel-body">
      <app-dpip-screening
        [leadId]="leadDetails.leadId"
        [leadPhase]="dpipLeadPhase"
        [isEditable]="leadDetails?.phase === dpipLeadPhase && stepDetails?.stepStatus?.isEditable === true"
        [refreshHistoryVersion]="dpipHistoryRefreshVersion"
        (dpipBypassedChange)="onDpipBypassedChange($event)"
        (valueChange)="onDpipScreeningValidityChange($event)">
      </app-dpip-screening>
    </div>
  </mat-expansion-panel>
}
```

In **CBS Decision / CBS Implementation**, wrap the existing independent DPIP card:

```html
@if (isDpIpEnable()) {
  <mat-card class="my-2 dpip-cbs-card"
    [style.display]="dpipBypassed === true ? 'none' : null">
    <mat-card-header class="dpip-screen-header">
      <mat-card-title class="dpip-screen-title">DPIP Screening</mat-card-title>
    </mat-card-header>
    <mat-card-content class="dpip-screen-content">
      <app-dpip-screening
        [leadId]="leadDetails?.leadId"
        [leadPhase]="dpipLeadPhase"
        [isEditable]="leadDetails?.phase === dpipLeadPhase && stepDetails?.stepStatus?.isEditable === true"
        [refreshHistoryVersion]="dpipHistoryRefreshVersion"
        (dpipBypassedChange)="onDpipBypassedChange($event)"
        (valueChange)="onDpipScreeningValidityChange($event)">
      </app-dpip-screening>
    </mat-card-content>
  </mat-card>
}
```

These parent snippets belong **inside the existing lead-details guard**. Reuse the actual parent editability and refresh bindings if they have different names; do not duplicate properties. The `@if` controls the global feature **only**. Leave the separate `[style.display]` condition for `dpipBypassed`, because the child must mount and fetch DPIP history before it can emit that lead-specific bypass value.

Digital Verification must also account for the feature flag in its existing `isScreeningValid` TypeScript getter (which can remain a getter because it is used by TypeScript):

```ts
get isScreeningValid(): boolean {
  if (!this.appStateService.loaded()) return false;
  if (!this.nameScreeningValidity.valid) return false;
  if (!this.isDpIpEnable()) return true;
  return this.dpipBypassed === true ||
    (this.dpipBypassed === false && this.dpipScreeningValidity.valid);
}
```

Retain all other conditions in `canApprove` (CSP, deviations, address mapping, permissions). Apply the same distinction if CBS has any screening-dependent decision gate. This prevents the absent child from permanently blocking approval when DPIP is globally disabled, and prevents an unresolved bypass from clearing approval when the feature is enabled.

**Important correction in the local DPIP child shown in screenshots:** `isDpIpEnable` is a **global feature flag**, not the lead-specific `dpipBypassed`. Do not replace the backend bypass validation with `typeof this.isDpIpEnable !== 'boolean'` (a defaulted boolean always passes), or emit `this.isDpIpEnable` through `dpipBypassedChange`. The shared component should continue to check `typeof res.body.dpipBypassed === 'boolean'` and emit `res.body.dpipBypassed`. The parent owns the feature flag; the shared component owns the backend bypass. The current repository shared DPIP component already has the correct bypass handling, so no child change is needed.

**Test both parents:** app-state unloaded → no DPIP API or approval; flag false → Name Screening only; flag true with bypass false → DPIP visible and its result required; flag true with bypass true → DPIP hidden and only Name Screening required; flag switches after initial load → panel state follows the signal without a reload.

### Avoid circular rendering dependency

`dpipBypassed` currently comes from the DPIP history/trigger response's `body.dpipBypassed`. If the DPIP child is wrapped in `@if (dpipBypassed === false)`, it will not mount while the flag is undefined, so the GET request will never execute.

Until the backend exposes the bypass flag through an independent lead-details/configuration API, keep the DPIP child mounted and use `[style.display]="dpipBypassed === true ? 'none' : null"` on its **parent panel/card**. This allows the history call to run. It means the panel may be briefly visible while the flag is unknown; for a strictly enforced bypass before any DPIP action, the backend must provide the flag independently and the UI must gate the trigger accordingly. A bypassed case should not automatically trigger DPIP.

Never put `<app-dpip-screening>` inside `<mat-expansion-panel-header>` or inside another expansion panel. The header must contain only its title; the child belongs in the panel body.

## Common parent .ts integration

Import `DpipScreeningComponent` and `IDpipBlockValidity` as appropriate for your existing standalone component/module. Keep `NameScreeningComponent` and its validity handling unchanged.

```ts
dpipBypassed: boolean | undefined = undefined;
dpipScreeningValidity: IDpipBlockValidity = { valid: false };

onDpipBypassedChange(value: boolean | undefined): void {
  this.dpipBypassed = value;
}

onDpipScreeningValidityChange(value: IDpipBlockValidity): void {
  this.dpipScreeningValidity = value;
}

get isScreeningValid(): boolean {
  if (!this.appStateService.loaded()) return false;
  if (!this.nameScreeningValidity.valid) return false;
  if (!this.isDpIpEnable()) return true;
  return this.dpipBypassed === true ||
    (this.dpipBypassed === false && this.dpipScreeningValidity.valid);
}
```

### Digital Verification: ensure the approval button uses both validity flags

A common bug in the host app is checking `this.nameScreeningValidity && this.dpipScreeningValidity.valid`. **This is incorrect**: `nameScreeningValidity` is an object, so it is truthy even when `nameScreeningValidity.valid` is false (e.g. Name Screening MATCH_FOUND and DPIP NO_MATCH). Always use **both** `.valid` properties.

The actual host app is not in this repository. Inside its `digital-verification.component.ts`, preserve every existing approval prerequisite (deviations, CSP, CBS address mapping, permissions), but replace any standalone `nameScreeningValidity.valid` condition in `canApprove` with `this.isScreeningValid`. For example:

```ts
get canApprove(): boolean {
  return (
    this.isAllDeviationOverridden === true &&
    this.cspValidity.valid &&
    this.isScreeningValid &&
    (!this.isIndianAddressExistInLead || this.cbsAddressMappingExist)
  );
}
```

Also ensure the **Approve** button binds to `[disabled]="!canApprove"`. As a defensive check, put `if (!this.canApprove) return;` at the start of `approve()`, before opening its confirmation dialog or sending the API request. Do not alter `reject()`.

For the tooltip, display a screening-specific message **before** the pending-deviations message when `!this.isScreeningValid`. For example:

```ts
get toolTipForPendingAction(): string {
  if (this.dpipBypassed === undefined) {
    return 'Screening configuration is unavailable.';
  }
  if (!this.nameScreeningValidity.valid) {
    return 'Approval blocked: Name Screening has a match, error, or pending result.';
  }
  if (this.dpipBypassed === false && !this.dpipScreeningValidity.valid) {
    return 'Approval blocked: DPIP screening has a match, error, or pending result.';
  }
  return this.PENDING_DEVIATIONS_TOOLTIP;
}
```

If an existing application-specific tooltip handles CSP or other approval blockers, retain those cases as well. `isAllDeviationOverridden` can still independently be false, so screening is not the only reason approval may be blocked. If the tooltip is attached directly to a disabled Angular Material button, display it on an enabled wrapper so it remains accessible.

Reset bypass and both validity values **when the active lead changes**, not on every change-detection cycle. Name Screening is always rendered and should **not** lose its validity merely because DPIP history emits `undefined` during a reload.

The DPIP child emits `undefined` when history is reset or unavailable. It emits true/false only after a valid response with matching lead and phase. The output is asynchronous.

## Digital Verification HTML

Within the existing `mat-accordion` and existing `@if (leadDetails)` guard, retain the complete original Name Screening panel with its bindings **without a bypass condition**, followed by a sibling DPIP panel:

```html
<!-- EXISTING full Name Screening expansion panel: always visible -->

<mat-expansion-panel
  class="mat-elevation-z0 top-expansion-panel"
  [expanded]="true"
  [style.display]="dpipBypassed === true ? 'none' : null">

  <mat-expansion-panel-header class="top-expansion-panel-header">
    <mat-panel-title class="top-expansion-panel-title">
      DPIP Screening
    </mat-panel-title>
  </mat-expansion-panel-header>

  <div class="container">
    <app-dpip-screening
      [leadId]="leadDetails.leadId"
      [leadPhase]="dpipLeadPhase"
      [isEditable]="isDpipEditable"
      (dpipBypassedChange)="onDpipBypassedChange($event)"
      (valueChange)="onDpipScreeningValidityChange($event)">
    </app-dpip-screening>
  </div>
</mat-expansion-panel>
```

Declare `readonly dpipLeadPhase = NriLeadPhase.DIGITAL_VERIFICATION;`. Bind `isDpipEditable` to the actual Digital Verification step editability and user authorization; avoid hardcoding true. Do not add `[refreshHistoryVersion]` to Digital Verification unless that parent has a defined refresh counter. **Visual styling:** the shared DPIP component automatically applies a 70%-wide centered content layout only when `leadPhase` is `DIGITAL_VERIFICATION` (full width on narrower screens). No parent CSS change is required, and the existing CBS Implementation styling remains unchanged.

### First-time manual trigger

On GET history response with `success:true`, no `body`, and a matching no-history message (either **"No DPIP history found..."** or **"No DPIP screening history found..."**), DPIP displays a manual **Trigger DPIP** action in an **editable Digital Verification or CBS Implementation** step. An unrelated successful response without a body is not automatically treated as missing history, to avoid duplicate screening requests. Clicking it calls the existing trigger API by lead ID. It does **not** trigger automatically. When the trigger response contains a complete DPIP body with a matching lead ID and phase, it is processed directly (like Name Screening). If the trigger response returns `success:true` but no `body` (acknowledgement only), the component calls the phase-specific **Get DPIP History** API once to load the new record. If the record is not yet ready, the UI displays no history and does **not** automatically retry or re-trigger. Confirm that the backend trigger endpoint chooses `CBS_IMPLEMENTATION` when called from CBS. If a trigger fails or times out, inspect history before trying again to avoid duplicate screening attempts.

## CBS Decision HTML

Within the existing `leadDetails` guard, retain the full original Name Screening mat-card **unconditionally** with its existing `[shouldGetNameScreeningHistory]` and `(valueChange)` bindings.

Render DPIP as an independent card, not nested in the Name Screening card:

```html
<mat-card class="my-2" [style.display]="dpipBypassed === true ? 'none' : null">
  <mat-card-header class="name-screen-header">
    <mat-card-title class="name-screen-title">DPIP Screening</mat-card-title>
  </mat-card-header>

  <mat-card-content class="name-screen-content">
    <app-dpip-screening
      [leadId]="leadDetails.leadId"
      [leadPhase]="dpipLeadPhase"
      [isEditable]="isDpipEditable"
      [refreshHistoryVersion]="dpipHistoryRefreshVersion"
      (dpipBypassedChange)="onDpipBypassedChange($event)"
      (valueChange)="onDpipScreeningValidityChange($event)">
    </app-dpip-screening>
  </mat-card-content>
</mat-card>
```

Declare `readonly dpipLeadPhase = NriLeadPhase.CBS_IMPLEMENTATION;` and `dpipHistoryRefreshVersion = 0;` if not already present. To refresh both screening histories, preserve the original Name Screening refresh **for either flag value**, and additionally refresh DPIP:

```ts
checkForNameScreeningHistory(): void {
  if (!this.leadDetails) return;
  this.shouldGetNameScreeningHistory = true;
  this.dpipScreeningValidity = { valid: false };
  this.dpipHistoryRefreshVersion++;
}
```

The DPIP child displays **Trigger DPIP** when no CBS-specific history exists and the phase is `CBS_IMPLEMENTATION`; the button is enabled only for editable steps. After history exists, **Re-Trigger DPIP** appears in the top-right of the DPIP content, aligned like Name Screening. Following backend team confirmation, the frontend no longer gates this action on `retriggerAllowed`; it still checks step editability, loading state, supported phase, and that `dpipBypassed` is false. Backend authorization and duplicate-request controls must remain enforced on the server. The separate **Reload history** button has been removed; **Retry** is retained only for an API error.

## Data handling changes included in this repository

The backend samples returned **objects** for `body.request` and `body.response`; earlier responses sometimes used JSON strings. The component now supports both types.

- `request.EIS_PAYLOAD.PAYLOAD.identifiers`: displays the request identifier type and value.
- **Displayed EIS Processing** is bound to outer `body.errorDescription` (null is shown as `N/A`), per review feedback. Do **not** use `response.EIS_RESPONSE.payload.status` for this UI label.
- **Displayed EIS Result** is bound to outer `body.status` (null is shown as `Pending / unavailable`), per review feedback. Do **not** use `response.EIS_RESPONSE.payload.payload.status` for this UI label.
- Nested EIS status fields remain available internally for conservative consistency/error validation, but they are not the displayed values for these two labels.
- `response.EIS_RESPONSE.payload.payload.matched_identifiers`: displays the count only; match-detail layout needs the actual non-empty response schema.
- `body.status`: controls the DPIP decision display and **provisional** approval validity. The backend sample confirms `NO_MATCH`; the UI also recognizes `MATCH`/`MATCH_FOUND` and `API_ERROR`/`ERROR`/`FAILED` (the exact error and match strings must be confirmed with the backend team). No Match is the **only** value that can emit `valid: true`.
- If `errorDescription`, an EIS error code/description, or an EIS failure is present, the UI displays API Error and emits invalid screening. A contradictory EIS match response prevents `NO_MATCH` from being accepted as valid.
- Missing/unrecognized status shows Pending / unavailable and emits `valid: false`; a nested EIS `NO_MATCH` alone does not override a missing `body.status`.
- Match Found shows a warning; No Match shows success; API Error shows an explicit error. Full matched-record details still require a non-empty backend EIS sample.
- `body.retriggerAllowed`: still part of the response model, but **not used for frontend re-trigger eligibility** per backend team's confirmed workflow; server-side authorization still applies.

The component layout now uses wrapping controls and an overflow-safe identifier table. **It cannot repair a parent template that nests DPIP content inside a Material expansion-panel header**; fix the parent as shown above.

## Verification checklist

1. History GET executes for Digital Verification and CBS Implementation with the correct lead and phase.
2. A completed response with a `body` shows Type and Value from request identifiers, DPIP status, EIS processing/result and timestamp.
3. When the bypass flag is true, Name Screening remains visible but DPIP is hidden. When false, both are visible.
4. For a lead with no history in either Digital Verification or CBS Implementation, **Trigger DPIP** appears and is enabled only for an editable step.
5. After history exists, **Re-Trigger DPIP** is enabled for editable, non-bypassed leads even when `retriggerAllowed:false` in the response. The server must still authorize the actual action.
6. Match Found, API Error, unknown/pending status, or contradictory EIS results do not enable approval.
7. A small viewport shows scrolling/wrapping rather than overlapping content.
8. Sensitive identifiers are displayed only according to bank-approved masking and user access rules.

Neither compilation nor real backend testing can be performed from this reference repository alone.
