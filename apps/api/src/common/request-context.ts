import type { Request } from 'express';

export type RequestContext = {
  requestId: string;
  userId: string;
  organizationId: string;
  membershipId: string;
  roles: string[];
  permissions: string[];
  modules: string[];
  features: string[];
};

export type AuthedRequest = Request & { qrew?: RequestContext };

export function getRequestContext(request: Request): RequestContext | undefined {
  return (request as AuthedRequest).qrew;
}

export function setRequestContext(request: Request, context: RequestContext) {
  (request as AuthedRequest).qrew = context;
}
