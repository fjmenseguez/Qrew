import { useTheme } from '@qrew/ui';

/** Bundled Qrew wordmark (blue people-ring Q + navy “rew”). */
export const QREW_LOGO_SRC = '/qrew-logo.png';

type BrandMarkProps = {
  /** Tenant mark shown beside Qrew after login. Never used on unauthenticated screens. */
  tenantSrc?: string | null;
  tenantAlt?: string;
  size?: 'header' | 'auth';
};

export function BrandMark({ tenantSrc, tenantAlt, size = 'auth' }: BrandMarkProps) {
  const { theme } = useTheme();
  const tenant = tenantSrc?.trim() || '';
  const showTenant = tenant.length > 0 && tenant !== QREW_LOGO_SRC;
  const qrewHeight = size === 'header' ? 'h-8' : 'h-10';
  const tenantHeight = size === 'header' ? 'h-7' : 'h-9';
  const qrewFilter =
    theme === 'dark' ? ({ filter: 'brightness(1.75) saturate(1.08)' } as const) : undefined;

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <img
        src={QREW_LOGO_SRC}
        alt="Qrew"
        className={`${qrewHeight} w-auto max-w-[148px] shrink-0 object-contain object-left`}
        style={qrewFilter}
      />
      {showTenant ? (
        <>
          <span className="h-6 w-px shrink-0 bg-border" aria-hidden />
          <img
            src={tenant}
            alt={tenantAlt?.trim() || 'Organization'}
            className={`${tenantHeight} w-auto max-w-[104px] object-contain object-left`}
          />
        </>
      ) : null}
    </span>
  );
}
