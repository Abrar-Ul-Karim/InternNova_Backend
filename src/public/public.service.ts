
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { User, UserRole } from '../user/entities/user.entity';
import { Company } from '../company/entities/company.entity';
import { Internship } from '../internship/entities/internship.entity';

@Injectable()
export class PublicService {
    constructor(
        @InjectRepository(User)
        private readonly userRepo: Repository<User>,

        @InjectRepository(Company)
        private readonly companyRepo: Repository<Company>,

        @InjectRepository(Internship)
        private readonly internshipRepo: Repository<Internship>,
    ) { }

    //  Homepage Statistics
    async getStats() {
        const [
            totalStudents,
            totalInternships,
            totalCompanies,
            totalAlumni,
        ] = await Promise.all([
            this.userRepo.count({
                where: { role: UserRole.STUDENT },
            }),

            this.internshipRepo.count({
                where: { isActive: true },
            }),

            this.companyRepo.count({
                where: { isVerified: true },
            }),

            this.userRepo.count({
                where: { role: UserRole.ALUMNI },
            }),
        ]);

        return {
            totalStudents,
            totalInternships,
            totalCompanies,
            totalAlumni,
        };
    }




    // Latest Featured Internships
    async getFeaturedInternships(limit = 4) {
        const safeLimit = Math.min(Math.max(limit, 1), 12);

        return this.internshipRepo
            .createQueryBuilder('internship')
            .leftJoinAndSelect('internship.company', 'company')
            .select([
                'internship.id',
                'internship.title',
                'internship.description',
                'internship.requirements',
                'internship.isActive',
                'internship.createdAt',
                'company.id',
                'company.name',
                'company.industry',
                'company.location',
            ])
            .where('internship.isActive = :active', {
                active: true,
            })
            .orderBy('internship.createdAt', 'DESC')
            .take(safeLimit)
            .getMany();
    }



    async getPublicCompanies(limit = 6) {
        const safeLimit = Math.min(Math.max(limit, 1), 20);

        return this.companyRepo.find({
            where: {
                isVerified: true,
            },
            select: {
                id: true,
                name: true,
                industry: true,
                description: true,
                location: true,
                isVerified: true,
            },
            order: {
                createdAt: 'DESC',
            },
            take: safeLimit,
        });
    }





    async getPublicAlumni(limit = 3) {
        const alumni = await this.userRepo
            .createQueryBuilder('user')
            .leftJoin('user.company', 'company')
            .select([
                'user.id',
                'user.firstName',
                'user.lastName',
                'user.profilePictureUrl',
                'user.companyName',
                'user.industry',
                'user.createdAt',
                'company.name',
                'company.industry',
            ])
            .where('user.role = :role', { role: 'ALUMNI' })
            .orderBy('user.createdAt', 'DESC')
            .take(limit)
            .getMany();

        return alumni.map((user) => ({
            id: user.id,
            name: `${user.firstName} ${user.lastName}`,
            profilePictureUrl: user.profilePictureUrl,
            companyName: user.companyName || user.company?.name || null,
            industry: user.industry || user.company?.industry || null,
        }));
    }



    //Homepage Categories (Based on Company Industry)
    async getCategories() {
        const categories = await this.companyRepo
            .createQueryBuilder('company')
            .select('company.industry', 'name')
            .addSelect('COUNT(internship.id)', 'count')
            .innerJoin(
                'company.internships',
                'internship',
                'internship.isActive = :active',
                { active: true },
            )
            .groupBy('company.industry')
            .orderBy('COUNT(internship.id)', 'DESC')
            .getRawMany();

        return categories.map((item) => ({
            name: item.name,
            count: Number(item.count),
        }));
    }
}

