
import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';

import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../user/users.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { UserRole } from '../user/entities/user.entity';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) { }

  async register(registerDto: RegisterDto) {
    if (registerDto.role === UserRole.ADMIN) {
      throw new ForbiddenException('Admin registration is not allowed');
    }

    const existingUser = await this.usersService.findByEmail(
      registerDto.email,
    );

    if (existingUser) {
      throw new BadRequestException(
        'User with this email already exists',
      );
    }

    if (registerDto.role === UserRole.HR) {
      if (!registerDto.companyName) {
        throw new BadRequestException(
          'Company name is required for HR registration',
        );
      }

      if (!registerDto.industry) {
        throw new BadRequestException(
          'Industry is required for HR registration',
        );
      }
    }

    const hashedPassword = await bcrypt.hash(
      registerDto.password,
      10,
    );

    const {
      password,
      ...userData
    } = registerDto;

    const user = await this.usersService.create({
      ...userData,
      passwordHash: hashedPassword,
    });

    return user;
  }

  async login(loginDto: LoginDto) {
    const user = await this.usersService.findByEmail(
      loginDto.email,
    );

    if (!user || !user.passwordHash) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    const isPasswordValid = await bcrypt.compare(
      loginDto.password,
      user.passwordHash,
    );

    if (!isPasswordValid) {
      throw new UnauthorizedException(
        'Invalid email or password',
      );
    }

    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
    );

    await this.updateRefreshTokenHash(
      user.id,
      tokens.refreshToken,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      ...tokens,
    };
  }

  async refreshTokens(refreshToken: string) {
    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token is required');
    }

    let payload: { sub: number };

    try {
      payload = await this.jwtService.verifyAsync(refreshToken, {
        secret: this.getRefreshTokenSecret(),
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    let user;

    try {
      user = await this.usersService.findOne(payload.sub);
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw new UnauthorizedException('User no longer exists');
      }
      throw error;
    }

    const storedHash = await this.usersService.getRefreshTokenHash(user.id);

    if (!storedHash) {
      throw new UnauthorizedException('Refresh token is no longer valid');
    }

    const isTokenValid = await bcrypt.compare(refreshToken, storedHash);

    if (!isTokenValid) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
    );

    await this.updateRefreshTokenHash(
      user.id,
      tokens.refreshToken,
    );

    return {
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      ...tokens,
    };
  }

  async logout(userId: number) {
    await this.usersService.clearRefreshTokenHash(userId);

    return {
      message: 'Logged out successfully',
    };
  }

  private getAccessTokenSecret(): string {
    const secret = process.env.ACCESS_TOKEN_SECRET;

    if (!secret) {
      throw new Error('ACCESS_TOKEN_SECRET is not configured');
    }

    return secret;
  }

  private getRefreshTokenSecret(): string {
    const secret = process.env.REFRESH_TOKEN_SECRET;

    if (!secret) {
      throw new Error('REFRESH_TOKEN_SECRET is not configured');
    }

    return secret;
  }

  private async generateTokens(
    userId: number,
    email: string,
    role: string,
  ) {
    const payload = {
      sub: userId,
      email,
      role,
    };

    const [accessToken, refreshToken] =
      await Promise.all([
        this.jwtService.signAsync(payload, {
          secret: this.getAccessTokenSecret(),
          expiresIn: '1d',
        }),

        this.jwtService.signAsync(payload, {
          secret: this.getRefreshTokenSecret(),
          expiresIn: '7d',
        }),
      ]);

    return {
      accessToken,
      refreshToken,
    };
  }

  private async updateRefreshTokenHash(
    userId: number,
    refreshToken: string,
  ) {
    const hash = await bcrypt.hash(refreshToken, 10);

    await this.usersService.setRefreshTokenHash(
      userId,
      hash,
    );
  }
}
