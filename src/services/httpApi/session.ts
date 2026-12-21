import { HttpApiClient } from './httpApiClient';
import { createHttpSessionAdapter } from './sessionAdapter';
export const httpApiClient = new HttpApiClient();
export const httpSessionService = createHttpSessionAdapter(httpApiClient);
