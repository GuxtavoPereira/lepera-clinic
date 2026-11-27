import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AuthUser } from '../../common/guards/jwt-auth.guard';
import { PrismaService } from '../../prisma/prisma.service';
import type { DbClient } from '../../prisma/prisma.types';
import { AuditService } from '../audit/audit.service';
import type { RequestContext } from '../audit/request-context';
import { toMinutes } from './availability.check';
import { CreateScheduleBlockDto } from './dto/create-schedule-block.dto';
import {
  AvailabilitySlotDto,
  ReplaceAvailabilityDto,
} from './dto/replace-availability.dto';

const DAY_NAMES = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
];

/** Cada faixa precisa ter início < fim e não pode sobrepor outra do mesmo dia. */
export function validateSlots(slots: AvailabilitySlotDto[]) {
  for (const slot of slots) {
    if (toMinutes(slot.startTime) >= toMinutes(slot.endTime)) {
      throw new BadRequestException(
        `Em ${DAY_NAMES[slot.dayOfWeek]}, o horário final precisa ser depois do inicial`,
      );
    }
  }

  const byDay = new Map<number, AvailabilitySlotDto[]>();
  for (const slot of slots) {
    byDay.set(slot.dayOfWeek, [...(byDay.get(slot.dayOfWeek) ?? []), slot]);
  }

  for (const [day, daySlots] of byDay) {
    const sorted = [...daySlots].sort(
      (a, b) => toMinutes(a.startTime) - toMinutes(b.startTime),
    );
    for (let i = 1; i < sorted.length; i++) {
      if (toMinutes(sorted[i].startTime) < toMinutes(sorted[i - 1].endTime)) {
        throw new BadRequestException(
          `Há horários sobrepostos em ${DAY_NAMES[day]}`,
        );
      }
    }
  }
}

@Injectable()
export class AvailabilityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findMine(user: AuthUser) {
    const doctor = await this.requireDoctor(user);
    return this.list(this.prisma.db, doctor.id);
  }

  /** Para a recepção/paciente enxergarem os horários do profissional. */
  findForDoctor(doctorId: string) {
    return this.list(this.prisma.db, doctorId);
  }

  /** Substitui a grade semanal inteira (o editor envia a lista completa). */
  async replaceMine(
    user: AuthUser,
    dto: ReplaceAvailabilityDto,
    ctx: RequestContext = {},
  ) {
    validateSlots(dto.slots);
    const doctor = await this.requireDoctor(user);

    return this.prisma.db.$transaction(async (tx) => {
      await tx.doctorAvailability.deleteMany({
        where: { doctorId: doctor.id },
      });
      if (dto.slots.length > 0) {
        await tx.doctorAvailability.createMany({
          data: dto.slots.map((slot) => ({
            doctorId: doctor.id,
            dayOfWeek: slot.dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
          })),
        });
      }

      await this.audit.log(
        {
          actor: user,
          action: 'availability.update',
          resource: 'DoctorAvailability',
          resourceId: doctor.id,
          metadata: { slots: dto.slots.length },
          ...ctx,
        },
        tx,
      );

      return this.list(tx, doctor.id);
    });
  }

  /** AGE-03: Lista bloqueios pontuais, férias e feriados da clínica. */
  async listBlocks(user: AuthUser) {
    let where:
      { OR: Array<{ doctorId: null } | { doctorId: string }> } | undefined;
    if (user.role === 'DOCTOR') {
      const doctor = await this.requireDoctor(user);
      where = { OR: [{ doctorId: null }, { doctorId: doctor.id }] };
    }

    const items = await this.prisma.db.scheduleBlock.findMany({
      where,
      select: {
        id: true,
        doctorId: true,
        startDatetime: true,
        endDatetime: true,
        reason: true,
        createdAt: true,
        doctor: { select: { user: { select: { name: true } } } },
      },
      orderBy: { startDatetime: 'asc' },
      take: 100,
    });

    return {
      items: items.map((b) => ({
        id: b.id,
        doctorId: b.doctorId,
        doctorName: b.doctor?.user.name ?? null,
        scope: b.doctorId ? ('DOCTOR' as const) : ('CLINIC' as const),
        startDatetime: b.startDatetime,
        endDatetime: b.endDatetime,
        reason: b.reason,
        createdAt: b.createdAt,
      })),
    };
  }

  /**
   * AGE-03: Cria bloqueio pontual/férias/feriado SEM cancelar consultas já agendadas.
   * Retorna `affectedAppointments` para que a equipe trate manualmente qualquer conflito.
   */
  async createBlock(
    user: AuthUser,
    dto: CreateScheduleBlockDto,
    ctx: RequestContext = {},
  ) {
    const start = new Date(dto.startDatetime);
    const end = new Date(dto.endDatetime);
    if (
      !Number.isFinite(start.getTime()) ||
      !Number.isFinite(end.getTime()) ||
      end <= start
    ) {
      throw new BadRequestException(
        'A data/hora final do bloqueio deve ser posterior à inicial',
      );
    }

    let targetDoctorId: string | null = null;
    if (user.role === 'DOCTOR') {
      const doctor = await this.requireDoctor(user);
      if (dto.doctorId && dto.doctorId !== doctor.id) {
        throw new ForbiddenException(
          'Profissional só pode criar bloqueios na própria agenda',
        );
      }
      targetDoctorId = doctor.id;
    } else if (dto.doctorId) {
      const doctor = await this.prisma.db.doctor.findUnique({
        where: { id: dto.doctorId },
        select: { id: true },
      });
      if (!doctor) {
        throw new NotFoundException('Profissional não encontrado');
      }
      targetDoctorId = doctor.id;
    }

    return this.prisma.db.$transaction(async (tx) => {
      const block = await tx.scheduleBlock.create({
        data: {
          doctorId: targetDoctorId,
          startDatetime: start,
          endDatetime: end,
          reason: dto.reason,
          createdById: user.sub,
        },
        select: {
          id: true,
          doctorId: true,
          startDatetime: true,
          endDatetime: true,
          reason: true,
          createdAt: true,
          doctor: { select: { user: { select: { name: true } } } },
        },
      });

      const affected = await tx.appointment.findMany({
        where: {
          ...(targetDoctorId ? { doctorId: targetDoctorId } : {}),
          status: { notIn: ['CANCELLED', 'RESCHEDULED', 'COMPLETED'] },
          startDatetime: { lt: end },
          endDatetime: { gt: start },
        },
        select: {
          id: true,
          startDatetime: true,
          patient: { select: { user: { select: { name: true } } } },
          doctor: { select: { user: { select: { name: true } } } },
        },
        orderBy: { startDatetime: 'asc' },
        take: 25,
      });

      await this.audit.log(
        {
          actor: user,
          action: 'schedule_block.create',
          resource: 'ScheduleBlock',
          resourceId: block.id,
          metadata: {
            scope: targetDoctorId ? 'DOCTOR' : 'CLINIC',
            affectedAppointmentsCount: affected.length,
          },
          ...ctx,
        },
        tx,
      );

      return {
        block: {
          id: block.id,
          doctorId: block.doctorId,
          doctorName: block.doctor?.user.name ?? null,
          scope: block.doctorId ? ('DOCTOR' as const) : ('CLINIC' as const),
          startDatetime: block.startDatetime,
          endDatetime: block.endDatetime,
          reason: block.reason,
          createdAt: block.createdAt,
        },
        affectedAppointments: affected.map((a) => ({
          id: a.id,
          startDatetime: a.startDatetime,
          patientName: a.patient.user.name,
          doctorName: a.doctor.user.name,
        })),
      };
    });
  }

  async deleteBlock(id: string, user: AuthUser, ctx: RequestContext = {}) {
    const block = await this.prisma.db.scheduleBlock.findUnique({
      where: { id },
      select: { id: true, doctorId: true },
    });
    if (!block) {
      throw new NotFoundException('Bloqueio não encontrado');
    }

    if (user.role === 'DOCTOR') {
      const doctor = await this.requireDoctor(user);
      if (block.doctorId !== doctor.id) {
        throw new NotFoundException('Bloqueio não encontrado');
      }
    }

    await this.prisma.db.$transaction(async (tx) => {
      await tx.scheduleBlock.delete({ where: { id: block.id } });
      await this.audit.log(
        {
          actor: user,
          action: 'schedule_block.delete',
          resource: 'ScheduleBlock',
          resourceId: block.id,
          ...ctx,
        },
        tx,
      );
    });

    return { ok: true };
  }

  private list(db: DbClient, doctorId: string) {
    return db.doctorAvailability.findMany({
      where: { doctorId, isActive: true },
      select: { id: true, dayOfWeek: true, startTime: true, endTime: true },
      orderBy: [{ dayOfWeek: 'asc' }, { startTime: 'asc' }],
    });
  }

  private async requireDoctor(user: AuthUser) {
    const doctor = await this.prisma.db.doctor.findUnique({
      where: { userId: user.sub },
      select: { id: true },
    });
    if (!doctor) {
      throw new NotFoundException('Perfil profissional não encontrado');
    }
    return doctor;
  }
}
