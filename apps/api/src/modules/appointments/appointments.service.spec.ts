import { BadRequestException, ConflictException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Prisma } from '@lepera/db';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { AppointmentsService } from './appointments.service';

describe('AppointmentsService', () => {
  const dto = {
    patientId: 'patient-1',
    doctorId: 'doctor-1',
    startDatetime: '2026-10-08T10:00:00.000Z',
    durationMinutes: 50,
    modality: 'IN_PERSON' as const,
    type: 'SESSION' as const,
  };
  const appointment = {
    id: 'appointment-1',
    ...dto,
    startDatetime: new Date(dto.startDatetime),
    endDatetime: new Date('2026-10-08T10:50:00.000Z'),
    status: 'SCHEDULED',
  };

  let service: AppointmentsService;
  let patientFindUnique: jest.Mock;
  let doctorFindUnique: jest.Mock;
  let receptionistFindUnique: jest.Mock;
  let appointmentFindFirst: jest.Mock;
  let appointmentCreate: jest.Mock;
  let availabilityFindMany: jest.Mock;
  let transaction: jest.Mock;
  let patientForUserFindUnique: jest.Mock;
  let doctorForUserFindUnique: jest.Mock;
  let appointmentFindMany: jest.Mock;
  let appointmentCount: jest.Mock;
  let auditLog: jest.Mock;

  it('rejects online appointments before any database write', async () => {
    await expect(
      service.create(
        { ...dto, modality: 'ONLINE' },
        { sub: 'admin', role: 'ADMIN' },
      ),
    ).rejects.toThrow('somente consultas presenciais');
    expect(transaction).not.toHaveBeenCalled();
    expect(appointmentCreate).not.toHaveBeenCalled();
  });

  beforeEach(async () => {
    patientFindUnique = jest.fn().mockResolvedValue({ id: dto.patientId });
    doctorFindUnique = jest.fn().mockResolvedValue({ id: dto.doctorId });
    receptionistFindUnique = jest
      .fn()
      .mockResolvedValue({ id: 'receptionist-1' });
    appointmentFindFirst = jest.fn().mockResolvedValue(null);
    appointmentCreate = jest.fn().mockResolvedValue(appointment);
    // sem horários cadastrados = sem restrição
    availabilityFindMany = jest.fn().mockResolvedValue([]);
    patientForUserFindUnique = jest
      .fn()
      .mockResolvedValue({ id: dto.patientId });
    doctorForUserFindUnique = jest.fn().mockResolvedValue({ id: dto.doctorId });
    appointmentFindMany = jest.fn().mockResolvedValue([appointment]);
    appointmentCount = jest.fn().mockResolvedValue(1);
    auditLog = jest.fn();

    const tx = {
      patient: { findUnique: patientFindUnique },
      doctor: { findUnique: doctorFindUnique },
      receptionist: { findUnique: receptionistFindUnique },
      doctorAvailability: { findMany: availabilityFindMany },
      appointment: {
        findFirst: appointmentFindFirst,
        create: appointmentCreate,
      },
    };
    transaction = jest.fn((callback: (client: typeof tx) => Promise<unknown>) =>
      callback(tx),
    );

    const module = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        { provide: AuditService, useValue: { log: auditLog } },
        {
          provide: PrismaService,
          useValue: {
            db: {
              $transaction: transaction,
              patient: { findUnique: patientForUserFindUnique },
              doctor: { findUnique: doctorForUserFindUnique },
              appointment: {
                findMany: appointmentFindMany,
                count: appointmentCount,
              },
            },
          },
        },
      ],
    }).compile();

    service = module.get(AppointmentsService);
  });

  it('creates an appointment with calculated end time and receptionist profile', async () => {
    await expect(
      service.create(dto, { sub: 'user-1', role: 'RECEPTIONIST' }),
    ).resolves.toEqual(appointment);

    expect(appointmentCreate).toHaveBeenCalledWith({
      data: {
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        receptionistId: 'receptionist-1',
        startDatetime: new Date(dto.startDatetime),
        endDatetime: new Date('2026-10-08T10:50:00.000Z'),
        durationMinutes: dto.durationMinutes,
        modality: dto.modality,
        type: dto.type,
        roomOrLink: undefined,
        receptionNotes: undefined,
      },
    });
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
    });
    expect(auditLog).toHaveBeenCalledWith(
      {
        actor: { sub: 'user-1', role: 'RECEPTIONIST' },
        action: 'appointment.create',
        resource: 'appointment',
        resourceId: 'appointment-1',
      },
      expect.anything(),
    );
  });

  it('rejects an appointment that overlaps an existing appointment', async () => {
    appointmentFindFirst.mockResolvedValue({ id: 'existing-appointment' });

    await expect(
      service.create(dto, { sub: 'admin-1', role: 'ADMIN' }),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(appointmentCreate).not.toHaveBeenCalled();
    expect(auditLog).not.toHaveBeenCalled();
  });

  describe('disponibilidade do profissional', () => {
    // 08/10/2026 é quinta-feira; 10:00 UTC = 07:00 em Brasília.
    const MONDAY_ONLY = [
      { dayOfWeek: 1, startTime: '08:00', endTime: '12:00' },
    ];

    it('recusa horário fora da disponibilidade cadastrada', async () => {
      availabilityFindMany.mockResolvedValue(MONDAY_ONLY);

      await expect(
        service.create(dto, { sub: 'admin-1', role: 'ADMIN' }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(appointmentCreate).not.toHaveBeenCalled();
    });

    it('encaixe (allowOutsideAvailability) ignora a disponibilidade', async () => {
      availabilityFindMany.mockResolvedValue(MONDAY_ONLY);

      await expect(
        service.create(
          {
            ...dto,
            allowOutsideAvailability: true,
            receptionNotes: '  Horário combinado com o profissional.  ',
          },
          { sub: 'admin-1', role: 'ADMIN' },
        ),
      ).resolves.toEqual(appointment);

      expect(availabilityFindMany).not.toHaveBeenCalled();
      expect(appointmentCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            receptionNotes: 'Horário combinado com o profissional.',
          }) as unknown,
        }),
      );
    });

    it('exige justificativa para encaixe fora da disponibilidade', async () => {
      await expect(
        service.create(
          { ...dto, allowOutsideAvailability: true, receptionNotes: '   ' },
          { sub: 'admin-1', role: 'ADMIN' },
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(appointmentCreate).not.toHaveBeenCalled();
    });

    it('aceita horário dentro da disponibilidade (quinta 07:00–07:50)', async () => {
      availabilityFindMany.mockResolvedValue([
        { dayOfWeek: 4, startTime: '07:00', endTime: '12:00' },
      ]);

      await expect(
        service.create(dto, { sub: 'admin-1', role: 'ADMIN' }),
      ).resolves.toEqual(appointment);
    });
  });

  it('lists the authenticated patient appointments with current statuses', async () => {
    await expect(
      service.findMine({ sub: 'patient-user-1', role: 'PATIENT' }),
    ).resolves.toEqual([appointment]);

    expect(patientForUserFindUnique).toHaveBeenCalledWith({
      where: { userId: 'patient-user-1' },
      select: { id: true },
    });
    expect(appointmentFindMany).toHaveBeenCalledWith({
      where: { patientId: dto.patientId },
      include: {
        doctor: { include: { user: { select: { name: true } } } },
      },
      orderBy: { startDatetime: 'desc' },
    });
  });

  it('lists only the authenticated doctor appointments with patient names', async () => {
    await expect(
      service.findMine({ sub: 'doctor-user-1', role: 'DOCTOR' }),
    ).resolves.toEqual([appointment]);

    expect(doctorForUserFindUnique).toHaveBeenCalledWith({
      where: { userId: 'doctor-user-1' },
      select: { id: true },
    });
    expect(appointmentFindMany).toHaveBeenCalledWith({
      where: { doctorId: dto.doctorId },
      include: {
        patient: { include: { user: { select: { name: true } } } },
      },
      orderBy: { startDatetime: 'asc' },
    });
  });

  it('agenda geral: pagina e filtra por escopo e status', async () => {
    const result = await service.findAll({
      page: 2,
      pageSize: 10,
      scope: 'upcoming',
      status: 'SCHEDULED',
    });

    expect(appointmentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          status: 'SCHEDULED',
          endDatetime: { gte: expect.any(Date) as unknown },
        },
        skip: 10,
        take: 10,
        orderBy: { startDatetime: 'asc' },
      }),
    );
    expect(result).toEqual({
      items: [appointment],
      page: 2,
      pageSize: 10,
      total: 1,
      totalPages: 1,
    });
  });

  it('filtra por profissional e pelos limites do dia em Brasília', async () => {
    await service.findAll({
      page: 1,
      pageSize: 10,
      scope: 'all',
      doctorId: 'doctor-1',
      day: '2026-11-12',
    });
    const where = {
      doctorId: 'doctor-1',
      startDatetime: { lt: new Date('2026-11-13T03:00:00.000Z') },
      AND: [{ endDatetime: { gt: new Date('2026-11-12T03:00:00.000Z') } }],
    };
    expect(appointmentCount).toHaveBeenCalledWith({ where });
    expect(appointmentFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where }),
    );
  });

  describe('updateOperationalStatus (AGE-05)', () => {
    it('avança SCHEDULED → CONFIRMED → WAITING → COMPLETED e notifica o psicólogo na chegada', async () => {
      const findUnique = jest
        .fn()
        .mockResolvedValueOnce({
          id: 'appt-1',
          status: 'SCHEDULED',
          doctorId: 'doctor-1',
          patientId: 'patient-1',
          patient: { userId: 'pat-u-1', user: { name: 'Lucas' } },
          doctor: { userId: 'doc-u-1' },
        })
        .mockResolvedValueOnce({ id: 'appt-1', status: 'WAITING' });
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const notifCreate = jest.fn().mockResolvedValue({});

      transaction.mockImplementationOnce((cb: (tx: unknown) => unknown) =>
        cb({
          appointment: { findUnique, updateMany },
          notification: { create: notifCreate },
          doctor: { findUnique: doctorFindUnique },
        }),
      );

      const res = await service.updateOperationalStatus(
        'appt-1',
        { status: 'WAITING' },
        { sub: 'rec-u-1', role: 'RECEPTIONIST' },
      );
      expect(res).toEqual({ id: 'appt-1', status: 'WAITING' });
      expect(notifCreate).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'doc-u-1',
            type: 'paciente_aguardando',
          }) as unknown,
        }),
      );
      expect(auditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'appointment.status_change',
          metadata: { from: 'SCHEDULED', to: 'WAITING' },
        }),
        expect.anything(),
      );
    });

    it('recusa transição inválida (ex.: COMPLETED → WAITING)', async () => {
      const findUnique = jest.fn().mockResolvedValue({
        id: 'appt-1',
        status: 'COMPLETED',
        doctorId: 'doctor-1',
        patientId: 'patient-1',
        patient: { userId: 'pat-u-1', user: { name: 'Lucas' } },
        doctor: { userId: 'doc-u-1' },
      });

      transaction.mockImplementationOnce((cb: (tx: unknown) => unknown) =>
        cb({
          appointment: { findUnique, updateMany: jest.fn() },
          notification: { create: jest.fn() },
          doctor: { findUnique: doctorFindUnique },
        }),
      );

      await expect(
        service.updateOperationalStatus(
          'appt-1',
          { status: 'WAITING' },
          { sub: 'rec-u-1', role: 'RECEPTIONIST' },
        ),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
