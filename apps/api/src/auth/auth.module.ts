import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AdminAccessGuard, PartnerGuard } from '../common/access.guards';
import { ENV, type Env } from '../config/env';
import { AuthController } from './auth.controller';
import { JwtAuthGuard, RolesGuard } from './auth.guards';
import { OtpService } from './otp.service';
import { PasswordService } from './password.service';
import { StaffAuthController } from './staff-auth.controller';
import { TotpService } from './totp.service';
import { ConsoleSmsProvider, Msg91SmsProvider, SMS_PROVIDER } from './sms.provider';
import { TokensService } from './tokens.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      inject: [ENV],
      useFactory: (env: Env) => ({
        secret: env.JWT_ACCESS_SECRET,
        signOptions: { expiresIn: env.JWT_ACCESS_TTL_SEC, issuer: 'cinekart' },
        verifyOptions: { issuer: 'cinekart', algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, StaffAuthController],
  exports: [PasswordService, TotpService],
  providers: [
    OtpService,
    TokensService,
    PasswordService,
    TotpService,
    {
      provide: SMS_PROVIDER,
      inject: [ENV],
      useFactory: (env: Env) =>
        env.SMS_PROVIDER === 'msg91'
          ? new Msg91SmsProvider(env.MSG91_AUTH_KEY!, env.MSG91_TEMPLATE_ID!)
          : new ConsoleSmsProvider(),
    },
    // Order matters: authenticate first, then authorise.
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: AdminAccessGuard },
    { provide: APP_GUARD, useClass: PartnerGuard },
  ],
})
export class AuthModule {}
