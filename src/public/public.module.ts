
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PublicController } from './public.controller';
import { PublicService } from './public.service';

import { User } from '../user/entities/user.entity';
import { Company } from '../company/entities/company.entity';
import { Internship } from '../internship/entities/internship.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      Company,
      Internship,
    ]),
  ],
  controllers: [PublicController],
  providers: [PublicService],
})
export class PublicModule { }

