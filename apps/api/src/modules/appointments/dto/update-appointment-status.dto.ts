import { IsIn } from 'class-validator';

export const OPERATIONAL_STATUS_TARGETS = [
  'CONFIRMED',
  'WAITING',
  'COMPLETED',
] as const;

export type OperationalStatusTarget =
  (typeof OPERATIONAL_STATUS_TARGETS)[number];

export class UpdateAppointmentStatusDto {
  @IsIn(OPERATIONAL_STATUS_TARGETS, {
    message:
      'Situação operacional inválida (use CONFIRMED, WAITING ou COMPLETED)',
  })
  status!: OperationalStatusTarget;
}
