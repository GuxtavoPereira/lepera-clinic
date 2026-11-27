import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  JwtAuthGuard,
  type AuthUser,
} from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { requestContext } from '../audit/request-context';
import { AvailabilityService } from './availability.service';
import { CreateScheduleBlockDto } from './dto/create-schedule-block.dto';
import { ReplaceAvailabilityDto } from './dto/replace-availability.dto';

type Req = {
  user: AuthUser;
  ip?: string;
  headers: Record<string, string | string[] | undefined>;
};

@Controller('availability')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AvailabilityController {
  constructor(private readonly availability: AvailabilityService) {}

  // GET /api/availability/mine — grade semanal do profissional logado
  @Get('mine')
  @Roles('DOCTOR')
  findMine(@Req() req: Req) {
    return this.availability.findMine(req.user);
  }

  // PUT /api/availability/mine — substitui a grade semanal
  @Put('mine')
  @Roles('DOCTOR')
  replaceMine(@Body() dto: ReplaceAvailabilityDto, @Req() req: Req) {
    return this.availability.replaceMine(req.user, dto, requestContext(req));
  }

  // GET /api/availability/doctor/:doctorId — consulta (agendamento)
  @Get('doctor/:doctorId')
  @Roles('ADMIN', 'RECEPTIONIST', 'PATIENT', 'DOCTOR')
  findForDoctor(@Param('doctorId') doctorId: string) {
    return this.availability.findForDoctor(doctorId);
  }

  // AGE-03: Bloqueios pontuais, férias e feriados
  @Get('blocks')
  @Roles('ADMIN', 'RECEPTIONIST', 'DOCTOR')
  listBlocks(@Req() req: Req) {
    return this.availability.listBlocks(req.user);
  }

  @Post('blocks')
  @Roles('ADMIN', 'RECEPTIONIST', 'DOCTOR')
  createBlock(@Body() dto: CreateScheduleBlockDto, @Req() req: Req) {
    return this.availability.createBlock(req.user, dto, requestContext(req));
  }

  @Delete('blocks/:id')
  @Roles('ADMIN', 'RECEPTIONIST', 'DOCTOR')
  deleteBlock(@Param('id', ParseUUIDPipe) id: string, @Req() req: Req) {
    return this.availability.deleteBlock(id, req.user, requestContext(req));
  }
}
