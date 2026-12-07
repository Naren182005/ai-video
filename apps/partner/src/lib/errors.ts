import { ApiRequestError } from '@cinekart/auth-client';

/** Message safe to show a person. */
export const messageOf = (e: unknown): string => (e instanceof ApiRequestError ? e.message : e instanceof Error ? e.message : 'Something went wrong');
