export enum DpipScreeningStatusEnum {
  MATCH = 'MATCH',
  NO_MATCH = 'NO_MATCH',
  API_ERROR = 'API_ERROR'
}

export const DpipIdentifierDisplayRecord:
  Record<string, string> = {
    PAN: 'PAN',
    MOBILE: 'Mobile Number',
    EMAIL: 'Email ID',
    PASSPORT: 'Passport'
};
