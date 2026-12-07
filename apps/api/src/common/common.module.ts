import { Global, Module } from '@nestjs/common';
import { AuditService } from './audit.service';
import { PartnerScopeService } from './partner-scope.service';
import { SettingsService } from './settings.service';
import { StorageService } from './storage.service';

@Global()
@Module({
  providers: [
    AuditService,
    PartnerScopeService,
    StorageService,
    SettingsService,
  ],
  exports: [AuditService, PartnerScopeService, StorageService, SettingsService],
})
export class CommonModule {}
