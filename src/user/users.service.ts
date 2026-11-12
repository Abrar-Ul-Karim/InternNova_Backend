
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';
import { Company } from '../company/entities/company.entity';
import * as bcrypt from 'bcrypt';
import { MailService } from '../mail/mail.service';

type SafeUser = Omit<User, 'passwordHash' | 'hashedRefreshToken'>;

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    @InjectRepository(Company)
    private readonly companyRepo: Repository<Company>,
    private readonly mailService: MailService,
  ) { }

  private toSafeUser(user: User): SafeUser {
    const {
      passwordHash,
      hashedRefreshToken,
      ...safeUser
    } = user;

    return safeUser;
  }

  async create(userData: any): Promise<SafeUser> {
    if (userData.role === UserRole.ADMIN) {
      throw new ForbiddenException('Admin account cannot be created through registration');
    }

    const existingEmail = await this.findByEmail(userData.email);
    if (existingEmail) {
      throw new ConflictException('Email already exists');
    }

    if (userData.phone) {
      const existingPhone = await this.usersRepo.findOne({
        where: { phone: userData.phone },
      });
      if (existingPhone) {
        throw new ConflictException('Phone number already exists');
      }
    }

    let passwordHash = userData.passwordHash;
    if (userData.password && !passwordHash) {
      const salt = await bcrypt.genSalt(10);
      passwordHash = await bcrypt.hash(userData.password, salt);
    }

    let companyEntity: Company | null = null;
    if (userData.role === UserRole.HR && userData.companyName) {
      companyEntity = await this.companyRepo.findOne({
        where: { name: userData.companyName },
      });
      if (!companyEntity) {
        companyEntity = this.companyRepo.create({
          name: userData.companyName,
          industry: userData.industry || 'General',
        });
        companyEntity = await this.companyRepo.save(companyEntity);
      }
    }

    const { password, companyName, industry, ...userEntityData } = userData;

    const newUser = this.usersRepo.create({
      ...userEntityData,
      passwordHash,
      hashedRefreshToken: null,
      company: companyEntity || userData.company || undefined,
    } as Partial<User>);

    const savedUser = await this.usersRepo.save(newUser);

    if (savedUser.email) {
      this.mailService
        .sendProfileCreationEmail(
          savedUser.email,
          savedUser.firstName || 'User',
        )
        .catch((error) =>
          console.error('Failed to send welcome email:', error),
        );
    }

    return this.toSafeUser(savedUser);
  }

  async findAll(): Promise<SafeUser[]> {
    const users = await this.usersRepo.find({
      relations: { company: true },
    });

    return users.map((user) => this.toSafeUser(user));
  }

  async findOne(id: number): Promise<SafeUser> {
    const user = await this.usersRepo.findOne({
      where: { id },
      relations: { company: true },
    });

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    return this.toSafeUser(user);
  }

  async findByEmail(email: string): Promise<User | null> {
    return await this.usersRepo.findOne({ where: { email } });
  }

  async update(
    id: number,
    updateData: Partial<User>,
    allowRole = false,
  ): Promise<SafeUser> {
    const existingUser = await this.usersRepo.findOne({
      where: { id },
    });

    if (!existingUser) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    const allowedFields = [
      'firstName',
      'lastName',
      'email',
      'phone',
      'profilePictureUrl',
    ];

    if (allowRole) {
      allowedFields.push('role');
    }

    const safeUpdateData: Partial<User> = {};

    for (const field of allowedFields) {
      if (field in updateData) {
        (safeUpdateData as any)[field] = (updateData as any)[field];
      }
    }

    if (Object.keys(safeUpdateData).length === 0) {
      throw new BadRequestException('No valid fields provided for update');
    }

    if (
      safeUpdateData.email &&
      safeUpdateData.email !== existingUser.email
    ) {
      const existingEmail = await this.findByEmail(safeUpdateData.email);
      if (existingEmail) {
        throw new ConflictException('Email already exists');
      }
    }

    if (
      safeUpdateData.phone &&
      safeUpdateData.phone !== existingUser.phone
    ) {
      const existingPhone = await this.usersRepo.findOne({
        where: { phone: safeUpdateData.phone },
      });

      if (existingPhone) {
        throw new ConflictException('Phone number already exists');
      }
    }

    await this.usersRepo.update(id, safeUpdateData);

    const updatedUser = await this.usersRepo.findOne({
      where: { id },
      relations: { company: true },
    });

    if (!updatedUser) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    if (updatedUser.email) {
      this.mailService
        .sendProfileUpdateEmail(
          updatedUser.email,
          updatedUser.firstName || 'User',
        )
        .catch((error) =>
          console.error('Failed to send update email:', error),
        );
    }

    return this.toSafeUser(updatedUser);
  }

  async setRefreshTokenHash(
    id: number,
    hash: string,
  ): Promise<void> {
    await this.usersRepo.update(id, {
      hashedRefreshToken: hash,
    });
  }

  async getRefreshTokenHash(id: number): Promise<string | null> {
    const user = await this.usersRepo.findOne({
      where: { id },
      select: {
        id: true,
        hashedRefreshToken: true,
      },
    });

    return user?.hashedRefreshToken || null;
  }

  async clearRefreshTokenHash(id: number): Promise<void> {
    await this.usersRepo.update(id, {
      hashedRefreshToken: null,
    });
  }

  async changePassword(
    id: number,
    currentPassword: string,
    newPassword: string,
  ): Promise<{ message: string }> {
    const user = await this.usersRepo.createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.id = :id', { id })
      .getOne();

    if (!user) {
      throw new NotFoundException(`User with ID ${id} not found`);
    }

    if (!user.passwordHash) {
      throw new BadRequestException('Password is not set for this account');
    }

    const isMatched = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isMatched) {
      throw new BadRequestException('Current password is incorrect');
    }

    const isSamePassword = await bcrypt.compare(newPassword, user.passwordHash);
    if (isSamePassword) {
      throw new BadRequestException('New password must be different from current password');
    }

    const salt = await bcrypt.genSalt(10);
    const newPasswordHash = await bcrypt.hash(newPassword, salt);

    await this.usersRepo.update(id, {
      passwordHash: newPasswordHash,
      hashedRefreshToken: null,
    });

    if (user.email) {
      this.mailService
        .sendProfileUpdateEmail(user.email, user.firstName || 'User')
        .catch((error) =>
          console.error('Failed to send password update email:', error),
        );
    }

    return { message: 'Password updated successfully' };
  }

  async remove(id: number): Promise<void> {
    await this.findOne(id);
    await this.usersRepo.softDelete(id);
  }
}

