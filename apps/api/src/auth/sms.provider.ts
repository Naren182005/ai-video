import { Injectable, Logger } from '@nestjs/common';

export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

export interface SmsProvider {
  sendOtp(phone: string, code: string): Promise<void>;
}

/** Development: prints the OTP to the API log instead of sending an SMS. */
@Injectable()
export class ConsoleSmsProvider implements SmsProvider {
  private readonly logger = new Logger('ConsoleSms');

  async sendOtp(phone: string, code: string): Promise<void> {
    this.logger.warn(`OTP for ${phone}: ${code}`);
  }
}

/**
 * MSG91 (DLT-registered OTP template). The template must contain the ##OTP## variable.
 * Docs: https://docs.msg91.com — the flow API sends an approved template with variables.
 */
export class Msg91SmsProvider implements SmsProvider {
  private readonly logger = new Logger('Msg91Sms');

  constructor(
    private readonly authKey: string,
    private readonly templateId: string,
  ) {}

  async sendOtp(phone: string, code: string): Promise<void> {
    const res = await fetch('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      headers: { authkey: this.authKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        template_id: this.templateId,
        short_url: '0',
        recipients: [{ mobiles: phone.replace('+', ''), OTP: code }],
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      this.logger.error(`MSG91 send failed: ${res.status} ${await res.text()}`);
      throw new Error('SMS delivery failed');
    }
  }
}
