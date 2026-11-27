import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateScheduleBlockDto {
  /** Opcional: nulo = feriado/bloqueio geral da clínica (somente admin/recepção). */
  @IsOptional()
  @IsUUID()
  doctorId?: string;

  @IsDateString()
  startDatetime!: string;

  @IsDateString()
  endDatetime!: string;

  @Transform(trim)
  @IsString()
  @MinLength(3, {
    message: 'Informe o motivo do bloqueio (mínimo 3 caracteres)',
  })
  @MaxLength(200)
  reason!: string;
}
