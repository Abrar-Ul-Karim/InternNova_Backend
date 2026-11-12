
import {
  Controller,
  Get,
  Query,
  ParseIntPipe,
  DefaultValuePipe,
} from '@nestjs/common';

import { PublicService } from './public.service';

@Controller('public')
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
  ) { }

  // Homepage Statistics
  @Get('stats')
  getStats() {
    return this.publicService.getStats();
  }

  // Featured Internships
  @Get('featured-internships')
  getFeaturedInternships(
    @Query('limit', new DefaultValuePipe(4), ParseIntPipe)
    limit: number,
  ) {
    return this.publicService.getFeaturedInternships(limit);
  }

  // Verified Companies
  @Get('companies')
  getCompanies(
    @Query('limit', new DefaultValuePipe(6), ParseIntPipe)
    limit: number,
  ) {
    return this.publicService.getPublicCompanies(limit);
  }

  // Alumni Profiles
  @Get('alumni')
  getAlumni(
    @Query('limit', new DefaultValuePipe(3), ParseIntPipe)
    limit: number,
  ) {
    return this.publicService.getPublicAlumni(limit);
  }

  // Categories
  @Get('categories')
  getCategories() {
    return this.publicService.getCategories();
  }
}

