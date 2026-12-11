import { applyDecorators } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth, ApiSecurity } from '@nestjs/swagger';

export function ApiSessionAuth() {
  return applyDecorators(ApiCookieAuth('cookie'), ApiBearerAuth('bearer'), ApiSecurity('apiKey'));
}
