import { BadRequestException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../common/guards/jwt-auth.guard';
import type { DbClient } from '../../prisma/prisma.types';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { assertWithinAvailability } from './availability.check';
import { AvailabilityService } from './availability.service';

describe('AGE-03 — Bloqueios pontuais, férias e feriados (ScheduleBlock)', () => {
  const doctorActor: AuthUser = { sub: 'u-doc-1', role: 'DOCTOR' };

  it('assertWithinAvailability rejeita horário coberto por bloqueio/feriado', async () => {
    const db = {
      scheduleBlock: {
        findFirst: jest.fn().mockResolvedValue({
          reason: 'Feriado nacional',
          doctorId: null,
        }),
      },
      doctorAvailability: { findMany: jest.fn() },
    } as unknown as DbClient;

    await expect(
      assertWithinAvailability(
        db,
        'doc-1',
        new Date('2026-12-25T13:00:00Z'),
        new Date('2026-12-25T13:50:00Z'),
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('createBlock lista consultas afetadas sem cancelar nenhuma consulta automaticamente', async () => {
    const apptUpdate = jest.fn();
    const auditLog = jest.fn().mockResolvedValue(undefined);
    const tx = {
      scheduleBlock: {
        create: jest.fn().mockResolvedValue({
          id: 'blk-1',
          doctorId: 'doc-1',
          startDatetime: new Date('2026-12-10T11:00:00Z'),
          endDatetime: new Date('2026-12-10T21:00:00Z'),
          reason: 'Congresso de Psicologia',
          createdAt: new Date(),
          doctor: { user: { name: 'Dr. Roberto' } },
        }),
      },
      appointment: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'appt-1',
            startDatetime: new Date('2026-12-10T14:00:00Z'),
            patient: { user: { name: 'Lucas Pereira' } },
            doctor: { user: { name: 'Dr. Roberto' } },
          },
        ]),
        update: apptUpdate,
        updateMany: apptUpdate,
      },
    };
    const prisma = {
      db: {
        doctor: { findUnique: jest.fn().mockResolvedValue({ id: 'doc-1' }) },
        $transaction: jest.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
      },
    } as unknown as PrismaService;

    const service = new AvailabilityService(prisma, {
      log: auditLog,
    } as unknown as AuditService);

    const res = await service.createBlock(doctorActor, {
      startDatetime: '2026-12-10T11:00:00.000Z',
      endDatetime: '2026-12-10T21:00:00.000Z',
      reason: 'Congresso de Psicologia',
    });

    expect(res.affectedAppointments).toHaveLength(1);
    expect(res.affectedAppointments[0]?.patientName).toBe('Lucas Pereira');
    expect(apptUpdate).not.toHaveBeenCalled();
    expect(auditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'schedule_block.create' }),
      tx,
    );
  });

  it('bloqueia profissional tentando criar bloqueio para outro profissional (403) e intervalo inválido (400)', async () => {
    const prisma = {
      db: {
        doctor: { findUnique: jest.fn().mockResolvedValue({ id: 'doc-1' }) },
      },
    } as unknown as PrismaService;
    const service = new AvailabilityService(prisma, {
      log: jest.fn(),
    } as unknown as AuditService);

    await expect(
      service.createBlock(doctorActor, {
        startDatetime: '2026-12-10T15:00:00.000Z',
        endDatetime: '2026-12-10T14:00:00.000Z',
        reason: 'Intervalo invertido',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await expect(
      service.createBlock(doctorActor, {
        doctorId: 'doc-other',
        startDatetime: '2026-12-10T11:00:00.000Z',
        endDatetime: '2026-12-10T15:00:00.000Z',
        reason: 'Tentativa alheia',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
