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
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import {
  faInfoCircle,
  faSearch,
  faCheckCircle,
  faExclamationTriangle,
  faExclamationCircle,
  faSyncAlt
} from '@fortawesome/free-solid-svg-icons';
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

interface IDpipTableIdentifier extends IDpipIdentifier {
  isMatched: boolean;
}

@Component({
  selector: 'app-dpip-screening',
  standalone: true,
  imports: [
    CommonModule,
    MatButtonModule,
    MatTableModule,
    FontAwesomeModule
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

  dpipDetails?: ILeadDpipDto;
  eisResponse: IDpipEisResponse | null = null;

  identifiers: IDpipTableIdentifier[] = [];

  displayedColumns: string[] = [
    'serialNo',
    'type',
    'value'
  ];

  isLoading = false;
  noHistoryFound = false;
  historyLoadFailed = false;
  isScreeningPhase = false;
  isDigitalVerificationPhase = false;
  isNoMatch = false;
  isMatchFound = false;
  isApiError = false;
  screeningErrorDescription: string | null = null;
  matchedIdentifierCount: number | null = null;

  readonly identifierDisplayRecord =
    DpipIdentifierDisplayRecord;
  readonly icons = {
    info: faInfoCircle,
    search: faSearch,
    success: faCheckCircle,
    warning: faExclamationTriangle,
    error: faExclamationCircle,
    refresh: faSyncAlt
  };

  private destroyRef = inject(DestroyRef);
  private activeRequest?: Subscription;

  constructor(
    private dpipScreeningService: DpipScreeningService
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    this.isDigitalVerificationPhase =
      this.leadPhase === NriLeadPhase.DIGITAL_VERIFICATION;
    this.isScreeningPhase =
      this.isDigitalVerificationPhase ||
      this.leadPhase === NriLeadPhase.CBS_IMPLEMENTATION;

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
          if (res.success === true && !res.body) {
            this.isLoading = false;
            this.noHistoryFound = true;
            return;
          }

          this.processDpipResponse(res);
        },
        error: () => {
          this.resetScreeningData();
          this.historyLoadFailed = true;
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
          if (
            !res.success ||
            !res.body ||
            res.body.leadId !== this.leadId ||
            res.body.leadPhase !== this.leadPhase
          ) {
            this.getDpipScreeningHistory();
            return;
          }

          this.processDpipResponse(res);
        },
        error: () => {
          this.getDpipScreeningHistory();
        }
      });
  }

  private processDpipResponse(
    res: IDpipScreeningResponse
  ): void {
    this.isLoading = false;

    if (
      !res.success ||
      !res.body ||
      res.body.leadId !== this.leadId ||
      res.body.leadPhase !== this.leadPhase
    ) {
      this.resetScreeningData();
      this.historyLoadFailed = true;
      return;
    }

    this.dpipDetails = res.body;

    const matchedParameters = this.dpipDetails.matchedParameters;
    const matchedParameterTypes = new Set(
      (Array.isArray(matchedParameters) ? matchedParameters : [])
        .filter((type): type is string => typeof type === 'string')
        .map(type => type.trim().toUpperCase())
    );

    this.identifiers = this.parseIdentifiers(
      this.dpipDetails.request
    ).map(identifier => ({
      ...identifier,
      isMatched: matchedParameterTypes.has(identifier.type.trim().toUpperCase())
    }));

    this.eisResponse = this.readJsonObject(this.dpipDetails.response);
    const status = this.screeningStatus;
    this.isNoMatch = status === DpipScreeningStatusEnum.NO_MATCH;
    this.isMatchFound = status === DpipScreeningStatusEnum.MATCH;
    this.isApiError = status === DpipScreeningStatusEnum.API_ERROR;
    this.screeningErrorDescription =
      this.dpipDetails.errorDescription?.trim() ||
      this.eisResponse?.EIS_RESPONSE?.ERROR_DESCRIPTION?.trim() ||
      null;

    const matches =
      this.eisResponse?.EIS_RESPONSE?.payload?.payload?.matched_identifiers;
    this.matchedIdentifierCount = Array.isArray(matches)
      ? matches.length
      : null;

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

  private emitScreeningValidity(): void {

    this.valueChange.emit({
      valid: this.isNoMatch
    });
  }

  private resetScreeningData(): void {

    this.dpipDetails = undefined;
    this.eisResponse = null;
    this.identifiers = [];
    this.isLoading = false;
    this.noHistoryFound = false;
    this.historyLoadFailed = false;
    this.isNoMatch = false;
    this.isMatchFound = false;
    this.isApiError = false;
    this.screeningErrorDescription = null;
    this.matchedIdentifierCount = null;

    this.valueChange.emit({
      valid: false
    });
  }

  get canTriggerInitially(): boolean {
    return this.noHistoryFound &&
      this.isEditable &&
      !this.isLoading &&
      !!this.leadId &&
      this.isScreeningPhase;
  }

  get canRetrigger(): boolean {
    return this.isEditable &&
      !this.isLoading &&
      !!this.leadId &&
      this.isScreeningPhase &&
      !!this.dpipDetails;
  }

}
