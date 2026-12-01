import {
  Component,
  Input,
  Output,
  EventEmitter,
  OnChanges,
  SimpleChanges,
  inject,
  DestroyRef
} from '@angular/core';

import { CommonModule } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MatTableModule } from '@angular/material/table';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from
  '@angular/material/progress-spinner';

import { Subscription } from 'rxjs';
import { takeUntilDestroyed } from
  '@angular/core/rxjs-interop';

import { NriLeadPhase } from
  'src/app/nri/workflow/constants/lead.constants';

import {
  IDpipScreeningResponse,
  ILeadDpipDto,
  IDpipIdentifier,
  IDpipRequest,
  IDpipEisResponse,
  IDpipBlockValidity
} from './dpip-screening.model';

import {
  DpipScreeningStatusEnum,
  DpipIdentifierDisplayRecord
} from './dpip-screening.constants';

import { DpipScreeningService } from
  './dpip-screening.service';

@Component({
  selector: 'app-dpip-screening',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatTableModule,
    MatIconModule,
    MatProgressSpinnerModule
  ],
  templateUrl: './dpip-screening.component.html',
  styleUrl: './dpip-screening.component.scss'
})
export class DpipScreeningComponent implements OnChanges {

  @Input() leadId?: string;
  @Input() leadPhase?: NriLeadPhase;
  @Input() isEditable = false;
  @Input() refreshHistoryVersion = 0;

  @Output() valueChange =
    new EventEmitter<IDpipBlockValidity>();

  @Output() dpipBypassedChange =
    new EventEmitter<boolean | undefined>(true);

  dpipDetails?: ILeadDpipDto;
  eisResponse: IDpipEisResponse | null = null;

  identifiers: IDpipIdentifier[] = [];
  private matchedParameterTypes = new Set<string>();

  displayedColumns: string[] = [
    'serialNo',
    'type',
    'value'
  ];

  isLoading = false;
  errorMessage = '';
  noHistoryFound = false;

  readonly identifierDisplayRecord =
    DpipIdentifierDisplayRecord;

  private destroyRef = inject(DestroyRef);
  private activeRequest?: Subscription;

  constructor(
    private dpipScreeningService: DpipScreeningService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {

    if (
      changes['leadId'] ||
      changes['leadPhase'] ||
      changes['refreshHistoryVersion']
    ) {
      if (this.leadId && this.leadPhase) {
        this.getDpipScreeningHistory();
      } else {
        this.activeRequest?.unsubscribe();
        this.resetScreeningData();
      }
    }
  }

  getDpipScreeningHistory(): void {

    if (!this.leadId || !this.leadPhase) {
      return;
    }

    this.activeRequest?.unsubscribe();
    this.resetScreeningData();
    this.isLoading = true;

    this.activeRequest = this.dpipScreeningService
      .getDpipScreeningHistory(
        this.leadId,
        this.leadPhase
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: IDpipScreeningResponse) => {
          const noHistory =
            res.success === true &&
            !res.body &&
            res.messages?.some(
              message =>
                typeof message === 'string' &&
                /no\s+dpip(?:\s+screening)?\s+history\s+found/i.test(message)
            ) === true;

          if (noHistory) {
            this.isLoading = false;
            this.noHistoryFound = true;
            return;
          }

          this.processDpipResponse(res);
        },
        error: () => {
          this.handleApiError(
            'Unable to fetch DPIP screening history.'
          );
        }
      });
  }

  triggerDpipScreening(): void {

    if (
      !this.leadId ||
      !this.leadPhase ||
      (!this.canTriggerInitially && !this.canRetrigger)
    ) {
      return;
    }

    this.activeRequest?.unsubscribe();
    this.resetScreeningData();
    this.isLoading = true;

    this.activeRequest = this.dpipScreeningService
      .triggerDpipScreening(this.leadId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (res: IDpipScreeningResponse) => {
          if (res.success === true && !res.body) {
            this.getDpipScreeningHistory();
            return;
          }

          this.processDpipResponse(res);
        },
        error: () => {
          this.handleApiError(
            'Unable to trigger DPIP screening.'
          );
        }
      });
  }

  private processDpipResponse(
    res: IDpipScreeningResponse
  ): void {

    this.isLoading = false;

    if (!res.success || !res.body) {
      this.handleApiError(
        res.messages?.join(', ') ||
        'DPIP screening details are unavailable.'
      );
      return;
    }

    if (
      res.body.leadId !== this.leadId ||
      res.body.leadPhase !== this.leadPhase
    ) {
      this.handleApiError(
        'DPIP screening details do not match the current lead and phase.'
      );
      return;
    }

    if (typeof res.body.dpipBypassed !== 'boolean') {
      this.handleApiError('DPIP bypass configuration is unavailable.');
      return;
    }

    this.dpipDetails = res.body;

    this.dpipBypassedChange.emit(this.dpipDetails.dpipBypassed);

    this.identifiers = this.parseIdentifiers(
      this.dpipDetails.request
    );
    this.matchedParameterTypes = new Set(
      (this.dpipDetails.matchedParameters ?? [])
        .filter((type): type is string => typeof type === 'string')
        .map(type => type.trim().toUpperCase())
    );
    this.eisResponse = this.readJsonObject(
      this.dpipDetails.response
    );

    this.emitScreeningValidity();
  }

  private readJsonObject<T extends object>(
    raw: T | string | null
  ): T | null {
    if (!raw) {
      return null;
    }

    try {
      const value: unknown =
        typeof raw === 'string' ? JSON.parse(raw) : raw;

      return value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
        ? value as T
        : null;
    } catch {
      return null;
    }
  }

  private parseIdentifiers(
    request: IDpipRequest | string | null
  ): IDpipIdentifier[] {
    const parsed = this.readJsonObject<IDpipRequest>(request);
    const identifiers =
      parsed?.EIS_PAYLOAD?.PAYLOAD?.identifiers;

    if (!Array.isArray(identifiers)) {
      return [];
    }

    return identifiers.filter(
      item =>
        item !== null &&
        typeof item === 'object' &&
        typeof item.type === 'string' &&
        typeof item.value === 'string'
    );
  }

  isMatchedIdentifier(identifier: IDpipIdentifier): boolean {
    return this.matchedParameterTypes.has(identifier.type.trim().toUpperCase());
  }

  get screeningStatus(): DpipScreeningStatusEnum | null {
    if (!this.dpipDetails) {
      return null;
    }

    const status = this.dpipDetails.status?.trim().toUpperCase() ?? '';
    const eisProcessing =
      this.eisResponse?.EIS_RESPONSE?.payload?.status?.trim().toUpperCase() ?? '';
    const eisErrorCode =
      this.eisResponse?.EIS_RESPONSE?.ERROR_CODE?.trim();
    const eisErrorDescription =
      this.eisResponse?.EIS_RESPONSE?.ERROR_DESCRIPTION?.trim();

    if (
      this.dpipDetails.errorDescription?.trim() ||
      eisErrorCode ||
      eisErrorDescription ||
      ['API_ERROR', 'ERROR', 'FAILED', 'FAILURE'].includes(status) ||
      ['API_ERROR', 'ERROR', 'FAILED', 'FAILURE'].includes(eisProcessing)
    ) {
      return DpipScreeningStatusEnum.API_ERROR;
    }

    if (status === DpipScreeningStatusEnum.MATCH ||
        status === 'MATCH_FOUND') {
      return DpipScreeningStatusEnum.MATCH;
    }

    if (status === DpipScreeningStatusEnum.NO_MATCH ||
        status === 'NO_MATCH_FOUND') {
      const eisOutcome =
        this.eisResponse?.EIS_RESPONSE?.payload?.payload?.status
          ?.trim().toUpperCase();
      const eisMatch =
        this.eisResponse?.EIS_RESPONSE?.payload?.payload?.match;
      if (eisOutcome === 'MATCH' ||
          eisOutcome === 'MATCH_FOUND' ||
          eisMatch === true) {
        return null;
      }
      return DpipScreeningStatusEnum.NO_MATCH;
    }

    return null;
  }

  get isNoMatch(): boolean {
    return this.screeningStatus === DpipScreeningStatusEnum.NO_MATCH;
  }

  get isMatchFound(): boolean {
    return this.screeningStatus === DpipScreeningStatusEnum.MATCH;
  }

  get isApiError(): boolean {
    return this.screeningStatus === DpipScreeningStatusEnum.API_ERROR;
  }

  get screeningErrorDescription(): string | null {
    return this.dpipDetails?.errorDescription?.trim() ||
      this.eisResponse?.EIS_RESPONSE?.ERROR_DESCRIPTION?.trim() ||
      null;
  }

  get matchedIdentifierCount(): number | null {
    const matches =
      this.eisResponse?.EIS_RESPONSE?.payload?.payload
        ?.matched_identifiers;

    return Array.isArray(matches) ? matches.length : null;
  }

  private emitScreeningValidity(): void {

    this.valueChange.emit({
      valid: this.isNoMatch
    });
  }

  private resetScreeningData(): void {

    this.dpipDetails = undefined;
    this.eisResponse = null;
    this.identifiers = [];
    this.matchedParameterTypes.clear();
    this.errorMessage = '';
    this.isLoading = false;
    this.noHistoryFound = false;

    this.valueChange.emit({
      valid: false
    });
    this.dpipBypassedChange.emit(undefined);
  }

  private handleApiError(message: string): void {

    this.resetScreeningData();
    this.errorMessage = message;
  }

  get canTriggerInitially(): boolean {
    return (
      this.noHistoryFound &&
      this.isEditable &&
      !this.isLoading &&
      !!this.leadId &&
      this.isScreeningPhase
    );
  }

  get canRetrigger(): boolean {
    return (
      this.isEditable &&
      !this.isLoading &&
      !!this.leadId &&
      this.isScreeningPhase &&
      this.dpipDetails?.dpipBypassed === false
    );
  }

  get isScreeningPhase(): boolean {
    return (
      this.leadPhase === NriLeadPhase.DIGITAL_VERIFICATION ||
      this.leadPhase === NriLeadPhase.CBS_IMPLEMENTATION
    );
  }

  get isDigitalVerificationPhase(): boolean {
    return this.leadPhase === NriLeadPhase.DIGITAL_VERIFICATION;
  }

}
